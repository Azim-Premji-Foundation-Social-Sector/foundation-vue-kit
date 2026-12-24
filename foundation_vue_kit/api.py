import inspect
import json
import re

import frappe
from frappe import _
from frappe.model import default_fields
from frappe.utils import cint
from frappe.utils.caching import request_cache

# Doctypes the frontend can open through its generic list/form pages even
# though no App Module Setting lists them - only for users who may write them.
SETTINGS_DOCTYPES = ["App Module Setting", "App Setting"]

# Newer Frappe refuses, in tests and CI, a guest method that is neither rate
# limited nor marked rate_limit=None, while v16.34 has no such argument at all.
# These guest methods are cheap reads on every page load (an office shares one
# IP), so they are marked "not rate limited" wherever Frappe knows the flag.
NOT_RATE_LIMITED = (
	{"rate_limit": None} if "rate_limit" in inspect.signature(frappe.whitelist).parameters else {}
)


@frappe.whitelist(allow_guest=True, methods=["GET", "POST"], **NOT_RATE_LIMITED)  # nosemgrep: guest-whitelisted-method
def get_session_user():
	"""Who is signed in, or None for a guest. frappe.auth.get_logged_user
	answers a guest with a 403, which the login page would trigger on every
	load."""
	return None if frappe.session.user == "Guest" else frappe.session.user


@frappe.whitelist(allow_guest=True, methods=["GET", "POST"], **NOT_RATE_LIMITED)  # nosemgrep: guest-whitelisted-method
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


@frappe.whitelist(allow_guest=True, methods=["GET"], **NOT_RATE_LIMITED)  # nosemgrep: guest-whitelisted-method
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


def offline_enabled():
	"""App Setting's Enable Offline Mode. On unless someone turned it off: a site
	that hasn't run migrate since the field came has no value for it yet."""
	value = frappe.get_cached_doc("App Setting").get("enable_offline_mode")
	return value is None or bool(cint(value))


def desk_icon_sprites():
	"""The icon sprite files Desk's own page loads (every app's
	app_include_icons), as site paths. Icons picked in Desk ("assign",
	"retail") come from these, and most aren't in Lucide."""
	from frappe.utils.jinja_globals import bundled_asset

	paths = []
	for path in frappe.get_hooks("app_include_icons") or []:
		try:
			path = bundled_asset(path)
		except Exception:
			continue
		# The page fetches each one, so only this site's own .svg files.
		if isinstance(path, str) and path.startswith("/assets/") and ".." not in path and path.endswith(".svg"):
			paths.append(path)
	return paths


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
	"""The frontend's navigation modules, as the current user may see them.

	Each module of Desk's own navigation (v16 sidebars) comes in by itself, so a
	site needs no setup. An App Module Setting matching one only changes how it
	looks (label, icon, image, colour, order) or hides it; one matching none is a
	module of its own, built from its rows as before.

	Shape: [{ name, label, description, icon, icon_image, color, sidebar, desk,
	workspaces: [...], items: [...], doctypes: [...] }], where `items` is the
	module's ordered sidebar and `doctypes` every DocType it can open."""
	if frappe.session.user == "Guest":
		frappe.throw(_("Not permitted"), frappe.PermissionError)

	user_roles = set(frappe.get_roles())
	settings = [
		frappe.get_cached_doc("App Module Setting", name)
		for name in frappe.get_all("App Module Setting", pluck="name", order_by="sort_order asc")
	]
	shells = home_shells()
	overrides, own = match_overrides(settings, shells)
	dock = dock_order(frappe.session.user)

	modules = []
	for module_doc in own:
		if not module_visible_to_user(module_doc, user_roles):
			continue
		mod = settings_module(module_doc)
		if mod:
			modules.append((module_doc.sort_order or 0, mod))
	for shell, entry in shells.items():
		override = overrides.get(shell)
		if override and not module_visible_to_user(override, user_roles):
			continue
		# Hidden from Desk's rail by an admin: hidden here too, unless a setting brings it back.
		if not override and shell in dock["hidden"]:
			continue
		try:
			mod = desk_module(shell, entry, override)
		except Exception:
			# A sidebar in a shape this kit doesn't know (a newer Frappe) is left
			# out; the other modules still show.
			frappe.log_error(title=f"Foundation Vue Kit: could not read Desk sidebar {shell}")
			continue
		if mod:
			order = override.sort_order if override and override.sort_order else 100 + dock["order"].get(shell, 900)
			modules.append((order, mod))
	modules = group_desktop_folders(modules)
	modules.sort(key=lambda pair: (pair[0], pair[1]["label"].casefold()))
	return [mod for _order, mod in modules]


def settings_module(module_doc):
	"""A module built from an App Module Setting's own rows (one matching no
	Desk sidebar), or None when it has nothing to show."""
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

	# A module linked to Desk workspaces also reaches the DocTypes those
	# workspaces link to, so pages built in Desk work here without listing
	# each DocType again. With no rows of its own, the module's sidebar is
	# built from the workspaces: their cards, or else Desk's sidebar for them.
	workspaces = module_workspaces(module_doc)
	reachable = []
	own_items = not items
	for row, workspace in workspaces:
		desk_items = desk_sidebar_items(workspace, module_doc.icon)
		workspace_items = workspace_sidebar_items(workspace, module_doc.icon) or desk_items
		if own_items:
			if len(workspaces) == 1:
				items = workspace_items
			else:
				links = [i for i in workspace_items if i["type"] == "Link"]
				if links:
					items.append({"type": "Section Break", "label": workspace_label(row, workspace), "icon": None})
					items.extend(links)
		reachable += (
			workspace_items
			+ desk_items
			+ workspace_shortcut_links(workspace, module_doc.icon)
			+ number_card_links(workspace, module_doc.icon)
			+ quick_list_links(workspace, module_doc.icon)
		)
	doctypes = [i for i in items if i["type"] == "Link"]
	known = {i["doctype_name"] for i in doctypes}
	for item in reachable:
		if item["type"] == "Link" and item["doctype_name"] not in known:
			known.add(item["doctype_name"])
			doctypes.append(item)

	# A linked workspace is enough: the module still has its workspace pages.
	if not doctypes and not workspaces and not any(i["type"] == "Page" for i in items):
		return None
	return (
		{
			"name": module_doc.name,
			"label": module_doc.label,
			"description": module_doc.description or "",
			"icon": module_doc.icon or "file-text",
			"icon_image": module_doc.get("icon_image") or None,
			"color": module_doc.color or "Blue",
			"sidebar": bool(module_doc.use_sidebar),
			"workspaces": [
				{
					"name": workspace.name,
					"label": workspace_label(row, workspace),
					"icon": row.get("icon") or workspace.icon or module_doc.icon or "layout-dashboard",
					"color": row.get("color") or module_doc.color or "Blue",
					"icon_image": row.get("icon_image") or None,
				}
				for row, workspace in workspaces
			],
			"items": items,
			"doctypes": doctypes,
		}
	)


