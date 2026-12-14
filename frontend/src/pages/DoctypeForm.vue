<template>
	<AppLayout>
		<!-- An app hook is waiting on something (form.freeze in hooks/formHooks.js):
      block the form with its message, as desk's freeze does. -->
		<div
			v-if="busyMessage"
			class="fixed inset-0 z-50 flex items-center justify-center bg-black/20"
			role="status"
			aria-live="polite"
		>
			<div class="rounded-md bg-surface-white px-4 py-3 text-sm text-ink-gray-8 shadow-lg">
				{{ busyMessage }}
			</div>
		</div>
		<PageHeader>
			<template #title>
				<div class="flex flex-wrap items-center gap-2">
					<Button variant="ghost" icon-left="lucide-arrow-left" @click="goBack"
						>Back</Button
					>
					<span class="hidden text-sm text-ink-gray-5 sm:inline">{{ doctype }}</span>
					<!-- The ID is what links and conversations refer to: click to copy. -->
					<Button
						v-if="!isNew && name"
						variant="subtle"
						icon-right="lucide-copy"
						class="font-mono"
						tooltip="Copy record ID"
						@click="copyRecordId"
					>
						{{ name }}
					</Button>
					<Badge v-else-if="isNew" label="New" />
					<Badge v-if="isDirty" theme="amber" label="Not Saved" />
				</div>
			</template>
			<template #actions>
				<Button
					v-if="!isNew && !loadError && canDelete"
					variant="subtle"
					theme="red"
					icon-left="lucide-trash-2"
					@click="confirmDelete"
				>
					Delete
				</Button>
				<Button
					v-if="!loadError"
					variant="solid"
					icon-left="lucide-save"
					:loading="saving"
					@click="save"
					>Save</Button
				>
			</template>
		</PageHeader>

		<FormConnections
			v-if="!isNew && !loadError && loaded && metaResource.data?.links?.length"
			:name="name"
			:links="metaResource.data.links"
		/>

		<div
			v-if="
				(metaResource.loading && !metaResource.data) || (!isNew && !loadError && !loaded)
			"
			class="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2"
		>
			<div v-for="i in 6" :key="i" class="space-y-1.5">
				<Skeleton class="h-3 w-1/3 rounded" />
				<Skeleton class="h-8 rounded" />
			</div>
		</div>
		<ErrorMessage v-else-if="loadError" :message="loadError" />

		<form v-else @submit.prevent="save">
			<!-- "Prompt"-named doctypes have no field behind their name: ask for it here,
      as desk's "Set Name" step does. -->
			<div v-if="isNew && isPromptNamed" class="mb-6 sm:w-1/2">
				<FormControl v-model="newDocName" type="text" label="Name" required />
			</div>

			<!-- A tab switcher only when the doctype has more than one tab. -->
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
							? 'border-ink-gray-9 text-ink-gray-9'
							: 'border-transparent text-ink-gray-5 hover:text-ink-gray-7'
					"
					@click="activeTabIdx = idx"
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
				<div v-if="segment.tables.length" class="my-6 space-y-6">
					<template v-for="field in segment.tables" :key="field.fieldname">
						<ChildTable
							v-if="evaluateDependsOn(field.depends_on, values)"
							v-model="values[field.fieldname]"
							:field="field"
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
import { onKeyStroke } from "@vueuse/core";
import {
	Badge,
	Button,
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
import FormTabSections from "@/components/FormTabSections.vue";
import FormConnections from "@/components/FormConnections.vue";
import { useMeta, useFormFields, useFormTabs, useTableFields } from "@/data/useMeta";
import { linkTitle, ensureTitlesForRows } from "@/data/linkTitles";
import { setPageTitle } from "@/data/pageTitle";
import { childTableErrors } from "@/utils/childRows";
import { defaultValues } from "@/utils/defaults";
import { evaluateDependsOn } from "@/utils/dependsOn";
import { getValidatorForField } from "@/utils/validation";
import { getFormHooks } from "@/hooks/formHooks";

const props = defineProps({
	doctype: { type: String, required: true },
	isNew: { type: Boolean, default: false },
	name: { type: String, default: null },
});
const { doctype, isNew, name } = props;

const route = useRoute();
const router = useRouter();

const metaResource = useMeta(doctype);
const fields = useFormFields(metaResource);
const tabs = useFormTabs(metaResource);
const tableFields = useTableFields(metaResource);

const existingDoc = isNew ? null : useDoc({ doctype, name });
const loadError = computed(() => metaResource.error || existingDoc?.error || null);

// `values` is what the form binds to: a plain reactive copy of the loaded doc
// (or of a new doc's defaults), so new and existing records look the same to
// the fields below.
const values = reactive({});
const loaded = ref(false);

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
	if (!value) return name;
	return field.fieldtype === "Link" ? linkTitle(field.options, value) : value;
});
watchEffect(() => setPageTitle(isNew ? `New ${doctype}` : recordTitle.value));

