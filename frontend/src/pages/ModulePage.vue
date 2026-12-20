<template>
	<AppLayout>
		<div class="mb-5 flex items-center gap-3">
			<h1 class="min-w-0 flex-1 truncate text-xl font-semibold text-ink-gray-9">{{ title }}</h1>
			<!-- Only for users Desk would let add a card here (see can_add_number_card). -->
			<Button
				v-if="page?.can_add_cards && module && page.workspace"
				variant="solid"
				class="btn-brand"
				icon-left="lucide-plus"
				@click="addOpen = true"
			>
				Add card
			</Button>
		</div>
		<AddNumberCardDialog
			v-if="page?.can_add_cards && module && page.workspace"
			v-model="addOpen"
			:module="module"
			:workspace="page.workspace.name"
			@added="pageResource.fetch()"
		/>

		<div v-if="pageResource.loading && !page" class="space-y-4">
			<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
				<Skeleton v-for="i in 2" :key="i" class="h-24 rounded-xl" />
			</div>
			<Skeleton class="h-56 rounded-xl" />
		</div>
		<ErrorMessage v-else-if="pageResource.error" :message="pageResource.error" />

		<div v-else-if="page" class="space-y-6">
			<!-- As in Desk, a number card opens its DocType's list, filtered the
      way the card counts. A card with no list here (a Custom card) is plain. -->
			<div
				v-if="page.number_cards.length"
				class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
			>
				<component
					:is="card.route ? 'router-link' : 'div'"
					v-for="card in page.number_cards"
					:key="card.label"
					v-bind="card.route ? { to: cardRoute(card) } : {}"
					class="rounded-xl border border-outline-gray-1 bg-surface-base px-4 py-3.5"
					:class="card.route && 'transition-colors hover:border-outline-gray-3 hover:bg-surface-gray-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-outline-gray-3'"
				>
					<p class="text-sm text-ink-gray-6">{{ card.label }}</p>
					<p class="mt-1 text-3xl font-semibold leading-tight text-brand">
						{{ formatNumber(card.value) }}
					</p>
				</component>
			</div>

			<section
				v-for="chart in page.charts"
				:key="chart.label"
				class="rounded-xl border border-outline-gray-1 bg-surface-base p-4 sm:p-5"
			>
				<h2 class="mb-4 text-base font-semibold text-ink-gray-9">{{ chart.label }}</h2>
				<p v-if="!chart.labels.length" class="text-sm text-ink-gray-5">No data yet.</p>
				<!-- Over time: columns left to right, scrolling sideways when there are many. -->
				<div v-else-if="chart.timeseries" class="overflow-x-auto">
					<div class="flex h-48 min-w-full items-end gap-1.5" :style="{ width: `${chart.labels.length * 2.5}rem` }">
						<div
							v-for="(bar, i) in chartBars(chart)"
							:key="i"
							class="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1"
						>
							<span class="text-xs text-ink-gray-6">{{ bar.value ? formatNumber(bar.value) : "" }}</span>
							<span
								class="w-full max-w-10 rounded-t bg-brand"
								:style="{ height: `${bar.percent}%`, minHeight: bar.value ? '2px' : '0' }"
							/>
							<span class="w-full truncate text-center text-2xs text-ink-gray-5">{{ bar.label }}</span>
						</div>
					</div>
				</div>
				<!-- By group (Group By charts): one labelled bar per group, largest first. -->
				<div v-else class="space-y-2.5">
					<div
						v-for="(bar, i) in chartBars(chart, true)"
						:key="i"
						class="grid grid-cols-[minmax(0,8rem)_minmax(0,1fr)_3rem] items-center gap-3 text-sm"
					>
						<span class="truncate text-ink-gray-7">{{ bar.label }}</span>
						<span class="h-5 rounded bg-surface-gray-2">
							<span class="block h-full rounded bg-brand" :style="{ width: `${bar.percent}%` }" />
						</span>
						<span class="text-right font-medium text-ink-gray-9">{{ formatNumber(bar.value) }}</span>
					</div>
				</div>
			</section>

			<section v-if="page.shortcuts.length">
				<h2 class="mb-2.5 text-base font-semibold text-ink-gray-9">Shortcuts</h2>
				<div class="flex flex-wrap gap-2.5">
					<router-link
						v-for="shortcut in page.shortcuts"
						:key="shortcut.label"
						:to="
							shortcut.new
								? { name: 'DoctypeNew', params: { doctypeRoute: shortcut.route } }
								: { name: 'DoctypeList', params: { doctypeRoute: shortcut.route } }
						"
						class="flex h-10 items-center gap-2.5 rounded-lg border border-outline-gray-2 bg-surface-base px-3.5 text-base font-medium text-ink-gray-8 hover:border-outline-gray-3 hover:bg-surface-gray-1"
					>
						<span v-if="shortcut.new" class="lucide-plus size-4" aria-hidden="true" />
						{{ shortcut.label }}
						<Badge
							v-if="shortcut.count_label"
							:theme="badgeTheme(shortcut.color)"
							:label="shortcut.count_label"
						/>
					</router-link>
				</div>
			</section>

			<section v-if="page.cards.length">
				<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
					<div
						v-for="card in page.cards"
						:key="card.label"
						class="rounded-xl border border-outline-gray-1 bg-surface-base p-4"
					>
						<h3 class="mb-1.5 text-sm font-semibold text-ink-gray-9">{{ card.label }}</h3>
						<router-link
							v-for="link in card.links"
							:key="link.route"
							:to="{ name: 'DoctypeList', params: { doctypeRoute: link.route } }"
							class="-mx-2 flex items-center justify-between rounded-md px-2 py-1.5 text-base text-ink-gray-7 hover:bg-surface-gray-2 hover:text-ink-gray-9"
						>
							{{ link.label }}
							<span class="lucide-chevron-right size-4 text-ink-gray-4" aria-hidden="true" />
						</router-link>
					</div>
				</div>
			</section>

			<p v-if="isEmpty" class="rounded-lg border border-dashed border-outline-gray-2 px-4 py-10 text-center text-sm text-ink-gray-5">
				The {{ title }} workspace has nothing this page can show yet. Add number cards,
				charts, shortcuts or DocType links to it in Desk.
			</p>
		</div>
	</AppLayout>
