/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_private_own_members/api/m/data.mjs
 *	@Date: 2026-12-14T01:21:30-08:00 (1797240090)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-14T01:26:35-08:00 (1797240395)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The module whose default export is a plain data object that holds a private member (`_v`), with named exports beside
 * it that read and reshape the object through `self`.
 * @module api_test_private_own_members.api.m.data
 */
import { self } from "@cldmv/slothlet/runtime";

export default { n: 0, _v: 0 };

/**
 * Read the module's own private member through its node.
 * @returns {number} The private member.
 */
export function ownV() {
	return self.m.data._v;
}

/**
 * Change the prototype of the module's own node.
 * @param {object} proto - The prototype.
 * @returns {boolean} Whether it was set.
 */
export function ownProto(proto) {
	Object.setPrototypeOf(self.m.data, proto);
	return true;
}
