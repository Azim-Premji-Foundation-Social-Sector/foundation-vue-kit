<template>
	<AppLayout>
		<PageHeader sticky>
			<template #title>
				<div class="flex flex-wrap items-center gap-2">
					<!-- Back and title stay on one line (a long title truncates); the ID and
					badges wrap under them on a phone. -->
					<span class="flex min-w-0 max-w-full items-center gap-2">
						<Button
							variant="ghost"
							icon="lucide-arrow-left"
							aria-label="Back to the list"
							tooltip="Back to the list"
							@click="goBack"
						/>
						<h1 class="min-w-0 truncate text-xl font-semibold text-ink-gray-9">
							{{ isNew ? `New ${doctype}` : recordTitle }}
						</h1>
					</span>
					<!-- The ID is what links and conversations refer to: click to copy.
          Not repeated when the record has no title of its own. -->
					<Button
						v-if="!isNew && name && !isTempName(name) && recordTitle !== name"
						variant="subtle"
						icon-right="lucide-copy"
						class="font-mono !bg-brand-tint !text-brand hover:!bg-brand-tint-strong"
						tooltip="Copy record ID"
						@click="copyRecordId"
					>
						{{ name }}
					</Button>
					<Badge v-else-if="isNew || isTempName(name)" label="New" />
					<!-- Saved, but only on this device so far (offline mode). -->
					<Badge
						v-if="!isDirty && values.__offline"
						theme="blue"
						label="Not synced"
						title="Saved on this device. It syncs when you're online."
					/>
					<Badge v-if="isDirty" theme="amber" label="Not Saved" />
				</div>
			</template>
			<template #actions>
				<!-- Buttons a Desk form script added (frm.add_custom_button). -->
				<template v-if="!loadError">
					<template v-for="item in scriptButtons" :key="item.key">
						<Dropdown v-if="item.options" :options="item.options" align="end">
							<Button icon-right="lucide-chevron-down">{{ item.label }}</Button>
						</Dropdown>
						<Button
							v-else
							:variant="item.primary ? 'solid' : 'subtle'"
							:class="item.primary && 'btn-brand'"
							@click="item.onClick"
						>
							{{ item.label }}
						</Button>
					</template>
				</template>
				<!-- Delete sits in a menu, as in Desk, so it can't be hit by mistake next to Save. -->
				<Dropdown v-if="!loadError && moreActions.length" :options="moreActions" align="end">
					<Button variant="ghost" icon="lucide-ellipsis" aria-label="More actions" tooltip="More actions" />
				</Dropdown>
				<!-- For entering many records in a row (visits for one person): saves
        and opens a blank form, keeping any prefill from the address. -->
				<Button v-if="isNew && !loadError && canSave" class="hidden sm:inline-flex" :disabled="saving" @click="save(true)">
					Save &amp; New
				</Button>
				<Button
					v-if="!loadError && canSave"
					variant="solid"
					class="btn-brand"
					icon-left="lucide-save"
					:loading="saving"
					@click="save()"
					>Save</Button
				>
			</template>
		</PageHeader>

		<div
			v-if="
				(metaResource.loading && !metaResource.data) || (!isNew && !loadError && !loaded)
			"
			class="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2"
		>
			<div v-for="i in 6" :key="i" class="space-y-1.5">
				<Skeleton class="h-3 w-1/3 rounded-3" />
				<Skeleton class="h-8 rounded-3" />
			</div>
		</div>
		<ErrorMessage v-else-if="loadError" :message="loadError" />

		<form v-else @submit.prevent="save()">
			<!-- For System Managers only: what of the Desk form scripts didn't run here. -->
			<details
				v-if="scripts.isSystemManager.value && (scripts.problems.errors.length || scripts.problems.unsupported.length)"
				class="mb-4 rounded-md bg-surface-amber-1 px-3 py-2 text-sm text-ink-amber-3"
			>
				<summary class="cursor-pointer font-medium">
					Some of this form's Desk scripts did not run fully here
				</summary>
				<ul class="mt-2 list-disc space-y-0.5 pl-5">
					<li v-for="e in scripts.problems.errors" :key="e">{{ e }}</li>
					<li v-for="u in scripts.problems.unsupported" :key="u">Not available here: {{ u }}</li>
				</ul>
			</details>
			<p
				v-for="intro in scripts.intros.value"
				:key="intro.key"
				class="mb-4 whitespace-pre-line rounded-md px-3 py-2 text-sm"
				:class="INTRO_CLASSES[intro.color]"
			>
				{{ intro.text }}
			</p>

			<!-- "Prompt"-named doctypes have no field behind their name: ask for it here,
      as desk's "Set Name" step does. -->
			<div v-if="isNew && isPromptNamed" class="mb-6 sm:w-1/2">
				<FormControl v-model="newDocName" type="text" label="Name" required />
			</div>

			<FormConnections
				v-if="connectionGroups.length"
				:doctype="doctype"
				:name="name"
				:groups="connectionGroups"
				class="mb-6"
			/>

			<!-- A tab switcher when the doctype has more than one tab. -->
			<div
				v-if="tabs.length > 1"
				class="mb-4 flex gap-1 overflow-x-auto border-b border-outline-gray-1"
			>
				<button
					v-for="(tab, idx) in tabs"
					v-show="isTabVisible(tab)"
					:key="idx"
					type="button"
					class="whitespace-nowrap border-b-2 px-3 py-2 text-base font-medium"
					:class="
						idx === activeTabIdx
							? 'border-brand text-ink-gray-9'
							: 'border-transparent text-ink-gray-5 hover:text-ink-gray-7'
					"
					@click="openTab(idx)"
				>
					{{ tab.label || "Details" }}
				</button>
			</div>

			<!-- A child table renders where it was declared: after the section it follows. -->
			<template
				v-for="(segment, si) in tabSegments(tabs[activeTabIdx])"
				:key="`${activeTabIdx}-${si}`"
			>
				<FormTabSections
					v-if="segment.sections.length"
					:sections="segment.sections"
					:doctype="doctype"
					:name="name"
					:is-new="isNew"
					:values="values"
				/>
				<div v-if="segment.tables.length" class="my-4 space-y-4">
					<template v-for="field in segment.tables" :key="field.fieldname">
						<ChildTable
							v-if="evaluateDependsOn(field.depends_on, values)"
							v-model="values[field.fieldname]"
							class="rounded-xl border border-outline-gray-1 bg-surface-base p-4 shadow-sm sm:p-5"
							:field="field"
							:field-overrides="scripts.childOverrides[field.fieldname]"
							:parent-doctype="doctype"
							:parent-name="isNew ? null : name"
							:parent-values="values"
						/>
					</template>
				</div>
			</template>

			<!-- Each missing required field is a link to it (opens its tab and scrolls there). -->
			<div
				v-if="missingFields.length"
				class="mt-4 rounded-md bg-surface-red-1 p-3 text-sm text-ink-red-4"
			>
				<p class="mb-1.5 font-medium">Fill in these fields before saving:</p>
				<ul class="space-y-1">
					<li v-for="f in missingFields" :key="f.fieldname">
						<button
							type="button"
							class="text-left underline underline-offset-2"
							@click="goToField(f.fieldname)"
						>
							{{ f.label || f.fieldname }}
						</button>
					</li>
				</ul>
			</div>
			<ErrorMessage v-else class="mt-4" :message="saveError" />

			<!-- Who made the record and who saved it last, as Desk's form footer shows. -->
			<p v-if="!isNew && values.creation" class="mt-8 border-t border-outline-gray-1 pt-4 text-sm text-ink-gray-5">
				Created by {{ userName(values.owner) }}, {{ timeAgo(values.creation) }}.
				<template v-if="values.modified && values.modified !== values.creation">
					Last saved by {{ userName(values.modified_by) }}, {{ timeAgo(values.modified) }}.
				</template>
			</p>

		</form>
	</AppLayout>
