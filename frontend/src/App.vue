<template>
	<FrappeUIProvider>
		<router-view v-slot="{ Component, route }">
			<!-- A page that fails while it is being set up or drawn would otherwise
      leave a white screen: say so and offer a way out instead. -->
			<div
				v-if="pageError"
				class="flex min-h-screen flex-col items-center justify-center gap-3 p-6 text-center"
			>
				<p class="text-base font-medium text-ink-gray-8">
					This page didn't load properly.
				</p>
				<div class="flex gap-2">
					<Button variant="subtle" @click="goBack">Go back</Button>
					<Button variant="solid" @click="reloadPage">Try again</Button>
				</div>
			</div>
			<!-- DoctypeList/DoctypeForm load their data once at setup, so a change of
      route param alone (another doctype or record, same route record) must
      remount them; other pages keep their instance. The list follows its
      filters in the address by itself, so a filter change keeps it (and its
      open Filter popover). -->
			<component
				:is="Component"
				v-else
				:key="
					route.meta.remountOnParamChange
						? route.meta.keepOnQueryChange
							? route.path
							: route.fullPath
						: route.name
				"
			/>
		</router-view>
		<OfflineSupport />
	</FrappeUIProvider>
</template>

<script setup>
import { onErrorCaptured, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { Button, FrappeUIProvider } from "frappe-ui";
import OfflineSupport from "@/components/OfflineSupport.vue";
import "@/data/session";
import "@/data/theme";
// Loaded on every page, the login page included: it sets the tab title, favicon and default theme.
import "@/data/branding";

// Only failures while a page is set up or drawn blank the screen; a failing
// button click does not. Vue names the step in words in development and as an
// error code in a production build.
const DRAWING = /setup function|render function|mounted hook|runtime-(0|1|bm|m)$/;
const pageError = ref(false);
const route = useRoute();
const router = useRouter();
onErrorCaptured((error, instance, info) => {
	if (DRAWING.test(String(info))) pageError.value = true;
	return true; // still reported by app.config.errorHandler
});
// The next page gets a fresh start.
watch(
	() => route.fullPath,
	() => (pageError.value = false)
);
const goBack = () => (history.length > 1 ? router.back() : router.push({ name: "Home" }));
const reloadPage = () => window.location.reload();
</script>