// --- Field changes: fetch_from and app hooks -----------------------------------
// What the form hands to an app's hooks (see hooks/formHooks.js).
const FETCH_DEPTH_LIMIT = 4;

// Messages from form.freeze(); the newest one is shown.
const busyMessages = ref([]);
const busyMessage = computed(() => busyMessages.value.at(-1)?.message || "");
// Entries are matched by id: once stored in a ref they are wrapped by Vue, so
// comparing the object itself with the one created here would never match and
// the message would stay on screen for good.
let nextBusyId = 0;
function freeze(message) {
	const id = nextBusyId++;
	busyMessages.value = [...busyMessages.value, { id, message }];
	return () => {
		busyMessages.value = busyMessages.value.filter((e) => e.id !== id);
	};
}

const formContext = {
	doctype,
	isNew,
	doc: values,
	getValue: (fieldname) => values[fieldname],
	setValue: (fieldname, value) => setValue(fieldname, value),
	call: (method, args) => call(method, args),
	freeze,
};

// The value each field had when last seen, so the watcher below tells a real
// change (typed or set by code) from a reload, and never reports one twice.
const lastSeen = {};
function syncLastSeen() {
	for (const field of fields.value) lastSeen[field.fieldname] = values[field.fieldname];
}

// `fetch_from` is "linkfield.sourcefield": when linkfield changes, copy that
// field of the linked record here, as desk does. { linkfield: [{ target,
// source, ifEmpty }] }
const fetchTargets = computed(() => {
	const map = {};
	for (const field of metaResource.data?.fields || []) {
		const [linkField, ...rest] = (field.fetch_from || "").split(".");
		if (!linkField || !rest.length) continue;
		(map[linkField] ||= []).push({
			target: field.fieldname,
			source: rest.join("."),
			ifEmpty: !!field.fetch_if_empty,
		});
	}
	return map;
});

async function runFetchFrom(fieldname, value, depth) {
	const targets = fetchTargets.value[fieldname];
	if (!targets || depth >= FETCH_DEPTH_LIMIT) return;
	const linkField = fields.value.find((f) => f.fieldname === fieldname);
	const linkDoctype =
		linkField?.fieldtype === "Dynamic Link" ? values[linkField.options] : linkField?.options;
	if (!linkDoctype) return;

	if (!value) {
		// Link cleared: so are the values copied from it.
		for (const t of targets) await setValue(t.target, null, depth + 1);
		return;
	}
	let row;
	try {
		row = await call("frappe.client.get_value", {
			doctype: linkDoctype,
			filters: value,
			fieldname: JSON.stringify([...new Set(targets.map((t) => t.source))]),
		});
	} catch (error) {
		console.error("fetch_from failed", fieldname, error);
		return;
	}
	// The user picked something else while this was loading.
	if (!row || values[fieldname] !== value) return;
	for (const t of targets) {
		if (t.ifEmpty && values[t.target]) continue;
		await setValue(t.target, row[t.source] ?? null, depth + 1);
	}
}

// A server error carries its message in `messages` (HTML); a script error in `message`.
function hookErrorMessage(error) {
	return String(error?.messages?.[0] || error?.message || "Something went wrong").replace(
		/<[^>]+>/g,
		""
	);
}

async function handleChange(fieldname, value, depth = 0) {
	lastSeen[fieldname] = value;
	await runFetchFrom(fieldname, value, depth);
	for (const hooks of getFormHooks(doctype)) {
		const handler = hooks.onChange?.[fieldname];
		if (!handler) continue;
		try {
			await handler(formContext, value);
		} catch (error) {
			console.error(`onChange hook for ${doctype}.${fieldname} failed`, error);
			toast.error(hookErrorMessage(error));
		}
	}
}

// Sets a field and resolves once its own handlers have run, so one change can
// be chained after another.
async function setValue(fieldname, value, depth = 0) {
	if (values[fieldname] === value) return;
	values[fieldname] = value;
	await handleChange(fieldname, value, depth);
}

watch(
	() => fields.value.map((f) => values[f.fieldname]),
	(current) => {
		if (!loaded.value) return;
		fields.value.forEach((field, i) => {
			if (current[i] !== lastSeen[field.fieldname])
				handleChange(field.fieldname, current[i]);
		});
	}
);

