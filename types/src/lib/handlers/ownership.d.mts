/**
 * The mark an ownership entry is identified by when a carried creation is placed beneath what the replaced
 * tree's stack held (#1736): the entry's module over its source. A host-absent tombstone's module is the
 * marker symbol (#1710), which reads as its description — one renderer answers the mark at both ends, where
 * the marks are built from the replaced record and where they are matched against the fresh stack, so the
 * tombstone the delete left is named the same way in both.
 * @param {object} entry - The ownership entry.
 * @returns {string} The mark.
 * @public
 *
 * @example
 * beneathMarkOf(entry); // "base_slothlet/loaded", or "host absent/core" for a tombstone
 */
export function beneathMarkOf(entry: object): string;
/**
 * The members a bookkeeping walk lists at a node: the ones the node's shell holds beside the ones the module's own
 * value holds, read with no gate and none of the module's code run. A walk never lists through the wrapper's gated
 * listing: a listing with no attributed caller is refused outright on a module-private member (#508), and a closed
 * node's fixed member may only be described with its value or refused with a throw (#603) — so enumerating
 * the wrapper crashed the open on a module that freezes what it exports (#2688), and the same walk at an
 * `api.add()` crashed the composition the same way. A node with no object or function impl of its own (a lazy
 * folder before its load, a node fronting a module's own Proxy) lists through the wrapper's own listing, whose scan
 * names and queues answer there.
 * @param {object} api - The node being walked (its wrapper proxy).
 * @param {object|null} inner - The wrapper behind it (from `resolveWrapper`), or null for a value no node fronts.
 * @returns {Array<string>} The member keys, the shell's then the impl's, without repeats.
 * @internal
 */
export function walkListedMembers(api: object, inner: object | null): Array<string>;
/**
 * The descriptor a bookkeeping walk reads for a member it listed: the shell's own, or the module's own value's when
 * the shell holds none — read with no gate, as the listing is. The revert walks keep to the enumerable members, so a
 * descriptor the walk cannot read as enumerable (a getter with no stored member to revert) is passed by by the caller.
 * @param {object} api - The node being walked (its wrapper proxy).
 * @param {object|null} inner - The wrapper behind it (from `resolveWrapper`), or null for a value no node fronts.
 * @param {string} key - The member key.
 * @returns {object|undefined} The member's descriptor, or undefined when neither side holds one.
 * @internal
 */
export function walkMemberDescriptor(api: object, inner: object | null, key: string): object | undefined;
/**
 * The `source` of an ownership entry the registry records for a member module code created at runtime (see
 * `ApiManager#recordCreated`), and of the record a full-isolation run keeps for one its `self` created (see
 * `#runKept`). The one spelling of the word: every reader of it reads this constant.
 * @type {string}
 */
export const CREATED_SOURCE: string;
/**
 * Summary result of an unregister operation.
 * @typedef {Object} UnregisterResult
 * @property {string[]} removed - API paths that were removed.
 * @property {Array<{apiPath: string, restoredTo: string, wasCurrent: boolean}>} rolledBack - Entries that were rolled back
 *   to a previous owner; `wasCurrent` says whether the removed module's value was the live one there.
 */
/**
 * Tracks which modules own which API paths for hot reload and rollback
 * @class OwnershipManager
 * @extends ComponentBase
 * @public
 */
