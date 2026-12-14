import frappe
from frappe.website.page_renderers.base_renderer import BaseRenderer
from frappe.website.page_renderers.template_page import TemplatePage

SPA_ENTRY_PAGE = "home"
SPA_PAGES = {"home", "login", "app-settings", "nwp-dashboard", "module"}


def get_doctype_routes() -> set[str]:
	"""Route slugs of the doctypes the SPA opens: module Links plus settings doctypes."""
	from foundation_vue_kit.api import SETTINGS_DOCTYPES

	rows = frappe.get_all(
		"App Module DocType Item",
		filters={"parenttype": "App Module Setting", "item_type": "Link"},
		fields=["route", "doctype_name"],
		ignore_permissions=True,
	)
	routes = {
		row.route or frappe.scrub(row.doctype_name).replace("_", "-") for row in rows if row.doctype_name
	}
	return routes | {frappe.scrub(doctype).replace("_", "-") for doctype in SETTINGS_DOCTYPES}


class SpaPage(BaseRenderer):
	"""Serves the SPA entry page for every client-side route, so a refresh or a
	direct link to /home, /login or /<doctype>/<record> opens the app."""

	def can_render(self):
		first_segment = self.path.split("/", 1)[0]
		return first_segment in SPA_PAGES or first_segment in get_doctype_routes()

	def render(self):
		page = TemplatePage(SPA_ENTRY_PAGE, self.http_status_code)
		page.can_render()
		return page.render()
