/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2180_way_round_read_deny/api/things/z.mjs
 *	@Date: 2026-12-25T08:21:00-08:00 (1798215660)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T08:21:40-08:00 (1798215700)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * A file whose default export holds itself.
 * @module api_test_2180_way_round_read_deny.api.things.z
 */
const make = () => ({
	secret: "s",
	open() {
		return "opened";
	},
	who() {
		return this.secret;
	},
	in: { v: 1 }
});

const z = make();
z.other = make();
z.self = z;
z.in.up = z;

export default z;
