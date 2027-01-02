/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1954_handoff/api/forged.mjs
 *	@Date: 2027-01-02T03:34:53-08:00 (1798889693)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-02T03:39:29-08:00 (1798889969)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { imp } from "pk";

/**
 * Import the given URL through the package and read what the copy answers.
 * @param {string} u - The URL to import.
 * @returns {Promise<string>} `top <answer> call <answer>`, or the error's code.
 */
export const go = async (u) => {
	try {
		const m = await imp(u);
		return "top " + m.atTop + " call " + m.call();
	} catch (error) {
		return error?.code ?? String(error?.message ?? error).slice(0, 70);
	}
};
