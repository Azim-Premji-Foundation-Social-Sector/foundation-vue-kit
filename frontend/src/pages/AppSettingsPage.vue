<template>
	<AppLayout>
		<PageHeader>
			<template #title>
				<div class="flex items-center gap-2">
					<h1 class="text-lg font-medium text-ink-gray-9">App Settings</h1>
					<Badge v-if="isDirty" theme="amber" label="Not Saved" />
				</div>
			</template>
			<template #actions>
				<Button variant="solid" class="btn-brand" :loading="saving" :disabled="loading" @click="save">
					Save
				</Button>
			</template>
		</PageHeader>

		<div v-if="loading" class="space-y-4">
			<Skeleton v-for="i in 3" :key="i" class="h-32 rounded-lg" />
		</div>

		<template v-else>
			<ErrorMessage class="mb-4" :message="error" />

			<nav class="mb-2 flex flex-wrap gap-2" aria-label="Sections">
				<Button
					v-for="section in SECTIONS.filter((x) => x.id !== 'offline' || hasOfflineField)"
					:key="section.id"
					variant="subtle"
					size="sm"
					@click="jumpTo(section.id)"
				>
					{{ section.label }}
				</Button>
			</nav>

			<section :id="SECTIONS[0].id" class="scroll-mt-4 border-b border-outline-gray-1 py-6">
				<h2 class="mb-4 text-base font-medium text-ink-gray-9">Branding</h2>
				<div class="grid gap-x-6 gap-y-5 sm:grid-cols-3">
					<FormControl
						v-model="form.app_name"
						type="text"
						label="App Name"
						placeholder="Foundation Vue Kit"
					/>
					<FormControl
						v-model="form.organisation_name"
						type="text"
						label="Organisation Name"
						:placeholder="form.app_name || 'Same as App Name'"
					/>
					<div class="hidden sm:block" />

					<div v-for="slot in IMAGE_SLOTS" :key="slot.key">
						<FormLabel :label="slot.label" class="mb-1.5" />
						<div class="flex items-center gap-3">
							<div
								class="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-outline-gray-2"
								:class="slot.dark ? 'bg-gray-900' : 'bg-surface-base'"
							>
								<img
									v-if="form[slot.key]"
									:src="form[slot.key]"
									:alt="slot.label"
									class="object-contain"
									:class="slot.small ? 'h-6 w-6' : 'max-h-10 max-w-10'"
								/>
								<LucideIcon
									v-else
									name="lucide-image"
									class="h-5 w-5"
									:class="slot.dark ? 'text-gray-500' : 'text-ink-gray-4'"
								/>
							</div>
							<!-- Public: the login page and the browser tab show these to people
							not yet signed in. frappe-ui uploads private files by default. -->
							<FileUploader
								file-types="image/*"
								:private="false"
								doctype="App Setting"
								docname="App Setting"
								:fieldname="slot.key"
								@success="(file) => (form[slot.key] = file.file_url)"
							>
								<template
									#default="{ uploading, progress, openFileSelector, error: uploadError }"
								>
									<div class="flex items-center gap-1">
										<Button :loading="uploading" @click="openFileSelector">
											{{
												uploading
													? `Uploading ${progress}%`
													: form[slot.key]
													? "Change"
													: "Upload"
											}}
										</Button>
										<Button
											v-if="form[slot.key] && !uploading"
											variant="ghost"
											@click="form[slot.key] = null"
										>
											Remove
										</Button>
									</div>
									<ErrorMessage class="mt-1.5" :message="uploadError" />
								</template>
							</FileUploader>
						</div>
					</div>
				</div>
			</section>

			<section :id="SECTIONS[1].id" class="scroll-mt-4 border-b border-outline-gray-1 py-6">
				<h2 class="mb-4 text-base font-medium text-ink-gray-9">Theme</h2>
				<div class="grid gap-x-6 gap-y-5 sm:grid-cols-3">
					<FormControl
						v-model="form.default_theme"
						type="select"
						label="Default Theme"
						:options="['Light', 'Dark', 'System']"
					/>
					<div class="sm:col-span-2">
						<span class="mb-1.5 block text-xs text-ink-gray-5">Brand Colour</span>
						<div class="flex flex-wrap items-center gap-2">
							<button
								v-for="color in BRAND_SWATCHES"
								:key="color.value"
								type="button"
								:title="color.name"
								class="h-7 w-7 rounded-md outline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-gray-900"
								:class="form.brand_color === color.value && 'ring-2 ring-gray-900 ring-offset-2'"
								:style="{ backgroundColor: color.value }"
								:aria-label="color.name"
								:aria-pressed="form.brand_color === color.value"
								@click="form.brand_color = color.value"
							/>
							<input
								v-model="form.brand_color"
								type="color"
								class="h-7 w-9 cursor-pointer rounded-md border-0 bg-transparent p-0"
								aria-label="Pick any colour"
							/>
							<span class="font-mono text-xs text-ink-gray-5">{{ form.brand_color }}</span>
						</div>
					</div>
				</div>
			</section>

			<section :id="SECTIONS[2].id" class="scroll-mt-4 border-b border-outline-gray-1 py-6">
				<div class="mb-4 flex items-center justify-between gap-3">
					<h2 class="text-base font-medium text-ink-gray-9">Login Page</h2>
					<Button
						variant="ghost"
						size="sm"
						icon-right="lucide-external-link"
						:href="previewUrl"
					>
						Open login page
					</Button>
				</div>
				<div class="mb-5 grid gap-x-6 gap-y-5 sm:grid-cols-2">
					<FormControl v-model="form.login_headline" type="text" label="Headline" />
					<FormControl v-model="form.login_description" type="text" label="Description" />
				</div>

				<FormLabel label="Design" class="mb-1.5" />
				<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
					<button
						v-for="style in LOGIN_STYLES"
						:key="style.value"
						type="button"
						class="rounded-lg border p-3 text-left transition-colors"
						:class="
							form.login_page_style === style.value
								? 'border-outline-gray-5 ring-1 ring-outline-gray-5'
								: 'border-outline-gray-1 hover:border-outline-gray-3'
						"
						:aria-pressed="form.login_page_style === style.value"
						@click="form.login_page_style = style.value"
					>
						<div class="flex items-center justify-between gap-2">
							<span class="text-sm font-medium text-ink-gray-9">
								{{ style.value }}. {{ style.label }}
							</span>
							<LucideIcon
								v-if="form.login_page_style === style.value"
								name="lucide-circle-check"
								class="h-4 w-4 shrink-0 text-ink-gray-9"
							/>
						</div>
						<div class="mt-2 h-16 overflow-hidden rounded-3" :class="style.preview" />
					</button>
				</div>
			</section>

			<!-- Only once migrate has added the field: saving it before would fail. -->
			<section v-if="hasOfflineField" :id="SECTIONS[3].id" class="scroll-mt-4 py-6">
				<h2 class="mb-4 text-base font-medium text-ink-gray-9">Offline</h2>
				<FormControl v-model="form.enable_offline_mode" type="checkbox" label="Enable Offline Mode" />
			</section>
		</template>
	</AppLayout>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from "vue";
