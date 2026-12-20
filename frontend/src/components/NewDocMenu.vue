<template>
	<!-- Start a record in any form from anywhere, instead of opening its list
  first. Only forms the user may create in are offered. -->
	<Dropdown v-if="options.length" :options="options" align="end">
		<Button variant="ghost" icon-left="lucide-plus" aria-label="New record">
			<span class="hidden sm:inline">New</span>
		</Button>
	</Dropdown>
</template>

<script setup>
import { computed } from "vue";
import { useRouter } from "vue-router";
import { Button, Dropdown, useCall } from "frappe-ui";
import moduleIcon from "@/components/moduleIcon";

const router = useRouter();

const optionsResource = useCall({
	url: "/api/v2/method/foundation_vue_kit.api.get_new_doc_options",
	method: "GET",
	cacheKey: "foundation-vue-kit-new-doc-options",
});

const options = computed(() =>
	(optionsResource.data || []).map((group) => ({
		group: group.module,
		options: group.items.map((item) => ({
			label: item.label,
			icon: moduleIcon(item.icon),
			onClick: () => router.push({ name: "DoctypeNew", params: { doctypeRoute: item.route } }),
		})),
	}))
);
</script>
