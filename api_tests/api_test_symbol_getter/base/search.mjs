/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_symbol_getter/base/search.mjs
 *	@Date: 2026-12-12T15:57:17-08:00 (1797119837)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T18:02:33-08:00 (1797127353)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/** URLSearchParams: its Symbol.toStringTag is a prototype getter (#1377). */
export default new URLSearchParams("a=1&b=2");
