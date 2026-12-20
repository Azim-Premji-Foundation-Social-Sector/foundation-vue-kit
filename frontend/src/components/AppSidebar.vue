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
				<!-- A module from Desk: Desk's own sidebar, groups and order included. -->
				<template v-if="mod.desk">
					<template v-for="node in deskTree(mod)" :key="node.key">
						<div v-if="node.kind === 'spacer'" class="h-2" />
						<SidebarSection
							v-else-if="node.kind === 'group'"
							:label="node.label"
							:collapsible="node.collapsible && !collapsed"
							:collapsed="node.collapsible && !collapsed && isClosed(node)"
							class="mt-1"
							@update:collapsed="(value) => (closedGroups[node.key] = value)"
						>
							<!-- A thin guide line ties a group's rows to its heading. -->
							<div
								v-for="row in node.rows"
								:key="row.key"
								:class="collapsed ? '' : 'ml-2 border-l border-outline-gray-2 pl-1.5'"
							>
								<SidebarItem
									:label="row.label"
									:icon="rowIcon(row)"
									:route="row.route"
									:href="row.href"
									:target="row.href ? '_blank' : undefined"
									:active="row.active"
								/>
							</div>
						</SidebarSection>
						<SidebarItem
							v-else
							:label="node.label"
							:icon="rowIcon(node)"
							:route="node.route"
							:href="node.href"
							:target="node.href ? '_blank' : undefined"
							:active="node.active"
						/>
					</template>
				</template>
				<!-- One page per Desk workspace the module lists, above its DocTypes. -->
				<SidebarItem
					v-for="(ws, index) in mod.desk ? [] : mod.workspaces || []"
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
				<template v-for="row in mod.desk ? [] : moduleRows(mod)" :key="row.key">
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
				class="flex items-center gap-2 rounded-3 px-1 py-1.5"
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
import { computed, reactive, ref } from "vue";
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

// Open/closed per Desk group, as the user left it; a group Desk keeps closed starts closed.
const closedGroups = reactive({});
function isClosed(node) {
	return closedGroups[node.key] ?? node.keepClosed;
}

// Rows show an icon only when Desk gives them one (workspaces always have one).
// Repeating the module's icon on every row only adds noise. A collapsed
// sidebar is icons only, so there every row gets one.
function rowIcon(row) {
	if (row.icon) return row.icon;
	return collapsed.value ? row.fallbackIcon : undefined;
}

function deskRow(mod, item, index) {
	const key = `${mod.name}-${index}`;
	const own = item.type === "Link" ? item.own_icon : item.icon;
	const icon = own ? moduleIcon(own, mod.icon) : null;
	const fallbackIcon = moduleIcon(item.icon, mod.icon);
	if (item.type === "Workspace") {
		const first = mod.workspaces?.[0]?.name;
		return {
			key,
			label: item.label,
			icon,
			fallbackIcon,
			route: { name: "ModulePage", params: { moduleName: mod.name, workspaceName: item.workspace } },
			active:
				route.name === "ModulePage" &&
				route.params.moduleName === mod.name &&
				(route.params.workspaceName || first) === item.workspace,
		};
	}
	if (item.type === "External") {
		return { key, label: item.label, icon, fallbackIcon, href: item.href, active: false };
	}
	// A filtered sidebar link opens its list with those filters, the way a
	// number card does; it is the active row only while they are applied.
	const filters = item.filters?.length ? JSON.stringify(item.filters) : null;
	return {
		key,
		label: item.label || item.doctype_name,
		icon,
		fallbackIcon,
		route: {
			name: "DoctypeList",
			params: { doctypeRoute: item.route },
			query: filters ? { filters, filter_label: item.label } : {},
		},
		active:
			route.params.doctypeRoute === item.route &&
			(route.name === "DoctypeList" ? (route.query.filters || null) === filters : !filters),
	};
}

// Desk's rows as nodes: a collapsible group takes the indented (child) rows
// after it; a plain heading takes every row until the next heading.
function deskTree(mod) {
	const nodes = [];
	let group = null;
	(mod.items || []).forEach((item, index) => {
		const key = `${mod.name}-${index}`;
		if (item.type === "Section Break") {
			group = {
				kind: "group",
				key,
				label: item.label,
				collapsible: item.collapsible,
				keepClosed: item.keep_closed,
				rows: [],
			};
			nodes.push(group);
		} else if (item.type === "Spacer") {
			group = null;
			nodes.push({ kind: "spacer", key });
		} else if (group && (item.child || !group.collapsible)) {
			group.rows.push(deskRow(mod, item, index));
		} else {
			group = null;
			nodes.push({ kind: "row", ...deskRow(mod, item, index) });
		}
	});
	return nodes.filter((node) => node.kind !== "group" || node.rows.length);
}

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
