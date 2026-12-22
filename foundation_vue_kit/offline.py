"""Offline mode for the Vue app: what a phone downloads to work without a
network, and where its Outbox lands when the network is back. Ported from the
Community Health Support app's offline mode.

Download (get_offline_data): the DocTypes the user has on their Home page,
every DocType of the site's own modules those link to, and their child
tables: the metadata to draw them, and the records the user may read.
Records come through frappe.get_list, so a user only gets what Desk would
show them. Repeat downloads only send what changed since the last one, plus
the list of names still there, so the phone can drop records that were
deleted or are no longer shared with the user.

Upload (push_insert / push_update): one Outbox entry each. Every entry
carries the phone's own id for that change, logged in Kit Offline Sync: a
retry after a dropped connection gets the record already made instead of a
second copy. An edit made offline is checked against the record as it was
when the phone last saw it: if someone else changed the same field online in
the meantime, nothing is overwritten. The server's version goes back to the
phone and the user chooses which to keep.
"""

import hashlib
import json

import frappe
import frappe.sessions
from frappe import _
from frappe.utils import cint, now

# Most recent first, per DocType: a phone has limited room.
RECORD_LIMIT = 5000

# Fields Frappe sets itself: never taken from a phone.
SYSTEM_FIELDS = {
	"owner",
	"creation",
	"modified",
	"modified_by",
	"docstatus",
	"idx",
	"parent",
	"parentfield",
	"parenttype",
	"_user_tags",
	"_comments",
	"_assign",
	"_liked_by",
	"_seen",
}

TEMP_PREFIXES = ("new-", "OFFLINE-")


def _own_modules():
	"""The site's own modules: made in Desk, or from an app other than Frappe.
	Frappe's own DocTypes (User, File, ...) stay online-only; the kit's own
	settings too."""
	from foundation_vue_kit.api import FRAMEWORK_APPS, KIT_MODULE

	return {
		m.name
		for m in frappe.get_all("Module Def", fields=["name", "app_name", "custom"])
		if (m.custom or m.app_name not in FRAMEWORK_APPS) and m.name != KIT_MODULE
	}


def _offline_doctypes():
	"""(record doctypes, all doctypes incl. child tables) the phone needs,
	starting from the user's Home page DocTypes and following their Link and
	Table fields within the site's own modules."""
	from foundation_vue_kit.api import get_app_modules

	own = _own_modules()
	module_of = dict(frappe.get_all("DocType", fields=["name", "module"], as_list=True))

	queue = [item["doctype_name"] for module in get_app_modules() for item in module.get("doctypes") or []]
	seen, ordered = set(), []
	while queue:
		doctype = queue.pop(0)
		if doctype in seen or module_of.get(doctype) not in own:
			continue
		seen.add(doctype)
		ordered.append(doctype)
		for df in frappe.get_meta(doctype).fields:
			if df.fieldtype in ("Table", "Table MultiSelect", "Link") and df.options:
				queue.append(df.options)

	records = []
	for doctype in ordered:
		meta = frappe.get_meta(doctype)
		if meta.istable or meta.issingle or meta.is_virtual:
			continue
		if frappe.has_permission(doctype, "read"):
			records.append(doctype)
	return records, ordered


def _hidden_fields(doctype, parenttype=None):
	"""Fields at a permission level this user can't read: get_list returns
	them, a form opened online would not."""
	meta = frappe.get_meta(doctype)
	levels = set(meta.get_permlevel_access("read", parenttype=parenttype))
	return {df.fieldname for df in meta.fields if df.permlevel and df.permlevel not in levels}


def _strip(rows, hidden):
	if hidden:
		for row in rows:
			for fieldname in hidden:
				row.pop(fieldname, None)


def _attach_children(doctype, rows):
	"""Child-table rows onto their parents, in grid order: get_list only
	returns the main record."""
	if not rows:
		return
	by_name = {r["name"]: r for r in rows}
	for df in frappe.get_meta(doctype).get_table_fields():
		for r in rows:
			r[df.fieldname] = []
		children = frappe.get_all(
			df.options,
			fields=["*"],
			filters={"parenttype": doctype, "parentfield": df.fieldname, "parent": ["in", list(by_name)]},
			order_by="idx asc",
		)
		_strip(children, _hidden_fields(df.options, parenttype=doctype))
		for child in children:
			parent = by_name.get(child.parent)
			if parent is not None:
				parent[df.fieldname].append(child)


