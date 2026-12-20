// The parts of Desk's global `frappe` (and the small globals around it) that
// Desk Client Scripts lean on, rebuilt for the Vue form. Anything form-specific
// (frm, locals, events) lives in data/clientScripts.js.
import { dialog, toast } from "frappe-ui";

// --- Text -----------------------------------------------------------------------

// Script messages are HTML in Desk. Here they are shown as text: a message can
// carry record values typed by users, and rendering those as HTML would let a
// record inject markup into someone else's screen.
export function htmlToText(html) {
	if (html == null) return "";
	const marked = String(html)
		.replace(/<br\s*\/?>/gi, "\n")
		.replace(/<\/(p|div|li|tr|h[1-6])>/gi, "\n");
	const doc = new DOMParser().parseFromString(marked, "text/html");
	return (doc.body.textContent || "").replace(/\n{3,}/g, "\n\n").trim();
}

export function __(text, args) {
	let out = text == null ? "" : String(text);
	if (Array.isArray(args)) args.forEach((a, i) => (out = out.split(`{${i}}`).join(a)));
	return out;
}

export function escapeHtml(value) {
	return String(value ?? "").replace(
		/[&<>"']/g,
		(c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]
	);
}

// --- Numbers --------------------------------------------------------------------

export function cint(value, fallback = 0) {
	const n = parseInt(value, 10);
	return Number.isNaN(n) ? fallback : n;
}

export function flt(value, precision) {
	let n = parseFloat(typeof value === "string" ? value.replace(/,/g, "") : value);
	if (Number.isNaN(n)) n = 0;
	if (precision == null) return n;
	// Exponent notation rounds 1.005 to 1.01, where Math.round(x * 100) gives 1.
	const p = cint(precision);
	return Number(`${Math.round(Number(`${n}e${p}`))}e-${p}`);
}

export function cstr(value) {
	return value == null ? "" : String(value);
}

export function formatCurrency(value, currency, precision = 2) {
	const n = flt(value, precision);
	try {
		if (currency) {
			return n.toLocaleString(undefined, {
				style: "currency",
				currency,
				minimumFractionDigits: precision,
			});
		}
	} catch {
		// An unknown currency code: fall through to a plain number.
	}
	return n.toLocaleString(undefined, { minimumFractionDigits: precision });
}

// --- Dates ----------------------------------------------------------------------
// Values are kept as Frappe stores them: "YYYY-MM-DD" and "YYYY-MM-DD HH:mm:ss",
// in the browser's local time, as Desk does.

const pad = (n) => String(n).padStart(2, "0");
const dateStr = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const timeStr = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;

function toDate(value) {
	if (value instanceof Date) return new Date(value);
	if (!value) return new Date();
	const [day, time = "00:00:00"] = String(value).split(" ");
	const [y, m, d] = day.split("-").map(Number);
	const [h = 0, mi = 0, s = 0] = time.split(":").map(parseFloat);
	return new Date(y, (m || 1) - 1, d || 1, h, mi, Math.floor(s));
}

function sameShape(input, d) {
	return String(input ?? "").includes(" ") ? `${dateStr(d)} ${timeStr(d)}` : dateStr(d);
}

export const datetime = {
	get_today: () => dateStr(new Date()),
	nowdate: () => dateStr(new Date()),
	now_date: (asObject) => (asObject ? new Date() : dateStr(new Date())),
	now_time: () => timeStr(new Date()),
	now_datetime: () => `${dateStr(new Date())} ${timeStr(new Date())}`,
	add_days(value, days) {
		const d = toDate(value);
		d.setDate(d.getDate() + cint(days));
		return sameShape(value, d);
	},
	add_months(value, months) {
		const d = toDate(value);
		d.setMonth(d.getMonth() + cint(months));
		return sameShape(value, d);
	},
	get_diff(a, b) {
		const da = toDate(a);
		const db = toDate(b);
		da.setHours(0, 0, 0, 0);
		db.setHours(0, 0, 0, 0);
		return Math.round((da - db) / 86400000);
	},
	get_day_diff(a, b) {
		return datetime.get_diff(a, b);
	},
	get_hour_diff: (a, b) => (toDate(a) - toDate(b)) / 3600000,
	get_minute_diff: (a, b) => (toDate(a) - toDate(b)) / 60000,
	str_to_obj: toDate,
	obj_to_str: (d) => dateStr(toDate(d)),
	user_to_str: (v) => v,
	str_to_user: (v) => v ?? "",
	get_datetime_as_string: (d) => `${dateStr(toDate(d))} ${timeStr(toDate(d))}`,
};

// --- Messages -------------------------------------------------------------------

const THEMES = { red: "red", green: "green", blue: "blue", orange: "amber", yellow: "amber" };

export function msgprint(message, title) {
	const opts =
		message && typeof message === "object" && !Array.isArray(message)
			? message
			: { message, title };
	const text = Array.isArray(opts.message) ? opts.message.join("\n") : opts.message;
	dialog.confirm({
		title: htmlToText(opts.title) || "Message",
		message: htmlToText(text),
		theme: THEMES[opts.indicator],
		actions: [{ label: "OK", variant: "solid" }],
	});
}

export function frappeThrow(message, title) {
	const opts =
		message && typeof message === "object" && !Array.isArray(message)
			? { indicator: "red", ...message }
			: { message, title, indicator: "red" };
	msgprint(opts);
	const error = new Error(htmlToText(opts.message));
	// Already shown to the user: the caller must not show it a second time.
	error.shown = true;
	throw error;
}

export function showAlert(message) {
	const opts = message && typeof message === "object" ? message : { message };
	const text = htmlToText(opts.message);
	if (opts.indicator === "red") toast.error(text);
	else if (opts.indicator === "green") toast.success(text);
	else if (opts.indicator === "orange" || opts.indicator === "yellow") toast.warning(text);
	else toast.info(text);
}

export function confirmDialog(message, onYes, onNo) {
	return dialog.confirm({
		title: "Confirm",
		message: htmlToText(message),
		onConfirm: () => onYes?.(),
		onCancel: () => onNo?.(),
	});
}

// --- Server calls ---------------------------------------------------------------

function serverMessages(raw) {
	if (!raw) return [];
	try {
		return JSON.parse(raw).map((m) => {
			try {
				return JSON.parse(m);
			} catch {
				return { message: m };
			}
		});
	} catch {
		return [];
	}
}

// Desk's frappe.call answers with the whole response ({message, docs, ...}),
// and scripts read r.message, so this goes to /api/method directly instead of
// frappe-ui's call(), which hands back only the message.
export async function rawCall(method, args = {}) {
	const headers = { Accept: "application/json", "Content-Type": "application/json" };
	if (window.csrf_token && window.csrf_token !== "{{ csrf_token }}") {
		headers["X-Frappe-CSRF-Token"] = window.csrf_token;
	}
	const res = await fetch(`/api/method/${encodeURIComponent(method)}`, {
		method: "POST",
		credentials: "same-origin",
		headers,
		body: JSON.stringify(args ?? {}),
	});
	let data = {};
	try {
		data = await res.json();
	} catch {
		data = {};
	}
	const messages = serverMessages(data._server_messages);
	messages.forEach((m) => msgprint(m));
	if (!res.ok || data.exc) {
		const text =
			messages.map((m) => htmlToText(m.message)).join("\n") ||
			htmlToText(data.exception || data.message) ||
			`Request failed (${res.status})`;
		const error = new Error(text);
		error.response = data;
		error.shown = messages.length > 0;
		throw error;
	}
	return data;
}

// --- Not supported ----------------------------------------------------------------

// What Desk offers but the Vue form can't do (DOM tweaks, Desk-only widgets)
// answers with a silent stand-in that accepts any call or property, so one such
// line doesn't stop the rest of the script.
export function silentStub() {
	const target = function () {};
	const stub = new Proxy(target, {
		get(_, prop) {
			if (prop === "then" || typeof prop === "symbol") return undefined;
			if (prop === "length") return 0;
			return stub;
		},
		set: () => true,
		apply: () => stub,
		construct: () => stub,
	});
	return stub;
}

// An object that answers the names it knows, and a silent stand-in (noted via
// `note`) for any other. With `only`, just those names get a stand-in and the
// rest read as undefined, for objects scripts also keep their own flags on
// (`frm.my_flag = frm.my_flag || 0` must start from undefined).
export function withFallback(obj, path, note, only = null) {
	return new Proxy(obj, {
		get(target, prop, receiver) {
			if (typeof prop === "symbol" || prop in target) return Reflect.get(target, prop, receiver);
			if (prop === "then" || prop === "toJSON") return undefined;
			if (only && !only.has(prop)) return undefined;
			note(`${path}.${prop}`);
			return silentStub();
		},
	});
}

// A minimal jQuery: the helpers scripts use on data ($.each, $.extend...).
// `$(selector)` reaches into Desk's page, which isn't here.
export function makeJquery(note) {
	const $ = () => {
		note("$(…) page element");
		return silentStub();
	};
	const extend = (...args) => {
		const deep = args[0] === true;
		const [target = {}, ...sources] = deep ? args.slice(1) : args;
		for (const source of sources) {
			for (const [key, value] of Object.entries(source || {})) {
				target[key] =
					deep && value && typeof value === "object" && !Array.isArray(value)
						? extend(true, { ...(target[key] || {}) }, value)
						: value;
			}
		}
		return target;
	};
	Object.assign($, {
		each(obj, fn) {
			if (Array.isArray(obj)) obj.every((v, i) => fn.call(v, i, v) !== false);
			else Object.entries(obj || {}).every(([k, v]) => fn.call(v, k, v) !== false);
			return obj;
		},
		map: (arr, fn) =>
			(Array.isArray(arr) ? arr : Object.values(arr || {}))
				.map((v, i) => fn(v, i))
				.flat()
				.filter((v) => v != null),
		extend,
		isArray: Array.isArray,
		isFunction: (f) => typeof f === "function",
		isPlainObject: (o) => !!o && Object.getPrototypeOf(o) === Object.prototype,
		isEmptyObject: (o) => !o || Object.keys(o).length === 0,
		inArray: (v, arr) => (arr || []).indexOf(v),
		trim: (s) => String(s ?? "").trim(),
		when: (...ps) => Promise.all(ps),
	});
	return $;
}

// --- Dialogs ----------------------------------------------------------------------

const PROMPT_TYPES = {
	"Small Text": "textarea",
	Text: "textarea",
	"Long Text": "textarea",
	"Text Editor": "textarea",
	Select: "select",
	Check: "checkbox",
};
const LAYOUT_TYPES = new Set(["Section Break", "Column Break", "Tab Break", "HTML", "Heading", "Button"]);

// frappe.ui.Dialog / frappe.prompt on top of frappe-ui's prompt dialog: plain
// inputs only (text, long text, select, check). Link fields become text boxes.
export function makeDialogClass(note) {
	return class ScriptDialog {
		constructor(opts = {}) {
			this.opts = opts;
			this.values = {};
			this.fields = (opts.fields || []).filter((df) => {
				if (df.fieldtype === "Table") note("frappe.ui.Dialog table field");
				return df.fieldname && !LAYOUT_TYPES.has(df.fieldtype) && df.fieldtype !== "Table";
			});
			for (const df of this.fields) if (df.default != null) this.values[df.fieldname] = df.default;
			this.fields_dict = Object.fromEntries(
				this.fields.map((df) => [
					df.fieldname,
					{
						df,
						get_value: () => this.values[df.fieldname],
						set_value: (v) => this.set_value(df.fieldname, v),
						$wrapper: silentStub(),
					},
				])
			);
			this.$wrapper = silentStub();
			this.$body = silentStub();
		}
		show() {
			const fields = this.fields.map((df) => {
				const type = PROMPT_TYPES[df.fieldtype] || "text";
				const value = this.values[df.fieldname];
				const field = {
					name: df.fieldname,
					label: df.label || df.fieldname,
					required: !!df.reqd,
					type,
					defaultValue: type === "checkbox" ? !!cint(value) : value == null ? "" : String(value),
				};
				if (type === "select") {
					const opts = Array.isArray(df.options) ? df.options : String(df.options || "").split("\n");
					field.options = opts
						.map((o) => (typeof o === "object" ? o : { label: o, value: o }))
						.filter((o) => o.value !== "" || o.label !== "");
				}
				return field;
			});
			this.handle = dialog.prompt({
				title: htmlToText(this.opts.title) || "Enter details",
				fields,
				confirmLabel: this.opts.primary_action_label || "Submit",
				onConfirm: async ({ values }) => {
					for (const df of this.fields) {
						const v = values[df.fieldname];
						this.values[df.fieldname] = df.fieldtype === "Check" ? (v ? 1 : 0) : v;
					}
					await this.opts.primary_action?.(this.get_values());
				},
			});
		}
		hide() {
			this.handle?.close();
		}
		get_values() {
			return { ...this.values };
		}
		get_value(fieldname) {
			return this.values[fieldname];
		}
		set_value(fieldname, value) {
			this.values[fieldname] = value;
			return Promise.resolve();
		}
		set_values(obj) {
			Object.assign(this.values, obj);
			return Promise.resolve();
		}
		set_primary_action(label, fn) {
			this.opts.primary_action_label = label;
			this.opts.primary_action = fn;
		}
		clear() {
			this.values = {};
		}
	};
}

// --- Link queries -----------------------------------------------------------------

// What a get_query / set_query function returns, in the shape search_link takes:
// a method path string, or {query, filters, searchfield}.
export function normalizeQuery(result) {
	if (!result) return {};
	if (typeof result === "string") return { query: result };
	if (typeof result !== "object") return {};
	const { query, filters, searchfield } = result;
	return { query: query || undefined, filters: filters || undefined, searchfield };
}

// Field link_filters (a {field: value | [op, value]} map) plus a script's
// filters, which may be a map or a list of [doctype?, field, op, value].
export function mergeFilters(base, extra, doctype) {
	if (!extra || (typeof extra === "object" && !Object.keys(extra).length)) return base || {};
	const baseIsEmpty = !base || !Object.keys(base).length;
	if (!Array.isArray(extra)) return { ...(base || {}), ...extra };
	if (baseIsEmpty) return extra;
	const fromBase = Object.entries(base).map(([field, value]) =>
		Array.isArray(value) ? [doctype, field, value[0], value[1]] : [doctype, field, "=", value]
	);
	return [...fromBase, ...extra];
}
