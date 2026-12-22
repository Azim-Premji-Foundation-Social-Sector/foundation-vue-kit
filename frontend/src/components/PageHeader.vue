<template>
	<!-- sticky: on a phone the header (and its Save) stays at the top while the
  page scrolls; from sm up it scrolls as usual. The buttons never wrap under the
  title: a long title wraps or truncates on the left instead, so Save stays put. -->
	<div
		class="mb-4 flex items-start justify-between gap-3 border-b border-outline-gray-1 pb-4"
		:class="
			sticky &&
			'sticky top-0 z-20 -mx-4 -mt-4 bg-page px-4 pb-3 pt-3 sm:static sm:mx-0 sm:mt-0 sm:bg-transparent sm:px-0 sm:pb-4 sm:pt-0'
		"
	>
		<div class="min-w-0 flex-1">
			<slot name="title" />
			<p v-if="description" class="mt-0.5 text-sm text-ink-gray-5">{{ description }}</p>
		</div>
		<div class="flex flex-shrink-0 items-center gap-2">
			<slot name="actions" />
		</div>
	</div>
</template>

<script setup>
defineProps({
	description: { type: String, default: "" },
	sticky: { type: Boolean, default: false },
});
</script>
