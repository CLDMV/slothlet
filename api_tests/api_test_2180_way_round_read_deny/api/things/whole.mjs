/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2180_way_round_read_deny/api/things/whole.mjs
 *	@Date: 2026-12-25T14:13:38-08:00 (1798236818)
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
 * A file whose default export holds members leading back to it, each beside an ordinary member of the same shape.
 * @module api_test_2180_way_round_read_deny.api.things.whole
 */
const open = () => "done";
const whole = { v: 1, open };
whole.me = whole;
whole.mesib = { v: 1, open };
whole.sub = { up: whole, upsib: { v: 1, open } };

export default whole;
