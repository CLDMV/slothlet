/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_second_key/api/caller.mjs
 *	@Date: 2026-12-27T15:33:05-08:00 (1798414385)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T15:33:05-08:00 (1798414385)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module that changes and reads what the run holds under a key, through `self`, as the rules allow it.

/**
 * @fileoverview A module that calls what a key holds, through `self`.
 * @module api_tests/api_test_run_second_key/api/caller
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * Make one call of what a key holds.
 * @param {string} how - The way it is called.
 * @param {string} key - The key.
 * @returns {*} What the call answers.
 */
export function call(how, key) {
	switch (how) {
		case "call":
			return self[key]();
		case "new":
			return new self[key]().who();
		case "member":
			return self[key].sub();
		case "deeper":
			return self[key].sub.deep();
		case "static":
			return self[key].make();
		case "kept member": {
			const kept = self[key].sub;
			return kept();
		}
		case "member call":
			return self[key].sub.call(null);
		case "member apply":
			return self[key].sub.apply(null, []);
		case "member bind":
			return self[key].sub.bind(null)();
		case "object member":
			return self[key].obj.go();
		case "described":
			return Object.getOwnPropertyDescriptor(self[key], "sub").value();
		case "identity":
			return [self[key].sub === self[key].sub, self[key].sub === self.callee.fn.sub].join();
		case "method":
			return self[key].call(null);
		case "apply method":
			return self[key].apply(null, []);
		case "Reflect.apply":
			return Reflect.apply(self[key], null, []);
		case "bound":
			return self[key].bind(null)();
		case "tagged":
			return self[key]`x`;
		case "kept": {
			const kept = self[key];
			return kept();
		}
		case "plain method":
			return self[key].hello();
		case "instance method":
			return self[key].who();
		case "getter":
			return self[key].got;
		case "cost": {
			const time = (make) => {
				let best = Infinity;
				for (let round = 0; round < 15; round++) {
					const start = performance.now();
					for (let index = 0; index < 2000; index++) make();
					best = Math.min(best, (performance.now() - start) / 2);
				}
				return best.toFixed(2);
			};
			const held = self[key];
			return `read ${time(() => held.sub)}us call ${time(() => held.sub())}us; own path read ${time(() => self.callee.fn.sub)}us call ${time(() => self.callee.fn.sub())}us`;
		}
		default:
			return how;
	}
}
