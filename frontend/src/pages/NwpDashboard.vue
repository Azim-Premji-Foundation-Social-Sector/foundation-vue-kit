<template>
	<AppLayout no-sidebar>
		<PageHeader description="Patient claims and grant tracking">
			<template #title>
				<h1 class="text-lg font-medium text-ink-gray-9">Network Hospital Programme</h1>
			</template>
			<template #actions>
				<Button variant="subtle" :loading="loading" @click="loadAll">Refresh</Button>
			</template>
		</PageHeader>

		<div class="mx-auto max-w-7xl">
			<!-- Filters -->
			<form
				class="surface-ring mb-8 grid items-end gap-3 rounded-2xl bg-surface-base p-4 sm:grid-cols-2 lg:grid-cols-4"
				@submit.prevent="loadAll"
			>
				<FormControl
					v-model="f.hospital"
					type="select"
					label="Hospital"
					:options="hospitalOptions"
				/>
				<FormControl
					v-model="f.organization"
					type="select"
					label="Division"
					:options="divisionOptions"
				/>
				<FormControl
					v-model="f.department"
					type="select"
					label="Department"
					:options="deptOptions"
				/>
				<FormControl
					v-model="f.service"
					type="select"
					label="Service type"
					:options="SERVICES"
				/>
				<FormControl
					v-model="f.year"
					type="select"
					label="Financial year"
					:options="yearOptions"
				/>
				<FormControl v-model="f.from" type="date" label="From date" />
				<FormControl v-model="f.to" type="date" label="To date" />
				<FormControl
					v-model="f.donor"
					type="select"
					label="Donor category"
					:options="donorOptions"
				/>
				<div class="flex gap-2 sm:col-span-2 lg:col-span-4 lg:justify-end">
					<Button
						v-if="activeFilters"
						type="button"
						variant="subtle"
						@click="clearFilters"
						>Clear {{ activeFilters }} filter{{ activeFilters > 1 ? "s" : "" }}</Button
					>
					<Button type="submit" variant="solid" :loading="loading">Apply filters</Button>
				</div>
			</form>

			<ErrorMessage :message="error" class="mb-4" />

			<!-- Overview cards -->
			<h2 class="mb-2 text-sm font-medium text-ink-gray-6">Overview</h2>
			<div
				class="mb-8 grid grid-cols-2 gap-3 transition-opacity md:grid-cols-3 xl:grid-cols-6"
				:class="loading ? 'opacity-50' : ''"
				:aria-busy="loading"
			>
				<button
					v-for="card in cards"
					:key="card.key"
					type="button"
					class="card-tile surface-ring flex flex-col gap-3 rounded-2xl bg-surface-base p-4 text-left outline-none focus-visible:ring-2 focus-visible:ring-outline-gray-4"
					:class="drill?.key === card.key ? 'selected-card' : ''"
					@click="openDrill(card.key)"
				>
					<span
						class="flex h-8 w-8 items-center justify-center rounded-lg"
						:class="card.tint"
					>
						<LucideIcon :name="card.icon" class="h-4 w-4 [stroke-width:1.75]" />
					</span>
					<span>
						<span
							class="block text-2xl font-semibold tabular-nums leading-tight text-ink-gray-9"
							>{{ card.value }}</span
						>
						<span class="mt-0.5 block text-xs leading-snug text-ink-gray-6">{{
							card.label
						}}</span>
					</span>
				</button>
			</div>

			<!-- Contribution summary -->
			<h2 class="mb-2 text-sm font-medium text-ink-gray-6">Contribution summary</h2>
			<div
				class="surface-ring mb-3 overflow-x-auto rounded-2xl bg-surface-base transition-opacity"
				:class="loading ? 'opacity-50' : ''"
			>
				<table class="w-full min-w-[560px] border-collapse text-sm">
					<thead>
						<tr class="text-xs font-semibold">
							<th class="bg-surface-gray-2 px-4 py-3 text-left text-ink-gray-7">
								Contribution type
							</th>
							<th
								class="w-40 bg-green-100 px-4 py-3 text-right text-green-800 dark:bg-green-900/40 dark:text-green-300"
							>
								NWP
							</th>
							<th
								class="w-40 bg-blue-100 px-4 py-3 text-right text-blue-800 dark:bg-blue-900/40 dark:text-blue-300"
							>
								Others
							</th>
							<th
								class="w-40 bg-surface-gray-3 px-4 py-3 text-right text-ink-gray-8"
							>
								Total
							</th>
						</tr>
					</thead>
					<tbody>
						<template v-for="row in table" :key="row.key">
							<tr
								class="border-t border-outline-gray-1"
								:class="[
									row.strong ? 'font-semibold' : '',
									row.drill || row.toggle ? 'row-hover cursor-pointer' : '',
								]"
								@click="
									row.toggle
										? (donorOpen = !donorOpen)
										: row.drill && openDrill(row.drill)
								"
							>
								<td
									class="px-4 py-3 text-ink-gray-9"
									:class="row.strong ? 'bg-surface-gray-2' : ''"
								>
									<!-- The row handles the click; the button gives keyboard users a stop. -->
									<button
										v-if="row.drill || row.toggle"
										type="button"
										class="flex items-center gap-1.5 rounded text-left outline-none focus-visible:ring-2 focus-visible:ring-outline-gray-4"
										:aria-expanded="row.toggle ? donorOpen : undefined"
									>
										<LucideIcon
											v-if="row.toggle"
											name="chevron-right"
											class="h-3.5 w-3.5 transition-transform motion-reduce:transition-none"
											:class="donorOpen ? 'rotate-90' : ''"
										/>{{ row.label }}
									</button>
									<template v-else>{{ row.label }}</template>
								</td>
								<td
									class="px-4 py-3 text-right tabular-nums"
									:class="[
										row.strong
											? 'bg-green-200/70 text-green-900 dark:bg-green-900/50 dark:text-green-200'
											: 'bg-green-50 text-green-800 dark:bg-green-900/20 dark:text-green-300',
										isZero(row.nwp) ? 'opacity-50' : '',
									]"
								>
									{{ row.nwp }}
								</td>
								<td
									class="px-4 py-3 text-right tabular-nums"
									:class="[
										row.strong
											? 'bg-blue-200/70 text-blue-900 dark:bg-blue-900/50 dark:text-blue-200'
											: 'bg-blue-50 text-blue-800 dark:bg-blue-900/20 dark:text-blue-300',
										isZero(row.others) ? 'opacity-50' : '',
									]"
								>
									{{ row.others }}
								</td>
								<td
									class="px-4 py-3 text-right tabular-nums text-ink-gray-9"
									:class="[
										row.strong ? 'bg-surface-gray-3' : 'bg-surface-gray-1',
										isZero(row.total) ? 'opacity-50' : '',
									]"
								>
									{{ row.total }}
								</td>
							</tr>
							<template v-if="row.toggle && donorOpen">
								<tr
									v-for="d in donorRows"
									:key="d.name"
									class="row-hover cursor-pointer border-t border-outline-gray-1 text-[13px]"
									@click="openDrill('donor', d.name)"
								>
									<td
										class="border-l-4 border-blue-300 py-2.5 pl-9 pr-4 text-ink-gray-7 dark:border-blue-700"
									>
										{{ d.name }}
									</td>
									<td
										class="bg-green-50 px-4 py-2.5 text-right text-ink-gray-4 dark:bg-green-900/20"
									>
										—
									</td>
									<td
										class="bg-blue-50 px-4 py-2.5 text-right tabular-nums text-blue-800 dark:bg-blue-900/20 dark:text-blue-300"
									>
										{{ rs(d.amount) }}
									</td>
									<td
										class="bg-surface-gray-1 px-4 py-2.5 text-right tabular-nums"
									>
										{{ rs(d.amount) }}
									</td>
								</tr>
							</template>
						</template>
					</tbody>
				</table>
			</div>
			<p v-if="!loading && !approved.length" class="mb-8 text-sm text-ink-gray-6">
				No approved claims match these filters. Clear a filter or widen the dates.
			</p>
			<div v-else class="mb-8" />

			<!-- Drill-down -->
			<section v-if="drill" id="drill" class="mb-10 scroll-mt-20">
				<div class="mb-2 flex items-start justify-between gap-3">
					<div>
						<h2 class="text-base font-semibold text-ink-gray-9">{{ drill.title }}</h2>
						<p class="text-sm text-ink-gray-6">
							{{ drill.sub }} · {{ drillRows.length }} records
						</p>
					</div>
					<Button variant="subtle" @click="drill = null">Close</Button>
				</div>
				<div class="surface-ring overflow-x-auto rounded-2xl bg-surface-base">
					<table class="w-full min-w-[560px] text-sm">
						<thead class="bg-surface-gray-1 text-xs text-ink-gray-6">
							<tr>
								<th
									v-for="c in drill.columns"
									:key="c.key"
									class="px-4 py-2.5 font-medium"
									:class="c.money ? 'text-right' : 'text-left'"
								>
									{{ c.label }}
								</th>
							</tr>
						</thead>
						<tbody>
							<tr
								v-for="r in drillPage"
								:key="r.name"
								class="border-t border-outline-gray-1"
							>
								<td
									v-for="c in drill.columns"
									:key="c.key"
									class="px-4 py-2.5"
									:class="c.money ? 'text-right tabular-nums' : ''"
								>
									<RouterLink
										v-if="c.link && claimRoute"
										:to="{
											name: 'DoctypeForm',
											params: { doctypeRoute: claimRoute, name: r.name },
										}"
										class="text-blue-700 underline-offset-2 hover:underline dark:text-blue-400"
										>{{ r[c.key] }}</RouterLink
									>
									<template v-else>{{
										c.money ? rs(r[c.key]) : r[c.key] || "—"
									}}</template>
								</td>
							</tr>
							<tr v-if="!drillRows.length">
								<td
									:colspan="drill.columns.length"
									class="px-4 py-8 text-center text-ink-gray-5"
								>
									No records for these filters.
								</td>
							</tr>
						</tbody>
					</table>
				</div>
				<div
					v-if="drillRows.length > PAGE"
					class="mt-3 flex items-center justify-end gap-3 text-sm text-ink-gray-6"
				>
					<Button variant="subtle" :disabled="page === 0" @click="page--"
						>Previous</Button
					>
					<span
						>{{ page * PAGE + 1 }}–{{
							Math.min((page + 1) * PAGE, drillRows.length)
						}}
						of {{ drillRows.length }}</span
					>
					<Button
						variant="subtle"
						:disabled="(page + 1) * PAGE >= drillRows.length"
						@click="page++"
						>Next</Button
					>
				</div>
			</section>
		</div>
	</AppLayout>
