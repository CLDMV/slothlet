/**
 * Record that the accessor an object carries at a key was taken from `holder`, which keeps deciding what the accessor
 * is while it holds one there (see `implAccessorAt`).
 * @param {object} carrier - The object now carrying the accessor.
 * @param {PropertyKey} key - The member's key.
 * @param {object} holder - The object the accessor was taken from.
 * @returns {void}
 * @package
 *
 * @example
 * carryAccessorHolder(merged, "total", fileObject);
 */
export function carryAccessorHolder(carrier: object, key: PropertyKey, holder: object): void;
/**
 * The object the accessor an object carries at a key was taken from (see {@link carryAccessorHolder}).
 * @param {unknown} carrier - The object carrying the accessor.
 * @param {PropertyKey} key - The member's key.
 * @returns {object|undefined} The holder, or undefined when none was recorded for the key.
 * @package
 *
 * @example
 * carriedAccessorHolder(merged, "total") === fileObject; // true
 */
export function carriedAccessorHolder(carrier: unknown, key: PropertyKey): object | undefined;
/**
 * Whether a value is a layer {@link copyForComposition} or {@link relayer} returned.
 * @param {unknown} value - The value.
 * @returns {boolean} True for a composition layer.
 * @package
 *
 * @example
 * isCompositionLayer(copyForComposition(new Map(), { addsMembers: true })); // true
 */
export function isCompositionLayer(value: unknown): boolean;
/**
 * Whether a value is the layer a merge-replace holds a host-written object's members in (see {@link carryOver}),
 * or one laid again from such a layer. A node whose value is one carries those members (#1732).
 * @param {unknown} value - The value.
 * @returns {boolean} True for a carry layer.
 * @package
 *
 * @example
 * isCarryLayer(carryOver(mod.default, [["x", { value: 1 }]])); // true
 */
export function isCarryLayer(value: unknown): boolean;
/**
 * Whether a value is a plain object a write can carry members from: an object that is neither an
 * array nor a Proxy.
 * @param {unknown} value - The value.
 * @returns {boolean} True for such an object.
 * @package
 *
 * @example
 * isPlainHostObject({ x: 1 }); // true
 */
export function isPlainHostObject(value: unknown): boolean;
/**
 * Put a member on a value being composed. A layer holds it itself, by definition, so it never reaches the
 * value under the layer (a write to a member that value has would). Anything else takes an assignment.
 * @param {object|Function} target - The value being composed (a layer, or a copy the build owns).
 * @param {PropertyKey} key - Member name.
 * @param {unknown} value - Member value.
 * @returns {void}
 * @package
 *
 * @example
 * holdMember(moduleContent, "extra", mod.extra);
 */
export function holdMember(target: object | Function, key: PropertyKey, value: unknown): void;
/**
 * The keys a composition layer holds itself (the named exports composed onto it), in order. Every other
 * key the layer reports is answered by the value under it.
 * @param {object|Function} layer - A composition layer (see {@link isCompositionLayer}).
 * @returns {PropertyKey[]} The held keys; none for a value that is not a layer.
 * @package
 *
 * @example
 * layerHeldKeys(flatten.composeFunctionDefault(mod.default)); // ["extra"] once `extra` is composed onto it
 */
export function layerHeldKeys(layer: object | Function): PropertyKey[];
/**
 * Whether a value is one of the Proxies composition makes: a layer ({@link layerOver}) or a method read
 * through one, bound to the value it came from. Only the registries are read, so nothing of the value runs.
 * @param {*} value - The value.
 * @returns {boolean} True for a layer or a layer's bound method.
 * @internal
 *
 * @example
 * isCompositionProxy(layerOver({})); // true
 */
export function isCompositionProxy(value: any): boolean;
/**
 * The method a composition layer's bound form of it stands for: a method of the value under a layer is handed out
 * bound to that value, and is the value's own method all the same (#632).
 * @param {*} value - A value a layer handed out.
 * @returns {Function|undefined} The method behind it, or undefined for anything else.
 * @package
 *
 * @example
 * layerMethodOriginal(layer.get) === Map.prototype.get; // true for a layer over a Map
 */
