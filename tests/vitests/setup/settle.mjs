/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/setup/settle.mjs
 *	@Date: 2026-12-29T13:36:07-08:00 (1798580167)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:43:10-08:00 (1798825390)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The call-and-classify helper suites use to read a refusal with the error as the last resort.
 * @module tests/vitests/setup/settle
 */

/**
 * Run a call and answer its value, or what it refused with, falling back to the message then the error itself.
 * @param {() => Promise<*>} fn - The call.
 * @returns {Promise<*>} The call's value, or the error's code, or the message, or the error as a string.
 */
export async function settle(fn) {
	try {
		return await fn();
	} catch (error) {
		return error?.code ?? String(error?.message ?? error);
	}
}

/**
 * Read a value through a lazy read, answering its value or the refusal's label.
 * @param {(read: Function) => Promise<*>} read - The read.
 * @returns {Promise<{value: unknown, error: string|null}>} The read's outcome.
 */
export const settledEither = async (read) => {
	try {
		return { value: await read(), error: null };
	} catch (error) {
		return { value: undefined, error: error?.code ?? String(error) };
	}
};

/**
 * Await a value and answer "ok", or the refusal's code or name.
 * @param {Promise<*>|Function} value - The value or promise to await.
 * @returns {Promise<string>} `"ok"`, or the code or name it was refused with.
 */
export async function settledValue(value) {
	try {
		await value;
		return "ok";
	} catch (error) {
		return error?.code ?? error?.name ?? String(error);
	}
}
