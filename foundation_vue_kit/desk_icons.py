import frappe


def boot_session(bootinfo):
	"""The Desk sidebars and workspaces the Vue app shows this user (casefolded),
	for desk_icons.bundle.js: a desktop icon for one of them opens the Vue app
	instead. Workspaces too, because newer v16 links an icon to a workspace rather
	than its sidebar. Only what get_app_modules gives this user, so nothing they
	may not open is named. Left out on any error, so Desk's icons then simply open
	Desk as before."""
	if frappe.session.user == "Guest":
		return
	try:
		from foundation_vue_kit.api import get_app_modules

		names = set()
		for mod in get_app_modules():
			if mod.get("desk"):
				names.add(mod["name"].casefold())
			names.update(mod.get("members") or {})
			names.update(page["name"].casefold() for page in mod.get("workspaces") or [] if page.get("name"))
		bootinfo["vue_kit_sidebars"] = sorted(names)
	except Exception:
		frappe.log_error(title="Foundation Vue Kit: could not list sidebars for Desk icons")
