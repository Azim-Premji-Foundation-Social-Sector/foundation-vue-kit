import { createRouter, createWebHistory, START_LOCATION } from "vue-router";
import { session, initialUserCheck, userResource } from "@/data/session";
import {
	modulesResource,
	findModuleByRoute,
	findModuleByName,
	findModuleByPagePath,
	moduleHomeRoute,
	setActiveModule,
} from "@/data/modules";
import { offlineState } from "@/data/offline/state";
import { settingsEntriesResource, findSettingsEntryByRoute } from "@/data/settingsEntries";
import { loadListState, pickListState } from "@/data/listState";

const routes = [
	{
		path: "/login",
		name: "Login",
		component: () => import("@/pages/Login.vue"),
	},
	{ path: "/", redirect: "/home" },
	// Where Desk's desktop icons point (public/js/desk_icons.bundle.js): the guard
	// below turns the sidebar's name into its workspace page here.
	{ path: "/open/:sidebar", name: "OpenSidebar", component: () => import("@/pages/Home.vue") },
	{
		path: "/home",
		name: "Home",
		component: () => import("@/pages/Home.vue"),
	},
	{
		path: "/outbox",
		name: "Outbox",
		component: () => import("@/pages/Outbox.vue"),
	},
	{
		path: "/app-settings",
		name: "AppSettings",
		component: () => import("@/pages/AppSettingsPage.vue"),
	},
	// A module's workspace page, built from one of the Desk workspaces it lists
	// (the first when none is named).
	{
		path: "/module/:moduleName/:workspaceName?",
		name: "ModulePage",
		component: () => import("@/pages/ModulePage.vue"),
		props: (route) => ({
			moduleName: route.params.moduleName,
			workspaceName: route.params.workspaceName || "",
		}),
		meta: { remountOnParamChange: true },
	},
	// Generic metadata-driven pages for any doctype listed in an App Module
	// Setting (or a settings doctype). The guard below resolves :doctypeRoute to
	// the doctype name and hands it over as route.meta.resolvedDoctype.
	{
		path: "/:doctypeRoute",
		name: "DoctypeList",
		component: () => import("@/pages/DoctypeList.vue"),
		props: (route) => ({ doctype: route.meta.resolvedDoctype }),
		meta: { remountOnParamChange: true, keepOnQueryChange: true },
	},
	{
		path: "/:doctypeRoute/new",
		name: "DoctypeNew",
		component: () => import("@/pages/DoctypeForm.vue"),
		props: (route) => ({ doctype: route.meta.resolvedDoctype, isNew: true }),
		meta: { remountOnParamChange: true },
	},
	{
		path: "/:doctypeRoute/:name",
		name: "DoctypeForm",
		component: () => import("@/pages/DoctypeForm.vue"),
		props: (route) => ({ doctype: route.meta.resolvedDoctype, name: route.params.name }),
		meta: { remountOnParamChange: true },
	},
	// Anything else (a mistyped or stale URL) lands on Home.
	{
		path: "/:pathMatch(.*)*",
		redirect: "/home",
	},
];

const router = createRouter({
	history: createWebHistory("/"),
	routes,
});

// In-app navigation never re-checks the server session by itself, so a
// session that died elsewhere (logged out in another tab, expired) would leave
// a signed-in-looking UI. Re-check in the background when the tab comes back
// into view, and at most once a minute while navigating.
const REVALIDATE_INTERVAL_MS = 60_000;
let lastCheckedAt = Date.now();

function recheckAuthIfStale() {
	if (Date.now() - lastCheckedAt < REVALIDATE_INTERVAL_MS) return;
	lastCheckedAt = Date.now();
	userResource.fetch().catch(() => {});
}

document.addEventListener("visibilitychange", () => {
	if (document.visibilityState === "visible") {
		lastCheckedAt = Date.now();
		userResource.fetch().catch(() => {});
	}
});

// Both lists need a signed-in user (a guest gets a 403), so they're fetched
// from the guard once one is known. A failed fetch isn't remembered: the next
// navigation tries again. Never wait forever on a stalled request.
const pending = new Map();
function ensureLoaded(resource) {
	if (resource.data) return Promise.resolve();
	if (!pending.has(resource)) {
		const request = resource.fetch().finally(() => pending.delete(resource));
		pending.set(resource, request);
	}
	return Promise.race([pending.get(resource), new Promise((r) => setTimeout(r, 8000))]);
}

