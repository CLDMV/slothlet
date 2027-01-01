/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/setup/attempt.mjs
 *	@Date: 2026-12-29T13:36:07-08:00 (1798580167)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:43:04-08:00 (1798825384)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The call-and-classify helper suites use to read a refusal as its code or the error itself.
 * @module tests/vitests/setup/attempt
 */

/**
 * Run a call and answer its value, or the refusal as a code or string.
 * @param {() => Promise<*>} fn - The call.
 * @returns {Promise<*>} The call's value, or the error's code, or the error as a string.
 */
export async function attempt(fn) {
	try {
		return await fn();
	} catch (error) {
		return error?.code ?? String(error);
	}
}

/**
 * Run a call and answer "ok", or the refusal's code.
 * @param {() => Promise<*>} fn - The call.
 * @returns {Promise<string>} "ok", or the error's code.
 */
export async function codeOf(fn) {
	try {
		await fn();
		return "ok";
	} catch (error) {
		return error.code;
	}
}

/**
 * Collect an error and its cause chain, newest first, at most ten deep.
 * @param {object} error - The head of the chain.
 * @returns {unknown[]} The chain, at most ten entries.
 */
export function chain(error) {
	const list = [];
	for (let at = error; at && list.length < 10; at = at.cause) list.push(at);
	return list;
}

/**
 * Run an async step and report its outcome.
 * @param {(step: Function) => Promise<*>} step - The step.
 * @returns {Promise<*>} What it answered, or the error's constructor name.
 */
export async function attemptKind(step) {
	try {
		return await step();
	} catch (error) {
		return error?.constructor?.name ?? String(error);
	}
}

/**
 * Run a step and report its outcome.
 * @param {(step: Function) => *} step - The step.
 * @returns {*} What it answered, or the error's constructor name.
 */
export function attemptKindSync(step) {
	try {
		return step();
	} catch (error) {
		return error?.constructor?.name ?? String(error);
	}
}

/**
 * Run an async call and answer its value, or the refusal's code, under ok flags.
 * @param {(invoke: Function) => Promise<*>} invoke - The call.
 * @returns {Promise<{ok: boolean, value?: unknown, code?: string}>} The outcome.
 */
export async function attemptResult(invoke) {
	try {
		return { ok: true, value: await invoke() };
	} catch (error) {
		return { ok: false, code: error?.code ?? String(error) };
	}
}

/**
 * Run an async call and answer its value as a string, or the refusal's code or message.
 * @param {(call: Function) => Promise<*>} call - The call.
 * @returns {Promise<string>} The string form of the value or the refusal.
 */
export const attemptString = async (call) => {
	try {
		return String(await call());
	} catch (error) {
		return error.code ?? error.message;
	}
};

/**
 * Run an async call and answer its value, or the refusal's code or name.
 * @param {(run: Function) => Promise<*>} run - The call.
 * @returns {Promise<*>} The value or the refusal label.
 */
export async function attemptCodeName(run) {
	try {
		return await run();
	} catch (error) {
		return error.code ?? error.name;
	}
}

/**
 * Run a call and answer "ok", or the refusal's code or message.
 * @param {function(): *} fn - The call.
 * @returns {string} `"ok"`, or the code or message it was refused with.
 */
export function codeOfMessage(fn) {
	try {
		fn();
		return "ok";
	} catch (error) {
		return error?.code ?? error?.message;
	}
}

/**
 * Run an async call and answer its value, or `"ERR:"` plus the refusal's label.
 * @param {(call: Function) => Promise<*>} call - The call.
 * @returns {Promise<*>} The value or the ERR-prefixed label.
 */
export async function answeredErr(call) {
	try {
		return await call();
	} catch (error) {
		return "ERR:" + (error?.code ?? error?.constructor?.name ?? String(error));
	}
}

/**
 * Run a call and answer its value, or what it threw with, by code or name.
 * @param {function(): *} check - The call.
 * @returns {*} The value or `{ threw }`.
 */
export function answerThrewCode(check) {
	try {
		return check();
	} catch (error) {
		return { threw: error?.code ?? error?.name ?? "threw" };
	}
}

/**
 * Run an async call and answer its value, or the refusal's code or name.
 * @param {(fn: Function) => Promise<*>} fn - The call.
 * @returns {Promise<*>} The value or the refusal label.
 */
export async function answerCodeName(fn) {
	try {
		return await fn();
	} catch (error) {
		return error?.code ?? error?.name ?? String(error);
	}
}

/**
 * Run a call and answer its value, or what it threw with, by name.
 * @param {function(): *} check - The call.
 * @returns {*} The value or `{ threw }`.
 */
export function answerThrewName(check) {
	try {
		return check();
	} catch (error) {
		return { threw: error?.name ?? String(error) };
	}
}

/**
 * Run a change and answer its value, or the refusal's code or name, or "threw".
 * @param {function(): *} change - The change.
 * @returns {*} The value or the refusal label.
 */
export function answerCodeNameThrew(change) {
	try {
		return change();
	} catch (error) {
		return error?.code ?? error?.name ?? "threw";
	}
}