</template>

<script setup>
import {
	computed,
	nextTick,
	onBeforeUnmount,
	onMounted,
	reactive,
	ref,
	watch,
	watchEffect,
} from "vue";
import { useRoute, useRouter } from "vue-router";
import { breakpointsTailwind, onKeyStroke, useBreakpoints } from "@vueuse/core";
import {
	Badge,
	Button,
	Dropdown,
	ErrorMessage,
	FormControl,
	Skeleton,
	call,
	dialog,
	toast,
	useCall,
	useDoc,
} from "frappe-ui";
import AppLayout from "@/layouts/AppLayout.vue";
import PageHeader from "@/components/PageHeader.vue";
import ChildTable from "@/components/ChildTable.vue";
import FormConnections from "@/components/FormConnections.vue";
import FormTabSections from "@/components/FormTabSections.vue";
import { useMeta, useFormFields, useFormTabs, useTableFields } from "@/data/useMeta";
import { useClientScripts } from "@/data/clientScripts";
import { linkTitle, ensureTitlesForRows } from "@/data/linkTitles";
import { setPageTitle } from "@/data/pageTitle";
import { session } from "@/data/session";
import { offlineState } from "@/data/offline/state";
import { getRecord, isTempName } from "@/data/offline/store";
import { childTableErrors } from "@/utils/childRows";
import { defaultValues } from "@/utils/defaults";
import { evaluateDependsOn } from "@/utils/dependsOn";
import { getValidatorForField } from "@/utils/validation";

