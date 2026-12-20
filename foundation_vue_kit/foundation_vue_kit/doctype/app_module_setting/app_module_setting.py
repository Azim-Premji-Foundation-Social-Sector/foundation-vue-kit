# Copyright (c) 2026, Azim Premji Foundation and contributors
# For license information, please see license.txt

import frappe
from frappe import _
from frappe.model.document import Document


# Desk's workspace indicator colours, mapped onto this app's six tile colours.
DESK_COLORS = {
	"blue": "Blue",
	"light-blue": "Blue",
	"cyan": "Blue",
	"green": "Green",
	"orange": "Orange",
	"yellow": "Orange",
	"red": "Red",
	"pink": "Red",
	"purple": "Purple",
	"gray": "Gray",
	"grey": "Gray",
	"darkgrey": "Gray",
}


class AppModuleSetting(Document):
	def validate(self):
		self.validate_sidebar_items()
		self.fill_workspace_rows()

	def fill_workspace_rows(self):
		"""Each workspace row starts with the name, icon and colour it has in Desk;
		the admin can change them afterwards, and a changed value is kept."""
		seen = set()
		for row in self.get("workspaces") or []:
			if row.workspace in seen:
				frappe.throw(_("Row {0}: workspace {1} is already listed.").format(row.idx, row.workspace))
			seen.add(row.workspace)
			desk = frappe.db.get_value(
				"Workspace", row.workspace, ["title", "label", "icon", "indicator_color"], as_dict=True
			)
			if not desk:
				continue
			row.label = row.label or desk.title or desk.label or row.workspace
			row.icon = row.icon or desk.icon or self.icon
			row.color = row.color or DESK_COLORS.get((desk.indicator_color or "").lower()) or self.color

	def validate_sidebar_items(self):
		"""Sidebar items are Links, Pages (one of the app's own pages), Section Breaks (group headings) and Spacers.
		A Link can be a child - shown indented - under the Link or the Section
		Break above it, so it needs something above it to hang from."""
		has_parent_above = False
		for row in self.doctypes or []:
			kind = row.item_type or "Link"
			if kind == "Link":
				if not row.doctype_name:
					frappe.throw(_("Row {0}: choose the DocType this item opens.").format(row.idx))
				if row.child and not has_parent_above:
					frappe.throw(
						_(
							"Row {0}: a child item is shown indented under the Link or Section Break above it, but there's nothing above it yet."
						).format(row.idx)
					)
				has_parent_above = True
			elif kind == "Page":
				if not (row.route or "").strip() or not (row.label or "").strip():
					frappe.throw(
						_("Row {0}: a Page needs a label and the route of the page it opens.").format(row.idx)
					)
				if row.child:
					frappe.throw(_("Row {0}: only a Link can be a child item.").format(row.idx))
				has_parent_above = True
			elif kind == "Section Break":
				if not (row.label or "").strip():
					frappe.throw(_("Row {0}: a Section Break needs a label.").format(row.idx))
				if row.child:
					frappe.throw(_("Row {0}: only a Link can be a child item.").format(row.idx))
				has_parent_above = True
			else:  # Spacer - just a gap, keeps whatever is above it as the parent
				if row.child:
					frappe.throw(_("Row {0}: only a Link can be a child item.").format(row.idx))
