/**
 * This file's internal bindings, for `helpers/builtins-join` only, which takes them once as it loads and hands the host a
 * guarded copy. Anyone else, and a second take, is refused. This file imports nothing, so the refusal is a plain
 * `TypeError` rather than slothlet's own error.
 * @param {string} consumer - The file asking: its path in slothlet's code folder, without its extension.
 * @returns {{enableOffByDefaultHostsForTests: function(Array<string>): void}} The bindings.
 * @internal
 */
export function internals(consumer: string): {
    enableOffByDefaultHostsForTests: (arg0: Array<string>) => void;
};
/**
 * The name a record receives for a member: `"Map.prototype.get"`, `"Map.prototype[Symbol.iterator]"`.
 * @param {string} host - The host path.
 * @param {string|symbol} key - The key (a symbol, or its `"Symbol.<name>"` spelling).
 * @returns {string} The canonical key.
 * @internal
 */
export function canonicalKey(host: string, key: string | symbol): string;
/**
 * Every member a family table wraps, by canonical key, with its access class.
 * @param {Array<*>} families - The table.
 * @returns {object} `{ [canonical]: class }`, frozen, no prototype.
 * @internal
 */
export function accessClasses(families: Array<any>): object;
/**
 * Create a registry over `root` (the global by default) from a family table, without publishing it.
 * @param {Array<*>} families - The family table (see the file's description).
 * @param {{root?: object, debug?: function(string): void}} [options] - The object host paths start from, and where
 *   one-line notes go (a host left alone, a key left alone).
 * @returns {object} The registry.
 * @internal
 */
export function createBuiltinsRegistry(families: Array<any>, options?: {
    root?: object;
    debug?: (arg0: string) => void;
}): object;
/**
 * Take the realm's registry, creating and publishing it from this copy's family table when there is none and the table
 * declares every family the registry wraps (an empty or partial table creates nothing and returns null).
 * @param {Array<*>} families - This copy's family table (used only when this copy creates the registry).
 * @param {{debug?: function(string): void}} [options] - Where one-line notes go.
 * @returns {object|null} The registry, or null when the one found is not a registry this copy can use, or there is
 *   none and this copy's table is incomplete (it then runs with no brand coverage and captures the built-ins live).
 * @internal
 */
export function joinBuiltinsRegistry(families: Array<any>, options?: {
    debug?: (arg0: string) => void;
}): object | null;
/**
 * The key the registry is published under on the global.
 * @type {symbol}
 * @internal
 */
export const REGISTRY_KEY: symbol;
/**
 * What a record's `kind()` may answer, and what each classifier answers for it.
 * @type {Array<string>}
 * @internal
 */
export const KINDS: Array<string>;
/**
 * Every Part A entry point (tier 2), as `[host, key]` in the declarations' spelling: `"globalThis"`, a dotted path
 * from the global, a Node builtin by specifier then a dotted path, `"process"`, the timer-handle prototypes, and the
 * function-constructor prototypes as `"%AsyncFunction.prototype%"` and the like. A well-known symbol is
 * `"Symbol.<name>"`. The registry answers these only through `isOriginal`, never with the function.
 * @type {Array<Array<string>>}
 * @internal
 */
export const TIER2_KEYS: Array<Array<string>>;
//# sourceMappingURL=builtins-registry.d.mts.map