</template>

<script setup>
import { computed, nextTick, onMounted, reactive, ref, watch } from "vue";
import { useDebounceFn } from "@vueuse/core";
import { Button, ErrorMessage, FormControl, call } from "frappe-ui";
import AppLayout from "@/layouts/AppLayout.vue";
import PageHeader from "@/components/PageHeader.vue";
import LucideIcon from "@/components/LucideIcon.vue";
import { findModuleByDoctype } from "@/data/modules";
import { setPageTitle } from "@/data/pageTitle";

setPageTitle("NWP Dashboard");

const PAGE = 25;
const SERVICES = [
	{ label: "All service types", value: "" },
	{ label: "In Patient (IPD)", value: "In Patient Service" },
	{ label: "Out Patient (OPD)", value: "Out Patient Service" },
	{ label: "Day Care", value: "Day Care Service" },
];
const rs = (v) => "₹" + Math.round(Number(v) || 0).toLocaleString("en-IN");
const n = (v) => Number(v) || 0;
const sum = (rows, key) => rows.reduce((t, r) => t + n(r[key]), 0);

const f = reactive({
	hospital: "",
	organization: "",
	department: "",
	service: "",
	year: "",
	from: "",
	to: "",
	donor: "",
});
const loading = ref(false);
const error = ref(null);
const hospitals = ref([]);
const departments = ref([]);
const years = ref([]);
const donors = ref([]);
const claims = ref([]);
const budgets = ref([]);
const disbursements = ref([]);
const donorOpen = ref(false);
const activeFilters = computed(() => Object.values(f).filter(Boolean).length);
const drill = ref(null);
const page = ref(0);

