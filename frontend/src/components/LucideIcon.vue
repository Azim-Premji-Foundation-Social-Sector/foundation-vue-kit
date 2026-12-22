<template>
	<!-- Sized by the caller's classes (h-4 w-4 ...), which Vue merges onto this root. -->
	<svg v-if="ready" viewBox="0 0 24 24" class="lucide-icon" aria-hidden="true">
		<use :href="`#${resolvedName}`" />
	</svg>
</template>

<script setup>
import { computed, onMounted, ref } from "vue";
import { deskSymbolId, ensureLucideSpriteLoaded, hasLucideSymbol } from "@/data/lucideSprite";

// Renders a Lucide icon by name (e.g. "house", or "lucide-house") from the
// runtime-loaded sprite - see data/lucideSprite.js. A name Lucide doesn't have
// is looked up in Desk's own icon sets (picked in Desk, e.g. "assign"), and only
// then renders `fallback`, else a dashboard icon.
const props = defineProps({
	name: { type: String, required: true },
	fallback: { type: String, default: "circle" },
});

const ready = ref(false);
onMounted(async () => {
	await ensureLucideSpriteLoaded();
	ready.value = true;
});

const resolvedName = computed(() => {
	const name = (props.name || "").replace(/^lucide-/, "");
	if (!ready.value || hasLucideSymbol(name)) return name;
	const desk = deskSymbolId(name);
	if (desk) return desk;
	const fallback = (props.fallback || "").replace(/^lucide-/, "");
	return hasLucideSymbol(fallback) ? fallback : "layout-dashboard";
});
</script>

<style scoped>
.lucide-icon {
	/* Desk's icons colour their filled parts with these. */
	--icon-stroke: currentColor;
	--icon-fill: none;
	fill: none;
	stroke: currentColor;
	stroke-width: 1.5;
	stroke-linecap: round;
	stroke-linejoin: round;
}
</style>
