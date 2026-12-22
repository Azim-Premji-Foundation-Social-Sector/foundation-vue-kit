<template>
	<AppLayout contained>
		<div class="mb-6 flex items-start gap-3">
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
				@click="refresh"
			/>
			<!-- As in Desk, cards are added and removed only in Edit mode, and Edit is
      only for users Desk would let change this workspace (see can_add_number_card). -->
			<template v-if="page?.can_add_cards && module && page.workspace">
				<Button v-if="!editing" icon-left="lucide-pencil" @click="editing = true">Edit</Button>
				<template v-else>
					<Button icon-left="lucide-plus" @click="addOpen = true">Add card</Button>
					<Button variant="solid" class="btn-brand" @click="editing = false">Done</Button>
				</template>
			</template>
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

		<!-- Desk's layout, block by block: each heading starts a section, and the
    widgets under it keep Desk's order, grouped by kind. Each row's cards share
    the full width, so no row ends in a gap; two short sections share a row. -->
		<div v-else-if="page" class="ws-grid">
			<section
				v-for="(section, si) in sections"
				:key="section.key"
				class="min-w-0"
				:class="section.half ? 'ws-half' : 'ws-full'"
				:style="{ '--tone': sectionTone(si) }"
			>
				<h2
					v-if="section.title"
					class="mb-2.5 flex items-center gap-2 text-base font-semibold text-ink-gray-8"
					:title="section.title"
				>
					<span class="size-2 flex-shrink-0 rounded-full bg-[var(--tone)]" aria-hidden="true" />
					<span class="min-w-0 truncate">{{ section.title }}</span>
				</h2>
				<div>
					<template v-for="run in section.runs" :key="run.key">
						<p v-if="run.type === 'paragraph'" class="max-w-prose text-base text-ink-gray-6">{{ run.text }}</p>

						<!-- As in Desk, a number card opens its DocType's list filtered the way
            the card counts; a card with no list here (a Custom card) is plain. -->
						<div
							v-else-if="run.type === 'number_card'"
							class="ws-nums"
							:style="{ '--n': Math.min(run.items.length, 4) }"
						>
							<div v-for="card in run.items" :key="card.label" class="relative min-w-0">
								<component
									:is="card.route && !editing ? 'router-link' : 'div'"
									v-bind="card.route && !editing ? { to: cardRoute(card) } : {}"
									class="group/stat flex h-full min-h-[6.5rem] flex-col rounded-xl border bg-surface-base px-4 py-3.5 shadow-sm"
									:class="
										editing
											? 'border-dashed border-outline-gray-3'
											: card.route
											? 'border-outline-gray-1 transition-[border-color,box-shadow] duration-150 hover:border-brand-line hover:shadow-md active:bg-brand-tint focus:outline-none focus-visible:ring-2 focus-visible:ring-outline-gray-3'
											: 'border-outline-gray-1'
									"
								>
									<!-- Long labels wrap to two lines, then the rest shows on hover. The
									label always takes two lines' height, so numbers in a row line up. -->
									<span
										class="line-clamp-2 min-h-10 min-w-0 text-sm leading-5 text-ink-gray-6"
										:class="editing && 'pr-7'"
										:title="card.label"
									>
										{{ card.label }}
									</span>
									<span class="mt-2 flex items-center justify-between gap-2">
										<span
											class="min-w-0 text-2xl font-semibold leading-none tabular-nums text-ink-gray-9 sm:text-[1.75rem]"
										>
											{{ formatNumber(card.value) }}
										</span>
										<!-- On a phone the card is too narrow for a big number and the words,
										so only the arrow shows there; the whole card is the link. -->
										<span
											v-if="card.route && !editing"
											class="flex flex-shrink-0 items-center gap-0.5 text-sm text-brand group-hover/stat:underline"
										>
											<span class="hidden sm:inline">Open list</span>
											<span class="lucide-chevron-right size-4 sm:size-3.5" aria-hidden="true" />
										</span>
									</span>
									<!-- Desk's comparison, only on cards set to show it. Icons, not ↗/↘
									characters, which phones draw as emoji. -->
									<span
										v-if="card.stats && card.stats.change"
										class="mt-auto flex items-start gap-1 pt-2 text-xs font-medium leading-4 tabular-nums"
										:class="
											card.stats.change > 0
												? 'text-ink-green-6'
												: card.stats.change < 0
												? 'text-ink-red-4'
												: 'text-ink-gray-5'
										"
									>
										<span
											v-if="card.stats.change > 0"
											class="lucide-trending-up size-3.5 flex-shrink-0"
											aria-hidden="true"
										/>
										<span
											v-else-if="card.stats.change < 0"
											class="lucide-trending-down size-3.5 flex-shrink-0"
											aria-hidden="true"
										/>
										<span>{{ Math.abs(card.stats.change) }}% {{ card.stats.period }}</span>
									</span>
								</component>
								<!-- Outside the link: a button can't sit inside an <a>. -->
								<Button
									v-if="editing && page.can_add_cards"
									variant="ghost"
									size="sm"
									icon="lucide-x"
									class="!absolute right-2 top-2"
									:aria-label="`Remove card ${card.label}`"
									:tooltip="`Remove ${card.label}`"
									@click="removing = card"
								/>
							</div>
						</div>

						<div v-else-if="run.type === 'chart'" class="ws-wide">
							<div
								v-for="chart in run.items"
								:key="chart.label"
								class="min-w-0 rounded-xl border border-outline-gray-1 bg-surface-base p-4 shadow-sm sm:p-5"
							>
								<h3 class="mb-4 text-base font-semibold text-ink-gray-9">{{ chart.label }}</h3>
								<p v-if="!chart.labels.length" class="text-sm text-ink-gray-5">No data yet.</p>
								<!-- Over time: columns left to right, scrolling sideways when there are many. -->
								<div v-else-if="chart.timeseries" class="overflow-x-auto">
									<div
										class="flex h-48 min-w-full items-end gap-1.5"
										:style="{ width: `${chart.labels.length * 2.5}rem` }"
									>
										<div
											v-for="(bar, i) in chartBars(chart)"
											:key="i"
											class="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1"
										>
											<span class="text-xs text-ink-gray-6">{{ bar.value ? formatNumber(bar.value) : "" }}</span>
											<span
												class="w-full max-w-10 rounded-t-1 bg-brand"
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
										<span class="truncate text-ink-gray-7" :title="bar.label">{{ bar.label }}</span>
										<span class="h-5 rounded-3 bg-surface-gray-2">
											<span class="block h-full rounded-3 bg-brand" :style="{ width: `${bar.percent}%` }" />
										</span>
										<span class="text-right font-medium text-ink-gray-9">{{ formatNumber(bar.value) }}</span>
									</div>
								</div>
							</div>
						</div>

						<!-- Shortcuts sit in the same grid as the cards, as in Desk. -->
						<div v-else-if="run.type === 'shortcut'" class="ws-shortcuts">
							<!-- A URL shortcut (e.g. a Web Page) is a plain link: other sites in a new tab. -->
							<component
								:is="shortcut.url ? 'a' : 'router-link'"
								v-for="shortcut in run.items"
								:key="shortcut.label"
								v-bind="
									shortcut.url
										? {
												href: shortcut.url,
												target: shortcut.external ? '_blank' : undefined,
												rel: shortcut.external ? 'noopener noreferrer' : undefined,
												title: shortcut.desk ? 'Opens in Desk' : undefined,
										  }
										: {
												to: shortcut.new
													? { name: 'DoctypeNew', params: { doctypeRoute: shortcut.route } }
													: { name: 'DoctypeList', params: { doctypeRoute: shortcut.route } },
										  }
								"
								class="flex h-11 min-w-0 items-center gap-2 rounded-lg border border-outline-gray-1 bg-surface-base px-3.5 text-base font-medium text-ink-gray-8 shadow-sm transition-[border-color,box-shadow] duration-150 hover:border-brand-line hover:shadow-md"
							>
								<span v-if="shortcut.new" class="lucide-plus size-4 flex-shrink-0" aria-hidden="true" />
								<span class="min-w-0 flex-1 truncate" :title="shortcut.label">{{ shortcut.label }}</span>
								<Badge
									v-if="shortcut.count_label"
									:theme="badgeTheme(shortcut.color)"
									:label="shortcut.count_label"
								/>
								<span v-else class="lucide-arrow-up-right size-4 flex-shrink-0 text-ink-gray-4" aria-hidden="true" />
							</component>
						</div>

						<div v-else-if="run.type === 'card'" class="ws-links">
							<div
								v-for="(card, ci) in run.items"
								:key="card.label"
								class="min-w-0 rounded-xl border border-outline-gray-1 bg-surface-base px-4 pb-3 pt-3.5 shadow-sm"
								:style="{ '--tone': sectionTone(ci) }"
							>
								<h3 class="mb-1 truncate text-sm font-semibold text-brand" :title="card.label">{{ card.label }}</h3>
								<router-link
									v-for="link in card.links"
									:key="link.route"
									:to="{ name: 'DoctypeList', params: { doctypeRoute: link.route } }"
									class="-mx-2 flex items-center gap-2.5 rounded-md px-2 py-1.5 text-base text-ink-gray-7 transition-colors duration-150 hover:bg-brand-tint hover:text-brand"
								>
									<span class="tone-chip flex size-6 flex-shrink-0 items-center justify-center rounded-md" aria-hidden="true">
										<LucideIcon :name="cardIcon(link, 'file-text')" fallback="file-text" class="size-3.5" />
									</span>
									<span class="min-w-0 flex-1 truncate" :title="link.label">{{ link.label }}</span>
									<span v-if="link.count != null" class="flex-shrink-0 text-sm tabular-nums text-ink-gray-5">
										{{ formatNumber(link.count) }}
									</span>
									<span class="lucide-chevron-right size-4 flex-shrink-0 text-ink-gray-4" aria-hidden="true" />
								</router-link>
							</div>
						</div>

						<div v-else-if="run.type === 'quick_list'" class="ws-wide">
							<div
								v-for="list in run.items"
								:key="list.label"
								class="min-w-0 rounded-xl border border-outline-gray-1 bg-surface-base p-4 shadow-sm"
							>
								<div class="mb-1.5 flex items-center justify-between gap-2">
									<h3 class="text-sm font-semibold text-ink-gray-9">{{ list.label }}</h3>
									<router-link
										:to="cardRoute(list)"
										class="text-sm text-ink-gray-5 hover:text-ink-gray-8"
									>
										View all
									</router-link>
								</div>
								<router-link
									v-for="record in list.records"
									:key="record.name"
									:to="{ name: 'DoctypeForm', params: { doctypeRoute: list.route, name: record.name } }"
									class="-mx-2 flex items-center justify-between gap-3 rounded-md px-2 py-1.5 text-base text-ink-gray-7 transition-colors hover:bg-brand-tint hover:text-brand"
								>
									<span class="truncate" :title="record.title">{{ record.title }}</span>
									<span class="flex-shrink-0 text-sm text-ink-gray-5">{{ formatDate(record.modified) }}</span>
								</router-link>
								<p v-if="!list.records.length" class="py-1.5 text-sm text-ink-gray-5">No records yet</p>
							</div>
						</div>

						<template v-else-if="run.type === 'custom_block'">
							<CustomBlockFrame
								v-for="block in run.items"
								class="min-w-0"
								:key="block.label"
								:label="block.label"
								:html="block.html"
								:css="block.style"
								:script="block.script"
							/>
						</template>
					</template>
				</div>
			</section>


			<p v-if="isEmpty" class="ws-full rounded-lg border border-dashed border-outline-gray-2 px-4 py-10 text-center text-sm text-ink-gray-5">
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
import CustomBlockFrame from "@/components/CustomBlockFrame.vue";
import AppLayout from "@/layouts/AppLayout.vue";
import LucideIcon from "@/components/LucideIcon.vue";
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
function refresh() {
	pageResource.fetch();
}
const editing = ref(false);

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


