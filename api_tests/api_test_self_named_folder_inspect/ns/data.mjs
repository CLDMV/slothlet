/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_self_named_folder_inspect/ns/data.mjs
 *	@Date: 2026-12-09T21:12:57-08:00 (1796879577)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-09T21:27:39-08:00 (1796880459)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * A plain data member, for the depth rows: a non-cyclic node whose members collapse to `[Object]` at depth 0,
 * exactly as the same shape in plain JS does.
 * @module api_test_self_named_folder_inspect.ns.data
 */

export default { deep: { list: [1, 2, 3] } };
