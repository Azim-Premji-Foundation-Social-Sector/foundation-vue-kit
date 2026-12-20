<template>
	<!-- One Home tile: a tinted rounded-3 icon over its label. A link when it has `to`, else a button. -->
	<component
		:is="to ? 'router-link' : 'button'"
		v-bind="to ? { to } : { type: 'button' }"
		class="group flex flex-col items-center gap-1.5 rounded-xl px-1 py-2 text-center transition-colors duration-150 hover:bg-surface-gray-2"
	>
		<span
			class="flex h-12 w-12 items-center justify-center rounded-2xl transition-transform duration-150 ease-out group-hover:-translate-y-0.5 group-active:scale-95 motion-reduce:transform-none motion-reduce:transition-none sm:h-16 sm:w-16"
			:class="tint"
		>
			<img v-if="image" :src="image" alt="" class="h-full w-full rounded-2xl object-cover" />
			<LucideIcon v-else :name="icon" :fallback="fallbackIcon" class="h-6 w-6 sm:h-7 sm:w-7" />
		</span>
		<span class="line-clamp-2 text-xs font-medium leading-tight text-ink-gray-8 sm:text-sm">{{
			label
		}}</span>
	</component>
</template>

<script setup>
import LucideIcon from "@/components/LucideIcon.vue";

defineProps({
	icon: { type: String, default: "file-text" },
	image: { type: String, default: "" },
	fallbackIcon: { type: String, default: "layout-dashboard" },
	label: { type: String, required: true },
	to: { type: [Object, String], default: null },
	tint: { type: String, default: "" },
});
</script>
