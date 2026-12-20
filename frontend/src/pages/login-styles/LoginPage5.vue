<template>
	<div class="flex h-screen flex-col bg-white dark:bg-gray-900 lg:flex-row">
		<div
			class="relative flex flex-shrink-0 flex-col justify-between overflow-hidden bg-gradient-to-br from-green-700 to-teal-800 p-6 text-white sm:p-8 lg:w-1/2 lg:justify-between lg:p-12"
		>
			<div class="flex items-center gap-3">
				<div
					class="login-logo flex h-16 w-16 flex-shrink-0 items-center justify-center rounded-2xl bg-white/10 text-2xl font-semibold drop-shadow-lg sm:h-20 sm:w-20 sm:text-3xl lg:h-24 lg:w-24"
				>
					<img v-if="appLogoLight" :src="appLogoLight" :alt="appName" class="h-full w-full rounded-[inherit] bg-white object-contain p-1.5" />
					<template v-else>{{ appInitials }}</template>
				</div>
				<span class="login-rise text-xl font-semibold lg:text-2xl" style="--d: 0.25s"
					>{{ appName }}</span
				>
			</div>

			<div class="login-rise mt-6 max-w-sm lg:mt-0" style="--d: 0.4s">
				<h2 class="text-xl font-semibold leading-tight sm:text-2xl lg:text-3xl">
					{{ headline }}
				</h2>
				<p class="mt-2 hidden text-sm text-white/70 sm:block lg:mt-4">{{ description }}</p>

				<div class="login-rise mt-8 grid max-w-sm grid-cols-3 gap-3" style="--d: 0.55s">
					<div
						v-for="stat in stats"
						:key="stat.label"
						class="rounded-xl bg-white/10 p-3 text-center backdrop-blur-sm"
					>
						<div class="text-lg font-semibold">{{ stat.value }}</div>
						<div class="mt-0.5 text-[0.65rem] uppercase tracking-wide text-white/60">
							{{ stat.label }}
						</div>
					</div>
				</div>
			</div>

			<p
				class="login-rise mt-6 hidden text-xs text-white/40 lg:mt-0 lg:block"
				style="--d: 0.7s"
			>
				&copy; {{ new Date().getFullYear() }} {{ organisationName }}
			</p>

			<div
				class="login-drift pointer-events-none absolute -right-20 -top-20 h-56 w-56 rounded-full bg-white/5 lg:-right-24 lg:-top-24 lg:h-72 lg:w-72"
			/>
			<div
				class="login-drift login-drift-alt pointer-events-none absolute -bottom-24 -left-12 h-64 w-64 rounded-full bg-white/5 lg:-bottom-32 lg:-left-16 lg:h-80 lg:w-80"
			/>
		</div>

		<div
			class="flex flex-1 items-center justify-center overflow-y-auto bg-gray-50 px-6 py-8 dark:bg-gray-950 sm:px-8"
		>
			<div class="w-full max-w-sm">
				<h1
					class="login-rise text-xl font-semibold text-gray-900 dark:text-gray-100 sm:text-2xl"
					style="--d: 0.15s"
				>
					Welcome back
				</h1>
				<p
					class="login-rise mt-1 text-sm text-gray-500 dark:text-gray-400"
					style="--d: 0.25s"
				>
					Log in to continue to your dashboard.
				</p>

				<form
					style="--d: 0.35s"
					class="login-rise login-form mt-6 flex flex-col gap-5 rounded-2xl border bg-white p-6 shadow-lg shadow-gray-200/60 transition-colors dark:bg-gray-900 dark:shadow-none sm:mt-8 sm:p-7"
					:class="[
						shake && 'login-form-shake',
						form.loginResource.error
							? 'border-red-300 dark:border-red-800'
							: 'border-gray-200 dark:border-gray-800',
					]"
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
					<div>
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
						size="lg"
						type="submit"
						:loading="form.loginResource.loading"
						class="btn-brand login-submit-btn !bg-green-700 hover:!bg-green-800"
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
import ForgotPasswordDialog from "@/components/ForgotPasswordDialog.vue";
import { useLoginForm } from "@/composables/useLoginForm";
import { appInitials, appLogoLight, appName, organisationName } from "@/data/branding";

defineProps({
	headline: { type: String, default: "A shared base for every Foundation app." },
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

const stats = [
	{ value: "1", label: "Shared Layout" },
	{ value: "∞", label: "Doctypes" },
	{ value: "0", label: "Setup" },
];
</script>

<style scoped>
.login-rise {
	opacity: 0;
	animation: login-rise 0.6s cubic-bezier(0.22, 1, 0.36, 1) var(--d, 0s) forwards;
}
@keyframes login-rise {
	from {
		opacity: 0;
		transform: translateY(14px);
	}
	to {
		opacity: 1;
		transform: translateY(0);
	}
}

.login-logo {
	animation: login-pop 0.8s cubic-bezier(0.34, 1.56, 0.64, 1) both,
		login-float 6s ease-in-out 0.8s infinite;
}
@keyframes login-pop {
	from {
		opacity: 0;
		transform: scale(0.7) rotate(-6deg);
	}
	to {
		opacity: 1;
		transform: scale(1) rotate(0);
	}
}
@keyframes login-float {
	0%,
	100% {
		transform: translateY(0);
	}
	50% {
		transform: translateY(-8px);
	}
}

.login-drift {
	animation: login-drift 14s ease-in-out infinite alternate;
}
.login-drift-alt {
	animation-duration: 18s;
	animation-direction: alternate-reverse;
}
@keyframes login-drift {
	from {
		transform: translate(0, 0) scale(1);
	}
	to {
		transform: translate(18px, 14px) scale(1.12);
	}
}

:deep(.login-submit-btn) {
	transition: transform 150ms ease, box-shadow 150ms ease;
}
:deep(.login-submit-btn:hover) {
	transform: translateY(-1px);
	box-shadow: 0 10px 20px -8px rgb(4 120 87 / 0.45);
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
	.login-rise,
	.login-logo,
	.login-drift,
	.login-form-shake {
		animation: none;
		opacity: 1;
		transform: none;
	}
	:deep(.login-submit-btn:hover) {
		transform: none;
		box-shadow: none;
	}
}
</style>
