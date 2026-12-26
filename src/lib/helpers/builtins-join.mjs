/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/helpers/builtins-join.mjs
 *	@Date: 2026-11-30T22:22:00-08:00 (1796106120)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-26T09:54:01-08:00 (1798307641)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The registry `intrinsics.mjs` joined (`builtinsRegistry`), as the rest of slothlet asks of it: `front`
 * (make a Proxy enrolled with a record), `rawFront` (register a raw value with a record, so the wrappers dispatch on
 * it as a receiver without handing out a proxy, #2367), `engineOf` (the language's function behind a registry wrapper),
 * `registryFile` (the file whose frames are framework frames in every copy) and `ACCESS` (this copy's access classes);
 * and, for the host's tests only, `enableOffByDefaultHostsForTests`.
 *
 * @description
 * `intrinsics.mjs` joins the registry, with this copy's family table (`src/lib/patches/builtins/index.mjs`), before it
 * captures anything; this file adds no join of its own. When there is no registry this copy can use, `front` makes a
 * plain Proxy and `engineOf` answers every function as itself, which is what slothlet did before the registry.
 *
 * @module @cldmv/slothlet/helpers/builtins-join
 * @internal
 */

import { accessClasses, canonicalKey, internals as registryInternals } from "#helpers/builtins-registry";
import { builtinsRegistry, NativeProxy, Reflect, Objects, Arrays } from "#helpers/intrinsics";
import { guardInternal, isOwnTopLevelOf, ownBindingsRefusal } from "#helpers/instance-imports";
import FAMILIES from "#patches/builtins/index";
import { checkFrameworkScript } from "#helpers/framework-hashes";
// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();

/**
 * The registry this copy joined, or null when it runs with no brand coverage.
 * @type {object|null}
 * @internal
 */
const BUILTINS = builtinsRegistry;

/**
 * The URL of the registry's file (the creator's), whose frames are framework frames; null with no registry.
 * @type {string|null}
 * @internal
 */
export const registryFile = BUILTINS === null ? null : BUILTINS.file;

/**
 * What a record answers for a key it doesn't serve; a fresh sentinel nothing else returns when there is no registry.
 * @type {object}
 * @internal
 */
export const UNHANDLED = BUILTINS === null ? { __proto__: null } : BUILTINS.UNHANDLED;

/**
 * Each canonical key this copy's family files list, with its access class (`"read"`, `"write"`, `"classifier"`,
 * `"arg0-read"`, `"arg0-write"`): a frozen null-prototype object. A key the registry's creator wraps that this copy
 * doesn't list is declined by this copy's records.
 * @type {Readonly<Record<string, string>>}
 * @internal
 */
const ACCESS = accessClasses(FAMILIES);

/**
 * Each canonical key whose member calls back a function argument (`forEach`, a typed array's `map` or `sort`,
 * `getOrInsertComputed`), with that argument's index, from the `callbacks` of this copy's family files: a frozen
 * null-prototype object. A function passed to any other member, or at any other index, is a value the member stores or
 * looks up (a `Map` key, a `Set` member), never a callback.
 * @type {Readonly<Record<string, number>>}
 * @internal
 */
const CALLBACKS = callbackArguments(FAMILIES);

/**
 * The callback argument of each member a family table lists one for (see {@link CALLBACKS}).
 * @param {Array<*>} families - The table: host entries, or lists of them.
 * @returns {Readonly<Record<string, number>>} Canonical key → argument index.
 * @private
 */
function callbackArguments(families) {
	const out = { __proto__: null };
	const add = (entry) => {
		if (entry === null || typeof entry !== "object" || typeof entry.host !== "string") return;
		const callbacks = entry.callbacks;
		if (callbacks === undefined || callbacks === null) return;
		for (let ofIndex = 0, keys = Reflect.ownKeys(callbacks); ofIndex < keys.length; ofIndex++) {
			const index = callbacks[keys[ofIndex]];
			if (typeof index === "number") out[canonicalKey(entry.host, keys[ofIndex])] = index;
		}
	};
	for (let index = 0; index < families.length; index++) {
		const item = families[index];
		if (Arrays.isArray(item)) for (let at = 0; at < item.length; at++) add(item[at]);
		else add(item);
	}
	return Objects.freeze(out);
}

/**
 * The language's function behind a registry wrapper (a method, getter or constructor); anything else as it is.
 * @type {function(*): *}
 * @internal
 *
 * @example
 * WeakSetMethods.has(INTRINSICS, engineOf(fn));
 */
const engineOf = BUILTINS === null ? (fn) => fn : BUILTINS.engineOf;

/**
 * Make `new Proxy(target, handler)`, enrolled with `record` when this copy has a registry.
 * @type {function(object, object, object): object}
 * @internal
 */
const front = BUILTINS === null ? (target, handler) => new NativeProxy(target, handler) : BUILTINS.front;

/**
 * Register a raw value with a record, so the registry's wrappers dispatch on it as a receiver without handing out a
 * proxy (#2367): slothlet's child hand-out registers the built-in data members it hands out raw, and their brand calls
 * reach the record's `call`. A no-op when this copy runs with no brand coverage, where nothing dispatches.
 * @type {function(object, object): void}
 * @internal
 */
const rawFront = BUILTINS === null ? () => {} : BUILTINS.rawFront;

/**
 * Turn on, for tests only, hosts the family table ships off (such as `"Object.prototype"`) from the next install cycle
 * of a registry this copy's registry file made. Taken from the registry file once, here; the host gets it guarded.
 * @type {function(Array<string>): void}
 * @internal
 */
const { enableOffByDefaultHostsForTests } = registryInternals("lib/helpers/builtins-join");

/**
 * This file's internal bindings, for the files of slothlet's own that use them: each of those files takes them once, as
 * it loads, and anyone else is refused (see `ownBindingsRefusal` in `helpers/instance-imports`).
 * @param {string} consumer - The file asking: its path in slothlet's code folder, without its extension.
 * @returns {object} The bindings.
 * @internal
 */
export function internals(consumer) {
	if (
		!mayTakeInternals(consumer, [
			"lib/handlers/frame-placement",
			"lib/handlers/unified-wrapper/brand-record",
			"lib/handlers/unified-wrapper/membrane",
			"lib/handlers/unified-wrapper/nodes",
			"lib/handlers/unified-wrapper/root",
			"lib/handlers/unified-wrapper/rules",
			"lib/handlers/unified-wrapper/run",
			"lib/handlers/unified-wrapper/traps",
			"lib/handlers/unified-wrapper/values",
			"lib/handlers/unified-wrapper/views"
		])
	)
		throw ownBindingsRefusal("lib/helpers/builtins-join", import.meta.url);
	return { ACCESS, BUILTINS, CALLBACKS, engineOf, front, rawFront, registryFile, UNHANDLED };
}

/**
 * The files of slothlet's own that took this file's bindings (see {@link internals}). A `var` with no initializer, so a
 * file can take them before this file's top level has run, and that run does not reset what was taken.
 * @type {object|undefined}
 * @private
 */
var internalsTaken;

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

// The exports below answer slothlet's own files and the host only (see `guardInternal` in `helpers/instance-imports`).
// `registryFile` and `UNHANDLED` stay as they are: a URL, and the registry's own sentinel, which callers compare by
// identity.
/** @type {object|null} */
const guarded_BUILTINS = guardInternal(BUILTINS, "BUILTINS", import.meta.url);
/** @type {Readonly<Record<string, string>>} */
const guarded_ACCESS = guardInternal(ACCESS, "ACCESS", import.meta.url);
/** @type {typeof engineOf} */
const guarded_engineOf = guardInternal(engineOf, "engineOf", import.meta.url);
/** @type {typeof front} */
const guarded_front = guardInternal(front, "front", import.meta.url);
/** @type {typeof rawFront} */
const guarded_rawFront = guardInternal(rawFront, "rawFront", import.meta.url);
/** @type {typeof enableOffByDefaultHostsForTests} */
const guarded_enableOffByDefaultHostsForTests = guardInternal(
	enableOffByDefaultHostsForTests,
	"enableOffByDefaultHostsForTests",
	import.meta.url
);
export {
	guarded_BUILTINS as BUILTINS,
	guarded_ACCESS as ACCESS,
	guarded_engineOf as engineOf,
	guarded_front as front,
	guarded_rawFront as rawFront,
	guarded_enableOffByDefaultHostsForTests as enableOffByDefaultHostsForTests
};
