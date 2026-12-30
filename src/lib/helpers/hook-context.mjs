/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/helpers/hook-context.mjs
 *	@Date: 2026-12-30T13:53:45-08:00 (1798667625)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-30T13:53:45-08:00 (1798667625)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The promise-hook guard's body: a hook a module installed is not handed a promise slothlet's own code
 * made (#1784). The loader's `import()` of a module file settles with the file's raw namespace, and its own chain hands
 * raw exports on through promises; a hook that collected one and awaited it held the raw exports past any deny rule.
 * @module @cldmv/slothlet/helpers/hook-context
 * @internal
 *
 * @description
 * A promise hook fires inside the promise's creation, so the guard decides as the promise is made, from the creation's
 * own stack (see `promiseCreatorIsModule` in `helpers/instance-imports`): a promise a module's or the host's code made
 * is handed, and recorded, so the callbacks that fire later hand it again; a promise slothlet's own code made is not
 * handed at all. The host's hooks are handed everything as before: the host owns the api and may hold raw exports.
 * Slothlet's own hooks are untouched: they hold the engine's registration functions as they were when slothlet loaded.
 * Whether the registering code is a module's is told from the stack, the way the import refusal tells an importer (see
 * `moduleStackCaller` in `helpers/instance-imports`). Like the other boundary patches this keeps cooperative code
 * correctly attributed; it is not a sandbox.
 */

import { internals as instanceImportsInternals, isOwnTopLevelOf, ownBindingsRefusal } from "#helpers/instance-imports";
import { listPush, Objects, Processes, WeakSet, WeakSetMethods } from "#helpers/intrinsics";
import { checkFrameworkScript } from "#helpers/framework-hashes";
// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();

const { moduleHookRegistrant, promiseCreatorIsModule } = instanceImportsInternals("lib/helpers/hook-context");

/**
 * The hook registration entry points as they were when this file loaded: the engine's own, or another copy's wrapper
 * when that one installed while this copy loaded (it passes this copy's calls through to what it wraps).
 * @type {{v8: object|null, asyncHooks: object|null}}
 * @private
 */
const NATIVE_REGISTRATIONS = (() => {
	const v8 = Processes.getBuiltinModule?.("node:v8")?.promiseHooks ?? null;
	const asyncHooks = Processes.getBuiltinModule?.("node:async_hooks") ?? null;
	return { v8, asyncHooks };
})();

/**
 * The wrappers this copy has installed, with the functions they took the place of, so `uninstall` restores exactly
 * what `install` replaced.
 * @type {Array<{host: object, key: string, original: Function, wrapper: Function}>}
 * @private
 */
const INSTALLED = [];

/**
 * The promises this copy's guarded hooks handed to a module's code: what init handed and recorded, the callbacks that
 * fire later hand again (a promise a module's hook is handed is one a module's or the host's code made — see
 * `promiseCreatorIsModule` in `helpers/instance-imports`).
 * @type {WeakSet<object>}
 * @private
 */
const HANDED_PROMISES = new WeakSet();

/**
 * Whether the code registering with a promise-hook entry point right now is a module's: the caller itself, decided by
 * the first frame below this walk's own and the wrappers' (see `moduleHookRegistrant` in
 * `helpers/instance-imports`) — Node's own registrations (its `async_hooks` machinery registering with
 * `v8.promiseHooks`) pass through unwrapped.
 * @returns {boolean} True when a module's code is registering.
 * @private
 */
function moduleRegistrant() {
	return moduleHookRegistrant();
}

/**
 * Hand or refuse the promise a hook callback is being handed, and record what init handed. `atInit` is the promise's
 * creation: the creator's first own frame decides (see `promiseCreatorIsModule` in `helpers/instance-imports`), and
 * what is handed is recorded so the callbacks that fire later hand the same promises. Later callbacks hand only what
 * init handed.
 * @param {Function} callback - The callback the registrant passed.
 * @param {boolean} atInit - True for `init`-shaped callbacks, false for the ones that fire later.
 * @returns {Function} The callback to register, or the one given when nothing is guarded.
 * @private
 */
function guardedHookCallback(callback, atInit) {
	if (typeof callback !== "function" || !moduleRegistrant()) return callback;
	return (promise, parent) => {
		if (promise === null || (typeof promise !== "object" && typeof promise !== "function")) return callback(promise, parent);
		if (!WeakSetMethods.has(HANDED_PROMISES, promise)) {
			if (atInit ? !promiseCreatorIsModule() : true) return;
			WeakSetMethods.add(HANDED_PROMISES, promise);
		}
		return callback(promise, parent);
	};
}

/**
 * Copy a hook's callback set, own string keys only: a spread walks the value with its iterator, which module code can
 * replace, so the copy reads the keys as they are.
 * @param {object} callbacks - The callback set.
 * @returns {object} The copy.
 * @private
 */
function copyCallbacksOf(callbacks) {
	const copy = {};
	const keys = Objects.keys(callbacks);
	for (let index = 0; index < keys.length; index++) copy[keys[index]] = callbacks[keys[index]];
	return copy;
}

/**
 * Wrap an `async_hooks` `createHook` callback set: its `init` is not handed a promise slothlet's own code made (a
 * `PROMISE` resource is the promise), when a module's code registered the hook. `before`/`after` are handed async ids,
 * which carry no promise, so they pass through.
 * @param {object} callbacks - The callbacks the registrant passed.
 * @returns {object} The callbacks to register, or the ones given when nothing is guarded.
 * @private
 */
