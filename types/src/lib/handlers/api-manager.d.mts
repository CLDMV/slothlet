/**
 * Manages runtime API component lifecycle (add/remove/reload).
 * @class ApiManager
 * @extends ComponentBase
 * @package
 *
 * @description
 * Class-based handler for managing API components at runtime. Tracks add history,
 * removed module IDs, and initial configuration per instance. Extends ComponentBase
 * for common Slothlet property access (config, debug, api, error classes, etc.).
 *
 * @example
 * const manager = new ApiManager(slothlet);
 * await manager.addApiComponent({ apiPath: "plugins", folderPath: "./plugins" });
 */
export class ApiManager extends ComponentBase {
    static slothletProperty: string;
    /**
     * Create an ApiManager instance.
     * @param {object} slothlet - Slothlet class instance.
     * @package
     *
     * @description
     * Initializes manager state with empty add history, removed module tracking,
     * and stores the initial configuration.
     *
     * @example
     * const manager = new ApiManager(slothlet);
     */
    constructor(slothlet: object);
    /** @type {{ addHistory: object[], initialConfig: object|null, operationHistory: object[], replaceShadows: Map<string, object[]> }} */
    state: {
        addHistory: object[];
        initialConfig: object | null;
        operationHistory: object[];
        replaceShadows: Map<string, object[]>;
    };
    /**
     * The module whose code performed each `api.add`, by the mount it made (moduleID and mount point, see
     * {@link ApiManager#mountKey}); null for the host (#625). That module may remove the mount, and scoped-remove
     * within it, without a grant. Cleared with the mount, and when the mounting module is removed.
     * @type {Map<string, string|null>}
     */
    mountedBy: Map<string, string | null>;
    /**
     * Normalize and validate an API path.
     * @param {string|string[]} apiPath - Dot-delimited API path, array of path segments, or empty/null for root.
     * @returns {{ apiPath: string, parts: string[] }} Normalized path data.
     * @throws {SlothletError} When apiPath is invalid.
     * @private
     *
     * @description
     * Ensures the API path is valid. Accepts:
     * - String: "some.path" → parts: ["some", "path"]
     * - Array: ["some", "path"] → parts: ["some", "path"]
     * - Empty string, null, or undefined → root level (parts: [])
     * Non-empty paths must contain no empty segments.
     *
     * @example
     * const { apiPath, parts } = this.normalizeApiPath("plugins.tools");
     * const { apiPath, parts } = this.normalizeApiPath(["plugins", "tools"]);
     * const { apiPath, parts } = this.normalizeApiPath(""); // Root level: parts = []
     */
    private normalizeApiPath;
    /**
     * Resolve and validate a path (file or directory) from caller context.
     * @param {string} inputPath - File or folder path provided by caller.
     * @returns {Promise<{resolvedPath: string, isDirectory: boolean, isFile: boolean}>} Path info.
     * @throws {SlothletError} When the path does not exist.
     * @private
     *
     * @description
     * Resolves relative paths from the caller and verifies the path exists.
     * Supports both files (.mjs, .cjs, .js) and directories.
     *
     * @example
     * const { resolvedPath, isDirectory, isFile } = await this.resolvePath("./plugins");
     * const { resolvedPath, isDirectory, isFile } = await this.resolvePath("./module.mjs");
     */
    private resolvePath;
    /**
     * Resolve and validate a folder path from caller context.
     * @param {string} folderPath - Folder path provided by caller.
     * @returns {Promise<string>} Absolute folder path.
     * @throws {SlothletError} When the folder does not exist or is not a directory.
     * @private
     *
     * @description
     * Resolves relative paths from the caller and verifies the folder exists.
     *
     * @deprecated Use resolvePath() instead for file/directory support.
     *
     * @example
     * const resolved = await this.resolveFolderPath("./plugins");
     */
    private resolveFolderPath;
    /**
     * Build a default moduleID when none is provided.
     * @param {string} apiPath - API path for this module.
     * @param {string} resolvedFolderPath - Absolute folder path.
     * @returns {string} Stable module identifier.
     * @private
     *
     * @description
     * Generates a stable moduleID using the apiPath and resolved folder path.
     *
     * @example
     * const moduleID = this.buildDefaultModuleId("plugins", "/abs/path/plugins");
     */
    private buildDefaultModuleId;
    /**
     * Read the current value at an API path.
     * @param {function|object} root - API root object.
     * @param {string[]} parts - Path segments.
     * @returns {unknown} Current value or undefined.
     * @private
     *
     * @description
     * Traverses the API graph by path segments and returns the value if found.
     *
     * @example
     * const value = this.getValueAtPath(api, ["plugins", "tools"]);
     */
    private getValueAtPath;
    /**
     * Ensure parent path exists and return the parent object.
     * @param {function|object} root - API root object.
     * @param {string[]} parts - Path segments.
     * @returns {function|object} Parent container for the final segment.
     * @throws {SlothletError} When a non-object path segment blocks creation.
     * @private
     *
     * @description
     * Walks through the path segments, creating missing objects as needed.
     *
     * @example
     * const parent = this.ensureParentPath(api, ["plugins", "tools"]);
     */
    private ensureParentPath;
    /**
     * Persist a value at `apiPath` on the live API tree, validating that the
     * caller owns (or is otherwise allowed to write to) the requested path.
     *
     * Called from the runtime `self` set traps when a module does
     * `self.X = value` (TOP-LEVEL assignments only — deep-path writes like
     * `self.X.Y = …` flow through the wrapper at `self.X` instead, not this
     * method, and are held to the same rule there through
     * {@link ApiManager#assertOwnedWrite} (#625)). Ownership rule: a caller whose own apiPath is `P` may only
     * write under `P.*` (e.g. caller `lib.config` may write
     * `self.lib.config.foo` or `self.lib.config.deep.nested.thing`, but NOT
     * `self.lib.ssh.foo` or `self.lib.foo`). Callers with no apiPath
     * (external user code outside any module) may write anywhere.
     *
     * Callable (`typeof value === "function"`) and object-shaped values are
     * wrapped through `UnifiedWrapper` so they receive the same hook /
     * permission / lifecycle treatment as `api.add()`-loaded modules.
     * Primitives are stored verbatim. The write is applied to the live tree for
     * the lifetime of the instance but is NOT recorded for reload replay — a
     * reload rebuilds from disk + operation history, and a runtime write is not
     * part of that history.
     *
     * @param {string} apiPath - Dotted path to write to (e.g. `"lib.config.foo"`).
     * @param {unknown} value - Value to write. Functions/objects are wrapped via UnifiedWrapper; primitives stored as-is.
     * @param {object|Array<object>|null} callerWrapper - Caller's wrapper from ALS (may be null for external code); a list,
     *   the executing wrapper first, when the writer acts for several modules (#597) — each has to own the path.
     * @returns {boolean} Whether the write was made, as `Reflect.set` answers it: false when the parent refuses the member
     *   (a closed root or node, a read-only member), so the caller's set trap answers false and an assignment in strict
     *   code throws, as it would on a plain object (#960).
     * @throws {SlothletError} `LOOSE_SET_NOT_OWNED` when a module-bound caller
     *   writes outside its own namespace.
     * @throws {SlothletError} `LOOSE_SET_RESERVED_KEY` when any path segment is
     *   a prototype-pollution key (`__proto__`, `prototype`, `constructor`).
     * @throws {SlothletError} `API_PATH_INVALID` when the path is empty,
     *   contains empty segments (e.g. `"a..b"`), or targets a reserved root name
     *   (`slothlet`, `shutdown`, `destroy`).
     * @public
     */
    public setOwnedProperty(apiPath: string, value: unknown, callerWrapper: object | Array<object> | null): boolean;
    /**
     * The top-level write {@link ApiManager#setOwnedProperty} is making at `key` right now, if any, taken: it is handed out once.
     * @param {string} key - The root member's key.
     * @returns {{key: string, writer: object|null}|null} The write, or null.
     * @internal
     */
    takeOwnedWrite(key: string): {
        key: string;
        writer: object | null;
    } | null;
    /**
     * Place, replace or delete one member of the api root (#1717): the one synchronous path every change to a root member
     * takes, whatever route it came by — assignment, `Reflect.set`, `Object.assign`, `Object.defineProperty`,
     * `Object.defineProperties`, `Reflect.defineProperty`, `delete`, `Reflect.deleteProperty`, a module's `self`, a root
     * view, a run's `self`. It runs the write check once, builds the node an object or function is held as once, hands
     * the change to a full-isolation run's own record or makes it on the api object and the root's target together,
     * records the owner (the writing module, or the root module for a member the host creates), the created member and
     * the reload record, and announces the member with `impl:created` or `impl:changed` (`source: "runtime"`). It
     * answers as the same change on a plain object: `false` where the root is closed or the member read-only. Per
     * instance: it acts on this instance's root only.
     * @param {string|symbol} prop - The member's key.
     * @param {{op: "set", value: *}|{op: "define", descriptor: PropertyDescriptor}|{op: "delete"}} change - The change.
     * @returns {boolean} Whether it was made.
     * @throws {SlothletError} What the write check throws for module code (`PERMISSION_DENIED`, `LOOSE_SET_NOT_OWNED`,
     *   `LOOSE_SET_UNATTRIBUTED`), and `PERMISSION_MEMBER_FIXED_OBJECT`.
     * @public
     *
     * @example
     * apiManager.placeRootMember("counter", { op: "set", value: 1 }); // true
     */
    public placeRootMember(prop: string | symbol, change: {
        op: "set";
        value: any;
    } | {
        op: "define";
        descriptor: PropertyDescriptor;
    } | {
        op: "delete";
    }): boolean;
    /**
     * Refuse a write a module makes outside the subtree it owns.
     *
     * The one ownership rule every write into the api tree from inside a module follows, whether it
     * is a top-level `self.X = …` ({@link setOwnedProperty}) or an assignment below it,
     * `self.X.Y = …`, which the wrapper at `self.X` receives (#625). A caller whose module is
     * mounted at `P` may write only under `P.*`; the base module (endpoint `"."`), a caller with no
     * module, and code outside any module (no `callerWrapper`) own the whole tree. A module no longer
     * mounted owns nothing.
     *
     * The write rules of the permission system answer first ({@link PermissionManager#decideWrite}), for module
     * code only: a denying rule refuses the write whatever the module owns, and an allowing one grants it whatever
     * the module owns. The built-in ones keep every module off the framework's namespace and root functions and off
     * the framework's own keys on api nodes, until an allow lifts one for the callers it names. With the system off
     * only those built-in rules (and host rules on what they cover) are checked and ownership refuses nothing, so a
     * module writes anywhere outside the framework's own; with it disabled nothing is checked. While it is on, a write
     * that passes is also held to the read the module would need of the member it changes: there is no write without
     * the read.
     *
     * @param {string[]} parts - Segments of the api path being written.
     * @param {object|null} callerWrapper - The executing module's wrapper, or null for host code.
     * @param {{moduleID: string, prior: Map<string, *>}|null} [inFlight=null] - An add in flight whose content is
     *   being checked (see {@link ApiManager#ownsPath}).
     * @returns {void}
     * @throws {SlothletError} `PERMISSION_DENIED` when a write rule denies the write or the module would be refused a read
     *   of the member it changes, and `LOOSE_SET_NOT_OWNED` when the path is outside the caller's mount point.
     * @public
     */
    public assertOwnedWrite(parts: string[], callerWrapper: object | null, inFlight?: {
        moduleID: string;
        prior: Map<string, any>;
    } | null): void;
    /**
     * Who owns what a module's write at `parts` stores: the module that owns the member already there, or, for a member
     * that does not exist yet, the writing module where it writes by its own mount — which creates it — and the module
     * that holds the member's node otherwise, whose subtree the write lands in (#2014). Replacing another module's
     * member transfers nothing.
     * A node built for an object or function the write stores is attributed to that owner, and a member it creates is
     * recorded for it once written ({@link ApiManager#recordCreated}).
     *
     * @param {string[]} parts - Segments of the api path written.
     * @param {object|null} writer - The executing module's wrapper, or null for host code.
     * @returns {{owner: string, created: boolean, at: object, held?: boolean}|null} The owning moduleID, whether the
     *   write creates the member, the member's pre-write read ({@link #memberAt}, for {@link ApiManager#recordCreated}),
     *   and, when the owner is the member's node's holder rather than the writing module's own standing — a write into
     *   another module's subtree, whose member belongs to the node it lands in (#2014) — `held: true`; null for host
     *   code, a writer with no recorded owner, the framework's own roots, and an owned member.
     * @public
     *
     * @example
     * const placed = apiManager.writeOwnerOf(["p", "counter"], writer); // { owner: "B", created: true }
     */
    public writeOwnerOf(parts: string[], writer: object | null): {
        owner: string;
        created: boolean;
        at: object;
        held?: boolean;
    } | null;
    /**
     * Who owns a member the host creates at `parts`: the module that holds the member's node — the node that existed
     * first, unless a replace took it off, which {@link ApiManager#nodeHolderOf} answers from the stack (#2014) — and
     * the root module for a top-level member, as it owns the members it loads. Null for the framework's own roots, a
     * member that exists or has an owner, and an instance with no ownership registry.
     *
     * @param {string[]} parts - Segments of the api path written.
     * @returns {{owner: string, created: boolean, at: object, held: boolean}|null} The owning moduleID, `created: true`,
     *   the member's pre-write read ({@link #memberAt}, for {@link ApiManager#recordCreated}), and `held: true` — the
     *   owner is the node's holder, not a writing module's own standing, so the member belongs to the node (#2014) —
     *   or null.
     * @public
     *
     * @example
     * const placed = apiManager.hostWriteOwnerOf(["hostFn"]); // { owner: "base_…", created: true }
     */
    public hostWriteOwnerOf(parts: string[]): {
        owner: string;
        created: boolean;
        at: object;
        held: boolean;
    } | null;
    /**
     * The module that holds the node a member at `parts` is written into: walking up from the member's parent, the
     * nearest path with an ownership stack, and there the first entry from the bottom that neither a replace shadows
     * nor a merge loss marks (#2014). That is the node that existed first, unless a replace took it off — then the
     * replacing module, whose entry is the first live one. It is the stack form of what the node's adoption answers,
     * with no history read.
     *
     * @param {string[]} parts - Segments of the api path written.
     * @returns {string|null} The holding module's id, or null for a top-level member: the root module's.
     * @public
     *
     * @example
     * const holder = apiManager.nodeHolderOf(["ext", "n", "hp"]); // "ext_…"
     */
    public nodeHolderOf(parts: string[]): string | null;
    /**
     * Record the module that created a member at `parts` as its owner, once the write that created it stood: plain
     * JavaScript's creator owns what it creates. The entry is an ordinary ownership entry, so removing the module
     * removes the member with its other paths, and the owner grant, module privacy, and the write rules read it as they
     * read a loaded member's. A node the write built for an object or function registered it already, for the same
     * module ({@link ApiManager#writeOwnerOf}); the entry is marked as created either way. A reload seats this entry
     * back into the fresh records (see {@link ApiManager#carryCreatedOwners}).
     *
     * @param {string[]} parts - Segments of the api path created.
     * @param {string} moduleID - The creating module.
     * @param {*} value - The value written: recorded for a primitive, which no node stands for.
     * @param {object} [at] - The member's pre-write read the owner decision made ({@link #memberAt}); when it is
     *   handed, the member not standing before the write is what says the write created it, and no read of the tree
     *   runs here.
     * @param {boolean} [held] - Whether the owner is the member's node's holder rather than the creating module's own
     *   standing ({@link ApiManager#writeOwnerOf}, {@link ApiManager#hostWriteOwnerOf}): the member belongs to the
     *   node it landed in (#2014), so a removal re-homes its record to the node's next holder instead of taking it
     *   with the module. A creation by a module's own standing — plain JavaScript's creator owns what it creates —
     *   leaves the record unmarked, and the member goes with its creator.
     * @returns {void}
     * @public
     *
     * @example
     * apiManager.recordCreated(["p", "counter"], "B", 1);
     */
    public recordCreated(parts: string[], moduleID: string, value: any, at?: object, held?: boolean): void;
    /**
     * Record the member a write through a stand-in created, once the write lands on the node it waited for (#2014).
     * The write was made while the node had not loaded, so it lands inside the load, where the write path's own
     * recording (the placing trap, {@link ApiManager#recordCreated}) does not run; the writer is the one the change
     * was captured with, so the member is the writer's creation whoever loaded the node. The module that owns a
     * created member is its writer's own mount, as {@link ApiManager#writeOwnerOf} reads it; a write into another
     * module's subtree and a host write are the node holder's, read when the write was made — the capture stored the
     * holder, so a module loading the node later, an add among them, does not take the member's standing over.
     *
     * @param {string[]} parts - Segments of the api path the write created.
     * @param {object|null|undefined} writer - The module's wrapper the change was captured with, or null for a
     *   host write; undefined for a change that was never captured (one the node's own traps recorded instead).
     * @param {*} value - The value the write stored.
     * @param {string|undefined} heldBy - The node holder the capture read ({@link ApiManager#nodeHolderOf}), or
     *   undefined to read it here.
     * @returns {void}
     * @public
     *
     * @example
     * apiManager.recordStandInCreation(["p", "counter"], null, 1);
     */
    public recordStandInCreation(parts: string[], writer: object | null | undefined, value: any, heldBy?: string | undefined): void;
    /**
     * Carry, after a full reload, every record the replaced tree's ownership held of a member a module or the host
     * created at runtime (#2014): the replay of the history's add() and remove() operations has put the modules back,
     * and each of those records is seated at its path in the fresh records, at the bottom of its stack, where the
     * entry stood when it was made — nothing owns the path a creation is recorded at, and later adds stack above it.
     * A module the reload no longer holds — one removed while the reload ran — takes its creations with it; the root
     * module is never gone. Where the module's own entry already stands at the path (its file exports the key again),
     * that entry takes the carried value and the `created` mark, so the kept write stands over the file. A member a
     * remove() took off has no record left to carry.
     *
     * @param {object|null} fromOwnership - The replaced tree's ownership records.
     * @returns {void}
     * @internal
     *
     * @example
     * apiManager.carryCreatedOwners(oldOwnership);
     */
    carryCreatedOwners(fromOwnership: object | null): void;
    /**
     * Drop the record of a member module code created at runtime once it is deleted: nothing is left to own, and a module
     * that creates the member anew creates it as its own. A member anything else contributed to keeps its record, as a
     * loaded member deleted at runtime does.
     *
     * @param {string[]} parts - Segments of the api path deleted.
     * @returns {void}
     * @public
     *
     * @example
     * apiManager.forgetCreated(["p", "counter"]);
     */
    public forgetCreated(parts: string[]): void;
    /**
     * Whether module writes are held to the ownership rule at all: only while the permission system is on. With no
     * permissions, nothing restricts where a module writes.
     *
     * @returns {boolean} Whether the ownership rule applies now.
     * @public
     *
     * @example
     * if (apiManager.ownershipEnforced()) apiManager.assertOwnedWrite(parts, writer);
     */
    public ownershipEnforced(): boolean;
    /**
     * Whether the framework's own namespace, root functions, and keys on api nodes are kept from module code now:
     * unless the permission system is disabled (`mode: "disabled"`), with no permissions config included.
     *
     * @returns {boolean} Whether the built-in write rules apply.
     * @public
     *
     * @example
     * if (apiManager.frameworkProtected()) apiManager.assertOwnedWrite(parts, writer);
     */
    public frameworkProtected(): boolean;
    /**
     * Whether a write at `parts` is checked now: every write while the permission system is on, only a write to the
     * framework's own (what a built-in write rule covers) while it is off, none while it is disabled.
     *
     * @param {string[]} parts - Segments of the api path written.
     * @returns {boolean} Whether the write is checked.
     * @public
     *
     * @example
     * apiManager.writeChecked(["victim", "v", "____state"]); // true unless permissions are disabled
     */
    public writeChecked(parts: string[]): boolean;
    /**
     * Whether a module may write an api path at all: it owns the path, or a write rule grants it the write (#625).
     * Used where a write is held to a module that read a node rather than the code running now.
     *
     * @param {string[]} parts - Segments of the api path.
     * @param {object} callerWrapper - The module's wrapper.
     * @returns {boolean} Whether the module owns the path or is granted the write.
     * @public
     *
     * @example
     * apiManager.mayWrite(["victim", "v", "note"], guestWrapper); // true when a write rule grants it
     */
    public mayWrite(parts: string[], callerWrapper: object): boolean;
    /**
     * Whether a caller owns an api path: the caller's module is on the ownership stack of the path, or of its
     * nearest registered ancestor. The
     * base module (endpoint `"."`), a caller with no module, and code outside any module (no
     * `callerWrapper`) own the whole tree; a module no longer mounted owns nothing. The rule {@link ApiManager#assertOwnedWrite} enforces.
     *
     * @param {string[]} parts - Segments of the api path.
     * @param {object|null} callerWrapper - The module's wrapper, or null for host code.
     * @param {{moduleID: string, prior: Map<string, *>}|null} [inFlight=null] - An add in flight, which registered its
     *   content before its writes are checked: the module it mounts, and the paths that module owned before it began.
     *   That module's entries at any other path are the add's own content, and do not count.
     * @returns {boolean} Whether the caller owns the path.
     * @public
     *
     * @example
     * apiManager.ownsPath(["lib", "config", "x"], configWrapper); // true for a module mounted at lib.config
     */
    public ownsPath(parts: string[], callerWrapper: object | null, inFlight?: {
        moduleID: string;
        prior: Map<string, any>;
    } | null): boolean;
    /**
     * The token of the live mount of a module (#625): the same object for as long as the module is mounted under
     * `moduleID` (across a reload too), and a new one once it has been removed and an id-sharing module is mounted.
     * Every wrapper records it at construction, so code built for an earlier module under the id is told apart.
     *
     * @param {string|null|undefined} moduleID - The module's id.
     * @returns {object|undefined} The token, or undefined for a module mounted without one (the base module).
     * @public
     *
     * @example
     * apiManager.incarnationOf("guest");
     */
    public incarnationOf(moduleID: string | null | undefined): object | undefined;
    /**
     * Retire the node a delete by code took off the tree, as `remove()` retires the node it takes off: its records are
     * released, it is marked removed with the nodes under it and then invalidated, so a reference held to it reads as
     * after a removal and storing it back is refused. Called once the delete has succeeded, for a delete that is neither
     * the framework's nor a build's nor a run's own. A node stored at the path from another one (an alias, whose own api
     * path is another) is left whole: the delete took only the member that held it.
     * Does not emit `impl:removed`, clear user metadata or prune parents: those are the removal's own.
     *
     * @param {object} wrapper - The deleted node's wrapper.
     * @param {string} atPath - The api path the member was deleted from.
     * @returns {boolean} Whether the node was retired (false for an alias).
     * @internal
     *
     * @example
     * apiManager.retireDeleted(resolveWrapper(removedMember), "a.x");
     */
    retireDeleted(wrapper: object, atPath: string): boolean;
    /**
     * Refuse storing a node a delete or a removal took off the tree: it stands for nothing, so no member of the api may
     * hold it as its own. A fresh value at the key is stored as any value is, and a node a reload replaced is not a
     * removed one. Anything stored inside a new container is not looked into: it reads as the removed node reads. A
     * node an array of the api already held is let through: its own methods move their members, which is not a
     * put-back (#1795).
     *
     * @param {*} value - The value about to be stored, a view `self` handed out already unwrapped to its node.
     * @param {object|null} [holder] - The node the value is stored on, which may hold itself.
     * @returns {void}
     * @throws {SlothletError} RETIRED_NODE_PUT_BACK when the value is a removed node.
     * @internal
     *
     * @example
     * apiManager.refuseRetiredPutBack(value, wrapper);
     */
    refuseRetiredPutBack(value: any, holder?: object | null): void;
    /**
     * Note a retired node standing at an array position about to be overwritten or taken off: the array's own
     * methods (`reverse`, `sort`, a swap) may have put it there by a move this write follows, and what the array
     * held it may keep moving once the write lands (#1795). Asked with the position still standing, so the read is
     * the descriptor's own and no getter runs.
     *
     * @param {object} holder - The array node of the api the position stands on.
     * @param {string|symbol} prop - The position about to be written or deleted.
     * @returns {void}
     * @internal
     *
     * @example
     * apiManager.noteOverwritten(wrapper, prop);
     */
    noteOverwritten(holder: object, prop: string | symbol): void;
    /**
     * Record that a module has been removed from the instance: from now on code of a module that is gone may be calling, and
     * is refused whatever the rules say (see {@link ApiManager#isRemovedCaller}). Never lowered.
     * @returns {void}
     * @internal
     */
    noteCallerGone(): void;
    /**
     * Whether code of a module that is gone may be running: a module has been removed, or the instance has been reloaded
     * or restarted. Until then no caller is refused for being gone, so a call that no rule
     * can refuse needs no caller to be told. Only ever turns true.
     * @returns {boolean} True once a caller can be gone.
     * @public
     *
     * @example
     * if (apiManager.anyCallerGone) readTheStack();
     */
    public get anyCallerGone(): boolean;
    /**
     * Whether `callerWrapper` is code of a module that is gone: it has a module, and that module owns nothing (#625).
     * Such code is granted nothing by a rule: no write, and no call while the permission system is on.
     *
     * @param {object|null} callerWrapper - The executing module's wrapper, or null for host code.
     * @returns {boolean} Whether the caller's module is gone.
     * @public
     *
     * @example
     * if (apiManager.isRemovedCaller(wrapper)) refuse();
     */
    public isRemovedCaller(callerWrapper: object | null): boolean;
    /**
     * Whether `wrapper` is a node of the instance's tree a `restart()` has since replaced, while the permission system is
     * on. A restart starts the instance over: the modules it replaced are gone with the instance they were in, so the
     * code they made (a function, a bound function or an object's method they handed out, a snapshot their call took)
     * has no standing, and everything it does through `self` is refused. With the permission system off nothing is
     * checked, and such code acts on the rebuilt instance. A reload keeps the tree's epoch, and the trees runs keep of
     * their own carry epochs of their own (below zero), so neither is affected by the instance's restart.
     *
     * @param {object|null} wrapper - A node's wrapper.
     * @returns {boolean} True for a node a restart replaced, with the permission system on.
     * @public
     *
     * @example
     * if (apiManager.isRestartReplaced(wrapper)) refuse();
     */
    public isRestartReplaced(wrapper: object | null): boolean;
    /**
     * Whether `callerWrapper` is code of the module removed last under `moduleID`, and no module has been mounted under
     * the id since (#625): the module whose removal an event about `moduleID` tells of. Its subscribers hear that.
     *
     * @param {object} callerWrapper - The subscribing module's wrapper.
     * @param {string|null|undefined} moduleID - The module an event is about.
     * @returns {boolean} Whether the event tells of the subscriber's own removal.
     * @public
     *
     * @example
     * apiManager.isOwnRetired(reader, data.module);
     */
    public isOwnRetired(callerWrapper: object, moduleID: string | null | undefined): boolean;
    /**
     * Determine whether a value is a UnifiedWrapper proxy.
     * @param {unknown} value - Value to inspect.
     * @returns {boolean} True when value looks like a wrapper proxy.
     * @private
     *
     * @description
     * Checks for wrapper markers that are exposed on UnifiedWrapper proxies.
     *
     * @example
     * if (this.isWrapperProxy(api.plugins)) {
     * 	// Update wrapper implementation
     * }
     */
    private isWrapperProxy;
    /**
     * Synchronize an existing wrapper proxy with a new wrapper.
     * @param {function|object} existingProxy - Existing wrapper proxy.
     * @param {function|object} nextProxy - New wrapper proxy.
     * @param {object} config - Configuration object for debug logging.
     * @returns {Promise<boolean>} True when a wrapper update occurred.
     * @private
     *
     * @description
     * Copies materialization behavior and implementation from the new proxy into the existing
     * proxy to preserve references during reload operations.
     *
     * @example
     * await this.syncWrapper(existingProxy, nextProxy, this.____config);
     */
    private syncWrapper;
    /**
     * Record the first module's exclusive members that a cross-module `replace` shadows off the live
     * surface, so a later remove of the overriding module can restore the first module's FULL mount. (#3)
     * @param {object} existingWrapper - Raw container wrapper being overwritten (still holds the first module's children).
     * @param {string[]} existingChildKeys - The container's current child keys.
     * @param {string[]} nextChildKeys - The overriding module's child keys.
     * @param {string|null} moduleID - The overriding module's id.
     * @returns {void}
     * @private
     *
     * @description
     * `replace` wholesale-swaps the visible surface: the overriding module's keys win and the first
     * module's EXCLUSIVE members (present on the existing container, absent from the incoming one) are
     * deleted from the surface. Ownership still records the first module as their owner, but the live
     * child wrappers are detached — and a namespace cannot be faithfully rebuilt from the ownership
     * value alone (its impl is depleted once its children are adopted). So capture the actual detached
     * child wrappers, keyed by the overriding module, and re-attach them on its removal.
     *
     * Only members owned by a DIFFERENT module are shadowed: a module replacing itself (an explicit
     * same-moduleID re-add / reload) genuinely drops the export and must not resurrect it. Runs once
     * per API tree (api + boundApi both flow through syncWrapper), capturing each tree's own container
     * + child so the re-attach restores both.
     */
    private _recordReplaceShadows;
    /**
     * Park or unpark the lazy wrappers of a member a forced replace hides, so the materialization count
     * leaves out what is off the api surface (#588).
     * @param {unknown} node - The hidden member, or one of its descendants.
     * @param {boolean} parked - True to park, false to put back in the count.
     * @param {Set<object>} [seen] - Wrappers already visited.
     * @returns {void}
     * @private
     */
    private _setShadowParked;
    /**
     * Invalidate every UnifiedWrapper found in a rejected candidate's subtree, so a still-in-flight
     * `loader.materialize: true` materialization cannot re-apply the rejected content later.
     * @param {unknown} api - Candidate subtree (or leaf) to walk.
     * @param {WeakSet} [visited] - Cycle guard for the recursive walk.
     * @param {?Array<object>} [liveKept=null] - When given, a wrapper that is still the live node at its own
     *   apiPath is left alone (with everything beneath it) and pushed here instead. A removed module's
     *   captured wrapper can be the very namespace other modules merged their children into, so a removal
     *   invalidates only what its restore/delete pass actually detached (#555).
     * @returns {void}
     * @private
     *
     * @description
     * `___createProxy()` can kick off a wrapper's `___materialize()` in the background before
     * `setValueAtPath()`'s collision decision is even known. When that decision rejects the
     * candidate, `revertSpeculativeSubtree()` correctly undoes ownership/raw-capture state
     * immediately — but the in-flight materialization is a separate, already-running async
     * operation with no way to know it was rejected. Left alone, its eventual completion calls
     * `___setImpl()`, which re-emits `impl:changed` and re-captures the never-mounted module,
     * undoing the revert that already ran. `___invalidate()` (its own `invalid` flag) is checked by
     * `___materialize()` both before starting and again after its async work resolves, so
     * invalidating here — even after materialization has already begun — stops it from applying its
     * result at all (#372 review, suppressed finding).
     *
     * @example
     * this.invalidateSpeculativeWrappers(rootSource[key]);
     */
    private invalidateSpeculativeWrappers;
    /**
     * Recursively mutate an existing API value to match a new value.
     * @param {function|object} existingValue - Existing value to mutate.
     * @param {unknown} nextValue - New value to apply.
     * @param {object} options - Mutation options.
     * @param {boolean} options.removeMissing - Remove properties not present in nextValue.
     * @param {object} config - Configuration object for debug logging.
     * @returns {Promise<void>}
     * @private
     *
     * @description
     * Uses unified mergeApiObjects logic from api_assignment.mjs to ensure consistent
     * merge behavior between initial build and hot reload.
     *
     * @example
     * await this.mutateApiValue(existing, next, { removeMissing: true }, this.____config);
     */
    private mutateApiValue;
    /**
     * Set a value at a path within an API root.
     * @param {function|object} root - API root object.
     * @param {string[]} parts - Path segments.
     * @param {unknown} value - New value to assign.
     * @param {object} options - Assignment options.
     * @param {boolean} options.mutateExisting - Mutate existing values in place.
     * @param {boolean} options.allowOverwrite - Allow overwriting existing values.
     * @param {string} [options.collisionMode] - Collision handling mode (skip/warn/replace/merge/error).
     * @returns {Promise<boolean>} True if value was set, false if skipped due to collision.
     * @throws {SlothletError} When overwrite is not allowed or collision mode is "error".
     * @private
     *
     * @description
     * Writes a new value at the requested path with configurable collision handling.
     * Supports five collision modes:
     * - skip: Silently ignore collision, keep existing
     * - warn: Warn about collision, keep existing
     * - replace: Replace existing value completely
     * - merge: Merge properties (preserve original + add new)
     * - error: Throw error on collision
     *
     * @example
     * await this.setValueAtPath(api, ["plugins"], newApi, {
     *   mutateExisting: true,
     *   allowOverwrite: true,
     *   collisionMode: "merge"
     * });
     */
    private setValueAtPath;
    /**
     * Delete a value at a path and prune empty parents.
     * @param {function|object} root - API root object.
     * @param {string[]} parts - Path segments.
     * @returns {Promise<boolean>} True when a value was deleted.
     * @private
     *
     * @description
     * Removes the property at the provided path and cleans up any empty parent objects.
     *
     * @example
     * const deleted = await await this.deletePath(api, ["plugins", "tools"]);
     */
    private deletePath;
    /**
     * Restore a path from api.slothlet.api.add history or core load.
     * @param {string} apiPath - API path to restore.
     * @param {?string} moduleID - ModuleId to restore.
     * @returns {Promise<void>}
     * @private
     *
     * @description
     * Attempts to reapply a previous api.slothlet.api.add entry or rebuild the core API for the path.
     *
     * @example
     * await this.restoreApiPath("plugins", "plugins-core");
     */
    private restoreApiPath;
    /**
     * The key of one mount in {@link ApiManager#mountedBy}: the moduleID and the mount point.
     *
     * @param {string} moduleID - The mounted module's id.
     * @param {string} mount - Its mount point.
     * @returns {string} The key.
     * @public
     *
     * @example
     * apiManager.mountKey("kid", "guest.kid");
     */
    public mountKey(moduleID: string, mount: string): string;
    /**
     * Refuse module code a write at an api path made through one of the framework's setters (metadata, versioning)
     * (#625). Host code is not checked.
     *
     * @param {string|string[]} apiPath - The path written.
     * @returns {void}
     * @throws {SlothletError} What {@link ApiManager#assertOwnedWrite} throws.
     * @public
     *
     * @example
     * apiManager.assertModuleWrite("victim.v"); // throws inside another module's call
     */
    public assertModuleWrite(apiPath: string | string[]): void;
    /**
     * Refuse module code removing a module by its moduleID when it may not write every path the removal reaches
     * (#625), as {@link ApiManager#removeApiComponent} checks it. Lets a caller removing several modules check them
     * all before removing any.
     *
     * @param {string} moduleID - The module removed.
     * @param {object} writer - The removing module's wrapper.
     * @returns {void}
     * @throws {SlothletError} What {@link ApiManager#assertOwnedWrite} throws for the first path refused.
     * @public
     *
     * @example
     * apiManager.assertModuleRemovalOf("victim", guestWrapper); // throws: the guest may not remove it
     */
    public assertModuleRemovalOf(moduleID: string, writer: object): void;
    /**
     * Refuse module code reloading what it may not write (#625): a reload rebuilds every path it reaches, as a removal
     * reaches them ({@link ApiManager#assertModuleRemoval}). Host code is not checked.
     *
     * @param {string|null} moduleID - The module reloaded by its moduleID.
     * @param {string|null} apiPath - The path reloaded.
     * @param {object|null} [writer] - The module asking for the reload, read where it asked; the code running now when
     *   omitted.
     * @returns {void}
     * @throws {SlothletError} What {@link ApiManager#assertOwnedWrite} throws for the first path refused.
     * @public
     *
     * @example
     * apiManager.assertModuleReload(null, "victim.v"); // throws inside another module's call
     */
    public assertModuleReload(moduleID: string | null, apiPath: string | null, writer?: object | null): void;
    /**
     * Add new API modules at runtime.
     * @param {object} params - Add parameters.
     * @param {string} params.apiPath - API path to attach.
     * @param {string|string[]|Function|Record<string, unknown>} params.folderPath - A path (file/folder), an array of paths, OR inline content for a synthetic / in-memory leaf (#117): a bare function (a single `default` leaf), a plain object (its keys mount as leaves — option-named keys are content, never options), or a `{ exports, ...options }` object (`exports` is the content; sibling keys are call options).
     * @param {Record<string, unknown>} [params.options={}] - Add options (including optional metadata).
     * @returns {Promise<string|string[]>} Module ID or array of module IDs.
     * @throws {SlothletError} When the instance is not loaded or inputs are invalid.
     * @package
     *
     * @description
     * Loads modules from a folder, file, or array of files/folders using the instance configuration
     * and merges the resulting API under the specified apiPath.
     *
     * Supports filesystem paths and inline (synthetic / in-memory, #117) content:
     * 1. Single directory path (original behavior)
     * 2. Single file path (.mjs, .cjs, .js)
     * 3. Array of file and/or directory paths
     * 4. A bare function — mounted as a single `default` leaf (no filesystem touched)
     * 5. A plain object export map — its own keys mount as leaves, including keys that share an
     *    option name (options are never auto-extracted from this argument)
     * 6. A `{ exports, ...options }` object — `exports` is the content (a `{ default?, ...named }`
     *    map); the sibling keys are applied as call options (an explicit 3rd-arg option wins)
     *
     * When an array is provided, each path is processed sequentially,
     * honoring collision settings, metadata, and ownership for each.
     *
     * @example
     * // Directory
     * await manager.addApiComponent({
     * 	apiPath: "plugins",
     * 	folderPath: "./plugins",
     * 	options: { moduleID: "plugins-core", metadata: { version: "1.0.0" } }
     * });
     *
     * @example
     * // Single file
     * await manager.addApiComponent({
     * 	apiPath: "utils",
     * 	folderPath: "./helpers/string-utils.mjs",
     * 	options: { metadata: { author: "team" } }
     * });
     *
     * @example
     * // Array of files and folders
     * await manager.addApiComponent({
     * 	apiPath: "extensions",
     * 	folderPath: ["./ext/plugin1.mjs", "./ext/plugin2.mjs", "./ext/utils"],
     * 	options: { collisionMode: "merge" }
     * });
     */
    addApiComponent(params: {
        apiPath: string;
        folderPath: string | string[] | Function | Record<string, unknown>;
        options?: Record<string, unknown> | undefined;
    }): Promise<string | string[]>;
    /**
     * The state whose history an add records into: that of the api manager the instance (or the run's copy) has now. It
     * is this manager's own, except for an add that began before a full reload swapped in its new copy and finishes
     * after: that add mounts into the new tree, so it goes in the new copy's history, and is replayed by the reloads
     * after it.
     * @returns {{addHistory: object[], operationHistory: object[]}} The state.
     * @private
     *
     * @example
     * listPush(this._historyState().operationHistory, entry);
     */
    private _historyState;
    /**
     * Roll back a failed versioned add.
     *
     * @description
     * Called when `versionManager.registerVersion()` throws after the API tree, cache,
     * ownership, and history have already been mutated by `addApiComponent()`. Scrubs
     * the "add" entries this add recorded (and no other) from the history, then delegates tree/cache/ownership
     * and `addHistory` cleanup to `removeApiComponent({ recordHistory: false })` so that
     * no spurious "remove" entry is pushed into `operationHistory`.
     *
     * The rollback is best-effort: if `removeApiComponent` itself throws the error is
     * swallowed and the caller re-throws the original registration error.
     *
     * @param {object} opts - Rollback context.
     * @param {string} opts.moduleID - The moduleID of the just-added component.
     * @param {string} opts.effectivePath - The effective (versioned) mount path, e.g. "v1.auth".
     * @param {object|null} [opts.recordedAdd=null] - The `addHistory` entry the add pushed, or null when it pushed none.
     * @param {object|null} [opts.recordedOperation=null] - The `operationHistory` entry the add pushed, or null when it
     *   pushed none.
     * @returns {Promise<void>}
     * @package
     *
     * @example
     * await this._rollbackFailedVersionedAdd({ moduleID, effectivePath, recordedAdd, recordedOperation });
     */
    _rollbackFailedVersionedAdd({ moduleID, effectivePath, recordedAdd, recordedOperation }: {
        moduleID: string;
        effectivePath: string;
        recordedAdd?: object | null | undefined;
        recordedOperation?: object | null | undefined;
    }): Promise<void>;
    /**
     * Does `apiPath` have any descendant currently owned by a module other than `moduleIDKey`?
     * Scans the full ownership registry (every registered path). Used only for ROOT-mount removals, so a
     * container created by a root mount isn't deleted out from under a sibling another module added beneath
     * it (e.g. `api.add("x.b", …)` after another module created `x`). Not used for normal component removals
     * — those own their whole subtree, and the registry can hold stale post-reload entries. Returns false
     * for an empty/root apiPath.
     * @param {string} apiPath - Container path to test.
     * @param {string} moduleIDKey - The module being removed.
     * @returns {boolean} True if a descendant is owned by another module.
     * @private
     */
    private _hasForeignOwnedDescendant;
    /**
     * Remove API modules at runtime.
     * @param {string} pathOrModuleId - An apiPath (dotted), a moduleID, or the internal composite module id.
     * @param {object} [options={}] - Options.
     * @param {string} [options.scopedApiPath] - When set, `pathOrModuleId` is resolved strictly as a
     *   moduleID and only that module's single node at `scopedApiPath` is removed (drives the public
     *   two-argument `api.remove(apiPath, id)`); sibling modules and the module's other mounts stay.
     * @param {boolean} [options.recordHistory=true] - Whether to record the removal in the add/operation history.
     * @param {object|null} [options.writer] - The removing module's wrapper, or null for host code, when the caller read
     *   it before an await; read from the runtime otherwise (#625).
     * @returns {Promise<boolean>} True if something was removed, false if nothing matched.
     * @throws {SlothletError} When inputs are invalid.
     * @package
     *
     * @description
     * Removes an API subtree by apiPath, or every path owned by a moduleID. The argument is resolved by
     * splitting on the reserved composite separator ({@link MODULE_ID_SEPARATOR}): a plain id (which can
     * never contain the separator) passes through whole, while a composite module id strips to
     * its base. It matches a registered module verbatim or by its auto-generated `<base>_<hash>` form, and
     * otherwise falls back to treating the argument as an apiPath.
     *
     * @example
     * await manager.removeApiComponent("plugins.tools"); // Remove by API path
     *
     * @example
     * await manager.removeApiComponent("plugins-core"); // Remove all paths owned by a module ID
     *
     * @example
     * await manager.removeApiComponent("plugins-core", { scopedApiPath: "plugins.tools" }); // just that node
     */
    removeApiComponent(pathOrModuleId: string, options?: {
        scopedApiPath?: string | undefined;
        recordHistory?: boolean | undefined;
        writer?: object | null | undefined;
    }): Promise<boolean>;
    /**
     * Reload API modules using cache system.
     * @param {object} params - Reload parameters.
     * @param {?string} params.apiPath - API path to reload.
     * @param {?string} params.moduleID - ModuleId to reload.
     * @returns {Promise<void>}
     * @package
     *
     * @description
     * Reloads modules from disk using cached parameters. For moduleID reload, rebuilds
     * entire cache and restores all paths. For apiPath reload, rebuilds all contributing
     * moduleID caches and merges implementations.
     *
     * @example
     * await manager.reloadApiComponent({ moduleID: "plugins_abc123" });
     * await manager.reloadApiComponent({ apiPath: "plugins" });
     */
    reloadApiComponent(params: {
        apiPath: string | null;
        moduleID: string | null;
    }): Promise<void>;
    /**
     * Reload by moduleID - rebuild cache and restore all paths
     * @param {string} moduleID - Module identifier
     * @returns {Promise<void>}
     * @private
     */
    private _reloadByModuleID;
    /**
     * Reload by API path - find affected caches, rebuild them, update impls.
     *
     * Accepts "." for base module. For other paths, the resolution order is:
     * 1. Exact cache endpoint match
     * 2. Child caches (endpoints under the path)
     * 3. Ownership history (modules that registered the exact path)
     * 4. Parent cache (most specific cache whose scope covers the path)
     *
     * @param {string} apiPath - API path or "." for base module
     * @param {Object} [options] - Optional reload options
     * @param {Object} [options.metadata] - Metadata to merge for the reloaded path after rebuild
     * @returns {Promise<void>}
     * @private
     */
    private _reloadByApiPath;
    /**
     * Find all cache entries that need to be rebuilt for a given API path.
     *
     * Resolution order:
     * 1. "." or "" or null → base module cache(s) (endpoint ".")
     * 2. Exact endpoint match → that specific cache
     * 3. Child caches → caches whose endpoint is under the given path
     * 4. Ownership history → modules that registered the exact path
     * 5. Parent cache → most specific cache whose scope covers the path
     *
     * @param {string} apiPath - The API path to find caches for
     * @returns {string[]} Array of moduleIDs to reload
     * @private
     */
    private _findAffectedCaches;
    /**
     * Carry what code wrote into an api tree at runtime (`self.x = …`, a member the host set on the api, a value written
     * over a module's member) into a copy of the tree built from the same modules for a run (see `Slothlet#buildCopy`),
     * which has only what loads and the replayed `add()` / `remove()` history. Walks the nodes both trees have; a lazy
     * node the copied tree loaded is loaded in the copy first. A member a module created stays that module's in the copy.
     * A plain object or array written at runtime is the same object in both trees, as a shallow copy shares it.
     *
     * With a run's snapshot (a copy built for a run that changes the tree it started on), what is carried is what the
     * tree held as of the run's start (see `helpers/run-snapshot`): `fromRoot` is the root the run started on, a node the
     * instance changed since is read from its version for the start, and a member a node of the copy took from a module's
     * object that the instance changed since is written back as it was then.
     *
     * With an `outer` context (a copy built for a run nested in the run that owns the copied tree), what is carried is
     * what that tree held as of the nested run's start on the owner's clock (#1281): a node of the tree itself is read
     * from the version the owner saved for that start, and a member a node of the copy took from a module's object that
     * the owner changed since is written back as it was then. The instance's nodes a borrowed key holds answer `snap` as
     * above.
     *
     * @param {object|Function} fromRoot - The copied tree's root.
     * @param {object|Function} toRoot - The copy's root (this api manager's tree).
     * @param {object|null} fromOwnership - The copied tree's ownership records.
     * @param {object|null} [snap=null] - The snapshot of the run the copy is built for, or null to carry what the tree holds now.
     * @param {object|null} [builtinSnap=snap] - The snapshot of the run whose own copies of built-ins the copy holds: a
     *   nested run's, or a run's whose copy carries what the tree holds now, so what its code changes in them stays in it.
     * @param {{snap: object, owner: object, start: number}|null} [outer=null] - For a copy of a tree a run owns, built
     *   for a run nested in it: the nested run's snapshot, the owner's, and the nested run's start on the owner's clock
     *   (see `Slothlet#outerStartOf`).
     * @returns {Promise<void>}
     * @internal
     */
    carryRuntimeMembers(fromRoot: object | Function, toRoot: object | Function, fromOwnership: object | null, snap?: object | null, builtinSnap?: object | null, outer?: {
        snap: object;
        owner: object;
        start: number;
    } | null): Promise<void>;
    /**
     * Write what a full-isolation run's `self` kept before the run had a tree of its own (see `makeRunSelf` in
     * `handlers/unified-wrapper/run`), and what the run's changes made on the instance then (see `noteInstanceChange`
     * there), into the tree built for the run, in the order the run made the changes, as
     * {@link ApiManager#carryRuntimeMembers} carries what was written into a tree at runtime: each change was checked when
     * the run made it, so it is made here as the framework's own write, a node written being carried as what was written
     * for the copy to make its own node of. A member the run's module created is recorded as that module's.
     *
     * @param {RunWrite[]} log - The changes.
     * @returns {void}
     * @internal
     */
    carryRunWrites(log: RunWrite[]): void;
    /**
     * Collect user-set custom properties from a proxy/wrapper that are NOT in the fresh API.
     * Custom properties are those set by the user at runtime (e.g., api.custom.testFlag = true)
     * that should survive a selective reload.
     * @param {Object} existingProxy - The existing proxy/wrapper to collect from
     * @param {Object} freshApi - The fresh API from rebuild (keys to exclude)
     * @param {?*} [previousHolder=null] - The reloading module's previous build at this node, the exact
     *   record of what it contributed last time (see `#accessorWasOurs`). Null when unknown.
     * @param {boolean} [carryAccessors=true] - Whether accessor members are stashed for the restore.
     *   False when only the collected keys are read (#restoreInto).
     * @returns {Object} Map of custom property names to their values
     * @private
     */
    private _collectCustomProperties;
    /**
     * Restore previously collected custom properties onto a proxy/wrapper after reload.
     * @param {Object} proxy - The proxy to restore properties onto
     * @param {Object} customProps - Map of property names to values from _collectCustomProperties
     * @private
     */
    private _restoreCustomProperties;
    /**
     * Apply one module's rebuilt contribution to a namespace wrapper during a reload, rebuilding only
     * that module's (#525).
     *
     * @description
     * A namespace can be shared: modules added at the same apiPath (and the module that already owned
     * it) each contribute children to it. A forced replace would clear all of them, so first the
     * children are split by contributor (see `_partitionNamespaceChildren`):
     * - a child only other modules contribute is set aside and put back untouched (same
     *   wrapper reference);
     * - a subfolder both sides contribute to is set aside too, then rebuilt the same way one level
     *   down, so the module's changes inside it apply and the other modules' children there stay;
     * - everything else is the module's own and is rebuilt by the replace.
     * The rebuilt children are attributed to `moduleID`, whichever module created the namespace.
     * A callable namespace answers with the function ownership names, another module's included — whichever
     * module supplied it, the one that created the namespace or a later add that merged it in (#533, #2196).
     * @param {object} wrapper - The raw namespace wrapper receiving the rebuilt contribution.
     * @param {string} apiPath - The namespace's api path.
     * @param {*} implForReload - The module's rebuilt contribution at this level.
     * @param {string} moduleID - The module being restored.
     * @param {object} scope - Reload scope.
     * @param {*} scope.previousApi - The module's contribution at this level before the reload. Its
     *   descriptors are the exact record of what the module contributed here, which the accessor
     *   carry reads to skip members the module's own new file dropped (#2138).
     * @param {?Map<string, Array<{entry: Object, isMergeLoss: boolean}>>} scope.ownershipBefore - Ownership
     *   stacks from before the rebuild (null when ownership tracking is off).
     * @param {{ held: Set<string>, mounts: string[] }} [scope.placement] - Other modules' mounts, and the ones that replaced what was there
     *   (from `_foreignPlacement`).
     * @returns {Promise<void>}
     * @private
     */
    private _applyScopedImpl;
    /**
     * The impl to rebuild a shared subfolder from: the module's rebuilt node at that path, as a plain
     * object of its children (or its function, for a callable node). A lazy node is materialized
     * first; a module that no longer contributes there yields an empty object (#525).
     * @param {*} node - The rebuilt module's value at the subfolder's path, if any.
     * @returns {Promise<*>} The impl to apply.
     * @private
     */
    private _namespaceImplOf;
    /**
     * Where the modules a reload does not rebuild are mounted, and which of those mounts replaced what was
     * there and still hold it (#530).
     * @param {string} moduleID - The reloaded module.
     * @param {?Map<string, Array<{entry: Object, isMergeLoss: boolean}>>} ownershipBefore - Ownership stacks
     *   from before the rebuild (null when ownership tracking is off).
     * @returns {{ held: Set<string>, mounts: string[] }} `mounts`: every other module's endpoint.
     *   `held`: the endpoints another module was added at under "replace" (forceOverwrite included) and
     *   still owns.
     * @private
     *
     * @description
     * A "replace" add swaps the whole subtree at its endpoint: the incoming module's content is what is
     * live there and the overwritten module's members under it are shadowed off the surface. A reload
     * of the overwritten module must leave that outcome alone. Whether the overwriting module still
     * holds its endpoint is read from the ownership record's owner there (as it stood before the
     * rebuild); with ownership tracking off, from add order — no later "replace" add of the
     * reloaded module covering it.
     */
    private _foreignPlacement;
    /**
     * Give the members a "replace" add shadowed off a module's mount this reload's code, so removing the
     * overwriting module later re-attaches the module's current code rather than its code from before
     * the reload (#530). A shadowed member the rebuilt module no longer exports is dropped.
     * @param {string} moduleID - The reloaded module.
     * @param {string} endpoint - Its mount path.
     * @param {*} freshApi - Its rebuilt api.
     * @returns {Promise<void>}
     * @private
     */
    private _refreshReplaceShadows;
    /**
     * Split a namespace's children by who contributes them, for a forced replace that rebuilds only
     * the reloaded module, and set aside every child the replace must not rebuild (#525).
     * Contributors come from the ownership stack at `<apiPath>.<key>` as it stood before the rebuild (the
     * live stack for a path that had none), or the child wrapper's own moduleID when ownership tracking
     * is off. User-assigned overrides and plain values are left in
     * place: `_collectCustomProperties` already carries those across the reload.
     * @param {object} wrapper - The raw namespace wrapper about to receive the rebuilt impl.
     * @param {string} apiPath - The namespace's api path.
     * @param {string} moduleID - The reloaded module.
     * @param {?Map<string, Array<{entry: Object, isMergeLoss: boolean}>>} ownershipBefore - Ownership stacks
     *   from before the rebuild.
     * @param {{ held: Set<string>, mounts: string[] }} [placement] - Other modules' mounts, and the ones that replaced what was there. A
     *   child another module replaced is kept whole; a child with another module mounted inside it is
     *   rebuilt level by level (#530).
     * @returns {{ foreign: Map<string, PropertyDescriptor>, shared: Map<string, PropertyDescriptor>, keyOrder: string[] }}
     *   Children only other modules contribute (`foreign`), subfolders both sides contribute to
     *   (`shared`), and the namespace's key order before they were set aside.
     * @private
     */
    private _partitionNamespaceChildren;
    /**
     * How a namespace at the api root takes a reload of `moduleID`, judged as
     * {@link ApiManager#_partitionNamespaceChildren} judges a child of a namespace, without setting it aside: `"held"` when
     * another module replaced it and still holds it, `"shared"` when another module contributes to it or is mounted inside
     * it, and `"own"` when only the reloaded modules contribute.
     * @param {object} wrapper - The raw wrapper at the root key.
     * @param {string} key - The root key.
     * @param {string} moduleID - The reloaded module.
     * @param {?Map<string, Array<{entry: Object, isMergeLoss: boolean}>>} ownershipBefore - Ownership stacks from before
     *   the rebuild.
     * @param {{ held: Set<string>, mounts: string[] }} [placement] - Other modules' mounts, and the ones that replaced
     *   what was there.
     * @returns {"held"|"shared"|"own"} The answer.
     * @private
     */
    private _rootKeyContribution;
    /**
     * Every module a wrapper's materialized subtree carries, from each wrapper's own moduleID — the
     * contributors of a namespace when ownership tracking is off (#525). Walks raw wrappers only, so an
     * unmaterialized lazy subtree is never materialized by the walk.
     * @param {object} rawWrapper - The raw wrapper to start from.
     * @param {Set<object>} [seen] - Wrappers already walked.
     * @returns {string[]} The moduleIDs found.
     * @private
     */
    private _subtreeModuleIDs;
    /**
     * Put the children `_partitionNamespaceChildren` set aside back on the namespace wrapper, keeping
     * the namespace's original key order: keys that existed before the reload keep their place, keys
     * the reload introduced follow them (#525).
     * @param {object} wrapper - The raw namespace wrapper that received the rebuilt impl.
     * @param {{ foreign: Map<string, PropertyDescriptor>, shared: Map<string, PropertyDescriptor>, keyOrder: string[] }} split -
     *   Result of `_partitionNamespaceChildren`.
     * @returns {void}
     * @private
     */
    private _reattachSetAsideChildren;
    /**
     * Restore API from fresh rebuild by updating existing wrapper.
     * For non-root endpoints, updates the wrapper's implementation without replacing structure.
     * For root endpoints, merges keys directly as addApiComponent does.
     * @param {object} freshApi - Fresh API from rebuild
     * @param {string} endpoint - Original endpoint path
     * @param {string} moduleID - Module identifier
     * @param {string} collisionMode - Collision handling mode
     * @param {object} [scope] - What else shares the namespace (#525).
     * @param {*} [scope.previousApi=null] - This module's build from before the reload, used to tell
     *   whether a callable namespace's function came from this module or from a co-mounted one. Its
     *   descriptors are also the exact record of what the module contributed at each node, which the
     *   accessor carry reads to skip members the module's own new file dropped (#2138).
     * @param {?Map<string, Array<{entry: Object, isMergeLoss: boolean}>>} [scope.ownershipBefore=null] -
     *   Ownership stacks from before the rebuild, which decide what the reload keeps.
     * @param {{ held: Set<string>, mounts: string[] }} [scope.placement=null] - Other modules' mounts, and the ones that replaced what was
     *   there (#530).
     * @returns {Promise<void>}
     * @private
     */
    private _restoreApiTree;
    #private;
}
/**
 * One change a full-isolation run's `self` kept before the run had a tree of its own (see `makeRunSelf` in
 * `handlers/unified-wrapper/run`), replayed by {@link ApiManager#carryRunWrites}.
 */
export type RunWrite = {
    /**
     * - The path of the object changed, from the api root.
     */
    parts: string[];
    /**
     * - The member changed, or null for a change to the object itself.
     */
    prop: string | symbol | null;
    /**
     * - The change: `"set"`, `"define"` or `"delete"` of a member, `"prototype"` or `"close"` of the
     * object itself.
     */
    op: string;
    /**
     * - The prototype given, for `"prototype"`.
     */
    prototype?: object | null | undefined;
    /**
     * - The value set, for `"set"`.
     */
    value?: any;
    /**
     * - The descriptor defined, for `"define"`.
     */
    descriptor?: object | undefined;
    /**
     * - The module that created the member, when the run's module created it.
     */
    created?: string | null | undefined;
};
import { ComponentBase } from "#factories/component-base";
//# sourceMappingURL=api-manager.d.mts.map