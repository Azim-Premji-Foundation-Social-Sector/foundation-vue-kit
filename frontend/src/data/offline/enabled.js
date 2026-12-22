// App Setting's Enable Offline Mode, from the page's boot data. Read once, at
// load: the fetch wrapper is installed (or not) before any request. Without boot
// data (the dev server) offline mode stays on, as it was before the setting.
export const offlineEnabled = typeof window === "undefined" || window.offline_enabled !== false;
