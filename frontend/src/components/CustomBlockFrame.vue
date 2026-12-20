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

// A Desk Custom HTML Block (html, css, js) on the workspace page. Desk runs its
// script inside the page itself; here it runs in a sandboxed frame with no
// access to the user's session, cookies or the app, so a block can draw
// whatever it likes but can't act as the user. Its script gets `root_element`,
// as in Desk; calls to `frappe` don't work in here.
const props = defineProps({
	label: { type: String, default: "" },
	html: { type: String, default: "" },
	css: { type: String, default: "" },
	script: { type: String, default: "" },
});

const MAX_HEIGHT = 2000;
const frame = ref(null);
const height = ref(80);

// The frame reports its content height so the page doesn't show a scrollbar
// inside a scrollbar.
const srcdoc = computed(
	() => `<!DOCTYPE html><html><head><meta charset="utf-8">
<style>html,body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;font-size:14px;color:#383838}</style>
<style>${props.css}</style></head>
<body><div id="root">${props.html}</div>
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
${props.script}
	} catch (e) { console.error(e); }
})(document.getElementById("root"));
<\/script></body></html>`
);

function onMessage(event) {
	if (!frame.value || event.source !== frame.value.contentWindow) return;
	const reported = Number(event.data?.kitBlockHeight);
	if (Number.isFinite(reported)) height.value = Math.min(Math.max(reported, 20), MAX_HEIGHT);
}
onMounted(() => window.addEventListener("message", onMessage));
onBeforeUnmount(() => window.removeEventListener("message", onMessage));
</script>
