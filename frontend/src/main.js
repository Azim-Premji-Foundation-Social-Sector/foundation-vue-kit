// First: every request from here on goes through offline mode's fetch wrapper.
import "./data/offline/install";
import { createPinia } from "pinia";
import { createApp } from "vue";
import { FrappeUI, setConfig, toast } from "frappe-ui";
import App from "./App.vue";
import router from "./router";
import "./style.css";

// frappe.msgprint from a successful request (a Server Script or controller
// telling the user something) arrives as _server_messages. Desk shows these in
// a dialog; here they become toasts, coloured by the message's indicator.
// Errors are not handled here: a failed request rejects, and its caller shows it.
setConfig("serverMessagesHandler", (messages) => {
	for (const raw of messages) {
		let msg;
		try {
			msg = typeof raw === "string" ? JSON.parse(raw) : raw;
		} catch {
			msg = { message: String(raw) };
		}
		const text = String(msg?.message ?? "")
			.replace(/<[^>]+>/g, "")
			.trim();
		if (!text) continue;
		const kind = { red: "error", orange: "warning", yellow: "warning", green: "success" };
		(toast[kind[msg.indicator]] || toast.info)(text);
	}
});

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

app.mount("#app");
