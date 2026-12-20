import { computed, ref } from "vue";
import { useCall } from "frappe-ui";

// The navigation modules (App Module Setting) the current user may see, shared
// by the sidebar, Home and the router (route slug -> doctype).
// `immediate: false`: this loads before login (router.js imports it) and the
// endpoint refuses a guest, so the router fetches it once a user is known.
//
// Shape returned by foundation_vue_kit.api.get_app_modules:
// [{ name, label, description, icon, icon_image, color, sidebar, workspaces: [{ name, label, icon, color, icon_image }],
//    items: [{ type, label, icon, route, doctype_name?, child? }], doctypes: [...] }]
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

export function findModuleByName(name) {
	return (modulesResource.data || []).find((mod) => mod.name === name);
}

// Where a module opens: its first workspace page when it has one, else Home
// with its icons open.
export function moduleHomeRoute(mod) {
	if (mod?.workspaces?.length) return { name: "ModulePage", params: { moduleName: mod.name } };
	// A Desk module with no workspace opens its first list, as Desk does.
	const first = mod?.desk && mod.doctypes?.[0];
	if (first) return { name: "DoctypeList", params: { doctypeRoute: first.route } };
	return { name: "Home", query: { group: mod?.name || mod?.label } };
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
