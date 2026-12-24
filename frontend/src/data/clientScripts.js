// Runs a DocType's Desk Client Scripts (Form view) inside the Vue form, against
// a stand-in `frm` and `frappe`, so behaviour set up in Desk (field rules, link
// queries, buttons, change and validate events) carries over without being
// written twice. What can't be done here is noted for System Managers instead
// of failing silently.
import { computed, markRaw, reactive, ref, toRaw, watch } from "vue";
import { toast } from "frappe-ui";
import { session } from "@/data/session";
import { findModuleByDoctype } from "@/data/modules";
import { loadDoctypeMeta } from "@/data/doctypeMeta";
import {
	__,
	cint,
	confirmDialog,
	cstr,
	datetime,
	escapeHtml,
	flt,
	formatCurrency,
	frappeThrow,
	htmlToText,
	makeDialogClass,
	makeJquery,
	msgprint,
	rawCall,
	showAlert,
	silentStub,
	withFallback,
} from "@/utils/frappeShim";

// Fields typed into key by key: their change event waits until typing pauses,
// as Desk fires it when the box is left rather than on every key.
const TYPED_FIELDTYPES = new Set([
	"Data",
	"Small Text",
	"Text",
	"Long Text",
	"Text Editor",
	"Code",
	"Int",
	"Long Int",
	"Float",
	"Currency",
	"Percent",
	"Password",
	"Phone",
	"Markdown Editor",
	"HTML Editor",
	"JSON",
]);
const TYPING_PAUSE_MS = 400;
// Parts of Desk's form that have no counterpart here.
const DESK_ONLY_FRM = new Set([
	"layout",
	"toolbar",
	"sidebar",
	"timeline",
	"attachments",
	"footer",
	"wrapper",
	"$wrapper",
	"body",
	"print_preview",
	"linked_with",
	"assign_to",
	"shared",
	"tags",
	"states",
	"email_doc",
	"print_doc",
	"copy_doc",
	"amend_doc",
	"savesubmit",
	"savecancel",
	"set_indicator_formatter",
	"set_currency_labels",
	"add_web_link",
	"set_footnote",
	"open_grid_row",
	"scroll_to_field",
	"set_read_only",
	"toggle_comments",
]);
const ROW_BOOKKEEPING = new Set([
	"__key",
	"name",
	"idx",
	"doctype",
	"parent",
	"parentfield",
	"parenttype",
	"creation",
	"modified",
	"owner",
	"modified_by",
	"docstatus",
]);

async function fetchScripts(doctype) {
	const res = await fetch(
		`/api/v2/method/foundation_vue_kit.api.get_client_scripts?doctype=${encodeURIComponent(doctype)}`,
		{ headers: { Accept: "application/json" }, credentials: "same-origin" }
	);
	if (!res.ok) throw new Error(`Could not load the form scripts (${res.status})`);
	return (await res.json()).data || { scripts: [], roles: [] };
}

// A meta resource seen through script overrides ({fieldname: {prop: value}}):
// what useFormFields / useFormTabs read, so hiding or requiring a field from a
// script changes the form the same way the DocType editor would.
export function withOverrides(metaResource, getOverrides) {
	return {
		get data() {
			const meta = metaResource.data;
			const overrides = getOverrides() || {};
			if (!meta || !Object.keys(overrides).length) return meta;
			return {
				...meta,
				fields: meta.fields.map((f) =>
					overrides[f.fieldname] ? { ...f, ...overrides[f.fieldname] } : f
				),
			};
		},
		get loading() {
			return metaResource.loading;
		},
		get error() {
			return metaResource.error;
		},
	};
}

function comparable(value) {
	if (value === undefined || value === "") return null;
	return value && typeof value === "object" ? JSON.stringify(value) : value;
}
const same = (a, b) => comparable(a) === comparable(b);

