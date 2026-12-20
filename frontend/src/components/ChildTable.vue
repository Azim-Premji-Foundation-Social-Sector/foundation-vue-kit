<template>
	<div>
		<div class="mb-2 flex items-center justify-between gap-3">
			<div class="min-w-0">
				<h3 class="text-base font-medium text-ink-gray-8">
					{{ field.label }}<span v-if="field.reqd" class="text-ink-red-4"> *</span>
				</h3>
				<p v-if="field.description" class="mt-0.5 text-p-xs text-ink-gray-5">
					{{ field.description }}
				</p>
			</div>
			<div v-if="canEdit" class="flex flex-shrink-0 items-center gap-2">
				<Button
					v-if="selectedKeys.length && canDeleteRows"
					variant="subtle"
					theme="red"
					icon-left="lucide-trash-2"
					@click="confirmRemove(selectedIndices)"
				>
					Delete {{ selectedKeys.length }}
				</Button>
				<Button v-if="canAdd" variant="subtle" icon-left="lucide-plus" @click="addRow">Add Row</Button>
			</div>
		</div>

		<!-- The grid shows a few identifying columns (in_list_view fields, as in
    desk); every field is edited in the row dialog. -->
		<div class="overflow-x-auto rounded-lg border border-outline-gray-2">
			<table class="w-full text-left text-base">
				<thead class="bg-brand-tint text-sm text-ink-gray-6">
					<tr>
						<th v-if="canEdit" class="w-10 px-3 py-2">
							<Checkbox
								:model-value="allSelected"
								:indeterminate="someSelected"
								:disabled="!rows.length"
								aria-label="Select all rows"
								@update:model-value="toggleSelectAll"
							/>
						</th>
						<th class="w-10 px-3 py-2 font-normal">#</th>
						<th
							v-for="col in summaryColumns"
							:key="col.fieldname"
							class="px-3 py-2 font-normal"
						>
							{{ col.label }}
						</th>
						<th class="w-20 px-3 py-2" />
					</tr>
				</thead>
				<tbody>
					<tr
						v-for="(row, idx) in rows"
						:key="row.__key"
						class="cursor-pointer border-t border-outline-gray-1 transition-colors hover:bg-brand-tint"
						@click="openRow(idx)"
					>
						<td v-if="canEdit" class="px-3 py-2" @click.stop>
							<Checkbox
								:model-value="selectedKeys.includes(row.__key)"
								:aria-label="`Select row ${idx + 1}`"
								@update:model-value="toggleSelected(row.__key)"
							/>
						</td>
						<td class="px-3 py-2 text-ink-gray-5">{{ idx + 1 }}</td>
						<td
							v-for="col in summaryColumns"
							:key="col.fieldname"
							class="max-w-[16rem] truncate px-3 py-2 text-ink-gray-8"
						>
							{{ formatValue(row[col.fieldname], col) }}
						</td>
						<td class="px-3 py-1 text-right" @click.stop>
							<Dropdown v-if="canAdd || canDeleteRows" :options="rowActions(idx)" align="end">
								<Button
									variant="ghost"
									icon="lucide-ellipsis"
									aria-label="Row actions"
								/>
							</Dropdown>
						</td>
					</tr>
					<tr v-if="!rows.length">
						<td
							:colspan="summaryColumns.length + 3"
							class="px-3 py-6 text-center text-sm text-ink-gray-5"
						>
							No rows yet
						</td>
					</tr>
				</tbody>
			</table>
		</div>

		<Dialog
			v-model="showRowEditor"
			:title="`${field.label} - Row ${(editingIdx ?? 0) + 1}`"
			size="2xl"
		>
			<div
				v-if="editingRow"
				class="grid max-h-[60vh] grid-cols-1 gap-4 overflow-y-auto p-0.5"
			>
				<DynamicField
					v-for="col in columns"
					:key="col.fieldname"
					v-model="editingRow[col.fieldname]"
					:field="col"
					:doctype="parentDoctype"
					:docname="parentName"
					:sibling-values="editingRow"
					:parent-values="parentValues"
					:read-only="!canEdit"
				/>
			</div>
			<template #actions>
				<div class="flex justify-end">
					<Button variant="solid"
					class="btn-brand" icon-left="lucide-check" @click="showRowEditor = false"
						>Done</Button
					>
				</div>
			</template>
		</Dialog>
	</div>
</template>

<script setup>
import { computed, ref, watch } from "vue";
import { Button, Checkbox, Dialog, Dropdown, dialog } from "frappe-ui";
import DynamicField from "@/components/DynamicField.vue";
import { useMeta, useFormFields } from "@/data/useMeta";
import { withOverrides } from "@/data/clientScripts";
import { linkTitle, isTitledLink, ensureTitlesForRows } from "@/data/linkTitles";
import { defaultValues } from "@/utils/defaults";

const props = defineProps({
	field: { type: Object, required: true },
	// The parent form's own value for this table - edited in place.
	modelValue: { type: Array, default: () => [] },
	// The parent document, for attachments uploaded from a row.
	parentDoctype: { type: String, default: null },
	parentName: { type: String, default: null },
	// The parent form's values (`parent` in a row field's depends_on).
	parentValues: { type: Object, default: () => ({}) },
	// Row field properties a Desk form script changed ({fieldname: {prop: value}}).
	fieldOverrides: { type: Object, default: () => ({}) },
});
const emit = defineEmits(["update:modelValue"]);

