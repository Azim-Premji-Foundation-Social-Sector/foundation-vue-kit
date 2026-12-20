import frappeUIPreset from "frappe-ui/tailwind";
import { content } from "frappe-ui/tailwind";

/** @type {import('tailwindcss').Config} */
export default {
	presets: [frappeUIPreset],
	content: [...content, "./index.html", "./src/**/*.{vue,js,ts,jsx,tsx}"],
	theme: {
		extend: {
			// The site's brand colour, from App Setting (see style.css).
			colors: {
				brand: {
					DEFAULT: "var(--brand)",
					hover: "var(--brand-hover)",
					soft: "var(--brand-soft)",
					"soft-text": "var(--brand-soft-text)",
				},
			},
		},
	},
};
