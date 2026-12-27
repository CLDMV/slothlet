/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_brand_write_deny_2367/base/data/re.mjs
 *	@Date: 2026-12-26T17:42:39-08:00 (1798335759)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-26T17:43:52-08:00 (1798335832)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * A global regular expression at its own path: writing `lastIndex` on it is a write the family table
 * holds against every change to the node, so a write deny on the node holds it — queued on the stand-in
 * of a node that has not loaded, too.
 */

export default /x/g;
