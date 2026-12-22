// The bridge between a Desk Custom HTML Block and the Vue app.
//
// A block runs in a sandboxed frame (CustomBlockFrame.vue) with no session of its
// own. Desk blocks are written against Desk's globals (frappe.call, frappe.db,
// moment, format_number...), so the frame gets small stand-ins for the common
// ones. Every server call is passed to this page, which makes it with the user's
// own session and permissions, exactly what the same script could do in Desk.

import { activeModule } from "@/data/modules";

// Runs inside the frame. Turned into source text, so it must not use anything
// from this module: what it needs comes in through `config`.
function frameBridge(config) {
	var seq = 0;
	var waiting = {};

	function ask(kind, data) {
		return new Promise(function (resolve, reject) {
			var id = ++seq;
			waiting[id] = { resolve: resolve, reject: reject };
			parent.postMessage({ kitBlock: "request", id: id, kind: kind, data: data }, "*");
		});
	}
	window.addEventListener("message", function (event) {
		var msg = event.data;
		if (event.source !== parent || !msg || msg.kitBlock !== "reply" || !waiting[msg.id]) return;
		var entry = waiting[msg.id];
		delete waiting[msg.id];
		if (msg.error) entry.reject(new Error(msg.error));
		else entry.resolve(msg.data);
	});

	// fetch() to the site's /api: made by the page, with the user's session.
	var nativeFetch = window.fetch;
	window.fetch = function (input, init) {
		init = init || {};
		var url = typeof input === "string" ? input : (input && input.url) || "";
		if (url.indexOf(config.origin + "/") === 0) url = url.slice(config.origin.length);
		if (url.indexOf("/api/") !== 0) return nativeFetch.apply(window, arguments);
		if (init.body != null && typeof init.body !== "string") {
			return Promise.reject(new Error("Only text bodies can be sent from a block"));
		}
		var headers = init.headers || {};
		var type = headers["Content-Type"] || headers["content-type"] || "application/json";
		return ask("fetch", {
			url: url,
			method: (init.method || "GET").toUpperCase(),
			body: init.body == null ? null : init.body,
			contentType: type,
		}).then(function (res) {
			return new Response(res.body, {
				status: res.status,
				headers: { "Content-Type": res.contentType || "application/json" },
			});
		});
	};

	function post(method, args) {
		return fetch("/api/method/" + method, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(args || {}),
		}).then(function (res) {
			return res.json().then(
				function (json) {
					if (!res.ok) {
						var err = new Error((json && json.exception) || "HTTP " + res.status);
						err.response = json;
						throw err;
					}
					return json;
				},
				function () {
					throw new Error("HTTP " + res.status);
				}
			);
		});
	}
	function xcall(method, args) {
		return post(method, args).then(function (json) {
			return json.message;
		});
	}

	function pad(n) {
		return (n < 10 ? "0" : "") + n;
	}
	// moment() for the calls blocks make on dates: add/subtract, startOf/endOf
	// (day, week, isoWeek, month, year) and format with YYYY MM DD HH mm ss tokens.
	function Moment(date) {
		this._d = date;
	}
	var UNIT = { d: "day", day: "day", days: "day", w: "week", week: "week", weeks: "week",
		M: "month", month: "month", months: "month", y: "year", year: "year", years: "year" };
	Moment.prototype = {
		clone: function () {
			return new Moment(new Date(this._d.getTime()));
		},
		add: function (n, unit) {
			var d = new Date(this._d.getTime());
			var u = UNIT[unit] || unit;
			if (u === "day") d.setDate(d.getDate() + n);
			else if (u === "week") d.setDate(d.getDate() + 7 * n);
			else if (u === "month") d.setMonth(d.getMonth() + n);
			else if (u === "year") d.setFullYear(d.getFullYear() + n);
			return new Moment(d);
		},
		subtract: function (n, unit) {
			return this.add(-n, unit);
		},
		startOf: function (unit) {
			var d = new Date(this._d.getFullYear(), this._d.getMonth(), this._d.getDate());
			var u = UNIT[unit] || unit;
			if (u === "isoWeek") d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
			else if (u === "week") d.setDate(d.getDate() - d.getDay());
			else if (u === "month") d.setDate(1);
			else if (u === "year") d.setMonth(0, 1);
			return new Moment(d);
		},
		endOf: function (unit) {
			var u = UNIT[unit] || unit;
			var start = this.startOf(u);
			var next = u === "isoWeek" ? start.add(1, "week") : u === "day" ? start.add(1, "day") : start.add(1, u);
			return new Moment(new Date(next._d.getTime() - 1));
		},
		format: function (fmt) {
			var d = this._d;
			return (fmt || "YYYY-MM-DD")
				.replace("YYYY", d.getFullYear())
				.replace("MM", pad(d.getMonth() + 1))
				.replace("DD", pad(d.getDate()))
				.replace("HH", pad(d.getHours()))
				.replace("mm", pad(d.getMinutes()))
				.replace("ss", pad(d.getSeconds()));
		},
		toDate: function () {
			return new Date(this._d.getTime());
		},
		valueOf: function () {
			return this._d.getTime();
		},
	};
	window.moment = function (value) {
		if (value == null) return new Moment(new Date());
		if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
			var p = value.split("-");
			return new Moment(new Date(+p[0], +p[1] - 1, +p[2]));
		}
		return new Moment(new Date(value instanceof Moment ? value._d : value));
	};

	function escapeHtml(value) {
		return String(value == null ? "" : value)
			.replace(/&/g, "&amp;")
			.replace(/</g, "&lt;")
			.replace(/>/g, "&gt;")
			.replace(/"/g, "&quot;")
			.replace(/'/g, "&#39;");
	}

	window.__ = function (text, args) {
		var out = String(text == null ? "" : text);
		(args || []).forEach(function (arg, i) {
			out = out.split("{" + i + "}").join(arg);
		});
		return out;
	};
	window.format_number = function (value, format, precision) {
		var n = Number(value);
		if (!isFinite(n)) return "";
		var digits = precision == null ? 2 : precision;
		return n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
	};

	var frappe = (window.frappe = {
		csrf_token: "kit",
		boot: {},
		session: { user: config.user },
		route_options: null,
		call: function (opts, args) {
			if (typeof opts === "string") opts = { method: opts, args: args };
			var p = post(opts.method, opts.args).then(
				function (json) {
					if (opts.callback) opts.callback(json);
					return json;
				},
				function (err) {
					if (opts.error) opts.error(err);
					throw err;
				}
			);
			if (opts.always) p.then(opts.always, opts.always);
			return p;
		},
		xcall: xcall,
		db: {
			count: function (doctype, args) {
				args = args || {};
				return xcall("frappe.client.get_count", {
					doctype: doctype,
					filters: args.filters || null,
					distinct: args.distinct || false,
				});
			},
			get_list: function (doctype, args) {
				args = args || {};
				return xcall("frappe.client.get_list", {
					doctype: doctype,
					fields: args.fields || ["name"],
					filters: args.filters || null,
					or_filters: args.or_filters || null,
					order_by: args.order_by || null,
					group_by: args.group_by || null,
					limit_start: args.start || args.limit_start || 0,
					limit_page_length: args.limit != null ? args.limit : args.limit_page_length != null ? args.limit_page_length : 20,
				});
			},
			get_value: function (doctype, filters, fieldname) {
				return post("frappe.client.get_value", { doctype: doctype, filters: filters, fieldname: fieldname });
			},
			get_single_value: function (doctype, field) {
				return xcall("frappe.client.get_single_value", { doctype: doctype, field: field });
			},
			get_doc: function (doctype, name) {
				return xcall("frappe.client.get", { doctype: doctype, name: name });
			},
			exists: function (doctype, name) {
				return xcall("frappe.client.get_count", { doctype: doctype, filters: { name: name } }).then(
					function (n) {
						return n > 0;
					}
				);
			},
		},
		utils: {
			escape_html: escapeHtml,
			get_url: function (path) {
				return config.origin + (path || "");
			},
		},
		datetime: {
			get_today: function () {
				return window.moment().format("YYYY-MM-DD");
			},
			nowdate: function () {
				return window.moment().format("YYYY-MM-DD");
			},
			// Shows a YYYY-MM-DD date as Desk's default day-month-year.
			str_to_user: function (value) {
				var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value || "");
				return m ? m[3] + "-" + m[2] + "-" + m[1] : value || "";
			},
		},
		router: {
			slug: function (name) {
				return String(name || "").toLowerCase().replace(/ /g, "-");
			},
			on: function () {},
		},
		get_route: function () {
			return [];
		},
		get_route_str: function () {
			return "";
		},
		set_route: function () {
			var parts = [].slice.call(arguments);
			if (parts.length === 1 && Array.isArray(parts[0])) parts = parts[0];
			if (parts.length === 1 && typeof parts[0] === "string") parts = parts[0].split("/");
			var options = frappe.route_options;
			frappe.route_options = null;
			ask("route", { route: parts.map(String), options: options || null });
		},
		msgprint: function (message) {
			var text = typeof message === "object" && message ? message.message : message;
			ask("toast", { text: String(text == null ? "" : text) });
		},
		show_alert: function (message) {
			var text = typeof message === "object" && message ? message.message : message;
			ask("toast", { text: String(text == null ? "" : text) });
		},
	});

	// Links a block opens: the page decides where they go (the Vue app's list when
	// it has one), as the frame itself may not open windows.
	window.open = function (url, target) {
		ask("open", { url: String(url || ""), newTab: target === "_blank" });
		return null;
	};
}