export function useClientScripts({ doctype, isNew, name, values, metaResource, router, actions }) {
	const ready = ref(false);
	const roles = ref([]);
	const problems = reactive({ errors: [], unsupported: [] });
	const overrides = reactive({});
	const childOverrides = reactive({});
	const buttons = ref([]);
	const menuItems = ref([]);
	const intros = ref([]);
	const saveDisabled = ref(false);
	const childMetas = reactive({});
	const handlers = {};
	const removedRows = new Map();
	let hasHandlers = false;

	const slug = doctype.toLowerCase().replace(/ /g, "-");
	const meta = withOverrides(metaResource, () => overrides);
	const isSystemManager = computed(() => roles.value.includes("System Manager"));

	function note(what) {
		if (!problems.unsupported.includes(what)) problems.unsupported.push(what);
	}
	function report(error, where) {
		console.error(`[client script] ${where}`, error);
		const text = `${where}: ${error?.message || error}`;
		if (!problems.errors.includes(text)) problems.errors.push(text);
	}

	// New records carry Desk's markers, kept out of the saved payload and the
	// "Not Saved" check by being non-enumerable.
	if (isNew) {
		Object.defineProperty(values, "__islocal", { value: 1, writable: true, configurable: true });
		Object.defineProperty(values, "doctype", {
			value: doctype,
			writable: true,
			configurable: true,
		});
	}

	// --- Tables and rows ----------------------------------------------------------
	const tableFields = () =>
		(metaResource.data?.fields || []).filter((f) => f.fieldtype === "Table");
	const tablesOf = (cdt) => tableFields().filter((t) => t.options === cdt);

	// Rows get what Desk rows have (doctype, name, idx) so scripts can pass
	// row.doctype / row.name along. A new row's name is its temporary grid key
	// and is dropped before saving (see DoctypeForm payload()).
	let rowCounter = 0;
	function prepareRows(table) {
		const rows = values[table.fieldname];
		if (!Array.isArray(rows)) return;
		rows.forEach((row, i) => {
			if (!row.__key) row.__key = row.name || `new-s${rowCounter++}`;
			if (!row.name) row.name = row.__key;
			if (row.doctype !== table.options) row.doctype = table.options;
			if (row.idx !== i + 1) row.idx = i + 1;
			if (!row.parentfield) row.parentfield = table.fieldname;
		});
	}

	function lookup(cdt, cdn) {
		if (cdt === doctype) return values;
		for (const table of tablesOf(cdt)) {
			const row = (values[table.fieldname] || []).find(
				(r) => r.__key === cdn || (r.name != null && String(r.name) === String(cdn))
			);
			if (row) return row;
		}
		return removedRows.get(cdn) || null;
	}

	const locals = new Proxy(
		{},
		{
			get(_, cdt) {
				if (typeof cdt !== "string") return undefined;
				return new Proxy({}, { get: (__t, cdn) => lookup(cdt, cdn) || undefined });
			},
		}
	);

	// --- Field properties ---------------------------------------------------------
	// Reads back through the reactive store (never `store[k] ||= {}`, which hands
	// back the raw object and loses reactivity).
	function overrideStore(fieldname, table) {
		if (table) {
			if (!childOverrides[table]) childOverrides[table] = {};
			if (!childOverrides[table][fieldname]) childOverrides[table][fieldname] = {};
			return childOverrides[table][fieldname];
		}
		if (!overrides[fieldname]) overrides[fieldname] = {};
		return overrides[fieldname];
	}

	function setProp(fieldnames, prop, value, table) {
		for (const f of [fieldnames].flat()) if (f) overrideStore(f, table)[prop] = value;
	}

	function baseField(fieldname, table) {
		if (!table) return (metaResource.data?.fields || []).find((f) => f.fieldname === fieldname);
		const cdt = tableFields().find((t) => t.fieldname === table)?.options;
		return (childMetas[cdt]?.fields || []).find((f) => f.fieldname === fieldname);
	}

	function dfProxy(fieldname, table) {
		return new Proxy(
			{},
			{
				get(_, prop) {
					const own = table ? childOverrides[table]?.[fieldname] : overrides[fieldname];
					if (own && prop in own) return own[prop];
					return baseField(fieldname, table)?.[prop];
				},
				set(_, prop, value) {
					overrideStore(fieldname, table)[prop] = value;
					return true;
				},
			}
		);
	}

	// A field's page element: show/hide map to the field, anything else is Desk DOM.
	function elementStub(fieldname, table) {
		const el = withFallback(
			{
				hide: () => (setProp(fieldname, "hidden", 1, table), el),
				show: () => (setProp(fieldname, "hidden", 0, table), el),
				toggle: (show) => (setProp(fieldname, "hidden", show === false ? 1 : 0, table), el),
			},
			`frm.fields_dict.${fieldname}.$wrapper`,
			note
		);
		return el;
	}

	function setQuery(fieldname, tableOrFn, maybeFn) {
		const table = typeof tableOrFn === "string" ? tableOrFn : null;
		const fn = table ? maybeFn : tableOrFn;
		if (typeof fn !== "function") return;
		// Desk calls a row field's query with (doc, cdt, cdn) of that row.
		const run = (row) =>
			table
				? fn(values, row?.doctype || baseTable(table)?.options, row?.__key ?? row?.name)
				: fn(values, doctype, frm.docname);
		setProp(fieldname, "__get_query", markRaw(run), table);
	}
	const baseTable = (fieldname) => tableFields().find((t) => t.fieldname === fieldname);

	function gridWrapper(table) {
		const grid = {
			get_field: (fieldname) => {
				const f = { df: dfProxy(fieldname, table) };
				Object.defineProperty(f, "get_query", {
					set: (fn) => setQuery(fieldname, table, fn),
					get: () => undefined,
				});
				return f;
			},
			update_docfield_property: (fieldname, prop, value) => setProp(fieldname, prop, value, table),
			toggle_display: (f, show) => setProp(f, "hidden", show ? 0 : 1, table),
			toggle_reqd: (f, reqd) => setProp(f, "reqd", reqd ? 1 : 0, table),
			toggle_enable: (f, enable) => setProp(f, "read_only", enable ? 0 : 1, table),
			add_new_row: () => frm.add_child(table),
			refresh() {},
			get data() {
				return values[table] || [];
			},
			get_data: () => values[table] || [],
			get grid_rows() {
				return (values[table] || []).map((doc) => ({ doc }));
			},
			get_selected: () => [],
			get_selected_children: () => [],
			wrapper: silentStub(),
		};
		for (const flag of ["cannot_add_rows", "cannot_delete_rows"]) {
			Object.defineProperty(grid, flag, {
				get: () => !!overrides[table]?.[flag],
				set: (v) => setProp(table, flag, v ? 1 : 0),
			});
		}
		return withFallback(grid, `frm.fields_dict.${table}.grid`, note);
	}

	function fieldWrapper(fieldname) {
		const wrapper = {
			df: dfProxy(fieldname),
			get value() {
				return values[fieldname];
			},
			get_value: () => values[fieldname],
			set_value: (v) => frm.set_value(fieldname, v),
			toggle: (show) => frm.toggle_display(fieldname, show),
			refresh() {},
			set_description: (text) => setProp(fieldname, "description", htmlToText(text)),
			$wrapper: elementStub(fieldname),
			wrapper: elementStub(fieldname),
			$input: silentStub(),
		};
		Object.defineProperty(wrapper, "get_query", {
			set: (fn) => setQuery(fieldname, fn),
			get: () => undefined,
		});
		if (baseTable(fieldname)) wrapper.grid = gridWrapper(fieldname);
		return withFallback(wrapper, `frm.fields_dict.${fieldname}`, note);
	}

	const fieldsDict = new Proxy(
		{},
		{
			get: (_, f) => (typeof f === "string" ? fieldWrapper(f) : undefined),
			has: (_, f) => !!baseField(f),
		}
	);

	// --- Buttons and banners --------------------------------------------------------
	function buttonStub(label, group) {
		const btn = withFallback(
			{
				addClass(cls) {
					if (/btn-primary/.test(cls)) setButton(label, group, { primary: true });
					return btn;
				},
				removeClass: () => btn,
				css: () => btn,
				attr: () => btn,
				hide: () => (frm.remove_custom_button(label, group), btn),
				show: () => btn,
				toggle: () => btn,
			},
			"button",
			note
		);
		return btn;
	}
	function setButton(label, group, change) {
		buttons.value = buttons.value.map((b) =>
			b.label === label && (b.group || null) === (group || null) ? { ...b, ...change } : b
		);
	}
	function runAction(fn, where) {
		return async () => {
			try {
				await fn?.();
			} catch (e) {
				if (!e?.shown) report(e, where);
			}
		};
	}

	const COLORS = { red: "red", green: "green", blue: "blue", orange: "amber", yellow: "amber" };
	function addIntro(text, color, key) {
		const clean = htmlToText(text);
		intros.value = intros.value.filter((i) => i.key !== key);
		if (clean) intros.value = [...intros.value, { key, text: clean, color: COLORS[color] || "gray" }];
	}

	// --- frm ----------------------------------------------------------------------
	let refreshing = false;
	const frm = withFallback(
		{
			doctype,
			get doc() {
				return values;
			},
			get docname() {
				return values.name || (isNew ? `new-${slug}-1` : name);
			},
			get meta() {
				return metaResource.data || {};
			},
			fields_dict: fieldsDict,
			perm: [{ read: 1, write: 1, create: 1 }],
			cscript: {},
			is_new: () => !!values.__islocal,
			is_dirty: () => actions.isDirty(),
			dirty() {},
			get_field: (f) => fieldWrapper(f),
			get_docfield: (f, child) => (child ? dfProxy(child, f) : dfProxy(f)),
			set_value(field, value) {
				const changes = typeof field === "object" ? field : { [field]: value };
				for (const [k, v] of Object.entries(changes)) {
					values[k] = Array.isArray(v) ? v.map((row) => ({ ...row })) : v;
				}
				return Promise.resolve();
			},
			set_df_property: (field, prop, value, _docname, tableField) =>
				setProp(field, prop, value, tableField || null),
			toggle_display: (f, show) => setProp(f, "hidden", show ? 0 : 1),
			toggle_reqd: (f, reqd) => setProp(f, "reqd", reqd ? 1 : 0),
			toggle_enable: (f, enable) => setProp(f, "read_only", enable ? 0 : 1),
			set_query: setQuery,
			add_fetch: (link, source, target) => setProp(target, "fetch_from", `${link}.${source}`),
			add_custom_button(label, fn, group) {
				const text = htmlToText(label);
				const groupText = group ? htmlToText(group) : null;
				frm.remove_custom_button(text, groupText);
				buttons.value = [
					...buttons.value,
					{ label: text, group: groupText, onClick: markRaw(runAction(fn, `button "${text}"`)) },
				];
				return buttonStub(text, groupText);
			},
			remove_custom_button(label, group) {
				buttons.value = buttons.value.filter(
					(b) => !(b.label === htmlToText(label) && (b.group || null) === (group || null))
				);
			},
			clear_custom_buttons() {
				buttons.value = [];
			},
			change_custom_button_type: (label, group, type) =>
				setButton(htmlToText(label), group || null, { primary: type === "primary" }),
			set_intro: (text, color) => addIntro(text, color, "intro"),
			refresh_field() {},
			refresh_fields() {},
			refresh() {
				// Called from inside a refresh handler it would loop forever.
				return refreshing ? Promise.resolve() : runRefresh();
			},
			save: async (_action, callback) => {
				const saved = await actions.save();
				if (saved) callback?.();
				return saved;
			},
			reload_doc: () => actions.reload(),
			enable_save: () => (saveDisabled.value = false),
			disable_save: () => (saveDisabled.value = true),
			add_child(table, row = {}) {
				const def = baseTable(table);
				if (!Array.isArray(values[table])) values[table] = [];
				values[table].push({ ...row, doctype: def?.options, __key: `new-s${rowCounter++}` });
				prepareRows(def || { fieldname: table });
				return values[table][values[table].length - 1];
			},
			clear_table(table) {
				values[table] = [];
			},
			trigger: (event, cdt, cdn) => trigger(event, cdt, cdn),
			call(opts, args, callback) {
				const o = typeof opts === "string" ? { method: opts, args, callback } : opts;
				return frappeCall({ ...o, doc: o.method?.includes(".") ? undefined : values });
			},
			dashboard: withFallback(
				{
					set_headline: (text, color) => addIntro(text, color, "headline"),
					clear_headline: () => addIntro("", null, "headline"),
					add_comment: (text, color) => addIntro(text, color, `comment-${text}`),
					clear_comment: () =>
						(intros.value = intros.value.filter((i) => !i.key.startsWith("comment-"))),
					add_indicator: (label, color) => addIntro(label, color, `indicator-${label}`),
					refresh() {},
				},
				"frm.dashboard",
				note
			),
			page: withFallback(
				{
					add_menu_item(label, fn) {
						const text = htmlToText(label);
						menuItems.value = [
							...menuItems.value.filter((m) => m.label !== text),
							{ label: text, onClick: markRaw(runAction(fn, `menu "${text}"`)) },
						];
					},
					clear_menu: () => (menuItems.value = []),
					add_inner_button: (label, fn, group) => frm.add_custom_button(label, fn, group),
					remove_inner_button: (label, group) => frm.remove_custom_button(label, group),
					set_primary_action(label, fn) {
						frm.add_custom_button(label, fn);
						setButton(htmlToText(label), null, { primary: true });
					},
					set_indicator() {},
					clear_indicator() {},
				},
				"frm.page",
				note
			),
		},
		"frm",
		note,
		DESK_ONLY_FRM
	);
	frm.script_manager = { trigger: (event, cdt, cdn) => trigger(event, cdt, cdn) };

	// --- frappe ---------------------------------------------------------------------
	function runDocMethod(doc, method, args) {
		return rawCall("run_doc_method", {
			docs: JSON.stringify(actions.payload()),
			method,
			args: args == null ? undefined : JSON.stringify(args),
		}).then((r) => {
			// The server may have changed the document; Desk syncs it into the form.
			const updated = (r.docs || []).find((d) => d.doctype === doctype);
			if (updated && doc === values) actions.applyDoc(updated);
			return r;
		});
	}

	function frappeCall(opts, args, callback) {
		const o = typeof opts === "string" ? { method: opts, args, callback } : opts || {};
		const request = o.doc ? runDocMethod(o.doc, o.method, o.args) : rawCall(o.method, o.args);
		return request.then(
			(r) => {
				o.callback?.(r);
				o.always?.(r);
				return r;
			},
			(e) => {
				o.error?.(e.response || e);
				o.always?.(e.response || {});
				throw e;
			}
		);
	}

	const listArgs = (doctypeName, args = {}) => ({
		doctype: doctypeName,
		fields: args.fields || ["name"],
		filters: args.filters,
		or_filters: args.or_filters,
		order_by: args.order_by,
		limit_start: args.start || args.limit_start,
		limit_page_length: args.limit ?? args.page_length ?? args.limit_page_length ?? 20,
		group_by: args.group_by,
	});

	const db = {
		get_value(dt, filters, fieldname, callback, parent) {
			return rawCall("frappe.client.get_value", { doctype: dt, filters, fieldname, parent }).then(
				(r) => (callback?.(r.message), r)
			);
		},
		get_single_value: (dt, field) =>
			rawCall("frappe.client.get_single_value", { doctype: dt, field }).then((r) => r.message),
		get_doc: (dt, docName, filters) =>
			rawCall("frappe.client.get", { doctype: dt, name: docName, filters }).then((r) => r.message),
		get_list: (dt, args) =>
			rawCall("frappe.client.get_list", listArgs(dt, args)).then((r) => r.message || []),
		get_all: (dt, args) =>
			rawCall("frappe.client.get_list", listArgs(dt, args)).then((r) => r.message || []),
		exists: (dt, docName) =>
			db.get_value(dt, { name: docName }, "name").then((r) => !!r.message?.name),
		count: (dt, args = {}) =>
			rawCall("frappe.client.get_count", { doctype: dt, filters: args.filters }).then(
				(r) => r.message
			),
		set_value(dt, docName, fieldname, value, callback) {
			const args = typeof fieldname === "object" ? { fieldname } : { fieldname, value };
			return rawCall("frappe.client.set_value", { doctype: dt, name: docName, ...args }).then(
				(r) => (callback?.(r.message), r)
			);
		},
		insert: (doc) => rawCall("frappe.client.insert", { doc }).then((r) => r.message),
		delete_doc: (dt, docName) => rawCall("frappe.client.delete", { doctype: dt, name: docName }),
	};

	const model = {
		set_value(cdt, cdn, field, value) {
			const doc = lookup(cdt, cdn);
			if (!doc) return Promise.resolve();
			const changes = typeof field === "object" ? field : { [field]: value };
			Object.assign(doc, changes);
			return Promise.resolve();
		},
		get_value(cdt, cdn, field) {
			return lookup(cdt, cdn)?.[field];
		},
		get_doc: (cdt, cdn) => lookup(cdt, cdn),
		add_child(doc, cdtOrField, parentfield) {
			const table =
				tableFields().find((t) => t.fieldname === (parentfield || cdtOrField)) ||
				tableFields().find((t) => t.options === cdtOrField);
			return table ? frm.add_child(table.fieldname) : null;
		},
		clear_table: (doc, field) => frm.clear_table(field),
		round_floats_in(doc, fields) {
			for (const f of fields || []) doc[f] = flt(doc[f]);
		},
		with_doctype: (dt, callback) => Promise.resolve(callback?.()),
		get_children: (doc, field) => doc?.[field] || [],
	};

	function routeTo(kind, dt, docName, query) {
		const item = findModuleByDoctype(dt);
		const deskSlug = String(dt).toLowerCase().replace(/ /g, "-");
		if (!item) {
			// Not on any kit page: Desk has it.
			const tail = kind === "Form" ? `/${encodeURIComponent(docName || "new")}` : "";
			window.location.assign(`/desk/${deskSlug}${tail}`);
			return Promise.resolve();
		}
		const params = { doctypeRoute: item.route };
		if (kind === "List") return router.push({ name: "DoctypeList", params });
		if (!docName || String(docName).startsWith("new-")) {
			return router.push({ name: "DoctypeNew", params, query });
		}
		return router.push({ name: "DoctypeForm", params: { ...params, name: docName } });
	}

	function setRoute(...args) {
		const parts = args.length === 1 && Array.isArray(args[0]) ? args[0] : args;
		const [first] = parts;
		if (parts.length === 1 && typeof first === "string" && first.includes("/")) {
			// Same-site paths only.
			if (first.startsWith("/") && !first.startsWith("//")) window.location.assign(first);
			return Promise.resolve();
		}
		const query = { ...(frappe.route_options || {}) };
		frappe.route_options = null;
		if (first === "Form" || first === "form") return routeTo("Form", parts[1], parts[2], query);
		if (first === "List" || first === "list") return routeTo("List", parts[1]);
		if (typeof first === "string") return routeTo("Form", first, parts[1], query);
		return Promise.resolve();
	}

	function newDoc(dt, opts) {
		const query = { ...(frappe.route_options || {}) };
		for (const [k, v] of Object.entries(opts || {})) {
			if (v == null || typeof v !== "object") query[k] = v;
		}
		frappe.route_options = null;
		return routeTo("Form", dt, null, query);
	}

	const ScriptDialog = makeDialogClass(note);
	const user = {
		get name() {
			return session.user;
		},
		full_name: () => session.full_name || session.user,
		has_role: (r) => [r].flat().some((role) => roles.value.includes(role)),
	};

	const frappe = withFallback(
		{
			ui: withFallback(
				{
					form: withFallback({ on: registerHandlers }, "frappe.ui.form", note),
					Dialog: ScriptDialog,
				},
				"frappe.ui",
				note
			),
			call: frappeCall,
			xcall: (method, args) => rawCall(method, args).then((r) => r.message),
			db,
			model,
			msgprint,
			throw: frappeThrow,
			show_alert: showAlert,
			confirm: confirmDialog,
			prompt(fields, callback, title, primaryLabel) {
				const list =
					typeof fields === "string"
						? [{ label: fields, fieldname: "value", fieldtype: "Data", reqd: 1 }]
						: [fields].flat();
				const d = new ScriptDialog({
					title,
					fields: list,
					primary_action_label: primaryLabel,
					primary_action: (v) => callback?.(v),
				});
				d.show();
				return d;
			},
			get session() {
				return { user: session.user, user_fullname: session.full_name || session.user };
			},
			user,
			get user_roles() {
				return roles.value;
			},
			get boot() {
				return { user: { name: session.user, roles: roles.value }, sysdefaults: {}, lang: "en" };
			},
			datetime,
			utils: withFallback(
				{
					escape_html: escapeHtml,
					is_html: (s) => /<[a-z][\s\S]*>/i.test(String(s ?? "")),
					sum: (list) => (list || []).reduce((a, b) => a + flt(b), 0),
					unique: (list) => [...new Set(list || [])],
					sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
					get_random: (n = 8) =>
						Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) =>
							"abcdefghijklmnopqrstuvwxyz0123456789"[b % 36]
						).join(""),
					is_mobile: () => window.matchMedia("(max-width: 640px)").matches,
					flt,
					cint,
					cstr,
				},
				"frappe.utils",
				note
			),
			set_route: setRoute,
			new_doc: newDoc,
			route_options: null,
			validated: true,
			flags: {},
			meta: {
				get_docfield(dt, fieldname) {
					if (dt === doctype) return dfProxy(fieldname);
					const table = tablesOf(dt)[0];
					return table ? dfProxy(fieldname, table.fieldname) : undefined;
				},
				get_field(dt, fieldname) {
					return frappe.meta.get_docfield(dt, fieldname);
				},
				has_field(dt, fieldname) {
					const fields =
						dt === doctype ? metaResource.data?.fields : childMetas[dt]?.fields;
					return (fields || []).some((f) => f.fieldname === fieldname);
				},
			},
			format: (value) => cstr(value),
			defaults: { get_default: () => undefined, get_user_default: () => undefined },
			realtime: { on() {}, off() {}, emit() {} },
			dom: { freeze() {}, unfreeze() {} },
			require: (_files, callback) => Promise.resolve(callback?.()),
			provide(namespace) {
				let obj = window;
				for (const part of String(namespace).split(".")) {
					if (obj === window && part === "frappe") obj = frappe;
					else obj = obj[part] = obj[part] || {};
				}
				return obj;
			},
			get_route: () => ["Form", doctype, frm.docname],
			show_progress() {},
			hide_progress() {},
			hide_msgprint() {},
			_: __,
		},
		"frappe",
		note
	);

	// --- Handlers and events ------------------------------------------------------------
	function registerHandlers(dt, eventOrObj, fn) {
		const obj = typeof eventOrObj === "string" ? { [eventOrObj]: fn } : eventOrObj;
		if (!obj || typeof obj !== "object") return;
		(handlers[dt] = handlers[dt] || []).push(obj);
		hasHandlers = true;
	}

	// Handlers run one after another, each awaited, as Desk's script_manager runs
	// them. A failing handler is reported and the next one still runs, except
	// where the caller (before a save) needs the failure to stop it.
	async function trigger(event, cdt = doctype, cdn, { strict = false } = {}) {
		const fns = (handlers[cdt] || []).map((h) => h[event]).filter((f) => typeof f === "function");
		const target = cdn ?? (cdt === doctype ? frm.docname : undefined);
		const list = fns.map((f) => () => f(frm, cdt, target));
		if (cdt === doctype) {
			for (const key of [event, `custom_${event}`]) {
				const old = frm.cscript[key];
				if (typeof old === "function") list.push(() => old.call(frm.cscript, values, cdt, target));
			}
		}
		for (const run of list) {
			try {
				await run();
			} catch (e) {
				if (strict) throw e;
				if (!e?.shown) report(e, `${cdt} ${event}`);
			}
		}
	}

	// --- Change detection ----------------------------------------------------------------
	// The form binds straight to `values`, so a change is found by comparing
	// with the last look: a changed field fires its event, a new or removed row
	// fires <table>_add / <table>_remove, a changed row field fires on the row.
	let active = false;
	let baseline = null;

	function takeSnapshot() {
		const tableNames = new Set(tableFields().map((t) => t.fieldname));
		const fields = {};
		for (const [k, v] of Object.entries(toRaw(values))) {
			if (!tableNames.has(k) && !k.startsWith("__")) fields[k] = comparable(v);
		}
		const tables = {};
		for (const table of tableFields()) {
			prepareRows(table);
			tables[table.fieldname] = new Map(
				(values[table.fieldname] || []).map((r) => [r.__key, { ...toRaw(r) }])
			);
		}
		return { fields, tables };
	}

	function diff(before, after) {
		const events = [];
		for (const k of new Set([...Object.keys(before.fields), ...Object.keys(after.fields)])) {
			if (before.fields[k] !== after.fields[k]) events.push({ kind: "field", fieldname: k });
		}
		for (const table of tableFields()) {
			const was = before.tables[table.fieldname] || new Map();
			const now = after.tables[table.fieldname] || new Map();
			for (const [key, row] of now) {
				const old = was.get(key);
				if (!old) {
					events.push({ kind: "add", table, cdn: key });
					continue;
				}
				for (const f of new Set([...Object.keys(old), ...Object.keys(row)])) {
					if (ROW_BOOKKEEPING.has(f) || f.startsWith("__")) continue;
					if (!same(old[f], row[f])) events.push({ kind: "row", table, cdn: key, fieldname: f });
				}
			}
			for (const [key, row] of was) {
				if (!now.has(key)) events.push({ kind: "remove", table, cdn: key, row });
			}
		}
		return events;
	}

	const fieldtypeOf = (fieldname, cdt) =>
		((cdt ? childMetas[cdt]?.fields : metaResource.data?.fields) || []).find(
			(f) => f.fieldname === fieldname
		)?.fieldtype;

	// A script setting a field from that field's own event, back and forth,
	// would loop; Desk would hang. Past 25 changes in 2 seconds it stops.
	const recent = new Map();
	function withinLimit(key) {
		const now = Date.now();
		const times = (recent.get(key) || []).filter((t) => now - t < 2000);
		times.push(now);
		recent.set(key, times);
		if (times.length === 26) report(new Error("keeps changing itself; its event was stopped"), key);
		return times.length <= 25;
	}

	let queue = Promise.resolve();
	const timers = new Map();

	function fire(ev) {
		const key = ev.kind === "field" ? ev.fieldname : `${ev.table.fieldname}.${ev.cdn}.${ev.fieldname}`;
		if (!withinLimit(`${ev.kind} ${key}`)) return;
		queue = queue.then(() => {
			if (ev.kind === "field") return trigger(ev.fieldname);
			const cdt = ev.table.options;
			if (ev.kind === "row") return trigger(ev.fieldname, cdt, ev.cdn);
			if (ev.kind === "add") return trigger(`${ev.table.fieldname}_add`, cdt, ev.cdn);
			removedRows.set(ev.cdn, ev.row);
			return trigger(`${ev.table.fieldname}_remove`, cdt, ev.cdn);
		});
	}

	function schedule(ev) {
		const fieldtype =
			ev.kind === "field"
				? fieldtypeOf(ev.fieldname)
				: ev.kind === "row"
					? fieldtypeOf(ev.fieldname, ev.table.options)
					: null;
		if (!TYPED_FIELDTYPES.has(fieldtype)) return fire(ev);
		const key = ev.kind === "field" ? ev.fieldname : `${ev.cdn}.${ev.fieldname}`;
		clearTimeout(timers.get(key)?.timer);
		timers.set(key, {
			ev,
			timer: setTimeout(() => {
				timers.delete(key);
				fire(ev);
			}, TYPING_PAUSE_MS),
		});
	}

	function checkChanges() {
		if (!active || !baseline) return;
		const next = takeSnapshot();
		const events = diff(baseline, next);
		baseline = next;
		events.forEach(schedule);
	}
	watch(values, checkChanges, { deep: true });

	// Before saving: changes still waiting for a typing pause fire now.
	async function flushChanges() {
		checkChanges();
		for (const [key, { ev, timer }] of timers) {
			clearTimeout(timer);
			timers.delete(key);
			fire(ev);
		}
		await queue;
	}

	// --- Load, save -----------------------------------------------------------------------
	let setupDone = false;
	let loadPending = false;
	// Link fields a new record came with: their change runs after the load events.
	let linkTriggers = [];

	async function runRefresh() {
		refreshing = true;
		buttons.value = [];
		try {
			await trigger("refresh");
		} finally {
			refreshing = false;
		}
	}

	async function runLoadEvents() {
		loadPending = false;
		baseline = takeSnapshot();
		const first = !setupDone;
		if (first) {
			setupDone = true;
			await trigger("setup");
			await trigger("onload");
		}
		await runRefresh();
		if (first) await trigger("onload_post_render");
		// Desk's trigger_link_fields: a new record's filled Link fields (passed
		// in, or defaults) run their change handlers once the form is up.
		const fieldnames = linkTriggers;
		linkTriggers = [];
		fieldnames.forEach((fieldname) => fire({ kind: "field", fieldname }));
		await queue;
	}

	const canRun = () => active && !!metaResource.data;
	watch(canRun, (ok) => ok && loadPending && runLoadEvents());

	function resetBaseline() {
		removedRows.clear();
		baseline = canRun() ? takeSnapshot() : null;
	}

	// The record is loaded (or reloaded after a save) and the form is clean.
	// `links`: a new record's filled Link fields, whose change handlers run next.
	function afterLoad(links = []) {
		linkTriggers = links;
		loadPending = true;
		if (canRun()) runLoadEvents();
	}

	// false stops the save: a script threw (frappe.throw) or set
	// frappe.validated = false, as in Desk.
	async function beforeSave() {
		if (!active) return true;
		await flushChanges();
		frappe.validated = true;
		try {
			await trigger("before_save", doctype, undefined, { strict: true });
			await trigger("validate", doctype, undefined, { strict: true });
			for (const table of tableFields()) {
				for (const row of values[table.fieldname] || []) {
					await trigger("validate", table.options, row.__key, { strict: true });
				}
			}
		} catch (e) {
			if (!e?.shown) {
				report(e, `${doctype} validate`);
				toast.error(htmlToText(e?.message) || "A form script stopped the save");
			}
			return false;
		}
		return frappe.validated !== false;
	}

	async function afterSave() {
		if (!active) return;
		values.__islocal = 0;
		await trigger("after_save");
	}

	// --- Start ------------------------------------------------------------------------------
	const $ = makeJquery(note);
	fetchScripts(doctype)
		.then(async (data) => {
			roles.value = data.roles || [];
			if (!data.scripts?.length) return;
			// Row field types and properties for the child doctypes' own scripts.
			await Promise.all(
				[...new Set(data.scripts.map((s) => s.dt).filter((dt) => dt !== doctype))].map(
					async (dt) => (childMetas[dt] = await loadDoctypeMeta(dt))
				)
			);
			for (const script of data.scripts) {
				try {
					// Desk evaluates Client Scripts as page code with these globals in
					// scope; they are passed in here instead of being put on window.
					const run = new Function(
						"frappe",
						"__",
						"cur_frm",
						"locals",
						"flt",
						"cint",
						"cstr",
						"in_list",
						"format_currency",
						"$",
						"jQuery",
						script.script || ""
					);
					run(frappe, __, frm, locals, flt, cint, cstr, (l, v) => (l || []).includes(v), formatCurrency, $, $);
				} catch (e) {
					report(e, `Client Script "${script.name}"`);
				}
			}
			// cur_frm.cscript.<event> = function () {} is the old way of writing them.
			if (Object.keys(frm.cscript).length) hasHandlers = true;
			active = hasHandlers;
		})
		.catch((e) => report(e, "Loading form scripts"))
		.finally(() => {
			ready.value = true;
			if (active && loadPending && canRun()) runLoadEvents();
		});

	return {
		ready,
		meta,
		childOverrides,
		buttons,
		menuItems,
		intros,
		saveDisabled,
		problems,
		isSystemManager,
		resetBaseline,
		afterLoad,
		beforeSave,
		afterSave,
	};
}
