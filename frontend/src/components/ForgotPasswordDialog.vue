<template>
	<Dialog
		:model-value="modelValue"
		:options="{ title: 'Reset Password' }"
		@update:model-value="$emit('update:modelValue', $event)"
	>
		<template #body-content>
			<p class="mb-4 text-sm text-gray-500 dark:text-gray-400">
				Enter your email and we'll send you a link to reset your password.
			</p>
			<FormControl
				v-model="form.resetEmail"
				type="text"
				label="Email"
				autocomplete="username"
				required
			/>
			<ErrorMessage class="mt-3" :message="form.resetError.value" />
			<p v-if="form.resetSent.value" class="mt-3 text-sm text-green-600 dark:text-green-400">
				If that email is registered with us, a reset link is on its way. Please check your
				inbox.
			</p>
		</template>
		<template #actions>
			<div class="flex w-full justify-end gap-2">
				<Button icon-left="lucide-x" size="sm" @click="$emit('update:modelValue', false)"
					>Close</Button
				>
				<Button
					icon-left="lucide-send"
					variant="solid"
					class="btn-brand"
					size="sm"
					:loading="form.resetLoading.value"
					@click="form.submitForgotPassword"
				>
					Send reset link
				</Button>
			</div>
		</template>
	</Dialog>
</template>

<script setup>
import { Button, Dialog, ErrorMessage, FormControl } from "frappe-ui";

defineProps({
	modelValue: { type: Boolean, default: false },
	form: { type: Object, required: true },
});
defineEmits(["update:modelValue"]);
</script>
