<template>
	<Sidebar
		v-model:collapsed="collapsed"
		:collapsible="!embedded"
		:width="embedded ? '100%' : undefined"
	>
		<SidebarHeader
			v-if="showHeader"
			:title="appName"
			:subtitle="session.full_name || session.user || ''"
			:logo="appLogo || undefined"
			:menu-items="menuItems"
		/>

		<div
			class="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-2 pb-2"
			:class="{ 'pt-2': !showHeader }"
		>
			<SidebarItem
				label="Home"
				icon="lucide-house"
				:route="{ name: 'Home' }"
				:active="route.name === 'Home'"
			/>

			<!-- The open module's rows: Links (optionally indented under the row
      above), Pages, Section Break headings and Spacers - see App Module Setting. -->
			<SidebarSection
				v-for="mod in shownModules"
				:key="mod.label"
				:label="mod.label"
				class="mt-2"
			>
				<!-- One page per Desk workspace the module lists, above its DocTypes. -->
				<SidebarItem
					v-for="(ws, index) in mod.workspaces || []"
					:key="ws.name"
					:label="ws.label"
					:icon="moduleIcon(ws.icon, mod.icon)"
					:route="{ name: 'ModulePage', params: { moduleName: mod.name, workspaceName: ws.name } }"
					:active="
						route.name === 'ModulePage' &&
						route.params.moduleName === mod.name &&
						(route.params.workspaceName ? route.params.workspaceName === ws.name : index === 0)
					"
				/>
				<template v-for="row in moduleRows(mod)" :key="row.key">
					<div v-if="row.spacer" class="h-2" />
					<SidebarLabel v-else-if="row.heading">{{ row.label }}</SidebarLabel>
					<div
						v-else
						:class="
							row.indent && !collapsed
								? 'ml-4 border-l-2 border-outline-gray-2 pl-1'
								: ''
						"
					>
						<SidebarItem
							:label="row.label"
							:icon="row.icon"
							:route="row.route"
							:active="row.active"
						/>
					</div>
				</template>
			</SidebarSection>
		</div>

		<div v-if="!embedded" class="flex flex-col gap-1 px-2 pb-2">
			<div
				class="flex items-center gap-2 rounded px-1 py-1.5"
				:class="{ 'justify-center': collapsed }"
			>
				<Avatar
					:image="session.user_image"
					:label="session.full_name || session.user"
					size="sm"
				/>
				<span v-if="!collapsed" class="min-w-0 flex-1">
					<span class="block truncate text-sm font-medium text-ink-gray-8">{{
						session.full_name || session.user
					}}</span>
					<span class="block truncate text-xs text-ink-gray-5">{{ session.user }}</span>
				</span>
			</div>
			<SidebarCollapseToggle />
		</div>
	</Sidebar>
</template>

<script setup>
import { computed, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import {
	Avatar,
	Sidebar,
	SidebarCollapseToggle,
	SidebarHeader,
	SidebarItem,
	SidebarLabel,
	SidebarSection,
} from "frappe-ui";
import moduleIcon from "@/components/moduleIcon";
import { session } from "@/data/session";
import { appLogo, appName } from "@/data/branding";
import { activeModule, modulesResource } from "@/data/modules";
import { useAccountMenu } from "@/data/accountMenu";

const props = defineProps({
	// Rendered inside the mobile drawer (MobileShell): full width, never collapsed.
	embedded: { type: Boolean, default: false },
	// The desktop layout shows the app name and logo in the top bar instead.
	showHeader: { type: Boolean, default: true },
});

const route = useRoute();
const menuItems = useAccountMenu(useRouter());
const collapsed = ref(false);

// The open module; the phone drawer lists every module when none is open.
const shownModules = computed(() => {
	if (activeModule.value) return [activeModule.value];
	return props.embedded ? modulesResource.data || [] : [];
});

function moduleRows(mod) {
	return (mod.items || []).map((item, index) => {
		const key = `${mod.label}-${index}`;
		if (item.type === "Spacer") return { key, spacer: true };
		if (item.type === "Section Break") return { key, heading: true, label: item.label };
		const isPage = item.type === "Page";
		return {
			key,
			label: item.label || item.doctype_name,
			icon: moduleIcon(item.icon || mod.icon),
			route: isPage
				? `/${item.route}`
				: { name: "DoctypeList", params: { doctypeRoute: item.route } },
			active: isPage
				? route.path === `/${item.route}`
				: route.params.doctypeRoute === item.route,
			indent: !!item.child,
		};
	});
}
</script>
