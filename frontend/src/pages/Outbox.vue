<template>
	<AppLayout contained>
		<PageHeader :description="statusLine">
			<template #title>
				<h1 class="text-lg font-medium text-ink-gray-9">Offline & Sync</h1>
			</template>
			<template #actions>
				<Button
					variant="solid"
					class="btn-brand"
					icon-left="lucide-refresh-cw"
					:loading="s.syncing || s.downloading"
					:disabled="!s.online"
					@click="syncNow()"
				>
					Sync now
				</Button>
			</template>
		</PageHeader>

		<div class="space-y-3">
			<p v-if="s.lastSyncError === 'login'" :class="WARNING">
				<LucideIcon name="triangle-alert" class="mt-0.5 h-4 w-4 flex-shrink-0" />
				Your login has ended on the server. Log in again while online to sync. Your saved records
				stay on this phone.
			</p>
			<p v-else-if="s.lastSyncError" :class="WARNING">
				<LucideIcon name="triangle-alert" class="mt-0.5 h-4 w-4 flex-shrink-0" />
				{{ s.lastSyncError }}
			</p>
			<p v-if="s.storageBlocked" :class="WARNING">
				<LucideIcon name="triangle-alert" class="mt-0.5 h-4 w-4 flex-shrink-0" />
				Another tab still has an older version of this app open, so offline storage can't be
				prepared. Close the other tabs, then reload this page.
			</p>
			<p v-else-if="!s.ready" :class="WARNING">
				<LucideIcon name="cloud-off" class="mt-0.5 h-4 w-4 flex-shrink-0" />
				This device has no offline data yet. Stay online for a moment so your forms and records
				can download.
			</p>

			<div
				v-if="!entries.length"
				class="flex flex-col items-center gap-2 rounded-lg border border-dashed border-outline-gray-2 px-4 py-12 text-center text-sm text-ink-gray-5"
			>
				<LucideIcon name="cloud-check" class="h-8 w-8 text-ink-gray-4" />
				Everything on this device is synced.
			</div>

			<section
				v-for="entry in entries"
				:key="entry.id"
				class="rounded-lg border border-outline-gray-1 bg-surface-white p-4"
			>
				<div class="flex flex-wrap items-start justify-between gap-3">
					<div class="min-w-0">
						<p class="text-xs text-ink-gray-5">{{ entry.doctype }}</p>
						<p class="mt-0.5 truncate text-sm font-medium text-ink-gray-9" :title="titleOf(entry)">
							{{ titleOf(entry) }}
						</p>
						<p class="mt-0.5 text-xs text-ink-gray-5">Saved on this device {{ when(entry.created) }}</p>
					</div>
					<Badge :theme="statusTheme(entry)" :label="statusLabel(entry)" />
				</div>

				<p
					v-if="entry.status === 'error'"
					class="mt-3 rounded bg-surface-red-1 p-3 text-sm text-ink-red-4"
				>
					{{ entry.error }}
				</p>
				<p v-else-if="entry.note" class="mt-3 text-sm text-ink-gray-6">
					Waits for the record it is linked to, which hasn't synced yet.
				</p>

				<!-- The same fields were changed on the server too. Both sides shown;
				the user keeps one. -->
				<div v-if="entry.status === 'conflict'" class="mt-3">
					<p class="mb-2 text-sm text-ink-gray-7">
						Someone changed this record on the server after this device downloaded it. Choose which
						values to keep.
					</p>
					<div class="overflow-x-auto rounded border border-outline-gray-1">
						<table class="w-full text-left text-sm">
							<thead class="bg-surface-gray-1 text-xs text-ink-gray-5">
								<tr>
									<th class="px-3 py-2 font-medium">Field</th>
									<th class="px-3 py-2 font-medium">On this device</th>
									<th class="px-3 py-2 font-medium">On the server</th>
								</tr>
							</thead>
							<tbody class="divide-y divide-outline-gray-1">
								<tr v-for="field in entry.conflict_fields || []" :key="field">
									<td class="px-3 py-2 font-medium text-ink-gray-8">{{ fieldLabel(entry.doctype, field) }}</td>
									<td class="px-3 py-2 text-ink-gray-7">{{ show(entry.changes?.[field]) }}</td>
									<td class="px-3 py-2 text-ink-gray-7">{{ show(entry.server_doc?.[field]) }}</td>
								</tr>
							</tbody>
						</table>
					</div>
				</div>

				<div class="mt-3 flex flex-wrap gap-2">
					<template v-if="entry.status === 'conflict'">
						<Button
							variant="solid"
							class="btn-brand"
							:loading="busy === entry.id"
							:disabled="!s.online"
							@click="act(entry, () => resolveConflict(entry, 'mine'))"
						>
							Keep mine
						</Button>
						<Button :disabled="busy === entry.id" @click="act(entry, () => resolveConflict(entry, 'server'))">
							Keep server's
						</Button>
					</template>
					<Button v-if="routeOf(entry)" icon-left="lucide-external-link" @click="router.push(routeOf(entry))">
						{{ entry.status === "error" ? "Open and fix" : "Open" }}
					</Button>
					<Button
						v-if="entry.status === 'error'"
						icon-left="lucide-rotate-ccw"
						:loading="busy === entry.id"
						:disabled="!s.online"
						@click="act(entry, () => retry(entry))"
					>
						Try again
					</Button>
					<Button
						v-if="entry.status !== 'syncing'"
						variant="ghost"
						theme="red"
						icon-left="lucide-trash-2"
						:disabled="busy === entry.id"
						@click="confirmDiscard(entry)"
					>
						Discard
					</Button>
				</div>
			</section>

			<div class="pt-2">
				<Button
					variant="ghost"
					icon-left="lucide-download"
					:disabled="!s.online || s.downloading"
					@click="syncNow({ full: true })"
				>
					Download everything again
				</Button>
			</div>
		</div>
	</AppLayout>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { Badge, Button, dialog, toast } from "frappe-ui";
