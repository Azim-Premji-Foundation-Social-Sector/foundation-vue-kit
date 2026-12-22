import frappe
import frappe.sessions

from foundation_vue_kit.api import desk_icon_sprites, offline_enabled

# The CSRF token below is per session: a cached copy of this page would hand
# the first visitor's token to everyone after them.
no_cache = 1


def get_context(context):
	"""Frappe's website boot data leaves out the CSRF token (a desk concern),
	but frappe-ui sends API calls as POSTs, which Frappe checks against the
	session's token whenever one exists. frappe.www.desk adds it the same way."""
	if context.boot is None:
		context.boot = {}
	context.boot["csrf_token"] = frappe.sessions.get_csrf_token()
	# Home sends Desk users on to Desk's desktop; website users have no Desk.
	context.boot["desk_user"] = (
		frappe.session.user != "Guest"
		and frappe.get_cached_value("User", frappe.session.user, "user_type") == "System User"
	)
	# Read before any script runs: with offline mode off, the app doesn't wrap
	# fetch, register its service worker or keep data on the device.
	context.boot["offline_enabled"] = offline_enabled()
	# Desk's icon sets, so an icon picked in Desk draws here as it does there.
	context.boot["desk_icon_sprites"] = desk_icon_sprites()
	return context
