<template>
	<div
		class="fixed inset-0 flex flex-col bg-surface-base pt-[env(safe-area-inset-top)] text-ink-gray-8"
	>
		<div class="brand-bar flex flex-shrink-0 items-center gap-1 px-3 py-2">
			<Button
				variant="ghost"
				icon="lucide-menu"
				aria-label="Open menu"
				@click="showMobileMenu = true"
			/>
			<!-- Back on every page but Home; on Home the logo stands in. -->
			<Button
				v-if="canGoBack"
				variant="ghost"
				icon="lucide-arrow-left"
				aria-label="Back"
				@click="goBack"
			/>
			<img
				v-else-if="appLogo"
				:src="appLogo"
				class="h-7 w-7 flex-shrink-0 rounded-lg object-cover"
				alt=""
			/>
			<h1 class="ml-1 min-w-0 flex-1 truncate text-base font-semibold text-white">
				{{ canGoBack ? pageTitle : appName }}
			</h1>
			<SyncStatus />
			<AwesomeBar />
			<NewDocMenu />
			<Button
				variant="ghost"
				:icon="currentTheme === 'dark' ? 'lucide-moon' : 'lucide-sun'"
				aria-label="Switch theme"
				@click="toggleTheme"
			/>
			<ProfileMenu />
		</div>

		<main class="flex-1 overflow-y-auto bg-page px-4 py-4">
			<slot />
		</main>

		<!-- Navigation drawer: the same sidebar as on desktop, full width. -->
		<Transition name="drawer-fade">
			<div
				v-if="showMobileMenu"
				class="fixed inset-0 z-40 bg-black/40"
				@click.self="showMobileMenu = false"
			>
				<div class="flex h-full w-72 max-w-[85vw] flex-col bg-surface-sidebar shadow-xl">
					<AppSidebar embedded />
				</div>
			</div>
		</Transition>
	</div>
</template>

<script setup>
import { computed, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { Button } from "frappe-ui";
import AppSidebar from "@/components/AppSidebar.vue";
import AwesomeBar from "@/components/AwesomeBar.vue";
import SyncStatus from "@/components/SyncStatus.vue";
import NewDocMenu from "@/components/NewDocMenu.vue";
import ProfileMenu from "@/components/ProfileMenu.vue";
import { appLogo, appName } from "@/data/branding";
import { showMobileMenu } from "@/data/mobileMenu";
import { currentTheme, toggleTheme } from "@/data/theme";
import { pageTitle } from "@/data/pageTitle";

const route = useRoute();
const router = useRouter();
const canGoBack = computed(() => route.name !== "Home");

// Picking a link in the drawer navigates; close the drawer when that happens.
watch(
	() => route.fullPath,
	() => (showMobileMenu.value = false)
);

// One step back through the app's own history; a page opened directly (a
// link, a bookmark) has none, so go Home instead of leaving the app.
function goBack() {
	if (window.history.state?.back) router.back();
	else router.push({ name: "Home" });
}
</script>

<style scoped>
.drawer-fade-enter-active,
.drawer-fade-leave-active {
	transition: opacity 0.2s ease;
}
.drawer-fade-enter-from,
.drawer-fade-leave-to {
	opacity: 0;
}
</style>
