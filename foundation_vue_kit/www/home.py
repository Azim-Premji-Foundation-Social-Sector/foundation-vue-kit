import frappe
import frappe.sessions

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
	# Scripts that other installed apps register through the `vue_kit_include_js`
	# hook: the frontend loads them before it starts, so they can add per-DocType
	# form behaviour (see frontend/src/hooks/formHooks.js).
	context.boot["vue_kit_scripts"] = frappe.get_hooks("vue_kit_include_js")
	return context
