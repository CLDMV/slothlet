/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2180_way_round_read_deny/api/things/y.mjs
 *	@Date: 2026-12-25T08:21:00-08:00 (1798215660)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T19:22:34-08:00 (1798255354)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * Another file that receives values.
 * @module api_test_2180_way_round_read_deny.api.things.y
 */
import { self } from "@cldmv/slothlet/runtime";

export default {
	take: (o) => o.secret,
	back: (o) => o,
	who: (o) => o.who(),
	run: (f) => f(),
	round: (o) => o.self.secret,
	beside: (o) => o.other.secret,
	isConn: (o) => o === self.things.x.conn,
	async later(o) {
		await null;
		return o.secret;
	}
};
