<template>
	<AppLayout no-sidebar>
		<!-- The band continues the brand-coloured top bar, edge to edge; the apps
    card overlaps it, on a light page. -->
		<div class="-mx-5 -mt-4 min-h-[calc(100%+1rem)] bg-page pb-8 sm:-mx-6">
			<div class="brand-band px-5 pb-20 pt-8 sm:px-6">
				<div class="mx-auto max-w-5xl">
					<h1 class="text-2xl font-semibold leading-tight text-white sm:text-[1.75rem]">
						{{ greeting }}
					</h1>
					<p class="mt-1 text-base text-white/80">{{ today }}</p>
				</div>
			</div>

			<section
				class="relative mx-4 -mt-12 max-w-5xl rounded-2xl border border-outline-gray-1 bg-surface-base px-5 py-6 shadow-sm sm:mx-6 sm:px-8 sm:py-7 lg:mx-auto"
				aria-labelledby="apps-heading"
			>
				<h2 id="apps-heading" class="mb-5 text-base font-semibold text-ink-gray-8">Apps</h2>

				<div
					v-if="modulesResource.loading && !modulesResource.data"
					class="grid grid-cols-3 gap-6 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-7"
				>
					<div v-for="i in 4" :key="i" class="flex flex-col items-center gap-2.5">
						<Skeleton class="h-16 w-16 rounded-2xl" />
						<Skeleton class="h-3 w-16 rounded-3" />
					</div>
				</div>
				<div
					v-else-if="!modules.length"
					class="rounded-xl border border-dashed border-outline-gray-2 px-4 py-12 text-center text-sm text-ink-gray-5"
				>
					Nothing to open yet. Modules appear here once they have a workspace or forms in Desk
					that you can open.
				</div>
				<div v-else class="grid grid-cols-3 gap-x-2 gap-y-6 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-7">
					<button
						v-for="mod in modules"
						:key="mod.key"
						type="button"
						class="group flex flex-col items-center gap-2.5 rounded-xl px-1 py-2 transition-colors duration-150 hover:bg-brand-tint focus:outline-none focus-visible:ring-2 focus-visible:ring-outline-gray-3"
						@click="openModule(mod)"
					>
						<span
							class="flex h-16 w-16 items-center justify-center rounded-2xl transition-transform duration-150 ease-out group-hover:-translate-y-0.5 group-active:scale-95 motion-reduce:transform-none motion-reduce:transition-none"
							:class="mod.image ? '' : mod.look.soft"
						>
							<img v-if="mod.image" :src="mod.image" alt="" class="h-full w-full rounded-2xl object-cover" />
							<LucideIcon v-else :name="mod.icon" class="h-7 w-7" />
						</span>
						<span class="line-clamp-2 text-sm font-medium leading-tight text-ink-gray-8">
							{{ mod.label }}
						</span>
					</button>
				</div>
			</section>
		</div>

		<!-- A module opens into its own icons: one per Desk workspace first, then
    its DocTypes and pages, under the module's headings. -->
		<Dialog v-model="dialogOpen" size="xl">
			<template #title>
				<div v-if="openMod" class="flex items-center gap-3">
					<span
						class="flex h-9 w-9 items-center justify-center rounded-[0.6rem] text-white"
						:class="openMod.look.solid"
					>
						<img v-if="openMod.image" :src="openMod.image" alt="" class="h-full w-full rounded-[0.6rem] object-cover" />
						<LucideIcon v-else :name="openMod.icon" class="h-[1.1rem] w-[1.1rem]" />
					</span>
					<h3 class="text-lg font-semibold text-ink-gray-9">{{ openMod.label }}</h3>
				</div>
			</template>
			<template #default>
				<div v-if="openMod" class="space-y-4">
					<div v-for="group in openMod.groups" :key="group.key">
						<p v-if="group.label" class="mb-1.5 text-xs font-medium text-ink-gray-5">
							{{ group.label }}
						</p>
						<div class="grid grid-cols-3 gap-1 sm:grid-cols-4">
							<HomeTile
								v-for="tile in group.tiles"
								:key="tile.key"
								:icon="tile.icon"
								:image="tile.image"
								:fallback-icon="openMod.icon"
								:label="tile.label"
								:to="tile.to"
								:tint="tile.tint || openMod.look.soft"
								@click="dialogOpen = false"
							/>
						</div>
					</div>
				</div>
			</template>
		</Dialog>
	</AppLayout>
</template>

