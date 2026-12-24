// Reading and changing the phone's copy of the data (see db.js): the same
// questions the server answers online (a record, a list page, a count, a Link
// search, a field value, connections), answered from what was downloaded,
// plus the Outbox of changes made offline.

import { idb } from "./db";
import { offlineState } from "./state";

// ---- Records ----------------------------------------------------------------

// Every record of a doctype, kept in memory after the first read: a list or
// Link search runs on each keystroke, and IndexedDB per keystroke is slow on a
// cheap phone. Any write to that doctype drops it.
const memo = new Map();

export async function allRecords(doctype) {
	if (!memo.has(doctype))
		memo.set(
			doctype,
			idb.getAllByIndex("records", "doctype", doctype).catch(() => [])
		);
	return memo.get(doctype);
}

function forget(doctype) {
	memo.delete(doctype);
}

export function forgetAll() {
	memo.clear();
}

export async function getRecord(doctype, name) {
	if (!doctype || name == null) return null;
	return (await idb.get("records", [doctype, String(name)]).catch(() => null)) || null;
}

export async function putRecords(doctype, docs) {
	if (!docs.length) return;
	await idb.putMany(
		"records",
		docs.map((d) => ({ ...d, doctype, name: String(d.name) }))
	);
	forget(doctype);
}

export async function deleteRecords(doctype, names) {
	if (!names.length) return;
	await idb.deleteMany(
		"records",
		names.map((n) => [doctype, String(n)])
	);
	forget(doctype);
}

export async function offlineDoctypes() {
	return (await idb.get("kv", "doctypes").catch(() => null)) || [];
}

export async function hasDoctype(doctype) {
	return (await offlineDoctypes()).includes(doctype);
}

// ---- Metas ------------------------------------------------------------------

export function getMeta(doctype) {
	return idb.get("metas", doctype).catch(() => null);
}

export async function putMetas(metas) {
	await idb.putMany("metas", Object.values(metas));
}

export async function connectionTemplates(doctype) {
	const all = (await idb.get("kv", "connections").catch(() => null)) || {};
	return all[doctype] || null;
}

// ---- Filters, as Frappe reads them --------------------------------------------

const blank = (v) => v === null || v === undefined || v === "";

function asNumber(v) {
	if (blank(v) || typeof v === "boolean") return null;
	const n = Number(v);
	return Number.isNaN(n) ? null : n;
}

// Numbers compare as numbers, dates and text as text ('2026-10-12' sorts right).
export function compare(a, b) {
	const x = asNumber(a);
	const y = asNumber(b);
	if (x !== null && y !== null) return x - y;
	return String(a ?? "").localeCompare(String(b ?? ""));
}

function likeToRegex(pattern) {
	const escaped = String(pattern)
		.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
		.replace(/%/g, ".*")
		.replace(/_/g, ".");
	return new RegExp(`^${escaped}$`, "is");
}

function test(value, operator, expected) {
	const op = String(operator || "=").toLowerCase();
	switch (op) {
		case "=":
			return blank(value) && blank(expected) ? true : compare(value, expected) === 0;
		case "!=":
			return !(blank(value) && blank(expected)) && compare(value, expected) !== 0;
		case ">":
			return !blank(value) && compare(value, expected) > 0;
		case "<":
			return !blank(value) && compare(value, expected) < 0;
		case ">=":
			return !blank(value) && compare(value, expected) >= 0;
		case "<=":
			return !blank(value) && compare(value, expected) <= 0;
		case "like":
			return likeToRegex(expected).test(String(value ?? ""));
		case "not like":
			return !likeToRegex(expected).test(String(value ?? ""));
		case "in":
		case "not in": {
			const list = Array.isArray(expected)
				? expected
				: String(expected ?? "")
						.split(",")
						.map((s) => s.trim());
			const found = list.some((e) => compare(value, e) === 0);
			return op === "in" ? found : !found;
		}
		case "between": {
			const [from, to] = expected || [];
			return !blank(value) && compare(value, from) >= 0 && compare(value, to) <= 0;
		}
		case "is":
			return expected === "not set" ? blank(value) : !blank(value);
		default:
			// An operator this copy can't evaluate (timespan, descendants of ...)
			// keeps the record: hiding records offline is worse than showing one
			// too many.
			return true;
	}
}

// {field: value | [op, value]} or [[field, op, value]] / [[doctype, field, op, value]]
// -> [[doctype or null, field, op, value]].
function normalizeFilters(filters) {
	if (!filters) return [];
	if (typeof filters === "string") {
		try {
			filters = JSON.parse(filters);
		} catch {
			return [];
		}
	}
	if (Array.isArray(filters)) {
		return filters
			.filter(Array.isArray)
			.map((f) =>
				f.length >= 4
					? [f[0], f[1], f[2], f[3]]
					: f.length === 2
					? [null, f[0], "=", f[1]]
					: [null, f[0], f[1], f[2]]
			);
	}
	if (typeof filters !== "object") return [];
	return Object.entries(filters).map(([k, v]) =>
		Array.isArray(v) ? [null, k, v[0], v[1]] : [null, k, "=", v]
	);
}

