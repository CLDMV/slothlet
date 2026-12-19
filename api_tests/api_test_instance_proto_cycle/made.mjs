/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_instance_proto_cycle/made.mjs
 *	@Date: 2026-12-12T02:51:42-08:00 (1797072702)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T03:16:47-08:00 (1797074207)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

const proto = { tag: "P" };
const made = Object.create(proto);
made.s = "S";
made.parent = made;

export { made };
