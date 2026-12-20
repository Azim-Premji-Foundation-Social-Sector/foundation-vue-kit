import frappe


def execute():
	"""App Module Setting's single Workspace link became the Workspaces table;
	carry each module's old link over as its first row."""
	for name, workspace in frappe.get_all(
		"App Module Setting", filters={"workspace": ["is", "set"]}, fields=["name", "workspace"], as_list=True
	):
		doc = frappe.get_doc("App Module Setting", name)
		if not any(row.workspace == workspace for row in doc.workspaces):
			doc.append("workspaces", {"workspace": workspace})
		doc.workspace = None
		doc.save(ignore_permissions=True)
