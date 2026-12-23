<template>
	<AppLayout>
		<PageHeader>
			<template #title>
				<h1 class="text-lg font-medium text-ink-gray-9">{{ pageLabel }}</h1>
			</template>
			<template #actions>
				<Button
					v-if="selectedNames.length"
					variant="subtle"
					theme="red"
					icon-left="lucide-trash-2"
					@click="confirmBulkDelete"
				>
					Delete {{ selectedNames.length }}
				</Button>
				<Button
					v-if="metaResource.data"
					variant="solid"
					class="btn-brand"
					icon-left="lucide-plus"
					@click="goToNew"
					>New</Button
				>
			</template>
		</PageHeader>

		<div v-if="metaResource.loading && !metaResource.data" class="space-y-2">
			<Skeleton v-for="i in 5" :key="i" class="h-10 rounded-3" />
		</div>
		<ErrorMessage v-else-if="metaResource.error" :message="metaResource.error" />

		<!-- From sm up the list sits in one white card: toolbar, rows, then the row
    count. On a phone the rows are cards of their own, so there is no outer card. -->
		<div
			v-else-if="metaResource.data"
			class="sm:overflow-hidden sm:rounded-xl sm:border sm:border-outline-gray-1 sm:bg-surface-base sm:shadow-sm"
		>
			<!-- Toolbar: search and quick filters on the left; sort and refresh on the
      right. On a phone the search takes its own row (squeezed beside the other
      controls it shrank to an icon) and the quick filters fold behind a Filters button. -->
			<div class="flex flex-wrap items-center gap-2 pb-3 sm:border-b sm:border-outline-gray-1 sm:p-3">
				<TextInput
					v-model="searchQuery"
					class="w-full sm:w-64"
					type="text"
					placeholder="Search by ID"
					:debounce="300"
				>
					<template #prefix>
						<span class="lucide-search size-4 text-ink-gray-5" aria-hidden="true" />
					</template>
				</TextInput>
				<Button
					v-if="quickFilterFields.length"
					class="sm:!hidden"
					variant="outline"
					icon-left="lucide-list-filter"
					:aria-expanded="filtersOpen"
					@click="filtersOpen = !filtersOpen"
				>
					Filters<template v-if="quickFilterCount"> ({{ quickFilterCount }})</template>
				</Button>
				<div
					v-for="field in quickFilterFields"
					:key="field.fieldname"
					class="sm:block sm:w-40"
					:class="filtersOpen ? 'w-full' : 'hidden'"
				>
					<FormControl
						v-if="field.fieldtype === 'Select' || field.fieldtype === 'Check'"
						v-model="quickFilters[field.fieldname]"
						type="select"
						:placeholder="field.label"
						:aria-label="field.label"
						:options="quickFilterOptions(field)"
					/>
					<LinkFilterInput
						v-else-if="field.fieldtype === 'Link' && field.options"
						v-model="quickFilters[field.fieldname]"
						:doctype="field.options"
						:reference-doctype="doctype"
						:fieldname="field.fieldname"
						:placeholder="field.label"
					/>
					<FormControl
						v-else
						v-model="quickFilters[field.fieldname]"
						type="text"
						:placeholder="field.label"
						:debounce="300"
					/>
				</div>
				<!-- Desk's Filter button: conditions on any field. Filters a card opened
      the list with are here too, so they can be changed. -->
				<ListFilter
					:class="quickFilterFields.length && !filtersOpen ? 'max-sm:!hidden' : ''"
					:fields="allFields"
					:doctype="doctype"
					:model-value="presetFilters"
					@update:model-value="setFilters"
				/>
				<!-- Opened from a number card: the card's own filters, until removed. -->
				<span
					v-if="presetFilters.length && route.query.filter_label"
					class="inline-flex h-7 items-center gap-1 rounded-3 bg-surface-gray-2 pl-2.5 pr-1 text-sm text-ink-gray-8"
				>
					{{ presetLabel }}
					<button
						type="button"
						class="flex size-5 items-center justify-center rounded-3 text-ink-gray-5 hover:bg-surface-gray-3 hover:text-ink-gray-8"
						:aria-label="`Remove filter ${presetLabel}`"
						@click="clearPresetFilters"
					>
						<span class="lucide-x size-3.5" aria-hidden="true" />
					</button>
				</span>
				<Button v-if="hasActiveFilters" variant="ghost" @click="clearAllFilters"
					>Clear filters</Button
				>

				<div class="ml-auto flex items-center gap-2">
					<div class="w-36 sm:w-40">
						<FormControl
							v-model="sortField"
							type="select"
							aria-label="Sort by"
							:options="sortOptions"
						/>
					</div>
					<Button
						variant="outline"
						:icon="
							sortDirection === 'asc'
								? 'lucide-arrow-up-narrow-wide'
								: 'lucide-arrow-down-wide-narrow'
						"
						:tooltip="sortDirection === 'asc' ? 'Ascending' : 'Descending'"
						aria-label="Toggle sort direction"
						@click="sortDirection = sortDirection === 'asc' ? 'desc' : 'asc'"
					/>
					<Button
						variant="outline"
						icon="lucide-refresh-cw"
						tooltip="Refresh"
						aria-label="Refresh"
						:loading="pageResource.loading"
						@click="loadPage(true)"
					/>
				</div>
			</div>

			<ErrorMessage v-if="listError" class="p-4" :message="listError" />
			<div v-else-if="pageResource.loading && !allRows.length" class="space-y-2 p-3">
				<Skeleton v-for="i in 5" :key="i" class="h-10 rounded-3" />
			</div>
			<div
				v-else-if="!allRows.length"
				class="flex flex-col items-center gap-3 py-16 text-center"
			>
				<p class="text-sm text-ink-gray-5">
					{{ hasActiveFilters ? "No records match your filters." : "No records yet." }}
				</p>
				<Button v-if="hasActiveFilters" variant="ghost" @click="clearAllFilters"
					>Clear filters</Button
				>
				<Button v-else variant="outline" icon-left="lucide-plus" @click="goToNew"
					>Create the first one</Button
				>
			</div>

			<template v-else>
				<div class="hidden overflow-x-auto sm:block">
					<table class="w-full text-left text-base">
						<thead class="bg-brand-tint text-sm text-brand">
							<tr>
								<th class="w-10 px-3 py-2">
									<Checkbox
										:model-value="allSelected"
										:indeterminate="someSelected"
										aria-label="Select all"
										@update:model-value="toggleSelectAll"
									/>
								</th>
								<th
									v-for="col in tableColumns"
									:key="col.fieldname"
									class="whitespace-nowrap px-3 py-2.5 font-medium"
								>
									{{ col.label }}
								</th>
							</tr>
						</thead>
						<tbody>
							<tr
								v-for="row in allRows"
								:key="row.name"
								class="cursor-pointer border-t border-outline-gray-1 transition-colors"
								:class="selectedNames.includes(row.name) ? 'bg-brand-tint-strong' : 'hover:bg-brand-tint'"
								@click="goToRow(row.name)"
							>
								<td class="px-3 py-2" @click.stop>
									<Checkbox
										:model-value="selectedNames.includes(row.name)"
										:aria-label="`Select ${row.name}`"
										@update:model-value="toggleSelected(row.name)"
									/>
								</td>
								<td
									v-for="col in tableColumns"
									:key="col.fieldname"
									class="max-w-[18rem] truncate px-3 py-2.5"
									:class="
										col.fieldname === 'modified'
											? 'text-ink-gray-5'
											: 'text-ink-gray-8'
									"
									:title="
										col.fieldname === 'modified'
											? row.modified
											: String(formatValue(row[col.fieldname], col) ?? '')
									"
								>
									<template v-if="col.fieldname === 'name'">
										<router-link
											:to="rowRoute(row.name)"
											class="font-medium text-brand hover:underline"
											@click.stop
										>
											{{ shownName(row.name) }}
										</router-link>
										<!-- Saved on this device, not on the server yet (offline mode). -->
										<Badge v-if="row.__offline" class="ml-1.5" theme="blue" label="Not synced" />
									</template>
									<!-- A status-like choice as a coloured pill, so rows scan at a glance. -->
									<Badge
										v-else-if="col.fieldtype === 'Select' && row[col.fieldname]"
										:label="String(row[col.fieldname])"
										:theme="optionTheme(row[col.fieldname], col)"
									/>
									<template v-else>{{
										formatValue(row[col.fieldname], col)
									}}</template>
								</td>
							</tr>
						</tbody>
					</table>
				</div>

				<!-- Phone: each record as a card, as in the CHS app: ID and status on
        top, the record's title, its list fields two by two, and when it last
        changed. Bulk delete stays on the wider table. -->
				<ul class="space-y-2 sm:hidden" :class="pageResource.loading && 'opacity-60'">
					<li v-for="row in allRows" :key="row.name">
						<router-link
							:to="rowRoute(row.name)"
							class="group block overflow-hidden rounded-xl border border-outline-gray-1 bg-surface-base shadow-sm transition-colors duration-150 active:border-brand-line focus:outline-none focus-visible:ring-2 focus-visible:ring-outline-gray-3"
						>
							<!-- A brand-tinted band with the ID and status, so each card's start is easy to spot. -->
							<span class="flex items-center gap-2 border-b border-outline-gray-1 bg-brand-tint px-4 py-2 group-active:bg-brand-tint-strong">
								<span class="min-w-0 truncate font-mono text-xs font-medium text-brand">
									{{ shownName(row.name) }}
								</span>
								<span class="ml-auto flex flex-shrink-0 items-center gap-1.5">
									<Badge v-if="row.__offline" theme="blue" label="Not synced" />
									<Badge
										v-if="statusColumn && row[statusColumn.fieldname]"
										:label="String(row[statusColumn.fieldname])"
										:theme="optionTheme(row[statusColumn.fieldname], statusColumn)"
									/>
									<span class="lucide-chevron-right size-4 text-brand" aria-hidden="true" />
								</span>
							</span>
							<span class="block px-4 pb-3 pt-2.5">
							<span
								v-if="rowTitle(row) !== shownName(row.name)"
								class="mb-2 block truncate text-base font-semibold text-ink-gray-9"
								:title="String(rowTitle(row))"
							>
								{{ rowTitle(row) }}
							</span>
							<dl v-if="phoneColumns.length" class="grid grid-cols-2 gap-x-3 gap-y-2">
								<div v-for="col in phoneColumns" :key="col.fieldname" class="min-w-0">
									<dt class="truncate text-xs text-ink-gray-5">{{ col.label }}</dt>
									<dd
										class="truncate text-sm text-ink-gray-8"
										:title="String(formatValue(row[col.fieldname], col) ?? '')"
									>
										{{ formatValue(row[col.fieldname], col) }}
									</dd>
								</div>
							</dl>
							<span class="mt-2.5 flex items-center gap-1 text-xs text-ink-gray-5">
								<span class="lucide-clock size-3.5" aria-hidden="true" />
								Updated {{ formatValue(row.modified, MODIFIED_COLUMN) }}
							</span>
							</span>
						</router-link>
					</li>
				</ul>

				<!-- Row count, Load More and the page size. -->
				<div class="mt-3 flex flex-wrap items-center justify-between gap-3 sm:mt-0 sm:border-t sm:border-outline-gray-1 sm:px-3 sm:py-2.5">
					<div class="w-24">
						<FormControl
							v-model="pageSize"
							type="select"
							:options="PAGE_SIZE_OPTIONS"
						/>
					</div>
					<div class="flex items-center gap-3">
						<Button
							v-if="canLoadMore"
							variant="outline"
							:loading="moreResource.loading"
							@click="loadMore"
							>Load More</Button
						>
						<span class="text-base text-ink-gray-5"
							>{{ allRows.length }} of {{ totalCount }}</span
						>
					</div>
				</div>
			</template>
		</div>
	</AppLayout>
