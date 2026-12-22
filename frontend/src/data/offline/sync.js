// Keeping the phone and the server in step: download the user's data (all of
// it the first time, then only what changed), and send the Outbox in the order
// the changes were made, so a parent record reaches the server before the
// records entered under it.

import { ALL_STORES, idb } from "./db";
import { networkFetch } from "./fetchProxy";
import { markOffline, markOnline, offlineState } from "./state";
import {
	allRecords,
	deleteRecords,
	forgetAll,
	getRecord,
	isLocalName,
	offlineDoctypes,
	outboxEntries,
	putMetas,
	putOutbox,
	putRecords,
	refreshCounts,
	removeOutbox,
} from "./store";

const SYNC_EVERY_MS = 5 * 60 * 1000;
// Workspace pages and form scripts are fetched again at most this often.
const WARM_EVERY_MS = 6 * 60 * 60 * 1000;
// Where the service worker (src/sw.js) keeps the app page; same names there.
const SHELL_CACHE = "kit-app-shell";
const SHELL_KEY = "/home";
const ROUTES_KEY = "/__kit_routes__";
const IMAGE_CACHE = "kit-images";

// ---- Talking to the server, never the phone's copy ----------------------------------

class NetworkError extends Error {}

function stripTags(text) {
	return String(text).replace(/<[^>]*>/g, "");
}

function messageFrom(body) {
	try {
		const list = JSON.parse(body._server_messages || "[]").map((m) => {
			try {
				return JSON.parse(m).message;
			} catch {
				return m;
			}
		});
		if (list.length) return list.map(stripTags).join(" ");
	} catch {
		// fall through
	}
	if (body._error_message) return stripTags(body._error_message);
	const last = String(body.exception || body.exc_type || "")
		.split("\n")
		.filter(Boolean)
		.pop();
	return last || "The server refused this change.";
}

const csrfHeader = () =>
	window.csrf_token && window.csrf_token !== "{{ csrf_token }}"
		? { "X-Frappe-CSRF-Token": window.csrf_token }
		: {};

async function serverCall(method, params, { get = false } = {}) {
	let res;
	try {
		const query = get ? `?${new URLSearchParams(params || {})}` : "";
		res = await networkFetch(`/api/method/${method}${query}`, {
			method: get ? "GET" : "POST",
			headers: {
				Accept: "application/json",
				"Content-Type": "application/json; charset=utf-8",
				"X-Frappe-Site-Name": window.location.hostname,
				...csrfHeader(),
			},
			body: get ? undefined : JSON.stringify(params || {}),
		});
	} catch (e) {
		throw new NetworkError(e?.message || "Network error");
	}
	if ([502, 503, 504].includes(res.status)) throw new NetworkError(`Server unavailable (${res.status})`);
	let body = {};
	try {
		body = await res.json();
	} catch {
		// An HTML error page: nothing to read.
	}
	if (!res.ok) {
		const error = new Error(messageFrom(body));
		error.status = res.status;
		error.excType = body.exc_type;
		throw error;
	}
	markOnline();
	return body.message;
}

// A page opened offline comes from the phone's stored copy, whose CSRF token
// can be an older login's: the current one is asked for before sending.
async function refreshCsrfToken() {
	const token = await serverCall("foundation_vue_kit.offline.get_csrf_token", null, { get: true });
	if (token) window.csrf_token = token;
}

// ---- Who the data belongs to ---------------------------------------------------------

let started = false;
let timer = null;

// A different user on the same phone starts from nothing: one user's records
// must never show for another.
async function claimFor(user) {
	const owner = await idb.get("kv", "owner").catch(() => null);
	if (owner && owner !== user) {
		await idb.clear(ALL_STORES);
		forgetAll();
		await clearCaches();
	}
	await idb.put("kv", user, "owner");
	offlineState.user = user;
	offlineState.lastSync = (await idb.get("kv", "lastSync").catch(() => null)) || null;
	offlineState.ready = !!offlineState.lastSync;
	// Records still waiting to sync are only on this phone.
	const entries = await idb.getAll("outbox").catch(() => []);
	offlineState.local = Object.fromEntries(
		entries.filter((e) => e.action === "insert").map((e) => [e.name, true])
	);
	await refreshCounts();
}

async function clearCaches() {
	try {
		if (window.caches) {
			await caches.delete(SHELL_CACHE);
			await caches.delete(IMAGE_CACHE);
		}
	} catch {
		// ignore
	}
}

// Offline mode turned off for this site (App Setting). Changes still waiting on
// this device are sent first, then its copy of the data is removed. One that
// can't go yet (no network, an error to fix) keeps the copy and the Outbox.
export async function retireOffline(user) {
	if (!user || user === "Guest" || !(await idb.available())) return;
	if ((await outboxEntries()).length) {
		await claimFor(user);
		await push().catch(() => {});
		if ((await outboxEntries()).length) return;
	}
	await clearOfflineData();
}

