<template>
	<div>
		<div class="flex items-end gap-1.5">
			<Combobox
				v-model:query="query"
				class="min-w-0 flex-1"
				trigger="button"
				:filterable="false"
				:label="field.label"
				:required="!!field.reqd"
				:options="options"
				:loading="searching"
				:disabled="disabled"
				:placeholder="
					filtersPending ? 'Select a value above first' : `Select ${field.label}`
				"
				:model-value="modelValue ?? null"
				@update:open="onOpen"
				@update:model-value="(value) => emit('update:modelValue', value || null)"
			/>
			<Button
				v-if="linkedRoute"
				variant="ghost"
				icon="lucide-arrow-up-right"
				:tooltip="`Open ${field.label}`"
				:aria-label="`Open ${field.label}`"
				@click="openLinkedRecord"
			/>
		</div>
		<p v-if="field.description" class="mt-1.5 text-p-xs text-ink-gray-5">
			{{ field.description }}
		</p>

		<!-- Quick entry: just the linked doctype's required fields, like desk's
    Quick Entry dialog, so filling this field doesn't mean leaving the form. -->
		<Dialog v-model="showCreateDialog" :title="`New ${field.options}`" size="lg">
			<div class="space-y-4">
				<FormControl
					v-if="isPromptNamed"
					v-model="newRecordName"
					type="text"
					label="Name"
					required
				/>
				<DynamicField
					v-for="createField in createFields"
					:key="createField.fieldname"
					:field="createField"
					:sibling-values="newRecordValues"
					v-model="newRecordValues[createField.fieldname]"
				/>
				<ErrorMessage :message="createError" />
			</div>
			<template #actions>
				<div class="flex justify-end gap-2">
					<Button @click="showCreateDialog = false">Cancel</Button>
					<Button
						variant="solid"
					class="btn-brand"
						icon-left="lucide-plus"
						:loading="creating"
						@click="submitNewRecord"
						>Create</Button
					>
				</div>
			</template>
		</Dialog>
	</div>
</template>

