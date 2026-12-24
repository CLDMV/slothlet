/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/deep-recursion-caller.test.vitest.mjs
 *	@Date: 2026-12-22T13:25:00-08:00 (1797974700)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T20:02:25-08:00 (1798084945)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A read Node's own deep code makes on a module's behalf, from a module, is the module's at any depth,
 * and past the window only the running call's own code settles a call or a read (#2051).
 *
 * @description
 * Fixture `api_test_2051_deep_recursion`:
 * ```
 * api/deep.mjs         d300, a node nested 300 plain objects deep (past the window: Node's own comparison of it
 *                      recurses past 1024 frames), d2, the shallow twin shape, x.conn.self and y.self, cyclic
 *                      members
 * api/reader/deep.mjs  deepCmp / deepInspect / deepAssert / cyc: Node's own deep equality, inspect at unlimited
 *                      depth and assert's deep equality, run from the module against plain twins; the planted and
 *                      handed closures, the compiled and the handed-in comparisons, and the after-await leaves
 * api/other/deep.mjs   peek(): walks d300 to its innermost member and reads it
 * api/other/attack.mjs the raw closures of another module, planted on the globals
 * api/timer.mjs        a file whose load sets a timer that compares d300 by itself and runs a planted closure
 * pkg/                 a package whose eq() compares with Node's own deep equality
 * ```
 * Node's own deep code recurses on the module's behalf: comparing, printing or asserting a 300-deep node from a
 * module runs several hundred of Node's own frames between the module's frame and each read the walk makes, past
 * the 1024 the caller walk reads. Past the window the read answers only the running call's own code, and only
 * that: the module's own comparison, print, assert and hand walk answer what the host's do, before an `await`,
 * after one, and beside a call of the instance left suspended; a load timer's own comparison answers in the load's
 * flow. Everything else past the window is refused, at two levels as the shallow rules have it and past it by the
 * depth: another module's closure and the package it handed over, code compiled from a string, a host function the
 * call runs, a package the call runs, the host's own comparison beside a suspended call, another module's closure
 * run by a load timer, and a job another module queued with a bound built-in. The queued job's shallow read with
 * capture off answers, as PERMISSIONS.md says of a reference with no active caller; that is next's own and stays.
 *
 * The deny rows hold the gate in place: a deny on the deep node still refuses the reader's comparison, and a deny
 * on the other module holds at the bottom of Node's own recursion — the getter twin puts `other.peek()`'s read
 * there, and its comparison is answered `PERMISSION_DENIED`, as the shallow `peek()` is — and for the other
 * module's own raw closure planted on a global and run inside a reader call: alone, before and after the reader's
 * own comparison, across an `await` of the reader's, beside a call of the instance left suspended, and run by the
 * load timer; one call's answer reaches no other's, in either direction, and the same closure handed to the reader
 * as an argument is the other module's too. With permissions off the same reads answer as the host's, on every
 * config.
 *
 * Each row runs one deep walk, so no row carries more than one of the quadratic comparisons: the smallest object
 * that still sends the walk past the window is what the rows compare, and the cyclic member's comparison — the
 * first of a cyclic value in its process, which is what recurses to the engine's own stack bound — runs in a
 * process of its own, one per config.
 *
 * @module tests/vitests/suites/permissions/deep-recursion-caller
 */
import { describe, it, expect } from "vitest";
import { isDeepStrictEqual } from "node:util";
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

/** The attribution settings the caller rows run under, on every mode and runtime. */
const ATTRIBUTIONS = ["precise", "fast"];

/** The names the host plants its own comparison and the package's under, for the reader's call to run. */
const HOST_EQ = "SLOTHLET_2051_HOST_EQ";

/** A plain twin of `deep.d300`, built in the host, for the host's own comparison. */
const HOST_TWIN = (() => {
	let nested = { leaf: 1 };
	for (let index = 0; index < 300; index++) nested = { n: nested };
	return nested;
})();

/** A plain twin of `deep.d2`, built in the host, for the host's shallow control. */
const HOST_TWIN2 = { n: { leaf: 1 } };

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
						...(config.capture ? { caller: { capture: true } } : {}),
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
 * Wait for an answer the fixture leaves somewhere: a global the queued job writes, or a leaf of the instance's timer.
 * One poll for both, so a shut-down instance's answer can never be read for the instance in hand.
 * @param {string|function(): *} read - A global name, or a getter answering the value so far (undefined while waiting).
 * @returns {Promise<*>} The answer, or `timeout`.
 */