export async function clearOfflineData() {
	started = false;
	clearInterval(timer);
	await idb.clear(ALL_STORES).catch(() => {});
	forgetAll();
	await clearCaches();
	Object.assign(offlineState, {
		user: null,
		pending: 0,
		errors: 0,
		conflicts: 0,
		ready: false,
		lastSync: null,
		local: {},
		renamed: {},
	});
}

// ---- Download ------------------------------------------------------------------------

let downloading = null;

export function download({ full = false } = {}) {
	if (!downloading) {
		downloading = exclusive("download", () => runDownload(full)).finally(() => {
			downloading = null;
			offlineState.downloading = false;
		});
	}
	return downloading;
}

async function runDownload(full) {
	offlineState.downloading = true;
	const since = full ? null : await idb.get("kv", "lastSync").catch(() => null);
	const metasHash = full ? null : await idb.get("kv", "metasHash").catch(() => null);
	const params = {};
	if (since) params.since = since;
	if (metasHash) params.metas_hash = metasHash;
	const data = await serverCall("foundation_vue_kit.offline.get_offline_data", params, { get: true });
	// Sent only when a DocType changed since the phone's copy.
	if (data.metas) {
		await putMetas(data.metas);
		await idb.put("kv", data.connections || {}, "connections");
		await idb.put("kv", data.metas_hash, "metasHash");
	}

	// DocTypes no longer shared with the user (a role taken away) leave the
	// phone, except records still waiting to sync.
	const before = await offlineDoctypes();
	for (const doctype of before.filter((d) => !(data.doctypes || []).includes(d))) {
		const gone = (await allRecords(doctype)).filter((r) => !r.__offline).map((r) => r.name);
		await deleteRecords(doctype, gone);
	}
	await idb.put("kv", data.doctypes || [], "doctypes");

	for (const doctype of data.doctypes || []) {
		const local = await allRecords(doctype);
		const pendingNames = new Set(local.filter((r) => r.__offline).map((r) => r.name));
		// A record with an offline edit keeps the edit; the sync checks it
		// against the server's version.
		const incoming = (data.records?.[doctype] || []).filter((r) => !pendingNames.has(String(r.name)));
		await putRecords(doctype, incoming);
		const keep = new Set((data.names?.[doctype] || []).map(String));
		const gone = local.filter((r) => !r.__offline && !keep.has(r.name)).map((r) => r.name);
		await deleteRecords(doctype, gone);
	}

	await idb.put("kv", data.server_time, "lastSync");
	offlineState.lastSync = data.server_time;
	offlineState.ready = true;
}

// ---- Upload (the Outbox) ---------------------------------------------------------------

let pushing = null;

// One tab at a time: two tabs sending the same Outbox would race over the same
// entries. Browsers without Web Locks have one tab per app in practice.
function exclusive(name, fn) {
	if (!navigator.locks?.request) return fn();
	return navigator.locks.request(`foundation-vue-kit-${name}`, fn);
}

export function push() {
	if (!pushing) pushing = exclusive("push", runPush).finally(() => (pushing = null));
	return pushing;
}

async function idMap() {
	return (await idb.get("kv", "idmap").catch(() => null)) || {};
}

// Swap temporary OFFLINE-… names for real IDs anywhere in a value.
function rename(value, map) {
	if (typeof value === "string") return map[value] ?? value;
	if (Array.isArray(value)) return value.map((v) => rename(v, map));
	if (value && typeof value === "object")
		return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, rename(v, map)]));
	return value;
}

function mentionsTemp(value) {
	if (typeof value === "string") return isLocalName(value) ? value : null;
	if (Array.isArray(value)) return value.map(mentionsTemp).find(Boolean) || null;
	if (value && typeof value === "object")
		return (
			Object.entries(value)
				.filter(([k]) => k !== "name")
				.map(([, v]) => mentionsTemp(v))
				.find(Boolean) || null
		);
	return null;
}

