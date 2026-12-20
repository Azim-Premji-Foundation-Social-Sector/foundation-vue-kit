<template>
	<div>
		<FormLabel :label="label" :required="required" class="mb-1.5" />
		<div class="flex items-center gap-0.5" role="group" :aria-label="label">
			<button
				v-for="star in stars"
				:key="star"
				type="button"
				class="rounded-3 p-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-gray-3 disabled:cursor-default"
				:class="star <= selected ? 'text-amber-500' : 'text-ink-gray-3 hover:text-ink-gray-5'"
				:disabled="disabled"
				:aria-label="`${star} of ${stars}`"
				:aria-pressed="star <= selected"
				@click="pick(star)"
			>
				<svg
					width="22"
					height="22"
					viewBox="0 0 24 24"
					:fill="star <= selected ? 'currentColor' : 'none'"
					stroke="currentColor"
					stroke-width="1.8"
					stroke-linejoin="round"
					aria-hidden="true"
				>
					<path
						d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"
					/>
				</svg>
			</button>
		</div>
	</div>
</template>

<script setup>
import { computed } from "vue";
import { FormLabel } from "frappe-ui";

const props = defineProps({
	label: { type: String, default: "" },
	required: { type: Boolean, default: false },
	disabled: { type: Boolean, default: false },
	// The Rating field's `options` is its number of stars (5 when unset).
	options: { type: [String, Number], default: null },
	modelValue: { default: null },
});
const emit = defineEmits(["update:modelValue"]);

// Frappe stores a rating as a fraction from 0 to 1, not as a star count, so
// 4 of 5 stars is saved as 0.8.
const stars = computed(() => parseInt(props.options, 10) || 5);
const selected = computed(() => Math.round((Number(props.modelValue) || 0) * stars.value));

// Clicking the current rating again clears it, as in desk.
function pick(star) {
	emit("update:modelValue", star === selected.value ? 0 : star / stars.value);
}
</script>
