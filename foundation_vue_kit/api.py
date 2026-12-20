import json
import re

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


@frappe.whitelist(allow_guest=True, methods=["GET"])  # nosemgrep: guest-whitelisted-method
def get_app_branding():
	"""Name, logos, favicon and default theme from App Setting, for the header,
	sidebar, browser tab and login page. Open to guests because the login page
	shows them before anyone signs in; every value here is meant to be public.
	app_logo_dark falls back to app_logo so the frontend only picks by theme."""
	settings = frappe.get_cached_doc("App Setting")
	app_name = settings.app_name or "Foundation Vue Kit"
	# .get() for the newer fields: a site that has the new code but hasn't run
	# migrate yet has no such attributes, and the login page must still load.
	return {
		"app_name": app_name,
		"organisation_name": settings.get("organisation_name") or app_name,
		"app_logo": settings.app_logo or None,
		"app_logo_dark": settings.app_logo_dark or settings.app_logo or None,
		# Without its own favicon, the kit shows the one Desk uses for this site.
		"favicon": settings.get("favicon")
		or frappe.db.get_single_value("Website Settings", "favicon")
		or None,
		"default_theme": (settings.get("default_theme") or "Light").lower(),
		"brand_color": brand_color(settings.get("brand_color")),
	}


DEFAULT_BRAND_COLOR = "#1e4f9c"


def brand_color(value):
	"""The brand colour as a #rrggbb hex. The frontend puts it straight into a CSS
	variable, so anything else (a colour name, a typo, an injected rule) falls
	back to the default instead of reaching the stylesheet."""
	value = (value or "").strip()
	if re.fullmatch(r"#[0-9a-fA-F]{6}", value):
		return value.lower()
	if re.fullmatch(r"#[0-9a-fA-F]{3}", value):
		return "#" + "".join(c * 2 for c in value[1:]).lower()
	return DEFAULT_BRAND_COLOR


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

		# A module linked to a Desk workspace also reaches the DocTypes that
		# workspace links to, so a page built in Desk works here without listing
		# each DocType again. With no rows of its own, the module's sidebar is the
		# workspace's cards.
		workspace = readable_workspace(module_doc.get("workspace"))
		if workspace:
			desk_items = desk_sidebar_items(workspace, module_doc.icon)
			workspace_items = workspace_sidebar_items(workspace, module_doc.icon) or desk_items
			if not items:
				items = workspace_items
		doctypes = [i for i in items if i["type"] == "Link"]
		if workspace:
			known = {i["doctype_name"] for i in doctypes}
			for item in workspace_items + desk_items + workspace_shortcut_links(workspace, module_doc.icon):
				if item["type"] == "Link" and item["doctype_name"] not in known:
					known.add(item["doctype_name"])
					doctypes.append(item)

		# A linked workspace is enough: the module still has its Overview page.
		if not doctypes and not workspace and not any(i["type"] == "Page" for i in items):
			continue
		modules.append(
			{
				"name": module_doc.name,
				"label": module_doc.label,
				"description": module_doc.description or "",
				"icon": module_doc.icon or "file-text",
				"color": module_doc.color or "Blue",
				"sidebar": bool(module_doc.use_sidebar),
				"workspace": workspace.name if workspace else None,
				"items": items,
				"doctypes": doctypes,
			}
		)
	return modules


# --- Desk workspaces ---------------------------------------------------------
# A module page shows the module's Desk workspace (number cards, charts,
# shortcuts, link cards) so it is designed once, in Desk.


def readable_workspace(name):
	"""The workspace if the current user would see it in Desk: a public one not
	limited to roles they lack, or their own private page."""
	if not name or not frappe.db.exists("Workspace", name):
		return None
	workspace = frappe.get_cached_doc("Workspace", name)
	if not workspace.public:
		return workspace if workspace.for_user == frappe.session.user else None
	roles = {r.role for r in workspace.roles or []}
	if roles and not roles & set(frappe.get_roles()):
		return None
	return workspace


def listable_doctype(doctype):
	"""A DocType the generic list/form pages can open for this user."""
	if not doctype or not frappe.db.exists("DocType", doctype):
		return False
	meta = frappe.get_meta(doctype)
	if meta.istable or meta.issingle:
		return False
	return bool(frappe.has_permission(doctype, "read"))


