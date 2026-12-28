/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/api-manager/reload-lazy-generations.test.vitest.mjs
 *	@Date: 2026-12-21T18:45:48-08:00 (1797907548)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T21:14:28-08:00 (1798002868)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A lazy reload builds no generation it discards, and a generation nobody holds is released (#1937).
 *
 * @description
 * Fixture (written at run time): `ns/m.mjs` exporting 60 object members and one function, with a top-level counter of
 * its own evaluations. Two questions, one per part of #1937:
 *
 * - A reload of the file (or of its folder) in lazy mode must not read the node it is about to reset: listing an
 *   un-materialized lazy node's keys starts its load, and the reset throws what it builds away. So a lazy reload
 *   imports the file once — at the consumer's own read — and never again; the eager rows pin eager's own contract of
 *   re-importing on every rebuild.
 * - The generations a reload replaces must not outlive it: a forced GC in a forked child (`--expose-gc`) collects
 *   the first generation's members once nobody holds them, every call a round made through an unloaded stand-in
 *   keeps no call before it, and the file's index entry count stays bounded across repeated reloads. What a
 *   consumer holds keeps answering with the permission system off (keep-gone, #726), and code an old generation
 *   handed out — a closure, and a timer it armed — is allowed and denied by the rules after the reloads (guards).
 * - A reload loads nothing for the writes it keeps (#1937): a lazy node the reload reset stays unloaded, and a kept
 *   member — a write or a definition — sits on the node from the reset on, so a read answers it without a load. The
 *   load brings the file's members and places what was kept on the nodes below. Nodes with nothing kept stay
 *   unloaded, so their files are not imported again.
 *
 * The forked child reports one result line; the rows assert on it, never on a time.
 * @module tests/vitests/suites/api-manager/reload-lazy-generations
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { spawn } from "node:child_process";
import slothlet from "@cldmv/slothlet";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../../../..");
const CHILD = path.join(ROOT, "api_tests", "api_test_1937_reload_generations", "lib", "generation.child.mjs");
const TMP = path.join(ROOT, "tmp", "reload-lazy-generations");
const BASE = path.join(TMP, "api");

beforeAll(() => {
	rmSync(TMP, { recursive: true, force: true });
	mkdirSync(path.join(BASE, "ns"), { recursive: true });
	mkdirSync(path.join(BASE, "ns", "deep"), { recursive: true });
	mkdirSync(path.join(BASE, "ns", "far"), { recursive: true });
	writeFileSync(
		path.join(BASE, "ns", "deep", "inner.mjs"),
		`globalThis.__nsDeepInnerImports = (globalThis.__nsDeepInnerImports ?? 0) + 1;\nexport const x = 1;\n`
	);
	writeFileSync(
		path.join(BASE, "ns", "deep", "aside.mjs"),
		`globalThis.__nsDeepAsideImports = (globalThis.__nsDeepAsideImports ?? 0) + 1;\nexport const y = 2;\n`
	);
	writeFileSync(
		path.join(BASE, "ns", "far", "tip.mjs"),
		`globalThis.__nsFarTipImports = (globalThis.__nsFarTipImports ?? 0) + 1;\nexport const z = 3;\n`
	);
	const members = [];
	for (let i = 0; i < 60; i++) {
		members.push(`export const obj${i} = { a: ${i}, b: "x${i}", c: [1, 2, 3], d: { e: ${i} } };`);
	}
	writeFileSync(
		path.join(BASE, "ns", "m.mjs"),
		[
			`import { self } from "@cldmv/slothlet/runtime";`,
			`globalThis.__ns1937Imports = (globalThis.__ns1937Imports ?? 0) + 1;`,
			...members,
			`export function who() {`,
			`\treturn typeof self.slothlet === "object" ? "self-ok" : "self-no";`,
			`}`
		].join("\n") + "\n"
	);
});

afterAll(() => {
	rmSync(TMP, { recursive: true, force: true });
});

/** How many times the fixture's module has been evaluated in this process. @returns {number} The count. */
function importsOf() {
	return globalThis.__ns1937Imports ?? 0;
}

/** Forget the evaluations before the row that asks about them. @returns {void} */
function forgetImports() {
	globalThis.__ns1937Imports = 0;
}

/** How many times a fixture file with its own counter has been evaluated in this process. @param {string} name - The counter's global name. @returns {number} The count. */
function importsNamed(name) {
	return globalThis[name] ?? 0;
}

const RUNTIMES = ["async", "live"];

describe.each(RUNTIMES)("a lazy reload imports the file once > $runtime", (runtime) => {
	let api;

	afterEach(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	it("reloading the file's path imports its file once", async () => {
		forgetImports();
		api = await slothlet({ base: BASE, mode: "lazy", runtime, silent: true });
		await api.ns.m;
		const before = importsOf();
		for (let round = 0; round < 10; round++) {
			await api.slothlet.api.reload("ns.m");
		}
		// The one import is the touch: a reload of the path imports the file no more than that.
		expect(importsOf() - before, "imports of ns/m.mjs across 10 reloads").toBe(0);
	});

	it("reloading the file's folder imports its file once", async () => {
		forgetImports();
		api = await slothlet({ base: BASE, mode: "lazy", runtime, silent: true });
		await api.ns.m;
		const before = importsOf();
		for (let round = 0; round < 10; round++) {
			await api.slothlet.api.reload("ns");
		}
		expect(importsOf() - before, "imports of ns/m.mjs across 10 reloads of the folder").toBe(0);
	});

	it("a write made before the reloads survives them", async () => {
		forgetImports();
		api = await slothlet({ base: BASE, mode: "lazy", runtime, silent: true });
		await api.ns.m;
		api.ns.m.planted = "x";
		for (let round = 0; round < 5; round++) {
			await api.slothlet.api.reload("ns.m");
		}
		await api.ns.m;
		expect(api.ns.m.planted).toBe("x");
	});
});

describe.each(RUNTIMES)("an eager reload re-imports the file, as it always has > $runtime", (runtime) => {
	let api;

	afterEach(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	it("rebuilding imports the file once per reload", async () => {
		forgetImports();
		api = await slothlet({ base: BASE, mode: "eager", runtime, silent: true });
		const before = importsOf();
		for (let round = 0; round < 3; round++) {
			await api.slothlet.api.reload("ns.m");
		}
		expect(importsOf() - before, "imports of ns/m.mjs across 3 eager rebuilds").toBe(3);
	});
});

// ── the kept writes: a reload re-loads only the nodes its kept writes sit on, and a read of a kept member answers as soon as the reload has ──

const KEPT_CONFIGS = ["eager", "lazy"].flatMap((mode) => RUNTIMES.map((runtime) => ({ mode, runtime, name: `${mode} / ${runtime}` })));
const LAZY_CONFIGS = RUNTIMES.map((runtime) => ({ runtime, name: runtime }));

describe.each(KEPT_CONFIGS)("a kept member answers as soon as the reload has > $name", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	it("a kept write at the root of a folder answers sync after a folder reload", async () => {
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		await api.ns;
		api.ns.planted = "root";
		await api.slothlet.api.reload("ns");
		expect(api.ns.planted).toBe("root");
	});

	it("a kept write two levels down answers after a folder reload", async () => {
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		await api.ns.deep.inner;
		api.ns.deep.inner.planted = 7;
		await api.slothlet.api.reload("ns");
		if (mode === "lazy") {
			// The reload loads nothing for the write (#1937): the chain below the reset folder reads as an unloaded
			// stand-in, and the kept write goes back when the node's first touch loads it.
			expect(api.ns.deep.inner.planted, "the member read before the load").not.toBe(7);
			await api.ns.deep.inner;
		}
		expect(api.ns.deep.inner.planted, "the kept member").toBe(7);
	});

	it("a kept delete answers after a file reload", async () => {
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		await api.ns.m;
		delete api.ns.m.obj0;
		await api.slothlet.api.reload("ns.m");
		if (mode === "lazy") {
			// The removal is held with the reset node (#1937): the member reads as the unloaded node's does — a
			// stand-in for the load — and is gone once the node has loaded and made it.
			expect(api.ns.m.obj0, "the member read before the load").not.toBe(undefined);
			await api.ns.m;
		}
		expect(api.ns.m.obj0, "the kept removal").toBe(undefined);
	});

	it("a kept definition answers after a file reload", async () => {
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		await api.ns.m;
		Object.defineProperty(api.ns.m, "later", { get: () => "kept-get", enumerable: true, configurable: true });
		await api.slothlet.api.reload("ns.m");
		if (mode === "lazy") {
			// The definition is held with the reset node (#1937): the member reads as the unloaded node's does, and
			// the kept accessor answers once the node's first touch has loaded it.
			expect(api.ns.m.later, "the member read before the load").not.toBe("kept-get");
			await api.ns.m;
		}
		expect(api.ns.m.later, "the kept definition").toBe("kept-get");
	});

	it("a kept write answers after a full reload", async () => {
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		await api.ns.deep.inner;
		api.ns.deep.inner.planted = 7;
		await api.slothlet.reload();
		if (mode === "lazy") {
			// The reload loads nothing for the write (#1937): the chain below the reset folder reads as an unloaded
			// stand-in, and the kept write goes back when the node's first touch loads it.
			expect(api.ns.deep.inner.planted, "the member read before the load").not.toBe(7);
			await api.ns.deep.inner;
		}
		expect(api.ns.deep.inner.planted, "the kept member").toBe(7);
	});

	it("a kept write at the root of a folder answers sync after a full reload", async () => {
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		await api.ns;
		api.ns.planted = "root";
		await api.slothlet.reload();
		expect(api.ns.planted).toBe("root");
	});

	it("a kept delete answers after a folder reload", async () => {
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		await api.ns.m;
		delete api.ns.m.obj0;
		await api.slothlet.api.reload("ns");
		if (mode === "lazy") {
			// The removal is held with the reset node (#1937): the member reads as the unloaded chain's does, and is
			// gone once the node has loaded and made it.
			expect(api.ns.m.obj0, "the member read before the load").not.toBe(undefined);
			await api.ns.m;
		}
		expect(api.ns.m.obj0, "the kept removal").toBe(undefined);
	});

	it("a kept definition answers after a folder reload", async () => {
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		await api.ns.m;
		Object.defineProperty(api.ns.m, "later", { get: () => "kept-get", enumerable: true, configurable: true });
		await api.slothlet.api.reload("ns");
		if (mode === "lazy") {
			// The definition is held with the reset node (#1937): the member reads as the unloaded chain's does, and
			// the kept accessor answers once the node's first touch has loaded it.
			expect(api.ns.m.later, "the member read before the load").not.toBe("kept-get");
			await api.ns.m;
		}
		expect(api.ns.m.later, "the kept definition").toBe("kept-get");
	});

	it("a kept delete answers after a full reload", async () => {
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		await api.ns.m;
		delete api.ns.m.obj0;
		await api.slothlet.reload();
		if (mode === "lazy") {
			// The removal is held with the reset node (#1937): the member reads as the unloaded chain's does, and is
			// gone once the node has loaded and made it.
			expect(api.ns.m.obj0, "the member read before the load").not.toBe(undefined);
			await api.ns.m;
		}
		expect(api.ns.m.obj0, "the kept removal").toBe(undefined);
	});

	it("a kept definition answers after a full reload", async () => {
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		await api.ns.m;
		Object.defineProperty(api.ns.m, "later", { get: () => "kept-get", enumerable: true, configurable: true });
		await api.slothlet.reload();
		if (mode === "lazy") {
			// The definition is held with the reset node (#1937): the member reads as the unloaded chain's does, and
			// the kept accessor answers once the node's first touch has loaded it.
			expect(api.ns.m.later, "the member read before the load").not.toBe("kept-get");
			await api.ns.m;
		}
		expect(api.ns.m.later, "the kept definition").toBe("kept-get");
	});
});

describe.each(LAZY_CONFIGS)("nodes without kept writes stay unloaded across a reload > lazy / $name", ({ runtime }) => {
	let api;

	afterEach(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	it("a kept write at the folder's root leaves a subfolder nothing was kept on unimported", async () => {
		api = await slothlet({ base: BASE, mode: "lazy", runtime, silent: true });
		await api.ns;
		await api.ns.far.tip;
		api.ns.planted = "root";
		const before = importsNamed("__nsFarTipImports");
		await api.slothlet.api.reload("ns");
		expect(api.ns.planted).toBe("root");
		expect(importsNamed("__nsFarTipImports"), "imports of ns/far/tip.mjs across the reload").toBe(before);
	});

	it("a kept write two levels down leaves a sibling folder nothing was kept on unimported", async () => {
		api = await slothlet({ base: BASE, mode: "lazy", runtime, silent: true });
		await api.ns.deep.inner;
		await api.ns.far.tip;
		api.ns.deep.inner.planted = 7;
		const before = importsNamed("__nsFarTipImports");
		await api.slothlet.api.reload("ns");
		// The reload loads nothing for the write (#1937): the chain reads as an unloaded stand-in until the node's
		// first touch loads it, which brings deep and inner in, and nothing beside them.
		expect(api.ns.deep.inner.planted, "the member read before the load").not.toBe(7);
		await api.ns.deep.inner;
		expect(api.ns.deep.inner.planted, "the kept member").toBe(7);
		expect(importsNamed("__nsFarTipImports"), "imports of ns/far/tip.mjs across the reload").toBe(before);
	});
});

describe.each(LAZY_CONFIGS)("the reload reads a root member no more than it did > lazy / $name", ({ runtime }) => {
	let api;

	afterEach(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	it("an accessor root member's getter runs twice across the reload", async () => {
		api = await slothlet({ base: BASE, mode: "lazy", runtime, silent: true });
		await api.ns;
		let runs = 0;
		Object.defineProperty(api, "acc", { get: () => (runs++, api.ns), enumerable: true, configurable: true });
		api.ns.planted = "root";
		await api.slothlet.api.reload("ns");
		expect(api.ns.planted).toBe("root");
		// The reload reads the member twice, as next does: once to take the tree's writes, once to put them back. It
		// loads nothing for the kept writes (#1937), and reads the root no more than that.
		expect(runs, "the accessor's getter runs across the reload").toBe(2);
	});
});

// ── a reload inside a run: it loads nothing, and answers what the run wrote the way next does ──

describe.each(LAZY_CONFIGS)("a reload inside a run loads nothing > lazy / $name", ({ runtime }) => {
	let api;

	afterEach(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	it.each(["full", "partial"])("a run that wrote nothing imports nothing across its reload ($isolation)", async (isolation) => {
		api = await slothlet({ base: BASE, mode: "lazy", runtime, silent: true });
		await api.slothlet.context.run(
			{},
			async () => {
				await api.ns.far.tip;
				await api.ns.deep.inner;
				const before = {
					m: importsOf(),
					inner: importsNamed("__nsDeepInnerImports"),
					aside: importsNamed("__nsDeepAsideImports"),
					tip: importsNamed("__nsFarTipImports")
				};
				await api.slothlet.api.reload("ns");
				// The reload keeps the nodes the run loaded as it keeps any state of the copy's, and no read of one
				// loads its node again for it: next imports nothing here either.
				expect(importsOf() - before.m, "imports of ns/m.mjs across the reload").toBe(0);
				expect(importsNamed("__nsDeepInnerImports") - before.inner, "imports of ns/deep/inner.mjs across the reload").toBe(0);
				expect(importsNamed("__nsDeepAsideImports") - before.aside, "imports of ns/deep/aside.mjs across the reload").toBe(0);
				expect(importsNamed("__nsFarTipImports") - before.tip, "imports of ns/far/tip.mjs across the reload").toBe(0);
				// Nothing became sync that was not: a member of the reloaded path reads as an unloaded stand-in, as
				// next answers it.
				expect(api.ns.far.tip.z, "ns.far.tip.z read sync right after the reload").not.toBe(3);
			},
			{ isolation }
		);
	});

	it("a write the run made answers once its node loads", async () => {
		api = await slothlet({ base: BASE, mode: "lazy", runtime, silent: true });
		await api.slothlet.context.run({}, async () => {
			await api.ns.deep.inner;
			const before = {
				m: importsOf(),
				inner: importsNamed("__nsDeepInnerImports"),
				aside: importsNamed("__nsDeepAsideImports"),
				tip: importsNamed("__nsFarTipImports")
			};
			api.ns.deep.planted = 7;
			await api.slothlet.api.reload("ns");
			// A reload inside a run loads nothing: the written member reads as an unloaded stand-in right after the
			// reload, as next answers it, and the reload itself imports nothing for the write.
			expect(api.ns.deep.planted, "the written member read sync right after the reload").not.toBe(7);
			expect(importsNamed("__nsDeepInnerImports") - before.inner, "imports of ns/deep/inner.mjs across the reload").toBe(0);
			expect(importsNamed("__nsDeepAsideImports") - before.aside, "imports of ns/deep/aside.mjs across the reload").toBe(0);
			expect(importsNamed("__nsFarTipImports") - before.tip, "imports of ns/far/tip.mjs across the reload").toBe(0);
			expect(importsOf() - before.m, "imports of ns/m.mjs across the reload").toBe(0);
			// The kept write survives the reload: the folder loads for the read and answers what the run wrote.
			await api.ns.deep;
			expect(api.ns.deep.planted, "the written member once its node loaded").toBe(7);
		});
	});

	it("a write the run made on the reloaded folder answers sync after the reload", async () => {
		api = await slothlet({ base: BASE, mode: "lazy", runtime, silent: true });
		await api.slothlet.context.run({}, async () => {
			await api.ns.deep.inner;
			api.ns.q = 2;
			await api.slothlet.api.reload("ns");
			// The reload keeps the run's write on the folder itself as next does: the custom properties the run
			// wrote are carried over the reset, so the member answers sync right after the reload has.
			expect(api.ns.q, "the run's write on the reloaded folder read sync right after the reload").toBe(2);
			await api.ns;
			expect(api.ns.q, "the run's write once the folder loaded").toBe(2);
		});
	});

	it("a nested run reads the outer run's write on the reloaded folder sync", async () => {
		api = await slothlet({ base: BASE, mode: "lazy", runtime, silent: true });
		await api.slothlet.context.run({}, async () => {
			await api.ns.deep.inner;
			api.ns.q = 1;
			await api.slothlet.context.run({}, async () => {
				await api.slothlet.api.reload("ns");
				// The nested run's reload keeps the outer run's write the way next does: it answers sync, before
				// and after the folder loads.
				expect(api.ns.q, "the outer run's write read sync in the nested run").toBe(1);
				await api.ns;
				expect(api.ns.q, "the outer run's write once the folder loaded").toBe(1);
			});
		});
	});

	it("a write the instance made survives the run's reload, answered once its node loads", async () => {
		api = await slothlet({ base: BASE, mode: "lazy", runtime, silent: true });
		await api.ns.deep.inner;
		api.ns.deep.planted = "root";
		await api.slothlet.context.run({}, async () => {
			await api.ns.deep;
			const before = {
				m: importsOf(),
				inner: importsNamed("__nsDeepInnerImports"),
				aside: importsNamed("__nsDeepAsideImports"),
				tip: importsNamed("__nsFarTipImports")
			};
			await api.slothlet.api.reload("ns");
			// The transcription the copy took of the instance's write is the copy's state, not a write the run
			// made: the reload loads nothing for it, as the no-write runs above.
			expect(importsOf() - before.m, "imports of ns/m.mjs across the reload").toBe(0);
			expect(importsNamed("__nsDeepInnerImports") - before.inner, "imports of ns/deep/inner.mjs across the reload").toBe(0);
			expect(importsNamed("__nsDeepAsideImports") - before.aside, "imports of ns/deep/aside.mjs across the reload").toBe(0);
			expect(importsNamed("__nsFarTipImports") - before.tip, "imports of ns/far/tip.mjs across the reload").toBe(0);
			// Nothing became sync that was not: the transcribed member reads as an unloaded stand-in until its
			// node loads.
			expect(api.ns.deep.planted, "the instance's write read sync right after the reload").not.toBe("root");
			await api.ns.deep;
			expect(api.ns.deep.planted, "the instance's write after its node loaded").toBe("root");
		});
	});

	it("a write the run made answers once its node loads when a sibling was loaded before the run", async () => {
		api = await slothlet({ base: BASE, mode: "lazy", runtime, silent: true });
		await api.ns.far.tip;
		const tipBefore = importsNamed("__nsFarTipImports");
		await api.slothlet.context.run({}, async () => {
			await api.ns.deep.inner;
			api.ns.deep.planted = 7;
			await api.slothlet.api.reload("ns");
			await api.ns.deep;
			expect(api.ns.deep.planted, "the written member after its node loaded").toBe(7);
			// Nothing became sync that was not: the sibling's member reads as an unloaded stand-in, whatever it had
			// loaded before the run started.
			expect(api.ns.far.tip.z, "ns.far.tip.z read sync right after the reload").not.toBe(3);
		});
		expect(importsNamed("__nsFarTipImports"), "imports of ns/far/tip.mjs across the run and its reload").toBe(tipBefore);
	});
});

// ── a file that fails to load fails its node, not the reload ──

const BROKEN_INNER = "export const x = ;\n";

describe.each(LAZY_CONFIGS)("a file that fails to load fails its node, not the reload > lazy / $name", ({ runtime }) => {
	let api;

	afterEach(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	it.each(["file", "folder"])(
		"a $target reload with a kept write on the broken path resolves, and the other kept paths answer on their first touch",
		async (target) => {
			api = await slothlet({ base: BASE, mode: "lazy", runtime, silent: true });
			await api.ns.deep.inner;
			await api.ns.far.tip;
			api.ns.deep.inner.planted = 7;
			api.ns.far.tip.marked = 11;
			writeFileSync(path.join(BASE, "ns", "deep", "inner.mjs"), BROKEN_INNER);
			try {
				let failure = null;
				try {
					await api.slothlet.api.reload(target === "file" ? "ns.deep.inner" : "ns");
				} catch (error) {
					failure = error;
				}
				expect(failure, "the reload resolves").toBe(null);
				// A kept write on a path the reload reset answers on the node's first touch, without the node loading
				// (#1937): the read of far.tip.planted replays the kept member. For the folder reload, far.tip was reset
				// with the tree, and the read is its first touch; a file reload resets only the broken node, so there the
				// row pins the path beside it was not disturbed. (A file beside the broken one in the same folder cannot
				// answer: a folder load brings its direct files in together, so the sibling fails with the broken file.)
				// The kept write on the other path answers on the node's first touch, without the node loading for the
				// reload (#1937): until then the chain reads as an unloaded stand-in.
				expect(api.ns.far.tip.marked, "the kept write read before the load").not.toBe(11);
				await api.ns.far.tip;
				expect(api.ns.far.tip.marked, "the kept write on the other path").toBe(11);
				// The broken path stays unloaded with its kept writes, as the reload left it, and the failure shows at its
				// first access, as it did before.
				let code = null;
				try {
					await api.ns.deep.inner;
				} catch (error) {
					code = error?.code ?? null;
				}
				expect(code, "the broken path's first access").toBe("MODULE_IMPORT_FAILED");
			} finally {
				writeFileSync(
					path.join(BASE, "ns", "deep", "inner.mjs"),
					`globalThis.__nsDeepInnerImports = (globalThis.__nsDeepInnerImports ?? 0) + 1;\nexport const x = 1;\n`
				);
			}
		}
	);
});

// ── the discarded generations: what a forced collection, a held reference or the file index says, in a forked child ──

const RESULT_MARK = "@@RELOAD-GENERATIONS-RESULT@@";

// The permission row's two reads: the rule denies `ns.other` to the module, and the closure and the timer the first
// generation handed out are answered 1 and PERMISSION_DENIED, in every mode, runtime and reload target. The row is
// a guard: it pins these outcomes so a reload cannot change what code an old generation handed out is allowed and
// denied.
const PERMS_ALLOWED = 1;
const PERMS_DENIED = "denied:PERMISSION_DENIED";

// What a member whose name the fresh file drops answers when someone holds it: its reads answer undefined in every
// mode, runtime and reload target — nothing is refused with the permission system off (#726) — and a reload must
// not change that. The row is a guard over that answer.
const HELD_GONE_ANSWER = "undefined";

// The children a row started that have not closed yet; each row ends with none of them left running.
const liveChildren = new Set();

afterEach(() => {
	for (const child of liveChildren) child.kill("SIGKILL");
	liveChildren.clear();
});

/**
 * Run the child fixture once and parse its result line. A child still running when its row ends (the row timed out)
 * is killed by the suite's `afterEach`.
 * @param {object} input - `{ mode, runtime, target, reloads, task, drop }`.
 * @returns {Promise<{result: object|null, status: number|null, stdout: string, stderr: string}>} The outcome.
 */
function runChild(input) {
	return new Promise((resolve, reject) => {
		const child = spawn(process.execPath, ["--conditions=slothlet-dev", "--expose-gc", CHILD, JSON.stringify(input)], {
			cwd: ROOT,
			env: { ...process.env, NODE_OPTIONS: "" }
		});
		liveChildren.add(child);
		let stdout = "";
		let stderr = "";
		child.stdout.on("data", (chunk) => (stdout += chunk));
		child.stderr.on("data", (chunk) => (stderr += chunk));
		child.on("error", reject);
		child.on("close", (status) => {
			liveChildren.delete(child);
			const line = stdout.split("\n").find((entry) => entry.startsWith(RESULT_MARK));
			let result;
			try {
				result = line ? JSON.parse(line.slice(RESULT_MARK.length)) : null;
			} catch {
				result = null;
			}
			resolve({ result, status, stdout, stderr });
		});
	});
}

/** The lazy configurations a discarded generation exists under. @returns {Array<{mode: string, runtime: string, target: string}>} The configs. */
function lazyConfigs() {
	return RUNTIMES.flatMap((runtime) => ["file", "folder"].map((target) => ({ mode: "lazy", runtime, target })));
}

/** Every mode, runtime and reload target the suite covers. @returns {Array<{mode: string, runtime: string, target: string}>} The configs. */
function allConfigs() {
	return ["eager", "lazy"].flatMap((mode) =>
		RUNTIMES.flatMap((runtime) => ["file", "folder"].map((target) => ({ mode, runtime, target })))
	);
}

/** Run the child and hand back its result, failing with the child's own output when it produced none.
 * @param {object} input - The child's arguments.
 * @param {string} what - What the row asked the child, for the failure message.
 * @returns {Promise<object>} The child's result.
 */
async function childResult(input, what) {
	const { result, status, stderr } = await runChild(input);
	if (!result) throw new Error(`child produced no result for ${what} (status ${status}):\n${stderr.slice(-4000)}`);
	return result;
}

describe("a generation nobody holds is collected (#1937)", () => {
	it.each(lazyConfigs())(
		"the first generation's members are gone after the reloads, $mode / $runtime / $target",
		async ({ mode, runtime, target }) => {
			const result = await childResult({ mode, runtime, target, reloads: 5, task: "collect" }, "the first generation's members");
			expect(result.cleared, `first generation's members (${mode}/${runtime}/${target})`).toEqual([true, true, true, true]);
		}
	);
});

describe("calls through unloaded stand-ins don't keep their nodes (#1937)", () => {
	it.each(lazyConfigs())(
		"every call's member but the last call's is gone, $mode / $runtime / $target",
		async ({ mode, runtime, target }) => {
			const result = await childResult({ mode, runtime, target, reloads: 5, task: "calls" }, "the calls' members");
			expect(result.cleared.slice(0, -1), `the calls before the last (${mode}/${runtime}/${target})`).toEqual([true, true, true, true]);
			expect(result.cleared[result.cleared.length - 1], `the last call's member is the live one (${mode}/${runtime}/${target})`).toBe(
				false
			);
		}
	);
});

describe("a held old node still answers, self included (keep-gone guard, #726)", () => {
	it.each(allConfigs())(
		"what the first generation handed out answers what the live tree answers, $mode / $runtime / $target",
		async ({ mode, runtime, target }) => {
			const result = await childResult({ mode, runtime, target, reloads: 5, task: "held" }, "the held answers");
			expect(result.heldMember, `held member (${mode}/${runtime}/${target})`).toBe("2");
			expect(result.heldClosure, `held closure (${mode}/${runtime}/${target})`).toBe("2");
			expect(result.timerAnswer, `armed timer (${mode}/${runtime}/${target})`).toBe("3");
			expect(result.liveO2, `live member (${mode}/${runtime}/${target})`).toBe("2");
			expect(result.liveO3, `live member (${mode}/${runtime}/${target})`).toBe("3");
		}
	);
});

describe("a held member the fresh file drops keeps answering undefined (keep-gone guard, #726)", () => {
	it.each(allConfigs())("the removed member answers undefined, $mode / $runtime / $target", async ({ mode, runtime, target }) => {
		const result = await childResult({ mode, runtime, target, reloads: 5, task: "held", drop: true }, "the removed member's answer");
		expect(result.heldGone, `removed member (${mode}/${runtime}/${target})`).toBe(HELD_GONE_ANSWER);
	});
});

// Enough rounds that a reload which leaves an entry behind each time grows the index well past the bound, few enough
// that every row finishes inside the runner's timeout and fails on its assertion when it doesn't hold.
const INDEX_RELOADS = 20;

describe("the file's index stays bounded across repeated reloads (#1937)", () => {
	it.each(allConfigs())(
		"the entry count at the file returns to its first-round bound, $mode / $runtime / $target",
		async ({ mode, runtime, target }) => {
			const result = await childResult({ mode, runtime, target, reloads: INDEX_RELOADS, task: "index" }, "the index count");
			expect(result.indexExcess, `index growth past the first round's count (${mode}/${runtime}/${target})`).toBeLessThanOrEqual(2);
		}
	);
});

describe("code an old generation handed out, with permissions on (guard)", () => {
	it.each(allConfigs())(
		"the closure and the timer the first generation handed out are allowed and denied by the rules, $mode / $runtime / $target",
		async ({ mode, runtime, target }) => {
			const result = await childResult({ mode, runtime, target, reloads: 3, task: "perms" }, "the permission outcomes");
			expect(result.allowed, `allowed read (${mode}/${runtime}/${target})`).toBe(PERMS_ALLOWED);
			expect(result.denied, `denied read (${mode}/${runtime}/${target})`).toBe(PERMS_DENIED);
			expect(result.timerAllowed, `armed timer's allowed read (${mode}/${runtime}/${target})`).toBe(PERMS_ALLOWED);
			expect(result.timerDenied, `armed timer's denied read (${mode}/${runtime}/${target})`).toBe(PERMS_DENIED);
		}
	);
});