const list = (doctype, fields, filters = []) =>
	call("frappe.client.get_list", {
		doctype,
		fields,
		filters,
		limit_page_length: 0,
		order_by: "creation desc",
	});
const opts = (all, rows) => [
	{ label: all, value: "" },
	...rows.map((v) => ({ label: v, value: v })),
];

const hospitalOptions = computed(() =>
	opts(
		"All hospitals",
		hospitals.value.map((h) => h.name)
	)
);
const divisionOptions = computed(() => {
	const pool = f.hospital
		? hospitals.value.filter((h) => h.name === f.hospital)
		: hospitals.value;
	return opts("All divisions", [...new Set(pool.map((h) => h.organization).filter(Boolean))]);
});
const deptOptions = computed(() => opts("All departments", departments.value));
const yearOptions = computed(() => opts("All years", years.value));
const donorOptions = computed(() => opts("All donors", donors.value));

// Choosing a hospital narrows the division list, and a single match is picked for you.
watch(
	() => f.hospital,
	() => {
		const choices = divisionOptions.value.slice(1);
		if (f.hospital && choices.length === 1) f.organization = choices[0].value;
		else if (!choices.some((c) => c.value === f.organization)) f.organization = "";
	}
);

async function loadAll() {
	loading.value = true;
	error.value = null;
	const cf = [],
		bf = [],
		df = [];
	if (f.hospital) {
		cf.push(["organization_copy", "=", f.hospital]);
		bf.push(["hospital_name", "=", f.hospital]);
		df.push(["hospital_name", "=", f.hospital]);
	}
	if (f.organization) {
		cf.push(["organization", "=", f.organization]);
		bf.push(["organization_name", "=", f.organization]);
		df.push(["organization", "=", f.organization]);
	}
	if (f.department) cf.push(["treatment_category", "=", f.department]);
	if (f.service) cf.push(["type_of_service", "=", f.service]);
	if (f.year) bf.push(["financial_year", "=", f.year]);
	if (f.from) {
		cf.push(["invoice_date", ">=", f.from]);
		bf.push(["date_of_approval", ">=", f.from]);
		df.push(["date", ">=", f.from]);
	}
	if (f.to) {
		cf.push(["invoice_date", "<=", f.to]);
		bf.push(["date_of_approval", "<=", f.to]);
		df.push(["date", "<=", f.to]);
	}
	if (f.donor) cf.push(["other_donor_name", "=", f.donor]);
	try {
		const safe = (p) => p.catch(() => []);
		[claims.value, budgets.value, disbursements.value] = await Promise.all([
			safe(list("Patient Claim Form", ["*"], cf)),
			safe(list("Network Hospital Budget", ["*"], bf)),
			safe(list("Budget Disbursement", ["*"], df)),
		]);
	} catch (e) {
		error.value = e;
	} finally {
		loading.value = false;
	}
}

