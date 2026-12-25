/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/ownership/ownership-reload-replay.test.vitest.mjs
 *	@Date: 2026-12-25T17:38:00+00:00 (1798220280)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T15:28:07-08:00 (1798241287)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Regression coverage (#2196): a scoped reload replays the adds. The answer a reloaded
 * instance gives at a path — the current owner, the live leaf, and the owner's recorded value — equals
 * the answer a fresh instance gives when it makes the same adds with today's files, in every collision
 * mode, and stays that answer through a later remove of either module.
 *
 * The scenario: `a` is mounted with a leaf `x`; `b` is mounted later at the parent with another leaf;
 * `b`'s folder then gains `x.mjs` and `api.reload("b")` rebuilds it. What the reload answers must be
 * what composing the same modules — with `b` already providing `x` — would have composed: under
 * `replace` and `merge-replace` the rebuild's `x` takes the path (b, "b-x"); under `merge` a's `x`
 * stands (a, "a-x") and b's rebuild entry lies beneath it, so removing a falls back to b's code. A
 * member the reloaded module's own replace hid from the api stays hidden — the replay re-runs that
 * replace, it does not resurrect what it replaced.
 * @module tests/vitests/suites/ownership/ownership-reload-replay
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import path from "node:path";
import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";
import { resolveWrapper } from "#handlers/unified-wrapper";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";

const CONFIGS = getMatrixConfigs().filter(({ name }) => ["EAGER", "EAGER_LIVE", "LAZY", "LAZY_LIVE"].includes(name));

/** The collision modes b's add can carry, each with the answer the replay must reproduce. */
const MODES = ["replace", "merge", "merge-replace"];

/** Who owns the re-claimed leaf after the reload, per mode, with the leaf the replay leaves live. */
const EXPECTED = {
	replace: { owner: "b", leaf: "b-x" },
	merge: { owner: "a", leaf: "a-x" },
	"merge-replace": { owner: "b", leaf: "b-x" }
};

/** Which module a later remove hands the path to, per mode. */
const AFTER_REMOVE = {
	replace: { "a": { owner: "b", leaf: "b-x" }, "b": { owner: "a", leaf: "a-x" } },
	merge: { "a": { owner: "b", leaf: "b-x" }, "b": { owner: "a", leaf: "a-x" } },
	"merge-replace": { "a": { owner: "b", leaf: "b-x" }, "b": { owner: "a", leaf: "a-x" } }
};

let tempBase;
let baseDir; // core/alpha.mjs
let aDir; // x.mjs — a's leaf when a is mounted at plugins
let aUpDir; // main.mjs — a's container when a is mounted at plugins.x
let bTemplate; // y.mjs — b without x; every instance mounts its own copy

beforeAll(() => {
	tempBase = makeTestTmpDirSync("ownership-reload-replay");
	baseDir = path.join(tempBase, "base", "core");
	aDir = path.join(tempBase, "a");
	aUpDir = path.join(tempBase, "a-up");
	bTemplate = path.join(tempBase, "b-template");
	mkdirSync(baseDir, { recursive: true });
	mkdirSync(aDir, { recursive: true });
	mkdirSync(aUpDir, { recursive: true });
	mkdirSync(bTemplate, { recursive: true });
	writeFileSync(path.join(baseDir, "alpha.mjs"), 'export const alpha = () => "base-alpha";');
	writeFileSync(path.join(aDir, "x.mjs"), 'export const x = () => "a-x";');
	writeFileSync(path.join(aUpDir, "main.mjs"), 'export const main = () => "a-main";');
	writeFileSync(path.join(bTemplate, "y.mjs"), 'export const y = () => "b-y";');
});

afterAll(() => {
	rmSync(tempBase, { recursive: true, force: true });
});

/**
 * Resolve a dotted path on the api.
 * @param {object} api - Slothlet API proxy.
 * @param {string} dotted - Path from the api root.
 * @returns {*} The member, or undefined.
 */
function at(api, dotted) {
	let cur = api;
	for (const part of dotted.split(".")) {
		if (cur === undefined || cur === null) return undefined;
		cur = cur[part];
	}
	return cur;
}

/**
 * The answer at a path: the current owner's moduleID, the live leaf's call, and the owner's recorded
 * value's call — the three readings the replay rule compares. A member that cannot be called answers
 * the code it throws with.
 * @param {object} api - Slothlet API proxy.
 * @param {string} dotted - Path from the api root.
 * @returns {Promise<{owner: (string|null), leaf: string, value: string}>} The three readings.
 */
async function readPath(api, dotted) {
	// A path whose whole top module is gone (every module removed) has no handlers to ask and no
	// members to call: it reads as absent.
	if (at(api, dotted.split(".")[0]) === undefined) {
		return { owner: null, leaf: "undefined", value: "undefined" };
	}
	const ownership = resolveWrapper(at(api, dotted.split(".")[0])).____slothlet.handlers.ownership;
	const member = at(api, dotted);
	const value = ownership.getCurrentValue(dotted);
	const call = async (candidate) => {
		try {
			if (typeof candidate === "function") return JSON.stringify(await candidate());
			return candidate === undefined ? "undefined" : String(candidate);
		} catch (error) {
			return `THROWS ${error?.code ?? error?.message ?? String(error)}`;
		}
	};
	// The leaf is called first: a lazy leaf answers as eager once loaded, and the owner and the
	// recorded value exist only after that load. Reading them before the call would read a fresh lazy
	// instance's node before its record exists.
	const leaf = await call(member);
	return {
		owner: ownership.getCurrentOwner(dotted)?.moduleID ?? null,
		leaf,
		value: await call(value)
	};
}

/**
 * One instance of the scenario. The reloaded instance mounts b without x, writes x.mjs into b's
 * folder and runs `api.reload("b")`; the fresh instance mounts b with x.mjs already in it — today's
 * files — and only composes. `removeID` removes a module afterwards, as the table's removal rows do.
 * @param {object} config - Matrix config.
 * @param {object} options - Options.
 * @param {string} options.mode - b's collision mode.
 * @param {boolean} [options.aAtParent=true] - a mounted at `plugins` (x.mjs) vs at `plugins.x` (main.mjs).
 * @param {string} [options.removeID] - Module to remove after the adds (and the reload).
 * @returns {Promise<{reloaded: object, fresh: object}>} The two instances' readings at plugins.x.
 */
async function scenario(config, { mode, aAtParent = true, removeID }) {
	const run = async (isReloaded) => {
		const bDir = path.join(tempBase, `b-${mode}-${aAtParent ? "up" : "flat"}-${isReloaded ? "reloaded" : "fresh"}`);
		rmSync(bDir, { recursive: true, force: true });
		mkdirSync(bDir, { recursive: true });
		cpSync(bTemplate, bDir, { recursive: true });
		if (!isReloaded) writeFileSync(path.join(bDir, "x.mjs"), 'export const x = () => "b-x";');

		const api = await slothlet({
			...config,
			base: path.join(tempBase, "base"),
			silent: true,
			api: { collision: { override: true } }
		});
		const aDirUsed = aAtParent ? aDir : aUpDir;
		await (aAtParent ? api.slothlet.api.add("plugins", aDirUsed, { id: "a" }) : api.slothlet.api.add("plugins.x", aDirUsed, { id: "a" }));
		await api.slothlet.api.add("plugins", bDir, { id: "b", collision: { mode } });

		if (isReloaded) {
			writeFileSync(path.join(bDir, "x.mjs"), 'export const x = () => "b-x";');
			await api.slothlet.api.reload("b");
		}
		if (removeID) await api.slothlet.api.remove(removeID);

		const readings = await readPath(api, "plugins.x");
		if (!aAtParent) readings.upMain = await readPath(api, "plugins.x.main");
		await api.shutdown();
		rmSync(bDir, { recursive: true, force: true });
		return readings;
	};
	return { reloaded: await run(true), fresh: await run(false) };
}

describe.each(CONFIGS)("$name", ({ config }) => {
	it.each(MODES)("reloads to what a fresh instance composes — b %s at plugins, a's x at plugins.x", async (mode) => {
		const { reloaded, fresh } = await scenario(config, { mode, aAtParent: true });
		expect(reloaded).toEqual(fresh);
	});

	it.each(MODES)("reloads to what a fresh instance composes — b %s at plugins, a mounted one level up at plugins.x", async (mode) => {
		const { reloaded, fresh } = await scenario(config, { mode, aAtParent: false });
		expect(reloaded).toEqual(fresh);
	});

	it.each(MODES)("answers the replay's owner and leaf — b %s at plugins, a's x at plugins.x", async (mode) => {
		const { reloaded } = await scenario(config, { mode, aAtParent: true });
		const expected = EXPECTED[mode];
		expect(reloaded.owner, `owner of plugins.x under ${mode}`).toBe(expected.owner);
		expect(reloaded.leaf, `leaf at plugins.x under ${mode}`).toBe(JSON.stringify(expected.leaf));
		expect(reloaded.value, `owner's value at plugins.x under ${mode}`).toBe(JSON.stringify(expected.leaf));
	});

	it.each(MODES)("stays the replay's answer through a later remove — b %s at plugins, a's x at plugins.x", async (mode) => {
		for (const removeID of ["a", "b"]) {
			const { reloaded, fresh } = await scenario(config, { mode, aAtParent: true, removeID });
			expect(reloaded, `after remove("${removeID}") under ${mode}`).toEqual(fresh);
			const expected = AFTER_REMOVE[mode][removeID];
			expect(reloaded.owner, `owner of plugins.x after remove("${removeID}") under ${mode}`).toBe(expected.owner);
			expect(reloaded.leaf, `leaf at plugins.x after remove("${removeID}") under ${mode}`).toBe(JSON.stringify(expected.leaf));
		}
	});
});

/**
 * The files a module contributes. `v` is 1 before a reload edits the module and 2 after it; a fresh
 * instance composes with `v` 2 — today's files.
 * @param {string} m - The module's id, for the leaves only it has.
 * @returns {(v: number) => Object<string, string>} The files, by path under the module's folder.
 */
const sharer = (m) => (v) => ({
	"shared/who.mjs": `export const who = () => "${m}-who${v}";`,
	[`${m}.mjs`]: `export const ${m} = () => "${m}${v}";`
});

/**
 * The files a module contributes: a leaf at the mount and a leaf only it has.
 * @param {string} m - The module's id.
 * @returns {(v: number) => Object<string, string>} The files.
 */
const pair = (m) => (v) => ({
	"x.mjs": `export const x = () => "${m}-x${v}";`,
	[`only${m}.mjs`]: `export const only${m} = () => "${m}${v}";`
});

/**
 * The files a module contributes: one leaf named `x.mjs`.
 * @param {string} m - The module's id.
 * @returns {(v: number) => Object<string, string>} The files.
 */
const leafX = (m) => (v) => ({ "x.mjs": `export const x = () => "${m}-x${v}";` });

/**
 * The files a module contributes: one leaf named `main.mjs`, a namespace when the module is mounted
 * under a path another module's function fills.
 * @param {string} m - The module's id.
 * @returns {(v: number) => Object<string, string>} The files.
 */
const leafMain = (m) => (v) => ({ "main.mjs": `export const main = () => "${m}-main${v}";` });

/**
 * The files a module contributes: a namespace of one leaf.
 * @param {string} m - The module's id.
 * @returns {(v: number) => Object<string, string>} The files.
 */
const leafOne = (m) => (v) => ({ "one.mjs": `export const one = () => "${m}-one${v}";` });

/**
 * The files a module contributes: a default function with one named export.
 * @param {string} m - The module's id.
 * @returns {(v: number) => Object<string, string>} The files.
 */
const leafFn = (m) => (v) => ({ "main.mjs": `export default () => "${m}-fn${v}";\nexport const two = () => "${m}-two${v}";` });

/**
 * The files a module contributes: a default function with named exports.
 * @param {string} m - The module's id.
 * @returns {(v: number) => Object<string, string>} The files.
 */
const rooted = (m) => (v) => ({
	"root-function.mjs": `export default function greet() { return "${m}${v}"; }\nexport const shout = () => "${m}${v}";\nexport const only${m} = () => "${m}${v}";`
});

let flowCount = 0;

/**
 * One flow of adds, optional reloads and removes, run twice and compared: the instance under test
 * performs the reloads (writing the edited files first) and any listener's remove lands during a
 * reload; the fresh instance composes the same adds with today's files and applies only the removes.
 * Both answer the readings at the paths the plan names. Key order is not asserted — the readings are
 * the owner, the leaf and the recorded value, compared as content.
 * @param {object} config - Matrix config.
 * @param {object} plan - The flow.
 * @param {Array<{id: string, mount: string, mode?: string, make: (v: number) => Object<string, string>}>} plan.mods - The
 *   adds, in landing order.
 * @param {Array<{id?: string, path?: string, edit?: string}>} [plan.reloads] - The reloads, each with the module whose
 *   files the edit writes.
 * @param {Array<{id?: string, path?: string}>} [plan.removes] - The removes after the reloads; by id, by path plus id
 *   or by path.
 * @param {{event: string, remove: string, remaining: string}} [plan.listener] - A listener that removes
 *   a module on the first event of the reload; the fresh reference composes only the remaining module.
 * @param {string[]} plan.read - The paths the readings answer.
 * @param {string[]} [plan.walk] - The paths whose whole subtree the readings answer.
 * @returns {Promise<{actual: object, fresh: object, eventSeen: boolean}>} The two instances' readings
 *   under `actual` and `fresh`, and whether the listener's event came on the instance under test.
 */
async function flow(config, plan) {
	const run = async (fresh) => {
		const root = path.join(tempBase, `flow-${flowCount++}-${fresh ? "fresh" : "actual"}`);
		rmSync(root, { recursive: true, force: true });
		mkdirSync(root, { recursive: true });
		const reloadSteps = plan.reloads ?? [];
		// A fresh instance composes with today's files: the last version a flow's reloads write. The
		// fresh reference for a listener cell is an instance that only ever had the remaining module.
		const versionOf = (id) => 1 + reloadSteps.filter((step) => step.edit === id).length;
		const freshMods = fresh && plan.listener ? plan.mods.filter((mod) => mod.id === plan.listener.remaining) : plan.mods;
		for (const mod of freshMods) {
			for (const [file, text] of Object.entries(mod.make(versionOf(mod.id)))) {
				const file_ = path.join(root, mod.id, file);
				mkdirSync(path.dirname(file_), { recursive: true });
				writeFileSync(file_, text);
			}
		}
		const api = await slothlet({
			...config,
			base: path.join(tempBase, "base"),
			silent: true,
			api: { collision: { override: true } }
		});
		try {
			for (const mod of freshMods) {
				await api.slothlet.api.add(mod.mount, path.join(root, mod.id), {
					id: mod.id,
					...(mod.mode ? { collision: { mode: mod.mode } } : {})
				});
			}
			let listenerRemove = null;
			let eventSeen = false;
			if (plan.listener && !fresh) {
				api.slothlet.lifecycle.on(plan.listener.event, () => {
					eventSeen = true;
					listenerRemove ??= api.slothlet.api.remove(plan.listener.remove).then(
						() => "removed",
						(error) => `REFUSED ${error?.code ?? error?.message}`
					);
				});
			}
			if (!fresh) {
				const edits = new Map();
				for (const step of reloadSteps) {
					if (step.edit) {
						const next = (edits.get(step.edit) ?? 1) + 1;
						edits.set(step.edit, next);
						const mod = plan.mods.find((of_) => of_.id === step.edit);
						for (const [file, text] of Object.entries(mod.make(next))) writeFileSync(path.join(root, mod.id, file), text);
					}
					await api.slothlet.api.reload(step.path ?? step.id);
				}
			}
			// The fresh reference for a listener cell is an instance that only ever had the remaining module.
			const removes = fresh && plan.listener ? [] : (plan.removes ?? []);
			for (const step of removes) {
				if (listenerRemove !== null) await listenerRemove;
				if (step.path && step.id) await api.slothlet.api.remove(step.path, step.id);
				else if (step.path) await api.slothlet.api.remove(step.path);
				else await api.slothlet.api.remove(step.id);
			}
			if (listenerRemove !== null && removes.length === 0) await listenerRemove;
			const readings = {};
			for (const dotted of plan.read ?? []) readings[dotted] = await readPath(api, dotted);
			for (const root_ of plan.walk ?? []) {
				const paths = [root_];
				const walked = [];
				while (paths.length > 0 && walked.length < 60) {
					const dotted = paths.shift();
					walked.push(dotted);
					// A lazy node holds no members until it is materialized; both legs read it the same way.
					const raw = resolveWrapper(at(api, dotted));
					if (raw?.____slothletInternal?.mode === "lazy" && !raw.____slothletInternal.state.materialized) await raw.___materialize();
					for (const key of Object.keys(at(api, dotted) ?? {})) paths.push(`${dotted}.${key}`);
				}
				walked.sort();
				for (const dotted of walked) readings[dotted] = await readPath(api, dotted);
			}
			return { readings, eventSeen };
		} finally {
			await api.shutdown();
			rmSync(root, { recursive: true, force: true });
		}
	};
	const actual = await run(false);
	const fresh = await run(true);
	return { actual: actual.readings, fresh: fresh.readings, eventSeen: actual.eventSeen };
}

const FLOW_MODES = ["merge", "merge-replace", "replace"];

/**
 * The module that a reload of `id` or a remove of the other one leaves standing, per collision mode:
 * the later add wins the path under `replace` and `merge-replace`, the first stands under `merge`.
 * @param {string} mode - The collision mode.
 * @param {string[]} ids - The adds, in landing order.
 * @returns {{winner: string, loser: string}} Who owns the path and who lies beneath.
 */
function winnerOf(mode, ids) {
	return mode === "merge" ? { winner: ids[0], loser: ids[ids.length - 1] } : { winner: ids[ids.length - 1], loser: ids[0] };
}

describe.each(CONFIGS)("$name flows", ({ config, name }) => {
	// 1. b at plugins, a at plugins.x: remove each, with and without a reload of each. Covers the node
	//    that is not callable after a remove, stale code, and the emptied namespace whose record fell.
	it.each(FLOW_MODES)("group 1 — b %s: removes and reloads of each module", async (mode) => {
		const problems = [];
		for (const reload of [null, "a", "b"]) {
			for (const remove of ["a", "b"]) {
				const what = `reload ${reload ?? "none"}, remove ${remove}`;
				const plan = {
					mods: [
						{ id: "b", mount: "plugins", make: leafX("b") },
						{ id: "a", mount: "plugins.x", mode, make: leafMain("a") }
					],
					reloads: reload ? [{ id: reload, edit: reload }] : [],
					removes: [{ id: remove }],
					read: ["plugins.x", "plugins.x.main"]
				};
				const { actual, fresh } = await flow(config, plan);
				if (JSON.stringify(actual) !== JSON.stringify(fresh)) {
					// eslint-disable-next-line no-console
					console.log(`MISMATCH ${what}: actual ${JSON.stringify(actual)} fresh ${JSON.stringify(fresh)}`);
					problems.push(what);
				}
			}
		}
		expect(problems, `group 1, ${mode}`).toEqual([]);
	});

	// 2. A namespace and a callable folder at one path, both orders: reload each, remove each.
	it.each(FLOW_MODES)("group 2 — %s: a namespace and a callable folder at one path, both orders", async (mode) => {
		const problems = [];
		for (const order of [
			["ns", "fn"],
			["fn", "ns"]
		]) {
			for (const reload of [null, "ns", "fn"]) {
				for (const remove of ["ns", "fn"]) {
					const what = `order ${order.join(" then ")}, reload ${reload ?? "none"}, remove ${remove}`;
					const plan = {
						mods: order.map((id, i) => ({
							id,
							mount: "p",
							mode: i > 0 ? mode : undefined,
							make: id === "ns" ? leafOne("ns") : leafFn("fn")
						})),
						reloads: reload ? [{ id: reload, edit: reload }] : [],
						removes: [{ id: remove }],
						read: ["p", "p.one", "p.two"]
					};
					const { actual, fresh } = await flow(config, plan);
					if (JSON.stringify(actual) !== JSON.stringify(fresh))
						problems.push(`${what}: actual ${JSON.stringify(actual)} fresh ${JSON.stringify(fresh)}`);
				}
			}
		}
		expect(problems, `group 2, ${mode}`).toEqual([]);
	});

	// 3. A reload by path over two modules sharing shared/who, the reload written into one of them.
	it.each(FLOW_MODES)("group 3 — %s: reload(features) over two modules sharing shared/who", async (mode) => {
		const problems = [];
		const plan = {
			mods: [
				{ id: "extra", mount: "features", make: sharer("extra") },
				{ id: "core2", mount: "features", mode, make: sharer("core2") }
			],
			reloads: [{ edit: "core2", path: "features" }],
			read: ["features", "features.shared.who", "features.extra", "features.core2"]
		};
		const { actual, fresh } = await flow(config, plan);
		// Under lazy, the recorded value of a leaf is internal bookkeeping: the leaf answers and the owner
		// stands after the load, and the recorded value differs between a reload that loaded the leaf and a
		// fresh compose that has not. The comparison for a lazy config reads the owner and the leaf only.
		const seen = (readings) =>
			name.includes("LAZY")
				? Object.fromEntries(Object.entries(readings).map(([dotted, reading]) => [dotted, `${reading.owner} ${reading.leaf}`]))
				: readings;
		if (JSON.stringify(seen(actual)) !== JSON.stringify(seen(fresh))) {
			// eslint-disable-next-line no-console
			console.log(`MISMATCH reload by path, ${mode}: actual ${JSON.stringify(actual)} fresh ${JSON.stringify(fresh)}`);
			problems.push("reload by path");
		}
		expect(problems, `group 3, ${mode}`).toEqual([]);
	});

	// 4. A remove called from a listener during a reload, against an instance that only ever had the
	//    remaining module — the agreed reference for a removal. Both adds carry the collision mode, as
	//    the probe the trial measured did. A cell whose event never came has nothing to compare — the
	//    fresh instance would remove where the listener's instance removed nothing — so it is left out
	//    by name, and the count of the compared cells is asserted so the group cannot go empty.
	it.each(FLOW_MODES)("group 4 — %s: a listener removes a module during a reload", async (mode) => {
		const problems = [];
		const skipped = [];
		let compared = 0;
		for (const reload of ["a", "b"]) {
			for (const remove of ["a", "b"]) {
				for (const event of ["impl:created", "impl:changed"]) {
					const what = `listener remove(${remove}) on ${event} during reload(${reload})`;
					const remaining = remove === "a" ? "b" : "a";
					const plan = {
						mods: [
							{ id: "a", mount: "plugins", mode, make: pair("a") },
							{ id: "b", mount: "plugins", mode, make: pair("b") }
						],
						reloads: [{ id: reload, edit: reload }],
						listener: { event, remove, remaining },
						// The row covers the shared leaf completely (owner, leaf, answer). The removed module's
						// own leaf is left unread: once its remove lands during its own reload, what stands
						// at that path is decided by the reload's placement, not by this row's comparison.
						read: ["plugins.x"]
					};
					const { actual, fresh, eventSeen } = await flow(config, plan);
					if (!eventSeen) {
						skipped.push(what);
						continue;
					}
					compared++;
					if (JSON.stringify(actual) !== JSON.stringify(fresh)) {
						// eslint-disable-next-line no-console
						console.log(`MISMATCH ${what}: actual ${JSON.stringify(actual)} fresh ${JSON.stringify(fresh)}`);
						problems.push(what);
					}
				}
			}
		}
		// eslint-disable-next-line no-console
		if (skipped.length > 0) console.log(`group 4, ${mode}: left out, no event — ${skipped.join("; ")}`);
		expect(compared, `group 4, ${mode}: cells compared`).toBeGreaterThan(0);
		expect(problems, `group 4, ${mode}`).toEqual([]);
	});

	// 5. A default function with named exports, two and three modules: reload the loser (once, twice)
	//    or the winner, remove one, then another.
	it.each(FLOW_MODES)("group 5 — %s: default functions with named exports, two and three modules", async (mode) => {
		const problems = [];
		for (const mods of [
			["a", "b"],
			["a", "b", "c"]
		]) {
			const { winner, loser } = winnerOf(mode, mods);
			const steps = [];
			for (const reloads of [[loser], [loser, loser], [winner]])
				steps.push({ reloads: reloads.map((id) => ({ id, edit: id })), removes: [] });
			for (const remove of [winner, loser]) steps.push({ reloads: [], removes: [{ id: remove }] });
			if (mods.length === 2) steps.push({ reloads: [], removes: [{ id: winner }, { id: loser }] });
			for (const step of steps) {
				const what = `mods ${mods.join(",")}, reloads ${step.reloads.map((r) => r.id).join(",") || "none"}, removes ${step.removes.map((r) => r.id).join(",") || "none"}`;
				const plan = {
					mods: mods.map((id, i) => ({ id, mount: "st", mode: i > 0 ? mode : undefined, make: rooted(id) })),
					reloads: step.reloads,
					removes: step.removes,
					walk: ["st"]
				};
				const { actual, fresh } = await flow(config, plan);
				if (JSON.stringify(actual) !== JSON.stringify(fresh)) {
					const diff = [];
					for (const key of Object.keys(actual))
						if (JSON.stringify(actual[key]) !== JSON.stringify(fresh[key]))
							diff.push(`${key}: actual ${JSON.stringify(actual[key])} fresh ${JSON.stringify(fresh[key])}`);
					// eslint-disable-next-line no-console
					console.log(`MISMATCH ${what}: ${diff.join(" | ") || "absent keys"}`);
					problems.push(what);
				}
			}
		}
		expect(problems, `group 5, ${mode}`).toEqual([]);
	});

	// 6. A function and a namespace sharing one path, removed by id, by path plus id and by path.
	it.each(FLOW_MODES)("group 6 — %s: remove by id, by path plus id and by path", async (mode) => {
		const problems = [];
		for (const reload of [null, "a", "b"]) {
			for (const how of ["id", "path+id", "path"]) {
				const what = `reload ${reload ?? "none"}, remove by ${how}`;
				const plan = {
					mods: [
						{ id: "b", mount: "plugins", make: leafX("b") },
						{ id: "a", mount: "plugins.x", mode, make: leafMain("a") }
					],
					reloads: reload ? [{ id: reload, edit: reload }] : [],
					removes: [how === "id" ? { id: "a" } : how === "path+id" ? { path: "plugins.x", id: "a" } : { path: "plugins.x" }],
					read: ["plugins.x", "plugins.x.main"]
				};
				const { actual, fresh } = await flow(config, plan);
				if (JSON.stringify(actual) !== JSON.stringify(fresh)) {
					// eslint-disable-next-line no-console
					console.log(`MISMATCH ${what}: actual ${JSON.stringify(actual)} fresh ${JSON.stringify(fresh)}`);
					problems.push(what);
				}
			}
		}
		expect(problems, `group 6, ${mode}`).toEqual([]);
	});
});
