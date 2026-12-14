import frappe
from frappe import _

# Doctypes the frontend can open through its generic list/form pages even
# though no App Module Setting lists them - only for users who may write them.
SETTINGS_DOCTYPES = ["App Module Setting", "App Setting"]


@frappe.whitelist(allow_guest=True)  # nosemgrep: guest-whitelisted-method
def get_session_user():
	"""Who is signed in, or None for a guest. frappe.auth.get_logged_user
	answers a guest with a 403, which the login page would trigger on every
	load."""
	return None if frappe.session.user == "Guest" else frappe.session.user


@frappe.whitelist(allow_guest=True)  # nosemgrep: guest-whitelisted-method
def get_login_settings():
	"""The App Setting fields the login page needs before anyone is signed in:
	which of the 5 built-in designs to render, plus its headline/description."""
	style = (
		frappe.db.get_single_value("App Setting", "login_page_style") or "1 - Brand Panel with Preview Card"
	)
	return {
		"login_page_style": int(style.split(" ", 1)[0]),
		"login_headline": frappe.db.get_single_value("App Setting", "login_headline"),
		"login_description": frappe.db.get_single_value("App Setting", "login_description"),
	}


@frappe.whitelist(allow_guest=True)  # nosemgrep: guest-whitelisted-method
def get_app_branding():
	"""App name and logos from App Setting, for the header, sidebar and login page.
	app_logo_dark falls back to app_logo so the frontend only picks by theme."""
	settings = frappe.get_cached_doc("App Setting")
	return {
		"app_name": settings.app_name or "Foundation Vue Kit",
		"app_logo": settings.app_logo or None,
		"app_logo_dark": settings.app_logo_dark or settings.app_logo or None,
		"home_layout": settings.home_layout or "Cards",
	}


def module_visible_to_user(module_doc, user_roles):
	"""Enabled, and either not restricted by role or sharing a role with the user."""
	if not module_doc.enabled:
		return False
	if not module_doc.restrict_by_role:
		return True
	allowed_roles = {r.role for r in (module_doc.roles or [])}
	return bool(allowed_roles & user_roles)


@frappe.whitelist()
def get_app_modules():
	"""The frontend's navigation modules (App Module Setting), filtered to the
	enabled ones visible to the current user's roles.

	Shape: [{ name, label, description, icon, color, sidebar, items: [...], doctypes: [...] }], where `items` is the
	module's ordered sidebar (Links, Pages, Section Breaks, Spacers) and
	`doctypes` is the same list narrowed to Links."""
	if frappe.session.user == "Guest":
		frappe.throw(_("Not permitted"), frappe.PermissionError)

	user_roles = set(frappe.get_roles())
	names = frappe.get_all("App Module Setting", pluck="name", order_by="sort_order asc")
	app_settings = frappe.get_cached_doc("App Setting")
	icon_layout = app_settings.home_layout == "Desktop icons"  # the drill-down layout shows no sidebar
	hide_unreadable = bool(app_settings.hide_unreadable_items)

	modules = []
	for name in names:
		module_doc = frappe.get_cached_doc("App Module Setting", name)
		if not module_visible_to_user(module_doc, user_roles):
			continue
		items = []
		for item in module_doc.doctypes or []:
			kind = item.item_type or "Link"
			if kind == "Link":
				if not item.doctype_name:
					continue
				if hide_unreadable and not frappe.has_permission(item.doctype_name, "read"):
					continue
				items.append(
					{
						"type": "Link",
						"doctype_name": item.doctype_name,
						"label": item.label or item.doctype_name,
						"icon": item.icon or module_doc.icon or "file-text",
						"route": item.route or frappe.scrub(item.doctype_name).replace("_", "-"),
						"child": bool(item.child),
					}
				)
			elif kind == "Page":
				if not item.route:
					continue
				items.append(
					{
						"type": "Page",
						"label": item.label or item.route,
						"icon": item.icon or module_doc.icon or "file-text",
						"route": item.route,
					}
				)
			elif kind == "Section Break":
				items.append({"type": "Section Break", "label": item.label, "icon": item.icon or None})
			else:
				items.append({"type": "Spacer"})
		doctypes = [i for i in items if i["type"] == "Link"]
		if not doctypes and not any(i["type"] == "Page" for i in items):
			continue
		modules.append(
			{
				"name": module_doc.name,
				"label": module_doc.label,
				"description": module_doc.description or "",
				"icon": module_doc.icon or "file-text",
				"color": module_doc.color or "Blue",
				"sidebar": bool(module_doc.use_sidebar) or icon_layout,
				"items": items,
				"doctypes": doctypes,
			}
		)
	return modules


