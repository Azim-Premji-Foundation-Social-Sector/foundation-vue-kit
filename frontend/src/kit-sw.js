// The app's service worker, served at /kit-sw.js (foundation_vue_kit/sw.py) so
// it may control the kit's pages at the site root. It answers only for the
// kit: its own page addresses and its own built files. Desk (/app), /api,
// website pages and everything else are never answered here and reach the
// server exactly as before.

import { cleanupOutdatedCaches, precacheAndRoute } from "workbox-precaching";
import { registerRoute } from "workbox-routing";
import { clientsClaim } from "workbox-core";

// Same names as src/data/offline/sync.js.
const SHELL_CACHE = "kit-app-shell";
const SHELL_KEY = "/home";
const ROUTES_KEY = "/__kit_routes__";
const IMAGE_CACHE = "kit-images";
const FILES_CACHE = "kit-app-files";
const FILES_PREFIX = "/assets/foundation_vue_kit/frontend/";
const SHELL_MARKER = 'name="foundation-vue-kit"';
// A page that hasn't started arriving by then opens from the stored copy.
const NAVIGATION_TIMEOUT_MS = 5000;

// The kit's own pages (see foundation_vue_kit/spa.py), and the root, which
// redirects to /home.
const KIT_PAGES = new Set(["", "home", "login", "app-settings", "module", "outbox"]);
// Never the kit's: Frappe's own addresses.
const NEVER = new Set([
	"app",
	"api",
	"assets",
	"files",
	"private",
	"desk",
	"backups",
	"socket.io",
	"printview",
	"print",
	"method",
	"update-password",
	"me",
	"third_party_login",
	"unsubscribe",
	".well-known",
]);

// Every built file of this version, stored at install: a screen first opened
// offline still has its code.
precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();
// A first install takes over the open page at once (an update waits for the
// page to ask, see OfflineSupport.vue), so this first visit is already stored.
clientsClaim();

self.addEventListener("message", (event) => {
	if (event.data?.type === "SKIP_WAITING") self.skipWaiting();
	if (event.data?.type === "KIT_ROUTES" && Array.isArray(event.data.routes)) {
		routes = new Set(event.data.routes);
	}
});

// The DocType addresses the app opens, as the app last stored them. Null
// until read: a service worker is started fresh for many requests.
let routes = null;
const routesReady = (async () => {
	try {
		const res = await caches.match(ROUTES_KEY, { cacheName: SHELL_CACHE });
		const list = res ? await res.json() : [];
		if (routes === null) routes = new Set(list);
	} catch {
		if (routes === null) routes = new Set();
	}
})();

async function isKitPage(segment) {
	if (KIT_PAGES.has(segment)) return true;
	await routesReady;
	return routes.has(segment);
}

async function storeShell(response) {
	const type = response.headers.get("content-type") || "";
	if (!response.ok || response.type !== "basic" || !type.includes("text/html")) return;
	const html = await response.text();
	// Only the app page itself, never an error or website page.
	if (!html.includes(SHELL_MARKER)) return;
	const cache = await caches.open(SHELL_CACHE);
	await cache.put(
		SHELL_KEY,
		new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } })
	);
}

// Network first, so online nothing changes; offline, or with a network too
// slow to answer, the stored app page opens and the router shows the screen.
// Every kit address is the same page, so one stored copy opens all of them.
async function openPage(event, segment) {
	const network = fetch(event.request);
	event.waitUntil(
		network
			.then(async (response) => {
				if (await isKitPage(segment)) await storeShell(response.clone());
			})
			.catch(() => {})
	);
	const timeout = new Promise((resolve) => setTimeout(resolve, NAVIGATION_TIMEOUT_MS, null));
	const first = await Promise.race([network.catch(() => null), timeout]);
	if (first) return first;
	if (await isKitPage(segment)) {
		const stored = await caches.match(SHELL_KEY, { cacheName: SHELL_CACHE });
		if (stored) return stored;
	}
	// Not the kit's, or nothing stored: wait for the network as the browser
	// would, and show its own error if there is none.
	return network;
}

// Built files of an older version (an open page from before an update, or the
// stored app page) are kept as they are fetched: their names change with
// every build, so a stored copy never goes stale.
async function builtFile(request) {
	const cache = await caches.open(FILES_CACHE);
	const stored = await cache.match(request);
	if (stored) return stored;
	const response = await fetch(request);
	if (response.ok) {
		await cache.put(request, response.clone());
		const keys = await cache.keys();
		for (const old of keys.slice(0, Math.max(0, keys.length - 400))) await cache.delete(old);
	}
	return response;
}

function pageSegment(url) {
	try {
		return decodeURIComponent(url.pathname.split("/")[1] || "");
	} catch {
		return null;
	}
}

// Routes are tried in the order they're registered: precacheAndRoute's (the
// current version's files) comes first. A request no route matches is not
// touched at all.
registerRoute(({ request, url }) => {
	if (request.mode !== "navigate" || url.origin !== self.location.origin) return false;
	const segment = pageSegment(url);
	if (segment === null || NEVER.has(segment) || segment.includes(".")) return false;
	// Once the app's addresses are known, any other page is left alone. Before
	// (a cold start), a page goes through openPage, which only serves the
	// stored copy if it turns out to be the kit's.
	return KIT_PAGES.has(segment) || routes === null || routes.has(segment);
}, ({ event, url }) => openPage(event, pageSegment(url)));

registerRoute(
	({ url }) => url.origin === self.location.origin && url.pathname.startsWith(FILES_PREFIX),
	({ request }) => builtFile(request)
);

// The logo and favicon the app keeps (sync.js saveImages): online they come
// from the server as always; offline, from the stored copy.
registerRoute(
	({ request, url }) =>
		url.origin === self.location.origin &&
		request.destination === "image" &&
		url.pathname.startsWith("/files/"),
	({ request, url }) =>
		fetch(request).catch(async () => {
			const stored = await caches.match(url.pathname, { cacheName: IMAGE_CACHE });
			return stored || Response.error();
		})
);
