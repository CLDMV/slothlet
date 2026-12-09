/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_unloaded_reference_calls/api/alpha/alpha.mjs
 *	@Date: 2026-12-09T07:21:34-08:00 (1796829694)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-09T07:48:33-08:00 (1796831313)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * A module that wraps, stores and schedules the references it is handed.
 * @module api_test_unloaded_reference_calls.alpha
 */
import { self } from "@cldmv/slothlet/runtime";

let stored;

/**
 * Wrap a function in an async closure that calls it after an await.
 * @param {Function} fn - The function to call later.
 * @returns {Function} The closure.
 */
export const later = (fn) => async () => {
	await null;
	return fn();
};

/**
 * A closure that reads a member of a node reference after an await.
 * @param {object} ref - A node reference.
 * @returns {Function} The closure.
 */
export const readLater = (ref) => async () => {
	await null;
	return await ref.setting;
};

/**
 * Call a function from a timer callback; the promise resolves with the result or the error code.
 * @param {Function} fn - The function to call.
 * @returns {Promise<*>} The result or the error code.
 */
export const schedule = (fn) =>
	new Promise((resolve) => {
		setTimeout(async () => {
			try {
				resolve(await fn());
			} catch (error) {
				resolve(error?.code ?? String(error?.message ?? error));
			}
		}, 0);
	});

/**
 * Keep a reference this module read through `self`, to call later.
 * @returns {string} "stashed".
 */
export const stash = () => {
	stored = self.vault.get;
	return "stashed";
};

/**
 * Call the stored reference.
 * @returns {Promise<*>} The result or the error code.
 */
export const useStored = async () => {
	try {
		return await stored();
	} catch (error) {
		return error?.code ?? String(error?.message ?? error);
	}
};
