/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_namespace_read_only/lib/probe.mjs
 *	@Date: 2026-12-12T15:47:21-08:00 (1797119241)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T15:47:21-08:00 (1797119241)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What a module file does to `self.slothlet`, shared by the base and guest fixtures so the same code runs
 * as the root module and as a module mounted with `api.add`. Every function reports outcomes as `lib/ops.mjs` does.
 */
import { self } from "@cldmv/slothlet/runtime";
import { attempt, change, changeAll } from "./ops.mjs";

let hookOutcome = null;
let timerOutcome = null;

/**
 * One change, made straight away.
 * @param {string[]} path - Members down to the target.
 * @param {string} key - The member changed.
 * @param {string} operation - Name of the change.
 * @returns {string} The outcome.
 * @example
 * now(["permissions"], "planted", "assign");
 */
export function now(path, key, operation) {
	return change(self.slothlet, path, key, operation);
}

/**
 * Every change to one member, made straight away.
 * @param {string[]} path - Members down to the target.
 * @param {string} key - The member changed.
 * @returns {Record<string, string>} Outcome by change.
 * @example
 * nowAll([], "pin");
 */
export function nowAll(path, key) {
	return changeAll(self.slothlet, path, key);
}

/**
 * One change, made after the call has awaited.
 * @param {string[]} path - Members down to the target.
 * @param {string} key - The member changed.
 * @param {string} operation - Name of the change.
 * @returns {Promise<string>} The outcome.
 * @example
 * await afterAwait([], "planted", "assign");
 */
export async function afterAwait(path, key, operation) {
	await Promise.resolve();
	await new Promise((resolve) => setImmediate(resolve));
	return change(self.slothlet, path, key, operation);
}

/**
 * One change, made from a timer once the call has returned.
 * @param {string[]} path - Members down to the target.
 * @param {string} key - The member changed.
 * @param {string} operation - Name of the change.
 * @returns {Promise<string>} The outcome, once the timer ran.
 * @example
 * await inTimer([], "planted", "assign");
 */
export function inTimer(path, key, operation) {
	return new Promise((resolve) => {
		setTimeout(() => {
			timerOutcome = change(self.slothlet, path, key, operation);
			resolve(timerOutcome);
		}, 1);
	});
}

/**
 * An object whose getter makes one change when anything reads it.
 * @param {string[]} path - Members down to the target.
 * @param {string} key - The member changed.
 * @param {string} operation - Name of the change.
 * @returns {{outcome: string}} The object; reading `outcome` makes the change and gives its outcome.
 * @example
 * armGetter([], "planted", "assign").outcome;
 */
export function armGetter(path, key, operation) {
	return {
		get outcome() {
			return change(self.slothlet, path, key, operation);
		}
	};
}

/**
 * Register a hook whose handler makes one change when the call it names runs.
 * @param {string} pattern - Hook pattern, such as `probe.noop:before`.
 * @param {string[]} path - Members down to the target.
 * @param {string} key - The member changed.
 * @param {string} operation - Name of the change.
 * @returns {string} The outcome of registering the hook.
 * @example
 * armHook("probe.noop:before", [], "planted", "assign");
 */
export function armHook(pattern, path, key, operation) {
	hookOutcome = null;
	return attempt(() => {
		self.slothlet.hook.on(
			pattern,
			() => {
				hookOutcome = change(self.slothlet, path, key, operation);
			},
			{ id: "namespace-read-only-hook" }
		);
	});
}

/**
 * A call for the hook to run on.
 * @returns {string} Always `"noop"`.
 * @example
 * noop();
 */
export function noop() {
	return "noop";
}

/**
 * The outcome the hook made.
 * @returns {string|null} The outcome, or null when the hook has not run.
 * @example
 * hookResult();
 */
export function hookResult() {
	return hookOutcome;
}

/**
 * Hand out `self.slothlet` as the module reads it, for the host to use later.
 * @returns {object} The namespace.
 * @example
 * keep();
 */
export function keep() {
	return self.slothlet;
}

/**
 * Make one change to a namespace the host hands the module.
 * @param {object} held - A namespace, or something below it.
 * @param {string[]} path - Members down to the target.
 * @param {string} key - The member changed.
 * @param {string} operation - Name of the change.
 * @returns {string} The outcome.
 * @example
 * changeHeld(api.slothlet, [], "planted", "assign");
 */
export function changeHeld(held, path, key, operation) {
	return change(held, path, key, operation);
}

/**
 * What `self.slothlet.metadata.self()` answers inside a call of this module.
 * @returns {string[]} The path of the leaf that made the call.
 * @example
 * metadataSelf(); // ["probe", "metadataSelf"]
 */
export function metadataSelf() {
	return self.slothlet.metadata.self().path;
}

/**
 * Whether the namespace reads as it was built.
 * @returns {{planted: boolean, pin: string, keys: number}} What it reads.
 * @example
 * look();
 */
export function look() {
	return { planted: "planted" in self.slothlet, pin: typeof self.slothlet.pin, keys: Object.keys(self.slothlet).length };
}
