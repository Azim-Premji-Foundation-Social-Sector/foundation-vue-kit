<template>
	<!-- fixed inset-0 rather than h-screen: 100vh can go stale when the viewport
  changes (DevTools closing, a phone's collapsing URL bar) and leave a band
  below the shell; pinning to the window edges always matches. -->
	<MobileShell v-if="isMobile">
		<slot />
	</MobileShell>
	<div v-else class="fixed inset-0 flex flex-col bg-surface-base text-ink-gray-8">
		<TopNavbar />
		<div class="flex min-h-0 flex-1">
			<!-- Only a module set to "Use Sidebar" has one; everything else is a tile on Home. -->
			<AppSidebar v-if="hasSidebar" :show-header="false" />
			<main class="min-w-0 flex-1 overflow-y-auto bg-page px-5 py-4 sm:px-6">
				<!-- A contained page (the workspace) sits centred at a readable width,
        breadcrumbs included, so both sides keep the same space on wide screens. -->
				<div :class="contained && 'mx-auto w-full max-w-[75rem]'">
					<Breadcrumbs v-if="!isHome" class="mb-2" />
					<slot />
				</div>
			</main>
		</div>
	</div>
</template>

<script setup>
import { computed } from "vue";
import { useRoute } from "vue-router";
import { breakpointsTailwind, useBreakpoints } from "@vueuse/core";
import AppSidebar from "@/components/AppSidebar.vue";
import Breadcrumbs from "@/components/Breadcrumbs.vue";
import TopNavbar from "@/components/TopNavbar.vue";
import MobileShell from "@/components/MobileShell.vue";
import { activeModule } from "@/data/modules";

const props = defineProps({
	noSidebar: { type: Boolean, default: false },
	contained: { type: Boolean, default: false },
});

const route = useRoute();
const isHome = computed(() => route.name === "Home");
const isMobile = useBreakpoints(breakpointsTailwind).smaller("sm");
const hasSidebar = computed(() => !props.noSidebar && !!activeModule.value?.sidebar);
</script>
