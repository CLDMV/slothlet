/**
 * Whether a value is a Proxy the wrapper registry holds — a node's proxy, or a view of a node one of the
 * framework's own views stands for — or one of the framework's own views of its members (`self.slothlet.*`,
 * `shutdown`, `destroy`), from any instance: the registry and the framework-view table are statics of the
 * wrapper class, so an entry outlives the instance it was made for, and both are as answerable in the
 * browser as on Node.
 * @param {*} value - The value.
 * @returns {boolean} True for one of slothlet's own proxies. False before the wrapper class has built, which
 * is before anything of slothlet's own exists to be registered.
 * @internal
 *
 * @example
 * if (isWrapperRegistryProxy(value)) return value;
 */
export function isWrapperRegistryProxy(value: any): boolean;
/**
 * Whether a value is a stand-in a lazy node handed out for a member it has not loaded (#653): a change made through
 * one is made on the node it stands for once that node loads.
 * @param {*} value - The value.
 * @returns {boolean} True for a stand-in.
 * @internal
 *
 * @example
 * if (isLazyStandIn(parent)) parent = walkAgain();
 */
export function isLazyStandIn(value: any): boolean;
/**
 * The `then` an `await` of `value` would read: the first property named `then` along its prototype
 * chain, as a descriptor, so that a getter is never run to find it. A Proxy may report a prototype chain
 * that loops back (its own `getPrototypeOf` returning itself); the walk stops at the first object it has
 * already seen.
 * @param {object|Function} value - A value.
 * @returns {PropertyDescriptor|undefined} The `then` descriptor, or undefined when there is none.
 * @internal
 *
 * @example
 * findThen(Object.create({ then: 1 })); // { value: 1, writable: true, … }
 */
export function findThen(value: object | Function): PropertyDescriptor | undefined;
/**
 * Whether a `then` property makes its value awaitable (#571): a function, or a getter, which may return
 * one and is never run to find out. A `then` holding data does not, nor does a setter-only accessor, which
 * an `await` reads as `undefined`: an `await` passes such a value through. The one rule every `then` check
 * in slothlet applies.
 * @param {PropertyDescriptor|undefined} descriptor - The `then` descriptor (see {@link findThen}).
 * @returns {boolean} True for a callable `then` or a `then` getter.
 * @internal
 *
 * @example
 * isAwaitableThen({ value: { required: ["b"] } }); // false
 */
export function isAwaitableThen(descriptor: PropertyDescriptor | undefined): boolean;
/**
 * Whether a value holds or inherits a `then` that makes it awaitable (#571), found by descriptor (see
 * {@link findThen}) so that a getter is never run to find out.
 * @param {object|Function} value - A module's value (not a Proxy: a Proxy's traps are its own answer).
 * @returns {boolean} True when the `then` an `await` would read is a function or a getter.
 * @public
 *
 * @example
 * hasThenMember({ get then() { throw new Error(); } }); // true, and the getter does not run
 */
export function hasThenMember(value: object | Function): boolean;
/**
 * The error refusing a value whose `then` would make it awaitable where slothlet awaits it (#571), naming
 * where it was found.
 * @param {Function} SlothletError - The instance's error class.
 * @param {string} location - The api path, or file and export, of the value.
 * @returns {Error} A MODULE_THENABLE_EXPORT validation error.
 * @internal
 *
 * @example
 * throw thenableExportError(this.____SlothletError, "session");
 */
export function thenableExportError(SlothletError: Function, location: string): Error;
/**
 * Whether a module's value is a thenable, which an `await` or an async return would call: it holds or
 * inherits a `then` member (found by descriptor first, so a `then` getter is refused without running),
 * or reading `then` gives a function. The read only runs code when no descriptor names `then`
 * anywhere on the chain, which leaves a Proxy's `get` trap, the same read an `await` makes. No Proxy
 * brand check is needed, so the answer is the same in the browser, where there is none (#580 review).
 * @param {object|Function} value - A module's value.
 * @returns {boolean} True when `value` is thenable or names a `then` member.
 * @public
 *
 * @example
 * isThenableModuleValue(new Proxy({}, { get: (t, k) => (k === "then" ? () => {} : undefined) })); // true
 */
