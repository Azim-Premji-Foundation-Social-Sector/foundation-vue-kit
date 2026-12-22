// Icon names stored in data (App Module Setting's icon fields) are only known
// at runtime, so they can't be compiled into `lucide-*` Tailwind classes ahead
// of time. Instead the Lucide sprite (one <symbol> per icon) ships as a static
// asset, is fetched once on first use, and injected into the document, where
// <use href="#name"> can reference any icon.
import spriteUrl from "lucide-static/sprite.svg?url";

let spriteEl = null;
let loadPromise = null;

let deskEl = null;

async function fetchSprite(url) {
	const res = await fetch(url, { credentials: "same-origin" });
	if (!res.ok) throw new Error(`${res.status} ${url}`);
	const container = document.createElement("div");
	container.innerHTML = await res.text();
	return container.querySelector("svg");
}

// Desk's own icon sets (every app's app_include_icons, from the page's boot).
// Icons picked in Desk ("assign", "retail") are drawn from these as `icon-<name>`.
// A set that fails to load only means those icons fall back to Lucide's.
async function loadDeskSprites() {
	const paths = Array.isArray(window.desk_icon_sprites) ? window.desk_icon_sprites : [];
	const sprites = await Promise.all(
		paths.map((path) => fetchSprite(path).catch((e) => console.warn("Desk icons not loaded", e)))
	);
	const holder = document.createElementNS("http://www.w3.org/2000/svg", "svg");
	holder.id = "desk-icon-sprites";
	holder.style.display = "none";
	for (const svg of sprites) {
		if (svg) holder.append(...svg.querySelectorAll("symbol"));
	}
	document.body.prepend(holder);
	deskEl = holder;
}

export function ensureLucideSpriteLoaded() {
	// One shared in-flight promise, so every caller waits for the same fetch.
	if (!loadPromise) {
		loadPromise = (async () => {
			const desk = loadDeskSprites();
			try {
				const svg = await fetchSprite(spriteUrl);
				if (svg) {
					svg.id = "lucide-sprite";
					svg.style.display = "none";
					document.body.prepend(svg);
					spriteEl = svg;
				}
			} catch (e) {
				loadPromise = null;
				console.error("Failed to load the Lucide icon sprite", e);
			}
			await desk;
		})();
	}
	return loadPromise;
}

export function hasLucideSymbol(name) {
	return !!spriteEl?.querySelector(`symbol#${CSS.escape(name)}`);
}

// The id of Desk's symbol for an icon name, or null when Desk has none.
export function deskSymbolId(name) {
	if (!name) return null;
	const id = `icon-${name}`;
	return deskEl?.querySelector(`symbol#${CSS.escape(id)}`) ? id : null;
}
