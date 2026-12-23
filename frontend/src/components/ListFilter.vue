<template>
	<Popover align="start" @open="onOpen">
		<template #trigger>
			<Button variant="outline" icon-left="lucide-list-filter">
				Filter<template v-if="modelValue.length"> ({{ modelValue.length }})</template>
			</Button>
		</template>
		<template #default>
			<div class="w-[min(40rem,calc(100vw-2rem))] p-3">
				<p v-if="!rows.length" class="px-1 pb-3 text-sm text-ink-gray-5">No filters applied</p>
				<div
					v-for="(row, index) in rows"
					:key="row.key"
					class="mb-4 grid grid-cols-[1fr_auto] gap-2 sm:mb-2 sm:grid-cols-[11rem_9rem_1fr_auto]"
				>
					<FormControl
						class="col-span-1"
						type="select"
						:model-value="row.field"
						:options="fieldOptions"
						aria-label="Field"
						@update:model-value="(v) => setField(row, v)"
					/>
					<Button
						class="sm:order-last"
						variant="ghost"
						icon="lucide-x"
						:aria-label="`Remove filter ${index + 1}`"
						@click="removeRow(index)"
					/>
					<FormControl
						class="col-span-2 sm:col-span-1"
						type="select"
						:model-value="row.op"
						:options="operatorsFor(row.field)"
						aria-label="Condition"
						@update:model-value="(v) => setOperator(row, v)"
					/>
					<div class="col-span-2 flex gap-2 sm:col-span-1">
						<FormControl
							v-if="row.op === 'is'"
							class="flex-1"
							type="select"
							:model-value="row.value || 'set'"
							:options="[
								{ label: 'Set', value: 'set' },
								{ label: 'Not set', value: 'not set' },
							]"
							aria-label="Value"
							@update:model-value="(v) => setValue(row, v)"
						/>
						<FormControl
							v-else-if="kindOf(row.field) === 'check'"
							class="flex-1"
							type="select"
							:model-value="String(row.value ?? '1')"
							:options="[
								{ label: 'Yes', value: '1' },
								{ label: 'No', value: '0' },
							]"
							aria-label="Value"
							@update:model-value="(v) => setValue(row, v)"
						/>
						<FormControl
							v-else-if="kindOf(row.field) === 'select' && (row.op === '=' || row.op === '!=')"
							class="flex-1"
							type="select"
							:model-value="row.value ?? ''"
							:options="selectOptions(row.field)"
							aria-label="Value"
							@update:model-value="(v) => setValue(row, v)"
						/>
						<LinkFilterInput
							v-else-if="kindOf(row.field) === 'link' && (row.op === '=' || row.op === '!=')"
							class="flex-1"
							:doctype="byName[row.field].options"
							:reference-doctype="doctype"
							:fieldname="row.field"
							:model-value="row.value ?? ''"
							:placeholder="`Select ${byName[row.field].label || row.field}`"
							@update:model-value="(v) => setValue(row, v)"
						/>
						<template v-else-if="row.op === 'between'">
							<FormControl
								class="flex-1"
								type="date"
								:model-value="row.value?.[0] || ''"
								aria-label="From"
								@update:model-value="(v) => setValue(row, [v, row.value?.[1] || ''])"
							/>
							<FormControl
								class="flex-1"
								type="date"
								:model-value="row.value?.[1] || ''"
								aria-label="To"
								@update:model-value="(v) => setValue(row, [row.value?.[0] || '', v])"
							/>
						</template>
						<FormControl
							v-else-if="kindOf(row.field) === 'date'"
							class="flex-1"
							type="date"
							:model-value="row.value || ''"
							aria-label="Value"
							@update:model-value="(v) => setValue(row, v)"
						/>
						<FormControl
							v-else
							class="flex-1"
							:type="kindOf(row.field) === 'number' ? 'number' : 'text'"
							:model-value="row.value ?? ''"
							:placeholder="row.op === 'in' || row.op === 'not in' ? 'Values, separated by commas' : 'Value'"
							:debounce="400"
							aria-label="Value"
							@update:model-value="(v) => setValue(row, v)"
						/>
					</div>
				</div>
				<div class="flex items-center justify-between gap-2 pt-1">
					<Button variant="ghost" icon-left="lucide-plus" @click="addRow">Add a filter</Button>
					<Button v-if="rows.length" variant="ghost" @click="clearRows">Clear filters</Button>
				</div>
			</div>
		</template>
	</Popover>
</template>

<script setup>
import { computed, ref } from "vue";
import { Button, FormControl, Popover } from "frappe-ui";
import LinkFilterInput from "@/components/LinkFilterInput.vue";

// Desk's list "Filter" button: conditions on any field of the doctype, each a
// [field, operator, value] row the server applies with the user's permissions.
// A row is applied as soon as it is complete, as in Desk.
const props = defineProps({
	fields: { type: Array, required: true },
	// The list's doctype, for a Link field's link_filters in the record search.
	doctype: { type: String, default: null },
	modelValue: { type: Array, default: () => [] },
});
const emit = defineEmits(["update:modelValue"]);

