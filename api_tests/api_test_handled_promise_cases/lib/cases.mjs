/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_handled_promise_cases/lib/cases.mjs
 *	@Date: 2026-11-30T21:28:15-08:00 (1796102895)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T22:32:05-08:00 (1796106725)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The leaves of the handled-promise cases, written against an api object, so the same code runs through slothlet (the
 * files under `api/` pass `self`) and as plain JavaScript (the test passes the files' plain twins).
 * @module api_test_handled_promise_cases/lib/cases
 */

/**
 * A promise of a `Promise` subclass of the file's own.
 */
export class Sub extends Promise {}

/**
 * The calls one file makes of another, given the api it reaches the other through.
 * @param {object} api - `self`, or the plain twin.
 * @returns {object} The calls.
 */
export function chainOf(api) {
	return {
		/** Return the other file's promise, which that file handled. */
		returnsHandled: () => api.source.handledEarly(),
		/** Return the other file's unhandled promise. */
		returnsUnhandled: () => api.source.unhandled(),
		/** Handle the other file's promise, then return it. */
		handlesThenReturns: () => {
			const q = api.source.unhandled();
			q.catch(() => {});
			return q;
		},
		/** Attach a handler and drop the result. */
		catches: () => {
			api.source.unhandled().catch(() => {});
			return "caught";
		},
		/** Await the call. */
		awaits: async () => {
			try {
				await api.source.unhandled();
			} catch {
				return "awaited";
			}
			return "fulfilled";
		},
		/** Drop a promise the other file handled. */
		dropsHandled: () => {
			api.source.handledEarly();
			return "dropped";
		},
		/** Drop a promise nobody handled. */
		dropsUnhandled: () => {
			api.source.unhandled();
			return "dropped";
		},
		/** Drop the promise a file not loaded yet returns, which it handled. */
		dropsFreshHandled: () => {
			api.fresh.handled();
			return "dropped";
		},
		/** Drop the promise a file not loaded yet returns, which nobody handled. */
		dropsFreshUnhandled: () => {
			api.fresh.unhandled();
			return "dropped";
		},
		/** Call the leaf exported as an object's default function, and hand back what it answers. */
		callsBoxed: (what) => api.boxed(what),
		/** Read a promise out of data another file returned, and drop it. */
		dropsHandledInData: () => {
			void api.source.handledInData().promise;
			return "dropped";
		},
		/** As above, for a promise nobody handled. */
		dropsUnhandledInData: () => {
			void api.source.unhandledInData().promise;
			return "dropped";
		}
	};
}