function clearFilters() {
	Object.keys(f).forEach((k) => (f[k] = ""));
	loadAll();
}

const autoApply = useDebounceFn(loadAll, 350);
let ready = false;
watch(f, () => ready && autoApply());

onMounted(async () => {
	const safe = (p) => p.catch(() => []);
	const [h, d, y, dn] = await Promise.all([
		safe(list("Hospital With Organization", ["name", "organization"])),
		safe(list("Department", ["name"])),
		safe(list("Financial Year", ["name"])),
		safe(list("Patient Claim Form", ["other_donor_name"], [["other_donor_name", "!=", ""]])),
	]);
	hospitals.value = h;
	departments.value = d.map((x) => x.name);
	years.value = y.map((x) => x.name);
	donors.value = [
		...new Set(dn.map((x) => (x.other_donor_name || "").trim()).filter(Boolean)),
	].sort();
	await loadAll();
	ready = true;
});

// Only Approved claims count everywhere, as on the Desk dashboard.
const approved = computed(() => claims.value.filter((r) => r.approval_status === "Approved"));
const yes = computed(() =>
	approved.value.filter((r) => r.does_it_require_apf_contribution === "Yes")
);
const no = computed(() =>
	approved.value.filter((r) => r.does_it_require_apf_contribution === "No")
);

const t = computed(() => {
	const hDef = sum(yes.value, "existing_hospital_contribution");
	const hAddY = sum(yes.value, "additional_hospital_contribution");
	const hAddN = sum(no.value, "additional_hospital_contribution");
	const patY = sum(yes.value, "patient_contribution_yes");
	const patN = sum(no.value, "patient_contribution_yes");
	const donor = sum(no.value, "other_donor_contribution");
	const nwp = sum(yes.value, "apf_contribution");
	const gN = hDef + hAddY + nwp;
	const gO = hAddN + donor;
	return {
		hDef,
		hAddY,
		hAddN,
		patY,
		patN,
		donor,
		nwp,
		gN,
		gO,
		approved: sum(budgets.value, "total_budget"),
		disbursed: sum(disbursements.value, "disbursed_amount"),
	};
});

