<template>
	<div
		class="flex min-h-screen items-center justify-center bg-gray-50 px-6 py-8 dark:bg-gray-950"
	>
		<div class="login-in w-full max-w-sm" style="--d: 0ms">
			<div class="mb-8 flex flex-col items-center text-center">
				<div
					class="flex h-12 w-12 items-center justify-center rounded-2xl bg-gray-900 text-base font-semibold text-white shadow-sm dark:bg-white dark:text-gray-900"
				>
					<img v-if="appLogoLight" :src="appLogoLight" :alt="appName" class="h-full w-full rounded-[inherit] bg-white object-contain p-1.5" />
					<template v-else>{{ appInitials }}</template>
				</div>
				<h1 class="mt-5 text-xl font-semibold text-gray-900 dark:text-gray-100">
					Sign in to {{ appName }}
				</h1>
				<p class="mt-1.5 text-sm text-gray-500 dark:text-gray-400">{{ headline }}</p>
			</div>

			<form
				class="login-form flex flex-col gap-4 rounded-xl border border-gray-200 bg-white p-6 shadow-sm transition-colors dark:border-gray-800 dark:bg-gray-900"
				:class="shake && 'login-form-shake'"
				@submit.prevent="form.submit"
				@animationend="shake = false"
			>
				<FormControl
					v-model="form.email.value"
					type="text"
					label="Email address"
					autocomplete="username"
					required
				/>
				<FormControl
					v-model="form.password.value"
					:type="form.showPassword.value ? 'text' : 'password'"
					label="Password"
					autocomplete="current-password"
					required
				>
					<template #suffix>
						<Button
							variant="ghost"
							size="sm"
							type="button"
							tabindex="-1"
							:icon="form.showPassword.value ? 'lucide-eye-off' : 'lucide-eye'"
							@click="form.showPassword.value = !form.showPassword.value"
						/>
					</template>
				</FormControl>
				<ErrorMessage :message="form.loginResource.error" />
				<Button
					variant="solid"
					class="btn-brand"
					size="md"
					type="submit"
					:loading="form.loginResource.loading"
					>Continue</Button
				>
				<div class="text-center">
					<Button
						variant="ghost"
						size="sm"
						type="button"
						@click="form.openForgotPassword"
						>Forgot your password?</Button
					>
				</div>
			</form>

			<p
				class="login-fade-in mt-6 text-center text-xs text-gray-400 dark:text-gray-600"
				style="animation-delay: 150ms"
			>
				&copy; {{ new Date().getFullYear() }} {{ organisationName }}
			</p>
		</div>

		<ForgotPasswordDialog v-model="form.showForgotPassword.value" :form="form" />
	</div>
</template>

<script setup>
import { ref, watch } from "vue";
import { Button, ErrorMessage, FormControl } from "frappe-ui";
import ForgotPasswordDialog from "@/components/ForgotPasswordDialog.vue";
import { useLoginForm } from "@/composables/useLoginForm";
import { appInitials, appLogoLight, appName, organisationName } from "@/data/branding";

defineProps({
	headline: { type: String, default: "Welcome back. Enter your details to continue." },
	description: { type: String, default: "" },
});

const form = useLoginForm();
const shake = ref(false);
watch(
	() => form.loginResource.error,
	(error) => {
		if (error) shake.value = true;
	}
);
</script>

<style scoped>
.login-in {
	opacity: 0;
	animation: login-fade-in 0.5s ease-out var(--d, 0ms) forwards;
}
.login-fade-in {
	opacity: 0;
	animation: login-fade-in 0.5s ease-out forwards;
}
@keyframes login-fade-in {
	from {
		opacity: 0;
		transform: translateY(8px);
	}
	to {
		opacity: 1;
		transform: translateY(0);
	}
}

.login-form-shake {
	animation: login-form-shake 0.4s ease-in-out;
}
@keyframes login-form-shake {
	10%,
	90% {
		transform: translateX(-1px);
	}
	20%,
	80% {
		transform: translateX(2px);
	}
	30%,
	50%,
	70% {
		transform: translateX(-4px);
	}
	40%,
	60% {
		transform: translateX(4px);
	}
}

@media (prefers-reduced-motion: reduce) {
	.login-in,
	.login-fade-in,
	.login-form-shake {
		animation: none;
		opacity: 1;
	}
}
</style>
