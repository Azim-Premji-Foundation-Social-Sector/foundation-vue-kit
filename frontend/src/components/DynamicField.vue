<template>
	<template v-if="isVisible">
		<TableMultiSelectField
			v-if="controlType === 'table-multiselect'"
			:field="effField"
			:disabled="isReadOnly"
			:model-value="modelValue"
			@update:model-value="emit('update:modelValue', $event)"
		/>

		<div v-else-if="controlType === 'attach'">
			<FormLabel :label="field.label" :required="isRequired" class="mb-1.5" />
			<div
				v-if="modelValue"
				class="flex items-center gap-3 rounded-lg border border-outline-gray-2 p-2"
			>
				<img
					v-if="isImageField"
					:src="safeFileUrl"
					alt=""
					class="h-20 w-28 flex-shrink-0 rounded-3 object-cover"
				/>
				<span
					v-else
					class="lucide-paperclip size-4 flex-shrink-0 text-ink-gray-5"
					aria-hidden="true"
				/>
				<a
					:href="safeFileUrl"
					target="_blank"
					rel="noopener"
					class="min-w-0 flex-1 truncate text-sm text-ink-gray-7 hover:underline"
				>
					{{ fileName }}
				</a>
				<Button
					v-if="!isReadOnly"
					variant="ghost"
					icon="lucide-x"
					tooltip="Remove file"
					aria-label="Remove file"
					@click="emit('update:modelValue', null)"
				/>
			</div>
			<FileUploader
				v-else-if="!isReadOnly"
				:file-types="isImageField ? 'image/*' : undefined"
				:doctype="doctype || undefined"
				:docname="docname || undefined"
				@success="(file) => emit('update:modelValue', file.file_url)"
			>
				<template #default="{ uploading, progress, openFileSelector, error }">
					<div class="flex flex-wrap gap-2">
						<!-- A file already on the site, as Desk's Library tab offers. -->
						<Button
							variant="outline"
							icon-left="lucide-folder-open"
							:disabled="uploading"
							@click="pickerOpen = true"
						>
							Choose from files
						</Button>
						<Button
							v-if="allowUpload"
							variant="ghost"
							icon-left="lucide-upload"
							:loading="uploading"
							@click="openFileSelector"
						>
							{{ uploading ? `Uploading ${progress}%` : "Upload new" }}
						</Button>
					</div>
					<ErrorMessage class="mt-1.5" :message="error" />
				</template>
			</FileUploader>
			<FilePickerDialog
				v-if="!isReadOnly"
				v-model="pickerOpen"
				:images-only="isImageField"
				@select="(url) => emit('update:modelValue', url)"
			/>
			<p v-else class="text-sm text-ink-gray-5">No file attached</p>
			<p
				v-if="field.description"
				class="mt-1.5 whitespace-pre-line text-p-xs text-ink-gray-5"
			>
				{{ field.description }}
			</p>
		</div>

		<PhoneField
			v-else-if="controlType === 'phone'"
			:label="field.label"
			:required="isRequired"
			:disabled="isReadOnly"
			:model-value="modelValue"
			@update:model-value="emit('update:modelValue', $event)"
		/>

		<RatingField
			v-else-if="controlType === 'rating'"
			:label="field.label"
			:required="isRequired"
			:disabled="isReadOnly"
			:options="field.options"
			:model-value="modelValue"
			@update:model-value="emit('update:modelValue', $event)"
		/>

		<!-- Keyed by the target doctype: a Dynamic Link's can change. -->
		<LinkField
			v-else-if="controlType === 'link' && linkField.options"
			:key="linkField.options"
			:field="linkField"
			:filters="linkFilters"
			:get-query="getQuery"
			:reference-doctype="field.parent || doctype"
			:disabled="isReadOnly"
			:model-value="modelValue"
			@update:model-value="emit('update:modelValue', $event)"
		/>
		<FormControl
			v-else-if="controlType === 'link'"
			type="text"
			:label="field.label"
			:required="isRequired"
			disabled
			placeholder="Pick the document type first"
			:model-value="modelValue"
		/>

		<FormControl
			v-else-if="controlType === 'checkbox'"
			type="checkbox"
			:label="field.label"
			:description="field.description"
			:disabled="isReadOnly"
			:model-value="!!modelValue"
			@update:model-value="emit('update:modelValue', $event ? 1 : 0)"
		/>

		<!-- Every other fieldtype maps onto one FormControl type. Format errors
    (email, phone...) show once the field has been left at least once. -->
		<div v-else @focusout="touched = true">
			<FormControl
				:type="controlType"
				:label="field.label"
				:description="field.description"
				:required="isRequired"
				:disabled="isReadOnly"
				:options="
					controlType === 'select' || controlType === 'combobox'
						? selectOptions
						: undefined
				"
				:error="touched ? validationError : ''"
				:model-value="displayValue"
				@update:model-value="onInput"
			/>
		</div>
	</template>
