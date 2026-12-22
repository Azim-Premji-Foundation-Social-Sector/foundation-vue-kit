import frappe


def boot_session(bootinfo):
	"""The Desk sidebars the Vue app shows this user (casefolded), for
	desk_icons.bundle.js: a desktop icon for one of them opens the Vue app instead.
	Left out on any error, so Desk's icons then simply open Desk as before."""
	if frappe.session.user == "Guest":
		return
	try:
		from foundation_vue_kit.api import get_app_modules

		names = set()
		for mod in get_app_modules():
			if mod.get("desk"):
				names.add(mod["name"].casefold())
			names.update(mod.get("members") or {})
		bootinfo["vue_kit_sidebars"] = sorted(names)
	except Exception:
		frappe.log_error(title="Foundation Vue Kit: could not list sidebars for Desk icons")
