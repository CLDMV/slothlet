/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-host-front-permissions.test.vitest.mjs
 *	@Date: 2026-12-02T00:00:00-08:00 (1796198400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-02T03:58:36-08:00 (1796212716)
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
const RUN_MODULE = path.resolve("api_tests/api_test_run_front_permissions/run_module");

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

		// A front over a path only the run's tree holds (a module the run mounted): its holder is found in the tree the
		// access reads, so the module is decided as the uncached walk decides it — refused, as the rules say — and the
		// host's own use is allowed. Before the fix the holder was looked up in the instance's tree only, which holds
		// no node there, so the access was allowed unread.
		it("a front over a path only the run's tree has is decided as the uncached walk decides it", async () => {
			const api = await slothlet({
				base: BASE,
				mode,
				runtime,
				silent: true,
				scope: { isolation },
				permissions: { mode: "on", rules: [{ caller: "user.**", target: "ex.**", effect: "deny" }] }
			});
			opened.push(api);
			const inside = await inOwnTree(api, async () => {
				await api.slothlet.api.add("ex", RUN_MODULE, { id: "ex" });
				const front = api.ex.em.map;
				const hostRead = front.has("a");
				const moduleRead = api.user.useHanded(front, "a");
				const moduleWrite = api.user.setHanded(front, "k");
				const hostAfter = front.has("a");
				return { hostRead, moduleRead, moduleWrite, hostAfter };
			});
			expect(inside).toEqual({
				hostRead: true,
				moduleRead: "THREW PERMISSION_DENIED",
				moduleWrite: "THREW PERMISSION_DENIED",
				hostAfter: true
			});
		});

		// A rule added inside the run decides the front's later accesses: the verdict is never kept past a rule change,
		// and a rule the run adds lands in the run's own copy of the rules.
		it("a rule added inside the run decides the front's later accesses", async () => {
			const api = await slothlet({ base: BASE, mode, runtime, silent: true, scope: { isolation }, permissions: { mode: "on" } });
			opened.push(api);
			const inside = await inOwnTree(api, () => {
				const front = api.data.map;
				const hostRead = front.has("a");
				const before = api.user.useHanded(front, "a");
				api.slothlet.permissions.rules.add({ caller: "user.**", target: "data.**", effect: "deny" });
				const after = api.user.useHanded(front, "a");
				return { hostRead, before, after };
			});
			expect(inside).toEqual({ hostRead: true, before: "true", after: "THREW PERMISSION_DENIED" });
		});

		// A caller under a ceiling — code it supplied to another call (#597) — is decided every time: the verdict the
		// memo keeps for the caller's wrapper was made by a read the wrapper made as its own, and the ceiling's call
		// has to allow the read as well. Before the fix, the verdict the module's own read primed let the read it
		// supplied through a rule that denies the ceiling's module the path — the denial never fired at all.
		it("a read the ceiling's module denies is refused a front the same caller's own read primed", async () => {
			const api = await slothlet({
				base: BASE,
				mode,
				runtime,
				silent: true,
				scope: { isolation },
				permissions: { mode: "on", rules: [{ caller: "user2.**", target: "data.**", effect: "deny" }] }
			});
			opened.push(api);
			const kept = await inOwnTree(api, () => {
				const front = api.data.map;
				front.has("x");
				return front;
			});
			// Cold: `user2` is denied `data.**`, and the read `user` supplies runs under its call as the ceiling.
			const cold = await api.user.readVia(kept, "a");
			expect(cold).toBe("THREW PERMISSION_DENIED");
			// Warm: the same caller, the same rules — the verdict its own read primed does not answer for the read it
			// supplied under the ceiling.
			const warm = await api.user.readVia(kept, "a");
			expect(warm).toBe("THREW PERMISSION_DENIED");
		});
	}
);
