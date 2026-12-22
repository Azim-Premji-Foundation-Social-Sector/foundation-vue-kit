import { createRouter, createWebHistory, START_LOCATION } from "vue-router";
import { session, initialUserCheck, userResource } from "@/data/session";
import {
	modulesResource,
	findModuleByRoute,
	findModuleByName,
	findModuleByPagePath,
	setActiveModule,
} from "@/data/modules";
import { settingsEntriesResource, findSettingsEntryByRoute } from "@/data/settingsEntries";

const routes = [
	{
		path: "/login",
		name: "Login",
		component: () => import("@/pages/Login.vue"),
	},
	{ path: "/", redirect: "/home" },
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
		meta: { remountOnParamChange: true },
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

	await Promise.all([ensureLoaded(modulesResource), ensureLoaded(settingsEntriesResource)]);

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
			if (!entry || entry.is_single) return { name: "Home" };
			to.meta.resolvedDoctype = entry.doctype;
			setActiveModule(null);
		}
	} else {
		setActiveModule(findModuleByPagePath(to.path) || null);
	}
	return true;
});

export default router;
