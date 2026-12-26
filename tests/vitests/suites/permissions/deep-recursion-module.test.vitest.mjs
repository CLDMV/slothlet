/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/deep-recursion-module.test.vitest.mjs
 *	@Date: 2026-12-24T04:05:31-08:00 (1798113931)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-24T04:16:22-08:00 (1798114582)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A read Node's own deep code makes on a module's behalf, from a module, is the module's at any
 * depth (#2051): the comparison, print, assert and hand walk from the module answer what the host's do, before
 * an `await`, after one, and beside a call of the instance left suspended; the deny rows hold the gate in place;
 * with permissions off the same reads answer as the host's. The rows run the config only where the answer can
 * differ by it: the module's own reads run eager on both runtimes, and the after-await rows are the live
 * runtime's alone, one config each.
 *
 * Each row runs one deep walk, so no row carries more than one of the quadratic comparisons: the smallest object
 * that still sends the walk past the window is what the rows compare, and the cyclic member's comparison — the
 * first of a cyclic value in its process, which is what recurses to the engine's own stack bound — runs in a
 * process of its own, one per config.
 *
 * @module tests/vitests/suites/permissions/deep-recursion-module
 */
import { describe, it, expect, vi } from "vitest";

// Every row here runs Node's own deep code to the stack's end, and CI runs about four to five times slower than
// a pod, so the config's 30 s test limit cut real rows off on CI. The limit here is twice the worst row's pod
// time (the cyclic member's, about 15 s) at that ratio, capped at 120 s, and nothing else in the suite pays it.
vi.setConfig({ testTimeout: 120000 });

import { build, codeOf, runCyc, DENIED, READER_RULES, OTHER_RULES } from "./deep-recursion-helpers.mjs";

describe("a deep read from a module after it has awaited is the module's — live", () => {
	it("the comparison after an await answers what the host's do", async () => {
		const api = await build({ mode: "eager", runtime: "live" });
		try {
			await api.deep.ping();
			expect(await api.reader.deep.deepCmpAfterAwait()).toBe(true);
		} finally {
			await api.slothlet.shutdown();
		}
	});

	it("the comparison after another module's call answers what the host's do", async () => {
		const api = await build({ mode: "eager", runtime: "live" });
		try {
			await api.deep.ping();
			expect(await api.reader.deep.deepCmpAfterOther()).toBe(true);
		} finally {
			await api.slothlet.shutdown();
		}
	});

	it("the print after an await reaches the innermost member", async () => {
		const api = await build({ mode: "eager", runtime: "live" });
		try {
			await api.deep.ping();
			expect(await api.reader.deep.deepInspectAfterAwait()).toBe(true);
		} finally {
			await api.slothlet.shutdown();
		}
	});

	it("the hand walk after an await reaches the innermost member", async () => {
		const api = await build({ mode: "eager", runtime: "live" });
		try {
			await api.deep.ping();
			expect(await api.reader.deep.deepWalkAfterAwait()).toBe(1);
		} finally {
			await api.slothlet.shutdown();
		}
	});

	it("the comparison answers while another call of the instance is suspended", async () => {
		const api = await build({ mode: "eager", runtime: "live" });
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
		const api = await build({ mode: "eager", runtime: "live" }, OTHER_RULES);
		const names = await api.other.planted.PLANTED;
		try {
			await api.other.planted.plant();
			await api.deep.ping();
			const suspended = api.reader.deep.hang();
			try {
				expect(await api.reader.deep.plantedOne(names.compare)).toBe(false);
			} finally {
				globalThis.SLOTHLET_2051_RELEASE();
				await suspended;
			}
		} finally {
			await api.other.planted.uproot();
			await api.slothlet.shutdown();
		}
	});
});

describe.each([
	{ mode: "eager", runtime: "async" },
	{ mode: "eager", runtime: "live" }
])("a deep read Node makes on a module's behalf is the module's — $mode / $runtime", (config) => {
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
