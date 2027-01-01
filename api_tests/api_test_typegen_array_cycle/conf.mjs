/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_typegen_array_cycle/conf.mjs
 *	@Date: 2026-12-06T00:00:00-08:00 (1796544000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:41:11-08:00 (1798825271)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A self-containing array assigned onto the export at runtime, typed by the walk's
 * array branch rather than the export's reference.
 */

export const conf = { start: 0 };
conf.extra = [];
conf.extra.push(conf.extra);
