<template>
	<Dialog v-model="open" size="lg">
		<template #title>
			<h3 class="text-lg font-semibold text-ink-gray-9">Add card</h3>
		</template>
		<template #default>
			<form id="add-number-card" class="space-y-4" @submit.prevent="submit">
				<FormControl v-model="form.label" type="text" label="Label" required />
				<div class="grid gap-4 sm:grid-cols-2">
					<FormControl
						v-model="form.document_type"
						type="select"
						label="DocType"
						placeholder="Choose a DocType"
						:options="doctypeOptions"
						required
					/>
					<FormControl
						v-model="form.function"
						type="select"
						label="Show"
						:options="FUNCTIONS"
					/>
				</div>
				<FormControl
					v-if="form.function !== 'Count'"
					v-model="form.aggregate_field"
					type="select"
					:label="`${form.function} of`"
					placeholder="Choose a number field"
					:options="numberFieldOptions"
					required
				/>

				<div>
					<p class="mb-1.5 text-xs text-ink-gray-5">Count only records where</p>
					<div v-for="(row, index) in form.filters" :key="row.key" class="mb-2 flex items-center gap-2">
						<FormControl
							v-model="row.field"
							class="min-w-0 flex-1"
							type="select"
							placeholder="Field"
							:aria-label="`Filter ${index + 1} field`"
							:options="filterFieldOptions"
						/>
						<FormControl
							v-model="row.operator"
							class="w-28"
							type="select"
							:aria-label="`Filter ${index + 1} condition`"
							:options="OPERATORS"
						/>
						<FormControl
							v-if="row.operator === 'is'"
							v-model="row.value"
							class="min-w-0 flex-1"
							type="select"
							:aria-label="`Filter ${index + 1} value`"
							:options="[
								{ label: 'Set', value: 'set' },
								{ label: 'Not set', value: 'not set' },
							]"
						/>
						<FormControl
							v-else
							v-model="row.value"
							class="min-w-0 flex-1"
							type="text"
							placeholder="Value"
							:aria-label="`Filter ${index + 1} value`"
						/>
						<Button
							variant="ghost"
							icon="lucide-x"
							:aria-label="`Remove filter ${index + 1}`"
							@click="form.filters.splice(index, 1)"
						/>
					</div>
					<Button variant="subtle" icon-left="lucide-plus" :disabled="!form.document_type" @click="addFilter">
						Add filter
					</Button>
				</div>

				<div>
					<p class="mb-1.5 text-xs text-ink-gray-5">Colour</p>
					<div class="flex flex-wrap gap-2">
						<button
							v-for="color in COLORS"
							:key="color.value || 'none'"
							type="button"
							class="flex h-7 w-7 items-center justify-center rounded-md border border-outline-gray-2 outline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-gray-900"
							:class="form.color === color.value && 'ring-2 ring-gray-900 ring-offset-2'"
							:style="color.value ? { backgroundColor: color.value, borderColor: color.value } : {}"
							:title="color.name"
							:aria-label="color.name"
							:aria-pressed="form.color === color.value"
							@click="form.color = color.value"
						>
							<span v-if="!color.value" class="lucide-ban size-3.5 text-ink-gray-4" aria-hidden="true" />
						</button>
					</div>
				</div>

				<ErrorMessage :message="error" />
			</form>
		</template>
		<template #actions>
			<div class="flex justify-end gap-2">
				<Button @click="open = false">Cancel</Button>
				<Button
					variant="solid"
					class="btn-brand"
					:loading="saving"
					@click="submit"
				>
					Add card
				</Button>
			</div>
		</template>
	</Dialog>
</template>

<script setup>
import { computed, reactive, ref, watch } from "vue";
import { Button, Dialog, ErrorMessage, FormControl, call, toast } from "frappe-ui";
import { loadDoctypeMeta } from "@/data/doctypeMeta";