function guardedAsyncCallbacks(callbacks) {
	if (callbacks === null || typeof callbacks !== "object" || typeof callbacks.init !== "function" || !moduleRegistrant()) return callbacks;
	const guarded = copyCallbacksOf(callbacks);
	guarded.init = (asyncId, type, triggerAsyncId, resource) => {
		if (type === "PROMISE" && resource !== null && (typeof resource === "object" || typeof resource === "function")) {
			if (!WeakSetMethods.has(HANDED_PROMISES, resource) && !promiseCreatorIsModule()) return;
			WeakSetMethods.add(HANDED_PROMISES, resource);
		}
		callbacks.init(asyncId, type, triggerAsyncId, resource);
	};
	return guarded;
}

/**
 * Wrap a `v8.promiseHooks.createHook` callback set: its `init` decides as the promise is made and records what it
 * hands; its `before`, `after` and `settled` hand again what init handed.
 * @param {object} callbacks - The callbacks the registrant passed.
 * @returns {object} The callbacks to register, or the ones given when nothing is guarded.
 * @private
 */
function guardedV8Callbacks(callbacks) {
	if (callbacks === null || typeof callbacks !== "object" || !moduleRegistrant()) return callbacks;
	const guarded = copyCallbacksOf(callbacks);
	if (typeof callbacks.init === "function") guarded.init = guardedHookCallback(callbacks.init, true);
	if (typeof callbacks.before === "function") guarded.before = guardedHookCallback(callbacks.before, false);
	if (typeof callbacks.after === "function") guarded.after = guardedHookCallback(callbacks.after, false);
	if (typeof callbacks.settled === "function") guarded.settled = guardedHookCallback(callbacks.settled, false);
	return guarded;
}

/**
 * Install the wrappers on the hook registration entry points: `v8.promiseHooks`' `onInit`, `onBefore`, `onAfter`,
 * `onSettled` and `createHook`, and `node:async_hooks`' `createHook`. Every entry point is restored at
 * {@link disableHookGuardPatching}.
 * @returns {void}
 * @internal
 */
export function enableHookGuardPatching() {
	const v8 = NATIVE_REGISTRATIONS.v8;
	if (v8 !== null) {
		const keys = ["onInit", "onBefore", "onAfter", "onSettled", "createHook"];
		for (let index = 0; index < keys.length; index++) {
			const key = keys[index];
			const original = v8[key];
			if (typeof original !== "function") continue;
			const wrapper =
				key === "createHook"
					? (callbacks) => original(guardedV8Callbacks(callbacks))
					: (callback) => original(guardedHookCallback(callback, key === "onInit"));
			v8[key] = wrapper;
			listPush(INSTALLED, { host: v8, key, original, wrapper });
		}
	}
	const asyncHooks = NATIVE_REGISTRATIONS.asyncHooks;
	if (asyncHooks !== null && typeof asyncHooks.createHook === "function") {
		const original = asyncHooks.createHook;
		const wrapper = (callbacks) => original(guardedAsyncCallbacks(callbacks));
		asyncHooks.createHook = wrapper;
		listPush(INSTALLED, { host: asyncHooks, key: "createHook", original, wrapper });
	}
}

/**
 * Restore every entry point {@link enableHookGuardPatching} wrapped, last first.
 * @returns {void}
 * @internal
 */
export function disableHookGuardPatching() {
	for (let index = INSTALLED.length - 1; index >= 0; index--) {
		const { host, key, original, wrapper } = INSTALLED[index];
		if (host[key] === wrapper) host[key] = original;
	}
	INSTALLED.length = 0;
}

/**
 * This file's own internals, handed to the files the {@link https://github.com/CLDMV/slothlet/issues/1784|#1784}
 * patch loads it from and refused to anyone else (see `ownBindingsRefusal` in `helpers/instance-imports`).
 * @param {string} consumer The patch-file key the caller was loaded with, or a helper file's own `#helpers/…` key.
 * @returns {{enableHookGuardPatching: Function, disableHookGuardPatching: Function}}
 * @internal
 */
export function internals(consumer) {
	if (!mayTakeInternals(consumer, ["lib/patches/promise-hooks"])) throw ownBindingsRefusal("lib/helpers/hook-context", import.meta.url);
	return { enableHookGuardPatching, disableHookGuardPatching };
}

/**
 * Whether a file may take this file's bindings: it is one of those listed, and has not taken them yet.
 * @param {string} consumer - The file asking.
 * @param {string[]} consumers - The files that take them.
 * @returns {boolean} True, once, for each file listed.
 * @private
 */
function mayTakeInternals(consumer, consumers) {
	if (internalsTaken === undefined) internalsTaken = { __proto__: null };
	let listed = false;
	for (let i = 0; i < consumers.length; i++) if (consumers[i] === consumer) listed = true;
	if (!listed || typeof consumer !== "string") return false;
	// Taken already: only a second evaluation of that very file, at its own top level, takes them again.
	if (internalsTaken[consumer] === true) return isOwnTopLevelOf(consumer);
	internalsTaken[consumer] = true;
	return true;
}

var internalsTaken;
