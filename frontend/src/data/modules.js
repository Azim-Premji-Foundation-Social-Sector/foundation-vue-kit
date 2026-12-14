import { computed, ref } from "vue";
import { useCall } from "frappe-ui";

// The navigation modules (App Module Setting) the current user may see, shared
// by the sidebar, Home and the router (route slug -> doctype).
// `immediate: false`: this loads before login (router.js imports it) and the
// endpoint refuses a guest, so the router fetches it once a user is known.
//
// Shape returned by foundation_vue_kit.api.get_app_modules:
// [{ name, label, description, icon, color, sidebar, items: [{ type, label, icon, route, doctype_name?, child? }], doctypes: [...] }]
export const modulesResource = useCall({
	url: "/api/v2/method/foundation_vue_kit.api.get_app_modules",
	method: "GET",
	immediate: false,
});

// Every Link item across all modules, tagged with its module, so a route slug
// resolves to both the doctype to render and the module it belongs to.
export const flatModuleItems = computed(() => {
	const items = [];
	for (const mod of modulesResource.data || []) {
		for (const item of mod.doctypes || []) items.push({ ...item, module: mod });
	}
	return items;
});

export function findModuleByRoute(routeSlug) {
	return flatModuleItems.value.find((item) => item.route === routeSlug);
}

// The module listing a Page item at `path` (e.g. "/app-settings").
export function findModuleByPagePath(path) {
	return (modulesResource.data || []).find((mod) =>
		(mod.items || []).some((item) => item.type === "Page" && `/${item.route}` === path)
	);
}

export function findModuleByDoctype(doctypeName) {
	return flatModuleItems.value.find((item) => item.doctype_name === doctypeName);
}

// The module of the page being viewed, kept while browsing its list/form pages
// so the sidebar can highlight it.
export const activeModule = ref(null);

export function setActiveModule(mod) {
	activeModule.value = mod;
}

// A Page item may point at a Desk page (route "desk/nwp-dashboard"); the SPA router cannot open those, so they leave the app.
export const isDeskPath = (path) => typeof path === "string" && /^\/(desk|app)(\/|$)/.test(path);

export function openPath(router, path) {
	if (isDeskPath(path)) window.location.assign(path);
	else router.push(path);
}
