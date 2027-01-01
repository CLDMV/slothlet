/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1951_self_reference_deny/mods/array/syn.mjs
 *	@Date: 2026-12-21T18:52:31-08:00 (1797907951)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:33:55-08:00 (1798824835)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * An array that holds the object the deny rule covers: the element must answer as the node, never as a raw object
 * (#1951).
 */
const x = { secret: "s" };
x.list = [x];
export { x };