import AppLayout from "@/layouts/AppLayout.vue";
import PageHeader from "@/components/PageHeader.vue";
import LucideIcon from "@/components/LucideIcon.vue";
import { offlineState as s } from "@/data/offline/state";
import { getMeta, getRecord, isTempName, outboxEntries } from "@/data/offline/store";
import { discard, resolveConflict, retry, syncNow } from "@/data/offline/sync";
import { findModuleByDoctype } from "@/data/modules";
import { setPageTitle } from "@/data/pageTitle";

setPageTitle("Offline & Sync");

const WARNING = "flex items-start gap-2 rounded-lg bg-surface-amber-1 p-3 text-sm text-ink-amber-3";

const router = useRouter();
const entries = ref([]);
const metas = ref({});
const titles = ref({});
const busy = ref(null);

// Read again whenever the counts move (a sync finished, a save was queued).
async function load() {
	const list = await outboxEntries();
	for (const e of list) {
		if (!metas.value[e.doctype]) metas.value[e.doctype] = await getMeta(e.doctype);
		const titleField = metas.value[e.doctype]?.title_field;
		const record = await getRecord(e.doctype, e.name);
		titles.value[e.id] = (titleField && record?.[titleField]) || "";
	}
	entries.value = list;
}
watch(() => [s.pending, s.errors, s.conflicts, s.syncing], load, { immediate: true });
const poll = setInterval(load, 5000);
onBeforeUnmount(() => clearInterval(poll));

const dateFormat = new Intl.DateTimeFormat("en-IN", {
	day: "numeric",
	month: "short",
	hour: "numeric",
	minute: "2-digit",
});

function when(value) {
	const d = new Date(String(value || "").replace(" ", "T"));
	return Number.isNaN(d.getTime()) ? "" : dateFormat.format(d);
}

const statusLine = computed(() => {
	const network = s.online ? "Online." : "Offline. Changes are saved on this device.";
	return s.lastSync ? `${network} Last synced ${when(s.lastSync)}.` : network;
});

function titleOf(entry) {
	const id = isTempName(entry.name) ? "New record" : entry.name;
	const title = titles.value[entry.id];
	return title && title !== entry.name ? `${title} (${id})` : id;
}

function fieldLabel(doctype, fieldname) {
	return metas.value[doctype]?.fields?.find((f) => f.fieldname === fieldname)?.label || fieldname;
}

function show(value) {
	if (Array.isArray(value)) return value.length === 1 ? "1 row" : `${value.length} rows`;
	return value === "" || value == null ? "—" : String(value);
}

function routeOf(entry) {
	const item = findModuleByDoctype(entry.doctype);
	if (!item) return null;
	return { name: "DoctypeForm", params: { doctypeRoute: item.route, name: entry.name } };
}

function statusLabel(entry) {
	if (entry.status === "conflict") return "Conflict";
	if (entry.status === "error") return "Refused by server";
	if (entry.note) return "Waiting";
	return entry.action === "insert" ? "New, to sync" : "Edited, to sync";
}

function statusTheme(entry) {
	return entry.status === "conflict" || entry.status === "error" ? "red" : "amber";
}

async function act(entry, fn) {
	busy.value = entry.id;
	try {
		await fn();
	} catch (e) {
		toast.error(e?.message || "Could not sync.");
	} finally {
		busy.value = null;
		load();
	}
}

function confirmDiscard(entry) {
	dialog.danger({
		title: "Discard this change?",
		message:
			entry.action === "insert"
				? "This new record was never sent to the server. Discarding deletes it from this device for good."
				: "Your offline changes to this record are thrown away and the server's version is kept.",
		onConfirm: async () => {
			await act(entry, () => discard(entry));
			toast.success("Discarded");
		},
	});
}
</script>
