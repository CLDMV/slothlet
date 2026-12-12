/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_namespace_read_only/lib/ops.mjs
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
 * @fileoverview The changes the namespace rows try, shared by the host side of the tests and by the fixture's module files.
 * Each change reports what happened instead of throwing, so one call can try several: `"done"`, or the code of the
 * error that refused it. A change a trap answers `false` to without an error reports `"ANSWERED_FALSE"`.
 */

/**
 * The error a `Reflect` call that answered `false` stands for.
 * @returns {Error} An error with the code `ANSWERED_FALSE`.
 * @example
 * throw answeredFalse();
 */
function answeredFalse() {
	const error = new Error("answered false");
	error.code = "ANSWERED_FALSE";
	return error;
}

/**
 * The changes, by name: each makes one change to `target` (the member `key` of it, or the target itself).
 * @type {Record<string, function(object, string): void>}
 */
export const OPERATIONS = {
	assign: (target, key) => {
		target[key] = "changed";
	},
	define: (target, key) => {
		Object.defineProperty(target, key, { value: "changed", configurable: true, writable: true, enumerable: true });
	},
	remove: (target, key) => {
		delete target[key];
	},
	setPrototype: (target) => {
		Object.setPrototypeOf(target, null);
	},
	reflectAssign: (target, key) => {
		if (!Reflect.set(target, key, "changed")) throw answeredFalse();
	},
	reflectDefine: (target, key) => {
		if (!Reflect.defineProperty(target, key, { value: "changed", configurable: true, writable: true, enumerable: true })) throw answeredFalse();
	},
	reflectRemove: (target, key) => {
		if (!Reflect.deleteProperty(target, key)) throw answeredFalse();
	},
	reflectSetPrototype: (target) => {
		if (!Reflect.setPrototypeOf(target, null)) throw answeredFalse();
	}
};

/**
 * The names of the changes.
 * @type {string[]}
 */
export const OPERATION_NAMES = Object.keys(OPERATIONS);

/**
 * Run a change and report its outcome.
 * @param {function(): void} change - The change.
 * @returns {string} `"done"`, or the error code it was refused with.
 * @example
 * attempt(() => { namespace.planted = 1; }); // "SLOTHLET_NAMESPACE_READ_ONLY"
 */
export function attempt(change) {
	try {
		change();
		return "done";
	} catch (error) {
		return error?.code ?? error?.name ?? String(error);
	}
}

/**
 * Walk a path of members down from a root.
 * @param {object} root - Where the walk starts.
 * @param {string[]} path - Member names.
 * @returns {*} What the path reaches.
 * @example
 * walk(namespace, ["permissions", "rules"]);
 */
export function walk(root, path) {
	let at = root;
	for (const name of path) at = at[name];
	return at;
}

/**
 * Make one change to the member `key` of what `path` reaches from `root`, and report the outcome.
 * @param {object} root - The namespace as the caller holds it.
 * @param {string[]} path - Members down to the target.
 * @param {string} key - The member changed.
 * @param {string} operation - Name of the change, one of {@link OPERATION_NAMES}.
 * @returns {string} `"done"`, or the error code it was refused with.
 * @example
 * change(self.slothlet, ["permissions"], "planted", "assign");
 */
export function change(root, path, key, operation) {
	return attempt(() => OPERATIONS[operation](walk(root, path), key));
}

/**
 * Make every change to one member and report each outcome.
 * @param {object} root - The namespace as the caller holds it.
 * @param {string[]} path - Members down to the target.
 * @param {string} key - The member changed.
 * @returns {Record<string, string>} Outcome by change.
 * @example
 * changeAll(self.slothlet, [], "pin");
 */
export function changeAll(root, path, key) {
	return Object.fromEntries(OPERATION_NAMES.map((operation) => [operation, change(root, path, key, operation)]));
}
