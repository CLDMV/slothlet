/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_plain_getter_cycle/held.mjs
 *	@Date: 2026-12-12T03:00:00-08:00 (1797073200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T03:00:00-08:00 (1797073200)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

const plain = { s: "S" };
plain.parent = plain;
const held = {
	get inside() {
		return plain;
	}
};

export { held };
