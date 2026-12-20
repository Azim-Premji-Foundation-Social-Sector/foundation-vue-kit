<template>
	<!-- Pick a file already on the site (Desk's File list), like the Library tab
  of Desk's attach dialog. Only files this user may read are listed. -->
	<Dialog v-model="open" size="2xl">
		<template #title>
			<h3 class="text-lg font-semibold text-ink-gray-9">
				{{ imagesOnly ? "Choose an image" : "Choose a file" }}
			</h3>
		</template>
		<template #default>
			<TextInput
				v-model="search"
				type="text"
				placeholder="Search by file name"
				:debounce="300"
				class="mb-4"
			>
				<template #prefix>
					<span class="lucide-search size-4 text-ink-gray-5" aria-hidden="true" />
				</template>
			</TextInput>

			<div v-if="files.loading && !files.data" class="grid grid-cols-3 gap-3 sm:grid-cols-4">
				<Skeleton v-for="i in 8" :key="i" class="aspect-square rounded-lg" />
			</div>
			<ErrorMessage v-else-if="files.error" :message="files.error" />
			<p
				v-else-if="!(files.data || []).length"
				class="rounded-lg border border-dashed border-outline-gray-2 px-4 py-10 text-center text-sm text-ink-gray-5"
			>
				{{ search ? `No files match "${search}".` : "No files on this site yet." }}
			</p>
			<div
				v-else-if="imagesOnly"
				class="grid max-h-[26rem] grid-cols-3 gap-3 overflow-y-auto p-0.5 sm:grid-cols-4"
			>
				<button
					v-for="file in files.data"
					:key="file.name"
					type="button"
					class="group flex flex-col gap-1.5 rounded-lg p-1.5 text-left hover:bg-surface-gray-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-outline-gray-3"
					@click="choose(file)"
				>
					<span class="flex aspect-square items-center justify-center overflow-hidden rounded-md bg-surface-gray-2">
						<img :src="file.file_url" alt="" class="h-full w-full object-contain" loading="lazy" />
					</span>
					<span class="truncate text-xs text-ink-gray-7">{{ file.file_name }}</span>
				</button>
			</div>
			<ul v-else class="max-h-[26rem] divide-y divide-outline-gray-1 overflow-y-auto">
				<li v-for="file in files.data" :key="file.name">
					<button
						type="button"
						class="flex w-full items-center gap-2.5 px-2 py-2 text-left text-base text-ink-gray-8 hover:bg-surface-gray-2"
						@click="choose(file)"
					>
						<span class="lucide-paperclip size-4 flex-shrink-0 text-ink-gray-5" aria-hidden="true" />
						<span class="min-w-0 flex-1 truncate">{{ file.file_name }}</span>
						<span v-if="file.is_private" class="text-xs text-ink-gray-5">Private</span>
					</button>
				</li>
			</ul>
		</template>
	</Dialog>
</template>

<script setup>
import { ref, watch } from "vue";
import { Dialog, ErrorMessage, Skeleton, TextInput, useCall } from "frappe-ui";

const props = defineProps({
	imagesOnly: { type: Boolean, default: false },
});
const emit = defineEmits(["select"]);
const open = defineModel({ type: Boolean, default: false });

const IMAGE_TYPES = ["PNG", "JPG", "JPEG", "SVG", "GIF", "WEBP"];
const search = ref("");

function fileFilters() {
	const filters = [["is_folder", "=", 0]];
	if (props.imagesOnly) filters.push(["file_type", "in", IMAGE_TYPES]);
	const q = search.value.trim();
	if (q) filters.push(["file_name", "like", `%${q}%`]);
	return filters;
}

const files = useCall({
	url: "/api/v2/document/File",
	method: "GET",
	params: () => ({
		fields: JSON.stringify(["name", "file_name", "file_url", "is_private"]),
		filters: JSON.stringify(fileFilters()),
		order_by: "modified desc",
		limit: 40,
	}),
	immediate: false,
});

watch(open, (value) => {
	if (value) {
		search.value = "";
		files.fetch();
	}
});
watch(search, () => open.value && files.fetch());

function choose(file) {
	emit("select", file.file_url);
	open.value = false;
}
</script>
