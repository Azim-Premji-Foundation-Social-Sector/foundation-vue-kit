<template>
	<!-- Ancestors muted and darkening on hover, the current page strong, a light "/" between. -->
	<nav
		v-if="crumbs.length > 1"
		class="flex min-w-0 items-center text-base font-medium"
		aria-label="Breadcrumb"
	>
		<template v-for="(crumb, index) in crumbs" :key="index">
			<span
				v-if="index > 0"
				class="mx-1 flex-shrink-0 text-sm text-ink-gray-4"
				aria-hidden="true"
				>/</span
			>
			<router-link
				v-if="crumb.to && index < crumbs.length - 1"
				:to="crumb.to"
				class="inline-flex min-w-0 flex-shrink-0 items-center rounded-3 px-0.5 py-1 text-ink-gray-5 hover:text-ink-gray-7"
			>
				<LucideIcon
					v-if="crumb.home"
					name="house"
					class="relative -top-px mr-1 h-4 w-4 flex-shrink-0"
				/>
				<span class="truncate">{{ crumb.label }}</span>
			</router-link>
			<span v-else class="truncate px-0.5 py-1 text-ink-gray-9">{{ crumb.label }}</span>
		</template>
	</nav>
	<h1 v-else class="truncate text-base font-medium text-ink-gray-9">{{ pageTitle }}</h1>
</template>

<script setup>
import { computed } from "vue";
import { useRoute } from "vue-router";
import LucideIcon from "@/components/LucideIcon.vue";
import { pageTitle } from "@/data/pageTitle";
import { findModuleByName, findModuleByRoute, moduleHomeRoute } from "@/data/modules";
import { findSettingsEntryByRoute } from "@/data/settingsEntries";

// Built from the route and module metadata (Home > module > doctype list >
// record) rather than each page pushing its own trail. Other pages show Home > title.
const route = useRoute();

const crumbs = computed(() => {
	const home = { label: "Home", to: { name: "Home" }, home: true };
	const doctypeRoute = route.params.doctypeRoute;
	if (route.name === "ModulePage") {
		const mod = findModuleByName(route.params.moduleName);
		const workspaces = mod?.workspaces || [];
		const ws = workspaces.find((w) => w.name === route.params.workspaceName) || workspaces[0];
		if (!mod || !ws) return [home, { label: pageTitle.value }];
		// A Desk module's crumb opens its first page; others open their icons on Home.
		const modTo = mod.desk ? moduleHomeRoute(mod) : { name: "Home", query: { group: mod.name } };
		return [home, { label: mod.label, to: modTo }, { label: ws.label }];
	}
	if (!doctypeRoute) return [home, { label: pageTitle.value }];

	const moduleItem = findModuleByRoute(doctypeRoute);
	const listLabel =
		moduleItem?.label || findSettingsEntryByRoute(doctypeRoute)?.label || doctypeRoute;
	const list = [home];
	const mod = moduleItem?.module;
	if (mod?.label) list.push({ label: mod.label, to: moduleHomeRoute(mod) });
	list.push({ label: listLabel, to: { name: "DoctypeList", params: { doctypeRoute } } });

	if (route.name === "DoctypeNew") list.push({ label: `New ${listLabel}` });
	// pageTitle follows the record's title_field (set by DoctypeForm), falling back to its ID.
	else if (route.name === "DoctypeForm")
		list.push({ label: pageTitle.value || route.params.name });
	return list;
});
</script>
