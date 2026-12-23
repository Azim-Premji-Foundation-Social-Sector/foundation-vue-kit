// Each list's last filters, search and card label, as Desk remembers a list's
// filters: opening the list again from the breadcrumb, the sidebar or after a
// save shows it as it was left. Kept for this browser tab only.
export const LIST_STATE_KEYS = ["filters", "filter_label", "quick", "search"];

const storageKey = (doctypeRoute) => `foundation-vue-kit-list:${doctypeRoute}`;

export function pickListState(query) {
	const state = {};
	for (const key of LIST_STATE_KEYS) if (query[key]) state[key] = query[key];
	return state;
}

export function saveListState(doctypeRoute, query) {
	try {
		const state = pickListState(query);
		if (Object.keys(state).length) sessionStorage.setItem(storageKey(doctypeRoute), JSON.stringify(state));
		else sessionStorage.removeItem(storageKey(doctypeRoute));
	} catch {
		// Storage full or blocked: the list just opens without its last filters.
	}
}

export function loadListState(doctypeRoute) {
	try {
		const state = JSON.parse(sessionStorage.getItem(storageKey(doctypeRoute)) || "null");
		return state && typeof state === "object" ? pickListState(state) : null;
	} catch {
		return null;
	}
}
