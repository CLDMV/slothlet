/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/fixtures/caller-rows/foreign-table.mjs
 *	@Date: 2026-12-09T07:29:30-08:00 (1796830170)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-09T07:54:55-08:00 (1796831695)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A table runner for rows that compare eager and lazy on both runtimes.
 *
 * @description
 * A row names its rules, the states a lazy tree is in when the row starts (cells), a body and the answer it expects. The
 * runner builds an instance per test, brings a lazy tree to the cell, runs the body and settles to its text or its error code.
 *
 * @module tests/vitests/fixtures/caller-rows/foreign-table
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

export const BASE = path.resolve(
	path.dirname(fileURLToPath(import.meta.url)),
	"../../../../api_tests/api_test_unloaded_reference_foreign/api"
);
export const DENIED = "PERMISSION_DENIED";

/**
 * Rules denying `caller` each target.
 * @param {string} caller - The caller pattern.
 * @param {...string} targets - The target patterns.
 * @returns {object[]} The rules.
 */
export const deny = (caller, ...targets) => targets.map((target) => ({ caller, target, effect: "deny" }));

export const RULES = {
	none: [],
	values: deny(
		"alpha.**",
		"tprim",
		"tprim.**",
		"tstr",
		"tstr.**",
		"tmap",
		"tmap.**",
		"ns.prim",
		"ns.prim.**",
		"tns",
		"tns.**",
		"ns.vault",
		"ns.vault.**"
	),
	readOnly: deny("alpha.**", "tns.**:read", "ns.free.**:read", "ns.vault.**:read"),
	sub: deny(
		"alpha.**",
		"ns.sub.secret",
		"ns.sub.secret.**",
		"ns.sub.deep.val",
		"ns.sub.deep.val.**",
		"ns.sub.deep.fn",
		"ns.sub.deep.fn.**",
		"ns.sub.act",
		"ns.sub.act.**"
	),
	vault: deny("alpha.**", "vault", "vault.**", "ns.vault", "ns.vault.**"),
	vaultCall: deny("alpha.**", "vault.**:call"),
	cfgAlphaCall: deny("alpha.**", "ns.cfg:call", "ns.cfg.**:call"),
	cfgAlphaRead: deny("alpha.**", "ns.cfg.token:read", "ns.cfg.plain:read"),
	cfgBetaCall: deny("beta.**", "ns.cfg:call", "ns.cfg.**:call"),
	tobj: deny("alpha.**", "tobj.secret", "tobj.secret.**")
};

/** The states a lazy tree is in when a row reads its reference. */
export const PRE = {
	// nothing loaded
	U: async () => {},
	// everything the rows touch is loaded
	L: async (api) => {
		await api.vault.other();
		await api.ns.vault.other();
	},
	// the parent folder is loaded, its child nodes are not
	P: async (api) => {
		await api.ns.other();
	},
	// the folder `ns.sub` and its function are loaded
	S: async (api) => {
		await api.ns.sub.act();
	}
};

/**
 * The error code, or the message.
 * @param {*} error - What was thrown.
 * @returns {string} The code.
 */
export const code = (error) => error?.code ?? String(error?.message ?? error);

/**
 * Format a value as the rows compare it.
 * @param {*} value - The value.
 * @returns {string} The text.
 */
export const text = (value) => (typeof value === "string" ? value : (JSON.stringify(value) ?? String(value)));

/**
 * Run `fn` and settle to its text or its error code.
 * @param {function(): *} fn - The step.
 * @returns {Promise<string>} The text.
 */
export const settle = async (fn) => {
	try {
		return text(await fn());
	} catch (error) {
		return code(error);
	}
};

/**
 * Helpers a row's body uses.
 * @param {object} api - The api.
 * @returns {object} The helpers.
 */
const helpers = (api) => ({
	/**
	 * A module leaves a closure on a global; the host runs it.
	 * @param {string} who - The module.
	 * @param {string} op - The operation.
	 * @param {...*} args - The arguments.
	 * @returns {Promise<*>} What the closure returned.
	 */
	runStashed: async (who, op, ...args) => {
		await api[who].stash(op, ...args);
		return await globalThis[`__foreignRows_${who}`]();
	},
	/**
	 * A module leaves a closure on a global; the host takes it without running it.
	 * @param {string} who - The module.
	 * @param {string} op - The operation.
	 * @param {...*} args - The arguments.
	 * @returns {Promise<Function>} The closure.
	 */
	stashed: async (who, op, ...args) => {
		await api[who].stash(op, ...args);
		return globalThis[`__foreignRows_${who}`];
	},
	settle
});

