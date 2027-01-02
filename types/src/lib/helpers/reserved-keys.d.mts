/**
 * Whether a property name belongs to the framework rather than to a module's exports.
 *
 * @param {string|symbol} key - Property name to classify.
 * @returns {boolean} True when the name is reserved by the framework.
 * @package
 *
 * @description
 * Matched against the framework's own reserved names — {@link WRAPPER_INTERNAL_KEYS} (wrapper state
 * and control props) plus {@link IMPL_METADATA_KEYS} — never by underscore prefix. Every check of
 * whether a key is the framework's goes through here, so the rule cannot drift between sites. The documented hidden-entry
 * rule (docs/MODULE-STRUCTURE.md) hides `.`/`__`-prefixed FILES and FOLDERS; it says nothing about
 * export names, and a module that writes `export const __priv` has deliberately put that member on
 * its surface. Treating the prefix as internal silently dropped such exports from the composed api
 * in lazy mode while eager served them.
 *
 * @example
 * isFrameworkReservedKey("____childFilePaths"); // true
 * isFrameworkReservedKey("__priv"); // false — a module's own export
 */
export function isFrameworkReservedKey(key: string | symbol): boolean;
/**
 * The keys of a node, or of the value a reload puts on one, that are members: every own key but the framework's, the
 * non-enumerable and symbol-keyed ones among them. Every list a reload makes of a node's members is this one, so what it
 * sets aside, carries and drops cannot differ by the shape of a key.
 *
 * @param {object|Function} node - The node or value.
 * @returns {Array<string|symbol>} The member keys, in own-key order.
 * @package
 *
 * @example
 * memberKeys({ a: 1, [Symbol.for("b")]: 2 }); // ["a", Symbol(b)]
 */
export function memberKeys(node: object | Function): Array<string | symbol>;
/**
 * Whether a name a module supplies (an export, a file or folder, a member of an exported value, a mount-path segment)
 * carries the framework's prefix, three or more leading underscores.
 *
 * @param {string|symbol} name - The name.
 * @returns {boolean} True for a name only the framework's own members carry.
 * @package
 *
 * @description
 * An api node keeps its members as its own properties, beside the wrapper's own `___` / `____` members, so a module
 * member under such a name would stand in for one of the framework's. {@link isFrameworkReservedKey} names the ones
 * other code looks up and hides; this covers every name of the prefix, for the places a module's names enter the tree.
 *
 * @example
 * isFrameworkName("___createChildWrapper"); // true
 * isFrameworkName("__priv"); // false — a module's own name
 */
export function isFrameworkName(name: string | symbol): boolean;
/**
 * Whether a member a write would create on a node (a set, a definition through any trap, a member of a value adopted
 * as the node's) carries the framework's prefix, so the node must not take it.
 *
 * @param {string|symbol} name - The member's name.
 * @returns {boolean} True for every name with the prefix but the impl metadata (`____filePath` and the like), which the
 *   framework itself carries on a module's value.
 * @package
 *
 * @example
 * isFrameworkMemberName("___createChildWrapper"); // true
 * isFrameworkMemberName("____filePath"); // false — impl metadata
 */
export function isFrameworkMemberName(name: string | symbol): boolean;
/**
 * The literal prefix of a write rule's path pattern: its segments before the first one holding a glob character.
 * @param {string} pattern - The path pattern (`victim.store.*`).
 * @returns {string[]} The literal segments (`["victim", "store"]`).
 * @example
 * writeTargetLiteralPrefix("victim.**"); // ["victim"]
 */
export function writeTargetLiteralPrefix(pattern: string): string[];
/**
 * Whether a write rule's path pattern names the framework's own: its namespace or root functions as the first
 * segment, or one of its internal keys as any segment. Such a target is the host's alone (#625).
 * @param {string} pattern - The path pattern.
 * @returns {boolean} Whether it names the framework's own.
 * @example
 * isFrameworkWriteTarget("slothlet.**"); // true
 * isFrameworkWriteTarget("victim.**.____state"); // true
 */
export function isFrameworkWriteTarget(pattern: string): boolean;
/**
 * A member's value when the member holds data, read from its descriptor; `undefined` for an accessor.
 *
 * Walks over the api tree that look for wrappers still loading (draining loads on mount) read
 * members this way: a getter holds no load in flight, and it is the module's own code, which runs when something
 * reads it, as that reader — never as a side effect of the framework walking the tree (#597).
 *
 * @param {object|Function} owner - The object holding the member.
 * @param {string|symbol} key - The member.
 * @returns {*} Its value, or `undefined` for an accessor.
 * @internal
 *
 * @example
 * dataMemberOf({ get x() { return 1; }, y: 2 }, "y"); // 2 — and "x" gives undefined without running the getter
 */
export function dataMemberOf(owner: object | Function, key: string | symbol): any;
/**
 * Take a member off a node that is going away. A member defined non-configurable can't be deleted and stays where it is,
 * so the removal or invalidation under way carries on.
 * @param {object} owner - The node's wrapper.
 * @param {string|symbol} key - The member's key.
 * @returns {void}
 * @internal
 */
export function dropMember(owner: object, key: string | symbol): void;
/**
 * This file's internal bindings, for the files of slothlet's own that use them: each of those files takes them once, as
 * it loads, and anyone else is refused (see `ownBindingsRefusal` in `helpers/instance-imports`).
 * @param {string} consumer - The file asking: its path in slothlet's code folder, without its extension.
 * @returns {object} The bindings.
 * @internal
 */
export function internals(consumer: string): object;
/** @type {typeof WRAPPER_INTERNAL_KEYS} */
declare const guarded_WRAPPER_INTERNAL_KEYS: typeof WRAPPER_INTERNAL_KEYS;
/** @type {typeof IMPL_METADATA_KEYS} */
declare const guarded_IMPL_METADATA_KEYS: typeof IMPL_METADATA_KEYS;
/**
 * Property names reserved by the slothlet wrapper machinery — served as
 * `ComponentBase.INTERNAL_KEYS`; see that static for what each group is used for.
 * @type {Set<string>}
 */
declare const WRAPPER_INTERNAL_KEYS: Set<string>;
/**
 * Framework metadata that rides on a module implementation but is not an api member — served as
 * `IMPL_METADATA_KEYS` from `#handlers/unified-wrapper`. Matched by exact name, never by prefix.
 * @type {Set<string>}
 */
declare const IMPL_METADATA_KEYS: Set<string>;
export { guarded_WRAPPER_INTERNAL_KEYS as WRAPPER_INTERNAL_KEYS, guarded_IMPL_METADATA_KEYS as IMPL_METADATA_KEYS };
//# sourceMappingURL=reserved-keys.d.mts.map