router.beforeEach(async (to, from) => {
	if (from === START_LOCATION) {
		// On the first navigation the session isn't known until the initial
		// check resolves - don't treat "not checked yet" as "signed out".
		await Promise.race([initialUserCheck, new Promise((r) => setTimeout(r, 8000))]);
	} else {
		recheckAuthIfStale();
	}

	if (to.name !== "Login" && !session.user) return { name: "Login" };
	if (to.name === "Login") return session.user ? { name: "Home" } : true;

	// Desk users start from Desk's desktop, whose icons open this app; Home's
	// tiles are only for website users, and for anyone while offline (Desk
	// isn't saved on the device). ?group= opens a group's icons, so it stays.
	if (to.name === "Home" && !to.query.group && window.desk_user && offlineState.online && navigator.onLine) {
		window.location.replace("/app");
		return false;
	}

	await Promise.all([ensureLoaded(modulesResource), ensureLoaded(settingsEntriesResource)]);

	if (to.name === "OpenSidebar") return sidebarRoute(String(to.params.sidebar || ""));

	if (to.name === "ModulePage") {
		const mod = findModuleByName(to.params.moduleName);
		if (!mod?.workspaces?.length) return { name: "Home" };
		const workspaceName = to.params.workspaceName;
		if (workspaceName && !mod.workspaces.some((ws) => ws.name === workspaceName))
			return { name: "ModulePage", params: { moduleName: mod.name } };
		setActiveModule(mod);
	} else if (to.params.doctypeRoute) {
		const item = findModuleByRoute(to.params.doctypeRoute);
		if (item) {
			to.meta.resolvedDoctype = item.doctype_name;
			setActiveModule(item.module);
		} else {
			const entry = findSettingsEntryByRoute(to.params.doctypeRoute);
			if (entry && !entry.is_single) {
				to.meta.resolvedDoctype = entry.doctype;
				setActiveModule(null);
			} else {
				// A list no sidebar here shows, reached from a link (a custom block's
				// card): opened here when the server says the user may read it.
				const doctype = await resolveDoctypeRoute(to.params.doctypeRoute);
				if (!doctype) return { name: "Home" };
				to.meta.resolvedDoctype = doctype;
				// Keep the sidebar the link came from (?module= when it opened a new tab).
				const from = to.query.module ? findModuleByName(String(to.query.module)) : null;
				if (from) setActiveModule(from);
			}
		}
	} else {
		setActiveModule(findModuleByPagePath(to.path) || null);
	}

	// A list opened without filters in its address (breadcrumb, sidebar, back
	// from a form) shows the filters it was left with, as Desk does.
	if (to.name === "DoctypeList" && !Object.keys(pickListState(to.query)).length) {
		const saved = loadListState(to.params.doctypeRoute);
		if (saved && Object.keys(saved).length) return { ...to, query: { ...to.query, ...saved } };
	}
	return true;
});

const resolvedRoutes = new Map();

// The doctype behind a list address the modules don't list, or null. Remembered
// per address, so going back and forth doesn't ask the server again.
async function resolveDoctypeRoute(route) {
	if (!resolvedRoutes.has(route)) {
		try {
			const res = await fetch(
				`/api/method/foundation_vue_kit.api.resolve_doctype_route?route=${encodeURIComponent(route)}`,
				{ headers: { Accept: "application/json" }, credentials: "same-origin" }
			);
			// Not remembered when it failed (offline, a server error): it may work next time.
			if (!res.ok) return null;
			resolvedRoutes.set(route, (await res.json()).message?.doctype || null);
		} catch {
			return null;
		}
	}
	return resolvedRoutes.get(route);
}

// A Desk sidebar's page here: its own module, or its part of a Desk folder
// (the folder's workspace for that sidebar). Unknown names land on Home.
function sidebarRoute(sidebar) {
	const key = sidebar.toLowerCase();
	const mods = modulesResource.data || [];
	const own = mods.find((m) => m.desk && m.name.toLowerCase() === key);
	if (own) return moduleHomeRoute(own);
	const folder = mods.find((m) => m.members && key in m.members);
	if (!folder) {
		// Newer v16 links a Desktop Icon to a workspace, not its sidebar: open
		// that workspace in the module that holds it.
		const holder = mods.find((m) => (m.workspaces || []).some((w) => w.name.toLowerCase() === key));
		if (!holder) return { name: "Home" };
		const workspace = holder.workspaces.find((w) => w.name.toLowerCase() === key);
		return { name: "ModulePage", params: { moduleName: holder.name, workspaceName: workspace.name } };
	}
	const workspace = folder.members[key];
	return workspace
		? { name: "ModulePage", params: { moduleName: folder.name, workspaceName: workspace } }
		: moduleHomeRoute(folder);
}

export default router;
