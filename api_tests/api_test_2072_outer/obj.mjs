/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2072_outer/obj.mjs
 *	@Date: 2026-12-23T10:35:00-08:00 (1798050900)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T10:35:00-08:00 (1798050900)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/** An object whose member `in.back` leads back to the object itself, beside its own member `s`. */
export const obj = {};
obj.in = {};
obj.in.back = obj;
obj.s = 1;