const props = defineProps({
	doctype: { type: String, required: true },
	isNew: { type: Boolean, default: false },
	name: { type: String, default: null },
});
const { doctype, isNew, name } = props;

const route = useRoute();
const router = useRouter();

const metaResource = useMeta(doctype);
const existingDoc = isNew ? null : useDoc({ doctype, name });
const loadError = computed(() => metaResource.error || existingDoc?.error || null);

// `values` is what the form binds to: a plain reactive copy of the loaded doc
// (or of a new doc's defaults), so new and existing records look the same to
// the fields below.
const values = reactive({});
const loaded = ref(false);

// The Desk Client Scripts of this doctype. The form is laid out from
// scripts.meta: the doctype's meta with what the scripts changed (hidden,
// required, read-only, labels, link queries).
const scripts = useClientScripts({
	doctype,
	isNew,
	name,
	values,
	metaResource,
	router,
	actions: {
		save: () => save(),
		reload: () => existingDoc?.reload(),
		isDirty: () => isDirty.value,
		payload: () => ({ ...payload(), doctype }),
		applyDoc,
	},
});
const fields = useFormFields(scripts.meta);
const tabs = useFormTabs(scripts.meta);
const tableFields = useTableFields(scripts.meta);
const canSave = computed(() => !scripts.saveDisabled.value);

const INTRO_CLASSES = {
	gray: "bg-surface-gray-2 text-ink-gray-7",
	blue: "bg-surface-blue-1 text-ink-blue-3",
	green: "bg-surface-green-1 text-ink-green-3",
	amber: "bg-surface-amber-1 text-ink-amber-3",
	red: "bg-surface-red-1 text-ink-red-4",
};

// Ungrouped script buttons stand alone; a group becomes one dropdown.
const scriptButtons = computed(() => {
	const items = [];
	const groups = new Map();
	for (const b of scripts.buttons.value) {
		if (!b.group) {
			items.push({ ...b, key: `b:${b.label}` });
			continue;
		}
		if (!groups.has(b.group)) {
			const group = { key: `g:${b.group}`, label: b.group, options: [] };
			groups.set(b.group, group);
			items.push(group);
		}
		groups.get(b.group).options.push({ label: b.label, onClick: b.onClick });
	}
	return items;
});

