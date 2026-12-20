import { computed, watch, watchEffect } from "vue";
import { useCall } from "frappe-ui";
import { applyDefaultTheme, currentTheme } from "@/data/theme";
import { pageTitle } from "@/data/pageTitle";

const DEFAULT_NAME = "Foundation Vue Kit";

// App name, logos, favicon and default theme from App Setting; open to guests so
// the login page can use them too.
export const brandingResource = useCall({
	url: "/api/v2/method/foundation_vue_kit.api.get_app_branding",
	method: "GET",
	cacheKey: "foundation-vue-kit-branding",
});

export const appName = computed(() => brandingResource.data?.app_name || DEFAULT_NAME);

export const organisationName = computed(
	() => brandingResource.data?.organisation_name || appName.value
);

// Up to two letters for the square shown when there is no logo: "Field Visits" -> "FV".
export const appInitials = computed(() =>
	appName.value
		.split(/\s+/)
		.filter(Boolean)
		.slice(0, 2)
		.map((word) => word[0].toUpperCase())
		.join("")
);

export const appLogo = computed(() => {
	const data = brandingResource.data;
	return (currentTheme.value === "dark" ? data?.app_logo_dark : data?.app_logo) || null;
});

// The login designs put the logo on a white tile whatever their background
// colour, so they always want the light-theme logo.
export const appLogoLight = computed(() => brandingResource.data?.app_logo || null);

// The brand colour drives every --brand-* CSS variable (style.css derives the
// soft and hover shades from it). The server only sends a #rrggbb value, and
// this checks again before it reaches the stylesheet.
export const DEFAULT_BRAND_COLOR = "#1e4f9c";
export const brandColor = computed(() => {
	const value = brandingResource.data?.brand_color;
	return /^#[0-9a-f]{6}$/i.test(value || "") ? value : DEFAULT_BRAND_COLOR;
});
watchEffect(() => document.documentElement.style.setProperty("--brand", brandColor.value));

watch(
	() => brandingResource.data?.default_theme,
	(mode) => mode && applyDefaultTheme(mode),
	{ immediate: true }
);

// index.html ships a fixed title and no icon; once branding is in, the tab shows
// this site's own name and favicon.
watchEffect(() => {
	document.title = pageTitle.value ? `${pageTitle.value} · ${appName.value}` : appName.value;
});
watchEffect(() => {
	const favicon = brandingResource.data?.favicon;
	if (!favicon) return;
	let link = document.querySelector("link[rel='icon']");
	if (!link) {
		link = document.createElement("link");
		link.rel = "icon";
		document.head.appendChild(link);
	}
	link.removeAttribute("type");
	link.href = favicon;
});
