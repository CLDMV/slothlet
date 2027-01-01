/**
 * Tracks, per Slothlet instance, every mounted module's raw contribution of a real function at any
 * api path, and resolves — on demand, at rebuild/cascade time, never inside the event handler
 * itself — which configured routine(s) each one matches.
 *
 * @description
 * Interpretation is deliberately deferred: a module's ownership *endpoint* (its own mount root,
 * needed for mount-relative name matching) is not recorded until AFTER all of that module's own
 * `impl:created` events have already fired (see `api-manager.mjs`'s `addApiComponent` —
 * `setModuleEndpoint` runs once, after `buildAPI` has already built and emitted for every leaf).
 * Matching inside the event handler would therefore see `undefined` for a brand-new module's own
 * endpoint on its very first events. Capturing the raw `{apiPath, moduleID, fn}` unconditionally and
 * resolving matches later — once every relevant `setModuleEndpoint` call has definitely run —
 * sidesteps that ordering hazard entirely.
 *
 * @class RoutineManager
 * @extends ComponentBase
 * @public
 */
export class RoutineManager extends ComponentBase {
    static slothletProperty: string;
    /**
     * Create a RoutineManager instance.
     * @param {object} slothlet - Slothlet class instance.
     */
    constructor(slothlet: object);
    set raw(list: Array<{
        apiPath: string;
        moduleID: string;
        fn: Function;
    }>);
    /**
     * The raw capture list. Assigning a new list drops the lookup index (see {@link RoutineManager#rawIndex}).
     * @type {Array<{apiPath: string, moduleID: string, fn: Function}>}
     */
    get raw(): Array<{
        apiPath: string;
        moduleID: string;
        fn: Function;
    }>;
    /**
     * Every `raw` entry's originating `UnifiedWrapper`, keyed `moduleID -> apiPath -> wrapper` —
     * populated alongside `raw` in {@link RoutineManager#onImplCreated} purely so a
     * build-attempt-wide revert ({@link RoutineManager#revertSpeculativeState}) can invalidate
     * exactly the wrapper(s) IT speculatively created, without needing a concrete api-tree
     * reference to walk. Never consulted by routine execution itself — `raw`'s own `fn` field
     * stays the single source of truth there. Nested (not a single `` `${moduleID}:${apiPath}` ``
     * string key) because `:` is a valid character in a user-supplied moduleID — a flat string
     * key risked one module's prefix-scan (e.g. `pruneModule("a")`, matching `"a:"`) wrongly
     * catching another module's entries (e.g. moduleID `"a:b"`'s own `"a:b:sub.path"` key)
     * (#372/#373 review, suppressed finding).
     * @type {Map<string, Map<string, object>>}
     */
    rawWrappers: Map<string, Map<string, object>>;
    /**
     * Recording guard. `rebuildStacks()` (and its narrower reactive counterpart,
     * `#reactivelyPatchStack()` — #362) overwrite live api properties, which re-enters
     * `onImplCreated` via the same `impl:created` event every other write goes through — this
     * flag is turned off for the duration of that overwrite so the stacked callable just
     * installed is never captured as a phantom contributor to its own chain.
     * @type {boolean}
     */
    recording: boolean;
    /**
     * Compiled-glob-pattern cache, keyed by the raw pattern string (never includes a leading `^`
     * — callers strip that themselves before compiling).
     * @type {Map<string, function(string): boolean>}
     */
    patternCache: Map<string, (arg0: string) => boolean>;
    /**
     * What the most recent automatic run of each mode actually invoked, keyed by mode: every
     * contributor's raw `fn` and its leaf wrapper (#542). The dispose builtins consult it through
     * {@link RoutineManager#ranInModeRun} so a root `shutdown`/`destroy` export the routine run
     * already invoked is not invoked a second time as the root user hook.
     * @type {Map<string, Set<unknown>>}
     */
    modeRunInvoked: Map<string, Set<unknown>>;
    /**
     * The set the mode run in progress records into, or `null` outside one (#542).
     * @type {Set<unknown>|null}
     */
    activeModeRun: Set<unknown> | null;
    /**
     * Discard all captured state. Called at the start of every `load()` (including `reload()`,
     * which re-invokes `load()` on the same instance) so a previous cycle's contributors never
     * bleed into a fresh compose.
     * @returns {void}
     * @public
     */
    public reset(): void;
    /**
     * Lifecycle subscriber for BOTH `impl:created` and `impl:changed` (subscribed to both in
     * src/slothlet.mjs's `_setupLifecycleSubscribers()`). Captures a contribution's raw
     * `{apiPath, moduleID, fn}` unconditionally — routine-name interpretation happens later, at
     * rebuild/cascade time (see the class-level description for why).
     *
     * @description
     * Subscribed to the INTERNAL contribution stream (#398), `emitInternal("impl:created"/"impl:changed")`,
     * which fires once per contribution BEFORE collision resolution decides which contributor's value
     * survives onto the composed tree — so every contributor is captured, not just the merge winner.
     * Reads the leaf's callable from `data.wrapper.____impl` (present on every such event, eager and
     * lazy); the raw `data.impl` field no longer exists (that was the enforcement-bypassing leak #398
     * removed). The real `UnifiedWrapper` instance, when there is one, arrives on `data.____wrapperRef`.
     *
     * Also subscribed to `impl:changed` so a LATE, direct reassignment (`self.auth.shutdown = fn`,
     * done after the module that owns `auth` finished loading) is captured too, not just the
     * original module-load-time contribution — and, symmetrically, so a later reassignment AWAY
     * from a function (to an object, `null`, or any other non-function value) removes the earlier
     * capture rather than leaving a stale function contribution behind for a cascade to invoke.
     * @param {object} data - `impl:created` / `impl:changed` event payload.
     * @returns {void}
     * @public
     */
    public onImplCreated(data: object): void;
    /**
     * Lifecycle subscriber: `impl:removed`. Prunes a removed module's raw contribution.
     * @param {object} data - `impl:removed` event payload.
     * @returns {void}
     * @public
     */
    public onImplRemoved(data: object): void;
    /**
     * Re-key one module's captured contributions from the path its mount was asked at to the path it
     * landed at — a mount that ran through an alias (#1167). The captures are keyed by the api path
     * the build gave the wrappers (the asked-for path), while ownership is recorded where the content
     * landed (#673); a contribution still keyed at the asked-for path then fails the current-owner
     * check and never joins the cascade. The api paths are rewritten in place, preserving order, and
     * the wrapper map's keys follow.
     * @param {string} moduleID - The mounted module's id.
     * @param {string} fromPath - The path the mount was asked at.
     * @param {string} toPath - The path the mount landed at.
     * @returns {void}
     * @public
     *
     * @example
     * routineManager.rekeyModulePath(moduleID, "guest.x.ref", "victim.v");
     */
    public rekeyModulePath(moduleID: string, fromPath: string, toPath: string): void;
    /**
     * Prune every raw-captured contribution at or below a given api path for one moduleID — the
     * scoped-removal analog of {@link RoutineManager#pruneModule}, for when a whole SUBTREE (not
     * just its own top-level property) is deleted from the live tree.
     * @param {string} apiPath - The removed subtree's own root path.
     * @param {string} moduleID - Module identifier whose descendant contributions to prune.
     * @returns {void}
     * @public
     *
     * @description
     * The scoped two-argument `api.remove(apiPath, id)` deletes the ENTIRE live subtree
     * rooted at `apiPath` (`ApiManager#deletePath`), but `impl:removed` only ever fires for the
     * exact property that was deleted — never for descendants that were simply carried away with
     * it. A nested routine capture like `auth.initialize` therefore survived indefinitely in `raw`
     * after removing `auth`, still invoked by `routines.stack: true`'s cascades even though its
     * whole subtree is gone (#372/#373 review, suppressed finding).
     *
     * @example
     * routineManager.pruneSubtree("auth", moduleID);
     */
    public pruneSubtree(apiPath: string, moduleID: string): void;
    /**
     * Prune every raw-captured contribution belonging to a module, regardless of whether it was
     * ever the live property at its own path.
     * @param {string} moduleID - Module identifier being fully removed.
     * @returns {Array<object>} The captured wrappers still live in the api tree, left un-invalidated for the
     *   caller to invalidate once its removal has detached them (#555).
     * @public
     *
     * @description
     * `onImplRemoved()` alone is not enough for a whole-module removal: it prunes by (apiPath,
     * moduleID) on the `impl:removed` lifecycle event, which fires only when a property is actually
     * DELETED from the live composed tree. A module that lost a collision (a merge-loser, recorded
     * in ownership but never installed as the live property at its path) is never the live property,
     * so removing it resolves as an ownership "restore" (the current owner's value is re-applied,
     * unchanged) rather than a "delete" — `impl:removed` never fires for the loser's own entry, and
     * its raw contribution would otherwise survive `api.remove()` indefinitely, still invoked under
     * `routines.stack: true` (#372). Call this alongside `OwnershipManager#unregister()` for a
     * whole-module removal, which already discards every path the module owned regardless of
     * whether the live tree changed for each one.
     *
     * @example
     * ownership.unregister(moduleID);
     * routineManager.pruneModule(moduleID);
     */
    public pruneModule(moduleID: string): Array<object>;
    /**
     * Snapshot the raw contributions moduleID currently has, keyed by apiPath, for later restoration
     * @param {string} moduleID - Module identifier to snapshot.
     * @returns {Map<string, {fn: Function, index: number, wrapper: object|undefined}>} One entry per
     *   apiPath the module currently contributes to.
     * @public
     *
     * @description
     * Call this BEFORE a candidate build's construction (buildAPI) runs, so a later revert can tell
     * an apiPath moduleID already genuinely contributed to (whose entry must be restored, not
     * dropped) from one the candidate build's own speculative `impl:created` capture fabricated
     * (which must be discarded outright). Capturing `wrapper` alongside `fn`/`index` lets a restore
     * put the ORIGINAL wrapper back into {@link RoutineManager#rawWrappers} tracking too — otherwise
     * a candidate's own re-touch of the pair overwrites that tracking with its own (about to be
     * invalidated) wrapper, and restoring only `raw` leaves nothing correctly tracked for the
     * pre-candidate contribution (#372/#373 review, suppressed finding).
     *
     * @example
     * const snapshot = routineManager.snapshotRawEntries("same-mod");
     */
    public snapshotRawEntries(moduleID: string): Map<string, {
        fn: Function;
        index: number;
        wrapper: object | undefined;
    }>;
    /**
     * Snapshot exactly one (apiPath, moduleID) raw entry's function and array position, for a single
     * internal candidate's own revert — the single-path analog of
     * {@link RoutineManager#snapshotRawEntries}.
     * @param {string} apiPath - Full api path the candidate is about to (re-)contribute to.
     * @param {string} moduleID - Module identifier making the contribution.
     * @returns {{fn: Function, index: number, wrapper: object|undefined}|undefined} The prior
     *   function, its position in `raw`, and its tracked wrapper (if any) — or `undefined` if none.
     * @public
     *
     * @description
     * `processFiles()`'s internal collision branches each construct a `UnifiedWrapper` (firing
     * `impl:created`, unconditionally capturing into `raw`) BEFORE calling `assignToApiPath()` to
     * learn whether that specific candidate is actually accepted. Call this immediately before
     * constructing the wrapper for one such branch, then {@link RoutineManager#revertRawEntry} after
     * a `false` assignment result, so a skip/warn-rejected internal candidate's raw capture is
     * corrected without needing a whole-module snapshot (#372/#373 review). Capturing `index`
     * alongside `fn` lets a restore re-insert at the original registration position instead of
     * appending, preserving `routines.stack: true`'s registration-order execution semantics (#372/#373
     * review, suppressed finding).
     *
     * @example
     * const priorEntry = routineManager.snapshotRawEntry("thing.initialize", moduleID);
     * const wrapper = new UnifiedWrapper(...);
     * const assigned = assignToApiPath(targetApi, "thing", wrapper.___createProxy(), {...});
     * if (!assigned) routineManager.revertRawEntry("thing.initialize", moduleID, priorEntry);
     */
    public snapshotRawEntry(apiPath: string, moduleID: string): {
        fn: Function;
        index: number;
        wrapper: object | undefined;
    } | undefined;
    /**
     * Restore or drop exactly one (apiPath, moduleID) raw entry after an internal candidate at that
     * path was rejected — the single-path analog of
     * {@link RoutineManager#revertSpeculativeState}/{@link RoutineManager#revertSpeculativeSubtree}.
     * @param {string} apiPath - Full api path the rejected candidate targeted.
     * @param {string} moduleID - Module identifier the rejected candidate belongs to.
     * @param {{fn: Function, index: number}|undefined} priorEntry - This pair's snapshot from BEFORE
     *   the candidate's own wrapper construction ran, from {@link RoutineManager#snapshotRawEntry} —
     *   `undefined` when there was no genuine prior contribution (the candidate's capture must be
     *   dropped outright).
     * @returns {void}
     * @public
     *
     * @example
     * routineManager.revertRawEntry("thing.initialize", moduleID, priorEntry);
     */
    public revertRawEntry(apiPath: string, moduleID: string, priorEntry: {
        fn: Function;
        index: number;
    } | undefined): void;
    /**
     * Revert a speculative API subtree's raw routine contributions
     * @param {object} api - API object or subtree (the same candidate value addApiComponent built).
     * @param {string} moduleID - Module identifier whose speculative contributions to revert.
     * @param {string} path - Current API path.
     * @param {Map<string, Function>} priorEntries - Snapshot from
     *   {@link RoutineManager#snapshotRawEntries}, taken before the candidate build ran, of what
     *   moduleID already genuinely contributed.
     * @param {WeakSet} [visited] - Visited objects (prevents circular refs).
     * @returns {void}
     * @public
     *
     * @description
     * Mirrors OwnershipManager#revertSpeculativeSubtree()'s reasoning for the same underlying cause:
     * `onImplCreated` fires from the SAME `impl:created`/`impl:changed` events during a candidate
     * build's construction, before addApiComponent's own collision decision runs — capturing every
     * constructed wrapper's function into `this.raw` regardless of whether the build is later
     * accepted. Under `routines.stack: true` (which bypasses ownership filtering entirely), a
     * skip/warn-rejected candidate's raw entry would otherwise still be invoked by root-anchored
     * routines and the exact-path stacked callable, even though its module was never actually
     * mounted. At each level: if `priorEntries` has this exact apiPath, moduleID already
     * contributed to it before this build — restore that function (a later re-registration for the
     * same pair replaces in place, so a rejected candidate's fn would otherwise silently overwrite a
     * genuine, pre-existing contribution). Otherwise the entry is purely speculative — drop it.
     *
     * @example
     * const priorEntries = routineManager.snapshotRawEntries("same-mod");
     * // ...buildAPI runs, candidate is rejected...
     * routineManager.revertSpeculativeSubtree(apiToMerge, "same-mod", "thing", priorEntries);
     */
    public revertSpeculativeSubtree(api: object, moduleID: string, path: string, priorEntries: Map<string, Function>, visited?: WeakSet<any>): void;
    /**
     * Revert every speculative raw contribution currently on record for a module, driven by the
     * module's own current `raw` entries rather than a candidate api-tree reference
     * @param {string} moduleID - Module identifier whose speculative raw entries to revert.
     * @param {Map<string, Function>} priorEntries - Snapshot from
     *   {@link RoutineManager#snapshotRawEntries}, taken before the candidate build ran.
     * @returns {void}
     * @public
     *
     * @description
     * Mirrors `OwnershipManager#revertSpeculativeState()`'s reasoning: `revertSpeculativeSubtree`
     * needs a concrete api-tree value to walk, which may not exist when `buildAPI()` or
     * `setValueAtPath()` throws partway through a candidate build. Reads `this.raw` directly for
     * whatever paths this moduleID currently has an entry at, restoring the ones already present in
     * `priorEntries` and dropping the rest (#372 review).
     *
     * Also invalidates ({@link module:@cldmv/slothlet/handlers/unified-wrapper~UnifiedWrapper#___invalidate})
     * whatever wrapper this now-aborted build attempt itself constructed at each reverted path —
     * `revertSpeculativeSubtree()`'s two callers already pair it with
     * `ApiManager#invalidateSpeculativeWrappers()` on a concrete tree; this is the state-only
     * variant's equivalent, since there is no tree here to walk. Restoring/dropping the raw `fn`
     * alone is not enough when `materializeOnCreate` (`config.loader.materialize`) is set: that
     * wrapper can already be materializing in the background and would otherwise re-apply its
     * result and re-fire `impl:changed` after this rollback (#372/#373 review, suppressed finding).
     * A path this build attempt never touched (`raw`'s current `fn` still equals what `priorEntries`
     * already had) keeps whatever wrapper it already had — only a CHANGED (apiPath, moduleID) pair
     * had its wrapper constructed during this now-abandoned attempt.
     *
     * @example
     * const priorEntries = routineManager.snapshotRawEntries("same-mod");
     * try {
     *   // ...buildAPI/setValueAtPath run and throw...
     * } catch (err) {
     *   routineManager.revertSpeculativeState("same-mod", priorEntries);
     *   throw err;
     * }
     */
    public revertSpeculativeState(moduleID: string, priorEntries: Map<string, Function>): void;
    /**
     * Run one exact api path's stacked contributors directly (the callable installed at that path
     * by {@link rebuildStacks} delegates here). Every contributor runs regardless of an earlier
     * one's failure; if any failed, one aggregate `ROUTINE_FAILED` error is thrown once all of them
     * have run (see {@link #throwAggregate}).
     * @param {string} apiPath - Exact composed api path.
     * @param {Array} [args] - Arguments forwarded to every contributor.
     * @param {object} [routine] - The specific routine config this callable was built for
     *   ({@link #buildStackedCallable}'s own caller, {@link rebuildStacks}, always supplies it).
     *   When present, entries are also filtered by {@link #matches} so a mount-relative name
     *   pattern belonging to a DIFFERENT routine that happens to resolve to the same exact apiPath
     *   (e.g. a root module's bare `"initialize"` and an `api.add()`-mounted module's own
     *   `"initialize"`, both composing to the same final path) doesn't invoke that other routine's
     *   raw functions too (#366 review).
     * @returns {Promise<*>} The sole contributor's return value, an ordered array of every
     *   contributor's return value when there are two or more, or `[]` when there are none (e.g. a
     *   stacked callable left in place after its last contributor was removed without an
     *   intervening rebuild) — matching {@link runCascade}'s identical "no contributors" contract.
     * @throws {SlothletError} `ROUTINE_FAILED` — see {@link #throwAggregate}.
     * @public
     */
    public runPath(apiPath: string, args?: any[], routine?: object): Promise<any>;
    /**
     * Run ONE contributor at an exact api path, selected by its `moduleID` (#400 — the mechanism
     * behind `api.<path>.<name>.for(key)`). Unlike {@link runPath}, this deliberately does NOT apply
     * the `routines.stack` owner-filter: selecting a specific co-owner by key is the whole point, so a
     * contributor that would lose the shared-path collision still runs when addressed directly. The
     * contributor runs in its own extent + identity via {@link #runEntries}, exactly as a normal
     * stacked/cascade run does — so `self.*` and permission checks resolve against that contributor.
     * @param {string} apiPath - Exact composed api path.
     * @param {string} key - The contributor's `moduleID`.
     * @param {Array} [args] - Arguments forwarded to the selected contributor.
     * @param {object} [routine] - The routine config the selector was built for; entries are filtered
     *   by {@link #matches} so a different routine sharing the same exact apiPath isn't selected.
     * @returns {Promise<*>} The selected contributor's return value.
     * @throws {SlothletError} `INVALID_ARGUMENT` when no contributor with `moduleID === key` matches
     *   this routine at this path; `ROUTINE_FAILED` when the selected contributor throws.
     * @public
     */
    public runPathFor(apiPath: string, key: string, args?: any[], routine?: object): Promise<any>;
    /**
     * List the `moduleID`s of every contributor to a routine at an exact api path, in registration
     * order (#400 — the mechanism behind `api.<path>.<name>.contributors`). Symmetry with
     * `versioning.list(path)`: it lets a host discover which co-owners it can address via
     * {@link runPathFor} / `.for(key)`. Enumerates every contribution regardless of the
     * `routines.stack` owner-filter, since `.for(key)` can address any of them.
     * @param {string} apiPath - Exact composed api path.
     * @param {object} [routine] - The routine config; entries are filtered by {@link #matches} so a
     *   different routine sharing the same exact apiPath isn't counted.
     * @returns {string[]} The contributors' `moduleID`s at this path, in registration order.
     * @public
     */
    public contributorsAt(apiPath: string, routine?: object): string[];
    /**
     * Run the root cascade for a routine: every matching contribution anywhere, grouped by exact
     * api path — with `routines.stack: true` (the default), contributors colliding at the same path all run
     * together, adjacently; with `routines.stack: false`, only the current owner at
     * that path runs, exactly like a direct call — the groups themselves ordered per the routine's
     * configured `order` (see {@link #orderPaths}). No-op — and returns `undefined` — when the
     * routine isn't configured.
     *
     * @description
     * Force-materializes whatever the routine's pattern requires (see {@link #materializeFor})
     * before reading `this.raw`, so a not-yet-touched lazy contribution is captured rather than
     * missed. Best-effort across the whole cascade: every matching path's group runs regardless of
     * an earlier group's failure; if any contributor anywhere failed, one aggregate `ROUTINE_FAILED`
     * error is thrown once everything has run (see {@link #throwAggregate}).
     * @param {string} name - Routine name.
     * @param {Array} [args] - Arguments forwarded, unchanged, to EVERY contributor at EVERY matching
     *   path — the same broadcast `#runEntries` already gives a single path via {@link runPath}
     *   (#362 review: the cascade previously took no arguments at all).
     * @param {boolean} [skipMaterialize=false] - Skip the {@link #materializeFor} call — internal
     *   use only, for a caller (`#runModeRoutines`) that already force-materialized this exact
     *   routine immediately beforehand and would otherwise re-walk the same tree for no new
     *   information. Always leave this `false` for any externally-triggered cascade (the installed
     *   `api[name]()` callable never passes it), since those calls have no
     *   such prior guarantee.
     * @returns {Promise<*>} The sole involved path's result, an ordered array of every involved
     *   path's result when there are two or more, `[]` when the routine has no contributors
     *   anywhere, or `undefined` when the routine isn't configured at all OR the instance has
     *   already been destroyed.
     * @throws {SlothletError} `ROUTINE_FAILED` — see {@link #throwAggregate}.
     * @public
     */
    public runCascade(name: string, args?: any[], skipMaterialize?: boolean): Promise<any>;
    /**
     * Whether the most recent automatic run of `mode` invoked `value` as one of its contributions (#542).
     * @param {"startup"|"shutdown"|"destroy"} mode - Mode whose last run to check.
     * @param {unknown} value - A contribution: its api-facing wrapper proxy, raw wrapper, or raw function.
     * @returns {boolean} True when that run invoked it (whether or not it threw).
     * @public
     *
     * @description
     * The dispose builtins also call the root `shutdown`/`destroy` export captured as a user hook. When
     * `routines.auto` is on, that same export is a contribution to the default `mode: "shutdown"` routine
     * (or a configured `mode: "destroy"` one), so the routine run has already invoked it — the builtin
     * asks here and skips the second call.
     *
     * @example
     * if (!routineManager.ranInModeRun("shutdown", slothlet.userHooks.shutdown)) await slothlet.userHooks.shutdown();
     */
    public ranInModeRun(mode: "startup" | "shutdown" | "destroy", value: unknown): boolean;
    /**
     * Run every configured `mode: "shutdown"` routine's cascade. Called from the framework's
     * existing dispose builtin (`createShutdownFunction()` in api_builder.mjs) — the
     * `"shutdown"`-mode integration point the spec calls "the existing dispose path". Covers the
     * default `shutdown` routine and any custom-named `mode: "shutdown"` routine alike.
     *
     * @description
     * Gated by `config.routines.auto` (default `true`): with it `false` this is a no-op. Every
     * routine is always stacked/wrapped regardless of this flag — `self.<path>()` is always directly
     * callable — only the AUTOMATIC firing at dispose is gated.
     * @returns {Promise<void>}
     * @public
     */
    public runShutdownModeRoutines(): Promise<void>;
    /**
     * Run every configured `mode: "destroy"` routine's cascade. Called from the framework's
     * existing dispose builtin (`createDestroyFunction()` in api_builder.mjs) — the "existing
     * dispose path" for `destroy`, replacing what used to be a separate `_collectLifecycleHooks
     * ("destroy")` walk. `destroy()` also calls the root `shutdown()` afterward, so
     * `mode: "shutdown"` routines still run as part of `destroy()` too — this only covers routines
     * a consumer wants to fire on `destroy()` specifically, not on a plain `shutdown()`.
     *
     * @description
     * Same `routines.auto` gate as {@link runShutdownModeRoutines}.
     * @returns {Promise<void>}
     * @public
     */
    public runDestroyModeRoutines(): Promise<void>;
    /**
     * Run every configured `mode: "startup"` routine's cascade. Called once, as the final awaited
     * step of `load()` — `await slothlet(...)` resolves only after this completes.
     *
     * @description
     * Same `routines.auto` gate as {@link runShutdownModeRoutines}. Wrapping still always happens;
     * only automatic firing is gated.
     * @returns {Promise<void>}
     * @public
     */
    public runStartupModeRoutines(): Promise<void>;
    /**
     * Overwrite every currently-known matching api path's slot on the live api tree with its
     * stacked callable, and (re)attach every configured routine's root cascade at the api root
     * (using the routine's `name` verbatim as the property key — a dotted or `^`-prefixed name is
     * reachable via bracket notation, e.g. `api["^ext.*.initialize"]`; only a bare name gets clean
     * dot-notation access). A routine configured with `cascade: false` (#400) gets no root cascade.
     * The cascade lives only at the root `api.<name>`, never mirrored onto `api.slothlet.*` (#399).
     *
     * @description
     * Safe to call repeatedly — at the end of initial `load()`, again after every
     * `api.slothlet.api.add()`, and immediately before an auto-fired mode cascade — it re-derives
     * every path from current state. A path whose container no longer resolves (its owning module
     * was removed without ever un-registering) is silently skipped rather than throwing: teardown
     * ordering across removal + rebuild is best-effort, not a correctness guarantee this feature
     * makes. Between those trigger points, {@link onImplCreated}'s own narrower
     * `#reactivelyPatchStack()` (#362) keeps a path that gains a second contributor from going
     * stale — see its doc for why a full sweep here isn't needed for that case.
     *
     * Guards writes with `recording = false`: the property write below re-enters `onImplCreated`
     * via the same `impl:created` event ordinary module writes go through, and without the guard
     * the stacked callable being installed would be captured as a phantom contributor on the very
     * next rebuild.
     * @param {object} api - The fully composed, bound api object.
     * @returns {Promise<void>}
     * @public
     */
    public rebuildStacks(api: object): Promise<void>;
    #private;
}
import { ComponentBase } from "#factories/component-base";
//# sourceMappingURL=routine-manager.d.mts.map