/** Remove the closures a row left on the global object after each test of the calling file. */
export const useGlobalCleanup = () =>
	afterEach(() => {
		for (const who of ["alpha", "gamma"]) delete globalThis[`__foreignRows_${who}`];
	});

/**
 * Build an instance, bring a lazy tree to `cell`, run the body and settle it.
 * @param {object} row - The row.
 * @param {"eager"|"lazy"} mode - Composition mode.
 * @param {"live"|"async"} runtime - Runtime.
 * @param {string} cell - The state the lazy tree is in.
 * @returns {Promise<string>} The text of the answer, or the error code.
 */
export async function execute(row, mode, runtime, cell) {
	const api = await slothlet({
		base: BASE,
		mode,
		runtime,
		silent: true,
		...(row.permissions === false
			? {}
			: {
					permissions: {
						policy: "allow",
						...(row.permissions ?? {}),
						rules: typeof row.rules === "function" ? row.rules() : RULES[row.rules ?? "none"]
					}
				})
	});
	try {
		return await settle(async () => {
			if (mode === "lazy" && PRE[cell]) await PRE[cell](api);
			return await row.run(api, helpers(api), cell);
		});
	} finally {
		await api.shutdown();
	}
}

/**
 * The answer a row expects of a mode on a runtime.
 * @param {object} row - The row.
 * @param {"eager"|"lazy"} mode - Composition mode.
 * @param {"live"|"async"} runtime - Runtime.
 * @param {string} cell - The lazy state.
 * @returns {Promise<string|RegExp|undefined>} The answer; undefined when the row does not state one for the mode.
 */
async function expected(row, mode, runtime, cell) {
	const answer = typeof row.answer === "function" ? row.answer(mode, runtime, cell) : row.answer;
	if (answer === "eager") return await execute(row, "eager", runtime, "E");
	if (answer === "live eager") return await execute(row, "eager", "live", "E");
	if (answer && typeof answer === "object" && !(answer instanceof RegExp)) return answer[mode];
	return answer;
}

/**
 * Register a table of rows: each runs eager once, and lazy once per cell, on both runtimes.
 * @param {string} group - The group's title.
 * @param {object[]} rows - The rows.
 */
export function table(group, rows) {
	describe.each(["live", "async"])(`${group} > %s`, (runtime) => {
		for (const row of rows) {
			const cells = row.cells ?? ["U"];
			// A row that compares lazy with eager has no eager test of its own, and neither has a row that states a lazy answer only.
			const statesEager =
				row.answer !== "eager" &&
				!(row.answer && typeof row.answer === "object" && !(row.answer instanceof RegExp) && !("eager" in row.answer));
			describe(row.title, () => {
				if (statesEager) {
					it("eager", async () => {
						const want = await expected(row, "eager", runtime, "E");
						const got = await execute(row, "eager", runtime, "E");
						if (want instanceof RegExp) expect(got).toMatch(want);
						else expect(got).toBe(want);
					});
				}
				if (row.eagerOnly) return;
				it.each(cells)("lazy, %s", async (cell) => {
					const want = await expected(row, "lazy", runtime, cell);
					const got = await execute(row, "lazy", runtime, cell);
					if (want instanceof RegExp) expect(got).toMatch(want);
					else expect(got).toBe(want);
				});
			});
		}
	});
}

/**
 * Build two instances over the fixture, the second denying `alpha` the value node `tprim` and the folder `vault`, run the body and settle it.
 * @param {"live"|"async"} runtime - Runtime.
 * @param {"eager"|"lazy"} mode - Composition mode.
 * @param {function(object, object): Promise<*>} body - The row.
 * @returns {Promise<string>} The settled answer.
 */
export async function twoInstances(runtime, mode, body) {
	const a = await slothlet({ base: BASE, mode, runtime, silent: true, permissions: { policy: "allow", rules: [] } });
	const b = await slothlet({
		base: BASE,
		mode,
		runtime,
		silent: true,
		permissions: { policy: "allow", rules: deny("alpha.**", "tprim", "tprim.**", "vault", "vault.**") }
	});
	try {
		return await settle(() => body(a, b));
	} finally {
		await b.shutdown();
		await a.shutdown();
	}
}

/**
 * Count the denial events a piece of work raises.
 * @param {object} api - The api.
 * @param {Function} work - The work.
 * @returns {Promise<number>} The count.
 */
export const countDenied = async (api, work) => {
	let count = 0;
	const off = api.slothlet.lifecycle.on("permission:denied", () => void count++);
	try {
		await Promise.resolve()
			.then(work)
			.catch(() => {});
		await new Promise((resolve) => setTimeout(resolve, 25));
	} finally {
		if (typeof off === "function") off();
	}
	return count;
};
