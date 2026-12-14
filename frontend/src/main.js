import { createPinia } from "pinia";
import { createApp } from "vue";
import { FrappeUI } from "frappe-ui";
import App from "./App.vue";
import router from "./router";
import "./style.css";
// Imported here (not only by the form page) so window.foundationVueKit exists
// before any app script below runs.
import "./hooks/formHooks";

const app = createApp(App);

router.onError((error, to) => {
	console.error("Navigation error", to?.fullPath, error);
});
app.config.errorHandler = (error, instance, info) => {
	console.error("Render error", info, error);
};

app.use(router);
app.use(createPinia());
app.use(FrappeUI);

// Scripts other apps list in their `vue_kit_include_js` hook (see www/home.py):
// they register per-DocType form hooks, so they load before the first page.
// A script that fails to load must not stop the app.
const appScripts = window.vue_kit_scripts || [];
Promise.all(
	appScripts.map((src) =>
		import(/* @vite-ignore */ src).catch((error) =>
			console.error("Could not load app script", src, error)
		)
	)
).finally(() => app.mount("#app"));
