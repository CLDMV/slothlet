/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/own-proxy-run-refusals.test.vitest.mjs
 *	@Date: 2026-12-13T07:24:24-0800
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-13T07:24:24-0800
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A run cannot keep a copy of a module's own Proxy: every write-shaped change through a run without a
 * tree of its own is refused with RUN_PROXY_WRITE_REFUSED, and the host's write reaches the Proxy once (#1394).
 *
 * @description
 * R1-R4: a run's set, definition, removal and prototype set on a module-Proxy node are refused before the Proxy's
 * traps run, and change nothing in the app. R5: the same inside a nested run. R6: a run with a tree of its own
 * writes its own tree instead — the module's object is untouched and its Proxy is never asked. R7: an array node's
 * element, R8: a member whose write runs a setter. R9: the host's write while a run is open reaches the module's
 * object once, and the run reads it live.
 *
 * Fixture: `api_tests/api_test_own_proxy_write`, and `api_test_run_write_copies_extra` as the module that gives a run
 * a tree.
 * @module tests/vitests/suites/run/own-proxy-run-refusals
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const BASE = path.resolve("api_tests/api_test_own_proxy_write/api");
const EXTRA = path.resolve("api_tests/api_test_run_write_copies_extra/api");

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

/** The module state each row checks is unchanged, as the fixture's own Proxy reports it. */
const cleanDef = JSON.stringify({ n: 0, _v: 0, v: 0 });

/** Reach a node by its dotted path, awaiting each hop so a lazy folder is loaded first (the caller's job). */
const at = async (api, p) => {
	let o = api;
	for (const k of p.split(".")) {
		await o[k];
		o = o[k];
	}
	return o;
};

/** The code a refused write carries: the same refusal every write-shaped change through a run gets. */
const REFUSED = "RUN_PROXY_WRITE_REFUSED";

/** What a write made in a run answered, with the module's state and the traps the Proxy was asked on. */
const outcome = (run) => {
	globalThis.PXCALLS.length = 0;
	let out;
	try {
		out = run();
	} catch (error) {
		out = `refused ${error.code ?? error.name}`;
	}
	return `${typeof out === "string" ? out : JSON.stringify(out)} / ${JSON.stringify(globalThis.PXT?.def ?? null)} / ${globalThis.PXCALLS.join(",") || "-"}`;
};

describe.each(CONFIGS)("a run's changes to a module's own Proxy are refused ($mode, $runtime)", ({ mode, runtime }) => {
	const opened = [];

	afterEach(async () => {
		for (const api of opened.splice(0)) await api.shutdown();
	});

	/**
	 * One api, a def node read, and the run the row opens. The tree, when the row asks for one, is mounted inside
	 * the run, as a run's tree is.
	 * @param {boolean} tree - Whether the run has a tree of its own.
	 * @param {function(object, object): Promise<*>} body - Gets the run's view and the host's api.
	 * @returns {Promise<*>} What the body answered.
	 */
	async function withRun(tree, body) {
		const api = await slothlet({ base: BASE, mode, runtime, silent: true });
		opened.push(api);
		// The node is read before the run opens, so a lazy build has loaded the module the run will touch.
		await at(api, "m.def");
		return api.slothlet.context.run.self({}, async (view) => {
			if (tree) await api.slothlet.api.add("extra1394", EXTRA, { id: "extra1394" });
			return body(view, api);
		});
	}

	it("R1: a run's set is refused before the Proxy's traps run", async () =>
		withRun(false, async (view) => {
			const got = outcome(() => {
				view.m.def.n = 5;
				return view.m.def.n;
			});
			expect(got).toBe(`refused ${REFUSED} / ${cleanDef} / -`);
		}));

	it("R2: a run's definition is refused before the Proxy's traps run", async () =>
		withRun(false, async (view) => {
			const got = outcome(() => {
				Object.defineProperty(view.m.def, "n", { value: 6, writable: true, enumerable: true, configurable: true });
				return view.m.def.n;
			});
			expect(got).toBe(`refused ${REFUSED} / ${cleanDef} / -`);
		}));

	it("R3: a run's removal is refused before the Proxy's traps run", async () =>
		withRun(false, async (view) => {
			const got = outcome(() => {
				delete view.m.def.n;
				return "n" in view.m.def;
			});
			expect(got).toBe(`refused ${REFUSED} / ${cleanDef} / -`);
		}));

	it("R4: a run's prototype set is refused before the Proxy's trap runs", async () =>
		withRun(false, async (view) => {
			const got = outcome(() => {
				Object.setPrototypeOf(view.m.def, { p: 1 });
				return view.m.def.p;
			});
			expect(got).toBe(`refused ${REFUSED} / ${cleanDef} / -`);
		}));

	it("R5: a nested run's set is refused the same way", async () =>
		withRun(false, async (view, api) => {
			await api.slothlet.context.run.self({}, async (inner) => {
				const got = outcome(() => {
					inner.m.def.n = 5;
					return inner.m.def.n;
				});
				expect(got).toBe(`refused ${REFUSED} / ${cleanDef} / -`);
			});
			expect(view.m.def.n).toBe(0);
		}));

	it("R6: a run with a tree of its own writes its own tree, and the module's Proxy is never asked", async () =>
		withRun(true, async (view) => {
			// A run with a tree of its own writes the tree: the write stays the run's, the module's object is untouched,
			// and the module's Proxy is never asked (no trap runs). Refusal is for a write that would leak out of the
			// run; one kept in the run's own tree does not.
			const got = outcome(() => {
				view.m.def.n = 5;
				return view.m.def.n;
			});
			expect(got).toBe(`5 / ${cleanDef} / -`);
		}));

	it("R7: a run's set of an array node's element is refused", async () => {
		const api = await slothlet({ base: BASE, mode, runtime, silent: true });
		opened.push(api);
		const node = await at(api, "k.arr.arr");
		expect(node[0]).toBe(0);
		await api.slothlet.context.run.self({}, async (view) => {
			globalThis.PXCALLS.length = 0;
			let out;
			try {
				view.k.arr.arr[0] = 9;
				out = "accepted";
			} catch (error) {
				out = `refused ${error.code ?? error.name}`;
			}
			expect(out).toBe(`refused ${REFUSED}`);
			expect(globalThis.PXCALLS.join(",") || "-").toBe("-");
			expect(JSON.stringify(globalThis.PXT.arr)).toBe(JSON.stringify([0, 1]));
		});
	});

	it("R8: a run's write that would run a setter is refused", async () =>
		withRun(false, async (view) => {
			const got = outcome(() => {
				view.m.def.put = 5;
				return view.m.def.v;
			});
			expect(got).toBe(`refused ${REFUSED} / ${cleanDef} / -`);
		}));

	it("R9: the host's write while a run is open reaches the Proxy once, and the run reads it live", async () =>
		withRun(false, async (view, api) => {
			globalThis.PXCALLS.length = 0;
			api.m.def.n = 5;
			const hostCalls = globalThis.PXCALLS.join(",") || "-";
			// One assignment, the traps plain JS runs for it: the set and the receiver's own define of the written
			// value — the same two a plain assignment on the module's Proxy runs (see the seal rows' twin).
			expect(hostCalls).toBe("set,defineProperty");
			expect(view.m.def.n).toBe(5);
			expect(JSON.stringify(globalThis.PXT.def)).toBe(JSON.stringify({ n: 5, _v: 0, v: 0 }));
		}));
});
