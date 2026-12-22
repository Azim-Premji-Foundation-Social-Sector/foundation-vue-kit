// Offline mode's one switch point. Every request the app makes (frappe-ui's
// call(), useCall, useDoc, createResource) goes through window.fetch, so
// wrapping it here makes every screen work offline without each one knowing
// about it:
//   - reads go to the server while it answers, and teach the phone (metas,
//     records, other answers); with no network, or a network too slow to
//     answer, they're answered from the phone's copy instead
//   - a new record or an edit with no network goes to the Outbox (see
//     store.js) and is answered as saved; sync.js sends it later
//   - anything else (delete, settings ...) says plainly it needs internet

import { idb } from "./db";
import { offlineState, markOnline, markOffline } from "./state";
import {
	allRecords,
	connectionRecords,
	countRecords,
	deleteRecords,
	formConnections,
	getCachedAnswer,
	getList,
	getMeta,
	getRecord,
	getValue,
	hasDoctype,
	isLocalName,
	linkTitles,
	listPage,
	matches,
	outboxEntries,
	putCachedAnswer,
	putMetas,
	putRecords,
	queueInsert,
	queueUpdate,
	randomId,
	removeOutbox,
	searchLink,
} from "./store";

let realFetch = null;

// A read that hasn't answered by then is answered from the phone, when it can
// be: on a weak network the user keeps working instead of waiting.
const READ_TIMEOUT_MS = 8000;
// A save that hasn't answered by then goes to the Outbox instead (sent again
// with the same id, so the server never makes it twice).
const WRITE_TIMEOUT_MS = 30000;
// Methods that only read: safe to answer from the phone's copy. Anything else
// is treated as a change and never answered from an old copy.
const READ_RE = /^(get|search|has_|fetch|load|list|count|validate)/;
// Too big, too frequent, or already answered from the records themselves.
const NO_CACHE = new Set([
	"frappe.desk.search.search_link",
	"frappe.client.get_list",
	"frappe.client.get_count",
	"foundation_vue_kit.offline.get_offline_data",
	"foundation_vue_kit.offline.get_csrf_token",
	"foundation_vue_kit.api.get_connection_records",
]);
const OFFLINE_HEADERS = { "Content-Type": "application/json", "X-Kit-Offline": "1" };

function stable(value) {
	if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
	if (value && typeof value === "object") {
		return `{${Object.keys(value)
			.sort()
			.map((k) => `${JSON.stringify(k)}:${stable(value[k])}`)
			.join(",")}}`;
	}
	return JSON.stringify(value ?? null);
}

// Params arrive as JSON text ('["a","b"]') or real values: read both.
function parsed(value) {
	if (typeof value !== "string") return value;
	const s = value.trim();
	if (!s.startsWith("{") && !s.startsWith("[")) return value;
	try {
		return JSON.parse(s);
	} catch {
		return value;
	}
}

function describe(input, init = {}) {
	if (typeof input !== "string" && !(input instanceof URL)) return null;
	const url = new URL(String(input), window.location.origin);
	if (url.origin !== window.location.origin || !url.pathname.startsWith("/api/")) return null;

	const http = String(init.method || "GET").toUpperCase();
	const params = {};
	url.searchParams.forEach((v, k) => (params[k] = v));
	if (typeof init.body === "string") {
		try {
			Object.assign(params, JSON.parse(init.body));
		} catch {
			new URLSearchParams(init.body).forEach((v, k) => (params[k] = v));
		}
	} else if (init.body instanceof URLSearchParams) {
		init.body.forEach((v, k) => (params[k] = v));
	} else if (init.body) {
		// FormData (file upload) and the like: never answered offline.
		return { url, http, v2: url.pathname.startsWith("/api/v2/"), kind: "other", write: http !== "GET", params };
	}

	const v2 = url.pathname.startsWith("/api/v2/");
	const path = url.pathname;
	let m;
	// The query string's order doesn't matter: its params are in `params`.
	const req = { url, http, v2, params, key: `${http} ${path}#${stable(params)}` };
	if ((m = path.match(/^\/api\/(?:v2\/)?method\/(.+)$/))) {
		req.kind = "method";
		req.method = decodeURIComponent(m[1]);
		const last = req.method.split(".").pop();
		req.write = !(http === "GET" || READ_RE.test(last));
	} else if ((m = path.match(/^\/api\/v2\/doctype\/([^/]+)\/meta$/))) {
		Object.assign(req, { kind: "meta", doctype: decodeURIComponent(m[1]), write: false });
	} else if ((m = path.match(/^\/api\/v2\/doctype\/([^/]+)\/count$/))) {
		Object.assign(req, { kind: "count", doctype: decodeURIComponent(m[1]), write: http !== "GET" });
	} else if ((m = path.match(/^\/api\/v2\/document\/([^/]+)\/([^/]+)$/))) {
		Object.assign(req, {
			kind: "doc",
			doctype: decodeURIComponent(m[1]),
			name: decodeURIComponent(m[2]),
			write: http !== "GET",
		});
	} else if ((m = path.match(/^\/api\/v2\/document\/([^/]+)$/))) {
		Object.assign(req, { kind: "doclist", doctype: decodeURIComponent(m[1]), write: http !== "GET" });
	} else {
		Object.assign(req, { kind: "other", write: http !== "GET" });
	}
	return req;
}