# --- Desk navigation (v16) ---------------------------------------------------
# Desk's own sidebars, already narrowed to what the user may open, read through
# the same function Desk's boot uses, so the rules can't drift apart.

# The framework's own modules (Build, Users, Email ...) are admin tools that stay
# in Desk; a custom module made in Desk is kept whichever app it was put under.
FRAMEWORK_APPS = {"frappe"}
KIT_MODULE = "Foundation Vue Kit"


@request_cache
def desk_sidebars(user):
	"""Desk's sidebars for `user` (the session user); the argument only keys the cache."""
	try:
		from frappe.boot import get_module_sidebars
	except ImportError:
		# Before v16.50 Desk built its sidebars another way (before v16, not at all).
		return legacy_desk_sidebars()
	try:
		return get_module_sidebars() or {}
	except Exception:
		# A broken sidebar must not take the whole app down with it.
		frappe.log_error(title="Foundation Vue Kit: could not read Desk sidebars")
		return {}


def legacy_desk_sidebars():
	"""Desk's sidebars on v16.0 to v16.49, from `get_sidebar_items`, in the shape
	`get_module_sidebars` gives from v16.50: keyed by the sidebar's name rather
	than its lower-cased title. Empty before v16, which has no sidebars."""
	import inspect

	try:
		from frappe.boot import get_sidebar_items
	except ImportError:
		return {}
	try:
		if inspect.signature(get_sidebar_items).parameters:
			# It takes the workspaces the user may open. Every workspace is passed:
			# desk_module checks each one itself (readable_workspace).
			raw = get_sidebar_items(frappe.get_all("Workspace", pluck="name"))
		else:
			raw = get_sidebar_items()
	except Exception:
		frappe.log_error(title="Foundation Vue Kit: could not read Desk sidebars")
		return {}
	# These versions make a sidebar for every module (Core, Custom, Geo…); Desk's
	# Desktop shows only those its icons point to, so Home does the same.
	shown = desktop_icon_sidebars()
	return {
		entry["label"]: {**entry, "name": entry["label"]}
		for entry in (raw or {}).values()
		if entry.get("label")
		and entry["label"].casefold() in shown
		# "My Workspaces" holds each user's private pages, not a module.
		and "My Workspaces" not in entry["label"]
	}


def visible_desktop_icons():
	"""Desk's Desktop Icons the session user sees, in Desk's order: not hidden,
	not limited to roles the user lacks, and not inside a hidden folder, as
	Desk's get_desktop_icons decides. Empty where there are none (before v16)."""
	if not frappe.db.table_exists("Desktop Icon"):
		return []
	user = frappe.session.user
	icons = frappe.get_all(
		"Desktop Icon",
		or_filters={"standard": 1, "owner": ["in", ["Administrator", user]]},
		fields=["name", "label", "icon", "icon_type", "link_type", "link_to", "parent_icon", "hidden", "idx"],
		order_by="idx asc",
	)
	limited = {}
	for row in frappe.get_all(
		"Has Role", filters={"parenttype": "Desktop Icon"}, fields=["parent", "role"], ignore_permissions=True
	):
		limited.setdefault(row.parent, set()).add(row.role)
	roles = set(frappe.get_roles(user))
	visible = [i for i in icons if not i.hidden and (not limited.get(i.name) or limited[i.name] & roles)]
	# parent_icon names the folder's record, which Desk names after its label.
	top = {key for i in visible if not i.parent_icon for key in (i.name, i.label)}
	return [i for i in visible if not i.parent_icon or i.parent_icon in top]


def desktop_icon_sidebars():
	"""Casefolded names of the sidebars Desk's Desktop shows the session user
	(v16.0 to v16.49): those a visible icon links to, directly or inside a
	folder. An app icon with no icons inside it opens the sidebar of its name."""
	icons = visible_desktop_icons()
	parents = {i.parent_icon for i in icons if i.parent_icon}
	names = set()
	for icon in icons:
		if icon.link_type == "Workspace Sidebar" and icon.link_to:
			names.add(icon.link_to.casefold())
		elif icon.icon_type == "App" and icon.name not in parents and icon.label not in parents:
			names.add(icon.label.casefold())
	return names


def desktop_icon_folders():
	"""Desk's Desktop folders (a Folder or App icon with sidebar icons inside):
	[{label, icon, shells: [casefolded names the icons link to, in Desk's order]}].
	A name is a sidebar, or on newer v16 a workspace (see folder_member_keys)."""
	icons = visible_desktop_icons()
	inside, own_icons = {}, {}
	for icon in icons:
		if icon.parent_icon and icon.link_type in ("Workspace Sidebar", "Workspace") and icon.link_to:
			inside.setdefault(icon.parent_icon, []).append(icon.link_to.casefold())
			if icon.icon:
				own_icons[icon.link_to.casefold()] = icon.icon
	folders = []
	for icon in icons:
		shells = None if icon.parent_icon else inside.get(icon.name) or inside.get(icon.label)
		if shells:
			folders.append(
				{
					"label": icon.label,
					"icon": icon.icon,
					"shells": shells,
					"icons": {s: own_icons[s] for s in shells if s in own_icons},
				}
			)
	return folders


