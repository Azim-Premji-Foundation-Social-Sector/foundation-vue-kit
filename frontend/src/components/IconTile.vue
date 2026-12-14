<template>
	<!-- A desktop-style icon card: tinted rounded icon over its label. A link when it has `to`, else a button. -->
	<component
		:is="external ? 'a' : to ? 'router-link' : 'button'"
		v-bind="external ? { href: to } : to ? { to } : { type: 'button' }"
		class="icon-tile group flex flex-col items-center gap-3 rounded-2xl border border-transparent bg-surface-base px-3 pb-4 pt-5 text-center outline-none focus-visible:ring-2 focus-visible:ring-outline-gray-4 active:scale-[0.98] motion-reduce:transform-none motion-reduce:transition-none"
	>
		<span
			class="flex h-14 w-14 items-center justify-center rounded-2xl sm:h-16 sm:w-16"
			:class="tint"
		>
			<LucideIcon :name="icon" class="h-7 w-7 sm:h-8 sm:w-8 [stroke-width:1.75]" />
		</span>
		<span class="line-clamp-2 text-sm font-medium leading-snug text-ink-gray-8">{{
			label
		}}</span>
		<span v-if="hint" class="-mt-2 text-xs text-ink-gray-5">{{ hint }}</span>
	</component>
</template>

<script setup>
import { computed } from "vue";
import LucideIcon from "@/components/LucideIcon.vue";
import { isDeskPath } from "@/data/modules";

const props = defineProps({
	icon: { type: String, default: "file-text" },
	label: { type: String, required: true },
	hint: { type: String, default: "" },
	to: { type: [Object, String], default: null },
	tint: { type: String, default: "" },
});
const external = computed(() => isDeskPath(props.to));
</script>

<style scoped>
/* Depth from a layered shadow ring instead of a border; the transparent border keeps an edge in forced-colors mode. */
.icon-tile {
	-webkit-tap-highlight-color: transparent;
	transition: transform 150ms ease-out, box-shadow 150ms ease-out;
	box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.08), 0 1px 2px rgba(0, 0, 0, 0.06);
}
:global([data-theme="dark"]) .icon-tile {
	box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.1), 0 1px 2px rgba(0, 0, 0, 0.4);
}
/* Hover only where a real hover pointer exists, so touch taps do not leave a stuck state. */
@media (hover: hover) {
	.icon-tile:hover {
		transform: translateY(-2px);
		box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.12), 0 2px 4px rgba(0, 0, 0, 0.06),
			0 10px 24px rgba(0, 0, 0, 0.1);
	}
	:global([data-theme="dark"]) .icon-tile:hover {
		box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.2), 0 10px 24px rgba(0, 0, 0, 0.5);
	}
}
@media (prefers-reduced-motion: reduce) {
	.icon-tile,
	.icon-tile:hover {
		transform: none;
		transition: none;
	}
}
</style>
