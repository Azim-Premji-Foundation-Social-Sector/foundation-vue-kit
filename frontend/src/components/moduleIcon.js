import { h } from "vue";
import LucideIcon from "@/components/LucideIcon.vue";

// frappe-ui's `icon` props (SidebarItem, Button...) take a `lucide-*` class
// known at build time or a component. An icon name from data (App Module
// Setting) is neither, so it's wrapped in a component that renders it from the
// runtime sprite. The class the caller passes lands on LucideIcon's <svg>.
const cache = new Map();

export default function moduleIcon(name, fallback = "layout-dashboard") {
	const key = `${name || "circle"}|${fallback}`;
	if (!cache.has(key)) {
		cache.set(key, {
			name: `ModuleIcon-${key}`,
			render: () => h(LucideIcon, { name: name || "circle", fallback }),
		});
	}
	return cache.get(key);
}