export const frameBridgeSource = (config) =>
	`(${frameBridge.toString()})(${JSON.stringify(config).replace(/</g, "\\u003c")});`;

// Desk's colour variables blocks use in their CSS, for the current theme.
export function deskCssVariables(dark) {
	const v = dark
		? {
				"--bg-color": "#171717",
				"--fg-color": "#1c1c1c",
				"--card-bg": "#1c1c1c",
				"--control-bg": "#232323",
				"--border-color": "#2e2e2e",
				"--text-color": "#e2e2e2",
				"--text-muted": "#999999",
				"--text-light": "#7c7c7c",
				"--heading-color": "#f8f8f8",
		  }
		: {
				"--bg-color": "#f8f8f8",
				"--fg-color": "#ffffff",
				"--card-bg": "#ffffff",
				"--control-bg": "#f3f3f3",
				"--border-color": "#ededed",
				"--text-color": "#383838",
				"--text-muted": "#7c7c7c",
				"--text-light": "#999999",
				"--heading-color": "#171717",
		  };
	return `:root{${Object.entries(v)
		.map(([k, val]) => `${k}:${val}`)
		.join(";")};color-scheme:${dark ? "dark" : "light"}}`;
}

const slugOf = (doctype) => String(doctype).trim().toLowerCase().replace(/[\s_-]+/g, "-");

