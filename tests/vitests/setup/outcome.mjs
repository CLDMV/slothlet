/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/setup/outcome.mjs
 *	@Date: 2026-12-29T13:36:07-08:00 (1798580167)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-29T14:06:00-08:00 (1798581960)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The call-and-classify helper suites use to read a refusal as its code.
 * @module tests/vitests/setup/outcome
 */

/**
 * Run a call and answer its value, or what it refused with as a code.
 * @param {() => Promise<*>} fn - The call.
 * @returns {Promise<*>} The call's value, or the error's code, or the message as a string.
 */
export async function outcome(fn) {
	try {
		return await fn();
	} catch (error) {
		return error?.code ?? String(error?.message);
	}
}

/**
 * Build a suite's outcome reader over one refusal classifier.
 * @param {(error: unknown) => string|null} refusalOf - The suite's refusal classifier.
 * @returns {(fn: Function) => Promise<object>} The reader.
 */
export function makeOutcomeWithRefusal(refusalOf) {
	return async function outcome(fn) {
		try {
			return { value: await fn() };
		} catch (error) {
			const refused = refusalOf(error);
			return refused ? { refused, top: error.code } : { code: error?.code ?? String(error?.message ?? error) };
		}
	};
}

/**
 * Run a call and answer its value, or the error itself, under ok flags.
 * @param {(fn: Function) => Promise<*>} fn - The call.
 * @returns {Promise<{ok: boolean, value?: unknown, error?: unknown}>} The outcome.
 */
export async function outcomeResult(fn) {
	try {
		return { ok: true, value: await fn() };
	} catch (error) {
		return { ok: false, error };
	}
}

/**
 * Run a change and report its outcome.
 * @param {function(): *} change - The change.
 * @returns {string} `"done"`, or the code (or error name) it was refused with.
 */
export function outcomeChange(change) {
	try {
		change();
		return "done";
	} catch (error) {
		return error?.code ?? error?.name ?? String(error);
	}
}

/**
 * Run a call and answer whether it held, or the error's type name.
 * @param {function(): *} ask - The call.
 * @returns {{ok: boolean}|{threw: string}} The outcome.
 */
export function outcomeOkOrThrew(ask) {
	try {
		return { ok: ask() };
	} catch (error) {
		return { threw: error?.constructor?.name ?? String(error) };
	}
}

/**
 * Run a call and answer its value, or the refusal's code, under ok flags.
 * @param {(fn: Function) => Promise<*>} fn - The call.
 * @returns {Promise<{ok: boolean, value?: unknown, code?: string}>} The outcome.
 */
export async function outcomeCode(fn) {
	try {
		return { ok: true, value: await fn() };
	} catch (err) {
		return { ok: false, code: err?.code };
	}
}