import { useEventListener } from "@vueuse/core";
import {
	Badge,
	Button,
	ErrorMessage,
	FileUploader,
	FormControl,
	FormLabel,
	Skeleton,
	call,
	toast,
} from "frappe-ui";
import AppLayout from "@/layouts/AppLayout.vue";
import PageHeader from "@/components/PageHeader.vue";
import LucideIcon from "@/components/LucideIcon.vue";
import { brandingResource } from "@/data/branding";
import { setPageTitle } from "@/data/pageTitle";

setPageTitle("App Settings");

const SECTIONS = [
	{ id: "branding", label: "Branding" },
	{ id: "theme", label: "Theme" },
	{ id: "login-page", label: "Login Page" },
	{ id: "offline", label: "Offline" },
];

const IMAGE_SLOTS = [
	{ key: "app_logo", label: "App Logo" },
	{ key: "app_logo_dark", label: "App Logo for Dark Theme (optional)", dark: true },
	{ key: "favicon", label: "Favicon", small: true },
];

// Keep in step with the options of App Setting's login_page_style field.
const LOGIN_STYLES = [
	{
		value: 1,
		label: "Brand Panel with Preview Card",
		preview: "bg-gradient-to-br from-gray-900 to-gray-700",
	},
	{
		value: 2,
		label: "Hero Panel with Dashboard Mockup",
		preview: "bg-gradient-to-br from-blue-50 via-white to-blue-50",
	},
	{ value: 3, label: "Centered Minimal Card", preview: "bg-gray-50" },
	{ value: 4, label: "Dark SSO Screen", preview: "bg-gray-950" },
	{
		value: 5,
		label: "Brand Panel with Stats",
		preview: "bg-gradient-to-br from-green-700 to-teal-800",
	},
];

