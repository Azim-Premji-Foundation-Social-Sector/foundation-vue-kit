import frappe
from frappe.utils.caching import site_cache
from frappe.website.page_renderers.base_renderer import BaseRenderer
from frappe.website.page_renderers.template_page import TemplatePage

SPA_ENTRY_PAGE = "home"
SPA_PAGES = {"home", "login", "app-settings", "module", "outbox", "open"}


def doctype_slug(doctype: str) -> str:
	return frappe.scrub(doctype).replace("_", "-")


# Every website request asks this, so the answer is kept for a few minutes: a
# DocType made in Desk opens by direct link (or refresh) after that long, and
# straight away when reached from inside the app.
@site_cache(ttl=300)
def get_doctype_routes() -> set[str]:
	"""Route slugs of the doctypes the SPA opens: module Links, settings doctypes,
	and the doctypes of the site's own modules (made in Desk, or from an app
	other than Frappe), which is where Home's Desk modules come from. Frappe's
	own doctypes are left out so /contact, /blog and the like stay website pages."""
	from foundation_vue_kit.api import FRAMEWORK_APPS, SETTINGS_DOCTYPES

	rows = frappe.get_all(
		"App Module DocType Item",
		filters={"parenttype": "App Module Setting", "item_type": "Link"},
		fields=["route", "doctype_name"],
		ignore_permissions=True,
	)
	routes = {row.route or doctype_slug(row.doctype_name) for row in rows if row.doctype_name}
	routes |= {doctype_slug(doctype) for doctype in SETTINGS_DOCTYPES}

	own_modules = {
		m.name
		for m in frappe.get_all("Module Def", fields=["name", "app_name", "custom"], ignore_permissions=True)
		if m.custom or m.app_name not in FRAMEWORK_APPS
	}
	doctypes = frappe.get_all(
		"DocType",
		filters={"istable": 0, "issingle": 0, "module": ["in", list(own_modules) or [""]]},
		pluck="name",
		ignore_permissions=True,
	)
	# A website page already living at that address keeps it.
	taken = set(frappe.get_all("Web Page", pluck="route", ignore_permissions=True)) | set(
		frappe.get_all("Web Form", pluck="route", ignore_permissions=True)
	)
	routes |= {doctype_slug(d) for d in doctypes if doctype_slug(d) not in taken}
	return routes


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