// `meta` lets a filter on a child table's field ([child doctype, field, op,
// value]) look at the record's rows of that table.
export function matches(doc, filters, meta = null) {
	return normalizeFilters(filters).every(([table, field, op, value]) => {
		if (!table || !meta || table === doc.doctype || table === meta.name)
			return test(doc[field], op, value);
		const tableFields = (meta.fields || []).filter(
			(f) => ["Table", "Table MultiSelect"].includes(f.fieldtype) && f.options === table
		);
		if (!tableFields.length) return true;
		return tableFields.some((f) =>
			(doc[f.fieldname] || []).some((row) => test(row[field], op, value))
		);
	});
}

async function filtered(doctype, filters) {
	const meta = await getMeta(doctype);
	return (await allRecords(doctype)).filter((r) => matches(r, filters, meta));
}

function sortRows(rows, orderBy, fallback = "modified desc") {
	const [rawField, rawOrder] = String(orderBy || fallback)
		.split(",")[0]
		.trim()
		.split(/\s+/);
	// "`tabX`.`modified`" -> "modified"
	const field = rawField.split(".").pop().replace(/`/g, "");
	const order = String(rawOrder || "desc").toLowerCase() === "asc" ? 1 : -1;
	return rows.sort((a, b) => compare(a[field], b[field]) * order);
}

function parseList(value) {
	if (Array.isArray(value)) return value;
	if (typeof value !== "string" || !value.trim()) return [];
	try {
		const parsed = JSON.parse(value);
		return Array.isArray(parsed) ? parsed : [parsed];
	} catch {
		return value.split(",").map((s) => s.trim());
	}
}

function pickFields(record, fields) {
	const wanted = fields.length ? fields : ["name"];
	if (wanted.includes("*")) return { ...record };
	const out = { name: record.name };
	for (const raw of wanted) {
		const f = String(raw).split(" as ").pop().split(".").pop().replace(/`/g, "").trim();
		out[f] = record[f] ?? null;
	}
	if (record.__offline) out.__offline = record.__offline;
	return out;
}

// ---- Answers the server gives online ------------------------------------------

// GET /api/v2/document/<doctype> -> { rows, hasNext }
export async function listPage({ doctype, fields, filters, order_by, start = 0, limit = 20 }) {
	const rows = sortRows(await filtered(doctype, filters), order_by);
	const from = Number(start) || 0;
	const size = Number(limit) || 20;
	return {
		rows: rows.slice(from, from + size).map((r) => pickFields(r, parseList(fields))),
		hasNext: rows.length > from + size,
	};
}

// GET /api/v2/doctype/<doctype>/count
export async function countRecords({ doctype, filters }) {
	return (await filtered(doctype, filters)).length;
}

// frappe.client.get_list (form scripts ask it)
export async function getList(p) {
	const rows = sortRows(await filtered(p.doctype, p.filters), p.order_by);
	const from = Number(p.limit_start ?? p.start) || 0;
	const size = Number(p.limit_page_length ?? p.limit ?? p.page_length);
	const page = size ? rows.slice(from, from + size) : rows.slice(from);
	return page.map((r) => pickFields(r, parseList(p.fields)));
}

// frappe.desk.search.search_link -> [{ value, label, description }]
export async function searchLink({ doctype, txt, filters, page_length = 20 }) {
	const meta = await getMeta(doctype);
	const fields = new Set(["name"]);
	if (meta?.title_field) fields.add(meta.title_field);
	for (const f of String(meta?.search_fields || "").split(",")) if (f.trim()) fields.add(f.trim());
	const term = String(txt || "")
		.trim()
		.toLowerCase();
	const rows = (await filtered(doctype, filters))
		.filter(
			(r) =>
				!term ||
				[...fields].some((f) =>
					String(r[f] ?? "")
						.toLowerCase()
						.includes(term)
				)
		)
		.sort((a, b) => compare(b.modified, a.modified))
		.slice(0, Number(page_length) || 20);
	return rows.map((r) => {
		// The title shows as the label: repeating it in the description showed
		// every name twice.
		const extra = [...fields]
			.filter((f) => f !== "name" && f !== meta?.title_field)
			.map((f) => r[f])
			.filter((v) => !blank(v) && v !== r.name);
		return {
			value: r.name,
			label: meta?.title_field ? r[meta.title_field] : undefined,
			description: extra.join(", "),
		};
	});
}