def doctype_link(doctype, label, icon):
	return {
		"type": "Link",
		"doctype_name": doctype,
		"label": label or doctype,
		"icon": icon or "file-text",
		"route": frappe.scrub(doctype).replace("_", "-"),
		"child": False,
	}


def workspace_cards(workspace, icon=None):
	"""The workspace's link cards as [{label, links: [Link item]}], keeping only
	DocType links the user can open. Reports and Pages are Desk-only."""
	cards = []
	for row in workspace.links or []:
		if row.type == "Card Break":
			cards.append({"label": row.label, "links": []})
		elif cards and not row.hidden and row.link_type == "DocType" and listable_doctype(row.link_to):
			cards[-1]["links"].append(doctype_link(row.link_to, row.label, icon))
	return [c for c in cards if c["links"]]


def workspace_sidebar_items(workspace, icon=None):
	items = []
	for card in workspace_cards(workspace, icon):
		items.append({"type": "Section Break", "label": card["label"], "icon": None})
		items.extend(card["links"])
	return items


def desk_sidebar_items(workspace, icon=None):
	"""The DocType links of the left sidebar Desk shows beside this workspace.
	A v16 workspace often keeps its DocTypes there and has no link cards: newer
	v16 builds store it per module (`Sidebar`), earlier ones per workspace
	(`Workspace Sidebar`). Whichever this site has, and has rows in, is used."""
	sources = []
	if workspace.module and frappe.db.exists("DocType", "Sidebar"):
		sidebar = frappe.db.get_value("Sidebar", {"module": workspace.module})
		if sidebar:
			sources.append(("Sidebar Item", "Sidebar", sidebar))
	if frappe.db.exists("DocType", "Workspace Sidebar") and frappe.db.exists("Workspace Sidebar", workspace.name):
		sources.append(("Workspace Sidebar Item", "Workspace Sidebar", workspace.name))

	for child, parenttype, parent in sources:
		filters = {"parenttype": parenttype, "parent": parent}
		if frappe.get_meta(child).has_field("hidden"):
			filters["hidden"] = 0
		rows = frappe.get_all(child, filters=filters, fields=["type", "label", "link_type", "link_to"], order_by="idx asc")
		items = []
		for row in rows:
			if row.type == "Section Break":
				items.append({"type": "Section Break", "label": row.label, "icon": None})
			elif row.type == "Link" and row.link_type == "DocType" and listable_doctype(row.link_to):
				items.append(doctype_link(row.link_to, row.label, icon))
		# Drop headings left with no links under them.
		items = [
			item
			for index, item in enumerate(items)
			if item["type"] != "Section Break"
			or (index + 1 < len(items) and items[index + 1]["type"] != "Section Break")
		]
		if items:
			return items
	return []


def workspace_shortcut_links(workspace, icon=None):
	return [
		doctype_link(s.link_to, s.label, icon)
		for s in workspace.shortcuts or []
		if s.type == "DocType" and listable_doctype(s.link_to)
	]


def workspace_block_order(workspace):
	"""Names of each widget type in the order the workspace page shows them.
	Desk only draws what is placed in `content`, so neither does this page."""
	order = {"number_card": [], "chart": [], "shortcut": [], "card": []}
	try:
		blocks = json.loads(workspace.content or "[]")
	except ValueError:
		return order
	keys = {"number_card": "number_card_name", "chart": "chart_name", "shortcut": "shortcut_name", "card": "card_name"}
	for block in blocks:
		kind = block.get("type")
		if kind in keys:
			name = (block.get("data") or {}).get(keys[kind])
			if name:
				order[kind].append(name)
	return order


def number_card_value(card_name):
	"""A Number Card's value, as Desk computes it, or None if this user may not
	see it. Report cards stay Desk-only."""
	from frappe.desk.doctype.number_card.number_card import get_result

	if not frappe.db.exists("Number Card", card_name):
		return None
	card = frappe.get_doc("Number Card", card_name)
	if not frappe.has_permission("Number Card", doc=card):
		return None
	filters = frappe.parse_json(card.filters_json or "[]") or []
	try:
		if card.type == "Custom" and card.method:
			method = frappe.get_attr(card.method)
			frappe.is_whitelisted(method)
			result = method(filters=filters)
			return result.get("value") if isinstance(result, dict) else result
		if (card.type or "Document Type") == "Document Type":
			return get_result(card.as_dict(), filters)
	except (frappe.PermissionError, frappe.DoesNotExistError):
		return None
	return None


