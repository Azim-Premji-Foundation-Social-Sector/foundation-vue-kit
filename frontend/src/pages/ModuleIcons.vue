<template>
	<AppLayout no-sidebar>
		<div
			v-if="modulesResource.loading && !modulesResource.data"
			class="grid grid-cols-3 gap-4"
		>
			<Skeleton v-for="i in 4" :key="i" class="h-24 rounded-2xl" />
		</div>
		<div v-else-if="!mod" class="py-12 text-center text-sm text-ink-gray-5">
			This module was not found, or you cannot see it.
			<RouterLink :to="{ name: 'Home' }" class="underline">Back to Home</RouterLink>
		</div>
		<template v-else>
			<div class="mx-auto max-w-5xl">
				<div class="mb-6 flex items-center gap-3 border-b border-outline-gray-1 pb-4">
					<RouterLink
						:to="{ name: 'Home' }"
						class="flex h-9 w-9 items-center justify-center rounded-lg border border-outline-gray-1 text-ink-gray-7 transition hover:bg-surface-gray-2 focus-visible:ring-2 focus-visible:ring-outline-gray-4"
						aria-label="Back to Home"
					>
						<LucideIcon name="arrow-left" class="h-4 w-4" />
					</RouterLink>
					<div>
						<h1 class="text-lg font-semibold text-ink-gray-9">{{ mod.label }}</h1>
						<p class="text-sm text-ink-gray-6">
							{{ mod.description || "Choose a form to open" }} · {{ tiles.length }}
							{{ tiles.length === 1 ? "item" : "items" }}
						</p>
					</div>
				</div>
				<div
					v-if="tiles.length"
					class="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 md:grid-cols-4 lg:grid-cols-5"
				>
					<IconTile
						v-for="tile in tiles"
						:key="tile.key"
						:icon="tile.icon"
						:label="tile.label"
						:to="tile.to"
						:tint="tint"
					/>
				</div>
				<p v-else class="text-sm text-ink-gray-5">Nothing here for you yet.</p>
			</div>
		</template>
	</AppLayout>
</template>

<script setup>
import { computed, watchEffect } from "vue";
import { useRoute } from "vue-router";
import { Skeleton } from "frappe-ui";
import AppLayout from "@/layouts/AppLayout.vue";
import IconTile from "@/components/IconTile.vue";
import LucideIcon from "@/components/LucideIcon.vue";
import { modulesResource } from "@/data/modules";
import { setPageTitle } from "@/data/pageTitle";

const route = useRoute();
const mod = computed(() =>
	(modulesResource.data || []).find((m) => (m.name || m.label) === route.params.moduleName)
);
watchEffect(() => setPageTitle(mod.value?.label || "Home"));

const TINTS = {
	Blue: "bg-blue-100 text-blue-600 dark:bg-blue-900/50 dark:text-blue-300",
	Green: "bg-green-100 text-green-600 dark:bg-green-900/50 dark:text-green-300",
	Orange: "bg-orange-100 text-orange-600 dark:bg-orange-900/50 dark:text-orange-300",
	Purple: "bg-purple-100 text-purple-600 dark:bg-purple-900/50 dark:text-purple-300",
	Red: "bg-red-100 text-red-600 dark:bg-red-900/50 dark:text-red-300",
	Gray: "bg-surface-gray-3 text-ink-gray-7",
};
const tint = computed(() => TINTS[mod.value?.color] || TINTS.Blue);

// One icon per Link or Page item; section breaks and spacers are only for sidebars.
const tiles = computed(() =>
	(mod.value?.items || [])
		.filter((i) => i.type === "Link" || i.type === "Page")
		.map((i) =>
			i.type === "Page"
				? { key: `page/${i.route}`, label: i.label, icon: i.icon, to: `/${i.route}` }
				: {
						key: i.route,
						label: i.label || i.doctype_name,
						icon: i.icon || mod.value.icon,
						to: { name: "DoctypeList", params: { doctypeRoute: i.route } },
				  }
		)
);
</script>