<script setup>
import { computed, reactive, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { useDebounceFn } from "@vueuse/core";
import {
	Button,
	Combobox,
	Dialog,
	ErrorMessage,
	FormControl,
	call,
	toast,
	useCall,
} from "frappe-ui";
import DynamicField from "@/components/DynamicField.vue";
import { ensureTitlesForRows, linkTitle } from "@/data/linkTitles";
import { findModuleByDoctype } from "@/data/modules";
import { isDisplayField } from "@/data/useMeta";
import { mergeFilters, normalizeQuery } from "@/utils/frappeShim";

const props = defineProps({
	field: { type: Object, required: true },
	modelValue: { default: null },
	// Extra filters ANDed into the options query (e.g. District by the chosen
	// State) - {fieldname: value | [operator, value]}.
	filters: { type: Object, default: () => ({}) },
	disabled: { type: Boolean, default: false },
	// The doctype this field sits on: search_link uses it with the fieldname to
	// apply the field's link_filters and any custom search query.
	referenceDoctype: { type: String, default: null },
	// From a Desk form script's set_query: returns a method path or
	// {query, filters} for the search.
	getQuery: { type: Function, default: null },
});
const emit = defineEmits(["update:modelValue"]);

// The linked doctype's meta: its required fields for quick create.
const metaResource = useCall({
	url: `/api/v2/doctype/${props.field.options}/meta`,
	method: "GET",
	cacheKey: `foundation-vue-kit-meta-${props.field.options}`,
});

// A cascading filter (District's state) is empty until the field it depends on
// is filled. Querying without it would list every record instead of none.
const filtersPending = computed(() =>
	Object.values(props.filters).some(
		(v) => v == null || v === "" || (Array.isArray(v) && (v[1] == null || v[1] === ""))
	)
);

// Desk's own Link search (frappe.desk.search.search_link): it searches the
// target's search fields and title, applies permissions and the field's
// link_filters, and returns one page. Real masters can hold thousands of
// records, so nothing is loaded until the list is opened or typed in.
const query = ref("");
const results = ref([]);
const searching = ref(false);
let requestId = 0;

async function search() {
	if (!props.field.options || filtersPending.value) {
		results.value = [];
		return;
	}
	const id = ++requestId;
	searching.value = true;
	try {
		let custom = {};
		try {
			custom = normalizeQuery(props.getQuery?.());
		} catch (e) {
			console.error("[client script] link query", e);
		}
		const rows = await call("frappe.desk.search.search_link", {
			doctype: props.field.options,
			txt: query.value,
			query: custom.query,
			searchfield: custom.searchfield || undefined,
			filters: mergeFilters(props.filters, custom.filters, props.field.options),
			page_length: 20,
			reference_doctype: props.referenceDoctype || undefined,
			link_fieldname: props.field.fieldname,
		});
		// A slower earlier request must not overwrite newer results.
		if (id === requestId) results.value = rows || [];
	} catch {
		if (id === requestId) results.value = [];
	} finally {
		if (id === requestId) searching.value = false;
	}
}

const debouncedSearch = useDebounceFn(search, 250);
watch(query, () => debouncedSearch());
watch(
	() => JSON.stringify(props.filters),
	() => (results.value = [])
);

function onOpen(open) {
	if (!open) return;
	query.value = "";
	search();
}

// The selected record's title, so the button shows it even when it isn't in
// the current search results.
watch(
	() => props.modelValue,
	(value) =>
		value &&
		ensureTitlesForRows(
			[{ v: value }],
			[{ fieldname: "v", fieldtype: "Link", options: props.field.options }]
		),
	{ immediate: true }
);

const createPermissionResource = useCall({
	url: "/api/v2/method/frappe.client.has_permission",
	method: "GET",
	params: { doctype: props.field.options, docname: "", perm_type: "create" },
	immediate: !!props.field.options,
	transform: (data) => data?.has_permission,
});

const options = computed(() => {
	if (filtersPending.value) return [];
	// String(): an autoincrement doctype's names arrive as numbers, while the
	// stored value is always a string - they must match for the label to show.
	const opts = results.value.map((r) => ({
		label: String(r.label || r.value),
		value: String(r.value),
	}));
	const current = props.modelValue == null ? "" : String(props.modelValue);
	if (current && !opts.some((o) => o.value === current)) {
		opts.unshift({ label: String(linkTitle(props.field.options, current)), value: current });
	}
	if (createPermissionResource.data) {
		opts.push({
			type: "custom",
			key: "__create__",
			label: `Create New ${props.field.label}`,
			icon: "lucide-plus",
			onClick: openCreateDialog,
		});
	}
	return opts;
});

// Desk's Link field has an arrow to open the linked record. Here only a doctype
// that has a page of its own (in an App Module Setting) can be opened.
const router = useRouter();
const linkedModuleItem = computed(() => findModuleByDoctype(props.field.options));
const linkedRoute = computed(() =>
	props.modelValue && linkedModuleItem.value ? linkedModuleItem.value.route : null
);

function openLinkedRecord() {
	router.push({
		name: "DoctypeForm",
		params: { doctypeRoute: linkedRoute.value, name: props.modelValue },
	});
}

// --- Quick create -----------------------------------------------------------
const showCreateDialog = ref(false);
const newRecordValues = reactive({});
const newRecordName = ref("");
const creating = ref(false);
const createError = ref(null);

const isPromptNamed = computed(() => metaResource.data?.autoname === "prompt");
const createFields = computed(() =>
	(metaResource.data?.fields || []).filter(
		(f) => f.reqd && isDisplayField(f) && f.fieldtype !== "Table"
	)
);

function openCreateDialog() {
	// A doctype with a page of its own opens its full "new" form instead.
	if (linkedModuleItem.value) {
		router.push({
			name: "DoctypeNew",
			params: { doctypeRoute: linkedModuleItem.value.route },
		});
		return;
	}
	for (const key of Object.keys(newRecordValues)) delete newRecordValues[key];
	newRecordName.value = "";
	createError.value = null;
	showCreateDialog.value = true;
}

async function submitNewRecord() {
	if (isPromptNamed.value && !newRecordName.value.trim()) {
		createError.value = "Name is required.";
		return;
	}
	creating.value = true;
	createError.value = null;
	try {
		const doc = { doctype: props.field.options, ...newRecordValues };
		if (isPromptNamed.value) doc.name = newRecordName.value.trim();
		const created = await call("frappe.client.insert", { doc });
		toast.success(`${props.field.options} created`);
		showCreateDialog.value = false;
		emit("update:modelValue", String(created.name));
	} catch (e) {
		createError.value = e;
	} finally {
		creating.value = false;
	}
}
</script>
