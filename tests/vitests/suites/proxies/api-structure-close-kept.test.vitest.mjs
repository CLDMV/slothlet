/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/proxies/api-structure-close-kept.test.vitest.mjs
 *	@Date: 2026-12-12T05:41:27-08:00 (1797082887)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T11:00:24-08:00 (1797102024)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A folder a module keeps from `self` stays held to that module: the host's attempt to freeze the api is
 * refused, so the function the module leaves for the host to call is refused the same before and after it (#1364).
 * @module tests/vitests/suites/proxies/api-structure-close-kept
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_structure_close_kept/api");
const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
const CLOSINGS = [
	["Object.freeze", Object.freeze],
	["Object.seal", Object.seal],
	["Object.preventExtensions", Object.preventExtensions]
];

/**
 * The code of what a read throws, or its value.
 * @param {Function} read - The read.
 * @returns {*} The answer.
 */
const answer = async (read) => {
	try {
		return await read();
	} catch (error) {
		return error.code ?? error.message;
	}
};

describe.each(CONFIGS)("a folder kept from self ($mode, $runtime)", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
	});

	it.each(CLOSINGS)("%s of the api is refused, and the kept folder stays refused for the module's deny rule", async (_name, close) => {
		api = await slothlet({
			base: FIXTURE,
			mode,
			runtime,
			silent: true,
			hook: true,
			permissions: { rules: [{ caller: "kp.**", target: "vault.**", effect: "deny" }] }
		});
		await api.kp.init();
		await api.kp.ping();
		const later = await api.kp.left();
		const before = await answer(later);
		expect(before).toBe("PERMISSION_DENIED");
		expect(() => close(api)).toThrow(expect.objectContaining({ code: "API_STRUCTURE_CLOSE_REFUSED" }));
		await api.kp.ping();
		expect(await answer(await api.kp.left())).toBe("PERMISSION_DENIED");
		expect(Object.isExtensible(api)).toBe(true);
	});
});
