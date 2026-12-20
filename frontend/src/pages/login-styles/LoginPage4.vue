<template>
	<div class="flex min-h-screen items-center justify-center bg-gray-950 px-6 py-8">
		<div class="login-in w-full max-w-sm" style="--d: 0ms">
			<div class="mb-8 flex flex-col items-center text-center">
				<div
					class="flex h-12 w-12 items-center justify-center rounded-full border border-white/15 text-base font-semibold text-white"
				>
					<img v-if="appLogoLight" :src="appLogoLight" :alt="appName" class="h-full w-full rounded-[inherit] bg-white object-contain p-1.5" />
					<template v-else>{{ appInitials }}</template>
				</div>
				<h1 class="mt-5 text-xl font-semibold text-white">Welcome back</h1>
				<p class="mt-1.5 text-sm text-white/50">{{ headline }}</p>
			</div>

			<form
				class="login-form flex flex-col gap-4 rounded-xl border border-white/10 bg-white/[0.03] p-6 transition-colors"
				:class="shake && 'login-form-shake'"
				@submit.prevent="form.submit"
				@animationend="shake = false"
			>
				<FormControl
					v-model="form.email.value"
					type="text"
					label="Email"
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
					size="md"
					type="submit"
					:loading="form.loginResource.loading"
					class="btn-brand login-submit-btn"
				>
					Log in
				</Button>
				<Button
					variant="ghost"
					size="sm"
					type="button"
					class="!text-white/60"
					@click="form.openForgotPassword"
				>
					Forgot password?
				</Button>
			</form>

			<div class="login-fade-in mt-6 flex items-center gap-3" style="animation-delay: 120ms">
				<span class="h-px flex-1 bg-white/10" />
				<span class="text-xs text-white/40">or continue with</span>
				<span class="h-px flex-1 bg-white/10" />
			</div>

			<div
				class="login-fade-in mt-4 grid grid-cols-2 gap-2.5"
				style="animation-delay: 160ms"
			>
				<button
					type="button"
					class="login-sso-btn flex items-center justify-center gap-2 rounded-lg border border-white/10 bg-white/[0.03] px-4 py-2.5 text-sm font-medium text-white/80 transition hover:border-white/20 hover:bg-white/[0.06]"
				>
					<LucideIcon name="github" class="h-4 w-4" />
					GitHub
				</button>
				<button
					type="button"
					class="login-sso-btn flex items-center justify-center gap-2 rounded-lg border border-white/10 bg-white/[0.03] px-4 py-2.5 text-sm font-medium text-white/80 transition hover:border-white/20 hover:bg-white/[0.06]"
				>
					<LucideIcon name="chrome" class="h-4 w-4" />
					Google
				</button>
			</div>

			<p
				class="login-fade-in mt-6 text-center text-xs text-white/30"
				style="animation-delay: 200ms"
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
import LucideIcon from "@/components/LucideIcon.vue";
import ForgotPasswordDialog from "@/components/ForgotPasswordDialog.vue";
import { useLoginForm } from "@/composables/useLoginForm";
import { appInitials, appLogoLight, appName, organisationName } from "@/data/branding";

defineProps({
	headline: { type: String, default: "Log in to continue." },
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

.login-sso-btn {
	transition: transform 150ms ease, border-color 150ms ease, background-color 150ms ease;
}
.login-sso-btn:hover {
	transform: translateY(-1px);
}

:deep(.login-submit-btn:hover) {
	transform: translateY(-1px);
}
:deep(.login-submit-btn) {
	transition: transform 150ms ease;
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
	.login-sso-btn:hover,
	:deep(.login-submit-btn:hover) {
		transform: none;
	}
}
</style>
