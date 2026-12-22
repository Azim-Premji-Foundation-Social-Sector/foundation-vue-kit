<template>
	<!-- Nothing to show: registers the offline service worker and tells it, and
	the phone's storage, what the app needs to open without a network. -->
</template>

<script setup>
import { onBeforeUnmount, onMounted, watch } from "vue";
import { toast } from "frappe-ui";
import { modulesResource } from "@/data/modules";
import { settingsEntriesResource } from "@/data/settingsEntries";
import { brandingResource } from "@/data/branding";
import { saveAppRoutes, saveImages } from "@/data/offline/sync";
import { offlineEnabled } from "@/data/offline/enabled";

// The addresses the router opens (/<doctype route>): the service worker opens
// these offline and leaves every other address alone.
watch(
	() => [modulesResource.data, settingsEntriesResource.data],
	([modules, settings]) => {
		if (!modules || !offlineEnabled) return;
		const routes = [
			...modules.flatMap((mod) => (mod.doctypes || []).map((item) => item.route)),
			...(settings || []).map((entry) => entry.route),
		];
		saveAppRoutes(routes);
	},
	{ immediate: true }
);

watch(
	() => brandingResource.data,
	(data) => offlineEnabled && data && saveImages([data.app_logo, data.app_logo_dark, data.favicon]),
	{ immediate: true }
);

let updateTimer = null;
const checkOnReturn = () => document.visibilityState === "visible" && wb?.update().catch(() => {});
let wb = null;

onMounted(async () => {
	// Service workers need a secure page (https, or localhost while developing).
	if (!("serviceWorker" in navigator) || !window.isSecureContext) return;
	if (!offlineEnabled) {
		// Turned off after this device installed it: stop it serving the app.
		const registrations = await navigator.serviceWorker.getRegistrations().catch(() => []);
		for (const reg of registrations) {
			const script = (reg.active || reg.waiting || reg.installing)?.scriptURL || "";
			if (script.endsWith("/kit-sw.js")) reg.unregister().catch(() => {});
		}
		return;
	}
	const { Workbox } = await import("workbox-window");
	// Not virtual:pwa-register: it would register the built file's own address
	// (/assets/...), which may only control pages under /assets/.
	wb = new Workbox("/kit-sw.js", { scope: "/" });

	// A new version takes over straight away: until it does, the phone keeps
	// the old version's offline files and a page reloaded offline could miss
	// screens. Taking over doesn't reload the page (that could lose a form
	// being filled in); the new version shows on the next reload.
	let updateToastShown = false;
	wb.addEventListener("waiting", () => {
		wb.messageSkipWaiting();
		if (updateToastShown) return;
		updateToastShown = true;
		toast.info("A new version is ready. Reload to use it.", {
			duration: Infinity,
			action: { label: "Reload", onClick: () => window.location.reload() },
		});
	});
	wb.addEventListener("installed", (event) => {
		if (!event.isUpdate && !event.isExternal) toast.success("The app is ready to work offline.");
	});

	// A phone can keep the app open for days: look for a new version now and
	// then, and when the user comes back to it.
	updateTimer = setInterval(() => wb.update().catch(() => {}), 30 * 60 * 1000);
	document.addEventListener("visibilitychange", checkOnReturn);

	try {
		await wb.register();
		// The app's addresses, again for a service worker that just started.
		if (modulesResource.data) {
			const routes = [
				...modulesResource.data.flatMap((mod) => (mod.doctypes || []).map((item) => item.route)),
				...(settingsEntriesResource.data || []).map((entry) => entry.route),
			];
			saveAppRoutes(routes);
		}
	} catch (error) {
		// The app still works online exactly as before; offline use comes once a
		// later visit registers it.
		console.error("Service worker registration failed", error);
	}
});

onBeforeUnmount(() => {
	clearInterval(updateTimer);
	document.removeEventListener("visibilitychange", checkOnReturn);
});
</script>