function json(body, status = 200, headers = OFFLINE_HEADERS) {
	return new Response(JSON.stringify(body), { status, headers });
}

function respond(req, value) {
	return json(req.v2 ? { data: value } : { message: value });
}

function offlineError(message) {
	const text = message || "You are offline. This needs an internet connection.";
	return json(
		{
			message: text,
			_error_message: text,
			exc_type: "OfflineError",
			errors: [{ type: "Offline", message: text }],
		},
		503
	);
}

function withTimeout(promise, ms) {
	let timer;
	return Promise.race([
		promise,
		new Promise((_, reject) => {
			timer = setTimeout(() => reject(new TypeError("Network timeout")), ms);
		}),
	]).finally(() => clearTimeout(timer));
}

const looksOffline = () =>
	!offlineState.online || (typeof navigator !== "undefined" && navigator.onLine === false);

// ---- Learning from the server's answers ------------------------------------------

async function learn(req, res) {
	try {
		const text = await res.text();
		if (text.length > 2_000_000) return;
		const body = JSON.parse(text);
		const value = req.v2 ? body.data : body.message;
		if (req.kind === "meta" && value?.name) {
			await putMetas({ [value.name]: value });
			return;
		}
		if (req.kind === "doc" && value?.name) {
			if (await keepRecord(req.doctype, value)) return;
		} else if (req.kind === "method" && req.method === "frappe.client.get" && value?.name) {
			if (await keepRecord(value.doctype || req.params.doctype, value)) return;
		} else if ((req.kind === "doclist" || req.kind === "count") && (await hasDoctype(req.doctype))) {
			// Answered from the records themselves.
			return;
		}
		if (req.kind === "method" && NO_CACHE.has(req.method)) return;
		await putCachedAnswer(req.key, text);
	} catch {
		// Only a missed chance to remember: never an error for the screen.
	}
}

// A record seen online refreshes the phone's copy, unless the phone holds an
// offline edit to it, which must not be thrown away. False when the doctype
// isn't kept on the phone (its answer is cached as it came instead).
async function keepRecord(doctype, doc) {
	if (!doctype || !(await hasDoctype(doctype))) return false;
	const local = await getRecord(doctype, doc.name);
	if (!local?.__offline) await putRecords(doctype, [doc]);
	return true;
}

async function cachedResponse(req) {
	const text = await getCachedAnswer(req.key);
	if (!text) return null;
	return new Response(text, { status: 200, headers: OFFLINE_HEADERS });
}

// ---- Answering from the phone ----------------------------------------------------