const cards = computed(() => [
	{
		key: "all",
		label: "Total patients supported",
		value: approved.value.length.toLocaleString("en-IN"),
		tint: "bg-green-100 text-green-600",
		icon: "users",
	},
	{
		key: "nwh",
		label: "Patients supported under NWP",
		value: yes.value.length.toLocaleString("en-IN"),
		tint: "bg-blue-100 text-blue-600",
		icon: "heart-pulse",
	},
	{
		key: "g-approved",
		label: "Grant approved",
		value: rs(t.value.approved),
		tint: "bg-blue-100 text-blue-600",
		icon: "wallet",
	},
	{
		key: "g-disbursed",
		label: "Grant disbursed",
		value: rs(t.value.disbursed),
		tint: "bg-orange-100 text-orange-600",
		icon: "send",
	},
	{
		key: "g-utilized",
		label: "Grant utilized",
		value: rs(t.value.nwp),
		tint: "bg-green-100 text-green-600",
		icon: "badge-check",
	},
	{
		key: "g-balance",
		label: "Balance amount",
		value: rs(t.value.approved - t.value.nwp),
		tint: "bg-purple-100 text-purple-600",
		icon: "scale",
	},
]);

const DASH = "—";
const isZero = (v) => v === DASH || v === "₹0";
const table = computed(() => {
	const v = t.value;
	return [
		{
			key: "def",
			label: "Default Hospital Contribution",
			nwp: rs(v.hDef),
			others: DASH,
			total: rs(v.hDef),
			drill: "hosp-default",
		},
		{
			key: "add",
			label: "Additional Hospital Contribution",
			nwp: rs(v.hAddY),
			others: rs(v.hAddN),
			total: rs(v.hAddY + v.hAddN),
			drill: "hosp-add",
		},
		{
			key: "nwp",
			label: "NWP Contribution",
			nwp: rs(v.nwp),
			others: DASH,
			total: rs(v.nwp),
			drill: "apf-sub",
		},
		{
			key: "donor",
			label: "Other Donor Contribution",
			nwp: DASH,
			others: rs(v.donor),
			total: rs(v.donor),
			toggle: true,
		},
		{
			key: "sub",
			label: "Total Subsidy",
			nwp: rs(v.gN),
			others: rs(v.gO),
			total: rs(v.gN + v.gO),
			strong: true,
		},
		{
			key: "pat",
			label: "Patient Contribution",
			nwp: rs(v.patY),
			others: rs(v.patN),
			total: rs(v.patY + v.patN),
			drill: "pat-contrib",
		},
		{
			key: "bill",
			label: "Total Bill",
			nwp: rs(v.gN + v.patY),
			others: rs(v.gO + v.patN),
			total: rs(v.gN + v.gO + v.patY + v.patN),
			strong: true,
		},
	];
});

const donorRows = computed(() => {
	const by = {};
	no.value.forEach((r) => {
		const name = (r.other_donor_name || "").trim() || "Other";
		by[name] = (by[name] || 0) + n(r.other_donor_contribution);
	});
	return Object.keys(by)
		.sort()
		.map((name) => ({ name, amount: by[name] }));
});

