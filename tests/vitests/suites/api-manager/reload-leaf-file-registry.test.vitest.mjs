/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/api-manager/reload-leaf-file-registry.test.vitest.mjs
 *	@Date: 2026-12-08T00:00:00-08:00 (1796716800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-08T19:49:53-08:00 (1796788193)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The file registry a reload leaves behind (#1236).
 *
 * @description
 * Every reload rebuilds the module's tree, and the rebuilt wrappers are indexed at their files (see
 * `registerLeafFile`). The wrappers the reload does not keep stay indexed until a collection clears their
 * references, so each reload costs the next query at the file one more pass entry — the file's registry grows
 * by the reload with no bound but the process's collections. A reload or a remove that takes a wrapper off
 * the tree drops the wrapper's references from the index at that point (see `releaseLeafFileRefs`), and the
 * file's registry stays bounded by the wrappers the tree holds now.
 *
 * The count each row reads is the references the index holds at one leaf file (see
 * `leafFileRegistryCount`): the pass `runtime_leavesAtFile` makes over them for a query at the file.
 * Permissions are on in every row (`policy: "allow"`): with the permission system off, a removed node keeps
 * answering as plain JavaScript does (#726), so its references stay indexed by design — the growth those
 * rows would show is the keep-gone rule, not the leak.
 *
 * This suite runs under the vite plugin (see `.configs/vitest.config.mjs`), so the leaves here load through
 * the plugin's module graph, as a consumer's reload does under vitest.
 *
 * @module tests/vitests/suites/api-manager/reload-leaf-file-registry
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import { describe, it, expect, afterEach } from "vitest";
import path from "node:path";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";
import { resolveWrapper } from "#handlers/unified-wrapper";
import { leafFileRegistryCount } from "#handlers/frame-placement";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../../../../api_tests/api_test_leaf_registry_reload");
const ADD_FILE = path.join(ROOT, "math", "add.mjs");
const RELOADS = 20;

/**
 * The instance behind the api.
 * @param {object} api - The api proxy.
 * @returns {object} The Slothlet instance.
 */
function instanceOf(api) {
	const wrapper = resolveWrapper(api.math);
	if (!wrapper) throw new Error("resolveWrapper(api.math) returned null");
	return wrapper.____slothlet;
}

describe("the file registry across reloads (#1236)", () => {
	let api;

	afterEach(async () => {
		if (api?.shutdown) await api.shutdown();
		api = null;
	});

	/**
	 * Reload the fixture's module RELOADS times, reading the leaf file's registry count each round. A lazy
	 * round reads the leaves after the reload, so the reload's fresh nodes are built and indexed as a
	 * consumer's are.
	 * @param {"eager"|"lazy"} mode - The instance mode.
	 * @param {"async"|"live"} runtime - The runtime the instance runs under.
	 * @returns {{counts: number[], ms: number}} The count after each reload, and the reloads' wall time.
	 */
	async function countsAcrossReloads(mode, runtime) {
		api = await slothlet({
			base: ROOT,
			mode,
			runtime,
			silent: true,
			permissions: {
				policy: "allow",
				// A module's own load is code the module runs: opened to every caller, as the permission suites
				// with live loads do.
				rules: [{ caller: "**", target: "capability:code", effect: "allow" }]
			}
		});
		const sl = instanceOf(api);
		// The first round is the tree the instance built itself; a lazy tree has to read its leaves to build
		// them, an eager tree has them already.
		await api.math.add(1, 2);
		await api.math.mul(2, 3);
		const counts = [leafFileRegistryCount(sl, ADD_FILE)];
		const start = performance.now();
		for (let round = 0; round < RELOADS; round++) {
			await api.slothlet.api.reload("math");
			if (mode === "lazy") {
				await api.math.add(1, 2);
				await api.math.mul(2, 3);
			}
			counts.push(leafFileRegistryCount(sl, ADD_FILE));
		}
		const ms = performance.now() - start;
		// The row's raw cost, for the reload-time record (#1236): the same 20 rounds measured on the base for
		// before, here for after.
		console.log(`REGISTRY1236 ${mode}/${runtime}: 20 reloads ${ms.toFixed(1)} ms counts=[${counts.join(",")}]`);
		return { counts, ms };
	}

	it.each([
		["eager", "async"],
		["eager", "live"],
		["lazy", "async"],
		["lazy", "live"]
	])("reloading %s mode under the %s runtime leaves the leaf file's registry bounded", async (mode, runtime) => {
		const { counts } = await countsAcrossReloads(mode, runtime);
		// The first round sets the tree the reload keeps; every round after it leaves at most one more
		// reference (a node built but not yet taken, whose reference goes with the round that replaces it).
		// Before the drop, each reload indexed its rebuilt wrappers and left them: the count climbed by the
		// reload, past the nodes the tree holds.
		const afterFirst = counts[0];
		for (let round = 1; round < counts.length; round++) {
			expect(counts[round], `reload ${round} of ${mode}/${runtime}`).toBeLessThanOrEqual(afterFirst + 1);
		}
	});
});