</template>

<script setup>
import { computed, reactive, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import {
	Badge,
	Button,
	Checkbox,
	ErrorMessage,
	FormControl,
	Skeleton,
	TextInput,
	call,
	dayjs,
	dialog,
	toast,
	useCall,
} from "frappe-ui";
import AppLayout from "@/layouts/AppLayout.vue";
import PageHeader from "@/components/PageHeader.vue";
import ListFilter from "@/components/ListFilter.vue";
import LinkFilterInput from "@/components/LinkFilterInput.vue";
import { optionTheme } from "@/utils/statusTheme";
import { useMeta, useListFields, useFormFields } from "@/data/useMeta";
import { findModuleByRoute } from "@/data/modules";
import { findSettingsEntryByRoute } from "@/data/settingsEntries";
import { linkTitle, isTitledLink, ensureTitlesForRows } from "@/data/linkTitles";
import { setPageTitle } from "@/data/pageTitle";
import { isTempName } from "@/data/offline/store";
import { saveListState } from "@/data/listState";

const props = defineProps({
	doctype: { type: String, required: true },
});

const route = useRoute();
const router = useRouter();

const metaResource = useMeta(props.doctype);
const columns = useListFields(metaResource);
const allFields = useFormFields(metaResource);

const pageLabel =
	findModuleByRoute(route.params.doctypeRoute)?.label ||
	findSettingsEntryByRoute(route.params.doctypeRoute)?.label ||
	props.doctype;
setPageTitle(pageLabel);

// The record ID first, then the list-view fields, then when it last changed.
const ID_COLUMN = { fieldname: "name", label: "ID", fieldtype: "Data" };
const MODIFIED_COLUMN = { fieldname: "modified", label: "Last Modified", fieldtype: "Datetime" };
const tableColumns = computed(() => [
	ID_COLUMN,
	...columns.value.filter((c) => c.fieldname !== "name" && c.fieldname !== "modified"),
	MODIFIED_COLUMN,
]);
// The title field too, for the phone cards' heading.
const titleFieldname = computed(() => metaResource.data?.title_field || null);
const fetchFields = computed(() => [
	...new Set([...tableColumns.value.map((c) => c.fieldname), titleFieldname.value].filter(Boolean)),
]);

// --- Filters ----------------------------------------------------------------
// Quick filters, as in desk's standard filters: the doctype's in_standard_filter
// fields (up to three), or its first few list columns when it flags none.
const QUICK_FILTER_FIELDTYPES = new Set([
	"Select",
	"Check",
	"Data",
	"Link",
	"Small Text",
	"Phone",
	"Int",
	"Float",
]);
const quickFilterFields = computed(() => {
	const flagged = allFields.value.filter(
		(f) => f.in_standard_filter && QUICK_FILTER_FIELDTYPES.has(f.fieldtype)
	);
	const pool = flagged.length
		? flagged
		: columns.value.filter((f) => QUICK_FILTER_FIELDTYPES.has(f.fieldtype));
	return pool.slice(0, 3);
});

function quickFilterOptions(field) {
	if (field.fieldtype === "Check") {
		return [
			{ label: field.label, value: "" },
			{ label: "Yes", value: "1" },
			{ label: "No", value: "0" },
		];
	}
	const opts = (field.options || "")
		.split("\n")
		.map((v) => v.trim())
		.filter(Boolean);
	return [{ label: field.label, value: "" }, ...opts.map((v) => ({ label: v, value: v }))];
}

const quickFilters = reactive({});
const filtersOpen = ref(false);
// On a phone the Filter button folds behind "Filters" too, so its conditions count here.
const quickFilterCount = computed(
	() =>
		quickFilterFields.value.filter((f) => quickFilters[f.fieldname]).length +
		presetFilters.value.length
);
const searchQuery = ref("");

// Filters a number card opened the list with (?filters=[[doctype, field, op, value]]).
// The server applies them with the user's own permissions, as in Desk.
const presetFilters = computed(() => {
	try {
		const parsed = JSON.parse(route.query.filters || "[]");
		// A number card's filters carry the doctype first: [doctype, field, op, value].
		return Array.isArray(parsed)
			? parsed.filter(Array.isArray).map((f) => (f.length > 3 ? f.slice(1, 4) : f))
			: [];
	} catch {
		return [];
	}
});
const presetLabel = computed(() => route.query.filter_label || "Filtered");

function clearPresetFilters() {
	const { filters: _filters, filter_label: _label, ...rest } = route.query;
	router.replace({ query: rest });
}

// The quick filters and the search live in the address too (?quick=, ?search=),
// so Back, a reload or coming back from a record keeps them.
function quickFromQuery(query) {
	try {
		const parsed = JSON.parse(query.quick || "{}");
		return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
	} catch {
		return {};
	}
}
function syncFromQuery(query) {
	const quick = quickFromQuery(query);
	for (const key of Object.keys(quickFilters)) if (!(key in quick)) delete quickFilters[key];
	for (const [key, value] of Object.entries(quick)) if (quickFilters[key] !== value) quickFilters[key] = value;
	const search = String(query.search || "");
	if (searchQuery.value !== search) searchQuery.value = search;
}
syncFromQuery(route.query);

watch(
	() => route.query,
	(query) => {
		// Opening a record changes the address before this page goes: only the
		// list's own address is read and remembered.
		if (route.name !== "DoctypeList") return;
		syncFromQuery(query);
		saveListState(route.params.doctypeRoute, query);
	},
	{ immediate: true }
);
watch([() => ({ ...quickFilters }), searchQuery], () => {
	if (route.name !== "DoctypeList") return;
	const quick = Object.fromEntries(
		Object.entries(quickFilters).filter(([, value]) => value != null && value !== "")
	);
	const { quick: _quick, search: _search, ...rest } = route.query;
	const next = { ...rest };
	if (Object.keys(quick).length) next.quick = JSON.stringify(quick);
	const search = searchQuery.value.trim();
	if (search) next.search = search;
	if (JSON.stringify(next) !== JSON.stringify(route.query)) router.replace({ query: next });
});

// Kept in the address, so a reload, Back or a shared link shows the same list.
// A changed filter is no longer the card's, so the card's label goes.
function setFilters(filters) {
	const { filters: _old, filter_label: _label, ...rest } = route.query;
	router.replace({ query: filters.length ? { ...rest, filters: JSON.stringify(filters) } : rest });
}

const quickListFilters = computed(() => {
	const result = {};
	for (const field of quickFilterFields.value) {
		const value = quickFilters[field.fieldname];
		if (value == null || value === "") continue;
		if (field.fieldtype === "Check") result[field.fieldname] = Number(value);
		// A picked Select or Link value is the exact one, not a "contains" search.
		else if (field.fieldtype === "Select" || (field.fieldtype === "Link" && field.options))
			result[field.fieldname] = value;
		else result[field.fieldname] = ["like", `%${value}%`];
	}
	const q = searchQuery.value.trim();
	if (q) result.name = ["like", `%${q}%`];
	return result;
});
// The card's filters as a list, plus the quick filters turned into rows of
// the same [field, operator, value] shape.
const listFilters = computed(() => {
	if (!presetFilters.value.length) return quickListFilters.value;
	return [
		...presetFilters.value,
		...Object.entries(quickListFilters.value).map(([field, value]) =>
			Array.isArray(value) ? [field, value[0], value[1]] : [field, "=", value]
		),
	];
});
const hasActiveFilters = computed(
	() => Object.keys(quickListFilters.value).length > 0 || presetFilters.value.length > 0
);

function clearAllFilters() {
	for (const key of Object.keys(quickFilters)) delete quickFilters[key];
	searchQuery.value = "";
	if (presetFilters.value.length) clearPresetFilters();
}

// --- Sort -------------------------------------------------------------------
// Starts at the doctype's own sort_field/sort_order once its meta is in.
const sortField = ref("modified");
const sortDirection = ref("desc");
watch(
	() => metaResource.data,
	(meta, previous) => {
		if (!meta || previous) return;
		sortField.value = meta.sort_field || "modified";
		sortDirection.value = (meta.sort_order || "desc").toLowerCase();
	},
	{ immediate: true }
);
const sortOptions = computed(() => {
	const opts = [
		{ label: "Last Modified", value: "modified" },
		{ label: "Created On", value: "creation" },
		{ label: "ID", value: "name" },
	];
	for (const f of allFields.value) {
		if (
			![
				"Table MultiSelect",
				"Text Editor",
				"HTML Editor",
				"Long Text",
				"Code",
				"JSON",
				"Attach",
				"Attach Image",
			].includes(f.fieldtype)
		) {
			opts.push({ label: f.label || f.fieldname, value: f.fieldname });
		}
	}
	// The doctype's sort field may be one not in the list (e.g. a hidden one).
	if (!opts.some((o) => o.value === sortField.value))
		opts.push({ label: sortField.value, value: sortField.value });
	return opts;
});

// --- Paging -----------------------------------------------------------------
// `pageSize` rows to start with; Load More appends the next `pageSize`. Any
// change of filters, sort or page size starts again from the top.
const PAGE_SIZE_OPTIONS = [20, 50, 100, 500].map((n) => ({ label: String(n), value: n }));
const pageSize = ref(20);
const moreRows = ref([]);

function listParams(start) {
	return {
		fields: JSON.stringify(fetchFields.value),
		filters: JSON.stringify(listFilters.value),
		order_by: `${sortField.value} ${sortDirection.value}`,
		start,
		limit: pageSize.value,
	};
}
const pageResource = useCall({
	url: `/api/v2/document/${props.doctype}`,
	method: "GET",
	params: () => listParams(0),
	immediate: false,
});
// Declared before moreResource: useCall reads its params as soon as it is
// created, and moreResource's params read allRows.
const allRows = computed(() => [...(pageResource.data || []), ...moreRows.value]);
// Declared before loadPage, which clears the selection on every reload.
const selectedNames = ref([]);
const moreResource = useCall({
	url: `/api/v2/document/${props.doctype}`,
	method: "GET",
	params: () => listParams(allRows.value.length),
	immediate: false,
});
const countResource = useCall({
	url: `/api/v2/doctype/${props.doctype}/count`,
	method: "GET",
	params: () => ({ filters: JSON.stringify(listFilters.value) }),
	immediate: false,
});

const totalCount = computed(() => countResource.data ?? allRows.value.length);
const canLoadMore = computed(() => allRows.value.length < totalCount.value);
// An aborted request (a newer one replaced it) is not an error worth showing.
const listError = computed(() => {
	const error = pageResource.error;
	return error && !/abort/i.test(String(error?.message || error)) ? error : null;
});

let lastLoadKey = "";
// `force` (Refresh, after a delete) fetches even when nothing about the request changed.
function loadPage(force = false) {
	if (!metaResource.data) return;
	const key = JSON.stringify(listParams(0));
	if (!force && key === lastLoadKey) return;
	lastLoadKey = key;
	moreRows.value = [];
	selectedNames.value = [];
	pageResource.fetch();
	countResource.fetch();
}
watch(
	() => [JSON.stringify(listParams(0)), !!metaResource.data],
	() => loadPage(),
	{ immediate: true }
);

async function loadMore() {
	if (moreResource.loading || !canLoadMore.value) return;
	const key = lastLoadKey;
	const next = (await moreResource.fetch()) || [];
	if (key !== lastLoadKey) return; // the list started again while this was loading
	const have = new Set(allRows.value.map((r) => r.name));
	moreRows.value = [...moreRows.value, ...next.filter((r) => !have.has(r.name))];
}

// --- Display ----------------------------------------------------------------
function formatValue(value, field) {
	if (value == null || value === "") return "-";
	if (field.fieldname === "modified") return dayjs(value).fromNow();
	if (field.fieldtype === "Check") return value ? "Yes" : "No";
	if (isTitledLink(field)) return linkTitle(field.options, value);
	return value;
}
// Show Link columns by their records' titles.
watch(
	() => [allRows.value, columns.value],
	() => ensureTitlesForRows(allRows.value, columns.value),
	{ immediate: true }
);

// Phone cards: a status-like Select column (else the first Select) is the pill
// on top, the title field (else the first other column) the heading, and the
// rest of the list columns go in the two-wide grid.
const listOnlyColumns = computed(() =>
	columns.value.filter((c) => c.fieldname !== "name" && c.fieldname !== "modified")
);
const statusColumn = computed(() => {
	const selects = listOnlyColumns.value.filter((c) => c.fieldtype === "Select");
	return selects.find((c) => /status/i.test(`${c.fieldname} ${c.label}`)) || selects[0] || null;
});
const titleColumn = computed(() => {
	const others = listOnlyColumns.value.filter((c) => c !== statusColumn.value);
	const own = titleFieldname.value && titleFieldname.value !== "name";
	return own ? { fieldname: titleFieldname.value, fieldtype: "Data" } : others[0] || null;
});
const phoneColumns = computed(() =>
	listOnlyColumns.value
		.filter((c) => c !== statusColumn.value && c.fieldname !== titleColumn.value?.fieldname)
		.slice(0, 6)
);
// A record saved offline has a temporary name until it syncs: shown as "New".
function shownName(name) {
	return isTempName(name) ? "New" : name;
}
function rowTitle(row) {
	const col = titleColumn.value;
	if (!col || row[col.fieldname] == null || row[col.fieldname] === "") return shownName(row.name);
	return formatValue(row[col.fieldname], col);
}

// --- Selection & bulk delete -----------------------------------------------
const allSelected = computed(
	() =>
		allRows.value.length > 0 &&
		allRows.value.every((r) => selectedNames.value.includes(r.name))
);
const someSelected = computed(() => selectedNames.value.length > 0 && !allSelected.value);

function toggleSelectAll() {
	selectedNames.value = allSelected.value ? [] : allRows.value.map((r) => r.name);
}

function toggleSelected(name) {
	selectedNames.value = selectedNames.value.includes(name)
		? selectedNames.value.filter((n) => n !== name)
		: [...selectedNames.value, name];
}

function confirmBulkDelete() {
	const names = [...selectedNames.value];
	dialog.danger({
		title: `Delete ${names.length} record${names.length === 1 ? "" : "s"}?`,
		message: "This cannot be undone.",
		onConfirm: async () => {
			try {
				for (const name of names) {
					await call("frappe.client.delete", { doctype: props.doctype, name });
				}
				toast.success(`Deleted ${names.length} record${names.length === 1 ? "" : "s"}`);
			} finally {
				// Also after a failure part-way: show what is actually left.
				loadPage(true);
			}
		},
	});
}

// --- Navigation ---------------------------------------------------------------
function rowRoute(name) {
	return { name: "DoctypeForm", params: { doctypeRoute: route.params.doctypeRoute, name } };
}

function goToRow(name) {
	router.push(rowRoute(name));
}

function goToNew() {
	router.push({ name: "DoctypeNew", params: { doctypeRoute: route.params.doctypeRoute } });
}
</script>
