<template>
	<div>
		<FormLabel :label="label" :required="required" class="mb-1.5" />
		<div class="flex gap-1.5">
			<div class="w-24 flex-shrink-0">
				<FormControl
					type="select"
					:aria-label="`${label} country code`"
					:options="codeOptions"
					:disabled="disabled"
					:model-value="code"
					@update:model-value="setCode"
				/>
			</div>
			<div class="min-w-0 flex-1">
				<FormControl
					type="tel"
					inputmode="tel"
					:aria-label="label"
					:disabled="disabled"
					:model-value="number"
					@update:model-value="setNumber"
				/>
			</div>
		</div>
	</div>
</template>

<script setup>
import { computed, ref, watch } from "vue";
import { FormControl, FormLabel } from "frappe-ui";

const props = defineProps({
	label: { type: String, default: "" },
	required: { type: Boolean, default: false },
	disabled: { type: Boolean, default: false },
	modelValue: { default: null },
});
const emit = defineEmits(["update:modelValue"]);

// Frappe validates a Phone field with the phonenumbers library and rejects a
// number without a country code, so the value is always sent as desk stores
// it: "+91-9876543210".
const COMMON_CODES = ["+91", "+1", "+44", "+61", "+65", "+971", "+977", "+880", "+94"];
const DEFAULT_CODE = "+91";

function parse(value) {
	const match = /^(\+\d{1,4})-?(.*)$/.exec(String(value || "").trim());
	if (match) return { code: match[1], number: match[2].trim() };
	return { code: DEFAULT_CODE, number: String(value || "").trim() };
}

const code = ref(DEFAULT_CODE);
const number = ref("");
watch(
	() => props.modelValue,
	(value) => {
		const parsed = parse(value);
		code.value = parsed.code;
		number.value = parsed.number;
	},
	{ immediate: true }
);

// A saved number may carry a code that isn't in the short list.
const codeOptions = computed(() =>
	[...new Set([...COMMON_CODES, code.value])].map((c) => ({ label: c, value: c }))
);

function emitValue() {
	const digits = number.value.trim();
	emit("update:modelValue", digits ? `${code.value}-${digits}` : null);
}
function setCode(value) {
	code.value = value || DEFAULT_CODE;
	emitValue();
}
function setNumber(value) {
	number.value = value || "";
	emitValue();
}
</script>
