/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1480_px_await_caller/api/px/px.mjs
 *	@Date: 2026-12-18T02:58:29-08:00 (1797591509)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T03:24:35-08:00 (1797593075)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Fixture (#1480): a module exporting a class instance through its own `Proxy`, whose members call
 * another module's leaf once, and once per call after an `await`.
 */
import { self } from "@cldmv/slothlet/runtime";

/** A class whose members call `hop.target` through `self`. */
class P {
	/**
	 * Call the leaf once, with no `await` before it.
	 * @returns {Promise<string>} The caller path the leaf saw.
	 */
	before() {
		return self.hop.target();
	}

	/**
	 * Await, then call the leaf twice — once per call, separated by another `await`.
	 * @returns {Promise<string>} The two caller paths the leaf saw, joined with `|`.
	 */
	async nested() {
		await null;
		await new Promise((resolve) => setTimeout(resolve, 2));
		const first = await self.hop.target();
		await null;
		return `${first}|${await self.hop.target()}`;
	}
}

/** The class instance behind the module's own `Proxy`. */
export default new Proxy(new P(), {});