// Desk route options ({field: value} or {field: [op, value]}) as list filters
// ([field, op, value], which the list page passes on to the server).
function optionsToFilters(options) {
	return Object.entries(options || {}).map(([field, value]) =>
		Array.isArray(value) ? [field, String(value[0]).toLowerCase(), value[1]] : [field, "=", value]
	);
}

function listLocation(doctype, filters) {
	const query = filters.length
		? { filters: JSON.stringify(filters), filter_label: "Filtered" }
		: {};
	return { name: "DoctypeList", params: { doctypeRoute: slugOf(doctype) }, query };
}

// The module whose page holds the block, so a list opened in a new tab keeps its sidebar.
function withModule(query) {
	const mod = activeModule.value?.name;
	return mod ? { ...query, module: mod } : query;
}

// Handles one request from a block's frame. `router` keeps navigation in the app.
export async function handleBlockRequest(kind, data, router) {
	if (kind === "fetch") {
		const url = String(data?.url || "");
		// Only the site's own API, as a path: never another host.
		if (!url.startsWith("/api/") || url.includes("..") || url.includes("//")) {
			throw new Error("Blocks may only call this site's /api");
		}
		const method = ["GET", "POST"].includes(data.method) ? data.method : "GET";
		const headers = { Accept: "application/json" };
		if (method === "POST") headers["Content-Type"] = data.contentType || "application/json";
		if (window.csrf_token && window.csrf_token !== "{{ csrf_token }}") {
			headers["X-Frappe-CSRF-Token"] = window.csrf_token;
		}
		const res = await fetch(url, {
			method,
			headers,
			body: method === "POST" ? data.body : undefined,
			credentials: "same-origin",
		});
		return {
			status: res.status,
			body: await res.text(),
			contentType: res.headers.get("Content-Type") || "application/json",
		};
	}

	if (kind === "toast") {
		const { toast } = await import("frappe-ui");
		toast.info(String(data?.text || "").replace(/<[^>]*>/g, ""));
		return null;
	}

	if (kind === "route") {
		const [view, doctype, name] = data?.route || [];
		const lower = String(view || "").toLowerCase();
		if (lower === "list" && doctype) {
			router.push(listLocation(doctype, optionsToFilters(data.options)));
		} else if (lower === "form" && doctype && name) {
			router.push({ name: "DoctypeForm", params: { doctypeRoute: slugOf(doctype), name } });
		} else {
			window.location.href = "/app/" + (data?.route || []).map(encodeURIComponent).join("/");
		}
		return null;
	}

	if (kind === "open") {
		const raw = String(data?.url || "");
		let target;
		try {
			target = new URL(raw, window.location.origin);
		} catch {
			return null;
		}
		if (target.protocol !== "https:" && target.protocol !== "http:") return null;
		if (target.origin !== window.location.origin) {
			window.open(target.href, "_blank", "noopener");
			return null;
		}
		// A block builds Desk links from its own address, which inside the frame is
		// "srcdoc": a Desk list link (/app|desk|srcdoc/<doctype>?field=value) opens
		// that list here, with the same filters.
		const parts = target.pathname.split("/").filter(Boolean);
		let href = target.pathname + target.search;
		if (parts.length === 2 && ["app", "desk", "srcdoc"].includes(parts[0])) {
			const doctypeSlug = parts[1];
			const filters = [];
			for (const [field, value] of target.searchParams) {
				let parsed = value;
				try {
					parsed = JSON.parse(value);
				} catch {
					// a plain value: field = value
				}
				filters.push(
					Array.isArray(parsed)
						? [field, String(parsed[0]).toLowerCase(), parsed[1]]
						: [field, "=", value]
				);
			}
			href = router.resolve({
				name: "DoctypeList",
				params: { doctypeRoute: doctypeSlug },
				query: withModule(
					filters.length ? { filters: JSON.stringify(filters), filter_label: "Filtered" } : {}
				),
			}).href;
		} else if (parts[0] === "srcdoc") {
			href = "/app/" + parts.slice(1).join("/") + target.search;
		}
		if (data.newTab) window.open(href, "_blank", "noopener");
		else router.push(href);
		return null;
	}

	throw new Error(`Unknown request: ${kind}`);
}