def _connection_templates(doctype, readable):
	"""How the form's Connections are found, so the phone can count them from
	its own records: the same rules as foundation_vue_kit.api.form_connection_items,
	without a record. Only DocTypes the phone has records of."""
	data = frappe.get_meta(doctype).get_dashboard_data()
	non_standard = data.non_standard_fieldnames or {}
	internal = data.internal_links or {}
	out = []
	for group in data.transactions or []:
		for linked in group.get("items") or []:
			if linked not in readable:
				continue
			item = {"label": group.get("label") or "", "doctype": linked}
			if linked in internal:
				item["internal"] = list(internal[linked][:2])
			else:
				fieldname = (group.get("fieldnames") or {}).get(linked) or non_standard.get(linked) or data.fieldname
				if not fieldname:
					continue
				item["fieldname"] = fieldname
				item["new_field"] = fieldname if frappe.get_meta(linked).has_field(fieldname) else None
			out.append(item)
	return out


@frappe.whitelist(methods=["GET"])
def get_offline_data(since: str | None = None, metas_hash: str | None = None):
	"""{server_time, doctypes, metas, metas_hash, connections, records:
	{doctype: [changed docs]}, names: {doctype: [every name the user can
	see]}}: see the module docstring. The DocType definitions are most of the
	size and rarely change, so they're only sent when they differ from the
	phone's copy (`metas_hash`)."""
	if frappe.session.user == "Guest":
		frappe.throw(_("Not permitted"), frappe.PermissionError)

	# Taken first: anything saved while this runs is picked up next time.
	server_time = now()
	record_doctypes, all_doctypes = _offline_doctypes()

	records, names = {}, {}
	for doctype in record_doctypes:
		names[doctype] = frappe.get_list(
			doctype, pluck="name", order_by="modified desc", limit_page_length=RECORD_LIMIT
		)
		filters = {"name": ["in", names[doctype]]} if names[doctype] else {"name": ["is", "not set"]}
		if since:
			# >= not >: a record saved in the same second as the last download
			# is fetched twice rather than missed.
			filters["modified"] = [">=", since]
		rows = frappe.get_list(doctype, fields=["*"], filters=filters, limit_page_length=RECORD_LIMIT)
		_strip(rows, _hidden_fields(doctype))
		_attach_children(doctype, rows)
		records[doctype] = rows

	readable = set(record_doctypes)
	connections = {doctype: _connection_templates(doctype, readable) for doctype in record_doctypes}

	# Same shape as /api/v2/doctype/<doctype>/meta, which the forms read.
	metas = {doctype: frappe.get_meta(doctype) for doctype in all_doctypes}
	current_hash = hashlib.md5(frappe.as_json([metas, connections]).encode()).hexdigest()
	unchanged = metas_hash == current_hash

	return {
		"server_time": server_time,
		"doctypes": record_doctypes,
		"metas": None if unchanged else metas,
		"connections": None if unchanged else connections,
		"metas_hash": current_hash,
		"records": records,
		"names": names,
	}


@frappe.whitelist(methods=["GET"])
def get_csrf_token():
	"""The session's CSRF token. A page opened offline comes from the phone's
	stored copy, whose token may belong to an older login: the phone asks for
	the current one before it sends its Outbox."""
	if frappe.session.user == "Guest":
		frappe.throw(_("Not permitted"), frappe.PermissionError)
	return frappe.sessions.get_csrf_token()


def _clean_doc(doc):
	"""A phone's record, without what only the server may set and without the
	phone's temporary names: a new child row has no name yet."""
	doc = {k: v for k, v in doc.items() if k not in SYSTEM_FIELDS and not k.startswith("__")}
	if str(doc.get("name") or "").startswith(TEMP_PREFIXES):
		doc.pop("name", None)
	for key, value in list(doc.items()):
		if isinstance(value, list) and value and isinstance(value[0], dict):
			doc[key] = [_clean_row(row) for row in value]
	return doc


def _clean_row(row):
	row = {k: v for k, v in row.items() if k not in SYSTEM_FIELDS and not k.startswith("__")}
	if str(row.get("name") or "").startswith(TEMP_PREFIXES):
		row.pop("name", None)
	return row


def _already_synced(client_id):
	return frappe.db.get_value(
		"Kit Offline Sync", client_id, ["reference_doctype", "reference_name", "synced_by"], as_dict=True
	)


def _synced_doc(done):
	"""The record a retried sync already made: only to the user whose phone
	sent it, and only if they may still read it. Never the record the request
	names: a replayed id must not become a way to read other records."""
	if done.synced_by != frappe.session.user:
		frappe.throw(_("This change was synced by another user."), frappe.PermissionError)
	doc = frappe.get_doc(done.reference_doctype, done.reference_name)
	doc.check_permission("read")
	return doc


