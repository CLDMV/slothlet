/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lifecycle/reload-releases-replaced-tree.test.vitest.mjs
 *	@Date: 2026-12-06T00:00:00-08:00 (1796544000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-06T18:31:45-08:00 (1796610705)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A reload releases what it replaces (#1041). The check that decides is the liveness one: in a child
 * process (`--expose-gc`, the dev condition) a fresh instance is reloaded 40 times in each of the four configs
 * (eager/lazy × module/full), the moment each reload is done the walk takes every wrapper the round's tree holds as
 * a WeakRef of its raw node, and after a forced collection no wrapper a round before the last held may still be
 * alive unless the last round's tree holds it too (a reload that keeps a wrapper by reusing it still answers
 * through it). A reload that keeps what it replaces keeps the wrappers of every round before the last — on the base
 * branch 2–14 of them per round are still alive here (measured: 2/round eager and 3/round lazy on a module reload,
 * 14/round eager and 4/round lazy on a full reload), and the retainer paths are a replaced wrapper's module-object
 * records (keyed by objects Node's ESM loader keeps for the process), the per-instance leaf-function map, and the
 * module-object records of children an adoption displaces — together they held every generation's tree for the
 * instance's whole life.
 *
 * The slope runs as a second, looser check on the same fixture: the instance is reloaded 150 times, the heap
 * sampled with a forced collection every 10 reloads, and the least-squares slope over the second half of the
 * samples must stay under a ceiling set well above what the fixed branch measures — sampling noise around a forced
 * collection moves the slope by more than a small leak does, so the ceiling is not where the check bites. Measured
 * on this fixture after the fix (Node 26.14): ≈ 48–58 KB/reload (module reload), ≈ 60–70 KB/reload (full reload);
 * on the base branch ≈ 82 KB/reload (eager, module reload) and ≈ 190–226 KB/reload (the rest).
 *
 * Node's own share, measured first: re-importing the leaf files per reload costs Node-side records the process
 * keeps (docs/LIFECYCLE.md:266 documents the ~0.8 MB per instance; per reload it is the re-imported module
 * records). On Node 26.14, `--expose-gc`, heap snapshots taken 100 reloads apart on this very fixture (eager,
 * module reload): per reload, 4 × SourceTextModule (59.4 KB self size), 4 × ModuleWrap (50.0 KB native + 34.4 KB
 * object), 4 × ModuleJob (46.9 KB), 4 × the code object with host-defined options (34.4 KB) and 4 × PrototypeInfo
 * (31.3 KB) — together ≈ 2.6 KB/reload.
 * @module tests/vitests/suites/lifecycle/reload-releases-replaced-tree
 */

import { describe, it, expect } from "vitest";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";

const PROBE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../api_tests/api_test_reload_release/reload-slope.mjs");
const FIXTURE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../api_tests/api_test_reload_release/proxy-data");

// A quarter again the worst slope the fixed branch measures (~70 KB/reload, eager, full reload). The liveness
// check above is the assertion that decides; this only catches a leak the liveness pass somehow missed.
const SLOPE_CEILING_KB = 100;

// The key-trap counts a reload runs on plain next (measured there, on the reload without the release walk): a
// module reload re-indexes the module's own object and runs the counted Proxy's ownKeys twice more and its
// getOwnPropertyDescriptor ten more; a full reload does the same for the rebuilt tree plus the replayed write —
// three more key reads, sixteen more descriptor reads.
const MODULE_RELOAD_OWN_KEYS = 2;
const MODULE_RELOAD_DESCRIPTORS = 10;
const FULL_RELOAD_OWN_KEYS = 3;
const FULL_RELOAD_DESCRIPTORS = 16;

describe("a reload releases what it replaced", () => {
	for (const mode of ["eager", "lazy"]) {
		for (const kind of ["module", "full"]) {
			it(`${mode}, ${kind} reload`, () => {
				const run = spawnSync(process.execPath, ["--expose-gc", "--conditions=slothlet-dev", PROBE, mode, kind, "150", "40"], {
					encoding: "utf8",
					timeout: 120_000
				});
				expect(run.stderr).toBe("");
				const result = JSON.parse(run.stdout.trim());
				expect(result.mode).toBe(mode);
				expect(result.kind).toBe(kind);
				expect(
					result.aliveOld,
					`wrappers from rounds before ${result.livenessRounds} still alive after the reloads (the last round's tree holds none of them): ${JSON.stringify(result.survivors)}`
				).toBe(0);
				expect(
					result.slopeKB,
					`heap slope ${result.slopeKB} KB/reload over the second half (samples ${JSON.stringify(result.samples)})`
				).toBeLessThanOrEqual(SLOPE_CEILING_KB);
			}, 150_000);
		}
	}
});

describe("a reload does not step through the data a wrapper holds", () => {
	it("a user Proxy's key traps see no more of a module reload and a full reload than the reload itself runs", async () => {
		const counts = (globalThis.__s1041ProxyTraps = { ownKeys: 0, descriptor: 0 });
		const api = await slothlet({ base: path.join(FIXTURE, "base"), runtime: "async", silent: true });
		try {
			await api.slothlet.api.add("holder", path.join(FIXTURE, "holder"), { id: "holder" });
			await api.holder.deep.proxy.hold();
			typeof api.holder.deep.proxy.data;
			const afterLoad = { ...counts };
			await api.slothlet.api.reload("holder");
			typeof api.holder.deep.proxy.data;
			const afterModule = { ...counts };
			await api.slothlet.reload();
			typeof api.holder.deep.proxy.data;
			// The release walk adds nothing to what the reload itself runs: it steps through wrappers, and the data a
			// wrapper holds — here the Proxy a runtime write left raw on the node — is not its business.
			expect(counts.ownKeys - afterLoad.ownKeys).toBeLessThanOrEqual(MODULE_RELOAD_OWN_KEYS + FULL_RELOAD_OWN_KEYS);
			expect(counts.descriptor - afterLoad.descriptor).toBeLessThanOrEqual(MODULE_RELOAD_DESCRIPTORS + FULL_RELOAD_DESCRIPTORS);
			expect(afterModule.ownKeys - afterLoad.ownKeys).toBeLessThanOrEqual(MODULE_RELOAD_OWN_KEYS);
			expect(afterModule.descriptor - afterLoad.descriptor).toBeLessThanOrEqual(MODULE_RELOAD_DESCRIPTORS);
		} finally {
			await api.slothlet.shutdown();
		}
	});
});
