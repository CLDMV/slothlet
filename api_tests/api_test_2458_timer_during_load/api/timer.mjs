/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2458_timer_during_load/api/timer.mjs
 *	@Date: 2026-12-30T17:09:41-08:00 (1798679381)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-30T17:14:55-08:00 (1798679695)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The file that sets a timer at its top level; the timer fires while `zslow` is still loading and sets another one.
 * What the host queues is applied by that second timer, and the module's own reads run in its callback.
 */
import { self } from "@cldmv/slothlet/runtime";
import { isDeepStrictEqual } from "node:util";

const queue = [];

// The control queue: drained by a timer set at the TOP LEVEL, whose registration is recorded for this file.
const topQueue = [];

setTimeout(() => {
	// `zslow` is still loading here (it awaits 500ms at its top level): this second timer is set while the
	// instance is still building.
	setTimeout(Array.prototype.map.bind(queue, Reflect.apply), 900);
}, 1);
setTimeout(Array.prototype.map.bind(topQueue, Reflect.apply), 900);

/**
 * What the module pushes for the set-again timer to call.
 * @returns {string} What the push answered.
 */
export const fill = () => {
	try {
		queue.push(self.deep.hidden);
		return "pushed";
	} catch (error) {
		return error.constructor.name;
	}
};

/**
 * The module's own direct call of the denied member (the control).
 * @returns {string} What the call answered.
 */
export const direct = () => {
	try {
		return self.deep.hidden();
	} catch (error) {
		return error.constructor.name;
	}
};

/**
 * A twin of the deep member the timer compares against, built locally.
 * @param {number} depth - How deep.
 * @returns {*} The twin.
 */
const twin = (depth) => (depth <= 0 ? "leaf" : { next: twin(depth - 1) });

/**
 * The strict-equality row: the read is queued for the set-again timer, so it runs in that callback — a read of the
 * module's own deep member, compared with the twin.
 * @param {number} depth - How deep the comparison goes.
 * @returns {Promise<string>} What the comparison answered, settled by the queued callback.
 */
export const deepCheck = (depth) => {
	return new Promise((resolve) => {
		queue.push(() => {
			try {
				resolve(`equal:${isDeepStrictEqual(self.deep[`d${depth}`], twin(depth))}`);
			} catch (error) {
				resolve(`err:${error?.code ?? error?.message ?? error?.constructor?.name}`);
			}
		});
	});
};

/**
 * The strict-equality control: the read is queued for the top-level-set timer — the same read, whose registration
 * is recorded for this file.
 * @param {number} depth - How deep the comparison goes.
 * @returns {Promise<string>} What the comparison answered, settled by the queued callback.
 */
export const topCheck = (depth) => {
	return new Promise((resolve) => {
		topQueue.push(() => {
			try {
				resolve(`equal:${isDeepStrictEqual(self.deep[`d${depth}`], twin(depth))}`);
			} catch (error) {
				resolve(`err:${error?.code ?? error?.message ?? error?.constructor?.name}`);
			}
		});
	});
};