function goBack() {
	router.push({ name: "DoctypeList", params: { doctypeRoute: route.params.doctypeRoute } });
}

// --- Tabs -------------------------------------------------------------------
const activeTabIdx = ref(0);
// Back to the first tab only when the tab structure changes, not on every
// recompute of `tabs` (a background meta refetch hands back an equal copy).
const tabSignature = computed(() => tabs.value.map((t) => t.label || "").join("\u0000"));
watch(tabSignature, () => (activeTabIdx.value = 0));

function isTabVisible(tab) {
	return evaluateDependsOn(tab.dependsOn, values);
}
// Don't leave the user on a tab that just got hidden.
watch(
	() => !!tabs.value[activeTabIdx.value] && isTabVisible(tabs.value[activeTabIdx.value]),
	(visible) => {
		if (!visible) activeTabIdx.value = 0;
	}
);

// A tab's sections split around its child tables, so each table sits right
// after the section it was declared after.
function tabSegments(tab) {
	const sections = tab?.sections || [];
	const tables = tab?.tables || [];
	if (!tables.length) return [{ sections, tables: [] }];
	const groups = new Map();
	for (const table of tables) {
		let at = -1;
		sections.forEach((s, i) => {
			if (s.id <= table.afterSection) at = i;
		});
		groups.set(at, [...(groups.get(at) || []), table]);
	}
	const segments = [];
	let start = 0;
	for (const idx of [...groups.keys()].sort((a, b) => a - b)) {
		segments.push({ sections: sections.slice(start, idx + 1), tables: groups.get(idx) });
		start = idx + 1;
	}
	if (start < sections.length) segments.push({ sections: sections.slice(start), tables: [] });
	return segments;
}

// --- Title --------------------------------------------------------------------
// A record is known by its title_field (shown by its own title when that is a
// Link), falling back to its ID.
const isPromptNamed = computed(() => metaResource.data?.autoname === "prompt");
const newDocName = ref("");
const titleFieldDef = computed(() =>
	fields.value.find((f) => f.fieldname === metaResource.data?.title_field)
);
watch(
	() => titleFieldDef.value && values[titleFieldDef.value.fieldname],
	() => titleFieldDef.value && ensureTitlesForRows([values], [titleFieldDef.value])
);
const recordTitle = computed(() => {
	const field = titleFieldDef.value;
	const value = field && values[field.fieldname];
	if (!value) return isTempName(name) ? `New ${doctype}` : name;
	return field.fieldtype === "Link" ? linkTitle(field.options, value) : value;
});
watchEffect(() => setPageTitle(isNew ? `New ${doctype}` : recordTitle.value));

// --- Footer -------------------------------------------------------------------
watch(
	() => [values.owner, values.modified_by],
	(users) =>
		ensureTitlesForRows(
			users.filter(Boolean).map((u) => ({ u })),
			[{ fieldname: "u", fieldtype: "Link", options: "User" }]
		)
);
function userName(user) {
	if (!user) return "someone";
	if (user === session.user) return "you";
	return linkTitle("User", user) || user;
}
const relative = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
function timeAgo(value) {
	const date = new Date(String(value).replace(" ", "T"));
	if (Number.isNaN(date.getTime())) return "";
	const minutes = Math.round((date - Date.now()) / 60000);
	if (Math.abs(minutes) < 60) return relative.format(minutes, "minute");
	const hours = Math.round(minutes / 60);
	if (Math.abs(hours) < 24) return relative.format(hours, "hour");
	const days = Math.round(hours / 24);
	if (Math.abs(days) < 30) return relative.format(days, "day");
	return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric" }).format(date);
}

