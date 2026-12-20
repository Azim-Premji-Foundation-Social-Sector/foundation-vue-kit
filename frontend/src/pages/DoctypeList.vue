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
			<Skeleton v-for="i in 5" :key="i" class="h-10 rounded" />
		</div>
		<ErrorMessage v-else-if="metaResource.error" :message="metaResource.error" />

		<template v-else-if="metaResource.data">
			<!-- Toolbar: search and quick filters on the left; sort and refresh on the right. -->
			<div class="mb-4 flex flex-wrap items-center gap-2">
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
				<div
					v-for="field in quickFilterFields"
					:key="field.fieldname"
					class="w-full sm:w-40"
				>
					<FormControl
						v-if="field.fieldtype === 'Select' || field.fieldtype === 'Check'"
						v-model="quickFilters[field.fieldname]"
						type="select"
						:placeholder="field.label"
						:aria-label="field.label"
						:options="quickFilterOptions(field)"
					/>
					<FormControl
						v-else
						v-model="quickFilters[field.fieldname]"
						type="text"
						:placeholder="field.label"
						:debounce="300"
					/>
				</div>
				<!-- Opened from a number card: the card's own filters, until removed. -->
				<span
					v-if="presetFilters.length"
					class="inline-flex h-7 items-center gap-1 rounded bg-surface-gray-2 pl-2.5 pr-1 text-sm text-ink-gray-8"
				>
					{{ presetLabel }}
					<button
						type="button"
						class="flex size-5 items-center justify-center rounded text-ink-gray-5 hover:bg-surface-gray-3 hover:text-ink-gray-8"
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
					<div class="w-40">
						<FormControl v-model="sortField" type="select" :options="sortOptions" />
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

			<ErrorMessage v-if="listError" :message="listError" />
			<div v-else-if="pageResource.loading && !allRows.length" class="space-y-2">
				<Skeleton v-for="i in 5" :key="i" class="h-10 rounded" />
			</div>
			<div
				v-else-if="!allRows.length"
				class="flex flex-col items-center gap-3 rounded-lg border border-dashed border-outline-gray-2 py-16 text-center"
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
				<div class="overflow-x-auto rounded-lg border border-outline-gray-2">
					<table class="w-full text-left text-base">
						<thead class="bg-surface-gray-2 text-sm text-ink-gray-5">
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
									class="whitespace-nowrap px-3 py-2 font-normal"
								>
									{{ col.label }}
								</th>
							</tr>
						</thead>
						<tbody>
							<tr
								v-for="row in allRows"
								:key="row.name"
								class="cursor-pointer border-t border-outline-gray-1 hover:bg-surface-gray-1"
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
									class="max-w-[18rem] truncate px-3 py-2"
									:class="
										col.fieldname === 'modified'
											? 'text-ink-gray-5'
											: 'text-ink-gray-8'
									"
									:title="
										col.fieldname === 'modified' ? row.modified : undefined
									"
								>
									<router-link
										v-if="col.fieldname === 'name'"
										:to="rowRoute(row.name)"
										class="hover:underline"
										@click.stop
									>
										{{ row.name }}
									</router-link>
									<template v-else>{{
										formatValue(row[col.fieldname], col)
									}}</template>
								</td>
							</tr>
						</tbody>
					</table>
				</div>

				<!-- Row count, Load More and the page size. -->
				<div class="mt-3 flex flex-wrap items-center justify-between gap-3">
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
		</template>
	</AppLayout>
</template>

<script setup>
import { computed, reactive, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import {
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
import { useMeta, useListFields, useFormFields } from "@/data/useMeta";
import { findModuleByRoute } from "@/data/modules";
import { findSettingsEntryByRoute } from "@/data/settingsEntries";
import { linkTitle, isTitledLink, ensureTitlesForRows } from "@/data/linkTitles";
import { setPageTitle } from "@/data/pageTitle";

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
const fetchFields = computed(() => [...new Set(tableColumns.value.map((c) => c.fieldname))]);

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
const searchQuery = ref("");

// Filters a number card opened the list with (?filters=[[doctype, field, op, value]]).
// The server applies them with the user's own permissions, as in Desk.
const presetFilters = computed(() => {
	try {
		const parsed = JSON.parse(route.query.filters || "[]");
		return Array.isArray(parsed) ? parsed.filter(Array.isArray) : [];
	} catch {
		return [];
	}
});
const presetLabel = computed(() => route.query.filter_label || "Filtered");

function clearPresetFilters() {
	router.replace({ query: {} });
}

const quickListFilters = computed(() => {
	const result = {};
	for (const field of quickFilterFields.value) {
		const value = quickFilters[field.fieldname];
		if (value == null || value === "") continue;
		if (field.fieldtype === "Check") result[field.fieldname] = Number(value);
		else if (field.fieldtype === "Select") result[field.fieldname] = value;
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
