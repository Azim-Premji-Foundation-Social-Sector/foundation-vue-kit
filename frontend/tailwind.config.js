import frappeUIPreset from "frappe-ui/tailwind";
import { content } from "frappe-ui/tailwind";

/** @type {import('tailwindcss').Config} */
export default {
	presets: [frappeUIPreset],
	content: [...content, "./index.html", "./src/**/*.{vue,js,ts,jsx,tsx}"],
	theme: {
		extend: {
			// frappe-ui 1.2 names its corner sizes 1-9 (rounded-4 = 8px) and has no
			// sm/md/lg/xl/2xl, so those did nothing and every card had square corners.
			// Mapped onto the same scale; frappe-ui's own components don't use them.
			borderRadius: {
				sm: "var(--radius-1)",
				md: "var(--radius-3)",
				lg: "var(--radius-4)",
				xl: "var(--radius-6)",
				"2xl": "var(--radius-7)",
			},
			// The site's brand colour, from App Setting (see style.css).
			colors: {
				brand: {
					DEFAULT: "var(--brand)",
					hover: "var(--brand-hover)",
					soft: "var(--brand-soft)",
					"soft-text": "var(--brand-soft-text)",
					tint: "var(--brand-tint)",
					"tint-strong": "var(--brand-tint-strong)",
					line: "var(--brand-line)",
				},
				page: "var(--page-bg)",
			},
		},
	},
};
