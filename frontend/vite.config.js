import path from "node:path";
import { fileURLToPath } from "node:url";
import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite";
import frappeui from "frappe-ui/vite";
import { VitePWA } from "vite-plugin-pwa";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Where every built file is served from (set by frappeui() above as Vite's base).
const BUILT_FILES = "/assets/foundation_vue_kit/frontend/";

// https://vite.dev/config/
export default defineConfig({
	plugins: [
		frappeui({
			frontendRoute: "/home",
		}),
		vue(),
		// Offline mode: a service worker built from src/kit-sw.js. It lands with the
		// other built files and foundation_vue_kit/sw.py serves it at /kit-sw.js,
		// so it may control the kit's pages at the site root.
		VitePWA({
			strategies: "injectManifest",
			srcDir: "src",
			filename: "kit-sw.js",
			injectManifest: {
				// The app page is a Jinja page per request (www/home.html), never a
				// stored build file: only scripts, styles, fonts and pictures.
				globPatterns: ["**/*.{js,css,svg,png,ico,woff,woff2}"],
				globIgnores: ["kit-sw.js"],
				// Entries are listed relative to the build folder, and the service
				// worker runs from /kit-sw.js: without the prefix they'd point at
				// /assets/... of the site root instead of the kit's built files.
				modifyURLPrefix: { "": BUILT_FILES },
				maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
			},
			// Registered by src/components/OfflineSupport.vue, at /kit-sw.js.
			injectRegister: false,
			registerType: "prompt",
			manifest: false,
			scope: "/",
		}),
	],
	resolve: {
		alias: {
			"@": path.resolve(__dirname, "src"),
		},
	},
});
