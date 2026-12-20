import { ref, watchEffect } from "vue";

const STORAGE_KEY = "foundation-vue-kit-theme";

function storedTheme() {
	try {
		return localStorage.getItem(STORAGE_KEY);
	} catch {
		return null;
	}
}

// Only a theme the user picked with the toggle is stored. Until they pick one,
// the site's default from App Setting applies (see applyDefaultTheme), so an
// admin changing that default reaches everyone who hasn't chosen for themselves.
const userChoice = storedTheme();
export const currentTheme = ref(userChoice || "light");

// frappe-ui's components and its Tailwind preset (`dark:` variants) key off
// `[data-theme="dark"]` on the root element.
watchEffect(() => {
	document.documentElement.setAttribute(
		"data-theme",
		currentTheme.value === "dark" ? "dark" : "light"
	);
});

export function toggleTheme() {
	currentTheme.value = currentTheme.value === "dark" ? "light" : "dark";
	try {
		localStorage.setItem(STORAGE_KEY, currentTheme.value);
	} catch {
		// not remembered
	}
}

// `mode` is App Setting's default theme: "light", "dark" or "system".
export function applyDefaultTheme(mode) {
	if (storedTheme()) return;
	if (mode === "system") {
		currentTheme.value = window.matchMedia?.("(prefers-color-scheme: dark)").matches
			? "dark"
			: "light";
	} else {
		currentTheme.value = mode === "dark" ? "dark" : "light";
	}
}
