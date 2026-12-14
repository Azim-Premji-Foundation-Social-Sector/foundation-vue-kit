// Per-DocType form behaviour, registered by the apps that use this kit.
//
// Desk runs a doctype's client script (frappe.ui.form.on) with the form. This
// kit builds its forms from metadata only, so an app that needs extra
// behaviour (a lookup when a field changes, rows to pre-fill on a new record)
// registers it here instead:
//
//   window.foundationVueKit.registerFormHooks("Patient Registration", {
//     onLoad: async (form) => { ... },
//     onChange: {
//       pincode: async (form, value) => { ... },
//     },
//   });
//
// `form` is { doctype, isNew, doc, getValue(field), setValue(field, value),
// call(method, args), freeze(message) }. setValue returns a promise that
// settles after the field's own handlers (fetch_from, onChange) have run, so a
// handler can chain one change after another, as Desk's frm.set_value().then()
// does. freeze(message) blocks the form with a message while the handler waits
// on the server, and returns the function that lifts it. A thrown error is
// shown to the user as a toast.
//
// An app ships its registration script through the `vue_kit_include_js` hook
// in its hooks.py; main.js loads those scripts before the app is mounted.

const registry = new Map();

export function registerFormHooks(doctype, hooks) {
	registry.set(doctype, [...(registry.get(doctype) || []), hooks]);
}

export function getFormHooks(doctype) {
	return registry.get(doctype) || [];
}

if (typeof window !== "undefined") {
	window.foundationVueKit = { ...(window.foundationVueKit || {}), registerFormHooks };
}