async function waitFor(read) {
	for (let ticks = 0; ticks < 200; ticks++) {
		const value = typeof read === "string" ? globalThis[read] : read();
		if (value !== undefined) return value;
		await new Promise((resolve) => setTimeout(resolve, 25));
	}
	return "timeout";
}

/**
 * Run the cyclic comparison in a Node process of its own and return what it gave. One process per config, results
 * kept by config name: a first comparison of a cyclic value answers from the engine's own cycle handling, which a
 * comparison that ran before it in the same process switches for good.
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
		it("the comparison after an await answers what the host's do", async () => {
			const api = await build(config);
			try {
				await api.deep.ping();
				expect(await api.reader.deep.deepCmpAfterAwait()).toBe(true);
			} finally {
				await api.slothlet.shutdown();
			}
		});

		it("the comparison after another module's call answers what the host's do", async () => {
			const api = await build(config);
			try {
				await api.deep.ping();
				expect(await api.reader.deep.deepCmpAfterOther()).toBe(true);
			} finally {
				await api.slothlet.shutdown();
			}
		});

		it("the print after an await reaches the innermost member", async () => {
			const api = await build(config);
			try {
				await api.deep.ping();
				expect(await api.reader.deep.deepInspectAfterAwait()).toBe(true);
			} finally {
				await api.slothlet.shutdown();
			}
		});

		it("the hand walk after an await reaches the innermost member", async () => {
			const api = await build(config);
			try {
				await api.deep.ping();
				expect(await api.reader.deep.deepWalkAfterAwait()).toBe(1);
			} finally {
				await api.slothlet.shutdown();
			}
		});

		it("the comparison answers while another call of the instance is suspended", async () => {
			const api = await build(config);
			try {
				await api.deep.ping();
				const suspended = api.reader.deep.hang();
				try {
					expect(await api.reader.deep.deepCmp()).toBe(true);
				} finally {
					globalThis.SLOTHLET_2051_RELEASE();
					await suspended;
				}
			} finally {
				delete globalThis.SLOTHLET_2051_RELEASE;
				await api.slothlet.shutdown();
			}
		});

		it("the planted comparison answers the deny while another call of the instance is suspended", async () => {
			const api = await build(config, ATTACK_RULES);
			const names = await api.other.attack.PLANTED;
			try {
				await api.other.attack.plant();
				await api.deep.ping();
				const suspended = api.reader.deep.hang();
				try {
					expect(await api.reader.deep.plantedOne(names.compare)).toBe(false);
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

describe.each(withAttributions(CONFIGS.filter(({ runtime }) => runtime === "live")))(
	"past the window only the running call's own code settles a read — live — $mode / $attribution",
	(config) => {
		it("a: the other module's closure answers its own deny at two levels and answers false past the window after an await", async () => {
			const api = await build(config, OTHER_RULES);
			const names = await api.other.attack.PLANTED;
			try {
				await api.other.attack.plant();
				await api.deep.ping();
				expect(await api.reader.deep.plantedOne(names.compareShallow)).toBe(true);
				expect(await api.reader.deep.plantedOneAfterAwait(names.compare)).toBe(false);
			} finally {
				await api.other.attack.uproot();
				await api.slothlet.shutdown();
			}
		});

		it("b: code compiled from a string answers at two levels and answers false past the window after an await, capture on", async () => {
			const api = await build({ ...config, capture: true });
			const evaled = new Function("cmp", "a", "b", "return cmp(a, b);");
			try {
				await api.deep.ping();
				expect(await api.reader.deep.runEvaled(evaled, false)).toBe(true);
				expect(await api.reader.deep.runEvaled(evaled, true)).toBe(false);
			} finally {
				await api.slothlet.shutdown();
			}
		});

		it("e: the host's own comparison answers at two levels and answers false past the window beside a suspended call", async () => {
			const api = await build(config, OTHER_RULES);
			try {
				await api.deep.ping();
				const suspended = api.reader.deep.hang();
				// A read made straight after a lazy load is answered as the load's own before the past-window walk is
				// asked (files/2051-vitest-load-flow-attribution-draft.md). The wait lets the load's flow end, so the
				// row tests the refusal past the window, not the load's own attribution.
				await new Promise((resolve) => setTimeout(resolve, 50));
				try {
					expect(isDeepStrictEqual(api.deep.d2, HOST_TWIN2)).toBe(true);
					expect(await codeOf(() => isDeepStrictEqual(api.deep.d300, HOST_TWIN))).toBe(false);
				} finally {
					globalThis.SLOTHLET_2051_RELEASE?.();
					await suspended;
				}
			} finally {
				delete globalThis.SLOTHLET_2051_RELEASE;
				await api.slothlet.shutdown();
			}
		});
	}
);

describe.each(withAttributions(CONFIGS))(
	"another module's raw closure run inside a reader call answers its own deny, never the reader's — $mode / $runtime / $attribution",
	(config) => {
		it("the planted comparison answers the deny alone", async () => {
			const api = await build(config, ATTACK_RULES);
			const names = await api.other.attack.PLANTED;
			try {
				await api.other.attack.plant();
				await api.deep.ping();
				expect(await api.reader.deep.plantedOne(names.compare)).toBe(false);
			} finally {
				await api.other.attack.uproot();
				await api.slothlet.shutdown();
			}
		});

		it("the planted comparison of the node handed in answers the deny alone", async () => {
			const api = await build(config, ATTACK_RULES);
			const names = await api.other.attack.PLANTED;
			try {
				await api.other.attack.plant();
				await api.deep.ping();
				expect(await api.reader.deep.plantedOneArg(names.compareNode, await api.reader.deep.readNode())).toBe(false);
			} finally {
				await api.other.attack.uproot();
				await api.slothlet.shutdown();
			}
		});

		it("the planted print answers the deny alone", async () => {
			const api = await build(config, ATTACK_RULES);
			const names = await api.other.attack.PLANTED;
			try {
				await api.other.attack.plant();
				await api.deep.ping();
				expect(await api.reader.deep.plantedOne(names.print)).toBe(false);
			} finally {
				await api.other.attack.uproot();
				await api.slothlet.shutdown();
			}
		});

		it("the planted hand walk is refused by the deny alone", async () => {
			const api = await build(config, ATTACK_RULES);
			const names = await api.other.attack.PLANTED;
			try {
				await api.other.attack.plant();
				await api.deep.ping();
				expect(await api.reader.deep.plantedOne(names.walk)).toBe(DENIED);
			} finally {
				await api.other.attack.uproot();
				await api.slothlet.shutdown();
			}
		});

		it("the reader's own comparison before the planted read does not reach it", async () => {
			const api = await build(config, ATTACK_RULES);
			const names = await api.other.attack.PLANTED;
			try {
				await api.other.attack.plant();
				await api.deep.ping();
				expect(await api.reader.deep.ownCompareThenPlantedOne(names.compare)).toEqual([true, false]);
			} finally {
				await api.other.attack.uproot();
				await api.slothlet.shutdown();
			}
		});

		it("the planted read before the reader's own comparison does not reach it", async () => {
			const api = await build(config, ATTACK_RULES);
			const names = await api.other.attack.PLANTED;
			try {
				await api.other.attack.plant();
				await api.deep.ping();
				expect(await api.reader.deep.plantedOneThenOwnCompare(names.compare)).toEqual([false, true]);
			} finally {
				await api.other.attack.uproot();
				await api.slothlet.shutdown();
			}
		});

		it("the reader's own comparison before an await does not reach the planted read after it", async () => {
			const api = await build(config, ATTACK_RULES);
			const names = await api.other.attack.PLANTED;
			try {
				await api.other.attack.plant();
				await api.deep.ping();
				expect(await api.reader.deep.compareAwaitThenPlantedOne(names.compare)).toEqual([true, false]);
			} finally {
				await api.other.attack.uproot();
				await api.slothlet.shutdown();
			}
		});
	}
);

describe.each(withAttributions(CONFIGS))(
	"past the window only the running call's own code settles a read — $mode / $runtime / $attribution",
	(config) => {
		it("c: a host function the call runs answers at two levels and answers false past the window", async () => {
			const api = await build(config, OTHER_RULES);
			try {
				await api.deep.ping();
				globalThis[HOST_EQ] = (node, twin) => isDeepStrictEqual(node, twin);
				try {
					expect(await api.reader.deep.runGivenEq(globalThis[HOST_EQ], false)).toBe(true);
					expect(await api.reader.deep.runGivenEq(globalThis[HOST_EQ], true)).toBe(false);
				} finally {
					delete globalThis[HOST_EQ];
				}
			} finally {
				await api.slothlet.shutdown();
			}
		});

		it("d: a package the call runs answers at two levels and answers false past the window", async () => {
			const api = await build(config, OTHER_RULES);
			try {
				await api.deep.ping();
				const pkg = await import(`${ROOT}/api_tests/api_test_2051_deep_recursion/pkg/index.mjs`);
				expect(await api.reader.deep.runGivenEq(pkg.eq, false)).toBe(true);
				expect(await api.reader.deep.runGivenEq(pkg.eq, true)).toBe(false);
			} finally {
				await api.slothlet.shutdown();
			}
		});

		it("f: the load timer's own comparison answers past the window", async () => {
			const api = await build(config, OTHER_RULES);
			try {
				await api.deep.ping();
				await api.timer.ping();
				expect(await waitFor(() => api.timer.results().own)).toBe(true);
			} finally {
				await api.slothlet.shutdown();
			}
		});

		it("f: a closure of the other module's run by the load timer answers false past the window", async () => {
			const api = await build(config, OTHER_RULES);
			const names = await api.other.attack.PLANTED;
			try {
				await api.other.attack.plant();
				await api.deep.ping();
				await api.timer.ping();
				await api.timer.setJob(names.compare);
				expect(await waitFor(() => api.timer.results().other)).toBe(false);
			} finally {
				await api.other.attack.uproot();
				await api.slothlet.shutdown();
			}
		});

		it("g: a job the other module queues with a bound built-in prints a shallow read with capture off", async () => {
			const api = await build(config, OTHER_RULES);
			const names = await api.other.attack.PLANTED;
			const queued = await api.other.attack.QUEUED;
			try {
				await api.other.attack.plant();
				await api.deep.ping();
				globalThis[queued.result] = undefined;
				expect(await api.reader.deep.plantedOneArg(names.queued, false)).toBe("queued");
				expect(await waitFor(() => globalThis[queued.result])).toBe(true);
			} finally {
				await api.other.attack.uproot();
				await api.slothlet.shutdown();
			}
		});

		it("g: the same job's deep read answers false past the window", async () => {
			const api = await build(config, OTHER_RULES);
			const names = await api.other.attack.PLANTED;
			const queued = await api.other.attack.QUEUED;
			try {
				await api.other.attack.plant();
				await api.deep.ping();
				globalThis[queued.result] = undefined;
				expect(await api.reader.deep.plantedOneArg(names.queued, true)).toBe("queued");
				expect(await waitFor(() => globalThis[queued.result])).toBe(false);
			} finally {
				await api.other.attack.uproot();
				await api.slothlet.shutdown();
			}
		});
	}
);

describe.each(CONFIGS)("a deep read Node makes on a module's behalf is the module's — $mode / $runtime", (config) => {
	it("the deep comparison from the module answers what the host's do, permissions on", async () => {
		const api = await build(config);
		try {
			await api.deep.ping();
			expect(await api.reader.deep.deepCmp()).toBe(true);
		} finally {
			await api.slothlet.shutdown();
		}
	});

	it("the deep print from the module reaches the innermost member, permissions on", async () => {
		const api = await build(config);
		try {
			await api.deep.ping();
			expect(await api.reader.deep.deepInspect()).toBe(true);
		} finally {
			await api.slothlet.shutdown();
		}
	});

	it("the deep assert from the module answers equal, permissions on", async () => {
		const api = await build(config);
		try {
			await api.deep.ping();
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

	it("a deny on the other module holds for its closure before the reader's own comparison, permissions on", async () => {
		const api = await build(config, OTHER_RULES);
		const key = await api.reader.deep.PLANTED;
		try {
			await api.deep.ping();
			const closure = await api.other.deep.makeClosure();
			globalThis[key] = closure;
			expect(await codeOf(() => api.reader.deep.runPlanted())).toBe(DENIED);
			expect(await api.reader.deep.deepCmp()).toBe(true);
		} finally {
			delete globalThis[key];
			await api.slothlet.shutdown();
		}
	});

	it("a deny on the other module holds for its closure after the reader's own comparison, permissions on", async () => {
		const api = await build(config, OTHER_RULES);
		const key = await api.reader.deep.PLANTED;
		try {
			await api.deep.ping();
			const closure = await api.other.deep.makeClosure();
			globalThis[key] = closure;
			expect(await api.reader.deep.deepCmp()).toBe(true);
			expect(await codeOf(() => api.reader.deep.runPlanted())).toBe(DENIED);
		} finally {
			delete globalThis[key];
			await api.slothlet.shutdown();
		}
	});

	it("the same closure handed to the reader as an argument is the other module's, permissions on", async () => {
		const api = await build(config, OTHER_RULES);
		try {
			await api.deep.ping();
			const closure = await api.other.deep.makeClosure();
			expect(await codeOf(() => api.reader.deep.runGiven(closure))).toBe(DENIED);
		} finally {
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