async function answerLocally(req) {
	const p = req.params;
	if (req.kind === "meta") {
		const meta = await getMeta(req.doctype);
		return meta ? respond(req, meta) : null;
	}
	if (req.kind === "doc" && req.http === "GET") {
		const doc = await getRecord(req.doctype, req.name);
		return doc ? respond(req, doc) : cachedResponse(req);
	}
	if (req.kind === "doclist" && req.http === "GET") {
		if (!(await hasDoctype(req.doctype))) return cachedResponse(req);
		const page = await listPage({ ...p, doctype: req.doctype, filters: parsed(p.filters) });
		return json({ data: page.rows, has_next_page: page.hasNext });
	}
	if (req.kind === "count" && req.http === "GET") {
		if (!(await hasDoctype(req.doctype))) return cachedResponse(req);
		return respond(req, await countRecords({ doctype: req.doctype, filters: parsed(p.filters) }));
	}
	if (req.kind !== "method") return null;

	switch (req.method) {
		case "frappe.client.get": {
			const doc = await getRecord(p.doctype, p.name);
			if (doc) return respond(req, doc);
			break;
		}
		case "frappe.client.get_value":
			if (await hasDoctype(p.doctype)) {
				const value = await getValue({
					doctype: p.doctype,
					filters: parsed(p.filters),
					fieldname: parsed(p.fieldname),
				});
				if (value) return respond(req, value);
			}
			break;
		case "frappe.client.get_list":
			if (await hasDoctype(p.doctype))
				return respond(req, await getList({ ...p, filters: parsed(p.filters) }));
			break;
		case "frappe.client.get_count":
			if (await hasDoctype(p.doctype))
				return respond(req, await countRecords({ doctype: p.doctype, filters: parsed(p.filters) }));
			break;
		case "frappe.desk.search.search_link":
			if (await hasDoctype(p.doctype))
				return respond(req, await searchLink({ ...p, filters: parsed(p.filters) }));
			break;
		case "foundation_vue_kit.api.get_link_titles":
			if (await hasDoctype(p.doctype)) return respond(req, await linkTitles(p));
			break;
		// Counted from the phone's records, so records saved offline count too.
		case "foundation_vue_kit.api.get_form_connections": {
			const value = await formConnections(p);
			if (value) return respond(req, value);
			break;
		}
		case "foundation_vue_kit.api.get_connection_records": {
			const value = await connectionRecords(p);
			if (value) return respond(req, value);
			break;
		}
		case "frappe.client.has_permission": {
			// A record only on this phone is the user's own, not yet sent.
			if (isLocalName(p.docname)) return respond(req, { has_permission: true });
			const cached = await cachedResponse(req);
			if (cached) return cached;
			// Never asked online: allow everything but delete. The server still
			// checks every change when it syncs.
			return respond(req, { has_permission: p.perm_type !== "delete" });
		}
	}
	return cachedResponse(req);
}

// What a write is, in Outbox terms, or null when it can't be done offline.
function outboxTarget(req) {
	const p = req.params;
	if (req.kind === "method" && req.method === "frappe.client.insert") {
		const doc = parsed(p.doc);
		return doc?.doctype ? { action: "insert", doc } : null;
	}
	if (req.kind === "method" && req.method === "frappe.client.save") {
		const doc = parsed(p.doc);
		return doc?.doctype && doc?.name
			? { action: "update", doctype: doc.doctype, name: doc.name, values: doc }
			: null;
	}
	if (req.kind === "doclist" && req.http === "POST")
		return { action: "insert", doc: { ...p, doctype: req.doctype } };
	if (req.kind === "doc" && req.http === "PUT")
		return { action: "update", doctype: req.doctype, name: req.name, values: p };
	return null;
}

// Only records of the downloaded doctypes can wait in the Outbox; a child row
// inserted on its own (parenttype) goes through Frappe's normal insert.
async function canQueue(target) {
	if (!target) return false;
	if (target.action === "insert")
		return !target.doc.parenttype && (await hasDoctype(target.doc.doctype));
	return !!(await getRecord(target.doctype, target.name));
}

async function saveLocally(target, clientId) {
	if (target.action === "insert") {
		if (!(await hasDoctype(target.doc.doctype))) {
			return offlineError(
				"This form can't be saved offline yet. Connect to the internet once so it can download."
			);
		}
		const record = await queueInsert(target.doc, clientId);
		window.dispatchEvent(new CustomEvent("kit:queued", { detail: record }));
		return json({ message: record, data: record });
	}
	if (!(await getRecord(target.doctype, target.name))) {
		return offlineError("This record is not on this phone, so it can't be changed offline.");
	}
	const record = await queueUpdate(target.doctype, target.name, target.values);
	window.dispatchEvent(new CustomEvent("kit:queued", { detail: record }));
	return json({ message: record, data: record });
}

// A record saved offline and not sent yet, deleted: nothing to tell the
// server, it simply goes from the phone.
async function deleteLocal(doctype, name) {
	for (const entry of await outboxEntries()) {
		if (entry.doctype === doctype && entry.name === name) await removeOutbox(entry.id);
	}
	await deleteRecords(doctype, [name]);
	const local = { ...offlineState.local };
	delete local[name];
	offlineState.local = local;
}

// ---- Online answers, with what only this phone knows yet --------------------------

