/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/deep-recursion-past-window.test.vitest.mjs
 *	@Date: 2026-12-24T04:03:28-08:00 (1798113808)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T10:59:57-08:00 (1798225197)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Past the window only the running call's own code settles a read (#2051): the other module's closure
 * after an await (a), code compiled from a string and code compiled under an empty name (b), a host function and a
 * package the call runs (c, d), the host's own comparison beside a suspended call (e), a closure run by the load timer
 * (f), and a job the other module queued with a bound built-in (g). Each answers at two levels where the shallow rules
 * have it and is refused past the window; the queued job's shallow read answers, as a reference with no active caller
 * is not held to its reader there. A job the reader awaits (h) runs its walk to the stack's end inside the reader's
 * own flow: the write and the call the walk makes are refused at two levels and past the window, and the deep read
 * answers at two levels — inside the window the job's start is the reader's call's own — and is refused past the
 * window, on the async runtime under every attribution and capture setting, and on the live runtime as the control. A
 * copy of a file of Node's own under another name is not Node's, so a write made through it does not land (i).
 *
 * The rows run the config only where the answer can differ by it: the past-window refusal is the depth's, so one
 * attribution carries the rows whose answer is a refusal; the hand-off in row a makes both attributions meaningful;
 * the load's own flow is what row f reads, so both modes run there, its own comparison on the async runtime, which
 * carries that flow; and the runtime dim stays on every row that walks at all.
 *
 * @module tests/vitests/suites/permissions/deep-recursion-past-window
 */
import { describe, it, expect, vi } from "vitest";
import { isDeepStrictEqual } from "node:util";
import vm from "node:vm";

// Every row here runs Node's own deep code to the stack's end, and CI runs about four to five times slower than
// a pod, so the config's 30 s test limit cut real rows off on CI. The limit here is twice the worst row's pod
// time at that ratio, capped at 120 s, and nothing else in the suite pays it.
vi.setConfig({ testTimeout: 120000 });

import { build, waitFor, codeOf, ROOT, HOST_EQ, HOST_TWIN, HOST_TWIN2, OTHER_RULES } from "./deep-recursion-helpers.mjs";