// Desk can filter on these without a field in the form.
const STANDARD = [
	{ fieldname: "name", label: "ID", fieldtype: "Data" },
	{ fieldname: "owner", label: "Created By", fieldtype: "Link", options: "User" },
	{ fieldname: "creation", label: "Created On", fieldtype: "Datetime" },
	{ fieldname: "modified", label: "Last Modified", fieldtype: "Datetime" },
];
const NOT_FILTERABLE = new Set([
	"Table",
	"Table MultiSelect",
	"HTML",
	"Button",
	"Image",
	"Heading",
	"Password",
	"Signature",
	"Geolocation",
	"Section Break",
	"Column Break",
	"Tab Break",
	"Fold",
]);

const allFields = computed(() => {
	const own = props.fields.filter((f) => f.fieldname && !NOT_FILTERABLE.has(f.fieldtype));
	const names = new Set(own.map((f) => f.fieldname));
	return [...own, ...STANDARD.filter((f) => !names.has(f.fieldname))];
});
const byName = computed(() => Object.fromEntries(allFields.value.map((f) => [f.fieldname, f])));
const fieldOptions = computed(() =>
	allFields.value.map((f) => ({ label: f.label || f.fieldname, value: f.fieldname }))
);

function kindOf(fieldname) {
	const type = byName.value[fieldname]?.fieldtype;
	if (type === "Check") return "check";
	if (type === "Select") return "select";
	if (type === "Link" && byName.value[fieldname]?.options) return "link";
	if (["Date", "Datetime"].includes(type)) return "date";
	if (["Int", "Float", "Currency", "Percent", "Rating", "Duration"].includes(type)) return "number";
	return "text";
}

const OPERATORS = {
	text: [
		["=", "Equals"],
		["!=", "Not equals"],
		["like", "Like"],
		["not like", "Not like"],
		["in", "In"],
		["not in", "Not in"],
		["is", "Is"],
	],
	select: [
		["=", "Equals"],
		["!=", "Not equals"],
		["in", "In"],
		["not in", "Not in"],
		["is", "Is"],
	],
	link: [
		["=", "Equals"],
		["!=", "Not equals"],
		["like", "Like"],
		["not like", "Not like"],
		["in", "In"],
		["not in", "Not in"],
		["is", "Is"],
	],
	check: [["=", "Equals"]],
	number: [
		["=", "Equals"],
		["!=", "Not equals"],
		[">", ">"],
		["<", "<"],
		[">=", ">="],
		["<=", "<="],
		["is", "Is"],
	],
	date: [
		["=", "Equals"],
		["!=", "Not equals"],
		[">", "After"],
		["<", "Before"],
		[">=", "On or after"],
		["<=", "On or before"],
		["between", "Between"],
		["is", "Is"],
	],
};
function operatorsFor(fieldname) {
	return OPERATORS[kindOf(fieldname)].map(([value, label]) => ({ label, value }));
}
function selectOptions(fieldname) {
	const opts = (byName.value[fieldname]?.options || "")
		.split("\n")
		.map((v) => v.trim())
		.filter(Boolean);
	return [{ label: "Select…", value: "" }, ...opts.map((v) => ({ label: v, value: v }))];
}

// Rows being edited, including ones not complete yet (no value): those stay
// here and are not applied until they are.
let nextKey = 0;
const rows = ref([]);

function fromApplied(filters) {
	return filters.map(([field, op, value]) => ({
		key: nextKey++,
		field,
		op,
		// "like" values are shown without the % Desk adds around them.
		value: op === "like" || op === "not like" ? String(value ?? "").replace(/^%|%$/g, "") : value,
	}));
}

function onOpen() {
	rows.value = fromApplied(props.modelValue);
	if (!rows.value.length) addRow();
}

function complete(row) {
	if (!row.field || !row.op) return false;
	if (row.op === "is") return true;
	if (row.op === "between") return Array.isArray(row.value) && row.value[0] && row.value[1];
	return row.value !== undefined && row.value !== null && row.value !== "";
}

function applied(row) {
	if (row.op === "is") return [row.field, "is", row.value || "set"];
	if (row.op === "like" || row.op === "not like") {
		const v = String(row.value);
		return [row.field, row.op, v.includes("%") ? v : `%${v}%`];
	}
	if (kindOf(row.field) === "check") return [row.field, "=", Number(row.value)];
	return [row.field, row.op, row.value];
}

function emitRows() {
	emit("update:modelValue", rows.value.filter(complete).map(applied));
}

function addRow() {
	const field = allFields.value[0]?.fieldname || "name";
	const op = operatorsFor(field)[0].value;
	rows.value.push({ key: nextKey++, field, op, value: kindOf(field) === "check" ? "1" : "" });
}
function removeRow(index) {
	rows.value.splice(index, 1);
	emitRows();
}
function clearRows() {
	rows.value = [];
	addRow();
	emitRows();
}
function setField(row, field) {
	row.field = field;
	row.op = operatorsFor(field)[0].value;
	row.value = kindOf(field) === "check" ? "1" : "";
	emitRows();
}
function setOperator(row, op) {
	const wasRange = row.op === "between";
	row.op = op;
	if (op === "between") row.value = ["", ""];
	else if (op === "is") row.value = "set";
	else if (wasRange || row.value === "set" || row.value === "not set") row.value = "";
	emitRows();
}
function setValue(row, value) {
	row.value = value;
	emitRows();
}
</script>