// Sections take these tones in turn, so neighbouring sections are easy to tell
// apart; a fixed set, the same on every site whatever its brand colour.
const SECTION_TONES = ["#2563eb", "#15803d", "#b45309", "#0f766e", "#be123c"];
function sectionTone(index) {
	return SECTION_TONES[index % SECTION_TONES.length];
}

// The DocType's own icon from Desk when it has one; otherwise a guess from the
// card's words, so cards still differ when Desk sets no icons.
const ICON_WORDS = [
	[/visit/i, "footprints"],
	[/referr/i, "route"],
	[/death|died/i, "heart-crack"],
	[/pregnan|anc|mother|child|birth|deliver/i, "baby"],
	[/member|people|person|patient|staff|user/i, "users"],
	[/household|house|home|family/i, "house"],
	[/village|location|area|district/i, "map-pin"],
	[/follow|due|pending|overdue/i, "clock"],
	[/ncd|health|clinic|hospital|medic/i, "stethoscope"],
	[/budget|amount|payment|fund|expense/i, "wallet"],
];
function cardIcon(item, fallback = "hash") {
	if (item.icon) return item.icon;
	const hit = ICON_WORDS.find(([re]) => re.test(item.label || ""));
	return hit ? hit[1] : fallback;
}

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

// The page's blocks (Desk's order) as sections: a heading starts one, and
// widgets of one kind that follow each other share a grid.
// A short section (one or two number cards and nothing else) takes half a
// row when the section next to it is short too, so the pair fills the row.
function isShort(section) {
	return section.runs.length === 1 && section.runs[0].type === "number_card" && section.runs[0].items.length <= 2;
}

