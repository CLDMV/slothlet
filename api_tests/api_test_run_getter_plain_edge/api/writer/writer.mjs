/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_getter_plain_edge/api/writer/writer.mjs
 *	@Date: 2026-12-03T04:38:00-08:00 (1796301480)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-03T04:38:00-08:00 (1796301480)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Module code that writes to the objects the `holder` getters answer, through its own `self`.
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * Write `n` to the plain object the `obj` getter answers, as module code does, and read it back.
 * @param {number} n - The value to write.
 * @returns {number} What the write reads back.
 */
export function writeObj(n) {
	self.holder.obj.n = n;
	return self.holder.obj.n;
}

/**
 * Write `n` to the plain object the `obj` getter answers, then read it back through the `chained` getter, which
 * answers what `obj` answers.
 * @param {number} n - The value to write.
 * @returns {number} What the `chained` getter answers the write read as.
 */
export function writeChained(n) {
	self.holder.obj.n = n;
	return self.holder.chained.n;
}

/**
 * Push a value onto the array the `list` getter answers, as module code does.
 * @param {string} value - The value to push.
 * @returns {number} The array's length after the push.
 */
export function pushList(value) {
	self.holder.list.push(value);
	return self.holder.list.length;
}
