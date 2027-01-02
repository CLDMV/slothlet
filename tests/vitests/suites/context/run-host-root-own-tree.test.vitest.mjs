/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-host-root-own-tree.test.vitest.mjs
 *	@Date: 2026-11-30T20:46:55-08:00 (1796100415)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:44:09-08:00 (1798825449)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview The host's changes to the api root itself in a run that has a tree of its own reach the instance, as
 * they do in a run without one (#1111).
 * @description
 * Inside a run, `api` is the instance's api: what the host changes through it reaches the instance, by the host's
 * choice. Once the run has a tree of its own (an `api.slothlet.api.add()` in the run), a prototype the host gives the
 * root is the instance's root's prototype, and closing the root closes the instance's root. Reading a member the root
 * inherits in such a run leaves the instance's root as it was. An object root and a function root, eager and lazy,
 * async and live.
 *
 * Fixture: `api_tests/api_test_api_root_integrity` (`objroot`, `fnroot`), and `api_test_run_write_copies_extra` as the
 * module the run mounts.
 * @module tests/vitests/suites/context/run-host-root-own-tree
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { TEST_DIRS } from "../../setup/vitest-helper.mjs";

const ROOTS = path.resolve(TEST_DIRS.API_TEST_SELF_WRITE_REACH, "..", "api_test_api_root_integrity");
const EXTRA = path.resolve(TEST_DIRS.API_TEST_SELF_WRITE_REACH, "..", "api_test_run_write_copies_extra", "api");

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

let api;
afterEach(async () => {
	api = await shutdownTestApi(api);
});

/**
 * Run `fn` in a run that first mounts a module, so it has a tree of its own.
 * @param {function(): *} fn - The host code to run there.
 * @returns {Promise<*>} What it returned.
 */
function inOwnTree(fn) {
	return api.slothlet.context.run({}, async () => {
		await api.slothlet.api.add("extra", EXTRA, { id: "extra" });
		return fn();
	});
}

describe.each(CONFIGS)("the host's changes to the root in a run with a tree of its own ($mode, $runtime)", ({ mode, runtime }) => {
	describe.each([
		["an object root", "objroot"],
		["a function root", "fnroot"]
	])("%s", (_label, root) => {
		/**
		 * Load the root fixture.
		 * @returns {Promise<object>} The api.
		 */
		async function load() {
			api = await slothlet({ api: { mutations: { freeze: true } }, base: path.join(ROOTS, root), mode, runtime, silent: true });
			return api;
		}

		it("a prototype the host gives the root reaches the instance's root", async () => {
			await load();
			const proto = { inherited: 5 };
			const seen = await inOwnTree(() => {
				const given = Reflect.setPrototypeOf(api, proto);
				return [given, Object.getPrototypeOf(api) === proto, api.inherited, "inherited" in api];
			});
			expect(seen).toEqual([true, true, 5, true]);
			expect(Object.getPrototypeOf(api)).toBe(proto);
			expect(api.inherited).toBe(5);
			expect("inherited" in api).toBe(true);
		});

		it("closing the root closes the instance's root", async () => {
			await load();
			const seen = await inOwnTree(() => [Reflect.preventExtensions(api), Object.isExtensible(api)]);
			expect(seen).toEqual([true, false]);
			expect(Object.isExtensible(api)).toBe(false);
			expect(Reflect.set(api, "hostMember", 1)).toBe(false);
			expect("hostMember" in api).toBe(false);
		});

		it("reading a member the root inherits leaves the instance's root's prototype as it was", async () => {
			await load();
			const proto = { inherited: 5 };
			Object.setPrototypeOf(api, proto);
			const seen = await inOwnTree(() => [api.inherited, "inherited" in api, Object.getPrototypeOf(api) === proto]);
			expect(seen).toEqual([5, true, true]);
			expect(api.inherited).toBe(5);
			expect(Object.getPrototypeOf(api)).toBe(proto);
		});
	});
});