<script setup>
import { computed, onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { Dialog, Skeleton } from "frappe-ui";
import AppLayout from "@/layouts/AppLayout.vue";
import HomeTile from "@/components/HomeTile.vue";
import LucideIcon from "@/components/LucideIcon.vue";
import { moduleHomeRoute, modulesResource } from "@/data/modules";
import { setPageTitle } from "@/data/pageTitle";
import { session } from "@/data/session";

setPageTitle("Home");

// The list is loaded once per page load; fetch it again on each visit so a
// module just added or edited in App Module Setting shows without a reload.
onMounted(() => {
	if (modulesResource.data) modulesResource.fetch();
});

const route = useRoute();
const router = useRouter();

const today = new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "long" }).format(
	new Date()
);

const greeting = computed(() => {
	const hour = new Date().getHours();
	const timeGreeting =
		hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
	const firstName = (session.full_name || "").split(" ")[0] || session.user;
	return firstName ? `${timeGreeting}, ${firstName}` : timeGreeting;
});

// Icon colours per App Module Setting colour, written out in full so Tailwind keeps them.
const LOOKS = {
	Blue: { solid: "bg-blue-600", soft: "bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300" },
	Green: { solid: "bg-green-600", soft: "bg-green-100 text-green-700 dark:bg-green-900/50 dark:text-green-300" },
	Orange: { solid: "bg-orange-600", soft: "bg-orange-100 text-orange-700 dark:bg-orange-900/50 dark:text-orange-300" },
	Purple: { solid: "bg-purple-600", soft: "bg-purple-100 text-purple-700 dark:bg-purple-900/50 dark:text-purple-300" },
	Red: { solid: "bg-red-600", soft: "bg-red-100 text-red-700 dark:bg-red-900/50 dark:text-red-300" },
	Gray: { solid: "bg-gray-600", soft: "bg-surface-gray-3 text-ink-gray-7" },
};

function itemTile(mod, item, index) {
	if (item.type === "Page")
		return { key: `page-${index}`, label: item.label, icon: item.icon, to: `/${item.route}` };
	return {
		key: `link-${index}`,
		label: item.label || item.doctype_name,
		icon: item.icon || mod.icon,
		to: { name: "DoctypeList", params: { doctypeRoute: item.route } },
	};
}

// The module's rows grouped under its Section Breaks (Spacers only add gaps
// in the sidebar, so they are skipped here).
function moduleGroups(mod) {
	const groups = [];
	const workspaces = mod.workspaces || [];
	if (workspaces.length) {
		groups.push({
			key: "workspaces",
			label: "Workspaces",
			tiles: workspaces.map((ws) => ({
				key: `ws-${ws.name}`,
				label: ws.label,
				icon: ws.icon,
				image: ws.icon_image,
				tint: (LOOKS[ws.color] || LOOKS.Blue).soft,
				to: { name: "ModulePage", params: { moduleName: mod.name, workspaceName: ws.name } },
			})),
		});
	}
	let current = null;
	(mod.items || []).forEach((item, index) => {
		if (item.type === "Section Break") {
			current = { key: `group-${index}`, label: item.label, tiles: [] };
			groups.push(current);
		} else if (item.type === "Link" || item.type === "Page") {
			if (!current) {
				current = { key: `group-${index}`, label: null, tiles: [] };
				groups.push(current);
			}
			current.tiles.push(itemTile(mod, item, index));
		}
	});
	return groups.filter((g) => g.tiles.length);
}

const modules = computed(() =>
	(modulesResource.data || [])
		.map((mod) => ({
			key: mod.name || mod.label,
			label: mod.label,
			icon: mod.icon,
			image: mod.icon_image,
			look: LOOKS[mod.color] || LOOKS.Blue,
			groups: moduleGroups(mod),
			desk: !!mod.desk,
			source: mod,
		}))
		.filter((mod) => mod.desk || mod.groups.length)
);

const openKey = ref(null);
const dialogOpen = computed({
	get: () => !!openKey.value,
	set: (value) => {
		if (!value) openKey.value = null;
	},
});
const openMod = computed(() => modules.value.find((mod) => mod.key === openKey.value));

// A Desk module opens like Desk: its page, with its sidebar. A module set up
// only in App Module Setting opens its icons here.
function openModule(mod) {
	if (mod.desk) router.push(moduleHomeRoute(mod.source));
	else openKey.value = mod.key;
}

// Arriving from a breadcrumb (Home?group=name): open that module's icons.
watch(
	[() => route.query.group, () => modules.value.length],
	([group]) => {
		if (group && modules.value.some((mod) => mod.key === group)) openKey.value = group;
	},
	{ immediate: true }
);
</script>