@frappe.whitelist()
def get_settings_entries():
	"""The settings doctypes (SETTINGS_DOCTYPES) the current user may write,
	with the route slug the frontend opens them under."""
	if frappe.session.user == "Guest":
		frappe.throw(_("Not permitted"), frappe.PermissionError)

	entries = []
	for doctype in SETTINGS_DOCTYPES:
		if not frappe.db.exists("DocType", doctype) or not frappe.has_permission(doctype, "write"):
			continue
		entries.append(
			{
				"doctype": doctype,
				"label": doctype,
				"is_single": bool(frappe.get_meta(doctype).issingle),
				"route": frappe.scrub(doctype).replace("_", "-"),
			}
		)
	return entries


@frappe.whitelist()
def get_create_permissions(doctypes: str):
	"""Which of `doctypes` (a JSON list) the current user may create, as
	{ doctype: bool }. frappe.client.has_permission only checks one existing
	record, so a "New" button that is not tied to a record needs this."""
	if frappe.session.user == "Guest":
		frappe.throw(_("Not permitted"), frappe.PermissionError)

	names = [d for d in (frappe.parse_json(doctypes) or []) if isinstance(d, str)][:50]
	return {d: bool(frappe.db.exists("DocType", d) and frappe.has_permission(d, "create")) for d in names}


@frappe.whitelist()
def get_link_titles(doctype: str, names: str):
	"""Titles (title_field values) for a batch of `doctype` records, so a Link
	value can be shown by its title instead of its ID. `names` is a JSON list.
	Returns { name: title } for records the user may read that have a title."""
	names = frappe.parse_json(names) or []
	names = [n for n in names if isinstance(n, str)][:500]
	if not names or not frappe.db.exists("DocType", doctype):
		return {}

	meta = frappe.get_meta(doctype)
	title_field = meta.title_field
	if not title_field or title_field == "name":
		return {}

	if meta.istable:
		# A child row is readable when its parent is.
		rows = frappe.get_all(
			doctype,
			filters={"name": ["in", names]},
			fields=["name", title_field, "parenttype", "parent"],
		)
		rows = [r for r in rows if r.parenttype and frappe.has_permission(r.parenttype, "read", doc=r.parent)]
	else:
		if not frappe.has_permission(doctype, "read"):
			return {}
		rows = frappe.get_list(doctype, filters={"name": ["in", names]}, fields=["name", title_field])

	return {r["name"]: r[title_field] for r in rows if r.get(title_field)}


@frappe.whitelist()
def global_search(txt: str):
	"""Records matching `txt` across every doctype in the user's modules, for the
	top bar's search dialog. search_link applies the user's read permissions."""
	from frappe.desk.search import search_link

	txt = (txt or "").strip()
	if not txt or frappe.session.user == "Guest":
		return []

	routes = {}
	for module in get_app_modules():
		for item in module["doctypes"]:
			routes.setdefault(item["doctype_name"], item["route"])

	results = []
	for doctype, route in routes.items():
		try:
			matches = search_link(doctype, txt, page_length=5)
		except frappe.PermissionError, frappe.DoesNotExistError:
			continue
		results.extend(
			{
				"doctype_name": doctype,
				"route": route,
				"name": m.get("value"),
				"description": m.get("description"),
			}
			for m in matches
		)
	return results[:30]
