<template>
	<div class="space-y-4">
		<!-- Each section is a white card on the page, so a long form reads in parts. -->
		<div
			v-for="section in sections"
			v-show="isSectionVisible(section)"
			:key="section.id"
			class="rounded-xl border border-outline-gray-1 bg-surface-base p-4 shadow-sm sm:p-5"
		>
			<h3
				v-if="section.label"
				class="border-b border-brand-tint-strong pb-2 text-base font-semibold text-brand"
				:class="section.description ? 'mb-1' : 'mb-3'"
			>
				{{ section.label }}
			</h3>
			<p v-if="section.description" class="mb-3 text-p-xs text-ink-gray-5">
				{{ section.description }}
			</p>
			<!-- Columns as declared by the doctype's Column Breaks; fields fill each
      column top to bottom in field_order, as in desk. -->
			<div class="flex flex-col gap-4 sm:flex-row sm:gap-6">
				<div
					v-for="(column, cIdx) in section.columns"
					:key="cIdx"
					class="flex min-w-0 flex-1 basis-0 flex-col gap-4"
				>
					<div
						v-for="field in column"
						:key="field.fieldname"
						:data-fieldname="field.fieldname"
						class="scroll-mt-24"
					>
						<DynamicField
							:field="field"
							:doctype="doctype"
							:docname="isNew ? null : name"
							:sibling-values="values"
							:model-value="values[field.fieldname]"
							@update:model-value="values[field.fieldname] = $event"
						/>
					</div>
				</div>
			</div>
		</div>
	</div>
</template>

<script setup>
import DynamicField from "@/components/DynamicField.vue";
import { evaluateDependsOn } from "@/utils/dependsOn";

// One tab's sections (see useFormTabs), rendered with their columns.
const props = defineProps({
	sections: { type: Array, required: true },
	doctype: { type: String, required: true },
	name: { type: String, default: null },
	isNew: { type: Boolean, default: false },
	values: { type: Object, required: true },
});

// A Section Break's own depends_on hides the whole section.
function isSectionVisible(section) {
	return evaluateDependsOn(section.dependsOn, props.values);
}
</script>
