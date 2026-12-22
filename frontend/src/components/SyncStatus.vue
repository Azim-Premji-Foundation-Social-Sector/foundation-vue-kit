<template>
	<!-- Offline mode at a glance, in the brand bar on every page: offline, how
	many changes wait to sync, or that something needs the user. Opens the
	Outbox. The bar forces white text on links, so every tone is a dark fill. -->
	<router-link
		v-if="shown"
		:to="{ name: 'Outbox' }"
		class="inline-flex h-7 flex-shrink-0 items-center gap-1.5 rounded-full px-2 text-xs font-medium transition-colors"
		:class="tone"
		:aria-label="label"
		:title="label"
	>
		<LucideIcon :name="icon" class="h-4 w-4 flex-shrink-0" :class="{ 'animate-spin': spinning }" />
		<span v-if="!quiet" class="whitespace-nowrap" :class="{ 'hidden sm:inline': compact }">{{ label }}</span>
	</router-link>
</template>

<script setup>
import { computed } from "vue";
import LucideIcon from "@/components/LucideIcon.vue";
import { offlineState as s } from "@/data/offline/state";
import { offlineEnabled } from "@/data/offline/enabled";

const attention = computed(() => s.errors + s.conflicts);
// With offline mode off, only while changes saved before still wait to sync.
const shown = computed(() => offlineEnabled || s.pending > 0 || attention.value > 0);
const busy = computed(() => s.online && (s.syncing || (s.downloading && !s.ready)));
const spinning = computed(() => busy.value && !attention.value);
// All well: the icon alone.
const quiet = computed(
	() => !attention.value && !s.pending && s.online && s.ready && !s.storageBlocked && !busy.value
);
// On a phone the bar is narrow: only what needs the user keeps its words.
const compact = computed(() => !attention.value && !s.storageBlocked);

const label = computed(() => {
	if (s.storageBlocked) return "Close other tabs of this app";
	if (attention.value) return attention.value === 1 ? "1 needs attention" : `${attention.value} need attention`;
	if (busy.value) return s.ready ? "Syncing…" : "Getting offline data…";
	if (s.pending) return s.pending === 1 ? "1 to sync" : `${s.pending} to sync`;
	if (!s.online) return "Offline";
	if (!s.ready) return "Not ready offline";
	return "Synced";
});

const icon = computed(() => {
	if (attention.value || s.storageBlocked) return "triangle-alert";
	if (busy.value) return "loader-circle";
	if (!s.online || !s.ready) return "cloud-off";
	if (s.pending) return "cloud-upload";
	return "cloud-check";
});

const tone = computed(() => {
	if (attention.value || s.storageBlocked) return "bg-red-700 hover:!bg-red-800";
	if (s.pending) return "bg-amber-700 hover:!bg-amber-800";
	if (!s.online || !s.ready) return "bg-white/15";
	return "";
});
</script>