const sections = computed(() => {
	const data = page.value;
	if (!data) return [];
	const lookup = {
		number_card: new Map(data.number_cards.map((c) => [c.label, c])),
		chart: new Map(data.charts.map((c) => [c.label, c])),
		shortcut: new Map(data.shortcuts.map((c) => [c.label, c])),
		card: new Map(data.cards.map((c) => [c.label, c])),
		quick_list: new Map((data.quick_lists || []).map((c) => [c.label, c])),
		custom_block: new Map((data.custom_blocks || []).map((c) => [c.label, c])),
	};
	const result = [];
	let section = null;
	const start = (title, index) => {
		section = { key: `section-${index}`, title, runs: [] };
		result.push(section);
	};
	(data.blocks || []).forEach((block, index) => {
		if (block.type === "header") return start(block.text, index);
		if (!section) start(null, index);
		if (block.type === "paragraph") {
			section.runs.push({ key: `run-${index}`, type: "paragraph", text: block.text });
			return;
		}
		const item = lookup[block.type]?.get(block.label);
		if (!item) return;
		const last = section.runs[section.runs.length - 1];
		if (last && last.type === block.type) last.items.push(item);
		else section.runs.push({ key: `run-${index}`, type: block.type, items: [item] });
	});
	return result
		.filter((s) => s.runs.length)
		// A section that opens with numbers and goes on to other blocks is split,
		// so its numbers can pair with a short neighbour and the rest follows below.
		.flatMap((s) => {
			const [first, ...rest] = s.runs;
			if (first.type !== "number_card" || !rest.length) return [s];
			return [
				{ ...s, runs: [first] },
				{ ...s, key: `${s.key}-rest`, title: null, runs: rest },
			];
		})
		.map((s, i, all) => {
			if (!isShort(s)) return { ...s, half: false };
			// Pair each short section with the one after it; count back to see
			// whether this one is already the second of a pair.
			let run = 0;
			for (let j = i - 1; j >= 0 && isShort(all[j]); j--) run++;
			const partner = run % 2 === 0 ? all[i + 1] : all[i - 1];
			return { ...s, half: !!partner && isShort(partner) };
		});
});

const isEmpty = computed(
	() =>
		page.value &&
		!page.value.number_cards.length &&
		!page.value.charts.length &&
		!page.value.shortcuts.length &&
		!page.value.cards.length &&
		!page.value.quick_lists?.length &&
		!page.value.custom_blocks?.length
);

const dateFormat = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short" });
function formatDate(value) {
	const date = value ? new Date(String(value).replace(" ", "T")) : null;
	return date && !Number.isNaN(date.getTime()) ? dateFormat.format(date) : "";
}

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