export function isThenableModuleValue(value: object | Function): boolean;
/**
 * Whether a value is an instance of a class: an object whose prototype is neither `Object.prototype`
 * nor `null` (plain objects) nor `Array.prototype`.
 * @param {unknown} value - Value to test.
 * @returns {boolean} True for a class instance.
 * @public
 *
 * @example
 * isClassInstance(new Map()); // true
 * isClassInstance({ a: 1 }); // false
 */
export function isClassInstance(value: unknown): boolean;
/**
 * Whether `key` is one of the names a wrapper answers itself when it has no member of that name
 * (`name`, `length`, `prototype`, …; see {@link WRAPPER_ANSWERED_PROPS}).
 * @param {string} key - Member name.
 * @returns {boolean} True for a wrapper-answered name.
 * @internal
 *
 * @example
 * isWrapperAnsweredName("name"); // true
 */
export function isWrapperAnsweredName(key: string): boolean;
/**
 * Read `key` off `container` as an api member: what `container[key]` holds, or `undefined` when there
 * is no member of that name.
 *
 * The two differ only for the names a wrapper answers itself (`name`, `length`, …; see
 * {@link WRAPPER_ANSWERED_PROPS}). `api.session.name` reads `"session"` when `session` has no `name`
 * member. That is the right answer for a caller asking what the node's name is, and the wrong one for
 * a caller deciding whether `session.name` is already taken: treating the string as an existing value
 * made `api.add("session.name", …)` refuse to mount, and a deeper mount path reject `session.name` as
 * not traversable (#571). Composition code that asks "is there a member here?" reads through this.
 *
 * An unloaded lazy wrapper's exports are unknown until it loads, so its own read is returned as-is. A
 * plain object's member is an own property: one it only inherits is not a member.
 * @param {object|Function} container - Api node (a wrapper proxy) or plain object to read from.
 * @param {string} key - Member name.
 * @returns {unknown} The member, or `undefined` when the wrapper would only answer `key` itself.
 * @internal
 *
 * @example
 * readApiMember(api.profile, "name"); // undefined — `profile` has no `name` member
 * api.profile.name; // "profile"
 */
export function readApiMember(container: object | Function, key: string): unknown;
/**
 * Whether an api node still holds any member, as the node itself holds them: the members on its wrapper and its
 * impl's own enumerable keys, whoever is running. Composition code deciding whether a namespace is empty asks this
 * instead of listing the node through a read: a listing made while a module's call is executing goes through that
 * module's view, which withholds the members the module may not read and resolves who is reading once for every
 * member it describes (#625). A plain object's own enumerable keys are its members.
 * @param {object|Function} node - Api node (a wrapper proxy) or plain object.
 * @returns {boolean} True when the node holds at least one member.
 * @internal
 *
 * @example
 * holdsApiMembers(api.plugins); // false once its last member is removed
 */
export function holdsApiMembers(node: object | Function): boolean;
/**
 * {@link readApiMember}, loading an unloaded lazy wrapper first when `key` is a name the wrapper
 * answers itself — the one case where an unloaded node cannot tell its own answer from a member of
 * that name (#571). Any other key is read without loading.
 *
 * The member comes back in an envelope: a lazy member is itself thenable (awaiting it loads it), so
 * resolving the promise with the member would load every node the read reaches.
 * @param {object|Function} container - Api node (a wrapper proxy) or plain object to read from.
 * @param {string} key - Member name.
 * @returns {Promise<{value: unknown}>} The member as `value`, or `undefined` when there is none.
 * @internal
 *
 * @example
 * const { value } = await loadApiMember(api.profile, "name"); // loads a lazy `profile`, then reads its `name` member
 */