// Drill-down definitions: which records, and which columns to show.
const CLAIM_COLS = [
	{ key: "name", label: "Claim", link: true },
	{ key: "organization_copy", label: "Hospital" },
	{ key: "invoice_date", label: "Invoice date" },
	{ key: "type_of_service", label: "Service" },
	{ key: "existing_hospital_contribution", label: "Hospital", money: true },
	{ key: "additional_hospital_contribution", label: "Additional hospital", money: true },
	{ key: "apf_contribution", label: "NWP", money: true },
	{ key: "other_donor_contribution", label: "Other donor", money: true },
	{ key: "patient_contribution_yes", label: "Patient", money: true },
];
const DRILLS = {
	all: { title: "Total patients supported", sub: "All approved patient claims", src: "C" },
	nwh: {
		title: "Patients supported under NWP",
		sub: "NWP required = Yes",
		src: "C",
		f: (r) => r.does_it_require_apf_contribution === "Yes",
	},
	"apf-sub": {
		title: "NWP contribution",
		sub: "NWP required = Yes claims",
		src: "C",
		f: (r) => r.does_it_require_apf_contribution === "Yes",
	},
	"pat-contrib": { title: "Patient contribution", sub: "All approved claims", src: "C" },
	"hosp-default": {
		title: "Default hospital contribution",
		sub: "NWP required = Yes claims",
		src: "C",
		f: (r) => r.does_it_require_apf_contribution === "Yes",
	},
	"hosp-add": {
		title: "Additional hospital contribution",
		sub: "All approved claims",
		src: "C",
	},
	"g-utilized": {
		title: "Grant utilized",
		sub: "NWP required = Yes claims",
		src: "C",
		f: (r) => r.does_it_require_apf_contribution === "Yes",
	},
	"g-approved": { title: "Grant approved", sub: "Network Hospital Budget records", src: "B" },
	"g-balance": { title: "Balance amount", sub: "Grant approved minus grant utilized", src: "B" },
	"g-disbursed": { title: "Grant disbursed", sub: "Budget Disbursement records", src: "D" },
	donor: { title: "Other donor contribution", sub: "NWP required = No claims", src: "C" },
};
const BUDGET_COLS = [
	{ key: "name", label: "Record" },
	{ key: "hospital_name", label: "Hospital" },
	{ key: "financial_year", label: "Financial year" },
	{ key: "date_of_approval", label: "Approved on" },
	{ key: "total_budget", label: "Budget", money: true },
];
const DISB_COLS = [
	{ key: "name", label: "Record" },
	{ key: "hospital_name", label: "Hospital" },
	{ key: "date", label: "Date" },
	{ key: "disbursed_amount", label: "Disbursed", money: true },
];

function openDrill(key, donorName) {
	const def = DRILLS[key];
	if (!def) return;
	drill.value = {
		key,
		donorName,
		title: donorName ? `${def.title} — ${donorName}` : def.title,
		sub: def.sub,
		src: def.src,
		filter:
			key === "donor"
				? (r) =>
						r.does_it_require_apf_contribution === "No" &&
						((r.other_donor_name || "").trim() || "Other") === donorName
				: def.f,
		columns: def.src === "C" ? CLAIM_COLS : def.src === "B" ? BUDGET_COLS : DISB_COLS,
	};
	page.value = 0;
	nextTick(() =>
		document.getElementById("drill")?.scrollIntoView({ behavior: "smooth", block: "start" })
	);
}

const drillRows = computed(() => {
	const d = drill.value;
	if (!d) return [];
	if (d.src === "B") return budgets.value;
	if (d.src === "D") return disbursements.value;
	return d.filter ? approved.value.filter(d.filter) : approved.value;
});
const drillPage = computed(() =>
	drillRows.value.slice(page.value * PAGE, (page.value + 1) * PAGE)
);
const claimRoute = computed(() => findModuleByDoctype("Patient Claim Form")?.route || "");
</script>

<style scoped>
/* Depth from a shadow ring; the transparent border keeps an edge in forced-colors mode. */
.surface-ring {
	border: 1px solid transparent;
	box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.08), 0 1px 2px rgba(0, 0, 0, 0.05);
}
:global([data-theme="dark"]) .surface-ring {
	box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.1), 0 1px 2px rgba(0, 0, 0, 0.4);
}
.card-tile {
	-webkit-tap-highlight-color: transparent;
	transition: box-shadow 150ms ease-out, transform 150ms ease-out;
}
.selected-card {
	box-shadow: 0 0 0 2px rgba(79, 70, 229, 0.55), 0 1px 2px rgba(0, 0, 0, 0.05);
}
@media (hover: hover) {
	.card-tile:hover {
		transform: translateY(-2px);
		box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.12), 0 8px 20px rgba(0, 0, 0, 0.1);
	}
	.row-hover:hover {
		background: rgba(0, 0, 0, 0.035);
	}
}
@media (prefers-reduced-motion: reduce) {
	.card-tile,
	.card-tile:hover {
		transform: none;
		transition: none;
	}
}
</style>
