<template>
	<!-- The brand bar: logo and app name on the left; theme and account on the
  right (search opens with Ctrl+K). Breadcrumbs and page actions live in the page itself. -->
	<div class="brand-bar flex h-[3.25rem] flex-shrink-0 items-center gap-3 px-4 sm:px-5">
		<router-link
			:to="{ name: 'Home' }"
			class="flex min-w-0 items-center gap-2.5 rounded-lg px-1.5 py-1"
			aria-label="Home"
		>
			<span
				class="flex h-8 w-8 flex-shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white text-xs font-bold text-brand"
			>
				<img v-if="appLogoLight" :src="appLogoLight" class="h-full w-full object-contain p-1" alt="" />
				<template v-else>{{ appInitials }}</template>
			</span>
			<span class="truncate text-[0.9375rem] font-semibold">{{ appName }}</span>
		</router-link>

		<div class="ml-auto flex flex-shrink-0 items-center gap-1.5">
			<SyncStatus />
			<AwesomeBar :show-button="false" />
			<NewDocMenu />
			<Button
				variant="ghost"
				:icon="currentTheme === 'dark' ? 'lucide-moon' : 'lucide-sun'"
				:tooltip="
					currentTheme === 'dark'
						? 'Dark theme - switch to light'
						: 'Light theme - switch to dark'
				"
				aria-label="Switch theme"
				@click="toggleTheme"
			/>
			<ProfileMenu />
		</div>
	</div>
</template>

<script setup>
import { Button } from "frappe-ui";
import AwesomeBar from "@/components/AwesomeBar.vue";
import SyncStatus from "@/components/SyncStatus.vue";
import NewDocMenu from "@/components/NewDocMenu.vue";
import ProfileMenu from "@/components/ProfileMenu.vue";
import { appInitials, appLogoLight, appName } from "@/data/branding";
import { currentTheme, toggleTheme } from "@/data/theme";
</script>
