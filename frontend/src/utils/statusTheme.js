// A colour for a status-like value (a Select field's option) so lists can be
// scanned at a glance: done/active green, waiting amber, stopped red. Only
// words with a clear meaning get a colour; anything else stays gray, so a
// colour is never a guess.
const WORDS = {
	green: [
		"active", "alive", "approved", "complete", "completed", "done", "paid", "resolved",
		"enabled", "submitted", "verified", "success", "successful", "delivered", "present",
		"closed", "yes", "accepted", "registered",
	],
	amber: [
		"open", "due", "pending", "in progress", "partially paid", "partly paid", "hold",
		"on hold", "waiting", "scheduled", "to do", "todo", "unpaid", "under review",
		"awaiting", "follow up", "follow-up", "referred",
	],
	red: [
		"cancelled", "canceled", "rejected", "dead", "failed", "overdue", "expired",
		"disabled", "absent", "lost", "inactive", "blocked", "no", "declined", "deceased",
	],
	blue: ["draft", "new", "planned", "started", "sent"],
};
const LOOKUP = new Map(
	Object.entries(WORDS).flatMap(([theme, words]) => words.map((w) => [w, theme]))
);

export function statusTheme(value) {
	return LOOKUP.get(String(value ?? "").trim().toLowerCase()) || "gray";
}

// A Select field's value as a pill colour: words with a meaning keep it; any
// other option gets blue or violet by its place in the field's options, so the
// same value always shows the same colour without implying good or bad.
const PLAIN_THEMES = ["blue", "violet"];
export function optionTheme(value, field) {
	const theme = statusTheme(value);
	if (theme !== "gray") return theme;
	const options = String(field?.options || "")
		.split("\n")
		.map((o) => o.trim())
		.filter(Boolean);
	const index = options.indexOf(String(value ?? "").trim());
	return index < 0 ? "gray" : PLAIN_THEMES[index % PLAIN_THEMES.length];
}