// --- Loading ------------------------------------------------------------------
// Child rows are copied, not shared: editing a row must not mutate the loaded
// doc itself (which would re-fire this watcher and reload over unsaved edits).
function loadValues(doc) {
	for (const key of Object.keys(values)) delete values[key];
	for (const [key, value] of Object.entries(doc)) {
		values[key] = Array.isArray(value) ? JSON.parse(JSON.stringify(value)) : value;
	}
	syncLinkSnapshot();
	scripts.resetBaseline();
}

// A document method run from a script (frm.call) can hand back the changed
// document: its values go into the form, as Desk syncs them.
function applyDoc(doc) {
	for (const [key, value] of Object.entries(doc)) {
		if (key.startsWith("__")) continue;
		values[key] = Array.isArray(value) ? JSON.parse(JSON.stringify(value)) : value;
	}
	syncLinkSnapshot();
	scripts.resetBaseline();
}

if (existingDoc) {
	watch(
		() => existingDoc.doc,
		(doc) => {
			if (!doc) return;
			loadValues(doc);
			loaded.value = true;
			nextTick(() => {
				markClean();
				scripts.afterLoad();
			});
		},
		{ immediate: true, deep: true }
	);
} else {
	// A new record: field defaults, plus any ?fieldname=value in the URL (e.g. a
	// "New" link prefilled from another record), once the meta is in.
	watch(
		() => metaResource.data,
		(meta) => {
			if (!meta || loaded.value) return;
			const start = defaultValues(fields.value);
			const prefilledLinks = {};
			for (const [key, value] of Object.entries(route.query)) {
				const field = fields.value.find((f) => f.fieldname === key);
				if (!field) continue;
				if (field.fieldtype === "Link") prefilledLinks[key] = value;
				else start[key] = value;
			}
			for (const table of tableFields.value) start[table.fieldname] = [];
			loadValues(start);
			loaded.value = true;
			nextTick(() => {
				markClean();
				scripts.afterLoad();
				// As Desk's trigger_link_fields: a Link passed in (the "+" on a
				// connection) is set after the load events, as a change, so its
				// fetch_from fields fill and the form script's handler for it runs.
				// The scripts must be in first, or the value counts as loaded.
				if (!Object.keys(prefilledLinks).length) return;
				const stop = watch(
					scripts.ready,
					(ready) => {
						if (!ready) return;
						nextTick(() => stop());
						Object.assign(values, prefilledLinks);
					},
					{ immediate: true }
				);
			});
		},
		{ immediate: true }
	);
}

// --- Unsaved changes ----------------------------------------------------------
// "Not Saved" once the form differs from what it was loaded/saved as.
// The child-table grid's temporary row keys (__key) don't count as changes.
const snapshot = () =>
	JSON.stringify(values, (key, value) => (key === "__key" ? undefined : value));
const cleanSnapshot = ref(null);
function markClean() {
	cleanSnapshot.value = snapshot();
}
const isDirty = computed(() => cleanSnapshot.value !== null && snapshot() !== cleanSnapshot.value);

// The browser's own "leave site?" prompt for a hard navigation away.
function confirmLeaveIfDirty(e) {
	if (isDirty.value) e.preventDefault();
}
onMounted(() => window.addEventListener("beforeunload", confirmLeaveIfDirty));
onBeforeUnmount(() => window.removeEventListener("beforeunload", confirmLeaveIfDirty));

// --- Delete -------------------------------------------------------------------
const deletePermissionResource = isNew
	? null
	: useCall({
			url: "/api/v2/method/frappe.client.has_permission",
			method: "GET",
			params: { doctype, docname: name, perm_type: "delete" },
			transform: (data) => data?.has_permission,
	  });
const canDelete = computed(() => !!deletePermissionResource?.data);

// --- Connections ----------------------------------------------------------------
// Records linked to this one, as Desk's Connections tab shows them.
const connectionsResource = isNew
	? null
	: useCall({
			url: "/api/v2/method/foundation_vue_kit.api.get_form_connections",
			method: "GET",
			params: { doctype, name },
	  });