def _log(client_id, action, doctype, name):
	frappe.get_doc(
		{
			"doctype": "Kit Offline Sync",
			"client_id": client_id,
			"action": action,
			"reference_doctype": doctype,
			"reference_name": name,
			"synced_by": frappe.session.user,
		}
	).insert(ignore_permissions=True)


def _as_dict(doc):
	"""The record as a form opened online gets it: fields at a permission
	level the user can't read left out."""
	doc.apply_fieldlevel_read_permissions()
	return doc.as_dict()


@frappe.whitelist(methods=["POST"])
def push_insert(client_id: str, doc: str | dict):
	"""Create a record made offline. Same checks as a normal save (required
	fields, permissions, the DocType's own validation): a refusal comes back
	as the usual error, and the phone keeps the entry for the user to fix."""
	if not client_id:
		frappe.throw(_("Missing client id"))
	done = _already_synced(client_id)
	if done:
		existing = _synced_doc(done)
		return {"name": existing.name, "doc": _as_dict(existing)}

	doc = _clean_doc(frappe.parse_json(doc))
	if not doc.get("doctype"):
		frappe.throw(_("Missing doctype"))
	new = frappe.get_doc(doc)
	new.insert()
	_log(client_id, "Insert", new.doctype, new.name)
	return {"name": new.name, "doc": _as_dict(new)}


def _plain(value):
	"""A value in a form that compares equal however it was stored: empty is
	empty, numbers as numbers, dates as text, child rows without bookkeeping."""
	if isinstance(value, list):
		return [
			{
				k: _plain(v)
				for k, v in (row.as_dict() if hasattr(row, "as_dict") else row).items()
				if k not in SYSTEM_FIELDS and k != "name" and not k.startswith("__") and k != "doctype"
			}
			for row in value
		]
	if value is None or value == "":
		return ""
	if isinstance(value, bool):
		return str(int(value))
	try:
		number = float(value)
		return str(int(number)) if number == int(number) else str(number)
	except (TypeError, ValueError, OverflowError):
		return str(value)


def _same(a, b):
	a, b = _plain(a), _plain(b)
	if isinstance(a, list) or isinstance(b, list):

		def norm(rows):
			return json.dumps([{k: v for k, v in r.items() if v != ""} for r in (rows or [])], sort_keys=True)

		return norm(a if isinstance(a, list) else []) == norm(b if isinstance(b, list) else [])
	return a == b


@frappe.whitelist(methods=["POST"])
def push_update(
	client_id: str,
	doctype: str,
	name: str,
	changes: str | dict,
	base: str | dict | None = None,
	base_modified: str | None = None,
	force: int = 0,
):
	"""Save an offline edit. `changes` are only the fields the user changed,
	`base` what those fields held when the phone last saw the record. A field
	someone else also changed online is a conflict (unless they both set the
	same value) and comes back with the server's record instead of being
	overwritten. force=1 is the user choosing "Keep mine"."""
	if not client_id:
		frappe.throw(_("Missing client id"))
	done = _already_synced(client_id)
	if done:
		return {"status": "ok", "doc": _as_dict(_synced_doc(done))}

	doc = frappe.get_doc(doctype, name)
	doc.check_permission("write")
	changes = frappe.parse_json(changes) or {}
	base = frappe.parse_json(base) or {}

	if not cint(force) and base_modified and str(doc.modified) != str(base_modified):
		conflicts = [
			field
			for field, mine in changes.items()
			if not _same(doc.get(field), base.get(field)) and not _same(doc.get(field), mine)
		]
		if conflicts:
			return {"status": "conflict", "fields": conflicts, "doc": _as_dict(doc)}

	cleaned = _clean_doc({**changes, "doctype": doctype})
	cleaned.pop("doctype", None)
	cleaned.pop("name", None)
	doc.update(cleaned)
	doc.save()
	_log(client_id, "Update", doctype, name)
	return {"status": "ok", "doc": _as_dict(doc)}


# Long enough that a retry from a device kept offline for weeks still finds
# its record; the log otherwise grows by one row per record a device creates.
SYNC_LOG_DAYS = 90


def clear_old_sync_logs():
	"""Daily: Kit Offline Sync rows older than SYNC_LOG_DAYS."""
	from frappe.utils import add_days

	frappe.db.delete("Kit Offline Sync", {"creation": ["<", add_days(now(), -SYNC_LOG_DAYS)]})
