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

	def make_module(self, **values):
		return frappe.get_doc(
			{"doctype": "App Module Setting", "module_name": "test-ws", "label": "Test WS", "enabled": 1, **values}
		).insert()

	def test_workspace_row_starts_with_desk_values_and_keeps_edits(self):
		desk = frappe.db.get_value("Workspace", "Email", ["title", "icon"], as_dict=True)
		module = self.make_module(workspaces=[{"workspace": "Email"}])
		row = module.workspaces[0]
		self.assertEqual((row.label, row.icon), (desk.title, desk.icon))
		row.label, row.icon = "Mail Desk", "inbox"
		module.save()
		module.reload()
		self.assertEqual((module.workspaces[0].label, module.workspaces[0].icon), ("Mail Desk", "inbox"))

	def test_module_page_refuses_a_workspace_the_module_does_not_list(self):
		module = self.make_module(workspaces=[{"workspace": "Email"}])
		self.assertEqual(api.get_module_page(module.name)["workspace"]["name"], "Email")
		self.assertRaises(frappe.PermissionError, api.get_module_page, module.name, "Users")

	def make_workspace(self):
		return frappe.get_doc(
			{"doctype": "Workspace", "label": "Test Cards", "title": "Test Cards", "public": 1, "module": "Foundation Vue Kit", "content": "[]"}
		).insert(ignore_permissions=True)

	def test_number_card_added_from_the_kit_lands_in_the_desk_workspace(self):
		workspace = self.make_workspace()
		module = self.make_module(workspaces=[{"workspace": workspace.name}], doctypes=[{"item_type": "Link", "doctype_name": "ToDo"}])
		api.add_number_card(module.name, workspace.name, "Open Todos", "ToDo", filters='[["status", "=", "Open"]]')
		self.assertEqual([row.label for row in frappe.get_doc("Workspace", workspace.name).number_cards], ["Open Todos"])
		card = api.get_module_page(module.name, workspace.name)["number_cards"][0]
		self.assertEqual((card["route"], card["filters"]), ("todo", [["ToDo", "status", "=", "Open"]]))

	def test_only_users_desk_lets_edit_the_workspace_may_add_cards(self):
		workspace = self.make_workspace()
		module = self.make_module(workspaces=[{"workspace": workspace.name}], doctypes=[{"item_type": "Link", "doctype_name": "ToDo"}])
		user = frappe.get_doc(
			{"doctype": "User", "email": "test.nocards@example.com", "first_name": "Test", "send_welcome_email": 0, "roles": [{"role": "Desk User"}]}
		).insert(ignore_permissions=True)
		with self.set_user(user.name):
			self.assertFalse(api.get_module_page(module.name, workspace.name)["can_add_cards"])
			self.assertRaises(frappe.PermissionError, api.add_number_card, module.name, workspace.name, "Sneaky", "ToDo")

	def test_form_connections_follow_the_doctypes_desk_setup(self):
		groups = api.get_form_connections("User", "Administrator")["groups"]
		item = next(i for g in groups for i in g["items"] if i["doctype"] == "Activity Log")
		self.assertEqual(item["filters"], [["Activity Log", "user", "=", "Administrator"]])
		self.assertEqual(item["new_field"], "user")

	def test_guest_cannot_read_form_connections(self):
		with self.set_user("Guest"):
			self.assertRaises(frappe.PermissionError, api.get_form_connections, "User", "Administrator")

	def test_connection_records_list_only_records_linked_to_this_one(self):
		rows = api.get_connection_records("User", "Administrator", "Activity Log", limit=3)
		self.assertLessEqual(len(rows), 3)
		for row in rows:
			self.assertEqual(frappe.db.get_value("Activity Log", row["name"], "user"), "Administrator")
		self.assertRaises(frappe.ValidationError, api.get_connection_records, "User", "Administrator", "Module Def")

	def make_client_script(self, dt, view="Form", enabled=1):
		return frappe.get_doc(
			{
				"doctype": "Client Script",
				"__newname": f"Test Kit {dt} {view} {enabled}",
				"dt": dt,
				"view": view,
				"enabled": enabled,
				"script": "// test",
			}
		).insert(ignore_permissions=True)

	def test_form_gets_its_enabled_form_scripts_and_its_child_tables(self):
		form = self.make_client_script("User")
		child = self.make_client_script("Has Role")
		list_view = self.make_client_script("User", view="List")
		disabled = self.make_client_script("User", enabled=0)
		other = self.make_client_script("ToDo")
		result = api.get_client_scripts("User")
		names = {s["name"] for s in result["scripts"]}
		self.assertTrue({form.name, child.name} <= names)
		self.assertFalse({list_view.name, disabled.name, other.name} & names)
		self.assertIn("System Manager", result["roles"])

	def test_guest_cannot_read_client_scripts(self):
		with self.set_user("Guest"):
			self.assertRaises(frappe.PermissionError, api.get_client_scripts, "ToDo")

	def test_sidebar_link_filters_are_read_as_list_filters(self):
		self.assertEqual(api.sidebar_filters('[["ToDo", "status", "=", "Open"]]'), [["ToDo", "status", "=", "Open"]])
		for bad in (None, "", "[]", "not json", '{"status": "Open"}'):
			self.assertIsNone(api.sidebar_filters(bad))

	def test_custom_html_block_follows_its_roles(self):
		block = frappe.get_doc(
			{"doctype": "Custom HTML Block", "__newname": "Test Kit Block", "html": "<b>Hi</b>"}
		).insert(ignore_permissions=True)
		self.assertEqual(api.custom_block_content(block.name)["html"], "<b>Hi</b>")
		block.append("roles", {"role": "System Manager"})
		block.save(ignore_permissions=True)
		user = frappe.get_doc(
			{"doctype": "User", "email": "test.kitblock@example.com", "first_name": "Test", "send_welcome_email": 0, "roles": [{"role": "Website Manager"}]}
		).insert(ignore_permissions=True)
		with self.set_user(user.name):
			self.assertIsNone(api.custom_block_content(block.name))

	def make_desk_module(self):
		frappe.get_doc(
			{"doctype": "Module Def", "module_name": "Test Desk Mod", "app_name": "foundation_vue_kit", "custom": 1}
		).insert()
		frappe.get_doc(
			{"doctype": "Workspace", "label": "Test Desk Page", "title": "Test Desk Page", "public": 1, "module": "Test Desk Mod", "content": "[]"}
		).insert(ignore_permissions=True)
		return "Test Desk Mod"

	def test_a_desk_module_shows_without_any_setup(self):
		name = self.make_desk_module()
		mod = next((m for m in api.get_app_modules() if m["name"] == name), None)
		self.assertTrue(mod and mod["desk"])
		self.assertIn("Test Desk Page", [w["name"] for w in mod["workspaces"]])

	def test_framework_modules_stay_in_desk(self):
		self.assertNotIn("Email", [m["name"] for m in api.get_app_modules() if m.get("desk")])

	def test_a_setting_renames_or_hides_a_desk_module_without_a_second_tile(self):
		name = self.make_desk_module()
		setting = frappe.get_doc({"doctype": "App Module Setting", "module_name": name, "label": "Renamed", "enabled": 1}).insert()
		self.assertEqual([m["name"] for m in api.get_app_modules() if m["label"] == "Renamed"], [name])
		setting.enabled = 0
		setting.save()
		self.assertNotIn(name, [m["name"] for m in api.get_app_modules()])

	def test_removing_a_card_takes_it_off_the_workspace_but_keeps_the_card(self):
		workspace = self.make_workspace()
		module = self.make_module(workspaces=[{"workspace": workspace.name}], doctypes=[{"item_type": "Link", "doctype_name": "ToDo"}])
		card = api.add_number_card(module.name, workspace.name, "Open Todos", "ToDo")
		api.remove_number_card(module.name, workspace.name, "Open Todos")
		self.assertEqual(frappe.get_doc("Workspace", workspace.name).number_cards, [])
		self.assertTrue(frappe.db.exists("Number Card", card["name"]))

	def test_link_titles_only_where_desk_shows_them(self):
		# Note has a title field but doesn't tick "Show Title in Link Fields":
		# Desk shows its ID in a Link, so no title comes back.
		note = frappe.get_doc({"doctype": "Note", "title": "Kit link title test"}).insert()
		self.assertEqual(api.get_link_titles("Note", frappe.as_json([note.name])), {})

	def test_link_titles_name_users(self):
		self.assertEqual(
			api.get_link_titles("User", frappe.as_json(["Administrator"])), {"Administrator": "Administrator"}
		)

	def test_folder_icons_lead_to_sidebars_or_their_workspaces(self):
		# Up to v16.49 a folder's icons name sidebars; later ones name workspaces,
		# which lead to the sidebar that holds them. Unknown names lead nowhere.
		modules = [
			{"name": "Custom Workspaces", "desk": True, "workspaces": [{"name": "Health"}, {"name": "Master"}]},
			{"name": "Health Notes", "desk": True, "workspaces": [{"name": "Health Notes"}]},
			{"name": "Own Module", "desk": False, "workspaces": [{"name": "Reports"}]},
		]
		self.assertEqual(
			api.folder_member_keys(["health", "master", "health notes", "system", "reports"], modules),
			["custom workspaces", "health notes"],
		)
		self.assertEqual(api.folder_member_keys(["health notes"], modules), ["health notes"])