// frappe.client.get_value
export async function getValue({ doctype, filters, fieldname }) {
	let doc = null;
	if (
		typeof filters === "string" &&
		!filters.trim().startsWith("{") &&
		!filters.trim().startsWith("[")
	) {
		doc = await getRecord(doctype, filters);
	} else {
		doc = (await filtered(doctype, filters))[0] || null;
	}
	if (!doc) return null;
	let names = fieldname;
	if (typeof names === "string") {
		try {
			names = names.trim().startsWith("[") ? JSON.parse(names) : [names];
		} catch {
			names = [names];
		}
	}
	const out = {};
	for (const f of names || ["name"]) out[f] = doc[f] ?? null;
	return out;
}

// foundation_vue_kit.api.get_link_titles -> { name: title }
export async function linkTitles({ doctype, names }) {
	const meta = await getMeta(doctype);
	const titleField = meta?.title_field;
	if (!titleField || titleField === "name") return {};
	// The server's rule: titles only where the doctype shows them in Link fields.
	if (!meta.show_title_field_in_link && doctype !== "User") return {};
	const out = {};
	for (const name of parseList(names)) {
		const record = await getRecord(doctype, name);
		if (record?.[titleField]) out[name] = record[titleField];
	}
	return out;
}

// The filters that find one connection's records, as the server builds them
// (foundation_vue_kit.api.form_connection_items).
function connectionFilters(item, doc) {
	if (item.internal) {
		const [tableField, linkField] = item.internal;
		const names = [
			...new Set((doc[tableField] || []).map((row) => row[linkField]).filter(Boolean)),
		].sort();
		return names.length ? [[item.doctype, "name", "in", names]] : null;
	}
	return [[item.doctype, item.fieldname, "=", doc.name]];
}

// foundation_vue_kit.api.get_form_connections -> { groups: [{ label, items }] }
export async function formConnections({ doctype, name }) {
	const templates = await connectionTemplates(doctype);
	const doc = await getRecord(doctype, name);
	if (!templates || !doc) return null;
	const groups = new Map();
	for (const item of templates) {
		const filters = connectionFilters(item, doc);
		if (!filters) continue;
		const count = (await filtered(item.doctype, filters)).length;
		if (!groups.has(item.label)) groups.set(item.label, []);
		groups.get(item.label).push({
			doctype: item.doctype,
			count,
			filters,
			new_field: item.new_field || null,
		});
	}
	return { groups: [...groups].map(([label, items]) => ({ label, items })) };
}

// foundation_vue_kit.api.get_connection_records -> [{ name, title, creation }]
export async function connectionRecords({ doctype, name, link_doctype, limit = 5 }) {
	const templates = await connectionTemplates(doctype);
	const doc = await getRecord(doctype, name);
	const item = templates?.find((t) => t.doctype === link_doctype);
	if (!item || !doc) return null;
	const filters = connectionFilters(item, doc);
	if (!filters) return [];
	const meta = await getMeta(link_doctype);
	const size = Math.min(Math.max(Number(limit) || 5, 1), 20);
	return sortRows(await filtered(link_doctype, filters), "creation desc")
		.slice(0, size)
		.map((r) => ({
			name: r.name,
			title: meta?.title_field ? r[meta.title_field] ?? null : null,
			creation: r.creation,
		}));
}

// ---- Outbox -----------------------------------------------------------------

export function randomId() {
	if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
	return `${Date.now().toString(16)}-${Math.random().toString(16).slice(2)}`;
}

let seqCounter = 0;
const nextSeq = () => Date.now() * 1000 + (seqCounter++ % 1000);

export const TEMP_PREFIX = "OFFLINE-";
export const isTempName = (name) => String(name || "").startsWith(TEMP_PREFIX);
// Not on the server yet: requests about it are answered from the phone.
export const isLocalName = (name) => isTempName(name) || !!offlineState.local[String(name || "")];

