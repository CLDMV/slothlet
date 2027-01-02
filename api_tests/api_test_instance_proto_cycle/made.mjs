/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_instance_proto_cycle/made.mjs
 *	@Date: 2026-12-12T02:51:42-08:00 (1797072702)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:36:37-08:00 (1798824997)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

const proto = { tag: "P" };
const made = Object.create(proto);
made.s = "S";
made.parent = made;

export { made };
