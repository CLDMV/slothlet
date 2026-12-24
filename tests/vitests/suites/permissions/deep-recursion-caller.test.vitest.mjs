/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/deep-recursion-caller.test.vitest.mjs
 *	@Date: 2026-12-22T13:25:00-08:00 (1797974700)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T02:32:09-08:00 (1798021929)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A read Node's own deep code makes on a module's behalf, from a module, is the module's at any depth
 * (#2051).
 *
 * @description
 * Fixture `api_test_2051_deep_recursion`:
 * ```
 * api/deep.mjs         d300, a node nested 300 plain objects deep, and x.conn.self, a cyclic member
 * api/reader/deep.mjs  deepCmp / deepInspect / deepAssert / cyc: Node's own deep equality, inspect at unlimited depth
 *                      and assert's deep equality, run from the module against plain twins; deepCmpGetter: the
 *                      comparison against a twin whose innermost member reads through `other.peek()`
 * api/other/deep.mjs   peek(): walks d300 to its innermost member and reads it
 * ```
 * Node's own deep code recurses on the module's behalf: comparing, printing or asserting a 300-deep node from a
 * module runs several hundred of Node's own frames between the module's frame and each read the walk makes. The
 * caller walk reads a bounded window of frames, and past it the read is refused — so with permissions on the deep
 * comparison answers false, the print misses the deepest members and the assert throws, where the same reads from the
 * host answer what plain JavaScript answers. The fix reads past the window when it holds only slothlet's and Node's
 * own frames, so the module's frame is found at any depth, and nothing read for one member or one caller answers for
 * the next.
 *
 * The deny rows hold the gate in place: a deny on the deep node still refuses the reader's comparison, and a deny on
 * the other module holds at the bottom of Node's own recursion — the getter twin puts `other.peek()`'s read there, and
 * its comparison is answered `PERMISSION_DENIED`, as the shallow `peek()` is — and for the other module's own raw
 * closure planted on a global and run inside a reader call: alone, before and after the reader's own comparison,
 * across an `await` of the reader's, and beside a call of the instance left suspended, with the deny on the deep
 * member only so the reads next to other's frame are not caught first; one call's answer reaches no other's, in
 * either direction, and the same closure handed to the reader as an argument is the other module's too. With
 * permissions off the same reads answer as the host's, on every config.
 *
 * On the live runtime the caller is resolved while a call's own flow is suspended, so the rows also read after an
 * `await` and beside a call of the instance left suspended: the comparison, the print and a hand walk answer what the
 * host's do there, as they do on the async runtime.
 *
 * The cyclic member's comparison runs in a Node process of its own, one per config: a first comparison of a cyclic
 * value answers from the engine's own cycle handling, which a comparison that ran before it in the same process
 * switches for good, so the row would pass on the back of an earlier row's work if they shared a process.
 *
 * @module tests/vitests/suites/permissions/deep-recursion-caller
 */
import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const DIR = path.resolve(ROOT, "api_tests/api_test_2051_deep_recursion/api");
const DENIED = "PERMISSION_DENIED";

const CONFIGS = [
	{ mode: "eager", runtime: "async" },
	{ mode: "lazy", runtime: "async" },
	{ mode: "eager", runtime: "live" },
	{ mode: "lazy", runtime: "live" }
];

/** The deny on the reader's reads of the deep node. */
const READER_RULES = [{ caller: "reader.deep.**", target: "deep.d300.**", effect: "deny" }];

/** The deny on the other module's reads of the deep node. */
const OTHER_RULES = [{ caller: "other.deep.**", target: "deep.d300.**", effect: "deny" }];

/**
 * The deny on the innermost member of the deep node alone, so only a read that reaches the bottom of the node is
 * refused and a shallow read beside it answers — the shape the planted closures' reads land in.
 */
const ATTACK_RULES = [{ caller: "other.**", target: `deep.d300.${"n.".repeat(300)}leaf`, effect: "deny" }];

/** The attribution settings the finding rows run under, on every mode and runtime. */
const ATTRIBUTIONS = ["precise", "fast"];

/**
 * Build an instance for a config, with the rule set given.
 * @param {{mode: string, runtime: string}} config - The config.
 * @param {Array<object>|null} [rules=null] - The rules, or none.
 * @param {boolean} [permissions=true] - Whether the permission system is on.
 * @returns {Promise<object>} The instance.
 */
async function build(config, rules = null, permissions = true) {
	const { slothlet } = await import("@cldmv/slothlet");
	return slothlet({
		base: DIR,
		mode: config.mode,
		runtime: config.runtime,
		silent: true,
		...(permissions
			? {
					permissions: {
						policy: "allow",
						...(config.attribution ? { caller: { attribution: config.attribution } } : {}),
						...(rules ? { rules } : {})
					}
				}
			: {})
	});
}

/**
 * The same configs under each value of `caller.attribution`.
 * @param {Array<{mode: string, runtime: string}>} configs - The mode and runtime configs.
 * @returns {Array<{mode: string, runtime: string, attribution: string}>} Every config under every attribution.
 */
const withAttributions = (configs) => configs.flatMap((config) => ATTRIBUTIONS.map((attribution) => ({ ...config, attribution })));

/**
 * What a call gave, or the code of what it threw, awaited where the call hands a promise (a lazy leaf does).
 * @param {function(): *} call - The call.
 * @returns {Promise<*>} The answer, or the error's code.
 */
const codeOf = async (call) => {
	try {
		return await call();
	} catch (error) {
		return error?.code ?? error?.name ?? String(error);
	}
};

/**
 * Run the cyclic comparison in a Node process of its own and return what it gave. One process per config, results
 * kept by config name.
 * @param {{mode: string, runtime: string}} config - The config.
 * @returns {Promise<boolean>} What the comparison gave.
 */
const cycRows = new Map();
function runCyc({ mode, runtime }) {
	const name = `${mode}/${runtime}`;
	if (!cycRows.has(name)) {
		const script = `
			import { slothlet } from "@cldmv/slothlet";
			const keep = setInterval(() => {}, 1000);
			const api = await slothlet({
				base: ${JSON.stringify(DIR)}, mode: ${JSON.stringify(mode)}, runtime: ${JSON.stringify(runtime)}, silent: true,
				permissions: { policy: "allow" }
			});
			await api.deep.ping();
			process.stdout.write("RESULT " + JSON.stringify(await api.reader.deep.cyc()) + "\\n");
			clearInterval(keep);
		`;
		const child = spawnSync(process.execPath, ["--conditions=slothlet-dev", "--input-type=module", "-e", script], {
			cwd: ROOT,
			encoding: "utf8",
			timeout: 120000
		});
		const line = String(child.stdout)
			.split("\n")
			.find((text) => text.startsWith("RESULT "));
		if (!line) throw new Error(`no result: ${child.stderr}`);
		cycRows.set(name, JSON.parse(line.slice("RESULT ".length)));
	}
	return cycRows.get(name);
}

describe.each(withAttributions(CONFIGS.filter(({ runtime }) => runtime === "live")))(
	"a deep read from a module after it has awaited is the module's — $mode / live / $attribution",
	(config) => {
		it("the comparison, print and hand walk after an await answer what the host's do", async () => {
			const api = await build(config);
			try {
				await api.deep.ping();
				expect(await api.reader.deep.deepCmpAfterAwait()).toBe(true);
				expect(await api.reader.deep.deepCmpAfterOther()).toBe(true);
				expect(await api.reader.deep.deepInspectAfterAwait()).toBe(true);
				expect(await api.reader.deep.deepWalkAfterAwait()).toBe(1);
			} finally {
				await api.slothlet.shutdown();
			}
		});

		it("the same reads answer the same while another call of the instance is suspended", async () => {
			const api = await build(config);
			try {
				await api.deep.ping();
				const suspended = api.reader.deep.hang();
				try {
					expect(await api.reader.deep.deepCmp()).toBe(true);
					expect(await api.reader.deep.deepCmpAfterAwait()).toBe(true);
				} finally {
					globalThis.SLOTHLET_2051_RELEASE();
					await suspended;
				}
			} finally {
				delete globalThis.SLOTHLET_2051_RELEASE;
				await api.slothlet.shutdown();
			}
		});

		it("the planted reads answer the deny while another call of the instance is suspended", async () => {
			const api = await build(config, ATTACK_RULES);
			const names = await api.other.attack.PLANTED;
			try {
				await api.other.attack.plant();
				await api.deep.ping();
				const suspended = api.reader.deep.hang();
				try {
					expect(await api.reader.deep.runAttack(names)).toEqual([false, false, false, DENIED]);
					expect(await api.reader.deep.deepCmp()).toBe(true);
				} finally {
					globalThis.SLOTHLET_2051_RELEASE();
					await suspended;
				}
			} finally {
				await api.other.attack.uproot();
				await api.slothlet.shutdown();
			}
		});
	}
);

describe.each(withAttributions(CONFIGS))(
	"another module's raw closure run inside a reader call answers its own deny, never the reader's — $mode / $runtime / $attribution",
	(config) => {
		it("the planted comparisons, print and hand walk answer the deny alone", async () => {
			const api = await build(config, ATTACK_RULES);
			const names = await api.other.attack.PLANTED;
			try {
				await api.other.attack.plant();
				await api.deep.ping();
				expect(await api.reader.deep.runAttack(names)).toEqual([false, false, false, DENIED]);
			} finally {
				await api.other.attack.uproot();
				await api.slothlet.shutdown();
			}
		});

		it("the reader's own comparison before the planted reads does not reach them", async () => {
			const api = await build(config, ATTACK_RULES);
			const names = await api.other.attack.PLANTED;
			try {
				await api.other.attack.plant();
				await api.deep.ping();
				expect(await api.reader.deep.ownCompareThenPlanted(names)).toEqual([true, [false, false, false, DENIED]]);
			} finally {
				await api.other.attack.uproot();
				await api.slothlet.shutdown();
			}
		});

		it("the planted reads before the reader's own comparison do not reach it", async () => {
			const api = await build(config, ATTACK_RULES);
			const names = await api.other.attack.PLANTED;
			try {
				await api.other.attack.plant();
				await api.deep.ping();
				expect(await api.reader.deep.plantedThenOwnCompare(names)).toEqual([[false, false, false, DENIED], true]);
			} finally {
				await api.other.attack.uproot();
				await api.slothlet.shutdown();
			}
		});

		it("the reader's own comparison before an await does not reach the planted reads after it", async () => {
			const api = await build(config, ATTACK_RULES);
			const names = await api.other.attack.PLANTED;
			try {
				await api.other.attack.plant();
				await api.deep.ping();
				expect(await api.reader.deep.compareAwaitThenPlanted(names)).toEqual([true, [false, false, false, DENIED]]);
			} finally {
				await api.other.attack.uproot();
				await api.slothlet.shutdown();
			}
		});
	}
);

describe.each(CONFIGS)("a deep read Node makes on a module's behalf is the module's — $mode / $runtime", (config) => {
	it("the deep comparison, print and assert from the module answer what the host's do, permissions on", async () => {
		const api = await build(config);
		try {
			await api.deep.ping();
			expect(await api.reader.deep.deepCmp()).toBe(true);
			expect(await api.reader.deep.deepInspect()).toBe(true);
			expect(await api.reader.deep.deepAssert()).toBe("equal");
		} finally {
			await api.slothlet.shutdown();
		}
	});

	it("the cyclic member compares true from the module, permissions on", async () => {
		expect(runCyc(config)).toBe(true);
	});

	it("a deny on the deep node still refuses the reader's comparison, permissions on", async () => {
		const api = await build(config, READER_RULES);
		try {
			await api.deep.ping();
			expect(await api.reader.deep.deepCmp()).toBe(false);
		} finally {
			await api.slothlet.shutdown();
		}
	});

	it("a deny on the other module still holds at the bottom of Node's own recursion, permissions on", async () => {
		const api = await build(config, OTHER_RULES);
		try {
			await api.deep.ping();
			expect(await codeOf(() => api.other.deep.peek())).toBe(DENIED);
			expect(await api.reader.deep.deepCmpGetter()).toBe(DENIED);
		} finally {
			await api.slothlet.shutdown();
		}
	});

	it("a deny on the other module holds for its closure run inside a reader call, before and after the reader's own comparison", async () => {
		const api = await build(config, OTHER_RULES);
		const key = await api.reader.deep.PLANTED;
		try {
			await api.deep.ping();
			const closure = await api.other.deep.makeClosure();
			globalThis[key] = closure;
			expect(await codeOf(() => api.reader.deep.runPlanted())).toBe(DENIED);
			expect(await api.reader.deep.deepCmp()).toBe(true);
			expect(await codeOf(() => api.reader.deep.runPlanted())).toBe(DENIED);
			expect(await codeOf(() => api.reader.deep.runGiven(closure))).toBe(DENIED);
		} finally {
			delete globalThis[key];
			await api.slothlet.shutdown();
		}
	});

	it("with permissions off the same reads answer what the host's do", async () => {
		const api = await build(config, null, false);
		try {
			await api.deep.ping();
			expect(await api.reader.deep.deepCmp()).toBe(true);
			expect(await api.reader.deep.deepInspect()).toBe(true);
			expect(await api.reader.deep.deepAssert()).toBe("equal");
		} finally {
			await api.slothlet.shutdown();
		}
	});
});