const childMetaResource = useMeta(props.field.options);
const columns = useFormFields(withOverrides(childMetaResource, () => props.fieldOverrides));
const canEdit = computed(() => !props.field.read_only);
// A form script can lock the rows (grid.cannot_add_rows / cannot_delete_rows).
const canAdd = computed(() => canEdit.value && !props.field.cannot_add_rows);
const canDeleteRows = computed(() => canEdit.value && !props.field.cannot_delete_rows);

// The grid only needs enough to recognize a row: in_list_view fields, else the
// first few fields (desk's grid does the same).
const summaryColumns = computed(() => {
	const inListView = columns.value.filter((c) => c.in_list_view);
	return (inListView.length ? inListView : columns.value).slice(0, 4);
});

// Every row needs a stable unique key for selection and v-for. A saved row has
// its own `name`; a new one gets a temporary key (stripped before saving).
let rowKeyCounter = 0;
const rows = computed(() => {
	const list = props.modelValue || [];
	for (const row of list) {
		if (!row.__key) row.__key = row.name || `new-${rowKeyCounter++}`;
	}
	return list;
});

function formatValue(value, field) {
	if (value == null || value === "") return "-";
	if (field.fieldtype === "Check") return value ? "Yes" : "No";
	return String(isTitledLink(field) ? linkTitle(field.options, value) : value);
}
watch(
	() => [
		rows.value.length,
		summaryColumns.value,
		rows.value.map((r) => summaryColumns.value.map((c) => r[c.fieldname]).join("\u0000")),
	],
	() => ensureTitlesForRows(rows.value, summaryColumns.value),
	{ immediate: true }
);

const showRowEditor = ref(false);
const editingIdx = ref(null);
const editingRow = computed(() =>
	editingIdx.value == null ? null : rows.value[editingIdx.value]
);

function openRow(idx) {
	editingIdx.value = idx;
	showRowEditor.value = true;
}

// Rows are added/inserted in place on the parent's own array (rather than
// emitting a new one) so the new row's index is right straight away.
function insertRowAt(idx, values = null) {
	const row = { ...(values ?? defaultValues(columns.value)), __key: `new-${rowKeyCounter++}` };
	rows.value.splice(idx, 0, row);
	openRow(idx);
}

function addRow() {
	insertRowAt(rows.value.length);
}

// A copy must not inherit the saved row's server bookkeeping - with the same
// `name` it would be treated as the same row on save.
const SERVER_ROW_KEYS = [
	"__key",
	"name",
	"idx",
	"creation",
	"modified",
	"owner",
	"modified_by",
	"parent",
	"parentfield",
	"parenttype",
	"docstatus",
];
function cloneRowValues(source) {
	const copy = { ...source };
	SERVER_ROW_KEYS.forEach((k) => delete copy[k]);
	return copy;
}

function rowActions(idx) {
	const groups = [
		{
			group: "Row",
			hideLabel: true,
			options: [
				{
					label: "Duplicate",
					icon: "lucide-copy",
					onClick: () => insertRowAt(idx + 1, cloneRowValues(rows.value[idx])),
				},
				{
					label: "Insert Above",
					icon: "lucide-arrow-up",
					onClick: () => insertRowAt(idx),
				},
				{
					label: "Insert Below",
					icon: "lucide-arrow-down",
					onClick: () => insertRowAt(idx + 1),
				},
			],
		},
		{
			group: "Remove",
			hideLabel: true,
			options: [
				{
					label: "Remove",
					icon: "lucide-trash-2",
					theme: "red",
					onClick: () => confirmRemove([idx]),
				},
			],
		},
	];
	if (!canAdd.value) groups.shift();
	if (!canDeleteRows.value) groups.pop();
	return groups;
}

// --- Selection & removal ----------------------------------------------------
const selectedKeys = ref([]);
const selectedIndices = computed(() =>
	selectedKeys.value
		.map((key) => rows.value.findIndex((r) => r.__key === key))
		.filter((i) => i !== -1)
);
const allSelected = computed(
	() => rows.value.length > 0 && rows.value.every((r) => selectedKeys.value.includes(r.__key))
);
const someSelected = computed(() => selectedKeys.value.length > 0 && !allSelected.value);

function toggleSelectAll() {
	selectedKeys.value = allSelected.value ? [] : rows.value.map((r) => r.__key);
}

function toggleSelected(key) {
	selectedKeys.value = selectedKeys.value.includes(key)
		? selectedKeys.value.filter((k) => k !== key)
		: [...selectedKeys.value, key];
}

function confirmRemove(indices) {
	const toRemove = new Set(indices);
	dialog.danger({
		title: toRemove.size > 1 ? `Remove ${toRemove.size} rows?` : "Remove row?",
		message: "They are gone for good once the form is saved.",
		confirmLabel: "Remove",
		onConfirm: () => {
			emit(
				"update:modelValue",
				rows.value.filter((_, i) => !toRemove.has(i))
			);
			selectedKeys.value = [];
		},
	});
}
</script>
