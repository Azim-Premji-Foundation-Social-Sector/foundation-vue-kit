<template>
	<AppLayout no-sidebar>
		<div
			class="mb-6 rounded-xl bg-gradient-to-br from-blue-50 to-white p-6 dark:from-gray-800/60 dark:to-gray-900"
		>
			<h1 class="text-lg font-semibold text-ink-gray-9">{{ greeting }}</h1>
			<p class="mt-1 text-sm text-ink-gray-6">Jump into a module below to get started.</p>
		</div>

		<div
			v-if="modulesResource.loading && !modulesResource.data"
			class="grid gap-3 sm:gap-4 md:grid-cols-2 xl:grid-cols-3"
		>
			<Skeleton v-for="i in 3" :key="i" class="h-40 rounded-2xl" />
		</div>
		<div
			v-else-if="!cards.length"
			class="rounded-lg border border-dashed border-outline-gray-2 px-4 py-12 text-center text-sm text-ink-gray-5"
		>
			No modules yet. Add an App Module Setting to put doctypes on Home.
		</div>
		<!-- App Setting > Home Layout = Desktop icons: one icon per module. -->
		<div v-else-if="iconLayout" class="mx-auto max-w-5xl">
			<h2 class="mb-3 text-sm font-medium text-ink-gray-6">Your modules</h2>
			<div
				class="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 md:grid-cols-4 lg:grid-cols-5"
			>
				<IconTile
					v-for="card in iconCards"
					:key="card.key"
					:icon="card.icon"
					:label="card.label"
					:hint="card.hint"
					:tint="card.look.icon"
					@click="card.open()"
				/>
			</div>
		</div>
		<!-- One card per App Module Setting, tinted by its colour. -->
		<div v-else class="grid items-start gap-3 sm:gap-4 md:grid-cols-2 xl:grid-cols-3">
			<section
				v-for="card in cards"
				:id="`group-${card.key}`"
				:key="card.key"
				class="scroll-mt-20 overflow-hidden rounded-2xl border bg-surface-base shadow-sm transition-shadow duration-500"
				:class="
					highlighted === card.key
						? 'border-outline-gray-4 shadow-lg ring-2 ring-outline-gray-3'
						: 'border-outline-gray-2'
				"
			>
				<header
					class="flex items-center gap-3 px-3.5 py-2.5 sm:px-4 sm:py-3"
					:class="card.look.head"
				>
					<span
						class="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl"
						:class="card.look.icon"
					>
						<LucideIcon :name="card.icon" class="h-5 w-5" />
					</span>
					<div class="min-w-0">
						<h2 class="truncate text-base font-semibold text-ink-gray-9">
							{{ card.label }}
						</h2>
						<p
							v-if="card.description"
							class="line-clamp-2 text-xs leading-snug text-ink-gray-6 sm:line-clamp-1 sm:text-sm"
						>
							{{ card.description }}
						</p>
					</div>
				</header>
				<div class="grid grid-cols-4 gap-x-1 gap-y-2 p-2.5 sm:grid-cols-3 sm:gap-2 sm:p-3">
					<HomeTile
						v-for="tile in card.tiles"
						:key="tile.key"
						:icon="tile.icon"
						:label="tile.label"
						:to="tile.to"
						:tint="card.look.icon"
						@click="tile.click?.()"
					/>
				</div>
			</section>
		</div>
	</AppLayout>
</template>

