<template>
	<AppLayout>
		<div class="mb-5 flex items-start gap-3">
			<div class="min-w-0 flex-1">
				<h1 class="truncate text-xl font-semibold text-ink-gray-9">{{ title }}</h1>
				<!-- Counts follow each user's permissions, so two people can see different numbers. -->
				<p v-if="page && page.number_cards.length" class="mt-1 text-sm text-ink-gray-5">
					Counts include only the records you can open.<template v-if="updatedAt"> Updated {{ updatedAt }}.</template>
				</p>
			</div>
			<Button
				v-if="page"
				variant="ghost"
				icon="lucide-refresh-cw"
				aria-label="Refresh"
				tooltip="Refresh"
				:loading="pageResource.loading"
				@click="pageResource.fetch()"
			/>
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
		<Dialog v-model="removeOpen" size="sm">
			<template #title>
				<h3 class="text-lg font-semibold text-ink-gray-9">Remove card</h3>
			</template>
			<template #default>
				<p class="text-base text-ink-gray-7">
					Remove "{{ removing?.label }}" from {{ title }}? It goes from Desk's page too. The card
					itself stays in the Number Card list, so it can be added back.
				</p>
				<ErrorMessage class="mt-3" :message="removeError" />
			</template>
			<template #actions>
				<div class="flex justify-end gap-2">
					<Button @click="removeOpen = false">Cancel</Button>
					<Button variant="solid" theme="red" :loading="removingNow" @click="removeCard">Remove</Button>
				</div>
			</template>
		</Dialog>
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
				<div v-for="card in page.number_cards" :key="card.label" class="group relative">
					<component
						:is="card.route ? 'router-link' : 'div'"
						v-bind="card.route ? { to: cardRoute(card) } : {}"
						class="block h-full rounded-xl border border-outline-gray-1 bg-surface-base px-4 py-3.5"
						:class="card.route && 'transition-colors hover:border-outline-gray-3 hover:bg-surface-gray-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-outline-gray-3'"
					>
						<p class="pr-7 text-sm text-ink-gray-6">{{ card.label }}</p>
						<p class="mt-1 text-3xl font-semibold leading-tight tabular-nums text-brand">
							{{ formatNumber(card.value) }}
						</p>
					</component>
					<!-- Outside the link: a button can't sit inside an <a>. -->
					<Button
						v-if="page.can_add_cards"
						variant="ghost"
						size="sm"
						icon="lucide-x"
						class="!absolute right-2 top-2 opacity-60 hover:opacity-100 focus-visible:opacity-100"
						:aria-label="`Remove card ${card.label}`"
						:tooltip="`Remove ${card.label}`"
						@click="removing = card"
					/>
				</div>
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
import { computed, ref, watch, watchEffect } from "vue";
import { Badge, Button, Dialog, ErrorMessage, Skeleton, call, toast, useCall } from "frappe-ui";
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
const timeFormat = new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit" });
const updatedAt = ref("");
watch(
	() => pageResource.data,
	(data) => {
		if (data) updatedAt.value = timeFormat.format(new Date());
	},
	{ immediate: true }
);
const module = computed(() => findModuleByName(props.moduleName));
const addOpen = ref(false);

const removing = ref(null);
const removingNow = ref(false);
const removeError = ref(null);
const removeOpen = computed({
	get: () => !!removing.value,
	set: (value) => {
		if (!value) {
			removing.value = null;
			removeError.value = null;
		}
	},
});
async function removeCard() {
	if (removingNow.value || !removing.value) return;
	removingNow.value = true;
	removeError.value = null;
	try {
		const label = removing.value.label;
		await call("foundation_vue_kit.api.remove_number_card", {
			module: props.moduleName,
			workspace: page.value.workspace.name,
			label,
		});
		removing.value = null;
		toast.success(`Card "${label}" removed`);
		pageResource.fetch();
	} catch (e) {
		removeError.value = e;
	} finally {
		removingNow.value = false;
	}
}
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
