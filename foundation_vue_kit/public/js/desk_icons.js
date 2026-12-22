// Desk's desktop: an icon for one of the Vue app's sidebars opens the Vue app
// (/open/<sidebar>, which finds its workspace) instead of the Desk workspace.
// Caught on click rather than by changing the icons' links, because a user's
// saved desktop layout keeps its own copy of each link. Folders still open,
// and editing the desktop is left alone.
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
			const anchor =
				event.target.closest &&
				event.target.closest(".desktop-icon a.icon-link, .desktop-icon a.icon-title");
			if (!anchor || !window.frappe || editingDesktop()) return;
			const known = knownSidebars();
			if (!known.length) return;

			const title = anchor.closest(".desktop-icon").querySelector(".icon-title");
			const shown = title ? title.textContent.trim() : "";
			const all = [].concat(frappe.desktop_icons || [], (frappe.boot && frappe.boot.desktop_icons) || []);
			const icon = all.find((i) => i && __(i.label) === shown);
			if (!icon || icon.icon_type === "Folder") return;
			// An app icon with icons inside opens like a folder.
			if (all.some((i) => i && (i.parent_icon === icon.label || i.parent_icon === icon.name))) return;

			const sidebar = [icon.link_to, icon.module, icon.label].find(
				(name) => name && known.includes(String(name).toLowerCase())
			);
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