// Records saved offline belong on the first page of their list, and an
// offline edit shows over the server's copy, until they sync.
async function withUnsyncedList(req, res) {
	const p = req.params;
	if (!(await hasDoctype(req.doctype))) return res;
	const meta = await getMeta(req.doctype);
	const records = await allRecords(req.doctype);
	const edited = new Map(records.filter((r) => r.__offline === "update").map((r) => [r.name, r]));
	const added =
		Number(p.start || 0) === 0
			? records.filter((r) => r.__offline === "insert" && matches(r, parsed(p.filters), meta))
			: [];
	if (!edited.size && !added.length) return res;
	try {
		const body = await res.clone().json();
		const fields = parsed(p.fields) || [];
		const pick = (r) =>
			Object.fromEntries([
				["name", r.name],
				["__offline", r.__offline],
				...fields.map((f) => [f, r[f] ?? null]),
			]);
		const rows = (body.data || []).map((row) =>
			edited.has(row.name) ? { ...row, ...pick(edited.get(row.name)) } : row
		);
		return json({ ...body, data: [...added.map(pick), ...rows] });
	} catch {
		return res;
	}
}

async function withUnsyncedCount(req, res) {
	if (!(await hasDoctype(req.doctype))) return res;
	const meta = await getMeta(req.doctype);
	const extra = (await allRecords(req.doctype)).filter(
		(r) => r.__offline === "insert" && matches(r, parsed(req.params.filters), meta)
	).length;
	if (!extra) return res;
	try {
		const body = await res.clone().json();
		return json({ ...body, data: (Number(body.data) || 0) + extra });
	} catch {
		return res;
	}
}

// A real record's Connections still count the records linked to it that were
// saved offline and haven't synced yet.
async function withUnsyncedConnections(req, res) {
	try {
		const body = await res.clone().json();
		const value = req.v2 ? body.data : body.message;
		if (req.method === "foundation_vue_kit.api.get_form_connections") {
			let changed = false;
			for (const group of value?.groups || []) {
				for (const item of group.items || []) {
					if (!(await hasDoctype(item.doctype))) continue;
					const meta = await getMeta(item.doctype);
					const extra = (await allRecords(item.doctype)).filter(
						(r) => r.__offline === "insert" && matches(r, item.filters, meta)
					).length;
					if (extra) {
						item.count = (item.count || 0) + extra;
						changed = true;
					}
				}
			}
			return changed ? respond(req, value) : res;
		}
		const local = ((await connectionRecords(req.params)) || []).filter((r) => isLocalName(r.name));
		if (!local.length) return res;
		return respond(req, [...local, ...(value || [])]);
	} catch {
		return res;
	}
}

const CONNECTION_METHODS = new Set([
	"foundation_vue_kit.api.get_form_connections",
	"foundation_vue_kit.api.get_connection_records",
]);

// Swap temporary OFFLINE-… names for real IDs anywhere in a value.
function renameTemp(value, map) {
	if (typeof value === "string") return map[value] ?? value;
	if (Array.isArray(value)) return value.map((v) => renameTemp(v, map));
	if (value && typeof value === "object")
		return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, renameTemp(v, map)]));
	return value;
}

// A temporary name in any field other than the record's own name.
function mentionsTemp(value, top = true) {
	if (typeof value === "string") return isLocalName(value);
	if (Array.isArray(value)) return value.some((v) => mentionsTemp(v, false));
	if (value && typeof value === "object")
		return Object.entries(value).some(([k, v]) => !(top && k === "name") && mentionsTemp(v, false));
	return false;
}

async function idMap() {
	return (await idb.get("kv", "idmap").catch(() => null)) || {};
}

// Online insert of a downloaded doctype: sent under an id of the phone's own,
// so that if the connection drops after the server saved it (but before the
// answer came back) the queued retry gets that record, not a duplicate.
async function insertWithId(req, init, target, clientId) {
	const res = await realFetch("/api/method/foundation_vue_kit.offline.push_insert", {
		...init,
		method: "POST",
		body: JSON.stringify({ client_id: clientId, doc: target.doc }),
	});
	if (!res.ok) return res;
	const body = await res.json();
	const doc = body.message?.doc;
	// Same shape a plain insert answers with, and the same notices (msgprint on save).
	const out = req.v2 ? { data: doc } : { message: doc };
	if (body._server_messages) out._server_messages = body._server_messages;
	return new Response(JSON.stringify(out), {
		status: 200,
		headers: { "Content-Type": "application/json" },
	});
}