export class OwnershipManager extends ComponentBase {
    static slothletProperty: string;
    /**
     * Create an OwnershipManager instance.
     * @param {object} slothlet - Slothlet class instance.
     */
    constructor(slothlet: object);
    /** @type {Map<string, Set<string>>} */
    moduleToPath: Map<string, Set<string>>;
    /** @type {Map<string, Array<object>>} */
    pathToModule: Map<string, Array<object>>;
    realPlacements: number;
    /** @type {Map<string, number>} */
    moduleLoads: Map<string, number>;
    _unregisteredModules: any;
    moduleEndpoints: any;
    /** @type {Map<string, Set<string>>} */
    moduleMounts: Map<string, Set<string>>;
    /** @type {Map<string, Map<string, string>>} */
    placementModes: Map<string, Map<string, string>>;
    /** @type {Map<string, Map<string, number>>} */
    mountNumbers: Map<string, Map<string, number>>;
    exportIndex: any;
    cloneSources: any;
    /**
     * Index where each value of a freshly loaded module sits in that module's namespace (#484).
     * @param {string} filePath - Absolute path of the loaded file.
     * @param {object} mod - The module namespace as loaded (`import()` result, or the CJS loader's
     *   `{ default: module.exports, ...ownKeys }` namespace).
     * @returns {void}
     * @public
     *
     * @description
     * Wrappers built from this file later look their impl up here to learn their `exportPath` — the
     * access path within the namespace that produced the value (`["add"]`, `["default"]`,
     * `["default", "member"]`). A named export wins over the same value reached through `default`.
     * For a CommonJS module every path is rooted at `["default"]` (`module.exports`), since the
     * named keys a CommonJS namespace carries are copies of `module.exports`' own keys.
     *
     * @example
     * ownership.indexModuleExports("/abs/api/math.mjs", await import("/abs/api/math.mjs"));
     */
    public indexModuleExports(filePath: string, mod: object): void;
    /**
     * Whether `filePath` was loaded as a CommonJS module (its exports are `module.exports`) (#484).
     * @param {string} filePath - Absolute path of a loaded file.
     * @returns {boolean} True for a CommonJS module; false for ES modules and files never indexed.
     * @public
     *
     * @example
     * ownership.isCommonJSModule("/abs/api/text.cjs"); // true
     */
    public isCommonJSModule(filePath: string): boolean;
    /**
     * Record the per-key origins of a value composed from a module's exports (#484).
     * @param {string} filePath - Absolute path of the file the content was built from.
     * @param {object|Function} content - The composed content (a fresh namespace object, or a default
     *   export the named exports were attached onto).
     * @param {Object<string, string[]>|null} members - Composed key → the exportPath it came from.
     * @param {string[]|null} [self=null] - The content's own exportPath, when it is itself an export.
     * @returns {void}
     * @public
     *
     * @description
     * Flattening merges a module's default and named exports into one content value, so a key's
     * position under that content no longer tells where it came from. Recording the map lets a
     * wrapper built from the content hand each child — including a primitive child, which has no
     * identity to look up — its real exportPath.
     *
     * @example
     * ownership.recordComposedContent(file, content, { add: ["add"], VERSION: ["VERSION"] });
     */
    public recordComposedContent(filePath: string, content: object | Function, members: {
        [x: string]: string[];
    } | null, self?: string[] | null): void;
    /**
     * Remember that `clone` was cloned from `original`, so an origin lookup sees through the clone.
     * @param {*} clone - The clone.
     * @param {*} original - The value it was cloned from.
     * @returns {void}
     * @public
     *
     * @example
     * ownership.noteClone(copy, exported);
     */
    public noteClone(clone: any, original: any): void;
    /**
     * Look up where `value` sits in the module namespace of `filePath` (#484).
     * @param {string|null} filePath - File the value was loaded from.
     * @param {*} value - The value (or an eager-mode clone of it).
     * @returns {string[]|null} The exportPath, or `null` when the value is not a known export of that file.
     * @public
     *
     * @example
     * ownership.resolveExportPath("/abs/api/math.mjs", addFn); // ["add"]
     */
    public resolveExportPath(filePath: string | null, value: any): string[] | null;
    /**
     * Look up an export of `filePath` by the NAME it was placed under, confirmed by value (#484).
     * @param {string|null} filePath - File the value was loaded from.
     * @param {string} key - The key the value sits under in the composed api.
     * @param {*} value - The value itself; must be the value that export held (`Object.is`).
     * @returns {string[]|null} The exportPath, or `null` when `filePath` has no export of that name
     *   holding that value.
     * @public
     *
     * @description
     * For a value with no identity to look up — a primitive — merged into a namespace that several
     * files compose (a folder whose files flatten into it), where no per-key map was recorded for the
     * namespace itself. The value check keeps a same-named but different value from borrowing the path.
     *
     * @example
     * ownership.resolveExportPathByKey("/abs/api/tuning/tuning.mjs", "TUNE_STEP", 5); // ["TUNE_STEP"]
     */
    public resolveExportPathByKey(filePath: string | null, key: string, value: any): string[] | null;
    /**
     * Look up the per-key origins recorded for a composed content value (#484).
     * @param {string|null} filePath - File the content was built from.
     * @param {*} value - The content (or an eager-mode clone of it).
     * @returns {Object<string, string[]>|null} Composed key → exportPath, or `null`.
     * @public
     *
     * @example
     * ownership.resolveMemberExportPaths(file, content); // { add: ["add"] }
     */
    public resolveMemberExportPaths(filePath: string | null, value: any): {
        [x: string]: string[];
    } | null;
    /**
     * Read where the value currently at `apiPath` came from (#484).
     * @param {string} apiPath - API path to look up.
     * @returns {{moduleID: string, filePath: (string|null), exportPath: (string[]|null), members: (Object<string, string[]>|null)}|null}
     *   The current owner's origin, or `null` when nothing owns the path.
     * @public
     *
     * @description
     * `exportPath` is the access path within `filePath`'s module namespace that produced the value;
     * `null` when the value has no module origin (a runtime `self.X = value`, a synthetic in-memory
     * `api.add()`, a namespace container slothlet created). `members` carries per-key origins for a
     * value composed from several exports.
     *
     * @example
     * ownership.getOrigin("math.add"); // { moduleID, filePath: "/abs/api/math.mjs", exportPath: ["add"], members: null }
     */
    public getOrigin(apiPath: string): {
        moduleID: string;
        filePath: (string | null);
        exportPath: (string[] | null);
        members: ({
            [x: string]: string[];
        } | null);
    } | null;
    /**
     * Refresh the origin recorded for a module's entry at `apiPath` without touching its position,
     * source, or collision state — for a wrapper whose impl arrived after it was registered (lazy
     * materialization, hot reload).
     * @param {string} moduleID - Module whose entry to refresh.
     * @param {string} apiPath - API path of the entry.
     * @param {{filePath?: (string|null), exportPath?: (string[]|null), memberExportPaths?: (Object|null)}} origin - New origin.
     * @returns {void}
     * @public
     *
     * @example
     * ownership.refreshOrigin("base", "math.add", { filePath, exportPath: ["add"] });
     */
    public refreshOrigin(moduleID: string, apiPath: string, origin: {
        filePath?: (string | null);
        exportPath?: (string[] | null);
        memberExportPaths?: (Object | null);
    }): void;
    /**
     * Pin the entries at `apiPath` that record a live wrapper by reference to a snapshot of its impl,
     * before the wrapper's impl is replaced in place (#533).
     *
     * @description
     * A module that created a namespace records the namespace's own wrapper as its value, so its
     * contribution reads through to whatever impl the wrapper holds now. When a later module's function
     * is merged into that namespace, the wrapper's impl becomes that function; without a snapshot, a
     * rollback to the creating module would re-apply the function it never supplied.
     * @param {string} apiPath - API path of the entries.
     * @param {object} wrapper - The raw wrapper whose impl is about to change.
     * @param {*} impl - The wrapper's impl before the change.
     * @param {Function} resolve - Maps a recorded value to its raw wrapper (or null).
     * @returns {void}
     * @public
     *
     * @example
     * ownership.pinLiveEntries("plugins", wrapper, previousImpl, resolveWrapper);
     */
    public pinLiveEntries(apiPath: string, wrapper: object, impl: any, resolve: Function): void;
    /**
     * Record a module's mount endpoint (the apiPath it was loaded/added at).
     * This is the module's ownership root — the subtree it is allowed to write
     * to via `self.X = …`. Base modules use `"."`.
     * @param {string} moduleID - Module identifier.
     * @param {string} endpoint - Mount endpoint (`"."` for base modules).
     * @returns {void}
     * @public
     */
    public setModuleEndpoint(moduleID: string, endpoint: string): void;
    /**
     * Every live mount endpoint of a module (#625): one id may be mounted at several paths.
     * @param {string} moduleID - Module identifier.
     * @returns {string[]} The endpoints; empty when the module is not mounted.
     * @public
     */
    public getModuleMounts(moduleID: string): string[];
    /**
     * Forget one mount endpoint of a module (#625). When another mount remains and the recorded endpoint was this
     * one, the recorded endpoint becomes a remaining mount.
     * @param {string} moduleID - Module identifier.
     * @param {string} endpoint - The mount endpoint removed.
     * @returns {number} How many mounts the module has left.
     * @public
     */
    public releaseMount(moduleID: string, endpoint: string): number;
    /**
     * Look up a module's mount endpoint.
     * @param {string} moduleID - Module identifier.
     * @returns {string|undefined} The mount endpoint, or undefined if unknown.
     * @public
     */
    public getModuleEndpoint(moduleID: string): string | undefined;
    /**
     * Record the collision mode an `api.add()` places a module's content under at `endpoint` (#524).
     * @param {string} moduleID - Module identifier.
     * @param {string} endpoint - The add's mount path (`""` for a root-level add).
     * @param {string|null} collisionMode - The add's resolved collision mode. Only `"replace"` and
     *   `"merge-replace"` are recorded; any other value (or `null`) clears the endpoint's record.
     * @returns {string|null} The mode previously recorded for this endpoint, for a caller to restore
     *   with a second call when the add is abandoned.
     * @public
     *
     * @description
     * Under `"replace"`/`"merge-replace"` (`forceOverwrite` included) the incoming module's content is
     * what goes live at every path it provides. The registrations made while that content is built and
     * materialized — wrapper construction, lazy materialization, impl reassignment — come through the
     * generic `impl:created`/`impl:changed` subscribers, which otherwise only know the instance's default
     * collision mode and would record the incoming module as a merge loser wherever another module's
     * function already sits. {@link OwnershipManager#getPlacementMode} lets them register with the mode
     * that actually decided placement instead, including for a lazy leaf that materializes after the
     * add has returned.
     *
     * @example
     * const previous = ownership.setPlacementMode("shadow", "launcher.session", "replace");
     */
    public setPlacementMode(moduleID: string, endpoint: string, collisionMode: string | null): string | null;
    /**
     * Look up the collision mode a module's content at `apiPath` was placed under (#524).
     * @param {string} moduleID - Module identifier.
     * @param {string} apiPath - API path being registered.
     * @returns {string|null} `"replace"` or `"merge-replace"` when `apiPath` lies at or below an endpoint
     *   the module was added at under that mode (the deepest such endpoint wins); otherwise `null`.
     * @public
     *
     * @example
     * ownership.getPlacementMode("shadow", "launcher.session.store.create"); // "replace"
     */
    public getPlacementMode(moduleID: string, apiPath: string): string | null;
    /**
     * Give a module's mount at `endpoint` its placement number (#1464), as an add of it starts. Every entry the mount
     * pushes holds that number, the ones a lazy folder pushes when it loads later included, so a load never reads as
     * something placed after a value was written. A later add of the module at the same endpoint takes a new one.
     * @param {string} moduleID - Module identifier.
     * @param {string} endpoint - The mount path (`""` for a root-level add).
     * @returns {number|null} The number the mount held before, for {@link OwnershipManager#restoreMountNumber}.
     * @public
     *
     * @example
     * const previous = ownership.takeMountNumber("shadow", "launcher.session");
     */
    public takeMountNumber(moduleID: string, endpoint: string): number | null;
    /**
     * Put a mount's placement number back when the add that took a new one is abandoned.
     * @param {string} moduleID - Module identifier.
     * @param {string} endpoint - The mount path.
     * @param {number|null} previous - What {@link OwnershipManager#takeMountNumber} returned.
     * @returns {void}
     * @public
     *
     * @example
     * ownership.restoreMountNumber("shadow", "launcher.session", previous);
     */
    public restoreMountNumber(moduleID: string, endpoint: string, previous: number | null): void;
    /**
     * Register module ownership of API path with its value
     * @param {Object} options - Registration options
     * @param {string} options.moduleID - Module identifier
     * @param {string} options.apiPath - API path being registered
     * @param {*} options.value - The actual function/object being registered
     * @param {string} [options.source="core"] - Source of registration
     * @param {string} [options.collisionMode="error"] - Collision mode: skip, warn, error, merge, replace
     * @param {string} [options.filePath=null] - File path of the module source (for metadata tracking)
     * @param {string[]|null} [options.exportPath=null] - Access path within `filePath`'s module namespace
     *   that produced `value` (`["add"]`, `["default"]`, `["default", "member"]`); `null` when the value
     *   has no module origin (#484).
     * @param {Object<string, string[]>|null} [options.memberExportPaths=null] - Per-key exportPaths for a
     *   value composed from several exports (#484).
     * @param {boolean|string[]} [options.beneath=false] - Put the entry beneath what the stack already holds instead
     *   of on top of it: a creation put back under the contributions made over it (#1736). A list of
     *   `"moduleID/source"` marks names the entries the replaced tree's record showed BELOW the creation — the entry
     *   then goes directly above the topmost of them the stack holds now, beneath everything above them; `true` (or
     *   an empty list) puts it at the bottom of the stack, which is where it belongs when nothing stood below it.
     * @param {"structure"|"data"|null} [options.kind=null] - The kind of the value a writer places that the entry's own
     *   `value` does not carry (#1464): a value a write stores is data of that value, and its entry keeps no value of
     *   its own. Worked out from `value` when the caller does not name it.
     * @returns {Object|null} Registration entry or null if skipped
     * @public
     */
    public register({ moduleID, apiPath, value, source, collisionMode, filePath, exportPath, memberExportPaths, accessor, kind, beneath }: {
        moduleID: string;
        apiPath: string;
        value: any;
        source?: string | undefined;
        collisionMode?: string | undefined;
        filePath?: string | undefined;
        exportPath?: string[] | null | undefined;
        memberExportPaths?: {
            [x: string]: string[];
        } | null | undefined;
        beneath?: boolean | string[] | undefined;
        kind?: "structure" | "data" | null | undefined;
    }): Object | null;
    /**
     * The count of the loads of a module's own registrations (#1606): bumped when the module's own registration is
     * replaced — a reload, a cross-module `replace` taking its entries off the api, or a removal — and never when
     * another module merges onto its paths. What a getter of the module ran, and what a caller was told about its
     * unread getters, hold for the load they were decided in: the getter the node holds after the next load has not
     * run, whatever its predecessor did.
     * @param {string} moduleID - The module's id.
     * @returns {number} The load count, 0 before the module's first replacement.
     * @public
     *
     * @example
     * ownership.moduleLoadCount("module-a"); // 2 after two reloads
     */
    public moduleLoadCount(moduleID: string): number;
    /**
     * Count one more load of a module's own registrations (#1606), as a reload of it does
     * (see {@link OwnershipManager#moduleLoadCount}).
     * @param {string} moduleID - The module's id.
     * @returns {void}
     * @public
     */
    public noteModuleLoad(moduleID: string): void;
    /**
     * The entry of a path's history that is on the api now, as {@link OwnershipManager#getCurrentOwner} answers it for the
     * history the registry holds.
     * @param {Array<Object>} history - A path's entries, from {@link OwnershipManager#getPathHistory} or a snapshot of it.
     * @returns {Object|null} The entry, or null when none is on the api.
     * @public
     */
    public standingEntry(history: Array<Object>): Object | null;
    /**
     * Take the kinds of a module's entries from what a reload of the module places (#1464): a file may hold another kind
     * of value than it did. Each node of the fresh build says the kind of its path, as the value the module placed there,
     * before anything is composed onto it. A node that has not loaded says none: the module's entries there and below
     * have no kind until a load places their values.
     * @param {string} moduleID - The reloaded module.
     * @param {string} endpoint - Its mount path (`""` or `"."` for the root).
     * @param {*} fresh - What the reload built for the mount.
     * @returns {void}
     * @public
     *
     * @example
     * ownership.placeReloadedKinds("plugins", "plugins", freshApi); // t.mjs now exports a function: structure
     */
    public placeReloadedKinds(moduleID: string, endpoint: string, fresh: any): void;
    /**
     * What a closing of the node at `apiPath` touches (#1464): read from the kinds on the path's stack, which each entry
     * took from the value its writer placed and keeps until the entry goes. The top live entry decides when it replaced
     * what lies beneath it (an add under `replace`); entries that were merged are all live, so the node is structure when
     * any of them is. An entry that has no kind yet (a lazy node not loaded) counts as structure, as the stand-in does. An
     * entry a replace took off the api is not live, and one a merge lost counts only when it is all that is left, as the
     * owner of the path. A path with no live entry holds plain data.
     *
     * This does not ask which module owns the path ({@link OwnershipManager#getCurrentOwner} does): it asks whether any
     * module whose content is on the node, the owner or one merged beside it, put structure there.
     * @param {string} apiPath - The dotted api path the closing is at.
     * @param {number|null} [after=null] - For a node holding a value written at runtime: count only entries placed after
     *   the write (see {@link OwnershipManager#lastRank}).
     * @returns {"structure"|"data"} The node's kind.
     * @public
     *
     * @example
     * ownership.closeKindAt("data.cfg"); // "data": an object default closes as plain data does
     * ownership.closeKindAt("math"); // "structure": the folder, or the function a module exports, closes only with the option
     * ownership.closeKindAt("assigned.value"); // "data": no entry, a plain value
     */
    public closeKindAt(apiPath: string, after?: number | null): "structure" | "data";
    /**
     * The last placement number given (-1 before any entry): a value written now stands above every entry that has it or less.
     * @returns {number} The number.
     * @public
     */
    public lastRank(): number;
    /**
     * Whether closing a node is closing api structure (#1464): the node itself is judged, or for an alias the node it stands
     * for, never the path it was reached on.
     * 1. A node whose impl is another node (see `frontedNodeOf` in `#helpers/structure-close`) is that node.
     * 2. The node's own answer: a node a delete or a removal took off the api is judged by what stands at its path now
     *    (nothing standing there is data); a node that holds a value the api was handed by the entries mounted after the
     *    value was written (`entry.rank` above `handed.after`); a node that has not loaded is structure; any other node
     *    by the live entries at its own path, where a path with no entry is data unless slothlet made the node to hold a
     *    mount.
     * 3. Whatever that answer is, a node with structure standing below it can't be closed. The walk reads each member by its
     *    descriptor, so no getter runs, and takes only nodes that stand at this node's path plus the key, not the ones stored there from elsewhere.
     * A node a reader holds as it was (`readAs` gives its saved content) is judged by that content: the kind it had and
     * the members it held.
     * @param {object} wrapper - The node's wrapper.
     * @param {((function(object): (object|null))|null)} [readAs=null] - The saved content of a node, or null to read it as it is.
     * @returns {boolean} Whether the node is api structure.
     * @public
     */
    public nodeIsStructure(wrapper: object, readAs?: (((arg0: object) => (object | null)) | null)): boolean;
    /**
     * The node's own kind, apart from what stands below it: the answer of point 2 of
     * {@link OwnershipManager#nodeIsStructure}. A closing made now reads it, and so does what is saved of a node for a
     * reader that holds it as it was.
     * @param {object} wrapper - The node's wrapper.
     * @returns {"structure"|"data"} The node's kind.
     * @public
     *
     * @example
     * ownership.ownKind(resolveWrapper(api.data.cfg)); // "data": an object default closes as plain data does
     */
    public ownKind(wrapper: object): "structure" | "data";
    /**
     * Set the kind of a module's entry at `apiPath` once the node it stands for has loaded (#1464): the only change an
     * entry's kind meets after it is pushed, and only for an entry that had none (a lazy node not loaded when its entry
     * was pushed).
     * @param {string} apiPath - The dotted api path the node stands at.
     * @param {string} moduleID - The module whose entry holds the kind.
     * @param {"structure"|"data"|null} kind - The kind of what the load found.
     * @returns {void}
     * @public
     */
    public settleKind(apiPath: string, moduleID: string, kind: "structure" | "data" | null): void;
    /**
     * Mark every entry at `apiPath` and below as taken off the api by a cross-module `replace`.
     * @param {string} apiPath - The member the replace removed from the live api; `""` for every path.
     * @param {string} byModuleID - The module whose `replace` removed it.
     * @param {Set<string>|null} [keys=null] - Only the members of `apiPath` under these keys, and what is below them; the
     *   path itself is left as it is. A replace that takes several members off one container marks them in one walk.
     * @returns {void}
     * @public
     *
     * @description
     * A `replace` swaps a namespace's surface for the incoming module's: a member only the earlier module
     * provides leaves the api, but its entries stay on record so removing the replacing module can put it back.
     * While it is off the api nobody owns the path — whoever's value is live owns it, and none is — so the
     * entries are flagged and skipped as current until {@link OwnershipManager#unshadowSubtree}.
     *
     * @example
     * ownership.shadowSubtree("p.shared.count", "b");
     */
    public shadowSubtree(apiPath: string, byModuleID: string, keys?: Set<string> | null): void;
    /**
     * Clear the flag {@link OwnershipManager#shadowSubtree} set for `byModuleID` at `apiPath` and below: the member
     * is back on the api.
     * @param {string} apiPath - The member put back; `""` for every path.
     * @param {string} byModuleID - The module whose `replace` had removed it.
     * @returns {void}
     * @public
     *
     * @example
     * ownership.unshadowSubtree("p.shared.count", "b");
     */
    public unshadowSubtree(apiPath: string, byModuleID: string): void;
    /**
     * @param {string} moduleID - Module to unregister.
     * @returns {UnregisterResult} Removal summary.
     * @public
     *
     * @description
     * Removes all paths owned by the provided moduleID and reports removals and rollbacks.
     *
     * @example
     * const result = ownership.unregister("module-a");
     */
    public unregister(moduleID: string): UnregisterResult;
    /**
     * Block a moduleID from any further path registration without removing its current paths.
     *
     * @param {string} moduleID - Module to block from re-registration.
     * @returns {void}
     * @public
     *
     * @description
     * Sets the same async-race guard {@link OwnershipManager#unregister} sets, but standalone: the scoped
     * `remove(moduleID, apiPath)` path detaches nodes one at a time via {@link OwnershipManager#removePath}
     * and never calls `unregister`. Tearing down a lazy node materializes it, and that materialization can
     * register previously-unregistered descendants (a lazy submodule's leaves) AFTER the removal's target
     * list was computed — which, on a reload replay, leak back and resurrect the removed subtree. When a
     * scoped removal empties a module, call this BEFORE the walk so those late registrations are rejected
     * (register() returns null for a module in this set). Cleared on the next {@link OwnershipManager#clear}
     * (reload). Only for a full removal — a partial one keeps sibling paths that must still materialize.
     *
     * Because this is called only when the module is fully gone, it also drops its {@link OwnershipManager#moduleEndpoints}
     * entry — `removePath()` deletes the emptied `moduleToPath` set but not the endpoint, and `unregister()`
     * (the moduleID-only remove's analog) does delete it, so the scoped full-removal must too or a stale
     * endpoint leaks until the next reload.
     *
     * @example
     * ownership.markUnregistered("plugins-core");
     */
    public markUnregistered(moduleID: string): void;
    /**
     * Re-arm a moduleID for registration after a prior removal, for a deliberate new `api.add()`.
     * @param {string} moduleID - Module identifier about to be (re-)registered.
     * @returns {void}
     * @public
     *
     * @description
     * `register()`'s guard against `_unregisteredModules` (see its own doc comment) is meant to
     * reject a STALE, late-arriving registration from a removed module's own in-flight lazy
     * materialization — not to permanently block that moduleID from ever registering again. Without
     * this call, a deliberate `api.add()` reusing a moduleID that was previously removed had every
     * one of its registrations silently dropped (`register()` returns `null` unconditionally),
     * losing ownership tracking entirely for content that WAS actually assigned onto the live tree —
     * confirmed via a remove-then-re-add-same-moduleID repro (#372 review, suppressed finding on
     * ownership.mjs's merge-loss correction). Called at the very start of `addApiComponent()`, before
     * any registration for this build, so a genuinely new add's own registrations are never rejected;
     * a stale materialization from the module's PREVIOUS lifetime that fires after this point is a
     * separate, pre-existing race this call does not change the risk profile of.
     *
     * @example
     * ownership.clearUnregistered("plugins-core");
     */
    public clearUnregistered(moduleID: string): void;
    /**
     * @param {string} apiPath - API path to modify.
     * @param {string|null} [moduleID=null] - Module to remove (defaults to current owner).
     * @returns {{ action: "delete"|"none"|"restore", removedModuleId: string|null,
     * restoreModuleId: string|null, wasCurrent: (boolean|undefined) }} Action taken for the path; `wasCurrent` says whether the
     * removed entry was the path's current one.
     * @public
     *
     * @description
     * Removes a module owner from a specific API path. If the current owner is removed and
     * previous owners exist, the path is restored to the previous owner — unless a host delete stands over
     * what remains (#1710, see {@link OwnershipManager#isHostAbsent}): the delete retired it, so the answer is
     * `"delete"` (the path stays absent) while the tombstone and what the delete retired stay recorded. The
     * empty-stack `"delete"` is the same answer with nothing left recorded at all.
     *
     * @example
     * const result = ownership.removePath("plugins.tools", "module-a");
     */
    public removePath(apiPath: string, moduleID?: string | null): {
        action: "delete" | "none" | "restore";
        removedModuleId: string | null;
        restoreModuleId: string | null;
        wasCurrent: (boolean | undefined);
    };
    /**
     * Drop every module's entries for the paths strictly below `apiPath` (#799).
     * @param {string} apiPath - The path whose subtree left the api.
     * @returns {void}
     * @public
     *
     * @description
     * `remove(apiPath)` takes the whole live subtree off the api, whoever owns each node, while
     * {@link OwnershipManager#removePath} drops only the entry at the path itself. Without this, the entries below
     * stay recorded: a later add at the path stacks over them, and removing that add reverts its members to the
     * removed module's values instead of removing them.
     *
     * @example
     * ownership.removePath("extra", "base");
     * ownership.removeSubtree("extra"); // "extra.ping" is no longer anyone's
     */
    public removeSubtree(apiPath: string): void;
    /**
     * Drop every module's entries at `apiPath` and below: the namespace left the api because nothing was left in it.
     * @param {string} apiPath - The pruned namespace's path.
     * @returns {void}
     * @public
     *
     * @description
     * A removal that empties a namespace prunes it from the api. The owner of a path is whoever's value is live there,
     * and nothing is, so no module owns it any more. A module that later puts something there again (a reload or an
     * add) creates the namespace anew and owns it.
     *
     * @example
     * ownership.forgetPath("p"); // "p" is no longer anyone's
     */
    public forgetPath(apiPath: string): void;
    /**
     * Whether the host's delete of a member stands over `apiPath` above everything still live there (#1710).
     * @param {string} apiPath - The api path a removal or a lookup decides for.
     * @returns {boolean} True when a tombstone covers the path above its current entry: the path is absent,
     *   whatever its stack still records below the delete.
     * @public
     *
     * @description
     * Reads the stack order: the path's current entry is what a removal would restore to, and a tombstone pushed
     * after it — on the path itself or on an ancestor — retired it. Entries registered after the tombstone (a
     * re-add, a host write-back) stand above it and keep the path live.
     *
     * @example
     * ownership.isHostAbsent("pair.second"); // true after `delete api.pair.second`, false once something is added there again
     */
    public isHostAbsent(apiPath: string): boolean;
    /**
     * Record a host delete of the member at `apiPath` as an absent entry (a tombstone) on the path's ownership
     * stack (#1710).
     * @param {string} apiPath - The deleted member's api path.
     * @returns {void}
     * @public
     *
     * @description
     * The tombstone is a normal stack entry that owns nothing and holds nothing, and stack order decides
     * everything that follows: a host write-back or a re-add registers above it; a removal that unwinds to it
     * leaves the path absent (see {@link OwnershipManager#removePath}); removing everything above it never
     * resurrects what was below it. One delete of a container covers the paths under it — lookups climb to it
     * (see {@link OwnershipManager#isHostAbsent}). A delete a permission refused, one a run made in its own
     * tree, and a framework removal never reach here.
     *
     * @example
     * ownership.recordHostDelete("pair.second"); // an absent entry stacks over what the delete retired
     */
    public recordHostDelete(apiPath: string): void;
    /**
     * Mark the registrations made while this is in flight as real placements (#1710): an add mounting its
     * content, or a write that sticks going through a placement path. A real placement at a path the host's
     * delete holds absent stacks above the host-absent entry and is live; anything registered while the depth
     * is zero (a reload's re-mount, a lazy materialization, a confirming walk) is withheld there.
     * @returns {void}
     * @public
     *
     * @example
     * ownership.beginRealPlacement(); // the add's registrations are real placements
     * try { ... } finally { ownership.endRealPlacement(); }
     */
    public beginRealPlacement(): void;
    /**
     * Close one real placement opened with {@link OwnershipManager#beginRealPlacement} (#1710).
     * @returns {void}
     * @public
     */
    public endRealPlacement(): void;
    /**
     * Get current owner of API path
     * @param {string} apiPath - API path to check
     * @returns {Object|null} Current owner entry or null
     * @public
     */
    public getCurrentOwner(apiPath: string): Object | null;
    /**
     * The path segment a member key is recorded under: a string key without a dot is its own, a symbol key and a string
     * key holding a dot each get one of their own that no plain string key and no other member key shares, whatever the
     * key reads as. A dotted key joined into a path as it is would name two segments and land the member on a path that
     * also belongs to the members nested under its name (#2186).
     * @param {string|symbol} key - The member's key.
     * @returns {string} The segment.
     * @public
     */
    public segmentOf(key: string | symbol): string;
    /**
     * The member key a recorded path segment names (see {@link OwnershipManager#segmentOf}).
     * @param {string} segment - The segment.
     * @returns {string|symbol} The key.
     * @public
     */
    public keyOf(segment: string): string | symbol;
    /**
     * Record the impl an owner's own value holds, after the impl changed under the same owner (#2186).
     * @param {string} moduleID - The owner.
     * @param {string} apiPath - The owner's path.
     * @param {*} impl - The impl the owner's value now holds.
     * @returns {void}
     * @public
     */
    public refreshEntryImpl(moduleID: string, apiPath: string, impl: any): void;
    /**
     * Whether a module supplies the value live at a path. A path nothing is recorded at is any module's.
     * @param {string} apiPath - API path to check.
     * @param {string} moduleID - Module asked about.
     * @returns {boolean} True when the path's current entry is that module's, or there is none.
     * @public
     *
     * @example
     * ownership.suppliesValue("tree.tool", "F"); // true once F's function took the slot
     */
    public suppliesValue(apiPath: string, moduleID: string): boolean;
    /**
     * Get current value for API path
     * @param {string} apiPath - API path to check
     * @returns {*} Current value or undefined
     * @public
     */
    public getCurrentValue(apiPath: string): any;
    /**
     * Get all paths owned by module
     * @param {string} moduleID - Module to query
     * @returns {Array<string>} Array of API paths
     * @public
     */
    public getModulePaths(moduleID: string): Array<string>;
    /**
     * Get ownership history for path
     * @param {string} apiPath - API path to query
     * @returns {Array<Object>} Ownership history stack
     * @public
     */
    public getPathHistory(apiPath: string): Array<Object>;
    /**
     * The api paths whose stored history holds a creation record (see `CREATED_SOURCE`): the members a module created
     * at runtime that are still recorded, whoever their parent belongs to. The reload's put-back is built from this
     * record, not from the kept-write list, so a creation comes back by its own record whatever carried it last.
     * @returns {string[]} The recorded creations' paths.
     * @public
     */
    public createdPaths(): string[];
    /**
     * The keys of `apiPath`'s own members the registry records a creation for (see {@link OwnershipManager#createdPaths}).
     * @param {string} apiPath - The path of the node.
     * @returns {string[]} The keys.
     * @public
     */
    public createdKeys(apiPath: string): string[];
    /**
     * The ownership history the registry itself holds for a path, whatever a run keeps for it (see
     * {@link OwnershipManager#getPathHistory}): a delete a full-isolation run made is replayed into the tree the run
     * gets while the run still holds its record, and the replay asks what the tree records, as a delete outside a run
     * does (#1736).
     * @param {string} apiPath - API path to query.
     * @returns {Array<Object>} Ownership history stack.
     * @public
     */
    public getStoredHistory(apiPath: string): Array<Object>;
    /**
     * The module the registry records as having created the member at `apiPath` (ApiManager#recordCreated writes the
     * record), for the creation that is on the api: the latest entry in the member's history that is a creation and
     * that no replace holds off the api. A later registration of the member (the node a write over it builds, a
     * reload, a module merged onto it) stands above the creation without taking it away. A creation another module's
     * replace hid is not what stands at the path, so it answers nobody until that module is removed. A delete forgets
     * the record (see `ApiManager#forgetCreated`), so a member created anew by someone else answers them. This is the
     * one place that says who created what stands at a path: the reload's put-back, the tree a run gets and the changes
     * a run carries into it all ask it.
     * @param {string} apiPath - The api path.
     * @returns {string|null} The creating module's id, or null when what stands there was not created at runtime.
     * @public
     *
     * @example
     * ownership.creatorOf("p.store.made"); // "C"
     */
    public creatorOf(apiPath: string): string | null;
    /**
     * Check if module owns path
     * @param {string} moduleID - Module to check
     * @param {string} apiPath - API path to check
     * @returns {boolean} True if module owns path
     * @public
     */
    public ownsPath(moduleID: string, apiPath: string): boolean;
    /**
     * Diagnostic summary of ownership: how many api paths are registered, how many each module owns, and the paths
     * more than one module holds (their owners, oldest first).
     * @returns {{ count: number, modules: Array<{ module: string, count: number }>, conflicts: Array<{ path: string[], owners: string[] }> }}
     *   The summary.
     * @public
     */
    public getDiagnostics(): {
        count: number;
        modules: Array<{
            module: string;
            count: number;
        }>;
        conflicts: Array<{
            path: string[];
            owners: string[];
        }>;
    };
    /**
     * Get ownership info for a specific API path
     * @param {string} apiPath - API path to check
     * @returns {Set<string>|null} Set of moduleIDs that own this path, or null if path not found
     * @public
     */
    public getPathOwnership(apiPath: string): Set<string> | null;
    /**
     * Recursively register API subtree with ownership
     * @param {object} api - API object or subtree
     * @param {string} moduleID - Module identifier (owner)
     * @param {string} path - Current API path
     * @param {object} [options] - Walk options.
     * @param {string} [options.collisionMode="merge"] - The collision mode the subtree was placed on the
     *   live api under. `"replace"`/`"merge-replace"` make `moduleID` the current owner of every path the
     *   walk reaches (#524); any other value only confirms the paths without changing their order.
     * @param {WeakSet} [options.visited] - Visited objects (prevents circular refs)
     * @returns {void}
     * @public
     *
     * @description
     * Registers entire API subtree structure with ownership manager.
     * Used during load, reload, and api.add to establish ownership relationships.
     *
     * Under `"replace"`/`"merge-replace"` the subtree's content is what is live at each of its paths, so the
     * walk also claims them: the module's entry is un-flagged as a merge loss and moved to the top of the
     * path's stack. That overrides registrations made while the add was in progress that do not reflect the
     * placement — in lazy mode the replaced module's wrappers are materialized during the collision and
     * register after the incoming module's own construction-time entries.
     *
     * @example
     * ownership.registerSubtree(api, "base_abc123", "");
     *
     * @example
     * ownership.registerSubtree(apiToMerge, "shadow", "launcher.session", { collisionMode: "replace" });
     */
    public registerSubtree(api: object, moduleID: string, path: string, { collisionMode, visited }?: {
        collisionMode?: string | undefined;
        visited?: WeakSet<any> | undefined;
    }): void;
    /**
     * Snapshot the entries moduleID currently owns, keyed by apiPath, for later restoration
     * @param {string} moduleID - Module identifier to snapshot.
     * @returns {Map<string, {value: *, filePath: (string|null), exportPath: (string[]|null), memberExportPaths: (Object|null), source: string, isMergeLoss: boolean}>}
     *   One entry per apiPath the module currently owns, capturing exactly the fields a duplicate
     *   registration can overwrite.
     * @public
     *
     * @description
     * Call this BEFORE a candidate build's construction (buildAPI) runs, so a later revert can tell
     * a path moduleID genuinely already owned (whose entry must be restored, not deleted) from one
     * the candidate build's own speculative registration fabricated (which must be deleted outright).
     *
     * @example
     * const snapshot = ownership.snapshotModuleEntries("same-mod");
     */
    public snapshotModuleEntries(moduleID: string): Map<string, {
        value: any;
        filePath: (string | null);
        exportPath: (string[] | null);
        memberExportPaths: (Object | null);
        source: string;
        isMergeLoss: boolean;
    }>;
    /**
     * Restore a single entry's value/filePath/source/isMergeLoss, undoing a later registration's
     * overwrite without changing its position in the ownership stack
     * @param {string} moduleID - Module identifier.
     * @param {string} apiPath - API path whose entry to restore.
     * @param {{value: *, filePath: (string|null), exportPath?: (string[]|null), memberExportPaths?: (Object|null), source: string, isMergeLoss: boolean}} snapshot -
     *   Prior field values, from {@link OwnershipManager#snapshotModuleEntries}.
     * @returns {void}
     * @public
     *
     * @example
     * ownership.restoreEntry("same-mod", "thing", snapshot.get("thing"));
     */
    public restoreEntry(moduleID: string, apiPath: string, snapshot: {
        value: any;
        filePath: (string | null);
        exportPath?: (string[] | null);
        memberExportPaths?: (Object | null);
        source: string;
        isMergeLoss: boolean;
    }): void;
    /**
     * Snapshot exactly one (apiPath, moduleID) pair's current entry — the single-path analog of
     * {@link OwnershipManager#snapshotModuleEntries}, for an internal candidate's own revert.
     * @param {string} apiPath - Full api path the candidate is about to (re-)contribute to.
     * @param {string} moduleID - Module identifier making the contribution.
     * @returns {{value: *, filePath: (string|null), exportPath: (string[]|null), memberExportPaths: (Object|null), source: string, isMergeLoss: boolean}|undefined}
     *   The prior entry's snapshot, or `undefined` if none exists yet.
     * @public
     *
     * @description
     * `ModesProcessor`'s internal collision branches each construct a `UnifiedWrapper` (firing
     * `impl:created` unconditionally) BEFORE `assignToApiPath()`'s real, per-call-aware collision
     * decision is known. The generic `impl:created` subscriber (`src/slothlet.mjs`) reacts to that
     * same construction and registers ownership using the INSTANCE's configured default mode,
     * clamped to `"replace"`/`"merge-replace"` only (never `"skip"`/`"warn"`/`"error"`, exactly like
     * `ModesProcessor#resolveOwnershipCollisionMode` clamps its own authoritative registration) —
     * so that call always succeeds, regardless of what the real per-call mode later turns out to
     * be. A `skip`/`warn`-rejected (or thrown) internal candidate therefore leaves a real,
     * unrevertable ownership entry behind unless the caller snapshots-before/restores-or-drops-after
     * around its own construction+assignment attempt (#372/#373 review, suppressed finding).
     *
     * @example
     * const priorEntry = ownership.snapshotPathEntry("thing.initialize", moduleID);
     * // ...wrapper construction + assignToApiPath() run...
     * if (!assigned) {
     *   if (priorEntry) ownership.restoreEntry(moduleID, "thing.initialize", priorEntry);
     *   else ownership.removePath("thing.initialize", moduleID);
     * }
     */
    public snapshotPathEntry(apiPath: string, moduleID: string): {
        value: any;
        filePath: (string | null);
        exportPath: (string[] | null);
        memberExportPaths: (Object | null);
        source: string;
        isMergeLoss: boolean;
    } | undefined;
    /**
     * Revert a speculative API subtree's ownership registrations
     * @param {object} api - API object or subtree (same shape registerSubtree() would have walked)
     * @param {string} moduleID - Module identifier whose speculative registrations to revert
     * @param {string} path - Current API path
     * @param {Map<string, {value: *, filePath: (string|null), source: string}>} priorEntries -
     *   Snapshot from {@link OwnershipManager#snapshotModuleEntries}, taken before the candidate
     *   build ran, of what moduleID already legitimately owned.
     * @param {WeakSet} [visited] - Visited objects (prevents circular refs)
     * @returns {void}
     * @public
     *
     * @description
     * Mirrors registerSubtree()'s traversal. A candidate build's wrapper construction fires
     * impl:created before the caller's own collision decision runs (buildAPI's apiPathPrefix
     * already targets the final mount path), so the framework's generic impl:created subscriber
     * (slothlet.mjs) auto-registers ownership for it — clamped to "merge" so it never throws —
     * even when that build is a hot-reload api.add() candidate still pending its own
     * setValueAtPath check. When that check then rejects the assignment under skip/warn, the live
     * api tree is untouched but the speculative registration is not (#366 review). At each level:
     * if `priorEntries` has this exact path, moduleID already owned it before this build — restore
     * its value/filePath/source (register()'s duplicate-entry path overwrote them unconditionally,
     * even for what turned out to be a rejected candidate), rather than deleting a genuine,
     * pre-existing registration. Otherwise the path is purely speculative — remove it outright.
     *
     * @example
     * const priorEntries = ownership.snapshotModuleEntries("same-mod");
     * // ...buildAPI runs, candidate is rejected...
     * ownership.revertSpeculativeSubtree(apiToMerge, "same-mod", "thing", priorEntries);
     */
    public revertSpeculativeSubtree(api: object, moduleID: string, path: string, priorEntries: Map<string, {
        value: any;
        filePath: (string | null);
        source: string;
    }>, visited?: WeakSet<any>): void;
    /**
     * Revert every speculative registration currently on record for a module, driven by the
     * module's own current ownership state rather than a candidate api-tree reference
     * @param {string} moduleID - Module identifier whose speculative state to revert.
     * @param {Map<string, {value: *, filePath: (string|null), source: string, isMergeLoss: boolean}>} priorEntries -
     *   Snapshot from {@link OwnershipManager#snapshotModuleEntries}, taken before the candidate
     *   build ran.
     * @returns {void}
     * @public
     *
     * @description
     * {@link OwnershipManager#revertSpeculativeSubtree} needs a concrete api-tree value to walk —
     * fine when the caller has one (a rejected `skip`/`warn` candidate whose `apiToMerge` was still
     * built successfully). It has nothing to walk when `buildAPI()` or `setValueAtPath()` itself
     * THROWS (a genuine `collisionMode: "error"` collision, or any other failure) partway through —
     * the candidate's speculative registrations still exist (whatever fired `impl:created` before
     * the throw), but there may be no valid `newApi`/`apiToMerge` reference left to walk. This reads
     * `moduleToPath.get(moduleID)` directly instead: whatever paths this moduleID currently owns,
     * restore the ones already present in `priorEntries` and delete the rest — the same outcome as
     * `revertSpeculativeSubtree`, without needing the tree shape at all (#372 review).
     *
     * @example
     * const priorEntries = ownership.snapshotModuleEntries("same-mod");
     * try {
     *   // ...buildAPI/setValueAtPath run and throw...
     * } catch (err) {
     *   ownership.revertSpeculativeState("same-mod", priorEntries);
     *   throw err;
     * }
     */
    public revertSpeculativeState(moduleID: string, priorEntries: Map<string, {
        value: any;
        filePath: (string | null);
        source: string;
        isMergeLoss: boolean;
    }>): void;
    /**
     * Snapshot the ownership stacks at and under an api path, before a reload rebuilds a module there.
     * @param {string} apiPath - The reloaded module's endpoint ("" or "." for the root).
     * @returns {Map<string, Array<{entry: Object, isMergeLoss: boolean, shadowed: string|null}>>} Each
     *   path's stack, in order, with every entry's merge-loss flag and replace shadow as they were.
     * @public
     *
     * @description
     * Rebuilding a module constructs its wrappers afresh, and each construction registers the module
     * again under the instance's collision mode — which, under `replace`/`merge-replace`, moves it back
     * on top of paths another module had since overridden. The reload itself keeps those paths'
     * live values (#525), so {@link OwnershipManager#restoreStacks} puts their stacks back in order.
     */
    public snapshotStacks(apiPath: string): Map<string, Array<{
        entry: Object;
        isMergeLoss: boolean;
        shadowed: string | null;
    }>>;
    /**
     * Which modules' members stand beneath what stands at an api path (#1528), and so stay when that is taken off: the
     * ones under another module's, at the path and below it, and those of a folder above it that a cross-module `replace`
     * took off whole.
     * @param {string} apiPath - The path.
     * @returns {Array<{path: string, moduleID: string, whole: boolean}>} Each member's path and module, and whether
     *   everything below that path stands beneath as well.
     * @public
     *
     * @description
     * Beneath stand an entry a `replace` took off the api, one that lost a merge, and a leaf value under another module's
     * leaf value. Two namespaces at one path are both live. What a `replace` took off, it took with everything below, also
     * members that have not loaded and have no entry; the others say nothing of what is below them.
     *
     * @example
     * ownership.standingBeneath("m.sub"); // [{ path: "m.sub", moduleID: "mid", whole: true }]
     */
    public standingBeneath(apiPath: string): Array<{
        path: string;
        moduleID: string;
        whole: boolean;
    }>;
    /**
     * The entry that owned a path in a {@link OwnershipManager#snapshotStacks} snapshot.
     * @param {Array<{entry: Object, isMergeLoss: boolean}>|undefined} prior - One path's snapshotted stack.
     * @returns {Object|undefined} The owning entry, or undefined when the path had no stack.
     * @public
     */
    public snapshotOwnerEntry(prior: Array<{
        entry: Object;
        isMergeLoss: boolean;
    }> | undefined): Object | undefined;
    /**
     * The module that owned a path in a {@link OwnershipManager#snapshotStacks} snapshot.
     * @param {Array<{entry: Object, isMergeLoss: boolean}>|undefined} prior - One path's snapshotted stack.
     * @returns {string|undefined} The owning moduleID, or undefined when the path had no stack.
     * @public
     */
    public snapshotOwner(prior: Array<{
        entry: Object;
        isMergeLoss: boolean;
    }> | undefined): string | undefined;
    /**
     * Put back the ownership order a reload's rebuild disturbed, on every path the reloaded modules did
     * not own before the reload (#525): the entries' prior order, merge-loss flags, and who a replace had
     * shadowed them with, which the rebuild's replayed registrations lose (#2186).
     * @param {Map<string, Array<{entry: Object, isMergeLoss: boolean, shadowed: string|null}>>} snapshot - From
     *   {@link OwnershipManager#snapshotStacks}, taken before the rebuild.
     * @param {Set<string>} moduleIDs - The modules rebuilt in this reload cycle.
     * @returns {void}
     * @public
     *
     * @description
     * On a path another module owned, that module stays the owner: the entries that were on the stack
     * return to their prior order and merge-loss flags (keeping any value a rebuild refreshed, so a later
     * remove of the owner reverts to the reloaded module's current code), and an entry the rebuild added
     * goes beneath them. Paths the reloaded modules owned are left as the rebuild registered them.
     */
    public restoreStacks(snapshot: Map<string, Array<{
        entry: Object;
        isMergeLoss: boolean;
        shadowed: string | null;
    }>>, moduleIDs: Set<string>): void;
    /**
     * Clear all ownership data
     * @public
     */
    public clear(): void;
    /**
     * Export ownership state for preservation during reload
     * @returns {Object} Serializable ownership state
     * @public
     */
    public exportState(): Object;
    /**
     * Import ownership state from exported data
     * @param {Object} state - Previously exported state
     * @public
     */
    public importState(state: Object): void;
    #private;
}
/**
 * Summary result of an unregister operation.
 */
export type UnregisterResult = {
    /**
     * - API paths that were removed.
     */
    removed: string[];
    /**
     * - Entries that were rolled back
     * to a previous owner; `wasCurrent` says whether the removed module's value was the live one there.
     */
    rolledBack: Array<{
        apiPath: string;
        restoredTo: string;
        wasCurrent: boolean;
    }>;
};
import { ComponentBase } from "#factories/component-base";
//# sourceMappingURL=ownership.d.mts.map