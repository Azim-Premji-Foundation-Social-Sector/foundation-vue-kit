import frappe
from frappe.tests import IntegrationTestCase

from foundation_vue_kit import api
from foundation_vue_kit.spa import SPA_PAGES, get_doctype_routes


class TestApi(IntegrationTestCase):
	def test_branding_has_an_app_name(self):
		self.assertTrue(api.get_app_branding()["app_name"])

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

	def test_guest_cannot_ask_create_permissions(self):
		with self.set_user("Guest"):
			self.assertRaises(frappe.PermissionError, api.get_create_permissions, '["ToDo"]')

	def test_create_permissions_cover_known_doctypes_only(self):
		result = api.get_create_permissions('["ToDo", "No Such Doctype", 5]')
		self.assertEqual(set(result), {"ToDo", "No Such Doctype"})
		self.assertTrue(result["ToDo"])
		self.assertFalse(result["No Such Doctype"])
