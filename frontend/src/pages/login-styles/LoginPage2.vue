<template>
	<div
		class="flex h-screen flex-col overflow-y-auto bg-white dark:bg-gray-900 lg:flex-row lg:overflow-hidden"
	>
		<!-- Left: hero panel with brand, headline, an illustrative dashboard
    mockup built from plain CSS/SVG shapes (no fabricated real data), and
    3 feature highlights. Hidden below lg. -->
		<div
			class="relative hidden flex-shrink-0 flex-col overflow-hidden bg-gradient-to-br from-blue-50 via-white to-blue-50 px-10 py-10 dark:from-gray-900 dark:via-gray-900 dark:to-gray-900 lg:flex lg:w-[56%] lg:justify-between lg:px-16 lg:py-12"
		>
			<div class="flex items-center gap-4">
				<div
					class="login-logo-in flex h-12 w-12 items-center justify-center rounded-xl bg-blue-600 text-sm font-semibold text-white"
				>
					<img v-if="appLogoLight" :src="appLogoLight" :alt="appName" class="h-full w-full rounded-[inherit] bg-white object-contain p-1.5" />
					<template v-else>{{ appInitials }}</template>
				</div>
				<span
					class="login-fade-in text-xl font-bold tracking-tight text-gray-900 dark:text-gray-100"
					style="animation-delay: 80ms"
				>
					{{ appName }}
				</span>
			</div>

			<div class="mt-8 flex flex-1 flex-col justify-center">
				<div class="login-fade-in max-w-md" style="animation-delay: 100ms">
					<h1
						class="text-3xl font-bold leading-tight text-gray-900 dark:text-gray-100 sm:text-4xl"
					>
						One base, <span class="text-blue-600 dark:text-blue-400">every app</span>
					</h1>
					<p class="mt-4 text-sm text-gray-600 dark:text-gray-400 sm:text-base">
						{{ headline }}
					</p>
				</div>

				<div
					class="login-mockup login-fade-in relative mt-10 max-w-md"
					style="animation-delay: 220ms"
				>
					<div
						class="overflow-hidden rounded-2xl border border-blue-100 bg-white shadow-xl shadow-blue-600/10 dark:border-gray-800 dark:bg-gray-800"
					>
						<div
							class="flex items-center gap-1.5 border-b border-gray-100 bg-gray-50 px-4 py-2.5 dark:border-gray-700 dark:bg-gray-800/60"
						>
							<span class="h-2.5 w-2.5 rounded-full bg-red-300" />
							<span class="h-2.5 w-2.5 rounded-full bg-amber-300" />
							<span class="h-2.5 w-2.5 rounded-full bg-green-300" />
							<span class="ml-2 text-xs font-medium text-gray-400 dark:text-gray-500"
								>Module Overview</span
							>
						</div>
						<div class="grid grid-cols-5 gap-4 p-5">
							<div
								class="col-span-3 flex items-end justify-between gap-2"
								style="height: 110px"
							>
								<div
									v-for="(bar, i) in mockBars"
									:key="i"
									class="flex h-full flex-1 items-end gap-0.5"
								>
									<span
										class="mock-bar flex-1 rounded-sm bg-blue-600/70"
										:style="{
											height: bar + '%',
											animationDelay: i * 80 + 'ms',
										}"
									/>
								</div>
							</div>
							<div class="col-span-2 flex items-center justify-center">
								<div class="mock-donut h-20 w-20 rounded-full" />
							</div>
						</div>
					</div>
				</div>

				<div class="mt-10 grid max-w-md grid-cols-3 gap-4">
					<div
						v-for="(feature, i) in features"
						:key="feature.title"
						class="login-feature-in flex flex-col gap-2"
						:style="{ animationDelay: 320 + i * 90 + 'ms' }"
					>
						<span
							class="login-feature-icon flex h-9 w-9 items-center justify-center rounded-lg bg-white text-blue-600 shadow-sm transition-all duration-300 dark:bg-gray-800 dark:text-blue-400"
						>
							<LucideIcon :name="feature.icon" class="h-4 w-4" />
						</span>
						<div class="text-xs font-semibold text-gray-800 dark:text-gray-100">
							{{ feature.title }}
						</div>
						<div class="text-xs leading-snug text-gray-500 dark:text-gray-400">
							{{ feature.description }}
						</div>
					</div>
				</div>
			</div>

			<p
				class="login-fade-in mt-8 text-xs text-gray-400 dark:text-gray-500"
				style="animation-delay: 120ms"
			>
				&copy; {{ new Date().getFullYear() }} {{ organisationName }}
			</p>
		</div>

		<!-- Mobile-only brand band. -->
		<div
			class="relative flex flex-shrink-0 flex-col gap-3 overflow-hidden bg-gradient-to-br from-blue-50 via-white to-blue-50 px-6 py-6 dark:from-gray-900 dark:via-gray-900 dark:to-gray-900 lg:hidden"
		>
			<div class="flex items-center gap-3">
				<div
					class="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-600 text-sm font-semibold text-white"
				>
					<img v-if="appLogoLight" :src="appLogoLight" :alt="appName" class="h-full w-full rounded-[inherit] bg-white object-contain p-1.5" />
					<template v-else>{{ appInitials }}</template>
				</div>
				<span class="text-lg font-bold tracking-tight text-gray-900 dark:text-gray-100"
					>{{ appName }}</span
				>
			</div>
			<span class="text-xs font-medium text-gray-500 dark:text-gray-400"
				>Layout &middot; Records &middot; Access</span
			>
		</div>

		<div
			class="flex flex-1 items-center justify-center bg-gradient-to-br from-blue-50 via-white to-blue-50 px-6 py-8 dark:from-gray-900 dark:via-gray-900 dark:to-gray-900 sm:px-8 sm:py-10"
		>
			<div class="login-form-in w-full max-w-sm">
				<span
					class="login-welcome-icon mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-gray-800 dark:text-blue-400"
				>
					<LucideIcon name="log-in" class="h-5 w-5" />
				</span>
				<h1 class="text-xl font-semibold text-gray-900 dark:text-gray-100 sm:text-2xl">
					Welcome back
				</h1>
				<p class="mt-1 text-sm text-gray-500 dark:text-gray-400">
					Sign in to continue to {{ appName }}.
				</p>

				<form
					class="login-form mt-6 flex flex-col gap-5 rounded-2xl border bg-white p-6 shadow-lg shadow-gray-200/60 transition-all duration-300 hover:shadow-xl hover:shadow-blue-600/10 dark:bg-gray-900 dark:shadow-none sm:mt-8 sm:p-7"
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
						variant="solid"
						size="md"
						type="submit"
						:loading="form.loginResource.loading"
						class="btn-brand login-submit-btn !bg-blue-600 hover:!bg-blue-700"
					>
						<span class="flex items-center justify-center gap-1.5">
							Sign In
							<LucideIcon name="arrow-right" class="h-4 w-4" />
						</span>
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
	headline: {
		type: String,
		default: "Plan, build, and ship faster with a shared layout and generic record screens.",
	},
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