</template>

<script setup>
import { computed, ref } from "vue";
import { Button, ErrorMessage, FileUploader, FormControl, FormLabel } from "frappe-ui";
import FilePickerDialog from "@/components/FilePickerDialog.vue";
import LinkField from "@/components/LinkField.vue";
import PhoneField from "@/components/PhoneField.vue";
import RatingField from "@/components/RatingField.vue";
import TableMultiSelectField from "@/components/TableMultiSelectField.vue";
import { getValidatorForField } from "@/utils/validation";
import { evaluateDependsOn } from "@/utils/dependsOn";

const props = defineProps({
	field: { type: Object, required: true },
	modelValue: { default: null },
	// The document the field belongs to - attachments are linked to it.
	doctype: { type: String, default: null },
	docname: { type: String, default: null },
	// The other values on the same document/row: read by depends_on,
	// mandatory_depends_on, link_filters and Dynamic Link.
	siblingValues: { type: Object, default: () => ({}) },
	// For a field in a child-table row: the parent form's values (`parent` in
	// depends_on / link_filters, as in desk).
	parentValues: { type: Object, default: () => ({}) },
	// The whole row/form is being viewed, not edited.
	readOnly: { type: Boolean, default: false },
});
const emit = defineEmits(["update:modelValue"]);
const pickerOpen = ref(false);

// The kit's own settings (logo, module and workspace icons) take only files
// already on the site; records' own attachments can still be uploaded.
const PICK_ONLY_DOCTYPES = ["App Setting", "App Module Setting", "App Module Workspace"];
const allowUpload = computed(
	() => !PICK_ONLY_DOCTYPES.includes(props.field.parent || props.doctype)
);

const isVisible = computed(() =>
	evaluateDependsOn(props.field.depends_on, props.siblingValues, props.parentValues)
);
const isRequired = computed(
	() =>
		!!props.field.reqd ||
		(!!props.field.mandatory_depends_on &&
			evaluateDependsOn(
				props.field.mandatory_depends_on,
				props.siblingValues,
				props.parentValues
			))
);
const effField = computed(() => ({ ...props.field, reqd: isRequired.value ? 1 : 0 }));
const isReadOnly = computed(
	() =>
		!!props.field.read_only ||
		props.readOnly ||
		(!!props.field.read_only_depends_on &&
			evaluateDependsOn(
				props.field.read_only_depends_on,
				props.siblingValues,
				props.parentValues
			))
);

const NUMBER_FIELDTYPES = new Set(["Int", "Long Int", "Float", "Currency", "Percent"]);

