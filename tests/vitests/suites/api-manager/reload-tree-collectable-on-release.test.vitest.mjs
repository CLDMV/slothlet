/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/api-manager/reload-tree-collectable-on-release.test.vitest.mjs
 *	@Date: 2026-12-08T00:00:00-08:00 (1796716800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-08T22:09:29-08:00 (1796796569)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A tree wrapper collects once nothing references the instance (#1236).
 *
 * @description
 * This suite runs under the vite plugin (see `.configs/vitest.config.mjs`), so the leaves load through the plugin's
 * module graph, as a consumer's do. A reload rebuilds a module's tree and reuses the wrappers the tree holds (the
 * same wrapper answers `resolveWrapper(api.math.add)` before and after every reload — nothing is replaced), so the
 * question a reload leaves behind is not "is the old wrapper reachable" but "does anything outlive the instance":
 * when the last reference to the instance is gone, the tree's wrappers must collect — after a shutdown, too.
 *
 * The row takes the weak reference inside the scope that holds the instance and returns it, so no frame of the test
 * outlives the release: a local in the row itself, or an instance held by the test's own frame context, would keep
 * the tree alive and the collection could never answer.
 *
 * The row needs a forced collection, so it runs only where the pool gives `--expose-gc` (`NODE_OPTIONS=--expose-gc`
 * in the pod or CI run that wants it) and is skipped elsewhere — a heap-snapshot stand-in without a forced
 * collection would assert on whatever the engine happened to collect, which proves nothing.
 *
 * @module tests/vitests/suites/api-manager/reload-tree-collectable-on-release
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import { describe, it, expect } from "vitest";
import path from "node:path";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";
import { resolveWrapper } from "#handlers/unified-wrapper";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../api_tests/api_test_leaf_registry_reload");

describe("the reload's tree wrappers outlive nothing (#1236)", () => {
	it("a tree wrapper collects once the instance is released, shutdown included", async ({ skip }) => {
		if (typeof globalThis.gc !== "function") {
			skip(true, "needs --expose-gc (NODE_OPTIONS=--expose-gc) to force the collection");
			return;
		}
		// The weak reference is taken in a scope that also holds the instance and returned, so no frame of this
		// test holds the instance past the return: the tree's wrappers are then reachable from nothing.
		const reference = await (async () => {
			const api = await slothlet({
				base: ROOT,
				mode: "eager",
				runtime: "live",
				silent: true,
				permissions: {
					policy: "allow",
					// A module's own load is code the module runs: opened to every caller, as the permission suites
					// with live loads do.
					rules: [{ caller: "**", target: "capability:code", effect: "allow" }]
				}
			});
			const ref = new WeakRef(resolveWrapper(api.math.add));
			// The reloads a consumer does are part of the state the release has to answer for: 20 rounds, with the
			// finalizer and weak-cell jobs the reloads schedule given a macrotask to run in and the collection
			// forced, as a snapshot-reading consumer would.
			for (let round = 0; round < 20; round++) {
				await api.slothlet.api.reload("math");
				await new Promise((resolve) => setImmediate(resolve));
				globalThis.gc();
				globalThis.gc();
			}
			// The wrapper is the tree's own (a reload reuses it), so it is alive while the instance is.
			expect(ref.deref()).toBeTruthy();
			await api.shutdown();
			return ref;
		})();
		// The finalizer and weak-cell jobs the shutdown scheduled get a macrotask to run in, then the collection
		// is forced: the tree's wrappers must be gone.
		await new Promise((resolve) => setImmediate(resolve));
		globalThis.gc();
		globalThis.gc();
		expect(reference.deref()).toBeUndefined();
	});
});
