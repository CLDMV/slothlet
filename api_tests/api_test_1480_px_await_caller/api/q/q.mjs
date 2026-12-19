/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1480_px_await_caller/api/q/q.mjs
 *	@Date: 2026-12-18T00:00:00-08:00 (1797580800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T18:10:44-08:00 (1797646244)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Fixture (#1480 round 2): a second class-instance folder, so a deny rule aimed at one instance folder
 * can be checked against another.
 */
import { self } from "@cldmv/slothlet/runtime";

/** A class whose members call `hop.target` through `self`. */
class Quux {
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
	async work() {
		await null;
		await new Promise((resolve) => setTimeout(resolve, 2));
		const first = await self.hop.target();
		await null;
		return `${first}|${await self.hop.target()}`;
	}
}

/** The plain class instance. */
export default new Quux();
