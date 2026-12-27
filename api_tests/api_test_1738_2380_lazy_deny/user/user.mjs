/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1738_2380_lazy_deny/user/user.mjs
 *	@Date: 2026-12-26T22:02:26-08:00 (1798351346)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-26T22:02:26-08:00 (1798351346)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The module that calls the denied method of the instance `alone` exports, in the shapes #2380 names:
 * a plain call, one through `.call()` and one through `.apply()`, the same two on the method the host handed it, and
 * the call of the method the rules allow, which loads the folder for the loaded controls.
 * @module api_tests/api_test_1738_2380_lazy_deny/user/user
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * Calls the denied method plainly, as the issue writes it: a plain sync arrow.
 * @returns {string} The method's answer, or throws the refusal.
 */
export const plainSync = () => self.alone.klass.m();

/**
 * Reads the denied method and calls it through `.call()`, as the issue writes it: a sync arrow.
 * @returns {string} The method's answer, or throws the refusal.
 */
export const callSync = () => self.alone.klass.m.call(null);

/**
 * Reads the denied method and calls it through `.apply()`, as the issue writes it: a sync arrow.
 * @returns {string} The method's answer, or throws the refusal.
 */
export const applySync = () => self.alone.klass.m.apply(null, []);

/**
 * Calls the method the rules do not deny, which loads the folder without touching the denied member.
 * @returns {string} The method's answer.
 */
export const warm = () => self.alone.klass.ok();

/**
 * Calls the method the host read off the api and handed over, through `.call()`.
 * @param {Function} method - The method the host read off the api.
 * @returns {string} The method's answer, or throws the refusal.
 */
export const handedCall = (method) => method.call(null);

/**
 * Calls the method the host read off the api and handed over, through `.apply()`.
 * @param {Function} method - The method the host read off the api.
 * @returns {string} The method's answer, or throws the refusal.
 */
export const handedApply = (method) => method.apply(null, []);

/**
 * Calls another method through `.call()` of the method's `.apply`.
 * @returns {string} The method's answer.
 */
export const applyThroughCall = () => self.alone.klass.args.apply.call(self.alone.klass.args, null, ["x", "y"]);

/**
 * Calls the denied method through `.call()` of another method's `.call`.
 * @returns {string} The method's answer, or throws the refusal.
 */
export const callThroughCall = () => self.alone.klass.args.call.call(self.alone.klass.m, null, 1);

/**
 * Calls another method through `.apply()` of its `.call`.
 * @returns {string} The method's answer.
 */
export const callThroughApply = () => self.alone.klass.args.call.apply(self.alone.klass.args, [null, "x"]);

/**
 * Binds another method's `.call` to the denied method, then calls what that gave.
 * @returns {Promise<string>} The method's answer, or rejects with the refusal.
 */
export const callThroughBind = async () => {
	const bound = await self.alone.klass.args.call.bind(self.alone.klass.m);
	return bound(null, 7);
};

/**
 * Binds the denied method, then calls what that gave.
 * @returns {Promise<string>} The method's answer, or rejects with the refusal.
 */
export const bound = async () => {
	const method = await self.alone.klass.m.bind(null);
	return method();
};
