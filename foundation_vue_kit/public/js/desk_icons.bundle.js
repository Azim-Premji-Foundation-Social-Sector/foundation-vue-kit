// Desk's desktop: an icon for one of the Vue app's sidebars opens the Vue app
// (/open/<sidebar>, which finds its workspace) instead of the Desk workspace.
// Caught on click rather than by changing the icons' links, because a user's
// saved desktop layout keeps its own copy of each link. Editing the desktop
// is left alone.
(function () {
	function knownSidebars() {
		return (window.frappe && frappe.boot && frappe.boot.vue_kit_sidebars) || [];
	}

	function editingDesktop() {
		const page = frappe.pages && frappe.pages.desktop && frappe.pages.desktop.desktop_page;
		return Boolean(page && page.edit_mode);
	}

	document.addEventListener(
		"click",
		function (event) {
			// The tile is the link itself up to v16.4x (<a class="desktop-icon" data-id=label>);
			// later versions put links inside a <div class="desktop-icon">.
			const tile = event.target.closest && event.target.closest(".desktop-icon");
			if (!tile || !window.frappe || editingDesktop()) return;
			// "Open in Desk" under an icon, and the remove button, keep their own action.
			if (event.target.closest(".icon-subtitle, .hide-button")) return;
			const known = knownSidebars();
			if (!known.length) return;

			const all = [].concat(frappe.desktop_icons || [], (frappe.boot && frappe.boot.desktop_icons) || []);
			const label = tile.getAttribute("data-id");
			const title = tile.querySelector(".icon-title");
			const shown = title ? title.textContent.trim() : "";
			const icon = label
				? all.find((i) => i && i.label === label)
				: all.find((i) => i && shown && __(i.label) === shown);
			if (!icon) return;
			// A folder (or an app icon with icons inside) is one app in the Vue app,
			// with its workspaces in its sidebar, so it opens there by its label;
			// one the Vue app doesn't show still opens Desk's folder.
			const folder =
				icon.icon_type === "Folder" ||
				all.some((i) => i && i.parent_icon && (i.parent_icon === icon.label || i.parent_icon === icon.name));
			const names = folder ? [icon.label] : [icon.link_to, icon.module, icon.label];
			const sidebar = names.find((name) => name && known.includes(String(name).toLowerCase()));
			if (!sidebar) return;
			event.preventDefault();
			event.stopImmediatePropagation();
			const url = "/open/" + encodeURIComponent(sidebar);
			if (event.ctrlKey || event.metaKey) window.open(url, "_blank");
			else window.location.href = url;
		},
		true
	);
})();