def chart_data(chart_name):
	"""A Dashboard Chart's labels and datasets, from the same function Desk uses,
	or None if this user may not see it or it is a kind Desk draws itself."""
	from frappe.desk.doctype.dashboard_chart.dashboard_chart import get as get_chart

	if not frappe.db.exists("Dashboard Chart", chart_name):
		return None
	chart = frappe.get_doc("Dashboard Chart", chart_name)
	if not frappe.has_permission("Dashboard Chart", doc=chart):
		return None
	if chart.chart_type not in ("Count", "Sum", "Average", "Group By") or chart.type == "Heatmap":
		return None
	try:
		data = get_chart(chart_name=chart_name)
	except (frappe.PermissionError, frappe.DoesNotExistError):
		return None
	return {
		"type": chart.type or "Bar",
		"timeseries": bool(chart.timeseries) and chart.chart_type != "Group By",
		"labels": [str(label) for label in data.get("labels") or []],
		"datasets": [
			{"name": d.get("name") or "", "values": [v or 0 for v in d.get("values") or []]}
			for d in data.get("datasets") or []
		],
	}


def shortcut_count(doctype, stats_filter):
	"""The record count Desk shows on a shortcut with a stats filter."""
	try:
		filters = frappe.parse_json(stats_filter) or []
		rows = frappe.get_list(doctype, fields=[{"COUNT": "*", "as": "result"}], filters=filters, order_by=None)
	except (frappe.PermissionError, ValueError):
		return None
	return rows[0]["result"] if rows else 0


@frappe.whitelist(methods=["GET"])
def get_module_page(module: str):
	"""A module's page, built from its Desk workspace: number cards (view only),
	charts, shortcuts and link cards, each only if the user may see it there."""
	mod = next((m for m in get_app_modules() if m["name"] == module), None)
	if not mod:
		frappe.throw(_("Not permitted"), frappe.PermissionError)

	page = {"name": mod["name"], "label": mod["label"], "icon": mod["icon"], "color": mod["color"]}
	workspace = readable_workspace(mod.get("workspace"))
	if not workspace:
		return {**page, "number_cards": [], "charts": [], "shortcuts": [], "cards": []}

	order = workspace_block_order(workspace)
	routes = {i["doctype_name"]: i["route"] for i in mod["doctypes"]}
	by_label = lambda rows, field: {getattr(r, field): r for r in rows or []}  # noqa: E731

	number_cards = []
	cards_by_label = by_label(workspace.number_cards, "label")
	for label in order["number_card"]:
		row = cards_by_label.get(label)
		value = number_card_value(row.number_card_name) if row else None
		if value is not None:
			color = frappe.db.get_value("Number Card", row.number_card_name, "color")
			number_cards.append({"label": label, "value": value, "color": color or None})

	charts = []
	charts_by_label = by_label(workspace.charts, "label")
	for label in order["chart"]:
		row = charts_by_label.get(label)
		data = chart_data(row.chart_name) if row else None
		if data:
			charts.append({"label": label, **data})

	shortcuts = []
	shortcuts_by_label = by_label(workspace.shortcuts, "label")
	for label in order["shortcut"]:
		row = shortcuts_by_label.get(label)
		if not row or row.type != "DocType" or row.link_to not in routes:
			continue
		count = shortcut_count(row.link_to, row.stats_filter) if row.stats_filter else None
		shortcuts.append(
			{
				"label": label,
				"route": routes[row.link_to],
				"new": row.doc_view == "New",
				"color": (row.color or "").lower() or None,
				"count_label": (row.format or "{}").replace("{}", str(count)) if count is not None else None,
			}
		)

	link_cards = {c["label"]: c for c in workspace_cards(workspace, mod["icon"])}
	cards = [
		{"label": label, "links": [{"label": l["label"], "route": l["route"]} for l in link_cards[label]["links"]]}
		for label in order["card"]
		if label in link_cards
	]

	return {**page, "number_cards": number_cards, "charts": charts, "shortcuts": shortcuts, "cards": cards}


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
		except (frappe.PermissionError, frappe.DoesNotExistError):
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