const props = defineProps({
	module: { type: Object, required: true },
	workspace: { type: String, required: true },
});
const emit = defineEmits(["added"]);
const open = defineModel({ type: Boolean, default: false });

const FUNCTIONS = ["Count", "Sum", "Average", "Minimum", "Maximum"];
const OPERATORS = [
	{ label: "equals", value: "=" },
	{ label: "not equals", value: "!=" },
	{ label: "like", value: "like" },
	{ label: ">", value: ">" },
	{ label: "<", value: "<" },
	{ label: ">=", value: ">=" },
	{ label: "<=", value: "<=" },
	{ label: "is", value: "is" },
];
const COLORS = [
	{ name: "No colour", value: "" },
	{ name: "Blue", value: "#1e4f9c" },
	{ name: "Teal", value: "#0f6e66" },
	{ name: "Green", value: "#2f6b3a" },
	{ name: "Amber", value: "#8a5a00" },
	{ name: "Red", value: "#b23b1e" },
	{ name: "Plum", value: "#7a2e6b" },
];
const NUMBER_TYPES = new Set(["Int", "Float", "Currency", "Percent", "Duration"]);
const LAYOUT_TYPES = new Set([
	"Section Break",
	"Column Break",
	"Tab Break",
	"HTML",
	"Button",
	"Table",
	"Table MultiSelect",
	"Fold",
	"Heading",
	"Image",
]);

function blankForm() {
	return { label: "", document_type: "", function: "Count", aggregate_field: "", color: "", filters: [] };
}
const form = reactive(blankForm());
const meta = ref(null);
const saving = ref(false);
const error = ref(null);

watch(open, (value) => {
	if (value) {
		Object.assign(form, blankForm());
		meta.value = null;
		error.value = null;
	}
});

// The module's own DocTypes: a card on one of them can open its list here.
const doctypeOptions = computed(() => {
	const seen = new Set();
	return (props.module.doctypes || [])
		.filter((d) => !seen.has(d.doctype_name) && seen.add(d.doctype_name))
		.map((d) => ({ label: d.label || d.doctype_name, value: d.doctype_name }));
});

watch(
	() => form.document_type,
	async (doctype) => {
		form.aggregate_field = "";
		form.filters = [];
		meta.value = null;
		if (!doctype) return;
		const loaded = await loadDoctypeMeta(doctype);
		if (form.document_type === doctype) meta.value = loaded;
	}
);

const metaFields = computed(() => (meta.value?.fields || []).filter((f) => !LAYOUT_TYPES.has(f.fieldtype)));
const numberFieldOptions = computed(() =>
	metaFields.value
		.filter((f) => NUMBER_TYPES.has(f.fieldtype))
		.map((f) => ({ label: f.label || f.fieldname, value: f.fieldname }))
);
const filterFieldOptions = computed(() => [
	...metaFields.value.map((f) => ({ label: f.label || f.fieldname, value: f.fieldname })),
	{ label: "Created On", value: "creation" },
	{ label: "Created By", value: "owner" },
]);

let filterKey = 0;
function addFilter() {
	form.filters.push({ key: ++filterKey, field: "", operator: "=", value: "" });
}

async function submit() {
	if (saving.value) return;
	saving.value = true;
	error.value = null;
	try {
		const filters = form.filters
			.filter((row) => row.field)
			.map((row) => [row.field, row.operator, row.operator === "is" ? row.value || "set" : row.value]);
		await call("foundation_vue_kit.api.add_number_card", {
			module: props.module.name,
			workspace: props.workspace,
			label: form.label,
			document_type: form.document_type,
			function: form.function,
			aggregate_field: form.function === "Count" ? null : form.aggregate_field,
			filters: JSON.stringify(filters),
			color: form.color || null,
		});
		toast.success(`Card "${form.label.trim()}" added`);
		open.value = false;
		emit("added");
	} catch (e) {
		error.value = e;
	} finally {
		saving.value = false;
	}
}
</script>