def group_desktop_folders(modules):
	"""One Home tile per Desk folder, as Desk's Desktop shows it: the modules of
	the sidebars inside it become one module, each sidebar a heading in its
	sidebar. `modules` is [(order, module)]; the result is the same shape."""
	try:
		folders = desktop_icon_folders()
	except Exception:
		# The tiles still show, one per sidebar, if the icons can't be read.
		frappe.log_error(title="Foundation Vue Kit: could not read Desk's Desktop folders")
		return modules
	by_shell = {mod["name"].casefold(): (order, mod) for order, mod in modules if mod.get("desk")}
	used, folded = set(), []
	for folder in folders:
		keys = folder_member_keys(folder["shells"], [mod for _order, mod in modules])
		members = [by_shell[key] for key in keys if key not in used]
		if not members:
			continue
		used.update(mod["name"].casefold() for _order, mod in members)
		# A module named like the folder (an app's own sidebar) is what the folder stands for.
		used.add(folder["label"].casefold())
		folded.append((min(order for order, _mod in members), folder_module(folder, [m for _o, m in members])))
	kept = [(order, mod) for order, mod in modules if not (mod.get("desk") and mod["name"].casefold() in used)]
	return kept + folded


def folder_member_keys(targets, modules):
	"""The Desk modules (casefolded names) a folder's icons lead to, in Desk's
	order. An icon names a sidebar up to v16.49; the icons later versions make
	name a workspace instead, which leads to the sidebar holding it, as Desk
	resolves it. `modules` are the user's own, so only what they may open counts."""
	desk = [mod for mod in modules if mod.get("desk")]
	names = {mod["name"].casefold() for mod in desk}
	by_workspace = {}
	for mod in desk:
		for page in mod.get("workspaces") or []:
			by_workspace.setdefault(page["name"].casefold(), mod["name"].casefold())
	keys = []
	for target in targets:
		key = target if target in names else by_workspace.get(target)
		if key and key not in keys:
			keys.append(key)
	return keys


def folder_module(folder, members):
	"""The modules inside one Desk folder as one module. A member with more than
	one row gets its own heading; a member that is just one workspace stays a row."""
	items, workspaces, doctypes, seen_ws, seen_dt = [], [], [], set(), set()
	for mod in members:
		# Desk calls a module's main workspace "Home" in its own sidebar; side by
		# side in one folder that would be several "Home"s, so it takes the
		# member's name (the icon's label, e.g. "My Village") instead.
		renamed = {}
		for item in mod["items"]:
			if item["type"] == "Workspace" and (item.get("label") or "").casefold() == "home":
				renamed[item["workspace"]] = mod["label"]
		mod = {
			**mod,
			"items": [
				{**item, "label": renamed[item["workspace"]]} if item.get("workspace") in renamed else item
				for item in mod["items"]
			],
			"workspaces": [{**page, "label": renamed.get(page["name"], page["label"])} for page in mod["workspaces"]],
		}
		# A member that is just one workspace row stands for its Desk icon, so it
		# shows the icon picked there: on the Desktop Icon, else the sidebar's
		# Header Icon, else the workspace's own.
		chosen = folder.get("icons", {}).get(mod["name"].casefold()) or mod.get("sidebar_icon")
		if chosen and len(mod["items"]) == 1:
			mod["items"] = [{**mod["items"][0], "icon": chosen}]
			mod["workspaces"] = [
				{**page, "icon": chosen} if page["name"] == mod["items"][0].get("workspace") else page
				for page in mod["workspaces"]
			]
		if len(mod["items"]) > 1:
			items.append(
				{"type": "Section Break", "label": mod["label"], "icon": None, "collapsible": False, "keep_closed": False}
			)
			# A Spacer closes the heading's group, so the next member isn't put under it.
			items += [*mod["items"], {"type": "Spacer"}]
		else:
			items += mod["items"]
		for page in mod["workspaces"]:
			if page["name"] not in seen_ws:
				seen_ws.add(page["name"])
				workspaces.append(page)
		for item in mod["doctypes"]:
			if item["doctype_name"] not in seen_dt:
				seen_dt.add(item["doctype_name"])
				doctypes.append(item)
	first = members[0]
	return {
		**first,
		"name": folder["label"],
		"label": folder["label"],
		# The app icon's own picture first: every member has an icon (a default at least).
		"icon": folder["icon"] or first["icon"],
		"description": "",
		"workspaces": workspaces,
		"items": items,
		"doctypes": doctypes,
		# Each sidebar in the folder and the workspace it opens on, so a Desk icon
		# for one of them (desk_icons.bundle.js) lands on that part of the folder.
		"members": {m["name"].casefold(): (m["workspaces"][0]["name"] if m["workspaces"] else None) for m in members},
	}


def home_shells():
	"""{sidebar name: sidebar} for the Desk sidebars that belong on Home."""
	sidebars = desk_sidebars(frappe.session.user)
	if not sidebars:
		return {}
	custom = set(frappe.get_all("Module Def", filters={"custom": 1}, pluck="name"))
	return {
		shell: entry
		for shell, entry in sidebars.items()
		if entry.get("module") != KIT_MODULE
		and (entry.get("module") in custom or entry.get("app") not in FRAMEWORK_APPS)
	}


@request_cache
def dock_order(user):
	"""The order of sidebars on Desk's left rail, and those an admin hid from it, for
	`user` (the session user); the argument only keys the cache."""
	result = {"order": {}, "hidden": set()}
	try:
		from frappe.desk.doctype.dock.dock import resolve_dock

		rails = resolve_dock()
	except Exception:
		# No dock (older v16) or a broken one: Home falls back to alphabetical order.
		return result
	for rail in rails.values():
		for entry in rail:
			if entry.get("link_type") != "Sidebar" or not entry.get("link_to"):
				continue
			if entry.get("hidden"):
				result["hidden"].add(entry["link_to"])
			else:
				result["order"].setdefault(entry["link_to"], len(result["order"]))
	return result