const connectionGroups = computed(() => connectionsResource?.data?.groups || []);

function openTab(idx) {
	activeTabIdx.value = idx;
}

// On a phone Save & New has no room beside Save in the header, so it goes in the menu.
const isPhone = useBreakpoints(breakpointsTailwind).smaller("sm");
const moreActions = computed(() => [
	...(isNew && isPhone.value && canSave.value
		? [{ label: "Save & New", icon: "lucide-copy-plus", onClick: () => save(true) }]
		: []),
	...scripts.menuItems.value.map((m) => ({ label: m.label, onClick: m.onClick })),
	...(!isNew && canDelete.value
		? [{ label: "Delete", icon: "lucide-trash-2", theme: "red", onClick: () => confirmDelete() }]
		: []),
]);

function confirmDelete() {
	dialog.danger({
		title: "Delete this record?",
		message: `This permanently deletes ${name}. This cannot be undone.`,
		onConfirm: async () => {
			await existingDoc.delete.submit();
			toast.success("Deleted");
			goBack();
		},
	});
}

async function copyRecordId() {
	try {
		await navigator.clipboard.writeText(name);
		toast.success("Record ID copied");
	} catch {
		toast.error("Could not copy the ID");
	}
}

// --- Validation -----------------------------------------------------------------
// Shown, mandatory (`reqd`, or `mandatory_depends_on` holding) and empty -
// checked here so every missing field is listed at once rather than the server
// rejecting them one by one. A Check is never "empty" (0 is an answer).
// Where each field is laid out, so a field in a hidden tab or section (by its
// depends_on, or hidden by a form script) isn't asked for.
const fieldPlaces = computed(() => {
	const places = new Map();
	for (const tab of tabs.value) {
		for (const section of tab.sections) {
			for (const column of section.columns) {
				for (const f of column) places.set(f.fieldname, { tab, section });
			}
		}
	}
	return places;
});
function isFieldShown(field) {
	const place = fieldPlaces.value.get(field.fieldname);
	return (
		!!place &&
		evaluateDependsOn(place.tab.dependsOn, values) &&
		evaluateDependsOn(place.section.dependsOn, values) &&
		evaluateDependsOn(field.depends_on, values)
	);
}

function missingRequiredFields() {
	return fields.value.filter((field) => {
		if (field.fieldtype === "Check") return false;
		if (!isFieldShown(field)) return false;
		const required =
			!!field.reqd ||
			(!!field.mandatory_depends_on &&
				evaluateDependsOn(field.mandatory_depends_on, values));
		if (!required) return false;
		const value = values[field.fieldname];
		if (Array.isArray(value)) return value.length === 0;
		return value === undefined || value === null || String(value).trim() === "";
	});
}

// Listed after a save attempt, then kept up to date as fields are filled, so
// the box empties itself instead of waiting for the next Save.
const showMissing = ref(false);
const missingFields = computed(() => (showMissing.value ? missingRequiredFields() : []));

function goToField(fieldname) {
	const idx = tabs.value.findIndex((tab) =>
		tab.sections.some((s) => s.columns.some((c) => c.some((f) => f.fieldname === fieldname)))
	);
	if (idx >= 0) openTab(idx);
	nextTick(() => {
		const el = document.querySelector(`[data-fieldname="${fieldname}"]`);
		if (!el) return;
		el.scrollIntoView({ behavior: "smooth", block: "center" });
		el.querySelector("input, textarea, button")?.focus({ preventScroll: true });
	});
}

async function validationErrors() {
	showMissing.value = true;
	if (missingFields.value.length) {
		return [`Required: ${missingFields.value.map((f) => f.label || f.fieldname).join(", ")}`];
	}
	const errors = [];
	for (const field of fields.value) {
		const validator = getValidatorForField(field);
		const error = validator && isFieldShown(field) ? validator(values[field.fieldname]) : "";
		if (error) errors.push(`${field.label}: ${error}`);
	}
	for (const table of tableFields.value) {
		if (!evaluateDependsOn(table.depends_on, values)) continue;
		errors.push(...(await childTableErrors(table, values[table.fieldname], values)));
	}
	return errors;
}

