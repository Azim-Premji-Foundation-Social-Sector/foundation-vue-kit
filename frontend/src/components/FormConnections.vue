<template>
	<!-- Desk's Connections, on the form page itself: one card per linked DocType
  with this record's count. A card opens into the newest linked records, with
  "View all" for the filtered list; + starts a record already linked to this one. -->
	<section v-if="cards.length">
		<h2 class="mb-2 text-base font-semibold text-ink-gray-9">Connections</h2>
		<div class="grid grid-cols-1 items-start gap-2 sm:grid-cols-2 lg:grid-cols-3">
			<div
				v-for="card in cards"
				:key="card.doctype"
				class="overflow-hidden rounded-lg border border-outline-gray-2 bg-surface-base"
			>
				<div class="flex items-center gap-1 px-1.5 py-1.5">
					<button
						v-if="card.route && card.count"
						type="button"
						class="flex h-8 min-w-0 flex-1 items-center gap-2 rounded-md px-1.5 text-left hover:bg-surface-gray-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-outline-gray-3"
						:aria-expanded="!!open[card.doctype]"
						@click="toggle(card)"
					>
						<span
							class="lucide-chevron-right size-4 flex-shrink-0 text-ink-gray-5 transition-transform"
							:class="open[card.doctype] && 'rotate-90'"
							aria-hidden="true"
						/>
						<span class="min-w-0 flex-1 truncate text-base font-medium text-ink-gray-8">{{ card.label }}</span>
						<span
							class="rounded-full bg-surface-gray-2 px-2 py-0.5 text-sm font-medium tabular-nums text-ink-gray-7"
						>
							{{ card.count }}
						</span>
					</button>
					<!-- Nothing linked yet (only + to start one), or not in any module here
          so there is no page to open: shown quieter, with nothing to expand. -->
					<span
						v-else
						class="flex h-8 min-w-0 flex-1 items-center gap-2 px-1.5 text-base text-ink-gray-5"
						:title="card.route ? undefined : `${card.doctype} isn't in any module of this app`"
					>
						<span class="min-w-0 flex-1 truncate">{{ card.label }}</span>
						<span class="text-sm tabular-nums">{{ card.count }}</span>
					</span>
					<router-link
						v-if="card.new_field && card.route"
						:to="newRoute(card)"
						class="flex size-8 flex-shrink-0 items-center justify-center rounded-md text-ink-gray-6 hover:bg-surface-gray-2 hover:text-ink-gray-9"
						:aria-label="`New ${card.label} for ${name}`"
						:title="`New ${card.label}`"
					>
						<span class="lucide-plus size-4" aria-hidden="true" />
					</router-link>
				</div>

				<div v-if="open[card.doctype]" class="border-t border-outline-gray-1">
					<div v-if="records[card.doctype]?.loading" class="space-y-1.5 p-2">
						<Skeleton v-for="i in Math.min(card.count || 1, 3)" :key="i" class="h-9 rounded-3" />
					</div>
					<p v-else-if="records[card.doctype]?.error" class="px-3 py-3 text-sm text-ink-gray-5">
						Couldn't load these records.
						<button type="button" class="font-medium text-ink-gray-8 underline" @click="load(card)">
							Try again
						</button>
					</p>
					<p v-else-if="!records[card.doctype]?.rows.length" class="px-3 py-3 text-sm text-ink-gray-5">
						No {{ card.label }} records yet.
					</p>
					<ul v-else class="divide-y divide-outline-gray-1">
						<li v-for="row in records[card.doctype].rows" :key="row.name">
							<router-link
								:to="{ name: 'DoctypeForm', params: { doctypeRoute: card.route, name: row.name } }"
								class="flex items-center gap-2 px-3 py-2 hover:bg-surface-gray-1"
							>
								<span class="min-w-0 flex-1">
									<span class="block truncate text-base font-medium text-ink-gray-8">{{ row.title || row.name }}</span>
									<span class="block truncate text-sm text-ink-gray-5">
										<template v-if="row.title">{{ row.name }}, </template>{{ formatDate(row.creation) }}
									</span>
								</span>
								<span class="lucide-chevron-right size-4 flex-shrink-0 text-ink-gray-4" aria-hidden="true" />
							</router-link>
						</li>
					</ul>
					<router-link
						v-if="card.count"
						:to="listRoute(card)"
						class="block border-t border-outline-gray-1 px-3 py-2 text-center text-sm font-medium text-ink-gray-7 hover:bg-surface-gray-1 hover:text-ink-gray-9"
					>
						View all {{ card.count }}
					</router-link>
				</div>
			</div>
		</div>
	</section>
</template>

<script setup>
import { computed, reactive } from "vue";
import { Skeleton } from "frappe-ui";
import { findModuleByDoctype } from "@/data/modules";

const props = defineProps({
	doctype: { type: String, required: true },
	name: { type: String, required: true },
	groups: { type: Array, required: true },
});

const PREVIEW = 5;

// Desk's groups flattened into one run of cards, as the CHW app shows them.
const cards = computed(() =>
	props.groups.flatMap((group) =>
		group.items.map((item) => {
			const mod = findModuleByDoctype(item.doctype);
			return { ...item, route: mod?.route || null, label: mod?.label || item.doctype };
		})
	)
);

const open = reactive({});
// Fetched the first time a card opens and kept: the form remounts per record.
const records = reactive({});

function toggle(card) {
	open[card.doctype] = !open[card.doctype];
	if (open[card.doctype] && !records[card.doctype]) load(card);
}

async function load(card) {
	records[card.doctype] = { loading: true, error: false, rows: [] };
	try {
		const params = new URLSearchParams({
			doctype: props.doctype,
			name: props.name,
			link_doctype: card.doctype,
			limit: PREVIEW,
		});
		const res = await fetch(`/api/v2/method/foundation_vue_kit.api.get_connection_records?${params}`, {
			headers: { Accept: "application/json" },
			credentials: "same-origin",
		});
		if (!res.ok) throw new Error(res.statusText);
		const json = await res.json();
		records[card.doctype] = { loading: false, error: false, rows: json.data || [] };
	} catch {
		records[card.doctype] = { loading: false, error: true, rows: [] };
	}
}

function listRoute(card) {
	return {
		name: "DoctypeList",
		params: { doctypeRoute: card.route },
		query: { filters: JSON.stringify(card.filters), filter_label: props.name },
	};
}
function newRoute(card) {
	return {
		name: "DoctypeNew",
		params: { doctypeRoute: card.route },
		query: { [card.new_field]: props.name },
	};
}

const dateFormat = new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric" });
function formatDate(value) {
	const d = new Date(String(value).replace(" ", "T"));
	return isNaN(d) ? "" : dateFormat.format(d);
}
</script>