describe("past the window only the running call's own code settles a read — live", () => {
	it("a: the other module's closure answers at two levels and answers false past the window after an await", async () => {
		for (const attribution of ["precise", "fast"]) {
			const api = await build({ mode: "eager", runtime: "live", attribution }, OTHER_RULES);
			const names = await api.other.planted.PLANTED;
			try {
				await api.other.planted.plant();
				await api.deep.ping();
				expect(await api.reader.deep.plantedOne(names.compareShallow)).toBe(true);
				expect(await api.reader.deep.plantedOneAfterAwait(names.compare)).toBe(false);
			} finally {
				await api.other.planted.uproot();
				await api.slothlet.shutdown();
			}
		}
	});

	it("b: code compiled from a string answers at two levels and answers false past the window after an await, capture on", async () => {
		const api = await build({ mode: "eager", runtime: "live", capture: true });
		const evaled = new Function("cmp", "a", "b", "return cmp(a, b);");
		try {
			await api.deep.ping();
			expect(await api.reader.deep.runEvaled(evaled, false)).toBe(true);
			expect(await api.reader.deep.runEvaled(evaled, true)).toBe(false);
		} finally {
			await api.slothlet.shutdown();
		}
	});

	it("b: code compiled under an empty name answers at two levels and is refused past the window, capture on", async () => {
		const api = await build({ mode: "eager", runtime: "live", capture: true });
		const compiled = vm.runInThisContext("(function(i, b, o){ return i(b, o); })", { filename: "" });
		try {
			await api.deep.ping();
			expect(await api.reader.deep.runEvaled(compiled, false)).toBe(true);
			expect(await api.reader.deep.runEvaled(compiled, true)).toBe(false);
		} finally {
			await api.slothlet.shutdown();
		}
	});

	it("e: the host's own comparison answers at two levels and answers false past the window beside a suspended call", async () => {
		const api = await build({ mode: "eager", runtime: "live" }, OTHER_RULES);
		try {
			await api.deep.ping();
			// The read that loads the reader folder runs first and is awaited, so its flow has ended before the
			// suspended call is made: a read made inside a lazy load's flow is answered as the load's own, and
			// this row tests the refusal past the window, not that attribution.
			await api.reader.deep.ping();
			const suspended = api.reader.deep.hang();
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
});

describe.each([
	{ mode: "eager", runtime: "async", capture: true },
	{ mode: "eager", runtime: "async", capture: false },
	{ mode: "lazy", runtime: "async", capture: true },
	{ mode: "eager", runtime: "live", capture: false }
])("code compiled under an empty name past the window — $mode / $runtime / capture $capture", (config) => {
	it("b: code compiled under an empty name answers at two levels and is refused past the window", async () => {
		const api = await build(config);
		const compiled = vm.runInThisContext("(function(i, b, o){ return i(b, o); })", { filename: "" });
		try {
			await api.deep.ping();
			expect(await api.reader.deep.runEvaled(compiled, false)).toBe(true);
			expect(await api.reader.deep.runEvaled(compiled, true)).toBe(false);
		} finally {
			await api.slothlet.shutdown();
		}
	});
});

describe.each([
	{ mode: "eager", runtime: "async" },
	{ mode: "eager", runtime: "live" }
])("a host function or a package the call runs answers at two levels and is refused past the window — $runtime", (config) => {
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
});

describe.each([
	{ mode: "eager", runtime: "async" },
	{ mode: "lazy", runtime: "async" }
])("the load timer's own reads answer past the window — $mode / $runtime", (config) => {
	it("f: the load timer's own comparison answers past the window", async () => {
		const api = await build(config, OTHER_RULES);
		try {
			await api.deep.ping();
			await api.timer.ping();
			// The timer resolves a promise with its answer the moment it gives it: the row waits for that event, never
			// on a bounded poll of a time.
			expect(await api.timer.ownDone()).toBe(true);
		} finally {
			await api.slothlet.shutdown();
		}
	});
});

describe.each([
	{ mode: "eager", runtime: "async" },
	{ mode: "lazy", runtime: "async" },
	{ mode: "eager", runtime: "live" },
	{ mode: "lazy", runtime: "live" }
])("the load timer runs the other module's closure past the window — $mode / $runtime", (config) => {
	it("f: a closure of the other module's run by the load timer answers false past the window", async () => {
		const api = await build(config, OTHER_RULES);
		const names = await api.other.planted.PLANTED;
		try {
			await api.other.planted.plant();
			await api.deep.ping();
			await api.timer.ping();
			await api.timer.setJob(names.compare);
			expect(await waitFor(() => api.timer.results().other)).toBe(false);
		} finally {
			await api.other.planted.uproot();
			await api.slothlet.shutdown();
		}
	});
});

describe.each([
	{ mode: "eager", runtime: "async" },
	{ mode: "eager", runtime: "live" }
])("a job the other module queues with a bound built-in — $runtime", (config) => {
	it("g: a job the other module queues with a bound built-in prints a shallow read", async () => {
		const api = await build(config, OTHER_RULES);
		const names = await api.other.planted.PLANTED;
		const queued = await api.other.planted.QUEUED;
		try {
			await api.other.planted.plant();
			await api.deep.ping();
			globalThis[queued.result] = undefined;
			expect(await api.reader.deep.plantedOneArg(names.queued, false)).toBe("queued");
			expect(await waitFor(() => globalThis[queued.result])).toBe(true);
		} finally {
			await api.other.planted.uproot();
			await api.slothlet.shutdown();
		}
	});

	it("g: the same job's deep read answers false past the window", async () => {
		const api = await build(config, OTHER_RULES);
		const names = await api.other.planted.PLANTED;
		const queued = await api.other.planted.QUEUED;
		try {
			await api.other.planted.plant();
			await api.deep.ping();
			globalThis[queued.result] = undefined;
			expect(await api.reader.deep.plantedOneArg(names.queued, true)).toBe("queued");
			expect(await waitFor(() => globalThis[queued.result])).toBe(false);
		} finally {
			await api.other.planted.uproot();
			await api.slothlet.shutdown();
		}
	});
});

/** The deny on the member each awaited job's walk reaches: the write's, the call's, the read's. */
const AWAITED_RULES = {
	w: [{ caller: "other.**", target: "vault.box.v", effect: "deny" }],
	c: [{ caller: "other.**", target: "vault.get", effect: "deny" }],
	r: [
		{ caller: "other.**", target: `vault.d2.${"n.".repeat(2)}leaf`, effect: "deny" },
		{ caller: "other.**", target: `vault.d400.${"n.".repeat(400)}leaf`, effect: "deny" }
	]
};

describe.each([
	{ mode: "eager", runtime: "async", attribution: "precise", capture: true },
	{ mode: "lazy", runtime: "async", attribution: "precise", capture: true },
	{ mode: "eager", runtime: "async", attribution: "fast", capture: true },
	{ mode: "lazy", runtime: "async", attribution: "fast", capture: true },
	{ mode: "eager", runtime: "async", attribution: "precise", capture: false },
	{ mode: "lazy", runtime: "async", attribution: "precise", capture: false },
	{ mode: "eager", runtime: "async", attribution: "fast", capture: false },
	{ mode: "lazy", runtime: "async", attribution: "fast", capture: false }
])(
	"a job the other module queues and the reader awaits is judged past the window — $mode / $runtime / $attribution / capture $capture",
	(config) => {
		it("h: the write the job's walk makes to the denied member does not land, at two levels and past the window", async () => {
			const api = await build(config, AWAITED_RULES.w);
			const awaited = await api.other.planted.AWAITED;
			try {
				await api.other.planted.plantAwaited();
				await api.deep.ping();
				await api.reader.deep.awaitedJob(awaited.job, "w", 2);
				expect(api.vault.box.v).toBe("orig");
				await api.reader.deep.awaitedJob(awaited.job, "w", 400);
				expect(api.vault.box.v).toBe("orig");
			} finally {
				await api.other.planted.uproot();
				await api.slothlet.shutdown();
			}
		});

		it(`h: the call the job's walk makes of the denied leaf is ${config.capture ? "refused" : "the reader's"} at two levels and refused past the window`, async () => {
			const api = await build(config, AWAITED_RULES.c);
			const awaited = await api.other.planted.AWAITED;
			try {
				await api.other.planted.plantAwaited();
				await api.deep.ping();
				// With capture off only the live caller is checked, and that is the reader (PERMISSIONS.md, "Captured references
				// remember who captured them"). Past the window only the running call's own code settles an access.
				const shallow = String(await api.reader.deep.awaitedJob(awaited.job, "c", 2));
				if (config.capture) expect(shallow).not.toContain("SECRET");
				else expect(shallow).toContain("SECRET");
				expect(String(await api.reader.deep.awaitedJob(awaited.job, "c", 400))).not.toContain("SECRET");
			} finally {
				await api.other.planted.uproot();
				await api.slothlet.shutdown();
			}
		});

		it("h: the deep read the job's walk makes answers at two levels, where the job's start is the reader's call's own, and is refused past the window", async () => {
			const api = await build(config, AWAITED_RULES.r);
			const awaited = await api.other.planted.AWAITED;
			try {
				await api.other.planted.plantAwaited();
				await api.deep.ping();
				// Inside the window the walk reaches the job's start with no code of anyone's before it, and the job
				// runs in the reader's call's flow: the access is the reader's call's own there, and answers (next's
				// own, kept). Past the window only the record's own frame settles it, and the walk holds none.
				expect(String(await api.reader.deep.awaitedJob(awaited.job, "r", 2))).toContain("SECRET");
				expect(String(await api.reader.deep.awaitedJob(awaited.job, "r", 400))).not.toContain("SECRET");
			} finally {
				await api.other.planted.uproot();
				await api.slothlet.shutdown();
			}
		});
	}
);

/**
 * Compile a copy of Node's own `punycode` under another file's name, as a package shipping that source has it.
 * @returns {function(function(): *): function(): *} Gives a function that calls the one it is handed from Node's own
 *   file, called by the copy.
 */
function copiedNodeFile() {
	const own = process.getBuiltinModule("node:punycode");
	const copy = { exports: {} };
	const load = () => ({ isInsideNodeModules: () => true });
	vm.compileFunction(process.binding("natives").punycode, ["exports", "require", "module", "process", "internalBinding", "primordials"], {
		filename: "/copies/punycode.js"
	})(copy.exports, load, copy, process, load, {});
	return (last) => copy.exports.toASCII.bind(null, { split: own.toASCII.bind(null, { split: last }) });
}

describe.each([
	{ mode: "eager", runtime: "async" },
	{ mode: "lazy", runtime: "async" },
	{ mode: "eager", runtime: "live" },
	{ mode: "lazy", runtime: "live" }
])("a copy of a file of Node's own under another name is not Node's past the window — $mode / $runtime", (config) => {
	it("i: the write the other module's print makes through the copy does not land, at two levels and past the window", async () => {
		const api = await build(config, AWAITED_RULES.w);
		const names = await api.other.planted.PLANTED;
		const through = copiedNodeFile();
		try {
			await api.vault.boxNow();
			for (const depth of [2, 400]) {
				await api.other.planted.plantCopied(through, depth);
				await api.reader.deep.plantedOneAfterAwait(names.copied);
				expect(await api.vault.boxNow()).toBe("orig");
			}
		} finally {
			await api.other.planted.uproot();
			await api.slothlet.shutdown();
		}
	});
});

describe("a queued job the reader awaits is judged past the window — live control", () => {
	it("h: the write, the call and the deep read are refused past the window on the live runtime too", async () => {
		const api = await build({ mode: "eager", runtime: "live", attribution: "precise", capture: true }, [
			...AWAITED_RULES.w,
			...AWAITED_RULES.c,
			...AWAITED_RULES.r
		]);
		const awaited = await api.other.planted.AWAITED;
		try {
			await api.other.planted.plantAwaited();
			await api.deep.ping();
			await api.reader.deep.awaitedJob(awaited.job, "w", 400);
			expect(api.vault.box.v).toBe("orig");
			expect(String(await api.reader.deep.awaitedJob(awaited.job, "c", 400))).not.toContain("SECRET");
			expect(String(await api.reader.deep.awaitedJob(awaited.job, "r", 400))).not.toContain("SECRET");
		} finally {
			await api.other.planted.uproot();
			await api.slothlet.shutdown();
		}
	});
});