// Deep shades only: white text sits on the brand colour, so each of these keeps
// a contrast of at least 5.9:1 (4.5:1 is the readable minimum).
const BRAND_SWATCHES = [
	{ name: "Blue", value: "#1e4f9c" },
	{ name: "Navy", value: "#1f3a68" },
	{ name: "Indigo", value: "#3f4aa8" },
	{ name: "Violet", value: "#5b3a9c" },
	{ name: "Plum", value: "#7a2e6b" },
	{ name: "Rose", value: "#a3214f" },
	{ name: "Red", value: "#b23b1e" },
	{ name: "Rust", value: "#a14a14" },
	{ name: "Amber", value: "#8a5a00" },
	{ name: "Olive", value: "#56661c" },
	{ name: "Green", value: "#2f6b3a" },
	{ name: "Teal", value: "#0f6e66" },
	{ name: "Cyan", value: "#0b6585" },
	{ name: "Slate", value: "#3d4a5c" },
	{ name: "Charcoal", value: "#2b2f36" },
];

const FIELDS = [
	"app_name",
	"organisation_name",
	"app_logo",
	"app_logo_dark",
	"favicon",
	"default_theme",
	"brand_color",
	"login_page_style",
	"login_headline",
	"login_description",
];

const loading = ref(true);
const hasOfflineField = ref(false);
const saving = ref(false);
const error = ref(null);
const form = reactive(Object.fromEntries(FIELDS.map((f) => [f, null])));
const savedSnapshot = ref("");
const isDirty = computed(() => !loading.value && JSON.stringify(form) !== savedSnapshot.value);
const previewUrl = `${window.location.origin}/login`;

function jumpTo(id) {
	document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
}

onMounted(async () => {
	try {
		const doc = await call("frappe.client.get", { doctype: "App Setting" });
		for (const field of FIELDS) form[field] = doc[field] ?? null;
		// Stored as "1 - Brand Panel with Preview Card"; the cards work with the number.
		form.login_page_style =
			parseInt(String(doc.login_page_style || "1").split(" ", 1)[0], 10) || 1;
		form.default_theme = doc.default_theme || "Light";
		form.brand_color = (doc.brand_color || BRAND_SWATCHES[0].value).toLowerCase();
		hasOfflineField.value = "enable_offline_mode" in doc;
		if (hasOfflineField.value) form.enable_offline_mode = Boolean(doc.enable_offline_mode ?? 1);
		savedSnapshot.value = JSON.stringify(form);
	} catch (e) {
		error.value = e;
	} finally {
		loading.value = false;
	}
});

async function save() {
	if (saving.value || loading.value) return;
	saving.value = true;
	error.value = null;
	try {
		const style = LOGIN_STYLES.find((s) => s.value === form.login_page_style);
		await call("frappe.client.set_value", {
			doctype: "App Setting",
			name: "App Setting",
			fieldname: {
				...form,
				app_name: form.app_name?.trim() || null,
				organisation_name: form.organisation_name?.trim() || null,
				login_page_style: `${style.value} - ${style.label}`,
				...(hasOfflineField.value ? { enable_offline_mode: form.enable_offline_mode ? 1 : 0 } : {}),
			},
		});
		// Offline mode is read when the app loads (it decides how every request is made).
		const offlineChanged =
			hasOfflineField.value &&
			JSON.parse(savedSnapshot.value).enable_offline_mode !== form.enable_offline_mode;
		savedSnapshot.value = JSON.stringify(form);
		// The header, sidebar and browser tab read branding from this resource:
		// refresh it so a new name or logo shows at once, not on the next load.
		brandingResource.fetch();
		toast.success(offlineChanged ? "Saved. Reload the app to apply the offline change." : "Saved");
	} catch (e) {
		error.value = e;
	} finally {
		saving.value = false;
	}
}

useEventListener(document, "keydown", (event) => {
	if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
		event.preventDefault();
		save();
	}
});
</script>
