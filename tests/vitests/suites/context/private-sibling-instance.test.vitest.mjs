/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/private-sibling-instance.test.vitest.mjs
 *	@Date: 2026-12-19T16:42:33-08:00 (1797727353)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T17:11:31-08:00 (1797729091)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A second instance a method of a class instance default hands back reaches its `#private` names as in
 * plain JavaScript (#1751).
 *
 * @description
 * A class instance default whose method returns another instance of its class (`sib()`): a method of that second
 * instance reads a private field, calls a private method and reads a private static, and a method handed another
 * instance of the class checks `#x in o` and reads `o.#x`. Each method is called on the node first, so the node of
 * each method exists before the second instance calls it. Every row answers as plain JavaScript does, for the host
 * and for a module, for the default beside a named export (a layer) and alone in its file, in eager and lazy mode,
 * async and live runtime, with the permission system on and off.
 * @module tests/vitests/suites/context/private-sibling-instance
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const BASE = resolve("api_tests/api_test_private_sibling");
const MATRIX = [];
for (const mode of ["eager", "lazy"])
	for (const runtime of ["live", "async"])
		for (const permissions of [null, { policy: "allow" }]) MATRIX.push({ mode, runtime, permissions });

/** What plain JavaScript answers for every shape. */
const PLAIN = {
	secret: [42, 42],
	privateMethod: [84, 84],
	privateStatic: [7, 7],
	brand: [true, true],
	equals: [true, true]
};

/** What a call answers, or the error code or message it threw. */
const attempt = (fn) => {
	try {
		return fn();
	} catch (error) {
		return error.code ?? error.message;
	}
};

/**
 * What the host gets reaching the `#private` names of a second instance a twin box hands back.
 * @param {object} api - The api.
 * @param {string} which - `lay` or `nolay`.
 * @returns {object} The answers.
 */
function hostReach(api, which) {
	const b = api[which].box;
	return {
		secret: attempt(() => [b.secret(), b.sib().secret()]),
		privateMethod: attempt(() => [b.twice(), b.sib().twice()]),
		privateStatic: attempt(() => [b.count(), b.sib().count()]),
		brand: attempt(() => [b.isBrand(b.sib()), b.sib().isBrand(b.sib())]),
		equals: attempt(() => [b.equals(b.sib()), b.sib().equals(b.sib())])
	};
}

describe.each(MATRIX)(
	"a second instance a method hands back reaches its private names > $mode / $runtime / permissions $permissions",
	(settings) => {
		let api;

		afterEach(async () => {
			await api?.slothlet.shutdown();
			api = undefined;
		});

		/**
		 * Boot the twins folder under the row's settings, with the guest added.
		 * @returns {Promise<object>} The api.
		 */
		const boot = async () => {
			api = await slothlet({
				base: resolve(BASE, "twins"),
				mode: settings.mode,
				runtime: settings.runtime,
				silent: true,
				...(settings.permissions ? { permissions: settings.permissions } : {})
			});
			for (const which of ["lay", "nolay"]) {
				await api[which];
				await api[which].box;
			}
			await api.slothlet.api.add("guest", resolve(BASE, "guest"));
			return api;
		};

		it("a module reaches them under a layer and without one, as plain JavaScript does", async () => {
			await boot();
			const lay = await api.guest.reach("lay");
			expect(lay).toEqual(await api.guest.reach("nolay"));
			expect(lay).toEqual(PLAIN);
		});

		it("the host reaches them under a layer and without one, as plain JavaScript does", async () => {
			await boot();
			const lay = hostReach(api, "lay");
			expect(lay).toEqual(hostReach(api, "nolay"));
			expect(lay).toEqual(PLAIN);
		});

		it("the host reaches them after a module did", async () => {
			await boot();
			await api.guest.reach("lay");
			await api.guest.reach("nolay");
			expect(hostReach(api, "lay")).toEqual(PLAIN);
			expect(hostReach(api, "nolay")).toEqual(PLAIN);
		});
	}
);
