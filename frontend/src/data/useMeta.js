import { computed } from "vue";
import { useCall } from "frappe-ui";

// Live doctype metadata (fields, list settings...), fetched once per doctype
// and cached - the single source DoctypeList and DoctypeForm render from. A
// field added in the desk's DocType editor shows up here on the next load.
export function useMeta(doctype) {
	return useCall({
		url: `/api/v2/doctype/${doctype}/meta`,
		method: "GET",
		cacheKey: `foundation-vue-kit-meta-${doctype}`,
	});
}

const SKIP_FIELDTYPES = new Set([
	"Section Break",
	"Column Break",
	"Tab Break",
	"HTML",
	"Heading",
	"Button",
]);

export function isDisplayField(field) {
	return !SKIP_FIELDTYPES.has(field.fieldtype) && !field.hidden;
}

// List view columns: the in_list_view fields, or the first few visible fields
// when a doctype flags none.
export function useListFields(metaResource) {
	return computed(() => {
		const meta = metaResource.data;
		if (!meta) return [];
		const fields = meta.fields.filter(
			(f) => f.in_list_view && isDisplayField(f) && f.fieldtype !== "Table"
		);
		return fields.length
			? fields
			: meta.fields.filter((f) => isDisplayField(f) && f.fieldtype !== "Table").slice(0, 4);
	});
}

// Every non-layout, non-hidden field except child tables. Table MultiSelect
// stays: it renders as one multi-select control, not a grid.
export function useFormFields(metaResource) {
	return computed(() => {
		const meta = metaResource.data;
		if (!meta) return [];
		return meta.fields.filter((f) => isDisplayField(f) && f.fieldtype !== "Table");
	});
}

// Groups the form's fields by Tab Break > Section Break > Column Break, the
// way desk lays out `field_order` (which `meta.fields` arrives sorted by):
// a Column Break starts a new column in the current section, a Section Break
// starts a new single-column section. Fields before the first break land in an
// untitled tab/section. A child Table is kept on the tab it was declared in,
// remembering the section it follows, so the form can render it in place.
export function useFormTabs(metaResource) {
	return computed(() => {
		const meta = metaResource.data;
		if (!meta) return [];

		let sectionId = 0;
		const newSection = (field = {}) => ({
			id: sectionId++,
			label: field.label || null,
			description: field.description || null,
			dependsOn: field.depends_on || null,
			columns: [[]],
		});
		const newTab = (field = {}) => ({
			label: field.label || null,
			dependsOn: field.depends_on || null,
			sections: [newSection()],
			tables: [],
		});

		// A hidden tab or section hides what is in it, as in desk (a form script
		// can hide one with toggle_display), rather than letting its fields spill
		// into the one before.
		const tabs = [newTab()];
		for (const f of meta.fields) {
			if (f.fieldtype === "Tab Break") {
				tabs.push({ ...newTab(f), hidden: !!f.hidden });
				continue;
			}
			const tab = tabs[tabs.length - 1];
			if (f.fieldtype === "Section Break") {
				tab.sections.push({ ...newSection(f), hidden: !!f.hidden });
				continue;
			}
			const section = tab.sections[tab.sections.length - 1];
			if (f.fieldtype === "Column Break") {
				section.columns.push([]);
				continue;
			}
			if (tab.hidden || section.hidden || !isDisplayField(f)) continue;
			if (f.fieldtype === "Table") tab.tables.push({ ...f, afterSection: section.id });
			else section.columns[section.columns.length - 1].push(f);
		}

		return tabs
			.map((tab) => ({
				...tab,
				sections: tab.sections
					.map((s) => ({ ...s, columns: s.columns.filter((c) => c.length) }))
					.filter((s) => !s.hidden && s.columns.length),
			}))
			.filter((tab) => !tab.hidden && (tab.sections.length || tab.tables.length));
	});
}

// Child-table fields.
export function useTableFields(metaResource) {
	return computed(() => {
		const meta = metaResource.data;
		if (!meta) return [];
		return meta.fields.filter((f) => f.fieldtype === "Table" && !f.hidden);
	});
}
