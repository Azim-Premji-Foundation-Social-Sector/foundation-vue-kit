import { computed } from "vue";
import { session, logoutResource, confirmUnsyncedLoss } from "@/data/session";
import { settingsEntriesResource } from "@/data/settingsEntries";
import { currentTheme, toggleTheme } from "@/data/theme";

// The account menu shared by the top bar's ProfileMenu and the sidebar header,
// in frappe-ui's Dropdown option shape. Takes the router so navigation stays in the app.
// withTheme: the phone's top bar has no room for its own theme button, so the
// switch moves into this menu there.
export function useAccountMenu(router, { withTheme = false } = {}) {
	// The first settings doctype the user may manage (App Module Setting), opened through the generic list page.
	const moduleSettingsRoute = computed(() => {
		const entry = (settingsEntriesResource.data || []).find((e) => !e.is_single);
		return entry ? { name: "DoctypeList", params: { doctypeRoute: entry.route } } : null;
	});

	const canEditAppSettings = computed(() =>
		(settingsEntriesResource.data || []).some((e) => e.doctype === "App Setting")
	);

	return computed(() => [
		{
			key: "me",
			group: session.full_name || session.user || "",
			options: [
				moduleSettingsRoute.value && {
					label: "Module Settings",
					icon: "lucide-layout-list",
					onClick: () => router.push(moduleSettingsRoute.value),
				},
				// Only for those who may change it; others got a permission error there.
				canEditAppSettings.value && {
					label: "App Settings",
					icon: "lucide-settings",
					onClick: () => router.push({ name: "AppSettings" }),
				},
				// Website users can't open Desk (window.desk_user is set by www/home.py).
				window.desk_user !== false && {
					label: "Switch to Desk",
					icon: "lucide-layout-grid",
					onClick: () => window.open("/app", "_self"),
				},
			].filter(Boolean),
		},
		{
			key: "app",
			group: "App",
			hideLabel: true,
			options: [
				withTheme && {
					label: currentTheme.value === "dark" ? "Light theme" : "Dark theme",
					icon: currentTheme.value === "dark" ? "lucide-sun" : "lucide-moon",
					onClick: toggleTheme,
				},
				{
					label: "Refresh",
					icon: "lucide-rotate-cw",
					onClick: () => window.location.reload(),
				},
				{
					label: "Help",
					icon: "lucide-circle-help",
					onClick: () =>
						window.open("https://docs.frappe.io/framework", "_blank", "noopener"),
				},
			].filter(Boolean),
		},
		{
			key: "account",
			group: "Account",
			hideLabel: true,
			options: [
				{
					label: "Logout",
					icon: "lucide-log-out",
					onClick: () => confirmUnsyncedLoss() && logoutResource.submit().catch(() => {}),
				},
			],
		},
	]);
}
