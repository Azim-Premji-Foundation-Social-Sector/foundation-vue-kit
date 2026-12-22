<template>
	<iframe
		ref="frame"
		:title="label"
		:srcdoc="srcdoc"
		sandbox="allow-scripts"
		class="block w-full border-0"
		:style="{ height: `${height}px` }"
	/>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { useRouter } from "vue-router";
import { session } from "@/data/session";
import { currentTheme } from "@/data/theme";
import { deskCssVariables, frameBridgeSource, handleBlockRequest } from "@/utils/blockBridge";

// A Desk Custom HTML Block (html, css, js) on the workspace page. It runs in a
// sandboxed frame, so its markup and styles can't break the app. Blocks are
// written for Desk, so the frame gets stand-ins for Desk's globals (frappe.call,
// frappe.db, moment, Desk's colour variables...) and its server calls are made
// here with the user's own session: the same reach the script has in Desk.
const props = defineProps({
	label: { type: String, default: "" },
	html: { type: String, default: "" },
	css: { type: String, default: "" },
	script: { type: String, default: "" },
});

const MAX_HEIGHT = 4000;
const router = useRouter();
const frame = ref(null);
const height = ref(80);

// "</script" inside the block's own text would end our script tag early.
const safeScript = (text) => text.replace(/<\/script/gi, "<\\/script");

// The frame reports its content height so the page doesn't show a scrollbar
// inside a scrollbar. border-box everywhere, as Desk sets it: blocks' widths
// and paddings are written for it.
const srcdoc = computed(
	() => `<!DOCTYPE html><html><head><meta charset="utf-8">
<style>${deskCssVariables(currentTheme.value === "dark")}
*,*::before,*::after{box-sizing:border-box}
html,body{margin:0;background:transparent;font-family:InterVariable,Inter,system-ui,-apple-system,"Segoe UI",sans-serif;font-size:14px;color:var(--text-color)}</style>
<style>${props.css}</style></head>
<body><div id="root">${props.html}</div>
<script>${frameBridgeSource({ origin: window.location.origin, user: session.user || "" })}<\/script>
<script>
(function () {
	var report = function () { parent.postMessage({ kitBlockHeight: document.documentElement.scrollHeight }, "*"); };
	new ResizeObserver(report).observe(document.body);
	report();
})();
<\/script>
<script>
(function (root_element) {
	try {
${safeScript(props.script)}
	} catch (e) { console.error(e); }
})(document.getElementById("root"));
<\/script></body></html>`
);

function reply(id, payload) {
	frame.value?.contentWindow?.postMessage({ kitBlock: "reply", id, ...payload }, "*");
}

function onMessage(event) {
	// Only messages from this block's own frame.
	if (!frame.value || event.source !== frame.value.contentWindow) return;
	const msg = event.data || {};
	const reported = Number(msg.kitBlockHeight);
	if (Number.isFinite(reported)) {
		height.value = Math.min(Math.max(reported, 20), MAX_HEIGHT);
		return;
	}
	if (msg.kitBlock !== "request") return;
	handleBlockRequest(msg.kind, msg.data, router).then(
		(data) => reply(msg.id, { data }),
		(err) => reply(msg.id, { error: err?.message || "Request failed" })
	);
}

onMounted(() => window.addEventListener("message", onMessage));
onBeforeUnmount(() => window.removeEventListener("message", onMessage));
</script>
