/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_private_sibling/guest/guest.mjs
 *	@Date: 2026-12-19T16:41:36-08:00 (1797727296)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T17:06:06-08:00 (1797728766)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

/** What a call answers, or the error code or message it threw. */
const attempt = (fn) => {
	try {
		return fn();
	} catch (error) {
		return error.code ?? error.message;
	}
};

/**
 * Reaches the `#private` names of a second instance a twin box (`lay` beside a named export, `nolay` alone in its
 * file) hands back, as this module. Each method is called on the node first, so the node of each method exists.
 * @param {string} which - `lay` or `nolay`.
 * @returns {object} The answers.
 */
export function reach(which) {
	const b = self[which].box;
	return {
		secret: attempt(() => [b.secret(), b.sib().secret()]),
		privateMethod: attempt(() => [b.twice(), b.sib().twice()]),
		privateStatic: attempt(() => [b.count(), b.sib().count()]),
		brand: attempt(() => [b.isBrand(b.sib()), b.sib().isBrand(b.sib())]),
		equals: attempt(() => [b.equals(b.sib()), b.sib().equals(b.sib())])
	};
}