async function runPush() {
	if (!offlineState.online) return;
	const entries = (await outboxEntries()).filter((e) => e.status === "pending" || e.status === "syncing");
	if (!entries.length) {
		await refreshCounts();
		return;
	}
	offlineState.syncing = true;
	offlineState.lastSyncError = null;
	try {
		await refreshCsrfToken();
		for (const entry of entries) {
			const map = await idMap();
			const waitingFor = mentionsTemp(rename(entry.action === "insert" ? entry.doc : entry.changes, map));
			if (waitingFor) {
				// Linked to a record that hasn't synced (it has an error to fix).
				entry.note = waitingFor;
				await putOutbox(entry);
				continue;
			}
			delete entry.note;
			try {
				if (entry.action === "insert") await pushInsert(entry, map);
				else await pushUpdate(entry, map);
			} catch (e) {
				if (e instanceof NetworkError) throw e;
				entry.status = "error";
				entry.error = e.message;
				await putOutbox(entry);
			}
		}
	} catch (e) {
		if (e instanceof NetworkError) {
			markOffline();
			return;
		}
		// Logged out on the server: nothing will sync until the user logs in.
		if (e.status === 403 || e.status === 401) {
			offlineState.lastSyncError = "login";
			return;
		}
		offlineState.lastSyncError = e.message;
	} finally {
		offlineState.syncing = false;
		await refreshCounts();
	}
}

async function pushInsert(entry, map) {
	const doc = rename(entry.doc, map);
	const result = await serverCall("foundation_vue_kit.offline.push_insert", { client_id: entry.id, doc });
	const realName = String(result.name);
	if (realName !== entry.name) {
		map[entry.name] = realName;
		await idb.put("kv", map, "idmap");
	}
	const local = { ...offlineState.local };
	delete local[entry.name];
	offlineState.local = local;

	await deleteRecords(entry.doctype, [entry.name]);
	await putRecords(entry.doctype, [result.doc]);
	// Offline records that pointed at the temporary name now point at the real
	// one (only offline records can: the server never saw the name).
	for (const doctype of await offlineDoctypes()) {
		const changed = (await allRecords(doctype))
			.filter((r) => r.__offline && JSON.stringify(r).includes(entry.name))
			.map((r) => rename(r, map));
		await putRecords(doctype, changed);
	}
	await removeOutbox(entry.id);
	if (realName !== entry.name) offlineState.renamed = { ...offlineState.renamed, [entry.name]: realName };
}

async function pushUpdate(entry, map, force = false) {
	const name = map[entry.name] ?? entry.name;
	const result = await serverCall("foundation_vue_kit.offline.push_update", {
		client_id: entry.id,
		doctype: entry.doctype,
		name,
		changes: rename(entry.changes, map),
		base: rename(entry.base, map),
		base_modified: entry.base_modified,
		force: force ? 1 : 0,
	});
	if (result.status === "conflict") {
		entry.status = "conflict";
		entry.conflict_fields = result.fields;
		entry.server_doc = result.doc;
		await putOutbox(entry);
		return;
	}
	await putRecords(entry.doctype, [result.doc]);
	await removeOutbox(entry.id);
}

// ---- What the user decides on the Outbox page ------------------------------------------

// Conflict: keep this phone's values ("mine") or the server's.
export async function resolveConflict(entry, choice) {
	if (choice === "mine") {
		try {
			await refreshCsrfToken();
			await pushUpdate(entry, await idMap(), true);
		} catch (e) {
			if (e instanceof NetworkError) throw new Error("You are offline. Try again when connected.");
			entry.status = "error";
			entry.error = e.message;
			await putOutbox(entry);
		}
	} else {
		if (entry.server_doc) await putRecords(entry.doctype, [entry.server_doc]);
		await removeOutbox(entry.id);
	}
	await refreshCounts();
}

// After fixing a refused record in its form, or to retry after an error.
export async function retry(entry) {
	entry.status = "pending";
	entry.error = null;
	await putOutbox(entry);
	return push();
}

// Throw a change away. A new record disappears; an edit goes back to the
// server's version (fetched now if online, else at the next download).
export async function discard(entry) {
	await removeOutbox(entry.id);
	if (entry.action === "insert") {
		await deleteRecords(entry.doctype, [entry.name]);
		const local = { ...offlineState.local };
		delete local[entry.name];
		offlineState.local = local;
		return;
	}
	const record = await getRecord(entry.doctype, entry.name);
	if (record) {
		const restored = { ...record, ...(entry.base || {}) };
		delete restored.__offline;
		if (entry.server_doc) Object.assign(restored, entry.server_doc);
		await putRecords(entry.doctype, [restored]);
	}
	// The next download brings the server's copy back (the edit kept it out).
	await idb.delete("kv", "lastSync").catch(() => {});
}

// ---- Running it ------------------------------------------------------------------------

export async function syncNow({ full = false } = {}) {
	if (!offlineState.user) return;
	try {
		await push();
		await download({ full });
		// Changes made while downloading.
		if (offlineState.pending) await push();
	} catch (e) {
		if (e instanceof NetworkError) markOffline();
		else if (e.status === 403 || e.status === 401) offlineState.lastSyncError = "login";
		else offlineState.lastSyncError = e.message;
	}
}