</template>

<script setup>
import { computed, ref, watchEffect } from "vue";
import { Badge, Button, ErrorMessage, Skeleton, useCall } from "frappe-ui";
import AddNumberCardDialog from "@/components/AddNumberCardDialog.vue";
import AppLayout from "@/layouts/AppLayout.vue";
import { findModuleByName } from "@/data/modules";
import { setPageTitle } from "@/data/pageTitle";

const props = defineProps({
	moduleName: { type: String, required: true },
	workspaceName: { type: String, default: "" },
});

const pageResource = useCall({
	url: "/api/v2/method/foundation_vue_kit.api.get_module_page",
	method: "GET",
	params: { module: props.moduleName, ...(props.workspaceName && { workspace: props.workspaceName }) },
	cacheKey: `foundation-vue-kit-module-page-${props.moduleName}-${props.workspaceName}`,
});
const page = computed(() => pageResource.data);
const module = computed(() => findModuleByName(props.moduleName));
const addOpen = ref(false);
const title = computed(
	() =>
		page.value?.workspace?.label ||
		page.value?.label ||
		findModuleByName(props.moduleName)?.label ||
		props.moduleName
);

function cardRoute(card) {
	return {
		name: "DoctypeList",
		params: { doctypeRoute: card.route },
		query: card.filters?.length
			? { filters: JSON.stringify(card.filters), filter_label: card.label }
			: {},
	};
}
watchEffect(() => setPageTitle(title.value));

const isEmpty = computed(
	() =>
		page.value &&
		!page.value.number_cards.length &&
		!page.value.charts.length &&
		!page.value.shortcuts.length &&
		!page.value.cards.length
);

const numberFormat = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });
function formatNumber(value) {
	return numberFormat.format(Number(value) || 0);
}

// Bars for a chart's first dataset, as a % of its largest value. Group By
// charts read best sorted largest first; time series keep their order.
function chartBars(chart, sorted = false) {
	const values = chart.datasets[0]?.values || [];
	const max = Math.max(...values, 0) || 1;
	const bars = chart.labels.map((label, i) => ({
		label,
		value: values[i] || 0,
		percent: Math.round(((values[i] || 0) / max) * 100),
	}));
	return sorted ? bars.sort((a, b) => b.value - a.value) : bars;
}

// Desk shortcut colours onto the badge themes frappe-ui has.
const BADGE_THEMES = {
	green: "green",
	blue: "blue",
	cyan: "blue",
	orange: "amber",
	yellow: "amber",
	red: "red",
	pink: "red",
	purple: "violet",
};
function badgeTheme(color) {
	return BADGE_THEMES[color] || "gray";
}
</script>
