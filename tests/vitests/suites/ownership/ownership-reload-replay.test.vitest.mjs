/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/ownership/ownership-reload-replay.test.vitest.mjs
 *	@Date: 2026-12-25T17:38:00+00:00 (1798220280)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T13:23:12-08:00 (1798233792)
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
 * value's call — the three readings the replay rule compares.
 * @param {object} api - Slothlet API proxy.
 * @param {string} dotted - Path from the api root.
 * @returns {Promise<{owner: (string|null), leaf: string, value: string}>} The three readings.
 */
async function readPath(api, dotted) {
	const ownership = resolveWrapper(at(api, dotted.split(".")[0])).____slothlet.handlers.ownership;
	const member = at(api, dotted);
	const value = ownership.getCurrentValue(dotted);
	const call = (candidate) =>
		typeof candidate === "function" ? JSON.stringify(candidate()) : candidate === undefined ? "undefined" : String(candidate);
	return {
		owner: ownership.getCurrentOwner(dotted)?.moduleID ?? null,
		leaf: call(member),
		value: call(value)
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
