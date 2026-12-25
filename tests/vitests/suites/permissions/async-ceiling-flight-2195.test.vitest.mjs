/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/async-ceiling-flight-2195.test.vitest.mjs
 *	@Date: 2026-12-25T00:00:00-08:00 (1798185600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T03:09:35-08:00 (1798196975)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The in-flight accounting behind the detached-hand-off rule (`#2195`): a ceiling member whose call is
 * still in flight keeps its membership, and one whose call has settled drops it. Three mechanics the counter's edge
 * paths have to get right, each observable through the deferred-write rows it decides.
 *
 * A rejected async call lands its count: a leaf whose call rejects (`void f(...); throw`) keeps its ceiling while the
 * rejection is still pending, and once the rejection has settled a later detached hand-off through the same leaf
 * writes as nobody's — a leaked count would hold the write to the settled call and refuse it.
 *
 * A routine extent inside a pending call grounds nothing of the ambient call's: a routine's cascade entry that runs
 * while a leaf call is pending must not land the pending call's count — the write the call's flow makes after the
 * routine is still held to the pending call's ceiling and refused. (The reviewer's wrapper-less entry state — a
 * routine contributor whose wrapper is missing — was not constructible through the public surface on the async
 * runtime: every removal form prunes the raw contribution, and registration captures the wrapper, so the row drives
 * the reachable routine extent and pins the ambient count's integrity through it.)
 *
 * A module load's own evaluation is a caller-less context: its top level has no active `self` on the async runtime
 * (`CONTEXT_NOT_ACTIVE_SELF`), and a leaf call it makes fails closed as an absent caller
 * (`PERMISSION_DENIED`, `caller 'null'`), added inside a run or not. That is why the load's own in-flight ceiling
 * membership has no public observable — no call from a load's evaluation can consult one — and the row pins the
 * fail-closed gate instead; the load's flight itself is covered by the counter's structure (taken for the load's
 * wrapper in `runModuleLoad`, landed when the evaluation settles or throws).
 *
 * Fixture (written at run time): `wa/` holding the write target (`obj.store`) and the plain starters (`fns()`
 * handing `late`, one `await` before the write, and `late3`, an `await`, a timer and an `await`); `wb/` holding the
 * relays (`sync`, `det`, `aw`, the rejecting `rej`, and `awdet`, an async leaf that detaches its handed function and
 * returns at once); `wc/` holding the routine contributor `beat`; `lda/` the module the host adds for the load row.
 */
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "async-ceiling-flight-2195");
const BASE = path.join(ROOT, "api");
const WA = path.join(ROOT, "wa");
const WB = path.join(ROOT, "wb");
const WC = path.join(ROOT, "wc");
const LDA = path.join(ROOT, "lda");

const D = "PERMISSION_DENIED";

/**
 * Write a fixture file.
 * @param {string} file - Path under ROOT.
 * @param {string[]} lines - Its lines.
 * @returns {void}
 */
function write(file, lines) {
	const target = path.join(ROOT, file);
	mkdirSync(path.dirname(target), { recursive: true });
	writeFileSync(target, lines.join("\n") + "\n");
}

/**
 * The lines of the module whose node the writes land in, handing out the plain starters another module's relays run.
 * A starter writes `wa.obj.store` after its awaits and puts the outcome under the slot it was given.
 * @returns {string[]} The module's lines.
 */
const waLines = () => [
	'import { self } from "@cldmv/slothlet/runtime";',
	"const put = (slot, value) => { globalThis.__deferred[slot] = value; };",
	"const act = (slot) => {",
	"	try { self.wa.obj.store = 7; put(slot, 'ok'); } catch (e) { put(slot, 'ERR:' + (e.code || e.constructor.name)); }",
	"};",
	"const tell = (slot, f) => {",
	"	void (async () => {",
	"		try { await f(); } catch (e) { put(slot, 'ERR:' + (e.code || e.constructor.name)); }",
	"	})();",
	"};",
	"export const obj = { store: 1 };",
	"export function late(slot) { tell(slot, async () => { await null; act(slot); }); }",
	"export function late3(slot) { tell(slot, async () => { await null; await new Promise((r) => setTimeout(r, 1)); await null; act(slot); }); }",
	"export function fns() { return { late: (slot) => late(slot), late3: (slot) => late3(slot) }; }",
	""
];

/**
 * The lines of the relaying module: the plain relays the host runs the starters through, including the rejecting
 * leaf (`void f(...x); throw`) the reject rows probe and the detaching async leaf the after-settle row probes.
 * @returns {string[]} The module's lines.
 */
const wbLines = () => [
	"export function sync(f, ...x) { return f(...x); }",
	"export function det(f, ...x) { void f(...x); }",
	"export async function aw(f, ...x) { return await f(...x); }",
	"export async function rej(f, ...x) { void f(...x); throw new Error('boom'); }",
	"export async function awdet(f, ...x) { void f(...x); }",
	""
];

/**
 * The lines of the routine contributor: a leaf the `beat` routine runs, marking that its extent ran.
 * @returns {string[]} The module's lines.
 */
const wcLines = () => ["export function beat() { globalThis.__deferred.beatRan = (globalThis.__deferred.beatRan ?? 0) + 1; }", ""];

/**
 * The lines of the module the host adds inside a run for the load row. Its top level tries to call a leaf through
 * the composed api the host parked on the global: the load's own evaluation has no active `self` on the async
 * runtime, and its caller-less call fails closed.
 * @returns {string[]} The module's lines.
 */
