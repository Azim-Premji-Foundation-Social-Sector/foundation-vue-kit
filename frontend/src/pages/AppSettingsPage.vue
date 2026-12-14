<template>
	<AppLayout>
		<PageHeader
			description="Pick which of the 10 built-in login page designs this app shows at /login."
		>
			<template #title>
				<h1 class="text-lg font-medium text-ink-gray-9">App Settings</h1>
			</template>
			<template #actions>
				<Button variant="solid" :loading="saving" @click="save">Save</Button>
			</template>
		</PageHeader>

		<div v-if="loading" class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
			<Skeleton v-for="i in 3" :key="i" class="h-40 rounded-lg" />
		</div>

		<template v-else>
			<ErrorMessage :message="error" />

			<h2 class="mb-2 text-base font-medium text-ink-gray-9">Home screen</h2>
			<div class="mb-8 grid items-end gap-4 sm:grid-cols-2">
				<FormControl
					v-model="homeLayout"
					type="select"
					label="Home Layout"
					:options="['Cards', 'Desktop icons', 'Desktop icons (drill-down)']"
					description="Cards: each module is a card of tiles. Desktop icons: one icon per module, opening it with its sidebar. Drill-down: one icon per module, opening a screen with one icon per form."
				/>
				<FormControl
					v-model="hideUnreadable"
					type="checkbox"
					label="Hide items the user cannot read"
				/>
			</div>

			<h2 class="mb-2 text-base font-medium text-ink-gray-9">Login page</h2>
			<div class="mb-6 grid gap-4 sm:grid-cols-2">
				<FormControl v-model="loginHeadline" type="text" label="Login Headline" />
				<FormControl v-model="loginDescription" type="text" label="Login Description" />
			</div>

			<div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
				<button
					v-for="style in LOGIN_STYLES"
					:key="style.value"
					type="button"
					class="rounded-lg border p-3 text-left transition"
					:class="
						selectedStyle === style.value
							? 'border-ink-gray-9 ring-2 ring-ink-gray-9'
							: 'border-outline-gray-1 hover:border-outline-gray-3'
					"
					@click="selectedStyle = style.value"
				>
					<div class="flex items-center justify-between">
						<span class="text-sm font-medium text-ink-gray-9"
							>{{ style.value }}. {{ style.label }}</span
						>
						<LucideIcon
							v-if="selectedStyle === style.value"
							name="lucide-check-circle-2"
							class="h-4 w-4 text-ink-gray-9"
						/>
					</div>
					<div class="mt-2 h-20 overflow-hidden rounded" :class="style.preview" />
				</button>
			</div>

			<p class="mt-6 text-sm text-ink-gray-5">
				Preview:
				<a
					:href="previewUrl"
					target="_blank"
					rel="noopener"
					class="text-ink-gray-9 underline"
					>open the login page in a new tab</a
				>
				after saving to see it live.
			</p>
		</template>
	</AppLayout>
</template>

<script setup>
import { onMounted, ref } from "vue";
import { Button, ErrorMessage, FormControl, Skeleton, call } from "frappe-ui";
import AppLayout from "@/layouts/AppLayout.vue";
import PageHeader from "@/components/PageHeader.vue";
import LucideIcon from "@/components/LucideIcon.vue";
import { brandingResource } from "@/data/branding";
import { modulesResource } from "@/data/modules";
import { setPageTitle } from "@/data/pageTitle";

setPageTitle("App Settings");

const LOGIN_STYLES = [
	{
		value: 1,
		label: "Brand Panel with Preview Card",
		preview: "bg-gradient-to-br from-gray-900 to-gray-700",
	},
	{
		value: 2,
		label: "Hero Panel with Dashboard Mockup",
		preview: "bg-gradient-to-br from-sky-50 via-white to-sky-50",
	},
	{ value: 3, label: "Centered Minimal Card", preview: "bg-gray-50" },
	{ value: 4, label: "Dark SSO Screen", preview: "bg-gray-950" },
	{
		value: 5,
		label: "Brand Panel with Stats",
		preview: "bg-gradient-to-br from-emerald-700 to-teal-800",
	},
];

const loading = ref(true);
const saving = ref(false);
const error = ref(null);
const selectedStyle = ref(1);
const loginHeadline = ref("");
const loginDescription = ref("");
const homeLayout = ref("Cards");
const hideUnreadable = ref(false);
const previewUrl = `${window.location.origin}/login`;

onMounted(async () => {
	try {
		const doc = await call("frappe.client.get", { doctype: "App Setting" });
		selectedStyle.value = parseInt((doc.login_page_style || "1").split(" ", 1)[0], 10) || 1;
		loginHeadline.value = doc.login_headline || "";
		loginDescription.value = doc.login_description || "";
		homeLayout.value = doc.home_layout || "Cards";
		hideUnreadable.value = !!doc.hide_unreadable_items;
	} catch (e) {
		error.value = e;
	} finally {
		loading.value = false;
	}
});

async function save() {
	saving.value = true;
	error.value = null;
	try {
		const style = LOGIN_STYLES.find((s) => s.value === selectedStyle.value);
		await call("frappe.client.set_value", {
			doctype: "App Setting",
			name: "App Setting",
			fieldname: {
				login_page_style: `${style.value} - ${style.label}`,
				login_headline: loginHeadline.value,
				login_description: loginDescription.value,
				home_layout: homeLayout.value,
				hide_unreadable_items: hideUnreadable.value ? 1 : 0,
			},
		});
		brandingResource.reload?.();
		modulesResource.reload?.();
	} catch (e) {
		error.value = e;
	} finally {
		saving.value = false;
	}
}
</script>
