/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/live-load-real-reload.test.vitest.mjs
 *	@Date: 2026-12-18T00:00:00-08:00 (1797580800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T00:00:00-08:00 (1797580800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Of two loads of one file pending across a real reload, each copy's top level is told to its own load.
 *
 * @description
 * Fixture `api_test_live_load_real_reload`: `base/mod/a.mjs` statically imports `lib/gate.mjs`, which waits on a promise the
 * test releases. A module is mounted, and a reload starts while the mount's load waits on the helper, so both loads of
 * `a.mjs` (the first and the reload's, each imported from a URL of its own) are pending together. Once the promise is
 * released the top level of each copy runs synchronously and asks which load it is part of: each copy is told to the
 * load that imported it, and the two loads are told apart.
 *
 * @module tests/vitests/suites/context/live-load-real-reload
 */
import { describe, it, expect } from "vitest";
import path from "node:path";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";
import { resolveWrapper } from "#handlers/unified-wrapper";

const FIXTURE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../api_tests/api_test_live_load_real_reload");

describe("two copies of a file across a full reload", () => {
	it("two copies of a file across a full reload are told apart by instance", async () => {
		const api = await slothlet({ base: path.join(FIXTURE, "base"), mode: "eager", runtime: "live", silent: true });
		const manager = resolveWrapper(api.root.ping).____slothlet.contextManager;
		const pending = new Set();
		const started = [];
		// Each load answers for the registration its file's top level makes through its record, so the loads asked are the ones told.
		const asked = [];
		const watch = (loading) => {
			const record = loading.record;
			loading.record = function (...args) {
				if (asked[asked.length - 1] !== loading) asked.push(loading);
				return Reflect.apply(record, this, args);
			};
		};
		const original = manager.runModuleLoad;
		manager.runModuleLoad = function (loading, fn) {
			pending.add(loading);
			started.push(loading);
			if (started.filter((one) => one.filePath.endsWith("a.mjs")).length === 2) bothStarted();
			watch(loading);
			const result = Reflect.apply(original, this, [loading, fn]);
			const done = () => pending.delete(loading);
			result?.then?.(done, done);
			return result;
		};
		let bothStarted;
		const both = new Promise((resolve) => {
			bothStarted = resolve;
		});
		let release;
		globalThis.__liveLoadRealReloadGate = new Promise((resolve) => {
			release = resolve;
		});
		try {
			// The first load is held on the helper; the reload makes a second load of the file, held on it too.
			const added = api.slothlet.api.add("mod", path.join(FIXTURE, "base", "mod"));
			const reloaded = api.slothlet.reload();
			await both;
			release();
			await Promise.allSettled([added, reloaded]);
			// The file's loads, in the order they started. The base mount also loads a.mjs, which is why there are three loads:
			// the base mount's, the added module's, and the reload's.
			const loadsOfFile = started.filter((loading) => loading.filePath.endsWith("a.mjs"));
			expect(loadsOfFile).toHaveLength(3);
			// Each copy's top level is told to the load its own import was made by, and the two are told apart.
			expect(asked.filter((loading) => loadsOfFile.includes(loading))).toEqual(loadsOfFile);
		} finally {
			delete globalThis.__liveLoadRealReloadGate;
			await api.shutdown();
		}
	});
});
