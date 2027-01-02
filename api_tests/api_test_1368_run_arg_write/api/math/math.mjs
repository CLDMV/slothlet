/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1368_run_arg_write/api/math/math.mjs
 *	@Date: 2026-12-27T13:26:17-08:00 (1798406777)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T13:26:17-08:00 (1798406777)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Takes an argument and does nothing with it.
 * @module api_test_1368_run_arg_write.math
 */

let kept;

export function keep(v) {
	kept = v;
}

export function getKept() {
	return kept;
}

export function take(o) {
	return typeof o;
}