// --- fetch_from -----------------------------------------------------------------
// A field with fetch_from "customer.customer_name" copies that value from the
// linked record when the Link changes, as desk does. Values arriving from the
// server (load, save) are not "changes": the snapshot is reset in loadValues.
const fetchFromFields = computed(() =>
	fields.value.filter((f) => f.fetch_from && f.fetch_from.includes("."))
);
let linkSnapshot = {};
function syncLinkSnapshot() {
	linkSnapshot = {};
	for (const f of fetchFromFields.value) {
		const link = f.fetch_from.split(".")[0];
		linkSnapshot[link] = values[link] ?? null;
	}
}

async function runFetchFrom(link) {
	const linkField = fields.value.find((f) => f.fieldname === link);
	const targets = fetchFromFields.value.filter((f) => f.fetch_from.split(".")[0] === link);
	if (!linkField?.options || !targets.length) return;
	const value = values[link];
	if (!value) {
		// Desk clears fetched values with the link, except fetch_if_empty ones,
		// which may hold what the user typed.
		for (const t of targets) if (!t.fetch_if_empty) values[t.fieldname] = null;
		return;
	}
	try {
		const fetched = await call("frappe.client.get_value", {
			doctype: linkField.options,
			filters: value,
			fieldname: JSON.stringify(targets.map((t) => t.fetch_from.split(".")[1])),
		});
		if (values[link] !== value) return; // the link changed again meanwhile
		for (const t of targets) {
			if (t.fetch_if_empty && values[t.fieldname]) continue;
			values[t.fieldname] = fetched?.[t.fetch_from.split(".")[1]] ?? null;
		}
	} catch {
		// No read access to the linked record: leave the fields as they are.
	}
}

watch(
	() => fetchFromFields.value.map((f) => values[f.fetch_from.split(".")[0]] ?? null),
	() => {
		for (const f of fetchFromFields.value) {
			const link = f.fetch_from.split(".")[0];
			const now = values[link] ?? null;
			// First sight of this link (the meta arrived after the record): its
			// current value is the starting point, not a change.
			if (!(link in linkSnapshot)) {
				linkSnapshot[link] = now;
				continue;
			}
			if (now === linkSnapshot[link]) continue;
			linkSnapshot[link] = now;
			runFetchFrom(link);
		}
	}
);

// A server error names the field by its label ("... for field Phone"): open
// that field's tab so the user sees what to fix. The longest matching label
// wins, so "Library Books" beats "Library".
function goToFieldInError(error) {
	const text = [error?.messages, error?.message]
		.flat()
		.filter(Boolean)
		.join(" ")
		.replace(/<[^>]+>/g, "");
	const match = fields.value
		.filter((f) => f.label && text.includes(f.label))
		.sort((a, b) => b.label.length - a.label.length)[0];
	if (match) goToField(match.fieldname);
}

// --- Save -----------------------------------------------------------------------
const saving = ref(false);
const saveError = ref(null);

// The values to send: child rows lose the grid's temporary row keys.
function payload() {
	const doc = JSON.parse(JSON.stringify(values));
	delete doc.__offline;
	// Every table, hidden ones included: their rows go to the server too.
	const allTables = (metaResource.data?.fields || []).filter((f) => f.fieldtype === "Table");
	for (const table of allTables) {
		for (const row of doc[table.fieldname] || []) {
			// A new row's name is only its grid key, given for form scripts.
			if (row.name === row.__key && String(row.name).startsWith("new-")) delete row.name;
			delete row.__key;
		}
	}
	return doc;
}

const SAVED_OFFLINE = "Saved on this device. It will sync when you're online.";