def match_overrides(settings, shells):
	"""Split App Module Settings into overrides of a Desk sidebar (same name, or
	all its workspaces inside that sidebar) and modules of their own."""
	by_name = {shell.casefold(): shell for shell in shells}
	overrides, own = {}, []
	for doc in settings:
		shell = by_name.get((doc.module_name or doc.name or "").casefold())
		if not shell:
			listed = {row.workspace for row in doc.get("workspaces") or [] if row.workspace}
			if not listed and doc.get("workspace"):
				listed = {doc.workspace}
			shell = next(
				(name for name, entry in shells.items() if listed and listed <= set(entry.get("workspaces") or [])),
				None,
			)
		if shell and shell not in overrides:
			overrides[shell] = doc
		else:
			own.append(doc)
	return overrides, own


def desk_href(item):
	"""Where a sidebar row the kit has no page for opens in Desk."""
	from urllib.parse import quote

	link_type, link_to = item.get("link_type"), item.get("link_to") or ""
	if link_type == "URL":
		return item.get("url") or None
	if not link_to:
		return None
	if link_type == "Report":
		report = item.get("report") or {}
		if report.get("report_type") == "Report Builder" and report.get("ref_doctype"):
			return f"/desk/{frappe.scrub(report['ref_doctype']).replace('_', '-')}/view/report/{quote(link_to)}"
		return f"/desk/query-report/{quote(link_to)}"
	if link_type == "Page":
		return f"/desk/{quote(link_to)}"
	if link_type == "Dashboard":
		return f"/desk/dashboard-view/{quote(link_to)}"
	if link_type == "DocType" and frappe.db.exists("DocType", link_to) and frappe.get_meta(link_to).issingle:
		# A settings form: the kit's list and form pages don't open singles.
		return f"/desk/{frappe.scrub(link_to).replace('_', '-')}"
	return None


def desk_shortcut_href(row):
	"""Where a workspace shortcut the kit has no page for (a Report, Page,
	Dashboard or settings form) opens in Desk, if this user may open it there,
	with the checks Desk makes before showing the shortcut; else None."""
	link_type, link_to = row.type, row.link_to
	if not link_to:
		return None
	try:
		if link_type == "Report":
			if not frappe.db.exists("Report", link_to):
				return None
			report = frappe.get_cached_doc("Report", link_to)
			if not report.is_permitted() or (
				report.ref_doctype and not frappe.has_permission(report.ref_doctype, "read")
			):
				return None
			item = {"report": {"report_type": report.report_type, "ref_doctype": report.ref_doctype}}
		elif link_type == "Page":
			if not frappe.db.exists("Page", link_to) or not frappe.get_cached_doc("Page", link_to).is_permitted():
				return None
			item = {}
		elif link_type == "Dashboard":
			if not frappe.db.exists("Dashboard", link_to) or not frappe.has_permission("Dashboard", doc=link_to):
				return None
			item = {}
		elif link_type == "DocType":
			if not frappe.db.exists("DocType", link_to) or not frappe.has_permission(link_to, "read"):
				return None
			item = {}
		else:
			return None
	except frappe.PermissionError:
		return None
	return desk_href({**item, "link_type": link_type, "link_to": link_to})


def desk_module(shell, entry, override=None):
	"""One Desk sidebar as a kit module: its rows in Desk's order with their
	groups, its workspaces as pages here and every DocType it reaches."""
	from foundation_vue_kit.foundation_vue_kit.doctype.app_module_setting.app_module_setting import DESK_COLORS

	rows = {row.workspace: row for row in (override.get("workspaces") or [])} if override else {}
	icon = (override.icon if override else None) or entry.get("header_icon") or "layout-dashboard"
	items, workspaces, reachable, seen = [], [], [], set()

	for it in entry.get("items") or []:
		kind = it.get("type")
		if kind == "Section Break":
			items.append(
				{
					"type": "Section Break",
					"label": it.get("label"),
					"icon": it.get("icon"),
					"collapsible": bool(it.get("collapsible")),
					"keep_closed": bool(it.get("keep_closed")),
				}
			)
			continue
		if kind == "Spacer":
			items.append({"type": "Spacer"})
			continue
		if kind != "Link":
			continue
		link_type, link_to, child = it.get("link_type"), it.get("link_to"), bool(it.get("child"))
		if link_type == "Workspace":
			ws = readable_workspace(link_to)
			if not ws or ws.name in seen:
				continue
			seen.add(ws.name)
			row = rows.get(ws.name) or frappe._dict()
			page = {
				"name": ws.name,
				"label": row.get("label") or it.get("label") or ws.title or ws.name,
				"icon": row.get("icon") or ws.icon or it.get("icon") or icon,
				"color": row.get("color") or DESK_COLORS.get((ws.indicator_color or "").lower()),
				"icon_image": row.get("icon_image") or None,
			}
			workspaces.append(page)
			items.append(
				{"type": "Workspace", "workspace": ws.name, "label": page["label"], "icon": page["icon"], "child": child}
			)
			reachable += (
				[link for card in workspace_cards(ws, icon) for link in card["links"]]
				+ workspace_shortcut_links(ws, icon)
				+ number_card_links(ws, icon)
				+ quick_list_links(ws, icon)
			)
		elif link_type == "DocType" and listable_doctype(link_to):
			link = doctype_link(link_to, it.get("label"), it.get("icon") or icon)
			link["child"] = child
			# Only an icon set on the row itself: the sidebar shows rows without one as text.
			link["own_icon"] = it.get("icon") or None
			# A sidebar link can open a filtered list ("Open Referrals").
			filters = sidebar_filters(it.get("filters"))
			if filters:
				link["filters"] = filters
			items.append(link)
		else:
			href = desk_href(it)
			if href:
				items.append(
					{
						"type": "External",
						"label": it.get("label") or link_to,
						"icon": it.get("icon") or icon,
						"href": href,
						"child": child,
					}
				)

	# A heading whose rows were all left out (no permission) goes too.
	items = [
		item
		for index, item in enumerate(items)
		if item["type"] != "Section Break"
		or (index + 1 < len(items) and items[index + 1]["type"] not in ("Section Break", "Spacer"))
	]
	doctypes = [item for item in items if item["type"] == "Link"]
	known = {item["doctype_name"] for item in doctypes}
	for item in reachable:
		if item["doctype_name"] not in known:
			known.add(item["doctype_name"])
			doctypes.append(item)
	if not workspaces and not doctypes and not any(item["type"] == "External" for item in items):
		return None

	color = (
		(override.color if override else None) or next((w["color"] for w in workspaces if w["color"]), None) or "Blue"
	)
	for page in workspaces:
		page["color"] = page["color"] or color
	return {
		"name": shell,
		"label": (override.label if override else None) or entry.get("label") or shell,
		"description": (override.description if override else None) or "",
		"icon": icon,
		# Only an icon someone picked, not the default above (folder_module).
		"sidebar_icon": (override.icon if override else None) or entry.get("header_icon") or None,
		"icon_image": (override.get("icon_image") if override else None) or None,
		"color": color,
		"sidebar": True,
		"desk": True,
		"workspaces": workspaces,
		"items": items,
		"doctypes": doctypes,
	}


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