const loadLines = () => [
	'import { self } from "@cldmv/slothlet/runtime";',
	"const tryWrite = () => {",
	"	try { self.wa.obj.store = 7; globalThis.__deferred['load-held'] = 'ok'; } catch (e) { globalThis.__deferred['load-held'] = 'ERR:' + (e.code || e.constructor.name); }",
	"};",
	"const held = globalThis.__api.wb.aw(tryWrite);",
	"void held.catch(() => {});",
	"export const ready = 1;",
	""
];

beforeAll(() => {
	// The fixtures' `put` writes the slots' outcomes here; it must exist before any deferred work runs.
	globalThis.__deferred = {};
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(BASE, { recursive: true });
	mkdirSync(WA, { recursive: true });
	mkdirSync(WB, { recursive: true });
	mkdirSync(WC, { recursive: true });
	mkdirSync(LDA, { recursive: true });
	write("wa/wa.mjs", waLines());
	write("wb/wb.mjs", wbLines());
	write("wc/wc.mjs", wcLines());
	write("lda/lda.mjs", loadLines());
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	delete globalThis.__deferred;
});

/**
 * The slot store the fixtures put their outcomes under.
 * @returns {object} The store.
 */
function slots() {
	globalThis.__deferred ??= {};
	return globalThis.__deferred;
}

/**
 * Wait until a slot has answered, polling the microtask and timer queues.
 * @param {string} slot - The slot's name.
 * @param {number} [ms] - How long to wait before giving up.
 * @returns {Promise<*>} What the slot holds.
 */
async function slotOf(slot, ms = 2000) {
	const end = Date.now() + ms;
	while (slots()[slot] === undefined) {
		if (Date.now() > end) return undefined;
		await new Promise((resolve) => setTimeout(resolve, 5));
	}
	return slots()[slot];
}

describe("a rejected async call lands its flight count (#2195)", () => {
	/** @type {object|null} The composed api. */
	let api = null;

	beforeAll(async () => {
		api = await slothlet({
			base: BASE,
			runtime: "async",
			silent: true,
			permissions: {
				mode: "on",
				policy: "allow",
				rules: [{ caller: "wb.**", target: "wa.obj.**", effect: "deny" }]
			}
		});
		await api.slothlet.api.add("wa", WA);
		await api.slothlet.api.add("wb", WB);
		await api.slothlet.api.add("wc", WC);
	});

	afterAll(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	it("a rejecting call keeps its ceiling while its rejection is pending", async () => {
		await api.wb.rej(api.wa.fns().late, "rej-pending").catch(() => {});
		expect(await slotOf("rej-pending")).toBe("ERR:" + D);
	});

	it("after the rejection has settled, a detached hand-off through the same leaf writes as nobody's", async () => {
		api.wb.rej(api.wa.fns().late3, "rej-late").catch(() => {});
		expect(await slotOf("rej-late")).toBe("ok");
	});
});

describe("a routine extent inside a pending call grounds nothing of the ambient call's (#2195)", () => {
	/** @type {object|null} The composed api. */
	let api = null;

	beforeAll(async () => {
		api = await slothlet({
			base: BASE,
			runtime: "async",
			mode: "lazy",
			silent: true,
			routines: { entries: [{ name: "beat", mode: "manual", recursive: true }] },
			permissions: {
				mode: "on",
				policy: "allow",
				rules: [{ caller: "wb.**", target: "wa.obj.**", effect: "deny" }]
			}
		});
		await api.slothlet.api.add("wa", WA);
		await api.slothlet.api.add("wb", WB);
		await api.slothlet.api.add("wc", WC);
	});

	afterAll(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	it("the routine's cascade runs its contributor's extent", async () => {
		await api.beat();
		expect(slots().beatRan).toBe(1);
	});

	it("a pending leaf call that triggered the routine keeps its ceiling across the routine's extent", async () => {
		const ran = slots().beatRan ?? 0;
		await api.wb.aw(async () => {
			try {
				await api.beat();
			} catch (e) {
				slots().beatErr = e.code ?? String(e);
			}
			await null;
			try {
				api.wa.obj.store = 7;
				slots()["routine-held"] = "ok";
			} catch (e) {
				slots()["routine-held"] = "ERR:" + (e.code || e.constructor.name);
			}
		});
		expect(slots().beatRan).toBe(ran + 1);
		expect(slots()["routine-held"]).toBe("ERR:" + D);
	});
});

describe("a module load's own evaluation is caller-less and fails closed (#2195, chain mode)", () => {
	/** @type {object|null} The composed api. */
	let api = null;

	beforeAll(async () => {
		api = await slothlet({
			base: BASE,
			runtime: "async",
			silent: true,
			permissions: {
				mode: "on",
				policy: "allow",
				caller: { ceiling: "chain" },
				rules: [{ caller: "lda.**", target: "wa.obj.**", effect: "deny" }]
			}
		});
		await api.slothlet.api.add("wa", WA);
		await api.slothlet.api.add("wb", WB);
	});

	afterAll(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	it("a load's own evaluation cannot call a leaf: the caller-less call fails closed", async () => {
		globalThis.__api = api;
		let error = null;
		try {
			await api.slothlet.context.run.self({}, () => api.slothlet.api.add("lda", LDA));
		} catch (e) {
			error = e;
		} finally {
			delete globalThis.__api;
		}
		expect(error?.code).toBe("MODULE_IMPORT_FAILED");
		expect(error?.cause?.code).toBe(D);
		expect(slots()["load-held"]).toBeUndefined();
	});
});
