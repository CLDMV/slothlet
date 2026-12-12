// "As it is today": who sees a change after an object was passed once. Also partial isolation, no run, and permission rules.
import { repro } from "./_harness.mjs";
const S = `import { self } from "@cldmv/slothlet/runtime";\n`;
const files = {
	"api/users/users.mjs": S + `const all = new Map([[7, { id: 7, name: "Ann" }]]); export function get(id) { return all.get(id); } export function each(cb) { for (const u of all.values()) cb(u); } export function touch(u) { return u.id; } export function name() { return all.get(7).name; }
export async function log() { await self.audit.add(all.get(7)); }\n`,
	"api/audit/audit.mjs": `let last = null; export function add(v) { last = v; } export function latest() { return last; }\n`,
	"api/report/report.mjs": S + `export async function plain() { (await self.users.get(7)).name = "temp"; } export async function back() { const u = await self.users.get(7); await self.users.touch(u); (await self.users.get(7)).name = "temp"; } export async function each() { await self.users.each((u) => self.users.touch(u)); (await self.users.get(7)).name = "temp"; }
export async function logged() { await self.users.log(); (await self.users.get(7)).name = "temp"; } export async function viaAudit() { await self.users.log(); (await self.audit.latest()).name = "temp"; } export async function cold() { await self.users.log(); (await self.audit.latest()).name = "temp"; } export async function stranger() { (await self.audit.latest()).name = "temp"; }\n`,
	"api/page/page.mjs": S + `export async function show() { return (await self.users.get(7)).name; }\n` };
const ways = { plain: "nothing passed: get(7).name = temp", each: "each(cb) hands a user back, then get(7).name = temp", logged: "users passes its user to audit, then get(7).name = temp", viaAudit: "users passes its user to audit, audit.latest().name = temp" };
const expected = {}, good = "same run temp, request 2 Ann, open request Ann, app Ann";
for (const iso of ["full", "partial"]) for (const t of Object.values(ways)) expected[`${iso}: ${t}`] = iso === "full" ? good : "same run temp, request 2 temp, open request temp, app temp";
expected["run() with no options: each(cb)"] = good; for (const t of Object.values(ways)) expected[`full, user read outside before: ${t}`] = good; expected["full, second request after the object was logged in an earlier one: audit"] = good;
for (const [n, v] of Object.entries({ "rules: report may not call users, no run": "refused; through audit temp", "rules: report may not call users, full run": "refused; through audit Ann", "rules: report may not write users, no run": "through audit temp", "rules: report may not write users, full run": "through audit Ann" })) expected[n] = v;
await repro(import.meta.url, { files, expected, async probe({ load, row, v3 }) {
	const ready = async (rules) => { const api = await load(rules); for (const n of ["users", "audit", "report", "page"]) await api[n]; await api.users.name(); await api.audit.latest(); return api; };
	const go = async (api, f, opts) => { const run = (fn) => (opts ? api.slothlet.context.scope({ context: {}, ...opts, fn }) : api.slothlet.context.run({}, fn)); let open; const gate = new Promise((r) => { open = r; });
		const waiting = run(async () => { await gate; return api.page.show(); }); const same = await run(async () => { await f(); return api.page.show(); }); const later = await run(() => api.page.show()); open(); return `same run ${same}, request 2 ${later}, open request ${await waiting}, app ${await api.users.name()}`; };
	for (const iso of ["full", "partial"]) for (const [f, t] of Object.entries(ways)) await row(`${iso}: ${t}`, async () => { const api = await ready(); return go(api, () => api.report[f](), { isolation: iso }); });
	await row("run() with no options: each(cb)", async () => { const api = await ready(); return go(api, () => api.report.each()); });
	for (const [f, t] of Object.entries(ways)) await row(`full, user read outside before: ${t}`, async () => { const api = await ready(); await api.users.get(7); return go(api, () => api.report[f](), { isolation: "full" }); });
	await row("full, second request after the object was logged in an earlier one: audit", async () => { const api = await ready(); await api.slothlet.context.run({}, () => api.users.log()); return go(api, () => api.report.viaAudit(), { isolation: "full" }); });
	for (const [what, target] of [["call", "users.get"], ["write", "users.**"]]) for (const how of ["no run", "full run"]) await row(`rules: report may not ${what} users, ${how}`, async () => {
		const api = await ready([{ caller: "report.**", target: what === "write" && !v3 ? `${target}:write` : target, effect: "deny" }]); const run = (fn) => (how === "no run" ? fn() : api.slothlet.context.scope({ context: {}, isolation: "full", fn }));
		let said = ""; if (what === "call") said = `${await run(() => api.report.plain()).then(() => "allowed", () => "refused")}; `; await run(async () => { await api.users.log(); await api.report.stranger(); }); return `${said}through audit ${await api.users.name()}`; });
} });