def module_workspaces(module_doc):
	"""[(row, workspace)] for the module's workspaces this user may open, in
	table order. A site that has the new code but hasn't run migrate yet still
	has the single old Workspace link instead of the table."""
	rows = list(module_doc.get("workspaces") or [])
	if not rows and module_doc.get("workspace"):
		rows = [frappe._dict(workspace=module_doc.workspace)]
	pairs = []
	for row in rows:
		workspace = readable_workspace(row.workspace)
		if workspace:
			pairs.append((row, workspace))
	return pairs


def workspace_label(row, workspace):
	return row.get("label") or workspace.title or workspace.name


def listable_doctype(doctype):
	"""A DocType the generic list/form pages can open for this user."""
	if not doctype or not frappe.db.exists("DocType", doctype):
		return False
	meta = frappe.get_meta(doctype)
	if meta.istable or meta.issingle:
		return False
	return bool(frappe.has_permission(doctype, "read"))


@frappe.whitelist(methods=["GET"])
def resolve_doctype_route(route: str):
	"""The DocType behind a Desk-style list address ("patient-registration"),
	for a link to a list no sidebar here shows (a custom block's card, for one).
	None unless the user may read it and the list page can open it."""
	route = (route or "").strip().lower()
	if not route or len(route) > 140:
		return None
	# Desk's slug is the name lower-cased with spaces as "-"; names are matched
	# case-blind, and a name that has a "-" of its own is found by the scan.
	doctype = frappe.db.get_value("DocType", {"name": route.replace("-", " ")}, "name")
	if not doctype:
		doctype = next(
			(
				name
				for name in frappe.get_all("DocType", filters={"istable": 0, "issingle": 0}, pluck="name")
				if name.lower().replace(" ", "-") == route
			),
			None,
		)
	if not listable_doctype(doctype):
		return None
	return {"doctype": doctype, "route": route}


def sidebar_filters(raw):
	"""A Desk sidebar link's filters as [[doctype, field, op, value]], or None."""
	try:
		parsed = json.loads(raw) if isinstance(raw, str) else raw
	except ValueError:
		return None
	if not isinstance(parsed, list):
		return None
	filters = [list(f)[:4] for f in parsed if isinstance(f, list | tuple) and len(f) >= 4]
	return filters or None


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


def number_card_links(workspace, icon=None):
	"""Links to the DocTypes the workspace's number cards count, so a card can
	open its list here even when no sidebar item points at that DocType."""
	links = []
	for row in workspace.number_cards or []:
		card = frappe.db.get_value(
			"Number Card", row.number_card_name, ["type", "document_type"], as_dict=True
		)
		if card and (card.type or "Document Type") == "Document Type" and listable_doctype(card.document_type):
			links.append(doctype_link(card.document_type, card.document_type, icon))
	return links


def quick_list_links(workspace, icon=None):
	"""Links to the DocTypes the workspace's quick lists show, for the same reason."""
	return [
		doctype_link(row.document_type, row.document_type, icon)
		for row in workspace.quick_lists or []
		if listable_doctype(row.document_type)
	]


def workspace_blocks(workspace):
	"""The workspace's content blocks in order, as (type, data). Desk only draws
	what is placed in `content`, so neither does this page."""
	try:
		blocks = json.loads(workspace.content or "[]")
	except ValueError:
		return []
	return [(block.get("type"), block.get("data") or {}) for block in blocks if isinstance(block, dict)]


def block_text(data):
	"""A header or paragraph block's text, without Desk's HTML around it."""
	from frappe.utils import strip_html

	return strip_html(data.get("text") or "").replace("&nbsp;", " ").strip()


# Desk's wording for each comparison period of a number card.
STATS_PERIODS = {
	"Daily": "since yesterday",
	"Weekly": "since last week",
	"Monthly": "since last month",
	"Yearly": "since last year",
}


def doctype_icon(doctype):
	"""The icon set on the DocType in Desk, for its number card; None when unset."""
	if not doctype or not frappe.db.exists("DocType", doctype):
		return None
	return frappe.get_meta(doctype).icon or None


def number_card_stats(card_name, value):
	"""Desk's "↗ 1% since yesterday" for a card that turns it on, else None."""
	card = frappe.get_cached_doc("Number Card", card_name)
	if not card.show_percentage_stats or (card.type or "Document Type") != "Document Type":
		return None
	try:
		# Imported here, inside the try: if a later Frappe moves it, only the
		# comparison goes, not the whole page.
		from frappe.desk.doctype.number_card.number_card import get_percentage_difference

		change = get_percentage_difference(card.as_dict(), card.filters_json or "[]", value)
	except Exception:
		# The comparison is a nice-to-have: a failure leaves the card's number alone.
		return None
	if change is None:
		return None
	return {"change": round(float(change), 1), "period": STATS_PERIODS.get(card.stats_time_interval, "")}


# Each workspace widget block names its widget under this key in `content`.
WIDGET_NAME_KEYS = {
	"number_card": "number_card_name",
	"chart": "chart_name",
	"shortcut": "shortcut_name",
	"card": "card_name",
	"quick_list": "quick_list_name",
	"custom_block": "custom_block_name",
}


