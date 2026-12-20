import frappe
from frappe.tests import IntegrationTestCase

from foundation_vue_kit import api
from foundation_vue_kit.spa import SPA_PAGES, get_doctype_routes


class TestApi(IntegrationTestCase):
	def test_branding_has_an_app_name(self):
		self.assertTrue(api.get_app_branding()["app_name"])

	def test_branding_falls_back_when_fields_are_empty(self):
		settings = frappe.get_doc("App Setting")
		settings.update({"app_name": "Test App", "organisation_name": None, "default_theme": "Dark"})
		settings.save()
		branding = api.get_app_branding()
		self.assertEqual(branding["organisation_name"], "Test App")
		self.assertEqual(branding["default_theme"], "dark")

	def test_login_settings_style_is_a_number(self):
		self.assertIsInstance(api.get_login_settings()["login_page_style"], int)

	def test_guest_has_no_session_user(self):
		with self.set_user("Guest"):
			self.assertIsNone(api.get_session_user())

	def test_guest_cannot_list_modules(self):
		with self.set_user("Guest"):
			self.assertRaises(frappe.PermissionError, api.get_app_modules)

	def test_settings_doctypes_are_routable(self):
		self.assertIn("app-module-setting", get_doctype_routes())
		self.assertTrue({"home", "login", "app-settings"} <= SPA_PAGES)

	def test_brand_color_rejects_anything_but_hex(self):
		self.assertEqual(api.brand_color("#ABC"), "#aabbcc")
		self.assertEqual(api.brand_color("#0f6e66"), "#0f6e66")
		# The value lands in a CSS variable, so anything else must fall back.
		for bad in (None, "", "red", "#12345", "#1e4f9c;background:url(x)"):
			self.assertEqual(api.brand_color(bad), api.DEFAULT_BRAND_COLOR)

	def test_guest_cannot_open_a_module_page(self):
		with self.set_user("Guest"):
			self.assertRaises(frappe.PermissionError, api.get_module_page, "anything")
