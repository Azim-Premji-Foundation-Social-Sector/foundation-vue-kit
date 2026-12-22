<template>
	<Button
		v-if="showButton"
		variant="ghost"
		icon="lucide-search"
		:tooltip="`Search (${shortcutLabel})`"
		aria-label="Search"
		@click="open = true"
	/>

	<Dialog v-model="open" size="lg" position="top" bare>
		<div class="flex flex-col">
			<div class="relative flex-shrink-0 border-b border-outline-gray-1 p-3">
				<LucideIcon
					name="search"
					class="pointer-events-none absolute left-6 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-gray-4"
				/>
				<input
					ref="inputRef"
					v-model="query"
					type="text"
					placeholder="Search or type a command"
					class="h-9 w-full rounded-3 border border-outline-gray-2 bg-surface-gray-1 pl-8 pr-3 text-base text-ink-gray-9 placeholder:text-ink-gray-4 focus:border-outline-gray-3 focus:outline-none focus:ring-1 focus:ring-outline-gray-3"
					@keydown.esc="open = false"
					@keydown.up.prevent="moveHighlight(-1)"
					@keydown.down.prevent="moveHighlight(1)"
					@keydown.enter.prevent="selectHighlighted"
				/>
			</div>

			<div v-if="query.trim()" class="max-h-96 overflow-y-auto py-2">
				<div v-for="group in resultGroups" :key="group.label" class="mb-1">
					<div
						class="px-3 py-1 text-2xs font-medium uppercase tracking-wide text-ink-gray-4"
					>
						{{ group.label }}
					</div>
					<button
						v-for="result in group.results"
						:key="result.key"
						class="flex w-full items-center gap-2 px-3 py-1.5 text-left"
						:class="
							highlightKey === result.key
								? 'bg-surface-gray-2'
								: 'hover:bg-surface-gray-1'
						"
						@click="result.run()"
						@mouseenter="highlightKey = result.key"
					>
						<LucideIcon
							v-if="result.icon"
							:name="result.icon"
							class="h-4 w-4 flex-shrink-0 text-ink-gray-4"
						/>
						<span class="min-w-0 flex-1 truncate text-sm text-ink-gray-9">{{
							result.label
						}}</span>
						<span v-if="result.hint" class="flex-shrink-0 text-xs text-ink-gray-5">{{
							result.hint
						}}</span>
					</button>
				</div>
				<div
					v-if="searchResource.loading"
					class="px-3 py-3 text-center text-sm text-ink-gray-5"
				>
					Searching...
				</div>
				<div
					v-else-if="!flatResults.length"
					class="px-3 py-3 text-center text-sm text-ink-gray-5"
				>
					No results.
				</div>
			</div>
			<div v-else class="px-3 py-6 text-center text-sm text-ink-gray-4">
				Start typing to search records, or "new" to create one.
			</div>

			<!-- Keyboard hints mean nothing on a touch screen: hidden on phones. -->
			<div
				class="hidden flex-shrink-0 items-center gap-4 border-t border-outline-gray-1 px-3 py-2 text-xs text-ink-gray-4 sm:flex"
			>
				<span class="flex items-center gap-1.5"
					><kbd :class="kbdClass">↑</kbd><kbd :class="kbdClass">↓</kbd>Navigate</span
				>
				<span class="flex items-center gap-1.5"
					><kbd :class="kbdClass">Enter</kbd>Select</span
				>
				<span class="flex items-center gap-1.5"
					><kbd :class="kbdClass">Esc</kbd>Close</span
				>
			</div>
		</div>
	</Dialog>
</template>

<script setup>
// The desktop header hides the icon, but the dialog stays mounted so Ctrl+K
// still opens search on every page.
defineProps({ showButton: { type: Boolean, default: true } });
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { useDebounceFn } from "@vueuse/core";
import { Button, Dialog } from "frappe-ui";
import LucideIcon from "@/components/LucideIcon.vue";
import { searchOpen, searchQuery, searchResource } from "@/data/search";
import { flatModuleItems } from "@/data/modules";

const router = useRouter();
const inputRef = ref(null);
const open = searchOpen;
const query = searchQuery;
const kbdClass =
	"flex h-5 min-w-5 items-center justify-center rounded-3 border border-outline-gray-2 bg-surface-gray-1 px-1";

const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
const shortcutLabel = isMac ? "⌘K" : "Ctrl+K";

function onGlobalKeydown(event) {
	if ((event.key === "k" || event.key === "K") && (event.metaKey || event.ctrlKey)) {
		event.preventDefault();
		open.value = true;
	}
}
onMounted(() => window.addEventListener("keydown", onGlobalKeydown));
onBeforeUnmount(() => window.removeEventListener("keydown", onGlobalKeydown));

watch(open, (isOpen) => {
	if (isOpen) nextTick(() => inputRef.value?.focus());
	else query.value = "";
});

// "new <doctype>" lists only create actions; anything else also searches records.
const NEW_PREFIX = /^new\s+/i;
const isCreateQuery = computed(() => NEW_PREFIX.test(query.value.trim()));
const doctypeText = computed(() => query.value.trim().replace(NEW_PREFIX, "").toLowerCase());

function matchingItems() {
	if (!doctypeText.value) return [];
	return flatModuleItems.value
		.filter((item) =>
			(item.label || item.doctype_name).toLowerCase().includes(doctypeText.value)
		)
		.slice(0, 5);
}

const resultGroups = computed(() => {
	const items = matchingItems();
	const groups = [
		{
			label: "Modules",
			results: isCreateQuery.value
				? []
				: items.map((item) => ({
						key: `list-${item.route}`,
						icon: "folder",
						label: `Go to ${item.label}`,
						run: () =>
							go({ name: "DoctypeList", params: { doctypeRoute: item.route } }),
				  })),
		},
		{
			label: "Create New",
			results: items.map((item) => ({
				key: `new-${item.route}`,
				icon: "plus",
				label: `New ${item.label}`,
				run: () => go({ name: "DoctypeNew", params: { doctypeRoute: item.route } }),
			})),
		},
		{
			label: "Records",
			results: isCreateQuery.value
				? []
				: (searchResource.data || []).map((record, index) => ({
						key: `record-${index}`,
						label: record.description || record.name,
						hint: record.doctype_name,
						run: () =>
							go({
								name: "DoctypeForm",
								params: { doctypeRoute: record.route, name: record.name },
							}),
				  })),
		},
	];
	return groups.filter((group) => group.results.length);
});

// One list across the groups, in render order, so Up/Down/Enter move through all of it.
const flatResults = computed(() => resultGroups.value.flatMap((group) => group.results));
const highlightKey = ref(null);
watch(flatResults, (results) => {
	if (!results.some((r) => r.key === highlightKey.value))
		highlightKey.value = results[0]?.key ?? null;
});

watch(
	query,
	useDebounceFn(() => {
		if (query.value.trim() && !isCreateQuery.value) searchResource.fetch();
	}, 300)
);

function moveHighlight(delta) {
	const results = flatResults.value;
	if (!results.length) return;
	const current = results.findIndex((r) => r.key === highlightKey.value);
	highlightKey.value = results[(current + delta + results.length) % results.length].key;
}

function selectHighlighted() {
	const results = flatResults.value;
	(results.find((r) => r.key === highlightKey.value) || results[0])?.run();
}

function go(to) {
	router.push(to);
	open.value = false;
}
</script>
