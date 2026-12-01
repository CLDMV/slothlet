/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_handled_promise_around/lib/forms.mjs
 *	@Date: 2026-11-30T23:02:48-08:00 (1796108568)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T23:25:38-08:00 (1796109938)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The around hooks of the handled-promise around cases, the leaves they wrap, and the plain twin of each hook.
 *
 * Every hooked leaf takes the name of a form as its first argument; the around hook registered on it runs that form.
 * In the plain twin `next` returns what the wrapped function returns, the file's own promise. An `async` hook that
 * hands on what `next()` gave it (returns it, or awaits it and returns the value or lets the rejection through) is the
 * pipeline's own layer, so its twin is the hook returning `next()` as it is.
 * @module api_test_handled_promise_around/lib/forms
 */

const noop = () => {};

/**
 * The leaves of one file: the file handles its promise before returning it, nobody does, or the file handles it once
 * it has been reported.
 * @param {string} name - Names the errors.
 * @returns {{handled: Function, unhandled: Function, late: Function}} The leaves.
 */
export function leavesOf(name) {
	return {
		handled() {
			const p = Promise.reject(new Error(`${name} handled`));
			p.catch(noop);
			return p;
		},
		unhandled() {
			return Promise.reject(new Error(`${name} unhandled`));
		},
		late() {
			const p = Promise.reject(new Error(`${name} late`));
			setTimeout(() => p.catch(noop), 20);
			return p;
		}
	};
}

/** Synchronous around hooks, by form. */
export const SYNC_FORMS = {
	/** Return what `next()` returned. */
	forward: (next) => next(),
	/** Drop what `next()` returned, and return a value. */
	drop: (next) => {
		next();
		return "dropped";
	},
	/** Catch what `next()` returned, and return a value. */
	catch: (next) => {
		next().catch(noop);
		return "caught";
	},
	/** Return a promise derived from what `next()` returned. */
	derive: (next) => next().then((value) => value)
};

/** Asynchronous around hooks, by form. */
export const ASYNC_FORMS = {
	/** Return what `next()` returned. */
	forward: async (next) => next(),
	/** Await what `next()` returned, and return the value. */
	await: async (next) => {
		const value = await next();
		return value;
	},
	/** Drop what `next()` returned, and return a value. */
	drop: async (next) => {
		next();
		return "dropped";
	},
	/** Await what `next()` returned inside try/catch, and swallow its rejection. */
	catch: async (next) => {
		try {
			return await next();
		} catch {
			return "caught";
		}
	}
};

/** The plain twin of each hook, by `<kind>.<form>`. */
export const TWIN_FORMS = {
	"sync.forward": SYNC_FORMS.forward,
	"sync.drop": SYNC_FORMS.drop,
	"sync.catch": SYNC_FORMS.catch,
	"sync.derive": SYNC_FORMS.derive,
	"async.forward": SYNC_FORMS.forward,
	"async.await": SYNC_FORMS.forward,
	"async.drop": SYNC_FORMS.drop,
	"async.catch": ASYNC_FORMS.catch
};

/** What each form makes of a rejection of the wrapped call: whether the call itself still rejects. */
export const REJECTS = {
	"sync.forward": true,
	"sync.drop": false,
	"sync.catch": false,
	"sync.derive": true,
	"async.forward": true,
	"async.await": true,
	"async.drop": false,
	"async.catch": false
};

/**
 * Register the around hooks on a group's leaves (`<group>.sync.*` and `<group>.async.*`).
 * @param {function(string, Function): *} on - Registers one hook (`hook.on`).
 * @param {string} group - The group.
 * @returns {void}
 */
export function register(on, group) {
	for (const which of ["handled", "unhandled", "late"]) {
		on(`${group}.sync.${which}:around`, ({ next, args }) => SYNC_FORMS[args[0]](next));
		on(`${group}.async.${which}:around`, async ({ next, args }) => ASYNC_FORMS[args[0]](next));
	}
}
