/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2050_ring_web/api/callers/r.mjs
 *	@Date: 2026-12-27T20:54:10-08:00 (1798433650)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:34:02-08:00 (1798824842)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The caller the rules deny: it serializes the data of `g` in each way.
 * @module api_test_2050_ring_web.api.callers.r
 */
import { self } from "@cldmv/slothlet/runtime";

const breaker = () => {
	const seen = new Set();
	return (key, value) => {
		if (value !== null && typeof value === "object") {
			if (seen.has(value)) return "[C]";
			seen.add(value);
		}
		return value;
	};
};

// Leaves out every link back into the data.
const dropper = () => (key, value) => (key === "parent" || /^p\d+$/.test(key) ? undefined : value);

export const answer = async (how) => {
	const data = (await self.g).data;
	try {
		return JSON.stringify(data, how === "seen" ? breaker() : how === "drop" ? dropper() : undefined);
	} catch (error) {
		return error.name;
	}
};

export const result = async () => (await self.g).data.toJSON();

export const read = (fn) => fn();