// A new record can start with a link already filled in (a default, or
// ?prid=... from a Connections "+"). Nothing "changes" then, so fetch_from has
// to be run for those links by hand, as desk does when it opens such a form.
async function fetchForPrefilledLinks() {
	for (const fieldname of Object.keys(fetchTargets.value)) {
		if (values[fieldname]) await runFetchFrom(fieldname, values[fieldname], 0);
	}
}

async function startNewRecord() {
	await fetchForPrefilledLinks();
	await runOnLoadHooks();
}

let onLoadRan = false;
async function runOnLoadHooks() {
	if (onLoadRan) return;
	onLoadRan = true;
	for (const hooks of getFormHooks(doctype)) {
		if (!hooks.onLoad) continue;
		try {
			await hooks.onLoad(formContext);
		} catch (error) {
			console.error(`onLoad hook for ${doctype} failed`, error);
			toast.error(hookErrorMessage(error));
		}
	}
}

// --- Loading ------------------------------------------------------------------
// Child rows are copied, not shared: editing a row must not mutate the loaded
// doc itself (which would re-fire this watcher and reload over unsaved edits).
function loadValues(doc) {
	for (const key of Object.keys(values)) delete values[key];
	for (const [key, value] of Object.entries(doc)) {
		values[key] = Array.isArray(value) ? JSON.parse(JSON.stringify(value)) : value;
	}
}

if (existingDoc) {
	watch(
		() => existingDoc.doc,
		(doc) => {
			if (!doc) return;
			loadValues(doc);
			syncLastSeen();
			loaded.value = true;
			nextTick(markClean);
			runOnLoadHooks();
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
			for (const [key, value] of Object.entries(route.query)) {
				if (fields.value.some((f) => f.fieldname === key)) start[key] = value;
			}
			for (const table of tableFields.value) start[table.fieldname] = [];
			loadValues(start);
			syncLastSeen();
			loaded.value = true;
			nextTick(markClean);
			startNewRecord();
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
function missingRequiredFields() {
	return fields.value.filter((field) => {
		if (field.fieldtype === "Check") return false;
		if (!evaluateDependsOn(field.depends_on, values)) return false;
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

const missingFields = ref([]);

function goToField(fieldname) {
	const idx = tabs.value.findIndex((tab) =>
		tab.sections.some((s) => s.columns.some((c) => c.some((f) => f.fieldname === fieldname)))
	);
	if (idx >= 0) activeTabIdx.value = idx;
	nextTick(() => {
		const el = document.querySelector(`[data-fieldname="${fieldname}"]`);
		if (!el) return;
		el.scrollIntoView({ behavior: "smooth", block: "center" });
		el.querySelector("input, textarea, button")?.focus({ preventScroll: true });
	});
}

async function validationErrors() {
	missingFields.value = missingRequiredFields();
	if (missingFields.value.length) {
		return [`Required: ${missingFields.value.map((f) => f.label || f.fieldname).join(", ")}`];
	}
	const errors = [];
	for (const field of fields.value) {
		const validator = getValidatorForField(field);
		const error =
			validator && evaluateDependsOn(field.depends_on, values)
				? validator(values[field.fieldname])
				: "";
		if (error) errors.push(`${field.label}: ${error}`);
	}
	for (const table of tableFields.value) {
		if (!evaluateDependsOn(table.depends_on, values)) continue;
		errors.push(...(await childTableErrors(table, values[table.fieldname], values)));
	}
	return errors;
}

// --- Save -----------------------------------------------------------------------
const saving = ref(false);
const saveError = ref(null);

// The values to send: child rows lose the grid's temporary row keys.
function payload() {
	const doc = JSON.parse(JSON.stringify(values));
	for (const table of tableFields.value) {
		for (const row of doc[table.fieldname] || []) delete row.__key;
	}
	return doc;
}

async function save() {
	if (saving.value) return;
	saveError.value = null;
	if (isNew && isPromptNamed.value && !newDocName.value.trim()) {
		saveError.value = "Name is required.";
		return;
	}
	const errors = await validationErrors();
	if (errors.length) {
		saveError.value = errors.join("\n");
		errors.slice(0, 5).forEach((message) => toast.error(message));
		return;
	}
	saving.value = true;
	try {
		if (isNew) {
			const doc = { ...payload(), doctype };
			if (isPromptNamed.value) doc.name = newDocName.value.trim();
			const created = await call("frappe.client.insert", { doc });
			markClean();
			toast.success("Created");
			router.replace({
				name: "DoctypeForm",
				params: { doctypeRoute: route.params.doctypeRoute, name: created.name },
			});
		} else {
			await existingDoc.setValue.submit(payload());
			toast.success("Saved");
		}
	} catch (e) {
		saveError.value = e;
		toast.error(
			String(e?.messages?.[0] || e?.message || "Could not save").replace(/<[^>]+>/g, "")
		);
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
