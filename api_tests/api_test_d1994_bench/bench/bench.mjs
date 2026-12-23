/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_d1994_bench/bench/bench.mjs
 *	@Date: 2026-12-22T09:00:00-08:00 (1797958800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T09:00:00-08:00 (1797958800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Times `JSON.stringify` of the owner's 50-member object, and answers the median batch.
 * @module api_test_d1994_bench/bench
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * The median time of `batches` batches of `per` stringifies of the owner's object, in microseconds.
 * @param {number} batches - How many batches.
 * @param {number} per - How many stringifies a batch runs.
 * @returns {number} The median batch's total time, in microseconds.
 */
export function time(batches, per) {
	const times = [];
	for (let batch = 0; batch < batches; batch++) {
		const started = process.hrtime.bigint();
		for (let i = 0; i < per; i++) JSON.stringify(self.owner.big);
		times.push(Number(process.hrtime.bigint() - started) / 1000);
	}
	times.sort((one, other) => one - other);
	return times[Math.floor(batches / 2)];
}
