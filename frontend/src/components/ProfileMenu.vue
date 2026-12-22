<template>
	<!-- The signed-in user's picture opens the account menu: who you are, settings, Desk, help, sign out. -->
	<Dropdown :options="options" align="end">
		<template #group-label="{ group }">
			<div v-if="group.key === 'me'" class="flex items-center gap-2.5 px-2 pb-2 pt-1.5">
				<Avatar :image="session.user_image" :label="name" size="lg" />
				<div class="min-w-0">
					<p class="truncate text-sm font-semibold text-ink-gray-9">{{ name }}</p>
					<p v-if="showEmail" class="truncate text-xs text-ink-gray-5">
						{{ session.user }}
					</p>
				</div>
			</div>
			<span v-else>{{ group.group }}</span>
		</template>
		<button
			type="button"
			class="flex items-center gap-1.5 rounded-full p-0.5 pr-1.5 hover:bg-surface-gray-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-outline-gray-3"
			aria-label="Account menu"
		>
			<Avatar :image="session.user_image" :label="name" size="md" />
			<LucideIcon name="chevron-down" class="h-3.5 w-3.5 text-ink-gray-5" />
		</button>
	</Dropdown>
</template>

<script setup>
import { computed } from "vue";
import { useRouter } from "vue-router";
import { Avatar, Dropdown } from "frappe-ui";
import LucideIcon from "@/components/LucideIcon.vue";
import { session } from "@/data/session";
import { useAccountMenu } from "@/data/accountMenu";

const props = defineProps({
	// Adds the light/dark switch (the phone's top bar has no theme button).
	withTheme: { type: Boolean, default: false },
});
const options = useAccountMenu(useRouter(), { withTheme: props.withTheme });
const name = computed(() => session.full_name || session.user || "");
// Administrator's email is its own name: show it once.
const showEmail = computed(() => !!session.user && session.user !== name.value);
</script>