export function layerMethodOriginal(value: any): Function | undefined;
/**
 * A display stand-in for the original a layer's bound form stands for, built fresh for every print (#632, #2070):
 * an object of its own whose one member is an inspect hook answering `util.inspect(original, the same options)`,
 * so the print reads as the plain member's and nothing of the original leaves the node — no kind, name, member or
 * descriptor of it is copied, nothing is cached or shared between prints or readers, and the stand-in holds
 * nothing callable or writable. A print runs nothing of the original beyond what plain util.inspect runs of it:
 * its getters run only where inspect is asked to read them (`getters: true`), as they would on the member itself.
 * @param {Function} original - The original function behind a bound form.
 * @returns {object} The display stand-in, fresh for this print.
 * @package
 *
 * @example
 * layerMethodShown(layerMethodOriginal(layer.get)) === layerMethodShown(layerMethodOriginal(layer.get)); // false
 * util.inspect(layerMethodShown(layerMethodOriginal(layer.get))); // "[Function: get]", as the member prints
 */
export function layerMethodShown(original: Function): object;
/**
 * Whether a composition layer answers `key` from the value under it, reading or writing it on that value, which is
 * the receiver its getters and setters run on: a key the layer neither holds itself nor hides (#632).
 * @param {object|Function} layer - A composition layer (see {@link isCompositionLayer}).
 * @param {PropertyKey} key - The key.
 * @returns {boolean} True when the value under the layer answers it; false for a value that is not a layer.
 * @package
 *
 * @example
 * layerForwards(flatten.composeFunctionDefault(mod.default), "name"); // true
 */
export function layerForwards(layer: object | Function, key: PropertyKey): boolean;
/**
 * The value under a composition layer: the module's own array or function, which takes an integrity
 * operation (seal, freeze) the layer itself refuses.
 * @param {object|Function} layer - A composition layer, or any other value.
 * @returns {object|Function} The value under a layer; any other value, unchanged.
 * @package
 *
 * @example
 * layerUnderlying(flatten.composeFunctionDefault(mod.default)) === mod.default; // true
 */
export function layerUnderlying(layer: object | Function): object | Function;
/**
 * Whether a value is, or fronts through the build's own layers, a Proxy that was revoked after it was held,
 * decided in a way a live Proxy's own traps can neither answer nor refuse (#2001): `Array.isArray` runs no
 * trap of a live Proxy — it reads the target through, as the language's own `IsArray` does — so a trap's own
 * throw can never stand in for a refusal, and a Proxy revoked after it was held refuses it as it refuses
 * every ask. It is the one ask of a Proxy that only a revoked one refuses, so a throw here is revocation,
 * and no throw is not. The layers the build put over the value come off first: their targets are the
 * framework's own shells, which answer, so the ask is of the value itself as far as it is reachable.
 * @param {*} value - The value asked.
 * @returns {boolean} True when the value is a Proxy revoked after it was held.
 * @package
 *
 * @example
 * const { proxy, revoke } = Proxy.revocable({}, {}); revoke();
 * isRevokedProxy(proxy); // true
 * isRevokedProxy(layerOver(proxy)); // true
 */
export function isRevokedProxy(value: any): boolean;
/**
 * The version of a module's value the build may change, without the change reaching the module's
 * export (see the module description for the rule).
 * @param {unknown} value - The module's value.
 * @param {object} [options={}] - Options.
 * @param {boolean} [options.addsMembers=false] - True when named exports will be added to the result,
 *   so a function, an array or a class instance needs a layer as well.
 * @returns {unknown} A copy, a layer, or `value` itself.
 * @package
 *
 * @example
 * const moduleContent = copyForComposition(mod.default, { addsMembers: true });
 * moduleContent.extra = mod.extra; // mod.default is unchanged
 */
export function copyForComposition(value: unknown, { addsMembers }?: {
    addsMembers?: boolean | undefined;
}): unknown;
/**
 * The object a copy {@link copyForComposition} made was copied from, so a node built from the copy can find the
 * module's own object behind it (a copy of a copy leads there in two steps).
 * @param {unknown} copy - A value.
 * @returns {object|undefined} The object it was copied from, or undefined for anything that is no such copy.
 * @package
 *
 * @example
 * copySourceOf(copyForComposition(mod.config)) === mod.config; // true
 */
