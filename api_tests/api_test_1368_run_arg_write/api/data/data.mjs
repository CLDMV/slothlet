/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1368_run_arg_write/api/data/data.mjs
 *	@Date: 2026-12-18T00:00:00-08:00 (1797580800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T05:29:12-08:00 (1797600552)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Stores the object the host passed in, and hands it back.
 * @module api_test_1368_run_arg_write.data
 */

let kept;

export function keep(v) {
	kept = v;
}

export function getKept() {
	return kept;
}

export function readN() {
	return kept.n;
}

export function take() {}

export function deny() {}
