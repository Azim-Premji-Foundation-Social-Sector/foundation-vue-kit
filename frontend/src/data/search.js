import { ref } from "vue";
import { useCall } from "frappe-ui";

// Whether the search dialog is open: the top bar's button and Home's search box
// both open the same dialog.
export const searchOpen = ref(false);

// Records across every doctype in the user's modules (foundation_vue_kit.api.global_search).
export const searchQuery = ref("");

export const searchResource = useCall({
	url: "/api/v2/method/foundation_vue_kit.api.global_search",
	method: "GET",
	params: () => ({ txt: searchQuery.value }),
	immediate: false,
});
