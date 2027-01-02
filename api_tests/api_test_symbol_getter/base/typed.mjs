/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_symbol_getter/base/typed.mjs
 *	@Date: 2026-12-12T15:57:22-08:00 (1797119842)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:41:05-08:00 (1798825265)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/** A typed array: its Symbol.toStringTag is a prototype getter that answers undefined on the wrong `this` (#1377). */
export default new Uint8Array([1, 2, 3]);
