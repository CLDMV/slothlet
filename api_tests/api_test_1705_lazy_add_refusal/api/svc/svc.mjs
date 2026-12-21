/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1705_lazy_add_refusal/api/svc/svc.mjs
 *	@Date: 2026-12-20T12:49:09-08:00 (1797799749)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T13:24:14-08:00 (1797801854)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The module whose calls the walk-window rows' traps make: one call whose promise never settles, three
 * whose rejections land after the call has been applied, and one that throws synchronously. Each records
 * that it ran, so a row can tell an applied call from one that never was.
 * @module api_test_1705_lazy_add_refusal/svc
 */

/**
 * What the module's calls recorded, as the row's own scratch: the name of each call that ran.
 * @returns {string[]} The calls the module's leaves made, oldest first.
 */
export const taken = () => globalThis.__svcTaken ?? [];

/**
 * Record that a leaf ran.
 * @param {string} name - The leaf's name.
 * @returns {void}
 */
const note = (name) => {
	globalThis.__svcTaken = [...(globalThis.__svcTaken ?? []), name];
};

/**
 * A call whose promise never settles.
 * @returns {Promise<never>} A promise that stays pending for good.
 */
export const forever = () => {
	note("forever");
	return new Promise(() => {});
};

/**
 * A call whose promise rejects a turn after the call was applied.
 * @returns {Promise<never>} What rejects late.
 */
export const boomLate = async () => {
	note("boomLate");
	await new Promise((settle) => setTimeout(settle, 5));
	throw new Error("boom-late");
};

/**
 * A call whose promise rejects as soon as the call was applied.
 * @returns {Promise<never>} What rejects at once.
 */
export const boomNow = async () => {
	note("boomNow");
	throw new Error("boom-now");
};

/**
 * A call that hands back an already-rejected promise.
 * @returns {Promise<never>} What was rejected before it was handed back.
 */
export const rejectNow = () => {
	note("rejectNow");
	return Promise.reject(new Error("reject-now"));
};

/**
 * A call that throws synchronously, the way eager's inline run of it throws into the walk.
 * @returns {never} Nothing: it throws.
 */
export const syncThrow = () => {
	note("syncThrow");
	throw new Error("sync-throw");
};
