<template>
	<div class="flex min-h-screen flex-col bg-white dark:bg-gray-900 lg:flex-row">
		<!-- Left: a flat panel in the site's brand colour with its logo, name and
    login headline (App Setting). -->
		<div
			class="brand-band hidden flex-col justify-between gap-10 p-12 text-white lg:flex lg:w-1/2"
		>
			<div class="login-in flex items-center gap-3" style="--d: 0ms">
				<div
					class="flex h-11 w-11 flex-shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white text-sm font-bold text-brand"
				>
					<img v-if="appLogoLight" :src="appLogoLight" :alt="appName" class="h-full w-full object-contain p-1.5" />
					<template v-else>{{ appInitials }}</template>
				</div>
				<div class="min-w-0">
					<p class="truncate text-base font-semibold leading-tight">{{ appName }}</p>
					<p
						v-if="organisationName !== appName"
						class="truncate text-sm text-white/80"
					>
						{{ organisationName }}
					</p>
				</div>
			</div>

			<div class="login-in max-w-md" style="--d: 80ms">
				<h1 class="text-4xl font-semibold leading-[1.1]">{{ headline }}</h1>
				<p class="mt-4 text-base leading-relaxed text-white/85">{{ description }}</p>
			</div>

			<p class="login-in text-xs text-white/70" style="--d: 160ms">
				&copy; {{ new Date().getFullYear() }} {{ organisationName }}
			</p>
		</div>

		<!-- Phones: a condensed strip in the same colour. -->
		<div class="brand-band login-in flex items-center gap-3 p-5 text-white lg:hidden" style="--d: 0ms">
			<div
				class="flex h-10 w-10 flex-shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white text-sm font-bold text-brand"
			>
				<img v-if="appLogoLight" :src="appLogoLight" :alt="appName" class="h-full w-full object-contain p-1" />
				<template v-else>{{ appInitials }}</template>
			</div>
			<span class="text-lg font-semibold leading-tight">{{ appName }}</span>
		</div>

		<div class="flex flex-1 items-center justify-center px-6 py-10 sm:px-10">
			<div class="login-in w-full max-w-sm" style="--d: 40ms">
				<h2 class="text-2xl font-semibold text-gray-900 dark:text-gray-100">Welcome back</h2>
				<p class="mt-1 text-sm text-gray-500 dark:text-gray-400">Log in to continue.</p>

				<form
					class="login-form mt-6 flex flex-col gap-5 rounded-xl p-0.5 transition-colors"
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
					>
						<template #prefix>
							<LucideIcon name="mail" class="h-4 w-4 text-gray-400" />
						</template>
					</FormControl>
					<div>
						<FormControl
							v-model="form.password.value"
							:type="form.showPassword.value ? 'text' : 'password'"
							label="Password"
							autocomplete="current-password"
							required
						>
							<template #prefix>
								<LucideIcon name="lock" class="h-4 w-4 text-gray-400" />
							</template>
							<template #suffix>
								<Button
									variant="ghost"
									size="sm"
									type="button"
									tabindex="-1"
									:icon="
										form.showPassword.value ? 'lucide-eye-off' : 'lucide-eye'
									"
									@click="form.showPassword.value = !form.showPassword.value"
								/>
							</template>
						</FormControl>
						<Button
							variant="ghost"
							size="sm"
							class="mt-1 !px-0"
							type="button"
							@click="form.openForgotPassword"
						>
							Forgot password?
						</Button>
					</div>
					<ErrorMessage :message="form.loginResource.error" />
					<Button
						icon-left="lucide-log-in"
						variant="solid"
					class="btn-brand"
						size="md"
						type="submit"
						:loading="form.loginResource.loading"
					>
						Log in
					</Button>
				</form>
			</div>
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
	headline: { type: String, default: "Shared Vue 3 + frappe-ui base for Foundation apps." },
	description: {
		type: String,
		default:
			"Build once, reuse the layout and generic record screens across every app on this base.",
	},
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
	animation: login-fade-in 0.6s ease-out var(--d, 0ms) forwards;
}
@keyframes login-fade-in {
	from {
		opacity: 0;
		transform: translateY(10px);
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
	.login-form-shake {
		animation: none;
		opacity: 1;
	}
}
</style>
