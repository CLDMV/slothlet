/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2180_cyclic_member_deny/api/things/fn.mjs
 *	@Date: 2026-12-22T16:53:49-08:00 (1797987229)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T17:07:43-08:00 (1797988063)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The function member set: a member of the function whose value points back up to the function itself, and one that
 * does not.
 * @module api_test_2180_cyclic_member_deny.api.things.fn
 */
const go = () => "done";
go.self = go;
go.name2 = "go";
export default go;
