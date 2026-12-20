<template>
	<!-- Desk's Connections: linked DocTypes in their groups, each with its count.
  The count opens the list of those records; + starts one linked to this record. -->
	<div class="grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
		<section v-for="group in groups" :key="group.label">
			<h3 v-if="group.label" class="mb-2 text-sm font-semibold text-ink-gray-9">{{ group.label }}</h3>
			<ul class="space-y-1.5">
				<li v-for="item in group.items" :key="item.doctype" class="flex items-center gap-1.5">
					<router-link
						v-if="routeOf(item.doctype)"
						:to="listRoute(item)"
						class="flex h-8 min-w-0 flex-1 items-center gap-2 rounded-md bg-surface-gray-2 px-2.5 text-base text-ink-gray-8 hover:bg-surface-gray-3"
					>
						<span class="min-w-0 flex-1 truncate">{{ labelOf(item.doctype) }}</span>
						<span class="text-sm font-medium tabular-nums text-ink-gray-6">{{ item.count }}</span>
					</router-link>
					<!-- Not in any module here, so there is no list page to open. -->
					<span
						v-else
						class="flex h-8 min-w-0 flex-1 items-center gap-2 rounded-md bg-surface-gray-1 px-2.5 text-base text-ink-gray-5"
						:title="`${item.doctype} isn't in any module of this app`"
					>
						<span class="min-w-0 flex-1 truncate">{{ item.doctype }}</span>
						<span class="text-sm tabular-nums">{{ item.count }}</span>
					</span>
					<router-link
						v-if="item.new_field && routeOf(item.doctype)"
						:to="newRoute(item)"
						class="flex size-8 flex-shrink-0 items-center justify-center rounded-md text-ink-gray-6 hover:bg-surface-gray-2 hover:text-ink-gray-9"
						:aria-label="`New ${labelOf(item.doctype)} for ${name}`"
						:title="`New ${labelOf(item.doctype)}`"
					>
						<span class="lucide-plus size-4" aria-hidden="true" />
					</router-link>
				</li>
			</ul>
		</section>
	</div>
</template>

<script setup>
import { findModuleByDoctype } from "@/data/modules";

const props = defineProps({
	name: { type: String, required: true },
	groups: { type: Array, required: true },
});

function routeOf(doctype) {
	return findModuleByDoctype(doctype)?.route || null;
}
function labelOf(doctype) {
	return findModuleByDoctype(doctype)?.label || doctype;
}
function listRoute(item) {
	return {
		name: "DoctypeList",
		params: { doctypeRoute: routeOf(item.doctype) },
		query: { filters: JSON.stringify(item.filters), filter_label: props.name },
	};
}
function newRoute(item) {
	return {
		name: "DoctypeNew",
		params: { doctypeRoute: routeOf(item.doctype) },
		query: { [item.new_field]: props.name },
	};
}
</script>