const controlType = computed(() => {
	switch (props.field.fieldtype) {
		case "Select":
			return "select";
		case "Autocomplete":
			return "combobox";
		case "Check":
			return "checkbox";
		case "Small Text":
		case "Text":
		case "Long Text":
		case "Code":
		case "JSON":
		case "Markdown Editor":
		case "Text Editor":
		case "HTML Editor":
			return "textarea";
		case "Int":
		case "Long Int":
		case "Float":
		case "Currency":
		case "Percent":
			return "number";
		case "Date":
			return "date";
		case "Datetime":
			return "datetime";
		case "Time":
			return "time";
		case "Password":
			return "password";
		case "Phone":
			return "phone";
		case "Rating":
			return "rating";
		case "Attach":
		case "Attach Image":
			return "attach";
		case "Table MultiSelect":
			return "table-multiselect";
		case "Link":
		case "Dynamic Link":
			return "link";
		default:
			return "text";
	}
});

// Every Select gets a blank entry, so a picked value can always be cleared
// (a required field still can't be saved empty).
const selectOptions = computed(() => {
	const opts = (props.field.options || "")
		.split("\n")
		.map((v) => v.trim())
		.filter(Boolean)
		.map((v) => ({ label: v, value: v }));
	return [{ label: "Select option", value: "" }, ...opts];
});

// The pickers want '' rather than null for "no value".
const displayValue = computed(
	() => props.modelValue ?? (controlType.value === "select" ? "" : props.modelValue)
);

function onInput(value) {
	if (NUMBER_FIELDTYPES.has(props.field.fieldtype)) {
		if (value === "" || value == null) return emit("update:modelValue", null);
		const number =
			props.field.fieldtype === "Int" || props.field.fieldtype === "Long Int"
				? parseInt(value, 10)
				: parseFloat(value);
		return emit("update:modelValue", Number.isNaN(number) ? null : number);
	}
	emit(
		"update:modelValue",
		value === "" && ["date", "datetime", "time"].includes(controlType.value) ? null : value
	);
}

// Dynamic Link's `options` names a sibling field holding the target doctype;
// LinkField only ever sees a plain Link with that doctype resolved.
const linkField = computed(() =>
	props.field.fieldtype === "Dynamic Link"
		? { ...effField.value, options: props.siblingValues[props.field.options] }
		: effField.value
);

// link_filters (set in the DocType editor's Link "Filters") is a JSON list of
// [doctype, fieldname, operator, value] tuples, where value may be
// "eval:doc.<field>" (a sibling field) or "eval:parent.<field>" (the parent
// form, from a child row).
const linkFilters = computed(() => {
	if (!props.field.link_filters) return {};
	let tuples;
	try {
		tuples = JSON.parse(props.field.link_filters);
	} catch {
		return {};
	}
	const result = {};
	for (const [, fieldname, operator, rawValue] of tuples) {
		let value = rawValue;
		if (typeof value === "string" && value.startsWith("eval:doc.")) {
			value = props.siblingValues[value.slice("eval:doc.".length)];
		} else if (typeof value === "string" && value.startsWith("eval:parent.")) {
			value = props.parentValues?.[value.slice("eval:parent.".length)];
		}
		result[fieldname] = operator === "=" ? value : [operator, value];
	}
	return result;
});

// A Desk form script's set_query for this field, asked when the list opens.
const getQuery = computed(() =>
	typeof props.field.__get_query === "function"
		? () => props.field.__get_query(props.siblingValues)
		: null
);

const isImageField = computed(() => props.field.fieldtype === "Attach Image");
// Only a stored file or a web address may become a link.
const safeFileUrl = computed(() =>
	/^(\/files\/|\/private\/files\/|https?:\/\/)/.test(String(props.modelValue || ""))
		? props.modelValue
		: "#"
);
const fileName = computed(() => {
	const last = String(props.modelValue || "")
		.split("/")
		.pop();
	try {
		return decodeURIComponent(last);
	} catch {
		return last;
	}
});

const validator = getValidatorForField(props.field);
const touched = ref(false);
const validationError = computed(() => (validator ? validator(props.modelValue) : ""));
</script>