// A record saved offline gets its real ID when it syncs: the form moves to it.
// With unsaved changes it stays, and the next save goes to the real record.
watch(
	() => (name ? offlineState.renamed[name] : null),
	async (realName) => {
		if (!realName) return;
		if (!isDirty.value) {
			router.replace({
				name: "DoctypeForm",
				params: { doctypeRoute: route.params.doctypeRoute, name: realName },
			});
			return;
		}
		const record = await getRecord(doctype, realName);
		values.name = realName;
		if (record?.modified) values.modified = record.modified;
	},
	{ immediate: true }
);

// An offline edit to this record just synced: show the server's copy, which
// drops the "Not synced" mark.
watch(
	() => offlineState.syncing,
	async (syncing) => {
		if (syncing || isNew || !values.__offline || isDirty.value || isTempName(name)) return;
		const record = await getRecord(doctype, name);
		if (record && !record.__offline) existingDoc?.reload();
	}
);

// Resolves true once saved (frm.save() in a form script waits on it).
async function save(andNew = false) {
	if (saving.value || !canSave.value) return false;
	saveError.value = null;
	if (isNew && isPromptNamed.value && !newDocName.value.trim()) {
		saveError.value = "Name is required.";
		return false;
	}
	saving.value = true;
	try {
		// Form scripts first, as in Desk: their validate may fill in fields the
		// required check below would otherwise stop at.
		if (!(await scripts.beforeSave())) return false;
		const errors = await validationErrors();
		if (errors.length) {
			saveError.value = errors.join("\n");
			errors.slice(0, 5).forEach((message) => toast.error(message));
			return false;
		}
		if (isNew) {
			const doc = { ...payload(), doctype };
			if (isPromptNamed.value) doc.name = newDocName.value.trim();
			const created = await call("frappe.client.insert", { doc });
			showMissing.value = false;
			// The saved record, so after_save scripts see its name.
			loadValues(created);
			markClean();
			await scripts.afterSave();
			if (created.__offline) toast.success(SAVED_OFFLINE);
			if (andNew) {
				if (!created.__offline) toast.success(`Created ${created.name}`);
				// A changed query gives a new address, so the form remounts blank.
				router.replace({
					name: "DoctypeNew",
					params: { doctypeRoute: route.params.doctypeRoute },
					query: { ...route.query, _: Date.now() },
				});
			} else {
				if (!created.__offline) toast.success("Created");
				router.replace({
					name: "DoctypeForm",
					params: { doctypeRoute: route.params.doctypeRoute, name: created.name },
				});
			}
		} else {
			// frappe.client.save (not the v2 PUT) so messages from Server Scripts
			// and controllers (frappe.msgprint) reach the message handler, and the
			// `modified` check refuses a save over someone else's newer edit.
			const saved = await call("frappe.client.save", { doc: { ...payload(), doctype } });
			await scripts.afterSave();
			// Saved under its real ID after it synced while open (see below).
			if (values.name && values.name !== name) {
				markClean();
				toast.success(saved?.__offline ? SAVED_OFFLINE : "Saved");
				router.replace({
					name: "DoctypeForm",
					params: { doctypeRoute: route.params.doctypeRoute, name: values.name },
				});
				return true;
			}
			await existingDoc.reload();
			showMissing.value = false;
			toast.success(saved?.__offline ? SAVED_OFFLINE : "Saved");
		}
		return true;
	} catch (e) {
		saveError.value = e;
		goToFieldInError(e);
		toast.error(
			String(e?.messages?.[0] || e?.message || "Could not save").replace(/<[^>]+>/g, "")
		);
		return false;
	} finally {
		saving.value = false;
	}
}

onKeyStroke(
	(e) => (e.key === "s" || e.key === "S") && (e.metaKey || e.ctrlKey),
	(e) => {
		e.preventDefault();
		save();
	}
);
</script>