// "2026-10-12 14:05:09.123000": Frappe's own format, so offline records sort
// and show like synced ones.
export function nowString() {
	const d = new Date();
	const p = (n, w = 2) => String(n).padStart(w, "0");
	return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(
		d.getMinutes()
	)}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}000`;
}

const VALUE_SKIP = new Set([
	"Section Break",
	"Column Break",
	"Tab Break",
	"HTML",
	"Heading",
	"Button",
	"Fold",
	"Image",
]);
const ROW_META = new Set([
	"name",
	"owner",
	"creation",
	"modified",
	"modified_by",
	"docstatus",
	"idx",
	"parent",
	"parentfield",
	"parenttype",
	"doctype",
]);

function plainRows(rows) {
	return JSON.stringify(
		(rows || []).map((r) =>
			Object.fromEntries(
				Object.entries(r).filter(([k, v]) => !ROW_META.has(k) && !k.startsWith("__") && !blank(v))
			)
		)
	);
}

function sameField(a, b, isTable) {
	if (isTable) return plainRows(a) === plainRows(b);
	if (blank(a) && blank(b)) return true;
	return String(a) === String(b);
}

// JSON copy: what goes into IndexedDB must be plain data, not Vue proxies.
const plain = (v) => JSON.parse(JSON.stringify(v ?? null));

export async function refreshCounts() {
	const all = await idb.getAll("outbox").catch(() => []);
	offlineState.pending = all.filter((e) => e.status === "pending" || e.status === "syncing").length;
	offlineState.errors = all.filter((e) => e.status === "error").length;
	offlineState.conflicts = all.filter((e) => e.status === "conflict").length;
}

export async function outboxEntries() {
	const all = await idb.getAll("outbox").catch(() => []);
	return all.sort((a, b) => a.seq - b.seq);
}

export async function putOutbox(entry) {
	await idb.put("outbox", plain(entry));
	await refreshCounts();
}

export async function removeOutbox(id) {
	await idb.delete("outbox", id);
	await refreshCounts();
}

// A new record saved offline: kept on the phone under a temporary name
// (OFFLINE-…) until the server gives it its real ID on sync. `id` is passed
// when an online save broke off half way: the same id went to the server, so
// if it did arrive, the sync gets that record back instead of making a second.
export async function queueInsert(doc, id = randomId()) {
	const doctype = doc.doctype;
	const name = `${TEMP_PREFIX}${id.replace(/-/g, "").slice(0, 10).toUpperCase()}`;
	offlineState.local = { ...offlineState.local, [name]: true };
	const stamp = nowString();
	const data = plain({ ...doc, name });
	const record = {
		...data,
		doctype,
		name,
		creation: stamp,
		modified: stamp,
		owner: offlineState.user || null,
		docstatus: 0,
		__offline: "insert",
	};
	await putRecords(doctype, [record]);
	await putOutbox({
		id,
		seq: nextSeq(),
		action: "insert",
		doctype,
		name,
		doc: data,
		status: "pending",
		created: stamp,
	});
	return record;
}

// An edit saved offline. Only the fields that changed are queued, with what
// they held before, so on sync the server can tell an edit someone else made
// to the same field (a conflict) from one to other fields.
export async function queueUpdate(doctype, name, values) {
	const record = await getRecord(doctype, name);
	if (!record) throw new Error("This record is not on this phone.");
	const meta = await getMeta(doctype);
	const tableFields = new Set(
		(meta?.fields || [])
			.filter((f) => f.fieldtype === "Table" || f.fieldtype === "Table MultiSelect")
			.map((f) => f.fieldname)
	);
	const valueFields = (meta?.fields || [])
		.filter((f) => !VALUE_SKIP.has(f.fieldtype))
		.map((f) => f.fieldname);

	const changes = {};
	for (const f of valueFields) {
		if (!(f in values)) continue;
		if (!sameField(values[f], record[f], tableFields.has(f))) changes[f] = plain(values[f]);
	}
	if (!Object.keys(changes).length) return record;
	const updated = { ...record, ...changes, modified: nowString() };

	const entries = await outboxEntries();
	if (record.__offline === "insert") {
		// Not on the server yet: the queued insert simply carries the new values.
		const entry = entries.find(
			(e) => e.action === "insert" && e.doctype === doctype && e.name === name
		);
		if (entry) {
			entry.doc = { ...entry.doc, ...changes };
			if (entry.status === "error") entry.status = "pending";
			await putOutbox(entry);
		}
		updated.__offline = "insert";
	} else {
		let entry = entries.find(
			(e) =>
				e.action === "update" &&
				e.doctype === doctype &&
				e.name === name &&
				e.status !== "syncing"
		);
		if (!entry) {
			entry = {
				id: randomId(),
				seq: nextSeq(),
				action: "update",
				doctype,
				name,
				changes: {},
				base: {},
				base_modified: record.modified,
				status: "pending",
				created: nowString(),
			};
		}
		for (const [f, v] of Object.entries(changes)) {
			// The value before the *first* offline edit is the one the server knew.
			if (!(f in entry.changes)) entry.base[f] = plain(record[f]);
			entry.changes[f] = v;
		}
		if (entry.status === "error") entry.status = "pending";
		await putOutbox(entry);
		updated.__offline = "update";
	}
	await putRecords(doctype, [updated]);
	return updated;
}

// ---- Cached answers -----------------------------------------------------------

export function getCachedAnswer(key) {
	return idb.get("kv", `answer:${key}`).catch(() => null);
}

export function putCachedAnswer(key, body) {
	return idb.put("kv", body, `answer:${key}`).catch(() => {});
}
