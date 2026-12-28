/**
 * The `source` of an ownership entry the registry records for a member module code created at runtime (see
 * `ApiManager#recordCreated`). The one spelling of the word: every reader of it reads this constant.
 * @type {string}
 */
export const CREATED_SOURCE: string;
/**
 * Summary result of an unregister operation.
 * @typedef {Object} UnregisterResult
 * @property {string[]} removed - API paths that were removed.
 * @property {Array<{apiPath: string, restoredTo: string, restoredOwner: ({moduleID: string, value: *, filePath: (string|null)}|null), wasCurrent: boolean}>} rolledBack - Entries that were rolled back
 *   to a previous owner; `wasCurrent` says whether the removed module's value was the live one there, and
 *   `restoredOwner` is the entry that was live there just before the removed entry's landing displaced it —
 *   the owner the restore takes its impl and its key order from.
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
    /** @type {Map<string, number>} */
    moduleLoads: Map<string, number>;
    _unregisteredModules: any;
    moduleEndpoints: any;
    moduleMounts: any;
    /** @type {Map<string, Map<string, string>>} */
    placementModes: Map<string, Map<string, string>>;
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
     * @param {string|null} [incoming=null] - The module whose content the wrapper is about to hold: its own
     *   entry keeps recording the wrapper, which then stands on that module's content (#2196).
     * @returns {void}
     * @public
     *
     * @example
     * ownership.pinLiveEntries("plugins", wrapper, previousImpl, resolveWrapper);
     */
    public pinLiveEntries(apiPath: string, wrapper: object, impl: any, resolve: Function, incoming?: string | null): void;
    /**
     * The mode a module's content at a path is recorded with when no add's own decision reaches the record: the mode of
     * the add that placed it (#524), else the instance's `replace`/`merge-replace`, else `merge`.
     * @param {string} moduleID - The module.
     * @param {string} apiPath - The path.
     * @returns {string} The mode.
     * @public
     *
     * @example
     * ownership.recordingMode("plugins-core", "plugins.tools");
     */
    public recordingMode(moduleID: string, apiPath: string): string;
    /**
     * Record one member a module's own build holds that no api node stands for: a getter or setter, or a `null` (#2196).
     * @param {string} moduleID - The module.
     * @param {string} apiPath - The member's path.
     * @param {PropertyDescriptor} descriptor - The member as the module wrote it.
     * @param {object|null} [home=null] - The node of the module's own build that holds it.
     * @returns {void}
     * @public
     *
     * @example
     * ownership.recordMember("plugins-core", "plugins.tools.total", Object.getOwnPropertyDescriptor(exported, "total"));
     */
    public recordMember(moduleID: string, apiPath: string, descriptor: PropertyDescriptor, home?: object | null): void;
    /**
     * The keys any module records directly below a path.
     * @param {string} apiPath - The namespace's path.
     * @returns {string[]} The keys.
     * @public
     *
     * @example
     * ownership.keysBelow("plugins.tools");
     */
    public keysBelow(apiPath: string): string[];
    /**
     * Drop a rebuilt module's entries at the members of a namespace its new build no longer has, with everything below
     * them (#2196). A member written at runtime stays, so does another mount of the module, and nothing a `replace`
     * of the module hid comes back.
     * @param {string} moduleID - The rebuilt module.
     * @param {string} apiPath - The namespace's path.
     * @param {string[]} freshKeys - The members the new build has there.
     * @param {string[]} previousKeys - The members the build before it had there: only one of these can be gone.
     * @returns {void}
     * @public
     *
     * @example
     * ownership.dropMissing("plugins-core", "plugins.tools", Object.keys(fresh), Object.keys(previous));
     */
    public dropMissing(moduleID: string, apiPath: string, freshKeys: string[], previousKeys: string[]): void;
    /**
     * Record what a module contributes at a path once its rebuild is applied (#2196): the node itself where the node stands
     * on it, its own value where another module's stands there, so a later remove finds this reload's code.
     * @param {string} moduleID - The reloaded module.
     * @param {string} apiPath - The api path.
     * @param {*} value - Its contribution.
     * @returns {void}
     * @public
     */
    public recordContribution(moduleID: string, apiPath: string, value: any): void;
    /**
     * Take the next mount rank, moving the counter on. Called at the synchronous entry of an add —
     * `addApiComponent`'s own, or a caller's that already awaits in front of it (the `api.add` facade,
     * a module mount), which hands the number in — so concurrent adds hold numbers in the order they
     * were invoked, whatever order their builds land (#2139). A number an add never arms is just
     * skipped.
     * @returns {number} The rank.
     * @public
     */
    public takeMountRank(): number;
    /**
     * Open a mount's placement: take the number that says when this mount's content lands, and hold it
     * for the registrations the mount makes until its add is done. Called once by the add, before it
     * places its content (#2139). The mount rank stays the start order; this is the landing order, and
     * merge loss and who is live read it — when adds overlap, the one that places first is the one the
     * live tree was composed from, whoever started first.
     * @param {string} moduleID - The module the mount places.
     * @param {string} endpoint - The path the mount places at.
     * @param {number} [placed] - The number the placement takes, when the caller re-runs a placement
     *   that already took one: a reload re-runs its module's mount placement at the number that mount
     *   took when it landed — the replay re-runs the adds, and the module's add sits where it sat
     *   (#2196). An add omits it and takes a fresh number here.
     * @returns {number|undefined} The placement number, or undefined for a malformed id.
     * @public
     */
    public beginMountPlacement(moduleID: string, endpoint: string, placed?: number): number | undefined;
    /**
     * The placement number the module's mount at `endpoint` took when it landed (#2139): the number a
     * reload re-runs that mount's placement on, so its rebuild settles where the add sat.
     * @param {string} moduleID - The module.
     * @param {string} endpoint - The mount endpoint (`"."` or `""` for a base or root mount).
     * @returns {number|undefined} The recorded placement number, or undefined when the module holds no
     *   recorded placement there.
     * @public
     */
    public placementOf(moduleID: string, endpoint: string): number | undefined;
    /**
     * Close a mount's placement: the add is done (it landed, was rejected, or threw), and later
     * registrations of the id read the mount's recorded number instead of an open one (#2139). Before
     * the slot goes, the mount's entries are settled on the number it took: the build registered them
     * with no placement of the mount open, so they carry fresh numbers from the shared counter and
     * their merge losses were decided against the world as it stood then — not against what had landed
     * by the time this mount placed. The content lands with the mount that placed it, so each entry
     * carries the mount's number and loses to what was live below its own landing. Only the entries at
     * paths under the mount's own endpoint are touched: another mount of the same id keeps its entries
     * where it placed them.
     * @param {string} moduleID - The module whose placement closes.
     * @returns {void}
     * @public
     */
    public endMountPlacement(moduleID: string): void;
    /**
     * Settle the open placement's entries on the number it took and decide their losses, leaving it open: a reload
     * asks this before it places the rebuilt tree, so the placing reads who is live from the record (#2196).
     * @param {string} moduleID - The module whose placement is open.
     * @returns {void}
     * @public
     */
    public settleMountPlacement(moduleID: string): void;
    /**
     * The entries of a path in the order their content was placed, the one live there last.
     * @param {string} apiPath - The api path.
     * @returns {Array<Object>} The entries.
     * @public
     */
    public placementOrder(apiPath: string): Array<Object>;
    /**
     * The entry whose function fills a namespace's function slot at `apiPath` (API-RULES Rule 17): the
     * collision mode decides again among the modules that remain — under `merge` the first that remains,
     * under `merge-replace` the last — read in placement order, the one list, no order of its own (#533).
     * `add` and `reload` decide the same rule on their own inputs (an existing slot keeps its function, a
     * merge-replace takes the incoming one); the removal resolves it again here, and this is the answer
     * every caller reads.
     * @param {string} apiPath - The namespace's api path.
     * @returns {Object|undefined} The entry supplying the slot's function, or undefined when none remains.
     * @public
     */
    public namespaceFunctionEntry(apiPath: string): Object | undefined;
    /**
     * What the node at `apiPath` stands on now (#2196): the content of the entry the picker names, and the
     * function the node answers a call with. The one answer every remove, revert and reload applies.
     * @param {string} apiPath - The api path.
     * @param {{moduleID: string, value: *}} [incoming] - Content a rebuild of that module is about to place here, read in
     *   place of what its entry records.
     * @returns {{moduleID: string, filePath: (string|null), kind: string, descriptor: (object|undefined), node: (object|null), content: *, call: *, callFrom: (string|null), placed: Array<Object>}|null} The live
     *   entry's module and file, what it records (`node`, `value` or `accessor`, with its descriptor), the raw node it records (null for a plain value), its content, and the function that
     *   fills the slot (undefined when none does) with the module it comes from, and every entry in the order it was placed, which is the order the
     *   node lists its members in; null when nothing owns the path.
     * @public
     *
     * @description
     * An entry that records the live node itself stands for what the node holds: a node about to take another module's
     * content pins such entries to theirs first ({@link OwnershipManager#pinLiveEntries}).
     */
    public standingAt(apiPath: string, incoming?: {
        moduleID: string;
        value: any;
    }): {
        moduleID: string;
        filePath: (string | null);
        kind: string;
        descriptor: (object | undefined);
        node: (object | null);
        content: any;
        call: any;
        callFrom: (string | null);
        placed: Array<Object>;
    } | null;
    /**
     * Count one add of a module in on its mount record before its first registration, so the rank is
     * taken when the add starts: concurrent adds take theirs in the order they start, and the add's own
     * registrations read the record the number lives on (#2139). The rule in one sentence: adds of one
     * id that overlap share one number, taken when the first of them starts, and it is given back when
     * none of them is left and nothing is mounted. The first add of the id makes the record, and it is
     * the add's taken number the record holds — a number handed in by a caller that took it at its own
     * entry, or one this takes from the counter when no number was handed in; only the add that makes
     * the record spends it, so a sibling add's number is skipped. Every add of the id counts itself in
     * on the same record, so a sibling add's failure cannot take the number the record holds. The
     * endpoint is recorded by {@link OwnershipManager#setModuleEndpoint} when the mount lands; an add
     * that gives nothing back counts itself out again (see
     * {@link OwnershipManager#dropMountRecordIfUnused}), so the number is not kept by the id once no
     * add of it is under way and nothing is mounted.
     * @param {string} moduleID - Module identifier.
     * @param {number} [rank] - The mount rank the add took at its entry; taken from the counter when
     *   no number was handed in.
     * @returns {Object|undefined} The record this add counted itself in on, or undefined for a
     *   malformed id. The caller passes it back to {@link OwnershipManager#dropMountRecordIfUnused},
     *   which counts the add out on THIS record, not on whatever the map holds by then — a full
     *   reload during the add replaces this manager, and the replacement's record for the id is not
     *   one this add counted itself into (#2139).
     * @public
     */
    public armMountRecord(moduleID: string, rank?: number): Object | undefined;
    /**
     * Count one add of a module out of its mount record — an add that gave nothing back (it threw, or a
     * skip/warn collision rejected it outright) as much as one that landed: the record goes when no add
     * of the id is under way any more and nothing is mounted at it, so the number it took does not stay
     * with the id beyond the batch (#2139). The add counts itself out on the record
     * {@link OwnershipManager#armMountRecord} handed back, not on a lookup by id: a full reload during
     * the add replaced this manager, and a record this add never counted itself into must not go
     * negative under its count-out (#2139). The record is deleted only when the map still holds it —
     * the replacement manager's record for the id is a different one, and stays as it is. A record that
     * existed before the add, or one whose endpoint another mount of the id recorded meanwhile, stays
     * until its own adds are done and its mounts are gone.
     * @param {string} moduleID - Module identifier.
     * @param {Object} [armed] - The record the add counted itself in on, as armMountRecord returned.
     * @returns {void}
     * @public
     */
    public dropMountRecordIfUnused(moduleID: string, armed?: Object): void;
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
     * Register module ownership of API path with its value
     * @param {Object} options - Registration options
     * @param {string} options.moduleID - Module identifier
     * @param {string} options.apiPath - API path being registered
     * @param {*} options.value - The actual function/object being registered
     * @param {PropertyDescriptor} [options.descriptor] - The member's descriptor, in place of `value`, for a getter,
     *   a setter or a `null`.
     * @param {string} [options.source="core"] - Source of registration
     * @param {string} [options.collisionMode="error"] - Collision mode: skip, warn, error, merge, replace
     * @param {string} [options.filePath=null] - File path of the module source (for metadata tracking)
     * @param {string[]|null} [options.exportPath=null] - Access path within `filePath`'s module namespace
     *   that produced `value` (`["add"]`, `["default"]`, `["default", "member"]`); `null` when the value
     *   has no module origin (#484).
     * @param {Object<string, string[]>|null} [options.memberExportPaths=null] - Per-key exportPaths for a
     *   value composed from several exports (#484).
     * @returns {Object|null} Registration entry or null if skipped
     * @public
     */
    public register({ moduleID, apiPath, value, descriptor, source, collisionMode, filePath, exportPath, memberExportPaths, claimPlacement }: {
        moduleID: string;
        apiPath: string;
        value: any;
        descriptor?: PropertyDescriptor | undefined;
        source?: string | undefined;
        collisionMode?: string | undefined;
        filePath?: string | undefined;
        exportPath?: string[] | null | undefined;
        memberExportPaths?: {
            [x: string]: string[];
        } | null | undefined;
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
     * Mark every entry at `apiPath` and below as taken off the api by a cross-module `replace`.
     * @param {string} apiPath - The member the replace removed from the live api; `""` for every path.
     * @param {string} byModuleID - The module whose `replace` removed it.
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
    public shadowSubtree(apiPath: string, byModuleID: string): void;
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
     * Whether an entry holds something at its path: content that was recorded, or an object a module created at runtime,
     * which is recorded without its value.
     * @param {object|undefined|null} entry - An ownership entry.
     * @returns {boolean} Whether it does.
     * @public
     */
    public holdsSomething(entry: object | undefined | null): boolean;
    /**
     * @param {string} apiPath - API path to modify.
     * @param {string|null} [moduleID=null] - Module to remove (defaults to current owner).
     * @returns {{ action: "delete"|"none"|"restore", removedModuleId: string|null,
     * restoreModuleId: string|null, restoredOwner: ({moduleID: string, value: *, filePath: (string|null)}|null),
     * wasCurrent: (boolean|undefined) }} Action taken for the path; `wasCurrent` says whether the
     * removed entry was the path's current one. `restoredOwner` is the entry that was live at the path
     * just before the removed entry's landing displaced it — the owner the restore takes its impl and
     * its key order from (the live owner when nothing had landed before the removed entry); `null` when
     * the path is deleted or nothing is live.
     * @public
     *
     * @description
     * Removes a module owner from a specific API path. If the current owner is removed and
     * previous owners exist, the path is restored to the previous owner.
     *
     * @example
     * const result = ownership.removePath("plugins.tools", "module-a");
     */
    public removePath(apiPath: string, moduleID?: string | null): {
        action: "delete" | "none" | "restore";
        removedModuleId: string | null;
        restoreModuleId: string | null;
        restoredOwner: ({
            moduleID: string;
            value: any;
            filePath: (string | null);
        } | null);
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
     * Whether a module's record at `apiPath` holds a function or another value the node there does not stand on now
     * (#2196): it is put back when what covers it is removed, so the node is not an emptied namespace.
     * @param {string} apiPath - The node's path.
     * @param {object|null} live - The raw node there.
     * @returns {boolean} Whether such a record waits.
     * @public
     *
     * @example
     * ownership.holdsCovered("plugins.x", node);
     */
    public holdsCovered(apiPath: string, live: object | null): boolean;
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
     * Get current owner of API path
     * @param {string} apiPath - API path to check
     * @returns {Object|null} Current owner entry or null
     * @public
     */
    public getCurrentOwner(apiPath: string): Object | null;
    /**
     * Whether a module's registration at a path is the one consumers are told about: its content stands there, or will
     * once the add that is building it places it. A build registers before its mount places, so its entry has no placement
     * number yet and is read as the one landing last.
     * @param {string} apiPath - The api path.
     * @param {string} moduleID - The registering module.
     * @returns {boolean} True when the registration takes the path.
     * @public
     *
     * @example
     * if (ownership.takesPath("tools.run", "module-a")) announce();
     */
    public takesPath(apiPath: string, moduleID: string): boolean;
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
     * @returns {Map<string, Array<{entry: Object, isMergeLoss: boolean}>>} Each path's stack, in order,
     *   with every entry's merge-loss flag as it was.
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
    }>>;
    /**
     * The module that owned a path in a {@link OwnershipManager#snapshotStacks} snapshot — the one live
     * there, by placement (#2139), as getCurrentOwner answers now.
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
     * not own before the reload (#525).
     * @param {Map<string, Array<{entry: Object, isMergeLoss: boolean}>>} snapshot - From
     *   {@link OwnershipManager#snapshotStacks}, taken before the rebuild.
     * @param {Set<string>} moduleIDs - The modules rebuilt in this reload cycle.
     * @returns {void}
     * @public
     *
     * @description
     * On a path another module owned, that module stays the owner: the entries that were on the stack
     * return to their prior order and merge-loss flags (keeping any value a rebuild refreshed, so a later
     * remove of the owner reverts to the reloaded module's current code), and an entry the rebuild added
     * goes beneath them in the raw stack the restore writes (#2196). Paths the reloaded modules owned are
     * left as the rebuild registered them.
     */
    public restoreStacks(snapshot: Map<string, Array<{
        entry: Object;
        isMergeLoss: boolean;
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
     * to a previous owner; `wasCurrent` says whether the removed module's value was the live one there, and
     * `restoredOwner` is the entry that was live there just before the removed entry's landing displaced it —
     * the owner the restore takes its impl and its key order from.
     */
    rolledBack: Array<{
        apiPath: string;
        restoredTo: string;
        restoredOwner: ({
            moduleID: string;
            value: any;
            filePath: (string | null);
        } | null);
        wasCurrent: boolean;
    }>;
};
import { ComponentBase } from "#factories/component-base";
//# sourceMappingURL=ownership.d.mts.map