def workspace_block_order(workspace):
	"""Names of each widget type in the order the workspace page shows them.
	Desk only draws what is placed in `content`, so neither does this page."""
	order = {kind: [] for kind in WIDGET_NAME_KEYS}
	try:
		blocks = json.loads(workspace.content or "[]")
	except ValueError:
		return order
	keys = WIDGET_NAME_KEYS
	for block in blocks:
		kind = block.get("type")
		if kind in keys:
			name = (block.get("data") or {}).get(keys[kind])
			if name:
				order[kind].append(name)
	return order


QUICK_LIST_ROWS = 5


def quick_list_data(row):
	"""A workspace Quick List: the latest records of its DocType matching its
	filters, as Desk shows them, through get_list so only what the user may
	read. None if the list can't be read."""
	meta = frappe.get_meta(row.document_type)
	filters = [
		list(f)[:4] for f in frappe.parse_json(row.quick_list_filter or "[]") or [] if isinstance(f, list)
	]
	title_field = meta.title_field if meta.title_field and meta.has_field(meta.title_field) else None
	fields = ["name", "modified"] + ([title_field] if title_field else [])
	try:
		records = frappe.get_list(
			row.document_type, filters=filters, fields=fields, order_by="modified desc", limit=QUICK_LIST_ROWS
		)
	except frappe.PermissionError:
		return None
	return {
		"filters": filters,
		"records": [
			{"name": r.name, "title": (r.get(title_field) if title_field else None) or r.name, "modified": r.modified}
			for r in records
		],
	}


def custom_block_content(block_name):
	"""A Custom HTML Block's html, css and script for a user Desk would show it
	to (read permission and its roles, as Desk checks), else None."""
	if not frappe.db.exists("Custom HTML Block", block_name):
		return None
	block = frappe.get_doc("Custom HTML Block", block_name)
	if not frappe.has_permission("Custom HTML Block", doc=block):
		return None
	allowed = {r.role for r in block.roles}
	if allowed and not allowed & set(frappe.get_roles()):
		return None
	return {"html": block.html or "", "style": block.style or "", "script": block.script or ""}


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


def shortcut_url(row):
	"""A URL shortcut's address when it is a page on this site ("/route") or an
	http(s) link; anything else (javascript:, "//host") is left out."""
	url = (row.url or "").strip()
	if url.startswith("/") and not url.startswith("//"):
		return url
	if url.lower().startswith(("http://", "https://")):
		return url
	return None


@frappe.whitelist(methods=["GET"])
def get_module_page(module: str, workspace: str | None = None):
	"""One of a module's workspace pages, built from that Desk workspace: number
	cards (each opening its filtered list), charts, shortcuts and link cards,
	each only if the user may see it there. Without `workspace`, the first."""
	mod = next((m for m in get_app_modules() if m["name"] == module), None)
	if not mod:
		frappe.throw(_("Not permitted"), frappe.PermissionError)
	entry = next((w for w in mod["workspaces"] if w["name"] == workspace), None) if workspace else None
	if workspace and not entry:
		frappe.throw(_("Not permitted"), frappe.PermissionError)
	entry = entry or (mod["workspaces"][0] if mod["workspaces"] else None)

	page = {"name": mod["name"], "label": mod["label"], "icon": mod["icon"], "color": mod["color"], "workspace": entry}
	workspace = readable_workspace(entry["name"]) if entry else None
	if not workspace:
		return {
			**page,
			"blocks": [],
			"number_cards": [],
			"charts": [],
			"shortcuts": [],
			"cards": [],
			"quick_lists": [],
			"custom_blocks": [],
		}

	order = workspace_block_order(workspace)
	routes = {i["doctype_name"]: i["route"] for i in mod["doctypes"]}
	by_label = lambda rows, field: {getattr(r, field): r for r in rows or []}  # noqa: E731

	number_cards = []
	cards_by_label = by_label(workspace.number_cards, "label")
	for label in order["number_card"]:
		row = cards_by_label.get(label)
		value = number_card_value(row.number_card_name) if row else None
		if value is None:
			continue
		card = frappe.db.get_value(
			"Number Card", row.number_card_name, ["color", "type", "document_type", "filters_json"], as_dict=True
		)
		route, filters = None, None
		if (card.type or "Document Type") == "Document Type" and card.document_type in routes:
			# The list opens with the same filters the card counts with.
			route = routes[card.document_type]
			filters = [list(f)[:4] for f in frappe.parse_json(card.filters_json or "[]") or [] if isinstance(f, list)]
		number_cards.append(
			{
				"label": label,
				"value": value,
				"color": card.color or None,
				"route": route,
				"filters": filters,
				"stats": number_card_stats(row.number_card_name, value),
			}
		)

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
		url = shortcut_url(row) if row and row.type == "URL" else None
		if url:
			# A URL shortcut (a Web Page, another site...) opens that address as is.
			shortcuts.append(
				{
					"label": label,
					"url": url,
					"external": not url.startswith("/"),
					"color": (row.color or "").lower() or None,
				}
			)
			continue
		if row and not (row.type == "DocType" and row.link_to in routes):
			# Desk-only shortcuts (a report, a page, a settings form) still show,
			# and open in Desk, as Desk's own workspace shows them.
			href = desk_shortcut_href(row)
			if href:
				shortcuts.append(
					{
						"label": label,
						"url": href,
						"external": False,
						"desk": True,
						"color": (row.color or "").lower() or None,
					}
				)
			continue
		if not row:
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
		{
			"label": label,
			"links": [
				{
					"label": l["label"],
					"route": l["route"],
					"icon": doctype_icon(l["doctype_name"]),
					# Only the records this user can open, as on the number cards.
					"count": shortcut_count(l["doctype_name"], None),
				}
				for l in link_cards[label]["links"]
			],
		}
		for label in order["card"]
		if label in link_cards
	]

	quick_lists = []
	quick_lists_by_label = by_label(workspace.quick_lists, "label")
	for label in order["quick_list"]:
		row = quick_lists_by_label.get(label)
		if row and row.document_type in routes:
			data = quick_list_data(row)
			if data is not None:
				quick_lists.append({"label": label, "route": routes[row.document_type], **data})

	custom_blocks = []
	custom_by_label = by_label(workspace.custom_blocks, "label")
	for label in order["custom_block"]:
		row = custom_by_label.get(label)
		block = custom_block_content(row.custom_block_name) if row else None
		if block:
			custom_blocks.append({"label": label, **block})

	# Desk's layout, block by block: headings and paragraphs between the widgets,
	# each widget named by its label, so the page can group them in Desk's order.
	shown = {
		"number_card": {c["label"] for c in number_cards},
		"chart": {c["label"] for c in charts},
		"shortcut": {c["label"] for c in shortcuts},
		"card": {c["label"] for c in cards},
		"quick_list": {c["label"] for c in quick_lists},
		"custom_block": {c["label"] for c in custom_blocks},
	}
	name_keys = WIDGET_NAME_KEYS
	blocks = []
	for kind, data in workspace_blocks(workspace):
		if kind in ("header", "paragraph"):
			text = block_text(data)
			if text:
				blocks.append({"type": kind, "text": text})
		elif kind in name_keys and data.get(name_keys[kind]) in shown[kind]:
			blocks.append({"type": kind, "label": data[name_keys[kind]]})
	# A heading left with nothing under it (its widgets hidden from this user) goes too.
	blocks = [
		block
		for index, block in enumerate(blocks)
		if block["type"] != "header"
		or (index + 1 < len(blocks) and blocks[index + 1]["type"] not in ("header",))
	]

	return {
		**page,
		"can_add_cards": can_add_number_card(workspace),
		"blocks": blocks,
		"number_cards": number_cards,
		"charts": charts,
		"shortcuts": shortcuts,
		"cards": cards,
		"quick_lists": quick_lists,
		"custom_blocks": custom_blocks,
	}