export function loadApiMember(container: object | Function, key: string): Promise<{
    value: unknown;
}>;
/**
 * Whether `value` can be called: a plain function can; an api node can only when it is a callable
 * leaf, not a namespace. An unloaded lazy node is loaded first, since its callability is unknown until
 * then. `typeof` alone cannot tell — a lazy namespace is a function-typed proxy — so a root `shutdown/`
 * or `destroy/` folder was taken for a user lifecycle hook in lazy mode and calling it threw, where
 * eager (an object namespace) ignored it (#583).
 * @param {unknown} value - Candidate.
 * @returns {Promise<boolean>} True when `value` is callable.
 * @internal
 *
 * @example
 * if (await isCallableValue(slothlet.userHooks.shutdown)) await slothlet.userHooks.shutdown();
 */
export function isCallableValue(value: unknown): Promise<boolean>;
/**
 * This file's internal bindings, for the files of slothlet's own that use them: each of those files takes them once, as
 * it loads, and is given only the bindings it uses; anyone else is refused (see `ownBindingsRefusal` in
 * `helpers/instance-imports`).
 * @param {string} consumer - The file asking: its path in slothlet's code folder, without its extension.
 * @returns {object} The bindings.
 * @internal
 */
export function internals(consumer: string): object;
export { IMPL_METADATA_KEYS } from "#helpers/reserved-keys";
export namespace TYPE_STATES {
    let UNMATERIALIZED: any;
    let IN_FLIGHT: any;
}
import { isFrameworkReservedKey } from "#helpers/reserved-keys";
/** @type {typeof refusedChangeCount} */
declare const guarded_refusedChangeCount: typeof refusedChangeCount;
/** @type {typeof moduleMakerCount} */
declare const guarded_moduleMakerCount: typeof moduleMakerCount;
/** @type {typeof UnifiedWrapper} */
declare const guarded_UnifiedWrapper: typeof UnifiedWrapper;
/** @type {typeof resolveWrapper} */
declare const guarded_resolveWrapper: typeof resolveWrapper;
/**
 * How many refusals of queued changes an instance holds (see {@link takeRefusedChange}).
 * @param {object} slothlet - The instance.
 * @returns {number} The count.
 * @internal
 * @example
 * refusedChangeCount(slothlet); // 0
 */
declare function refusedChangeCount(slothlet: object): number;
/**
 * How many module records an instance holds (see {@link makerOf}).
 * @param {object} slothlet - The instance.
 * @returns {number} The count.
 * @internal
 * @example
 * moduleMakerCount(slothlet); // 3
 */
declare function moduleMakerCount(slothlet: object): number;
/**
 * Unified wrapper class that handles all proxy concerns in one place:
 * - ____impl pattern for reload support
 * - Lazy/eager mode materialization
 * - Recursive waiting proxy for deep lazy loading
 * - Context binding through contextManager
 *
 * @class
 * @extends ComponentBase
 * @public
 */
