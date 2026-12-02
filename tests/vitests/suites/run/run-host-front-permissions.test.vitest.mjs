/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-host-front-permissions.test.vitest.mjs
 *	@Date: 2026-12-02T00:00:00-08:00 (1796198400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-02T00:58:55-08:00 (1796201935)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Whether module code may use a front the host handed it, with the permission system on (#981).
 * @description
 * A rule denies `user.**` the `data.**` subtree. The host reads `api.data.map` in a run that has a tree of its own —
 * a front over the run's copy — and hands it to `api.user`, whose code calls `has` and `set` on it. The front's
 * answers are read from its place's cache, which a host read primes: before the fix, a module call on a front the
 * host had read first in the same epoch was allowed, and one on a front it had not was refused, so the verdict
 * depended on whether the host had touched the front first, not on the rules.
 *
 * The rule is that a cache hit never skips a permission check: every access through a front is decided for the code
 * making it, as the uncached walk decided it, so module code refused `data.**` is refused a front over it whichever
 * read came first, and the host's own use is allowed. The answers are the same in both orders, in the run and after
 * it, and module code's writes are refused as its reads are.
 *
 * The plain-JS twin is that a `Map` handed to a function is used freely: the denial is the rules' doing, and the pin
 * is that it does not move with cache state.
 *
 * Fixture: `api_tests/api_test_run_front_permissions`, and `api_test_run_write_copies_extra` as the module the run
 * mounts.
 * @module tests/vitests/suites/run/run-host-front-permissions
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const BASE = path.resolve("api_tests/api_test_run_front_permissions/api");
const EXTRA = path.resolve("api_tests/api_test_run_write_copies_extra/api");

const CONFIGS = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) => ["full", "partial"].map((isolation) => ({ mode, runtime, isolation })))
);

describe.each(CONFIGS)(
	"a front the host hands to module code, with the permission system on ($mode, $runtime, $isolation isolation)",
	({ mode, runtime, isolation }) => {
		const opened = [];

		afterEach(async () => {
			for (const api of opened.splice(0)) await api.slothlet.shutdown();
		});

		/**
		 * Load the fixture with a rule that denies `user.**` the `data.**` subtree.
		 * @returns {Promise<object>} The api.
		 */
		async function load() {
			const api = await slothlet({
				base: BASE,
				mode,
				runtime,
				silent: true,
				scope: { isolation },
				permissions: { mode: "on", rules: [{ caller: "user.**", target: "data.**", effect: "deny" }] }
			});
			opened.push(api);
			return api;
		}

		let mounts = 0;
		/**
		 * Run `fn` after the host mounts a module, so the run has a tree of its own.
		 * @param {object} api - The api.
		 * @param {function(): *} fn - What runs after the mount.
		 * @returns {Promise<*>} What `fn` answered.
		 */
		function inOwnTree(api, fn) {
			return api.slothlet.context.run({}, async () => {
				const id = "extra" + mounts++;
				await api.slothlet.api.add(id, EXTRA, { id });
				return fn();
			});
		}

		it("module code is refused it whichever read came first, and the host is allowed", async () => {
			const api = await load();
			const inside = await inOwnTree(api, () => {
				const front = api.data.map;
				// The host's read primes the front's cache, and the host's own use is allowed.
				const hostRead = front.has("a");
				const moduleRead = api.user.useHanded(front, "a");
				const moduleWrite = api.user.setHanded(front, "m");
				const hostAfter = front.has("a");
				return { hostRead, moduleRead, moduleWrite, hostAfter };
			});
			expect(inside).toEqual({
				hostRead: true,
				moduleRead: "THREW PERMISSION_DENIED",
				moduleWrite: "THREW PERMISSION_DENIED",
				hostAfter: true
			});
			// The module's refused write left the instance as it was.
			expect([...api.data.map.keys()]).toEqual(["a"]);
		});

		it("module code is refused it when it reads the front first", async () => {
			const api = await load();
			const inside = await inOwnTree(api, () => {
				const front = api.data.map;
				const moduleRead = api.user.useHanded(front, "a");
				const moduleWrite = api.user.setHanded(front, "m");
				const hostRead = front.has("a");
				const moduleReadAgain = api.user.useHanded(front, "a");
				return { moduleRead, moduleWrite, hostRead, moduleReadAgain };
			});
			expect(inside).toEqual({
				moduleRead: "THREW PERMISSION_DENIED",
				moduleWrite: "THREW PERMISSION_DENIED",
				hostRead: true,
				moduleReadAgain: "THREW PERMISSION_DENIED"
			});
		});

		it("a front kept past its run answers the same way", async () => {
			const api = await load();
			const kept = await inOwnTree(api, () => api.data.map);
			const outside = {
				hostRead: kept.has("a"),
				moduleRead: api.user.useHanded(kept, "a"),
				moduleWrite: api.user.setHanded(kept, "m"),
				hostAfter: kept.has("a")
			};
			expect(outside).toEqual({
				hostRead: true,
				moduleRead: "THREW PERMISSION_DENIED",
				moduleWrite: "THREW PERMISSION_DENIED",
				hostAfter: true
			});
			expect([...api.data.map.keys()]).toEqual(["a"]);
		});
	}
);
