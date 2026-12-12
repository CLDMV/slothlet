/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_handled_promise_around/lib/forms.mjs
 *	@Date: 2026-11-30T23:02:48-08:00 (1796108568)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T23:57:49-08:00 (1796111869)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The around hooks of the handled-promise around cases, the leaves they wrap, and the plain twin of each hook.
 *
 * Every hooked leaf takes the name of a form as its first argument; the around hook registered on it runs that form.
 * The plain twin is the same code with no slothlet in between: the hook is a plain function wrapping the leaf, and
 * `next` returns what the leaf returns, the file's own promise. An `async` hook is an `async` function there too, so
 * the caller holds the hook's own promise, not the file's.
 *
 * Three kinds of leaf: `sync` (a plain leaf wrapped by a plain hook), `async` (a plain leaf wrapped by an `async`
 * hook) and `asyncleaf` (a leaf declared `async` wrapped by a plain hook, so the call goes through the asynchronous
 * pipeline with a hook that is not `async`).
 * @module api_test_handled_promise_around/lib/forms
 */

const noop = () => {};

/**
 * The leaves of one file: the file handles its promise before returning it, nobody does, or the file handles it once
 * it has been reported.
 * @param {string} name - The file's name, for the rejection messages.
 * @returns {{handled: function(): Promise<never>, unhandled: function(): Promise<never>, late: function(): Promise<never>}}
 *   The leaves.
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

/**
 * The same leaves declared `async`: each returns the promise {@link leavesOf} makes from an `async` function, so the
 * file's promise is the `async` function's own.
 * @param {string} name - The file's name.
 * @returns {{handled: function(): Promise<never>, unhandled: function(): Promise<never>, late: function(): Promise<never>}}
 *   The leaves.
 */
export function asyncLeavesOf(name) {
	const leaves = leavesOf(name);
	return {
		handled: async () => leaves.handled(),
		unhandled: async () => leaves.unhandled(),
		late: async () => leaves.late()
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
	derive: (next) => next().then((value) => value),
	/** Catch what `next()` returned, and return it as it is. */
	observe: (next) => {
		const n = next();
		n.catch(noop);
		return n;
	}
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
	},
	/** Return a promise derived from what `next()` returned. */
	derive: async (next) => next().then((value) => value),
	/** Catch what `next()` returned, and return it. */
	observe: async (next) => {
		const n = next();
		n.catch(noop);
		return n;
	}
};

/** The forms each kind of leaf is called with. */
export const FORMS = {
	sync: Object.keys(SYNC_FORMS),
	async: Object.keys(ASYNC_FORMS),
	asyncleaf: Object.keys(SYNC_FORMS)
};

/** The forms that hand a rejection of the wrapped call on to the caller: the call itself rejects. */
export const REJECTS = ["forward", "await", "derive", "observe"];

/**
 * The around hook registered on a kind of leaf, as the plain twin runs it too: handed `next` and the form.
 * @type {Record<string, function(Function, string): *>}
 */
export const HOOKS = {
	sync: (next, form) => SYNC_FORMS[form](next),
	async: async (next, form) => ASYNC_FORMS[form](next),
	asyncleaf: (next, form) => SYNC_FORMS[form](next)
};

/**
 * The leaves of a kind of file.
 * @param {string} kind - `sync`, `async` or `asyncleaf`.
 * @param {string} name - The file's name.
 * @returns {object} The leaves.
 */
export function leavesOfKind(kind, name) {
	return kind === "asyncleaf" ? asyncLeavesOf(name) : leavesOf(name);
}

/**
 * Register the around hooks on a group's leaves (`<group>.<kind>.*`).
 * @param {function(string, Function): *} on - Registers a hook.
 * @param {string} group - `host` or `module`.
 * @returns {void}
 */
export function register(on, group) {
	for (const which of ["handled", "unhandled", "late"]) {
		on(`${group}.sync.${which}:around`, ({ next, args }) => HOOKS.sync(next, args[0]));
		// An `async` handler, as the twin's hook is (see HOOKS.async).
		on(`${group}.async.${which}:around`, async ({ next, args }) => ASYNC_FORMS[args[0]](next));
		on(`${group}.asyncleaf.${which}:around`, ({ next, args }) => HOOKS.asyncleaf(next, args[0]));
	}
}