declare class UnifiedWrapper {
    /**
     * Whether `value` is a UnifiedWrapper instance itself, by the class's own brand: no Proxy passes it and none of a
     * Proxy's traps run to tell (#632), where `instanceof` would walk a node's prototype chain.
     * @param {*} value - The value.
     * @returns {boolean} True for a wrapper instance.
     * @private
     * @internal
     */
    private static ____isWrapperInstance;
    /**
     * @param {Object} slothlet - Slothlet instance (provides contextManager, instanceID, ownership)
     * @param {Object} options - Configuration options
     * @param {string} options.mode - "lazy" or "eager"
     * @param {string} options.apiPath - API path for this wrapper (e.g., "math.advanced.calc")
     * @param {Function|Object|null} [options.initialImpl=null] - Initial implementation (null for lazy mode)
     * @param {Function} [options.materializeFunc=null] - Async function to materialize lazy modules
     * @param {boolean} [options.isCallable=false] - Whether the wrapper should be callable
     * @param {string} [options.filePath=null] - File path of the module source
     * @param {string[]|null} [options.exportPath] - Access path within `filePath`'s module namespace
     *   that produced `initialImpl` (#484). When omitted it is looked up from the ownership export index
     *   by `initialImpl`'s identity; `null` records "no module origin".
     * @param {string} [options.moduleID=null] - Module identifier
     * @param {string} [options.sourceFolder=null] - Source folder for metadata
     * @param {Iterable<string>|null} [options.memberNames=null] - Names of the entries in this wrapper's
     *   folder (sanitized), when the build already listed them. A member by one of these names wins over
     *   anything the wrapper or its proxy target would answer for it (`session/name/` →
     *   `api.session.name`, `session/prototype/` → `api.session.prototype`), including before an
     *   unloaded lazy wrapper has loaded (#571), and is what the folder lists before it loads (#1248).
     * @param {Map<string, {names: Set<string>, sole: string|null, self: boolean, joined: boolean, folders: Map<string, object>}>|null} [options.entryFolders=null] -
     *   The folder entries of this wrapper's folder, when the build already scanned them (#1248): each
     *   subdirectory's member names, the file a subfolder composes as its own module (Rule 8, F05), whether
     *   a file's exports join the subfolder's own (`joined`, #2379), the subfolder's directory, and its own
     *   folder entries the same way. What a stand-in for a member of this folder lists while it
     *   has not loaded, since the stood-for wrapper does not exist yet; a file's exports are known only
     *   once its module loads, so files record nothing.
     * @param {string|null} [options.soleEntry=null] - The file this wrapper's folder composes as its own
     *   module (Rule 8, F05): its only file, with no subfolder beside it, neither named after the folder
     *   nor generically named. Its exports are the folder's members, known only once it loads, so its
     *   name is not one the folder lists before the load (#1248) — though it stays in `memberNames`,
     *   which decides member reads, not listings (#571).
     * @param {boolean} [options.selfFile=false] - Whether this wrapper's folder holds a file it composes as
     *   itself beside its other entries: a self-named or `addapi` file. What the folder loads as is then
     *   known only once it loads, so it lists the function form it stands in as before the load (#1293).
     * @param {boolean} [options.joinedFile=false] - Whether a file's exports join this wrapper's folder's own beside
     *   what the scan lists (#2379): a file named like the folder beside it in the folder's parent, or a generically
     *   named file that is the folder's only entry. Unknown until the folder loads.
     * @param {boolean} [options.__quiet=false] - Internal: the node stands for what a run held, so it emits no event and registers no owner.
     * @param {WeakSet<object>|null} [options.__adoptVisited=null] - Internal: one-shot cycle-guard set
     *   threaded through the eager child-adoption recursion so a self-referential value cannot recurse
     *   forever (#330). Set only on nested wrappers built during a single adopt traversal; null for a
     *   normal (root / reload) construction.
     * @param {boolean} [options.deferChildAdopt=false] - Internal: defer eager child adoption to first
     *   getTrap access (and propagate the deferral to descendants). Used for wrap-on-set of a
     *   user-assigned object so an arbitrarily deep runtime-grafted chain is wrapped one level per
     *   access instead of recursing synchronously through every level at assignment and overflowing
     *   the stack (#329 / #247 unbounded depth).
     * @param {{parent: object, key: PropertyKey, byIndex: boolean, sourceValue: *}|null} [options.__position=null] - Internal:
     *   set by ___createChildWrapper for a child whose path follows an array position; applied before the constructor
     *   adopts members, so the child's own members are built under the position-following path too.
     * @param {{after: number}|null} [options.handed=null] - Internal: the node holds a value the api was handed; `after` is the
     *   last placement number given when it was written. One object is shared by the node and every node made below it (#1464).
     * @param {boolean} [options.holdsMounts=false] - Internal: slothlet made the node to hold a mount (#1464).
     * @param {boolean} [options.belowData=false] - Internal: the node is a member of a value that is data (see `holdsData`) (#1464).
     * @param {boolean} [options.__unindexed=false] - Internal: the node stands for what a getter answered, or lies below
     *   one, so it is not indexed at its file nor recorded as its function's node.
     *
     * @description
     * Creates a unified wrapper instance for a specific API path. Extends ComponentBase
     * to access slothlet.contextManager, slothlet.instanceID, and slothlet.handlers.ownership.
     *
     * @example
     * const wrapper = new UnifiedWrapper(this.____slothlet, {
     * 	mode: "lazy",
     * 	apiPath: "math",
     * 	initialImpl: null,
     * 	materializeFunc: async () => import("./math.mjs")
     * });
     */
    constructor(slothlet: Object, { mode, apiPath, initialImpl, materializeFunc, isCallable, filePath, exportPath, moduleID, sourceFolder, memberNames, entryFolders, soleEntry, selfFile, joinedFile, __adoptVisited, __quiet, deferChildAdopt, __position, __unindexed, nullishDefault, recordsCreation, handed, holdsMounts, belowData }: {
        mode: string;
        apiPath: string;
        initialImpl?: Object | Function | null | undefined;
        materializeFunc?: Function | undefined;
        isCallable?: boolean | undefined;
        filePath?: string | undefined;
        exportPath?: string[] | null | undefined;
        moduleID?: string | undefined;
        sourceFolder?: string | undefined;
        memberNames?: Iterable<string> | null | undefined;
        entryFolders?: Map<string, {
            names: Set<string>;
            sole: string | null;
            self: boolean;
            joined: boolean;
            folders: Map<string, object>;
        }> | null | undefined;
        soleEntry?: string | null | undefined;
        selfFile?: boolean | undefined;
        joinedFile?: boolean | undefined;
        __quiet?: boolean | undefined;
        __adoptVisited?: WeakSet<object> | null | undefined;
        deferChildAdopt?: boolean | undefined;
        __position?: {
            parent: object;
            key: PropertyKey;
            byIndex: boolean;
            sourceValue: any;
        } | null | undefined;
        handed?: {
            after: number;
        } | null | undefined;
        holdsMounts?: boolean | undefined;
        belowData?: boolean | undefined;
        __unindexed?: boolean | undefined;
    });
    /**
     * Internal state accessor used by framework-internal code only.
     * Backed by the private `#internal` field - prototype property, not an own property,
     * so proxy invariants never apply and getTrap can legally return undefined for it.
     *
     * Uses a private-field brand check (`#internal in this`) so the getter is safe to
     * invoke with any receiver - including `UnifiedWrapper.prototype` itself during a
     * prototype chain walk via `Object.getPrototypeOf` - without throwing a TypeError.
     * Without the brand check, `Object.getPrototypeOf(proxy).____slothletInternal` would
     * throw because the prototype object was never constructed and has no `#internal` field.
     * @returns {Record<string, any>|undefined} Internal state container, or undefined for non-instances
     */
    get ____slothletInternal(): Record<string, any> | undefined;
    /**
     * Custom inspect output for Node.js `util.inspect`.
     *
     * Defined as an ordinary named method and wired to the `util.inspect.custom`
     * symbol via a prototype assignment after the class. A computed
     * `[util.inspect.custom]` member in the class body makes tsc emit a spurious
     * numeric index signature (`[x: number]`) into the generated `.d.mts`; an
     * ordinary named method emits cleanly instead.
     * @returns {*} The actual implementation for inspection.
     * @internal
     */
    ____inspectCustom(____depth: any, ____options: any, ____inspect: any): any;
    /**
     * Get current implementation
     * @returns {Function|Object|null} Current ____impl value
     * @public
     */
    public get ____impl(): Function | Object | null;
    #private;
}
/**
 * Resolves a value to its backing UnifiedWrapper instance.
 * Accepts a proxy registered via ___createProxy() or a raw UnifiedWrapper instance.
 * Returns null for any other value.
 *
 * @param {unknown} value - Value to resolve
 * @returns {UnifiedWrapper|null} The backing wrapper, or null
 *
 * @example
 * const wrapper = resolveWrapper(someProxy);
 * if (wrapper) wrapper.____slothletInternal.impl = newImpl;
 */
declare function resolveWrapper(value: unknown): UnifiedWrapper | null;
export { isFrameworkReservedKey, guarded_refusedChangeCount as refusedChangeCount, guarded_moduleMakerCount as moduleMakerCount, guarded_UnifiedWrapper as UnifiedWrapper, guarded_resolveWrapper as resolveWrapper };
//# sourceMappingURL=unified-wrapper.d.mts.map