// Store the app page for offline use right away. The service worker stores
// the pages it serves itself, but on the very first visit the page loaded
// before the service worker existed.
async function saveAppPage() {
	if (!window.caches) return;
	try {
		const res = await networkFetch(SHELL_KEY, { credentials: "same-origin", cache: "no-store" });
		const type = res.headers.get("content-type") || "";
		if (!res.ok || !type.includes("text/html")) return;
		const html = await res.text();
		if (!html.includes('name="foundation-vue-kit"')) return;
		const cache = await caches.open(SHELL_CACHE);
		await cache.put(
			new URL(SHELL_KEY, window.location.origin).href,
			new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } })
		);
	} catch {
		// Offline or storage blocked: the service worker stores it next visit.
	}
}

// The addresses the app opens (/<doctype route>), so the service worker can
// open them offline and leave every other address (Desk, website) alone.
export async function saveAppRoutes(routes) {
	const list = [...new Set(routes.filter(Boolean))];
	try {
		if (window.caches) {
			const cache = await caches.open(SHELL_CACHE);
			await cache.put(
				new URL(ROUTES_KEY, window.location.origin).href,
				new Response(JSON.stringify(list), { headers: { "Content-Type": "application/json" } })
			);
		}
		navigator.serviceWorker?.controller?.postMessage({ type: "KIT_ROUTES", routes: list });
	} catch {
		// ignore: the app still works online
	}
}

// Pictures the app shows on every page (logo, favicon), kept for offline.
export async function saveImages(urls) {
	if (!window.caches) return;
	try {
		const cache = await caches.open(IMAGE_CACHE);
		for (const url of [...new Set(urls.filter((u) => u && u.startsWith("/files/")))]) {
			if (await cache.match(url)) continue;
			const res = await networkFetch(url, { credentials: "same-origin" });
			if (res.ok) await cache.put(url, res);
		}
	} catch {
		// ignore
	}
}

// Answers the screens ask for that aren't records (workspace pages, form
// scripts), fetched through the app's own fetch so each is kept for offline.
async function warmScreens() {
	await saveAppPage();
	const last = await idb.get("kv", "warmedAt").catch(() => null);
	if (last && Date.now() - last < WARM_EVERY_MS) return;
	const get = (method, params) =>
		window
			.fetch(`/api/v2/method/${method}?${new URLSearchParams(params)}`, {
				headers: { Accept: "application/json", ...csrfHeader() },
			})
			.catch(() => {});
	for (const doctype of await offlineDoctypes()) {
		await get("foundation_vue_kit.api.get_client_scripts", { doctype });
	}
	const { modulesResource } = await import("@/data/modules");
	for (const mod of modulesResource.data || []) {
		if (!mod.workspaces?.length) continue;
		await get("foundation_vue_kit.api.get_module_page", { module: mod.name });
		for (const ws of mod.workspaces) {
			await get("foundation_vue_kit.api.get_module_page", { module: mod.name, workspace: ws.name });
		}
	}
	await idb.put("kv", Date.now(), "warmedAt").catch(() => {});
}

let currentUser = null;

export async function startOfflineSync(user) {
	if (!user || user === "Guest") return;
	currentUser = user;
	if (started && offlineState.user === user) return;
	started = true;
	// Not available (private window) or waiting for another tab: try again the
	// next time the app is opened or comes back into view.
	if (!(await idb.available())) {
		started = false;
		return;
	}
	await claimFor(user);
	if (offlineState.online) {
		await syncNow();
		warmScreens().catch(() => {});
	}
	clearInterval(timer);
	timer = setInterval(() => offlineState.online && syncNow(), SYNC_EVERY_MS);
}

if (typeof window !== "undefined") {
	window.addEventListener("kit:online", () => started && syncNow());
	// Back to the app (another tab closed, phone unlocked): catch up.
	document.addEventListener("visibilitychange", () => {
		if (document.visibilityState !== "visible" || !currentUser) return;
		if (!started) startOfflineSync(currentUser);
		else if (offlineState.online && (!offlineState.ready || offlineState.pending)) syncNow();
	});
	// A change saved offline (or saved online just as the network dropped)
	// goes out as soon as the network allows.
	let queuedTimer = null;
	window.addEventListener("kit:queued", () => {
		clearTimeout(queuedTimer);
		queuedTimer = setTimeout(() => started && offlineState.online && push(), 1500);
	});
	// While offline, check now and then whether the network is back: one
	// failed request (a blip) must not leave the app "Offline" for long.
	setInterval(async () => {
		if (!started || offlineState.online) return;
		try {
			const res = await networkFetch("/api/method/ping", { cache: "no-store" });
			if (res.ok) markOnline();
		} catch {
			// still offline
		}
	}, 10000);
}