export function copySourceOf(copy: unknown): object | undefined;
/**
 * The same layer laid over another value: what the layer holds and hides, over `underlying` (#597). Used where the
 * value a layer composes over is replaced by a stand-in for it.
 * @param {object} layered - A layer {@link copyForComposition} returned.
 * @param {object|Function} underlying - The value to lay it over.
 * @returns {object|Function} The new layer.
 * @package
 *
 * @example
 * const impl = layerOnto(layer, standIn);
 */
export function layerOnto(layered: object, underlying: object | Function): object | Function;
/**
 * Lay a layer again over the value a layer composes over, starting with `members` in their order; a
 * member the value itself holds keeps coming from the value, unless the layer being relaid held it over
 * the value's own. Members that layer hid stay hidden. Used where a folder's members must appear in
 * eager's order.
 * @param {object} layered - A layer {@link copyForComposition} returned, or a value to layer.
 * @param {Array<[PropertyKey, PropertyDescriptor]>} members - Members to start with, in order.
 * @returns {object} The new layer.
 * @package
 *
 * @example
 * const instance = relayer(impl, [["sib", { value: sib }], ["extra", { value: extra }]]);
 */
export function relayer(layered: object, members: Array<[PropertyKey, PropertyDescriptor]>): object;
/**
 * Lay a carry layer over the function a merge-replace brings, holding every member given, even one the
 * function itself holds — what `Object.defineProperty` would define on it (#1732). A function default
 * that came composed is already a layer: what it holds keeps coming first, and a member it already
 * holds wins over the carry's, so the carry never replaces the add's own member.
 * @param {object|Function} underlying - The incoming function, or the layer a composed function default
 *   already holds it in.
 * @param {Array<[PropertyKey, PropertyDescriptor]>} [members=[]] - The members to carry, in the order
 *   the host's object holds them.
 * @param {object} [options={}] - Options.
 * @param {boolean} [options.force=false] - Lay the layer even when there is nothing to carry: a
 *   function closed to new keys takes none of the host's members, and its carry layer is still
 *   what the node's writes and a remove's restore land on.
 * @returns {object|Function} The carry layer, or `underlying` when there is nothing to carry.
 * @package
 *
 * @example
 * const impl = carryOver(mod.default, [["x", { value: 1, writable: true, enumerable: true, configurable: true }]]);
 * impl.x; // 1, and mod.default is unchanged
 */
export function carryOver(underlying: object | Function, members?: Array<[PropertyKey, PropertyDescriptor]>, { force }?: {
    force?: boolean | undefined;
}): object | Function;
/**
 * This file's internal bindings, for the files of slothlet's own that use them: each of those files takes them once, as
 * it loads, and anyone else is refused (see `ownBindingsRefusal` in `helpers/instance-imports`).
 * @param {string} consumer - The file asking: its path in slothlet's code folder, without its extension.
 * @returns {object} The bindings.
 * @internal
 */
export function internals(consumer: string): object;
/**
 * What {@link module:@cldmv/slothlet/helpers/composition} answers when a node's hook ask proved its value a
 * Proxy revoked after it was held (#2001): the node holds no hook, and its print is the text plain JavaScript
 * shows for the value a plain object holds.
 * @type {symbol}
 * @package
 */
export const VALUE_REVOKED: symbol;
export { guarded_setApiNodeCheck as setApiNodeCheck };
/** @type {typeof setApiNodeCheck} */
declare const guarded_setApiNodeCheck: typeof setApiNodeCheck;
/**
 * Register how to recognize an api node (see {@link isApiNode}).
 * @param {function(unknown): boolean} check - Returns true for a slothlet wrapper proxy.
 * @returns {void}
 * @package
 *
 * @example
 * setApiNodeCheck((value) => proxyRegistry.has(value));
 */
declare function setApiNodeCheck(check: (arg0: unknown) => boolean): void;
//# sourceMappingURL=composition.d.mts.map