<template>
	<!-- The records that point at this one, as desk's "Connections" strip: each
      chip opens that doctype's list filtered to this record, and "+" starts a
      new one already linked to it. -->
	<div
		v-if="visible.length"
		class="mb-4 flex flex-wrap items-center gap-2 border-b border-outline-gray-1 pb-3"
	>
		<span class="text-sm text-ink-gray-5">Connections</span>
		<div
			v-for="c in visible"
			:key="c.key"
			class="flex items-stretch overflow-hidden rounded-md border border-outline-gray-2 text-sm"
		>
			<RouterLink
				:to="listTo(c)"
				class="flex items-center gap-2 px-3 py-1.5 text-ink-gray-8 hover:bg-surface-gray-2"
			>
				<span>{{ c.label }}</span>
				<Badge v-if="c.count" :label="String(c.count)" />
			</RouterLink>
			<RouterLink
				v-if="c.canCreate"
				:to="newTo(c)"
				:aria-label="`New ${c.label}`"
				:title="`New ${c.label}`"
				class="flex items-center border-l border-outline-gray-2 px-2 text-ink-gray-6 hover:bg-surface-gray-2"
			>
				<span class="lucide-plus size-3.5" aria-hidden="true" />
			</RouterLink>
		</div>
	</div>
</template>

<script setup>
import { computed, ref, watch } from "vue";
import { RouterLink } from "vue-router";
import { Badge, call } from "frappe-ui";
import { findModuleByDoctype } from "@/data/modules";

const props = defineProps({
	// The record being viewed.
	name: { type: String, required: true },
	// The doctype's `links` (Connections) from its metadata: [{ link_doctype,
	// link_fieldname, hidden, is_child_table, ... }].
	links: { type: Array, default: () => [] },
});

// Only doctypes the app can open (listed in an App Module Setting) get a chip:
// without a route there is nowhere to send the click.
const candidates = computed(() =>
	props.links
		.filter((l) => l.link_doctype && l.link_fieldname && !l.hidden && !l.is_child_table)
		.map((l) => {
			const item = findModuleByDoctype(l.link_doctype);
			return item
				? {
						key: `${l.link_doctype}.${l.link_fieldname}`,
						doctype: l.link_doctype,
						fieldname: l.link_fieldname,
						label: item.label,
						route: item.route,
				  }
				: null;
		})
		.filter(Boolean)
);

// key -> { count, canCreate }. A doctype the user may not read is left out.
const results = ref({});

async function load() {
	const doctypes = [...new Set(candidates.value.map((c) => c.doctype))];
	const [counts, createPermissions] = await Promise.all([
		Promise.all(
			candidates.value.map((c) =>
				call("frappe.client.get_count", {
					doctype: c.doctype,
					filters: JSON.stringify({ [c.fieldname]: props.name }),
				}).catch(() => null)
			)
		),
		doctypes.length
			? call("foundation_vue_kit.api.get_create_permissions", {
					doctypes: JSON.stringify(doctypes),
			  }).catch(() => ({}))
			: {},
	]);
	results.value = Object.fromEntries(
		candidates.value.map((c, i) => [
			c.key,
			counts[i] === null
				? null
				: { count: Number(counts[i]) || 0, canCreate: !!createPermissions?.[c.doctype] },
		])
	);
}

watch(() => [props.name, candidates.value.length], load, { immediate: true });

const visible = computed(() =>
	candidates.value
		.filter((c) => results.value[c.key])
		.map((c) => ({ ...c, ...results.value[c.key] }))
);

// Both open the other doctype with this record's link field filled in: the
// list as a filter, the new form as a prefilled value.
const linkQuery = (c) => ({ [c.fieldname]: props.name });
const listTo = (c) => ({
	name: "DoctypeList",
	params: { doctypeRoute: c.route },
	query: linkQuery(c),
});
const newTo = (c) => ({
	name: "DoctypeNew",
	params: { doctypeRoute: c.route },
	query: linkQuery(c),
});
</script>
