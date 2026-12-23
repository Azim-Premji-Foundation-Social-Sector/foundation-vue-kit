<template>
	<Combobox
		v-model:query="query"
		trigger="button"
		:filterable="false"
		:options="options"
		:loading="searching"
		:placeholder="placeholder"
		:model-value="modelValue || null"
		@update:open="onOpen"
		@update:model-value="(value) => emit('update:modelValue', value || '')"
	>
		<template #suffix>
			<button
				v-if="modelValue"
				type="button"
				class="ml-auto flex size-4 shrink-0 items-center justify-center rounded-sm text-ink-gray-4 hover:text-ink-gray-7"
				:aria-label="`Clear ${placeholder}`"
				@click.stop="emit('update:modelValue', '')"
				@pointerdown.stop
			>
				<span class="lucide-x size-3.5" aria-hidden="true" />
			</button>
			<span v-else class="lucide-chevron-down ml-auto size-4 shrink-0 text-ink-gray-4" aria-hidden="true" />
		</template>
	</Combobox>
</template>

<script setup>
import { computed, ref, watch } from "vue";
import { useDebounceFn } from "@vueuse/core";
import { Combobox, call } from "frappe-ui";
import { ensureTitlesForRows, linkTitle } from "@/data/linkTitles";

// A Link field's value in a list filter: Desk shows the linked records to pick
// from, not a text box. Uses Desk's own search (search_link), so only records
// the user may read are offered, with the field's link_filters applied.
const props = defineProps({
	// The linked doctype (the Link field's `options`).
	doctype: { type: String, required: true },
	modelValue: { type: String, default: "" },
	placeholder: { type: String, default: "Select" },
	// The list's doctype and the field, for the field's link_filters.
	referenceDoctype: { type: String, default: null },
	fieldname: { type: String, default: null },
});
const emit = defineEmits(["update:modelValue"]);

const query = ref("");
const results = ref([]);
const searching = ref(false);
let requestId = 0;

async function search() {
	const id = ++requestId;
	searching.value = true;
	try {
		const rows = await call("frappe.desk.search.search_link", {
			doctype: props.doctype,
			txt: query.value,
			page_length: 20,
			reference_doctype: props.referenceDoctype || undefined,
			link_fieldname: props.fieldname || undefined,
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

function onOpen(open) {
	if (!open) return;
	query.value = "";
	search();
}

// The chosen record's title, so the button shows it when it isn't in the
// current results (a filter restored from the URL).
watch(
	() => props.modelValue,
	(value) =>
		value &&
		ensureTitlesForRows([{ v: value }], [{ fieldname: "v", fieldtype: "Link", options: props.doctype }]),
	{ immediate: true }
);

const options = computed(() => {
	// String(): autoincrement names arrive as numbers; the value is a string.
	const opts = results.value.map((r) => ({
		label: String(r.label || r.value),
		value: String(r.value),
	}));
	const current = props.modelValue ? String(props.modelValue) : "";
	if (current && !opts.some((o) => o.value === current)) {
		opts.unshift({ label: String(linkTitle(props.doctype, current)), value: current });
	}
	return opts;
});
</script>