@frappe.whitelist(methods=["GET"])
def get_client_scripts(doctype: str):
	"""The enabled Form Client Scripts of a DocType and of its child tables, for
	the Vue form to run as Desk would. Desk hands these to anyone who can open
	the form, so the same read permission is asked here."""
	if not frappe.has_permission(doctype, "read"):
		frappe.throw(_("Not permitted"), frappe.PermissionError)
	doctypes = [doctype] + [
		df.options for df in frappe.get_meta(doctype).get_table_fields() if df.options
	]
	scripts = frappe.get_all(
		"Client Script",
		filters={"dt": ["in", doctypes], "enabled": 1},
		fields=["name", "dt", "view", "script"],
		order_by="creation asc",
	)
	# List view scripts belong to Desk's list page; an empty view means Form.
	# The user's own roles go along because scripts ask frappe.user.has_role(),
	# which Desk answers from its boot data.
	return {
		"scripts": [
			{"name": s.name, "dt": s.dt, "script": s.script} for s in scripts if s.view != "List"
		],
		"roles": frappe.get_roles(),
	}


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
	Returns { name: title } for records the user may read that have a title,
	when the doctype shows titles in Link fields."""
	names = frappe.parse_json(names) or []
	names = [n for n in names if isinstance(n, str)][:500]
	if not names or not frappe.db.exists("DocType", doctype):
		return {}

	meta = frappe.get_meta(doctype)
	title_field = meta.title_field
	if not title_field or title_field == "name":
		return {}
	# As Desk: a Link shows the record's title only when its doctype ticks "Show
	# Title in Link Fields". People are the exception: Desk names users everywhere.
	if not meta.show_title_field_in_link and doctype != "User":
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


# --- Adding a number card from the kit -----------------------------------------
# The same two rights Desk needs: create a Number Card (System Manager or
# Dashboard Manager) and edit the workspace (a Workspace Manager for a public
# one, anyone for their own private page). Frappe checks both again on save.

CARD_FUNCTIONS = ("Count", "Sum", "Average", "Minimum", "Maximum")
FILTER_OPERATORS = ("=", "!=", ">", "<", ">=", "<=", "like", "not like", "is")
NUMERIC_FIELDTYPES = ("Int", "Float", "Currency", "Percent", "Duration")


def can_edit_workspace(workspace):
	if not workspace.public:
		return workspace.for_user == frappe.session.user
	return "Workspace Manager" in frappe.get_roles()


def can_add_number_card(workspace):
	# App-shipped workspaces only change through their app; Desk refuses edits.
	if workspace.get("standard"):
		return False
	return bool(frappe.has_permission("Number Card", "create")) and can_edit_workspace(workspace)


def card_filters(doctype, filters):
	"""[[field, operator, value]] from the form, checked against the DocType,
	in the [doctype, field, operator, value, False] shape Number Cards store."""
	meta = frappe.get_meta(doctype)
	allowed = {f.fieldname for f in meta.fields} | set(default_fields)
	rows = []
	for row in frappe.parse_json(filters or "[]") or []:
		if not isinstance(row, list) or len(row) != 3:
			frappe.throw(_("Each filter needs a field, a condition and a value."))
		field, operator, value = row
		if field not in allowed:
			frappe.throw(_("{0} has no field {1}.").format(doctype, field))
		if operator not in FILTER_OPERATORS:
			frappe.throw(_("Unknown condition {0}.").format(operator))
		rows.append([doctype, field, operator, value, False])
	return rows


@frappe.whitelist(methods=["POST"])
def add_number_card(
	module: str,
	workspace: str,
	label: str,
	document_type: str,
	function: str = "Count",
	aggregate_field: str | None = None,
	filters: str | None = None,
	color: str | None = None,
):
	"""Create a Number Card and place it at the end of one of the module's
	workspaces, so Desk and this app both show it."""
	mod = next((m for m in get_app_modules() if m["name"] == module), None)
	if not mod or not any(w["name"] == workspace for w in mod["workspaces"]):
		frappe.throw(_("Not permitted"), frappe.PermissionError)
	ws = frappe.get_doc("Workspace", workspace)
	if not can_add_number_card(ws):
		frappe.throw(_("You can't add cards to this workspace."), frappe.PermissionError)

	label = (label or "").strip()
	if not label:
		frappe.throw(_("Give the card a label."))
	if any(row.label == label for row in ws.number_cards):
		frappe.throw(_("This workspace already has a card called {0}.").format(label))
	if not listable_doctype(document_type):
		frappe.throw(_("Not permitted"), frappe.PermissionError)
	if function not in CARD_FUNCTIONS:
		frappe.throw(_("Unknown function {0}.").format(function))
	if function != "Count":
		field = frappe.get_meta(document_type).get_field(aggregate_field or "")
		if not field or field.fieldtype not in NUMERIC_FIELDTYPES:
			frappe.throw(_("Choose a number field to {0}.").format(_(function).lower()))
	else:
		aggregate_field = None
	if color and not re.fullmatch(r"#[0-9a-fA-F]{6}", color):
		color = None

	card = frappe.get_doc(
		{
			"doctype": "Number Card",
			"label": label,
			"type": "Document Type",
			"document_type": document_type,
			"function": function,
			"aggregate_function_based_on": aggregate_field,
			"filters_json": json.dumps(card_filters(document_type, filters)),
			"is_public": 1,
			"color": color,
		}
	).insert()

	ws.append("number_cards", {"label": label, "number_card_name": card.name})
	blocks = json.loads(ws.content or "[]")
	blocks.append(
		{"id": frappe.generate_hash(length=10), "type": "number_card", "data": {"number_card_name": label, "col": 3}}
	)
	ws.content = json.dumps(blocks)
	ws.save()
	return {"name": card.name, "label": label}


# --- Form connections ------------------------------------------------------------
# Desk's Connections: the DocTypes linked to a record, from the same setup Desk
# reads (the DocType's Connections table, its dashboard file and hooks).


def linked_count(doctype, filters):
	"""Records of `doctype` matching `filters` that this user may read."""
	try:
		rows = frappe.get_list(doctype, filters=filters, fields=[{"COUNT": "*", "as": "count"}], order_by=None)
	except frappe.PermissionError:
		return None
	except Exception:
		# A Connections row pointing at a field that no longer exists must not
		# break the whole form; that one connection is left out instead.
		return None
	return rows[0]["count"] if rows else 0


def form_connection_items(doc):
	"""(group label, linked DocType, filters, field to prefill) for each of a
	record's Desk connections the user may read. Filters are built here, never
	taken from the browser, so they can only find records linked to `doc`."""
	data = frappe.get_meta(doc.doctype).get_dashboard_data()
	non_standard = data.non_standard_fieldnames or {}
	internal = data.internal_links or {}
	for group in data.transactions or []:
		for linked in group.get("items") or []:
			if not frappe.db.exists("DocType", linked) or not frappe.has_permission(linked, "read"):
				continue
			if linked in internal:
				# Records this one points to from one of its own child tables.
				table_fieldname, link_fieldname = internal[linked][:2]
				names = sorted({row.get(link_fieldname) for row in doc.get(table_fieldname) or [] if row.get(link_fieldname)})
				if not names:
					continue
				yield group.get("label") or "", linked, [[linked, "name", "in", names]], None
			else:
				fieldname = (group.get("fieldnames") or {}).get(linked) or non_standard.get(linked) or data.fieldname
				if not fieldname:
					continue
				new_field = fieldname if frappe.get_meta(linked).has_field(fieldname) else None
				yield group.get("label") or "", linked, [[linked, fieldname, "=", doc.name]], new_field


@frappe.whitelist(methods=["GET"])
def get_form_connections(doctype: str, name: str):
	"""Connections for one record, grouped as Desk groups them. Each item gives
	the filter that finds the linked records, so the list can open with it, and
	the field to prefill when making a new one (external links only)."""
	doc = frappe.get_doc(doctype, name)
	doc.check_permission("read")

	groups = {}
	for label, linked, filters, new_field in form_connection_items(doc):
		count = linked_count(linked, filters)
		if count is None:
			continue
		groups.setdefault(label, []).append(
			{"doctype": linked, "count": count, "filters": filters, "new_field": new_field}
		)
	return {"groups": [{"label": label, "items": items} for label, items in groups.items()]}


@frappe.whitelist(methods=["GET"])
def get_connection_records(doctype: str, name: str, link_doctype: str, limit: int = 5):
	"""The newest records behind one connection, so its card can open into a
	list of them. get_list applies the user's own permissions, as the count does."""
	doc = frappe.get_doc(doctype, name)
	doc.check_permission("read")
	filters = next((f for _label, linked, f, _new in form_connection_items(doc) if linked == link_doctype), None)
	if filters is None:
		frappe.throw(_("{0} is not connected to {1}.").format(link_doctype, doctype))

	meta = frappe.get_meta(link_doctype)
	title_field = meta.title_field if meta.title_field and meta.has_field(meta.title_field) else None
	fields = ["name", "creation"] + ([title_field] if title_field else [])
	rows = frappe.get_list(
		link_doctype,
		filters=filters,
		fields=fields,
		order_by="creation desc",
		limit_page_length=min(max(cint(limit), 1), 20),
	)
	return [
		{"name": r.name, "title": r.get(title_field) if title_field else None, "creation": r.creation}
		for r in rows
	]


@frappe.whitelist(methods=["POST"])
def remove_number_card(module: str, workspace: str, label: str):
	"""Take a number card off one of the module's workspaces, as removing it in
	Desk's editor does. The Number Card itself is kept: another workspace or
	dashboard may still show it."""
	mod = next((m for m in get_app_modules() if m["name"] == module), None)
	if not mod or not any(w["name"] == workspace for w in mod["workspaces"]):
		frappe.throw(_("Not permitted"), frappe.PermissionError)
	ws = frappe.get_doc("Workspace", workspace)
	if not can_add_number_card(ws):
		frappe.throw(_("You can't change the cards on this workspace."), frappe.PermissionError)
	if not any(row.label == label for row in ws.number_cards):
		frappe.throw(_("This workspace has no card called {0}.").format(label))

	ws.number_cards = [row for row in ws.number_cards if row.label != label]
	blocks = json.loads(ws.content or "[]")
	ws.content = json.dumps(
		[
			block
			for block in blocks
			if not (block.get("type") == "number_card" and (block.get("data") or {}).get("number_card_name") == label)
		]
	)
	ws.save()
	return {"label": label}