const mockBars = [55, 75, 45, 90, 60];
const features = [
	{
		icon: "layout-grid",
		title: "App Layout",
		description: "Sidebar, topbar and page shell, ready to use.",
	},
	{
		icon: "table",
		title: "Generic Records",
		description: "List and form screens driven by doctype metadata.",
	},
	{
		icon: "settings",
		title: "Configurable Nav",
		description: "Modules and sidebar items set from the app itself.",
	},
];
</script>

<style scoped>
.login-fade-in {
	opacity: 0;
	animation: login-fade-in 0.6s ease-out forwards;
}
.login-form-in {
	opacity: 0;
	animation: login-fade-in 0.6s ease-out 0.15s forwards;
}
.login-logo-in {
	opacity: 0;
	animation: login-logo-in 0.5s cubic-bezier(0.34, 1.56, 0.64, 1) forwards;
}
@keyframes login-logo-in {
	from {
		opacity: 0;
		transform: scale(0.8);
	}
	to {
		opacity: 1;
		transform: scale(1);
	}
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

.login-mockup {
	animation: login-fade-in 0.6s ease-out 220ms forwards,
		login-mockup-float 6s ease-in-out 0.8s infinite;
}
@keyframes login-mockup-float {
	0%,
	100% {
		transform: translateY(0);
	}
	50% {
		transform: translateY(-6px);
	}
}

.mock-bar {
	transform-origin: bottom;
	animation: mock-bar-grow 0.7s cubic-bezier(0.22, 1, 0.36, 1) both;
}
@keyframes mock-bar-grow {
	from {
		transform: scaleY(0);
		opacity: 0;
	}
	to {
		transform: scaleY(1);
		opacity: 1;
	}
}

.mock-donut {
	background: conic-gradient(#0284c7 0% 45%, #fb923c 45% 70%, #e2e8f0 70% 100%);
	-webkit-mask: radial-gradient(
		farthest-side,
		transparent calc(100% - 10px),
		#000 calc(100% - 9px)
	);
	mask: radial-gradient(farthest-side, transparent calc(100% - 10px), #000 calc(100% - 9px));
	animation: mock-donut-spin-in 0.8s cubic-bezier(0.22, 1, 0.36, 1) 0.3s both;
}
@keyframes mock-donut-spin-in {
	from {
		transform: rotate(-90deg) scale(0.6);
		opacity: 0;
	}
	to {
		transform: rotate(0deg) scale(1);
		opacity: 1;
	}
}

.login-feature-in {
	opacity: 0;
	animation: login-fade-in 0.5s ease-out forwards;
}
.login-feature-icon:hover {
	transform: translateY(-2px);
	box-shadow: 0 6px 16px -6px rgb(2 132 199 / 0.35);
}

.login-welcome-icon {
	opacity: 0;
	animation: login-logo-in 0.5s cubic-bezier(0.34, 1.56, 0.64, 1) forwards,
		login-welcome-icon-pulse 3s ease-in-out 0.6s infinite;
}
@keyframes login-welcome-icon-pulse {
	0%,
	100% {
		box-shadow: 0 0 0 0 rgba(2, 132, 199, 0.25);
	}
	50% {
		box-shadow: 0 0 0 6px rgba(2, 132, 199, 0);
	}
}

:deep(.login-submit-btn) {
	transition: transform 150ms ease, box-shadow 150ms ease;
}
:deep(.login-submit-btn:hover) {
	transform: translateY(-1px);
	box-shadow: 0 10px 20px -8px rgb(2 132 199 / 0.45);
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
	.login-fade-in,
	.login-form-in,
	.login-logo-in,
	.login-mockup,
	.mock-bar,
	.mock-donut,
	.login-feature-in,
	.login-welcome-icon,
	.login-form-shake {
		animation: none;
		opacity: 1;
	}
	.login-feature-icon:hover,
	:deep(.login-submit-btn:hover) {
		transform: none;
		box-shadow: none;
	}
}
</style>