<script setup>
import { computed, nextTick, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { breakpointsTailwind, useBreakpoints } from "@vueuse/core";
import { Skeleton } from "frappe-ui";
import AppLayout from "@/layouts/AppLayout.vue";
import HomeTile from "@/components/HomeTile.vue";
import IconTile from "@/components/IconTile.vue";
import LucideIcon from "@/components/LucideIcon.vue";
import { modulesResource, openPath, setActiveModule } from "@/data/modules";
import { openMobileMenu } from "@/data/mobileMenu";
import { setPageTitle } from "@/data/pageTitle";
import { session } from "@/data/session";
import { brandingResource } from "@/data/branding";

setPageTitle("Home");

const route = useRoute();
const router = useRouter();
const isMobile = useBreakpoints(breakpointsTailwind).smaller("sm");

const greeting = computed(() => {
	const hour = new Date().getHours();
	const timeGreeting =
		hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
	const firstName = (session.full_name || "").split(" ")[0] || session.user;
	return firstName ? `${timeGreeting}, ${firstName}` : timeGreeting;
});

// Card heading band and icon tint per App Module Setting colour, written out in full so Tailwind keeps them.
const LOOKS = {
	Blue: {
		head: "bg-blue-50 dark:bg-blue-900/30",
		icon: "bg-blue-100 text-blue-600 dark:bg-blue-900/50 dark:text-blue-300",
	},
	Green: {
		head: "bg-green-50 dark:bg-green-900/30",
		icon: "bg-green-100 text-green-600 dark:bg-green-900/50 dark:text-green-300",
	},
	Orange: {
		head: "bg-orange-50 dark:bg-orange-900/30",
		icon: "bg-orange-100 text-orange-600 dark:bg-orange-900/50 dark:text-orange-300",
	},
	Purple: {
		head: "bg-purple-50 dark:bg-purple-900/30",
		icon: "bg-purple-100 text-purple-600 dark:bg-purple-900/50 dark:text-purple-300",
	},
	Red: {
		head: "bg-red-50 dark:bg-red-900/30",
		icon: "bg-red-100 text-red-600 dark:bg-red-900/50 dark:text-red-300",
	},
	Gray: { head: "bg-surface-gray-2", icon: "bg-surface-gray-3 text-ink-gray-7" },
};

function itemTile(mod, item) {
	if (item.type === "Page")
		return {
			key: `page/${item.route}`,
			label: item.label,
			icon: item.icon,
			to: `/${item.route}`,
		};
	return {
		key: `${mod.label}/${item.route}`,
		label: item.label || item.doctype_name,
		icon: item.icon || mod.icon,
		to: { name: "DoctypeList", params: { doctypeRoute: item.route } },
	};
}

// A sidebar module is one tile; any other module shows each of its Links and Pages as a tile.
const cards = computed(() =>
	(modulesResource.data || [])
		.map((mod) => ({
			key: mod.name || mod.label,
			label: mod.label,
			description: mod.description,
			icon: mod.icon,
			look: LOOKS[mod.color] || LOOKS.Blue,
			tiles: mod.sidebar
				? [{ key: "open", label: "Open", icon: mod.icon, click: () => openModule(mod) }]
				: (mod.items || [])
						.filter((item) => item.type === "Link" || item.type === "Page")
						.map((item) => itemTile(mod, item)),
		}))
		.filter((card) => card.tiles.length)
);

const iconLayout = computed(() =>
	["Desktop icons", "Desktop icons (drill-down)"].includes(brandingResource.data?.home_layout)
);
const drillDown = computed(
	() => brandingResource.data?.home_layout === "Desktop icons (drill-down)"
);
const itemsLabel = (n) => `${n} ${n === 1 ? "item" : "items"}`;
const iconCards = computed(() =>
	(modulesResource.data || []).map((mod) => ({
		key: mod.name || mod.label,
		label: mod.label,
		icon: mod.icon,
		hint: itemsLabel(
			(mod.items || []).filter((i) => i.type === "Link" || i.type === "Page").length
		),
		look: LOOKS[mod.color] || LOOKS.Blue,
		open: () => {
			if (!drillDown.value) return openModule(mod);
			// A module that is just one Page (e.g. the Desk dashboard) opens directly instead of a one-icon screen.
			const entries = (mod.items || []).filter(
				(i) => i.type === "Link" || i.type === "Page"
			);
			if (entries.length === 1 && entries[0].type === "Page")
				return openPath(router, `/${entries[0].route}`);
			router.push({ name: "ModuleIcons", params: { moduleName: mod.name || mod.label } });
		},
	}))
);

// A phone browses a sidebar module through the drawer; a computer opens its first page, where the sidebar shows the rest.
function openModule(mod) {
	setActiveModule(mod);
	if (isMobile.value) return openMobileMenu();
	const first = (mod.items || []).find((item) => item.type === "Link" || item.type === "Page");
	if (!first) return;
	if (first.type === "Page") return openPath(router, `/${first.route}`);
	router.push({ name: "DoctypeList", params: { doctypeRoute: first.route } });
}

// Arriving from a breadcrumb (Home?group=name): scroll to that module's card and flash it.
const highlighted = ref("");
watch(
	[() => route.query.group, () => cards.value.length],
	async ([group]) => {
		if (!group || !cards.value.some((card) => card.key === group)) return;
		await nextTick();
		document
			.getElementById(`group-${group}`)
			?.scrollIntoView({ behavior: "smooth", block: "start" });
		highlighted.value = group;
		setTimeout(() => (highlighted.value = ""), 1800);
	},
	{ immediate: true }
);
</script>
