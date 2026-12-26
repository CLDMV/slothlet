/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/helpers/defaults.mjs
 *	@Date: 2026-09-07T09:49:38-07:00 (1788799778)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T00:19:50-08:00 (1796113190)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Single source of truth for default values shared across more than one compose-path
 * module. Each export here replaces what used to be an independently hand-typed literal duplicated
 * at every call site — change the value once, here, and every consumer moves with it. A value that
 * only one file ever reads belongs as a local constant in that file, not here.
 *
 * Also the backing content for the public `slothlet.defaults` namespace (attached in
 * `src/slothlet.mjs`): every export here is frozen and is the exact value the runtime reads — never
 * a duplicated literal — so `slothlet.defaults.<x>` can never drift from what slothlet itself does.
 * @module @cldmv/slothlet/helpers/defaults
 * @internal
 */
// The reserved-key Sets come from a module whose only import is helpers/intrinsics. index.mjs imports this file
// statically to attach `slothlet.defaults`, and index.cjs loads index.mjs through Node's
// synchronous require(esm), so this module's import graph must stay free of top-level await
// (the wrapper classes reach `helpers/platform`, which uses it).
import { internals as reservedKeysInternals } from "#helpers/reserved-keys";
import { internals as brandRecordInternals } from "#handlers/unified-wrapper/brand-record";
import { internals as frameworkInternalsInternals } from "#handlers/framework-internals";
import { concatLists, FunctionMethods, Objects, Reflect, setFrom, setToArray, TypeError } from "#helpers/intrinsics";
import { checkFrameworkScript } from "#helpers/framework-hashes";
// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();

// This file's share of #handlers/unified-wrapper/brand-record's internal bindings (taken once, as it loads).
const { enrollFront } = brandRecordInternals("lib/helpers/defaults");
const reservedKeysOwn = reservedKeysInternals("lib/helpers/defaults");
const { markSlothletProxy } = frameworkInternalsInternals("lib/helpers/defaults");

/**
 * The default `apiDepth` (directory-traversal depth) applied when a caller does not specify one.
 * Unbounded by default. The config normalizer ({@link module:@cldmv/slothlet/helpers/config}) is
 * what every real compose path reads — it resolves `config.depth` once and the mode processors
 * receive that already-normalized value. The mode processors' and the loader's own parameter
 * defaults exist only for the case where they are invoked directly, bypassing normalization (a
 * standalone call, a future direct consumer); they read this same constant so that case can never
 * silently disagree with the normalized default.
 * @type {number}
 */
export const DEFAULT_API_DEPTH = Infinity;

/**
 * How many levels of objects, the outermost counted, a value handed into a call or returned out of one is searched
 * for code when `permissions.search.depth` is not set. Read by the config normalizer and, for an instance with no
 * `permissions` config, by the searches themselves.
 * @type {number}
 */
export const DEFAULT_SEARCH_DEPTH = 4;

/**
 * How many own properties, all values of one search counted together, are read when `permissions.search.properties`
 * is not set. Read where {@link DEFAULT_SEARCH_DEPTH} is.
 * @type {number}
 */
export const DEFAULT_SEARCH_PROPERTIES = 512;

/**
 * The built-in `routines` list applied when a caller omits the `routines` config option entirely.
 * Each entry is `{ name, mode }` (bare mount-relative names, non-recursive, mode-defaulted `order`)
 * — see `docs/LIFECYCLE.md` ("Routines") for the full contract, including the `recursive`/`order`/
 * `destroy`-mode fields a caller-supplied entry may also set. Passing `routines` at all REPLACES
 * this list (it is the off-switch); a consumer that wants to extend rather than replace it spreads
 * this array: `slothlet.defaults.routines`.
 *
 * Frozen at every level (the array, and each entry object) so a consumer's spread copies the
 * entries by reference safely without risking a mutation here leaking across consumers.
 * @type {ReadonlyArray<{name: string, mode: "manual"|"startup"|"shutdown"|"destroy"}>}
 */
export const DEFAULT_ROUTINES = Objects.freeze([
	Objects.freeze({ name: "initialize", mode: "startup" }),
	Objects.freeze({ name: "shutdown", mode: "shutdown" })
]);

/**
 * Wrap a `Set` in a `Proxy` that blocks `add`/`delete`/`clear` — `Object.freeze()` on a `Set`
 * freezes only the object's own properties, never its internal mutable slots, so a "frozen" `Set`
 * can still be emptied or grown via its own methods. This is the only way to make a `Set`'s
 * *contents* actually immutable; reads (`has`, iteration, `size`, …) pass through to the real `Set`
 * unaffected.
 * @template T
 * @param {Set<T>} set - The `Set` to make read-only.
 * @returns {Set<T>} A `Set`-like object whose mutating methods throw; every read-only method and
 *   property behaves exactly like the original.
 * @example
 * const locked = freezeSet(new Set(["a"]));
 * locked.has("a"); // true
 * locked.add("b"); // throws TypeError
 * @internal
 */
function freezeSet(set) {
	// `Object.freeze()` on a Set has no own enumerable properties to lock, but it does flip
	// `[[Extensible]]` to false, which is what `Object.isFrozen()` actually checks — freezing the
	// target keeps that introspection honest. The Proxy layer below is what actually stops
	// `add`/`delete`/`clear`, which `Object.freeze()` alone never touches.
	Objects.freeze(set);
	// A brand call on the frozen Set reads it as its own methods do; `add`, `delete` and `clear` throw as they do.
	const frozenRoute = () => ({
		kind: () => "Set",
		method: (prop, fn, access) =>
			access === "read"
				? function (...args) {
						return Reflect.apply(fn, set, args);
					}
				: () => {
						throw new TypeError("This Set is frozen and cannot be mutated.");
					},
		getter: (prop, get) => Reflect.apply(get, set, [])
	});
	return markSlothletProxy(
		enrollFront(
			set,
			{
				get(target, prop) {
					if (prop === "add" || prop === "delete" || prop === "clear") {
						return () => {
							throw new TypeError("This Set is frozen and cannot be mutated.");
						};
					}
					const value = Reflect.get(target, prop, target);
					return typeof value === "function" ? FunctionMethods.bind(value, target) : value;
				}
			},
			frozenRoute
		)
	);
}

/**
 * The framework-reserved names the framework's own code looks up by name — names a module export can never
 * meaningfully claim because the framework's own wrapper machinery already owns them. Every other name that starts
 * with three underscores is reserved too (`isFrameworkName()` in `#helpers/reserved-keys` checks the prefix):
 * the wrapper's own `___` / `____` members carry it.
 *
 * Derived as the union of `ComponentBase.INTERNAL_KEYS` (wrapper state/control properties)
 * and `IMPL_METADATA_KEYS` (child-adoption metadata), combined here into one Set for convenient
 * introspection. Wrapped via {@link freezeSet} — `Object.freeze()` alone would leave `add`/
 * `delete`/`clear` callable, letting a consumer mutate this shared singleton (and corrupt what
 * every other consumer in the same process sees) despite it claiming to be frozen.
 * @type {ReadonlySet<string>}
 */
export const RESERVED_EXPORTS = freezeSet(
	setFrom(concatLists(setToArray(reservedKeysOwn.WRAPPER_INTERNAL_KEYS), setToArray(reservedKeysOwn.IMPL_METADATA_KEYS)))
);
