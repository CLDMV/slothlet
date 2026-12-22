/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_instance_member_kept_read/lib/holder.mjs
 *	@Date: 2026-12-21T03:10:48-08:00 (1797851448)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T08:10:15-08:00 (1797955815)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The class the nodes are instances of: an underscore field, a primitive and a `Map` member.
 * @module api_test_instance_member_kept_read.lib.holder
 */

/**
 * The class the node is an instance of.
 */
class Holder {
	_tok = "T";
	str = "S";
	map = new Map([["k", 1]]);
}

/**
 * A fresh instance of the class.
 * @returns {Holder} The instance.
 */
export function makeHolder() {
	return new Holder();
}