async function proxied(input, init = {}) {
	let req = describe(input, init);
	if (!req) return realFetch(input, init);

	// A form still open on a record that has since synced: talk to the server
	// about its real ID.
	if (req.kind === "doc" && isLocalName(req.name)) {
		const realName = (await idMap())[req.name];
		if (realName) {
			input = String(input)
				.replace(encodeURIComponent(req.name), encodeURIComponent(realName))
				.replace(req.name, realName);
			req = describe(input, init);
		}
	}

	// Records saved offline exist only on this phone until they sync.
	if (req.kind === "doc" && isLocalName(req.name)) {
		if (req.http === "GET") return (await answerLocally(req)) || offlineError();
		if (req.http === "PUT") return saveLocally(outboxTarget(req));
		if (req.http === "DELETE") {
			await deleteLocal(req.doctype, req.name);
			return respond(req, "ok");
		}
		return offlineError("This record has not synced yet.");
	}
	if (
		req.kind === "method" &&
		["frappe.client.get", "frappe.client.get_value"].includes(req.method) &&
		isLocalName(req.params.name ?? req.params.filters)
	) {
		return (await answerLocally(req)) || offlineError();
	}
	// Connections or permissions of a record that exists only on this phone:
	// the server has never heard of it.
	if (
		req.kind === "method" &&
		(CONNECTION_METHODS.has(req.method) || req.method === "frappe.client.has_permission") &&
		isLocalName(req.params.name ?? req.params.docname)
	) {
		return (await answerLocally(req)) || offlineError();
	}

	if (req.write) {
		const target = outboxTarget(req);
		const queueable = await canQueue(target);
		if (target) {
			// Linked to a record saved offline: once that one has synced, use its
			// real ID; until then this one waits in the Outbox behind it (the
			// server can't save a link to a record it doesn't have yet).
			const map = await idMap();
			if (target.doc) target.doc = renameTemp(target.doc, map);
			if (target.values) target.values = renameTemp(target.values, map);
			if (queueable && mentionsTemp(target.doc || target.values)) return saveLocally(target);
		}
		if (looksOffline()) return queueable ? saveLocally(target) : offlineError();
		const clientId = queueable && target.action === "insert" ? randomId() : null;
		const pending = clientId ? insertWithId(req, init, target, clientId) : realFetch(input, init);
		try {
			const res = queueable ? await withTimeout(pending, WRITE_TIMEOUT_MS) : await pending;
			if ([502, 503, 504].includes(res.status) && queueable) {
				markOffline();
				return saveLocally(target, clientId || undefined);
			}
			markOnline();
			if (res.ok && target) {
				const doctype = target.doctype || target.doc?.doctype;
				learn({ ...req, kind: "doc", doctype }, res.clone());
			}
			return res;
		} catch (e) {
			if (init.signal?.aborted) throw e;
			// Slow or gone: kept on the phone. The request may still arrive; an
			// insert carries its id, so the sync gets that record back.
			if (e?.message !== "Network timeout") markOffline();
			if (queueable) return saveLocally(target, clientId || undefined);
			return offlineError();
		}
	}

	if (looksOffline()) {
		return (await answerLocally(req)) || offlineError();
	}
	try {
		const pending = realFetch(input, init);
		let res;
		try {
			res = await withTimeout(pending, READ_TIMEOUT_MS);
		} catch (e) {
			if (e?.message !== "Network timeout") throw e;
			// Slow, not necessarily offline (a busy server, a big report): use
			// the phone's copy if there is one, else keep waiting for the server.
			// Never marked offline for slowness alone: only a failed request is.
			const local = await answerLocally(req);
			if (local) {
				pending.then((late) => late.ok && learn(req, late.clone())).catch(() => {});
				return local;
			}
			res = await pending;
		}
		// A gateway error is the server being unreachable, not an answer.
		if ([502, 503, 504].includes(res.status)) {
			return (await answerLocally(req)) || res;
		}
		markOnline();
		if (res.ok) {
			learn(req, res.clone());
			if (req.kind === "doclist") return withUnsyncedList(req, res);
			if (req.kind === "count") return withUnsyncedCount(req, res);
			if (req.kind === "method" && CONNECTION_METHODS.has(req.method))
				return withUnsyncedConnections(req, res);
		}
		return res;
	} catch (e) {
		if (init.signal?.aborted) throw e;
		markOffline();
		const local = await answerLocally(req);
		if (local) return local;
		throw e;
	}
}

export function installFetchProxy() {
	if (realFetch || typeof window === "undefined") return;
	realFetch = window.fetch.bind(window);
	window.fetch = proxied;
}

// For sync.js: straight to the server, never answered from the phone.
export function networkFetch(input, init) {
	return (realFetch || window.fetch)(input, init);
}
