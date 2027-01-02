/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/handlers/routine-manager.mjs
 *	@Date: 2026-09-08T00:00:00-07:00 (1788850800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:42:21-08:00 (1798825341)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Stackable lifecycle routines (#341) — a configurable list of cross-module runnables.
 * Every mounted module's contribution matching a configured routine name is stacked into one
 * callable at its resolved api path, plus a root cascade that runs every matching contribution
 * anywhere, ordered per the routine's configured `order` (registration order, or depth-first — see
 * {@link #orderPaths}). See `docs/LIFECYCLE.md` ("Routines") for the full contract —
 * name matching (bare / mount-relative / recursive / root-anchored), ordering, and the lazy-mode
 * materialization cost model, which is precisely scoped to what each configured pattern requires.
 * @module @cldmv/slothlet/handlers/routine-manager
 * @internal
 */
import { segmentsOf } from "#helpers/segments";
import { ownThen } from "#helpers/promise-context";
import { ComponentBase } from "#factories/component-base";
import { SlothletError } from "#errors";
import { internals as unifiedWrapperInternals } from "#handlers/unified-wrapper";
// The bookkeeping walks' member listing is ownership's own (see walkListedMembers), and their member descriptors
// answer the same way (see walkMemberDescriptor): a walk that can read the module's own value raw lists and
// describes it with no gate. One walk of this family deliberately stays with the gated listing —
// ApiManager#invalidateSpeculativeWrappers, whose dataMemberOf falls back to a gated get on withheld keys — so
// its safety there is its own, not this helper's (#2688 review).
import { walkListedMembers, walkMemberDescriptor } from "#handlers/ownership";
import { isFrameworkReservedKey } from "#helpers/reserved-keys";
import { isFrameworkInternal, internals as frameworkInternalsInternals } from "#handlers/framework-internals";
import { compilePattern, expandBraces } from "#helpers/pattern-matcher";
import { scheduleMacrotask } from "#helpers/platform";
import {
	appendList,
	ArrayMethods,
	Arrays,
	concatLists,
	copyList,
	filterList,
	listPush,
	listSplice,
	Map,
	mapKeys,
	mapKeysToArray,
	mapList,
	MapMethods,
	mapValues,
	mapValuesToArray,
	Math,
	Objects,
	Reflect,
	RegExpMethods,
	Set,
	setFrom,
	SetMethods,
	setValues,
	splitText,
	String,
	StringMethods,
	WeakSet,
	WeakSetMethods
} from "#helpers/intrinsics";
import { checkFrameworkScript } from "#helpers/framework-hashes";
// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();
const { resolveWrapper, frameworkWrite } = unifiedWrapperInternals("lib/handlers/routine-manager");
const { markFrameworkRoutine } = frameworkInternalsInternals("lib/handlers/routine-manager");

/**
 * Root-level api keys whose routine cascade is integrated into the framework's own existing
 * dispose builtins (`createShutdownFunction` / `createDestroyFunction` in api_builder.mjs) instead
 * of a freshly-generated `self.<name>` (i.e. `api.<name>`) property. Mirrors
 * `Slothlet.RESERVED_ROOT_KEYS` (src/slothlet.mjs) minus `"slothlet"` itself — `"slothlet"` can
 * never be a routine name at all (rejected by `Config.normalizeRoutines`), so it needs no runtime
 * guard here.
 * @type {ReadonlySet<string>}
 */
// --- API-RULES condition markers (see docs/API-RULES/API-ROUTINE-CONDITIONS.md) ---
// Rule 20 (T01): routines.stack contributor gate — ~L273
// Rule 20 (T02): Routine name matching (^/relative/recursive) — ~L201
// Rule 20 (T03): Slot type: single-value / stack / cascade — ~L443
// Rule 20 (T04): Last-registered-routine wins — ~L466
// Rule 20 (T05): Cascade slot never both stack+cascade — ~L492 / ~L1697
// Rule 20 (T06): cascade:false suppresses root run-all — ~L543 / ~L1708
// Rule 20 (T07): Root-builtin names excluded (also Rule 21) — ~L461 / ~L1687
// Rule 20 (T08): Cascade execution order (mount/depth) — ~L1401
// Rule 20 (T09): Stacked callable .for/.contributors surface — ~L1613
// Rule 20 (T10): Return shape scalar vs array — ~L1077 / ~L1462

const ROOT_BUILTIN_NAMES = setFrom(["shutdown", "destroy"]);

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
	static slothletProperty = "routineManager";

	/** @type {Array<{apiPath: string, moduleID: string, fn: Function}>} */
	#raw = [];

	/** @type {{source: Array<object>, length: number, byPath: Map<string, Array<object>>, byModule: Map<string, Array<object>>}|null} */
	#rawIndex = null;

	/**
	 * Create a RoutineManager instance.
	 * @param {object} slothlet - Slothlet class instance.
	 */
	constructor(slothlet) {
		super(slothlet);

		/**
		 * Raw capture, in arrival (registration) order, deduplicated by `(apiPath, moduleID)`. A
		 * re-registration of the same pair (hot-reload, or an incidental re-touch from an unrelated
		 * later mount at the same parent path) replaces the existing entry in place — preserving its
		 * original position — rather than appending a duplicate.
		 * @type {Array<{apiPath: string, moduleID: string, fn: Function}>}
		 */
		this.raw = [];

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
		this.rawWrappers = new Map();

		/**
		 * Recording guard. `rebuildStacks()` (and its narrower reactive counterpart,
		 * `#reactivelyPatchStack()` — #362) overwrite live api properties, which re-enters
		 * `onImplCreated` via the same `impl:created` event every other write goes through — this
		 * flag is turned off for the duration of that overwrite so the stacked callable just
		 * installed is never captured as a phantom contributor to its own chain.
		 * @type {boolean}
		 */
		this.recording = true;

		/**
		 * Compiled-glob-pattern cache, keyed by the raw pattern string (never includes a leading `^`
		 * — callers strip that themselves before compiling).
		 * @type {Map<string, function(string): boolean>}
		 */
		this.patternCache = new Map();

		/**
		 * What the most recent automatic run of each mode actually invoked, keyed by mode: every
		 * contributor's raw `fn` and its leaf wrapper (#542). The dispose builtins consult it through
		 * {@link RoutineManager#ranInModeRun} so a root `shutdown`/`destroy` export the routine run
		 * already invoked is not invoked a second time as the root user hook.
		 * @type {Map<string, Set<unknown>>}
		 */
		this.modeRunInvoked = new Map();

		/**
		 * The set the mode run in progress records into, or `null` outside one (#542).
		 * @type {Set<unknown>|null}
		 */
		this.activeModeRun = null;
	}

	/**
	 * The raw capture list. Assigning a new list drops the lookup index (see {@link RoutineManager#rawIndex}).
	 * @type {Array<{apiPath: string, moduleID: string, fn: Function}>}
	 */
	get raw() {
		// The index's self-check only catches outside changes that alter the list's identity or length; a same-length write or splice from outside would leave it stale (nothing in src does that).
		return this.#raw;
	}

	set raw(list) {
		this.#raw = list;
		this.#rawIndex = null;
	}

	/**
	 * Lookup index over `raw` (#936), so a mount's own bookkeeping does not scan every contribution mounted so far:
	 * `byPath` holds each api path's entries and `byModule` each module's, both in `raw` order. It is built on first
	 * use and kept in step by {@link RoutineManager#rawPush} and {@link RoutineManager#rawReplace}; any other change
	 * to `raw` (a splice, a filter, a re-key) drops it and the next lookup rebuilds it. It also checks the list it was
	 * built from and that list's length, so a change made to `raw` from outside is never read past.
	 * @returns {{source: Array<object>, length: number, byPath: Map<string, Array<object>>, byModule: Map<string, Array<object>>}}
	 * @private
	 */
	#index() {
		let index = this.#rawIndex;
		const raw = this.#raw;
		if (index !== null && index.source === raw && index.length === raw.length) return index;
		index = { source: raw, length: raw.length, byPath: new Map(), byModule: new Map() };
		for (let ofIndex = 0; ofIndex < raw.length; ofIndex++) this.#indexAdd(index, raw[ofIndex]);
		this.#rawIndex = index;
		return index;
	}

	/**
	 * Add an entry to an index's two maps, at the end of its path's and its module's lists.
	 * @param {{byPath: Map<string, Array<object>>, byModule: Map<string, Array<object>>}} index - The index.
	 * @param {{apiPath: string, moduleID: string}} entry - The entry added.
	 * @returns {void}
	 * @private
	 */
	#indexAdd(index, entry) {
		let atPath = MapMethods.get(index.byPath, entry.apiPath);
		if (atPath === undefined) MapMethods.set(index.byPath, entry.apiPath, (atPath = []));
		listPush(atPath, entry);
		let ofModule = MapMethods.get(index.byModule, entry.moduleID);
		if (ofModule === undefined) MapMethods.set(index.byModule, entry.moduleID, (ofModule = []));
		listPush(ofModule, entry);
	}

	/**
	 * The entry for one (apiPath, moduleID) pair, or `undefined`.
	 * @param {string} apiPath - The api path.
	 * @param {string} moduleID - The module.
	 * @returns {{apiPath: string, moduleID: string, fn: Function}|undefined}
	 * @private
	 */
	#rawEntry(apiPath, moduleID) {
		const atPath = MapMethods.get(this.#index().byPath, apiPath);
		if (atPath === undefined) return undefined;
		return ArrayMethods.find(atPath, (e) => e.moduleID === moduleID);
	}

	/**
	 * Where one (apiPath, moduleID) pair sits in `raw`, or -1. The index finds the entry; only a pair that exists
	 * needs the position, so a first contribution never scans `raw`.
	 * @param {string} apiPath - The api path.
	 * @param {string} moduleID - The module.
	 * @returns {number}
	 * @private
	 */
	#rawPosition(apiPath, moduleID) {
		const entry = this.#rawEntry(apiPath, moduleID);
		return entry === undefined ? -1 : ArrayMethods.indexOf(this.#raw, entry);
	}

	/**
	 * Every raw entry at an exact api path, in `raw` order. Read-only: callers filter it into a list of their own.
	 * @param {string} apiPath - The api path.
	 * @returns {Array<{apiPath: string, moduleID: string, fn: Function}>}
	 * @private
	 */
	#rawAt(apiPath) {
		return MapMethods.get(this.#index().byPath, apiPath) ?? [];
	}

	/**
	 * Append an entry to `raw`, keeping the index.
	 * @param {{apiPath: string, moduleID: string, fn: Function}} entry - The entry.
	 * @returns {void}
	 * @private
	 */
	#rawPush(entry) {
		const index = this.#index();
		listPush(this.#raw, entry);
		this.#indexAdd(index, entry);
		index.length = this.#raw.length;
	}

	/**
	 * Replace the entry at a position of `raw` with one for the same (apiPath, moduleID) pair, keeping the index.
	 * @param {number} position - Where the entry being replaced sits in `raw`.
	 * @param {{apiPath: string, moduleID: string, fn: Function}} entry - The entry that takes its place.
	 * @returns {void}
	 * @private
	 */
	#rawReplace(position, entry) {
		const index = this.#index();
		const old = this.#raw[position];
		this.#raw[position] = entry;
		const atPath = MapMethods.get(index.byPath, old.apiPath);
		const ofModule = MapMethods.get(index.byModule, old.moduleID);
		atPath[ArrayMethods.indexOf(atPath, old)] = entry;
		ofModule[ArrayMethods.indexOf(ofModule, old)] = entry;
	}

	/**
	 * Drop the lookup index after a change to `raw` it was not kept through; the next lookup rebuilds it.
	 * @returns {void}
	 * @private
	 */
	#rawChanged() {
		this.#rawIndex = null;
	}

	/**
	 * Discard all captured state. Called at the start of every `load()` (including `reload()`,
	 * which re-invokes `load()` on the same instance) so a previous cycle's contributors never
	 * bleed into a fresh compose.
	 * @returns {void}
	 * @public
	 */
	reset() {
		this.raw = [];
		MapMethods.clear(this.rawWrappers);
		MapMethods.clear(this.patternCache);
	}

	/**
	 * The instance's normalized `routines` config list.
	 * @returns {Array<{name: string, mode: "manual"|"startup"|"shutdown"|"destroy", recursive: boolean, order: "mount"|"depth"}>}
	 * @private
	 */
	get #routines() {
		// Unreachable fallback: Config.normalizeRoutines() always sets config.routines to a real array
		// (the built-in defaults, or `[]` when explicitly disabled) on every instance, and config is
		// always present when the RoutineManager runs — so neither the `config?.` nor the `?? []` arm
		// is ever taken.
		return /* v8 ignore next */ this.slothlet.config?.routines?.entries ?? [];
	}

	/**
	 * Get (creating if absent) the inner `apiPath -> wrapper` map for one moduleID in
	 * {@link RoutineManager#rawWrappers}.
	 * @param {string} moduleID - Module identifier.
	 * @returns {Map<string, object>}
	 * @private
	 */
	#moduleWrappers(moduleID) {
		let inner = MapMethods.get(this.rawWrappers, moduleID);
		if (!inner) {
			inner = new Map();
			MapMethods.set(this.rawWrappers, moduleID, inner);
		}
		return inner;
	}

	/**
	 * Look up a configured routine entry by name.
	 * @param {string} name - Routine name (as configured — may start with `^`, may contain dots).
	 * @returns {{name: string, mode: string, recursive: boolean}|undefined}
	 * @private
	 */
	#findRoutine(name) {
		return ArrayMethods.find(this.#routines, (routine) => routine.name === name);
	}

	/**
	 * Compile (and cache) a glob pattern via the shared `compilePattern()` engine
	 * (`helpers/pattern-matcher.mjs` — the same one `HookManager`/`PermissionManager` use).
	 * @param {string} pattern - Glob pattern (no leading `^`).
	 * @returns {function(string): boolean} Matcher function.
	 * @private
	 */
	#compile(pattern) {
		let matcher = MapMethods.get(this.patternCache, pattern);
		if (!matcher) {
			matcher = compilePattern(pattern);
			MapMethods.set(this.patternCache, pattern, matcher);
		}
		return matcher;
	}

	/**
	 * Whether a raw contribution matches a configured routine, per the mount-relative / recursive /
	 * root-anchored rules (see `docs/LIFECYCLE.md` — "Routines").
	 *
	 * @description
	 * - A `^`-prefixed name is root-anchored: the pattern (with the `^` stripped) is compiled and
	 *   matched directly against the contribution's full absolute api path, crossing mount
	 *   boundaries entirely.
	 * - Otherwise the name is mount-relative: resolved against the contributing module's OWN
	 *   ownership endpoint (`OwnershipManager#getModuleEndpoint`). A bare name (no dots) only ever
	 *   matches when the relative path equals it exactly — i.e. the contribution sits directly at
	 *   the mount's own top level. A dotted name matches that exact relative path (`recursive:
	 *   false`, default) or, additionally, the same name appearing at any depth within the mount's
	 *   own subtree (`recursive: true`, via an implicit `**.` prefix).
	 * @param {{name: string, recursive: boolean}} routine - Normalized routine entry.
	 * @param {{apiPath: string, moduleID: string}} entry - Raw contribution to test.
	 * @returns {boolean}
	 * @private
	 */
	#matches(routine, entry) {
		const { name, recursive } = routine;
		if (StringMethods.startsWith(name, "^")) {
			return this.#compile(StringMethods.slice(name, 1))(entry.apiPath);
		}

		const endpoint = this.slothlet.handlers.ownership?.getModuleEndpoint(entry.moduleID);
		if (endpoint === undefined) return false; // Endpoint not (yet) known — cannot resolve a mount-relative match.

		let relative;
		// A root-mounted module's endpoint is "." for the initial base build (src/slothlet.mjs) but
		// "" for a root-level api.add("", folderPath) call (addApiComponent stores effectivePath
		// verbatim) — both mean the same thing (this instance's own root), matching the same
		// equivalence api-manager.mjs already applies when reading an endpoint back (#366 review).
		if (endpoint === "." || endpoint === "") relative = entry.apiPath;
		else if (entry.apiPath === endpoint)
			relative = ""; // The mount's own root itself has no relative sub-path.
		else if (StringMethods.startsWith(entry.apiPath, `${endpoint}.`)) relative = StringMethods.slice(entry.apiPath, endpoint.length + 1);
		else return false; // This contribution isn't under the module's own mount at all — shouldn't normally happen.

		if (relative === "") return false; // A routine name can never be the empty string.
		if (this.#compile(name)(relative)) return true;
		return recursive && this.#compile(`**.${name}`)(relative);
	}

	/**
	 * Whether resolving a configured routine could ever require descending past a mount's own
	 * guaranteed-eager top level — the precise trigger for the lazy-mode materialization cost.
	 * @param {{name: string, recursive: boolean}} routine - Normalized routine entry.
	 * @returns {boolean} `true` for a `^`-anchored name, a dotted mount-relative name, or `recursive: true`; `false` for a bare mount-relative name.
	 * @private
	 */
	#requiresDescent(routine) {
		if (StringMethods.startsWith(routine.name, "^")) return true;
		if (routine.recursive) return true;
		return StringMethods.includes(routine.name, ".");
	}

	/**
	 * Whether a raw contribution is still the api path's currently-recognized owner, per
	 * `OwnershipManager#getCurrentOwner()`. Conservative by design: a path with no ownership record
	 * at all is never excluded (ownership tracking doesn't reach every construction path, and
	 * an untracked path was never a collision in the first place) — this only ever EXCLUDES an
	 * entry when ownership explicitly says a DIFFERENT module currently owns that exact path.
	 * @param {{apiPath: string, moduleID: string}} entry - Raw contribution to test.
	 * @returns {boolean}
	 * @private
	 */
	#isCurrentOwner(entry) {
		const ownership = this.slothlet.handlers.ownership;
		// Unreachable: the ownership handler is always auto-registered on every instance (see
		// src/slothlet.mjs, which carries the same "ownership is always auto-registered via
		// slothletProperty; false arm unreachable" note on its own `if (this.handlers.ownership)`
		// guards) — so `!ownership` never holds here.
		/* v8 ignore if */
		if (!ownership) return true;
		const owner = ownership.getCurrentOwner(entry.apiPath);
		if (!owner) return true;
		return owner.moduleID === entry.moduleID;
	}

	/**
	 * Apply the `routines.stack` (#365) gate to a list of entries already known to belong to the
	 * same routine/path grouping. Both {@link #contributorsFor} (routine name matching) and
	 * {@link runPath} (the installed stacked callable's own direct apiPath lookup — a SEPARATE
	 * `this.raw` read that does not go through `#contributorsFor` at all) must apply this
	 * identically, or a module that lost a collision would still run via one path but not the
	 * other.
	 * @param {Array<{apiPath: string, moduleID: string, fn: Function}>} entries - Candidate entries.
	 * @returns {Array<{apiPath: string, moduleID: string, fn: Function}>}
	 * @private
	 */
	#applyStackFilter(entries) {
		if (this.slothlet.config?.routines?.stack) return entries;
		return filterList(entries, (entry) => this.#isCurrentOwner(entry));
	}

	/**
	 * Every raw entry matching a configured routine, in original raw-capture (registration) order.
	 *
	 * @description
	 * Whether a module that LOST a collision at this exact api path still counts is governed by
	 * `routines.stack` (#365) — independent of `collisionMode` entirely. Nothing before #341 ever
	 * stacked functions at a shared api path, so stacking must not be an implicit side effect of
	 * whichever collisionMode happened to be in play. `routines.stack: false` narrows
	 * to whichever contribution is ownership's currently-recognized owner of that path — matching
	 * what actually won the collision on the real composed tree, regardless of collisionMode.
	 * `routines.stack: true` keeps every raw-captured contribution, uniformly, regardless of mode.
	 * @param {string} name - Routine name.
	 * @returns {Array<{apiPath: string, moduleID: string, fn: Function}>}
	 * @private
	 */
	#contributorsFor(name) {
		const routine = this.#findRoutine(name);
		// Unreachable: both callers pass a name that is provably a configured routine — runCascade()
		// only calls this AFTER its own `#findRoutine(name)` already succeeded, and rebuildStacks()
		// calls it with `routine.name` while iterating `this.#routines` — so #findRoutine here never
		// returns undefined.
		/* v8 ignore if */
		if (!routine) return [];
		return this.#applyStackFilter(filterList(this.raw, (entry) => this.#matches(routine, entry)));
	}

	/**
	 * Group an ordered list of contributions by their exact api path, preserving each group's own
	 * first-appearance position — the order in which the cascade visits distinct paths.
	 * @param {Array<{apiPath: string, moduleID: string, fn: Function}>} entries - Contributions, in order.
	 * @returns {Map<string, Array<{apiPath: string, moduleID: string, fn: Function}>>}
	 * @private
	 */
	#groupByPath(entries) {
		const groups = new Map();
		for (let ofIndex = 0, ofList = entries; ofIndex < ofList.length; ofIndex++) {
			const entry = ofList[ofIndex];
			let group = MapMethods.get(groups, entry.apiPath);
			if (!group) {
				group = [];
				MapMethods.set(groups, entry.apiPath, group);
			}
			listPush(group, entry);
		}
		return groups;
	}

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
	onImplCreated(data) {
		if (!this.recording) return;
		if (this.#routines.length === 0) return;
		const apiPath = data?.apiPath;
		if (typeof apiPath !== "string" || apiPath.length === 0) return;
		const moduleID = data.moduleID;
		const fn = data.wrapper?.____impl;
		const existingIndex = this.#rawPosition(apiPath, moduleID);
		// A stacked callable installed by rebuildStacks() must never be captured as if it were a
		// module's own contribution, no matter what later re-touches the property it was written
		// to. `recording = false` only protects rebuildStacks()'s OWN write — a later, unrelated
		// write to the SAME property (e.g. ownership restoring a container's value onto the live
		// tree after a sibling module is removed) runs with `recording` back to `true` and can
		// re-read the stacked callable that's ALREADY sitting there as this property's current
		// impl. Capturing it would make this raw entry's `fn` the stacked callable itself:
		// invoking it re-enters runPath() for the same apiPath, which finds this same
		// self-referential entry again — infinite async recursion that grows the heap until OOM
		// (#372 review; confirmed pre-existing, reproducible without any of this session's other
		// changes: routines.stack: true + a "merge" collision + removing the merge-loser).
		if (typeof fn === "function" && fn.____slothletRoutineStack === true) {
			return;
		}
		if (typeof fn !== "function") {
			// The same (apiPath, moduleID) previously contributed a real function but its impl has
			// since changed to something else (a direct reassignment to an object/null, or a lazy
			// placeholder resolving to a non-function export) — drop the now-stale entry so a later
			// cascade/stack rebuild never invokes a function that no longer reflects current state.
			if (existingIndex !== -1) {
				listSplice(this.raw, existingIndex, 1);
				this.#rawChanged();
			}
			MapMethods.get(this.rawWrappers, moduleID) == null
				? undefined
				: MapMethods.delete(MapMethods.get(this.rawWrappers, moduleID), apiPath);
			return;
		}
		const entry = { apiPath, moduleID, fn };
		if (existingIndex === -1) this.#rawPush(entry);
		else this.#rawReplace(existingIndex, entry);
		// `data.wrapper` is a deliberately minimal frozen `{ ____impl }` shape (the emit sites'), never
		// the actual UnifiedWrapper — it has no `___invalidate()` to call. The REAL wrapper instance is
		// reachable via `data.____wrapperRef` (#398), set by the construction + `impl:changed` emit sites
		// (unified-wrapper.mjs). The lazy-materialization internal emit (modes-processor.mjs) carries a
		// raw exported function and no `____wrapperRef`, so `resolveWrapper(undefined)` returns null —
		// correctly leaving whatever this key already tracked untouched rather than clobbering it.
		const wrapper = resolveWrapper(data.____wrapperRef);
		if (wrapper) MapMethods.set(this.#moduleWrappers(moduleID), apiPath, wrapper);

		// Reactive self-heal (#362): rebuildStacks() only (re)installs the stacked callable at the
		// three trigger points below — an ordinary lazy touch or a late direct reassignment
		// (`self.auth.shutdown = fn`, done after the module that owns it finished loading) is
		// captured into `raw` above either way, but neither one re-triggers a rebuild, AND the
		// reassignment's own plain property write replaces whatever stack was there with the new
		// raw value directly. Without this, `apiPath`'s live property stays whatever the ordinary
		// merge/reassignment left it as — silently dropping every OTHER contributor from a direct
		// call — until some UNRELATED later event (`api.add()`, `reload()`, or an auto-fired
		// mode cascade) happens to call `rebuildStacks()` again.
		//
		// Deferred to a macrotask (`scheduleMacrotask`: `setImmediate` in Node, a `MessageChannel` post
		// in a browser, which has no `setImmediate` — #578) rather than fired as an immediate microtask
		// chain: this same
		// `impl:created`/`impl:changed` event fires BEFORE the framework's OWN real assignment of
		// this contribution onto the composed tree (see this method's own class-level contract), and
		// that real assignment can itself now be async end-to-end (#369). Two competing pending
		// promises with no defined relative order would let this patch's write land BEFORE the real
		// assignment, which then clobbers it right back — reopening the exact staleness this method
		// exists to close, silently, in the genuine (non-simulated) pipeline. A macrotask boundary
		// guarantees the ENTIRE current synchronous call stack and every currently-queued microtask —
		// including however many awaits the real assignment's own promise chain has — drain first, so
		// the real assignment is always the one this patch reacts to, never the one that races it.
		// Fire-and-forget either way: nothing awaits `onImplCreated` itself (see `emit()`'s handler
		// loop), so a rejection here must never become an unhandled rejection — the next real
		// `rebuildStacks()` trigger still covers this path regardless. `#reactivelyPatchStack` itself
		// no-ops while a build is in progress (it checks `____buildDepth` at execution time), so the
		// flood of events during an initial load / `add()` / `reload()` schedules cheap callbacks that
		// immediately return — the operation's own terminal rebuildStacks() does the real work.
		scheduleMacrotask(
			() => {
				// Unreachable: #reactivelyPatchStack's only awaited operation (#resolveContainer) returns
				// undefined on error rather than rejecting, and its own #applyStackFilter reads and every
				// property write are individually try/caught, so the method never rejects — this .catch()
				// defends a would-be unexpected rejection that no code path actually produces.
				// ownThen, not the patch: the reaction only suppresses a would-be unexpected rejection of the
				// framework's own stack rebuild — no user code, no self/context/caller read.
				ownThen(this.#reactivelyPatchStack(entry), undefined, /* v8 ignore next */ () => {});
			},
			undefined,
			this.clock
		);
	}

	/**
	 * React to a fresh raw contribution possibly leaving `entry.apiPath`'s live slot stale, without
	 * waiting for the next unrelated {@link rebuildStacks} trigger (#362). Mirrors what a REAL
	 * `rebuildStacks()` sweep would ultimately leave installed at this one slot — including its
	 * "last-registered-routine-wins" precedence when two distinct routines both match the same exact
	 * apiPath (`tests/vitests/suites/lifecycle/routines.test.vitest.mjs`, "distinct routines sharing
	 * an exact composed apiPath (#366 review)") and its cascade-slot special case (a routine's own
	 * `name` coinciding with a root-level contributor's own apiPath — see {@link rebuildStacks}'s
	 * matching skip) — rather than rebuildStacks()'s own narrower per-routine, unconditional sweep.
	 * No-op when nothing about this slot actually needs correcting: a single matching routine with a
	 * single contributor and no other routine contesting the same path is invisible either way, since
	 * first touch already resolves to that one function whether or not it's wrapped.
	 * @param {{apiPath: string, moduleID: string, fn: Function}} entry - The raw contribution
	 *   {@link onImplCreated} just captured.
	 * @returns {Promise<void>}
	 * @private
	 */
	async #reactivelyPatchStack(entry) {
		// A build/add/reload is in progress: that operation's own terminal rebuildStacks() is the
		// authority on stack installation and will (re)install every matching path correctly when it
		// finishes, so a reactive patch here is at best redundant and at worst wrong. Its write would
		// be stored raw (UnifiedWrapper's setTrap only wraps + `userAssigned`-tags assignments made at
		// `____buildDepth === 0`, so a during-build reactive stack differs from a rebuildStacks()-installed
		// one and is dropped by the next reload's child-adoption); it could race the framework's own
		// not-yet-landed assignment for a candidate the build may still reject; and during a reload it
		// could target the old, about-to-be-discarded tree. This method exists ONLY for the quiet case
		// — a mutation (a late direct reassignment) with no build running and thus no rebuild coming.
		// Checked at EXECUTION time, not when scheduled, so a build that STARTED after this `setImmediate`
		// was queued is caught (#362 review — findings #3/#5/#7/#8).
		if (this.slothlet.____buildDepth > 0) return;
		const api = this.slothlet.api;
		if (!api) return; // Torn down mid-flight — nothing left to patch.
		const lastDot = StringMethods.lastIndexOf(entry.apiPath, ".");
		const parentPath = lastDot === -1 ? "" : StringMethods.slice(entry.apiPath, 0, lastDot);
		const key = lastDot === -1 ? entry.apiPath : StringMethods.slice(entry.apiPath, lastDot + 1);
		if (parentPath === "" && SetMethods.has(ROOT_BUILTIN_NAMES, key)) return; // integrated via the existing dispose builtins instead

		// For each configured routine, its filtered contributor group at this exact apiPath (the
		// same computation #contributorsFor/#groupByPath perform via #applyStackFilter, just scoped
		// to one path) — so "does this routine match here at all" and "how many contributors" both
		// agree with what a real rebuildStacks() sweep would see. The LAST routine (registration
		// order) with a non-empty group here is the one rebuildStacks() would ultimately leave
		// installed — it simply overwrites the same property once per matching routine, in order, so
		// the last one physically wins.
		let winner = null;
		let winnerGroup = null;
		const matchingRoutines = [];
		for (let ofIndex = 0, ofList = this.#routines; ofIndex < ofList.length; ofIndex++) {
			const routine = ofList[ofIndex];
			let group;
			try {
				group = this.#applyStackFilter(filterList(this.#rawAt(entry.apiPath), (e) => this.#matches(routine, e)));
			} catch {
				// Unreachable: #matches (a #compile of the config-validated routine name plus string ops on
				// the non-empty-string apiPath onImplCreated admits to raw) and #applyStackFilter (a config
				// read plus #isCurrentOwner) cannot throw for the validated routine set and captured entries;
				// this catch is a defensive best-effort that no valid state reaches.
				/* v8 ignore next */
				continue;
			}
			if (group.length === 0) continue;
			listPush(matchingRoutines, routine);
			winner = routine;
			winnerGroup = group;
		}
		if (!winner) return; // No configured routine actually matches anything at this path.

		const isCascadeSlot = parentPath === "" && key === winner.name;
		// A SECOND, different routine also matching this exact path means the slot is being fought
		// over even if EACH routine's own group here is a lone contributor — the ordinary raw
		// property write has no way to know which routine's interpretation should occupy the shared
		// slot, so an explicit (re)install is required to disambiguate, exactly as rebuildStacks()'s
		// own unconditional per-routine overwrite already does.
		const contested = matchingRoutines.length > 1;
		if (!isCascadeSlot && winnerGroup.length < 2 && !contested) return; // truly invisible — first touch already resolves correctly

		const target = await this.#resolveContainer(api, parentPath);
		if (target === null || target === undefined || (typeof target !== "object" && typeof target !== "function")) return;

		// Re-validate after the await (#362 review — findings #2/#4/#6). `#resolveContainer` yields (and
		// may itself await a lazy `___materialize()`), so state can have moved on since the pre-await
		// snapshot above:
		//   - A build/add/reload may have STARTED — defer to its terminal rebuildStacks() (same reason
		//     as the top-of-method gate), and don't write raw mid-build.
		//   - A reload may have SWAPPED the tree — the `api` captured above is now the discarded one;
		//     writing to it (or to a node resolved from it) is wasted and can touch a dead tree.
		//   - A concurrent removal may have INVALIDATED `target`'s wrapper — a write then lands via the
		//     set trap with no throw, but the get trap returns undefined forever after, so the heal is
		//     silently lost. A waiting proxy for an in-flight lazy materialize has the same "write
		//     silently absorbed" shape; both only arise mid-build/removal, which the buildDepth + tree
		//     + invalid checks here (plus the top-of-method gate) collectively cover — there is no clean
		//     public brand to detect a waiting proxy directly, and the remaining window is inside those
		//     already-guarded states, so no separate detector is added.
		if (this.slothlet.____buildDepth > 0) return;
		if (this.slothlet.api !== api) return;
		const targetWrapper = resolveWrapper(target);
		if (targetWrapper && targetWrapper.____slothletInternal?.invalid) return;

		// TOCTOU (#4): `winnerGroup` is a pre-await snapshot; a concurrent removal could have dropped the
		// winner's contributor count below what justified installing a stack. Recompute from current
		// `raw` and re-confirm the same install condition, or bail — never install a stack for a path
		// that no longer has the contributors: a zero-contributor stacked callable returns `[]`, silently
		// replacing whatever real function currently sits there.
		let freshWinnerGroup;
		try {
			freshWinnerGroup = this.#applyStackFilter(filterList(this.#rawAt(entry.apiPath), (e) => this.#matches(winner, e)));
		} catch {
			// Unreachable: same as the winner-loop filter above — #matches/#applyStackFilter cannot throw
			// for the config-validated winner routine and the string-apiPath entries in raw.
			/* v8 ignore next */
			return;
		}
		if (freshWinnerGroup.length === 0) return; // winner no longer matches anything here
		if (!isCascadeSlot && freshWinnerGroup.length < 2 && !contested) return; // dropped below the install threshold

		if (isCascadeSlot) {
			// #400: cascade:false suppresses the root run-all cascade — never install one at this slot
			// (a root-level contributor whose own apiPath is the routine name). Its raw value stays.
			if (!winner.cascade) return;
			// That slot is cascade-owned (see rebuildStacks()'s matching skip) — never a per-path
			// stack, regardless of how many contributors sit at this one path, since the cascade
			// already aggregates every matching path tree-wide (this one included).
			let current;
			try {
				current = target[key];
			} catch {
				// Unreachable: this reads a routine cascade/stack FUNCTION slot; read-gating only gates
				// terminal data primitives (not functions), and the standard wrapper/root proxy get-trap
				// does not throw returning an existing function property — so target[key] cannot throw here.
				/* v8 ignore next */
				return;
			}
			if (!(
				typeof current === "function" &&
				current.____slothletRoutineCascade === true &&
				current.____slothletRoutineName === winner.name
			)) {
				this.recording = false;
				try {
					// The framework's own install, not a write by whichever module's change scheduled it (#625).
					frameworkWrite(target, () => {
						target[key] = this.#buildCascadeCallable(winner.name);
					});
				} catch {
					// Best-effort: a target that refuses the write (frozen, permission-gated) is left as-is.
				} finally {
					this.recording = true;
				}
			}
			// The routine cascade lives ONLY at the root `api.<name>` slot written above — it is never
			// mirrored onto `api.slothlet.<name>` (#399). `api.slothlet.*` is slothlet's own control
			// namespace (`run`, `api.add`, `versioning`, the `shutdown`/`destroy` dispose builtins); a
			// consumer routine's cascade does not belong there. The builtins keep their own
			// `api.slothlet.shutdown`/`destroy` via api_builder's dispose functions — those root builtin
			// names return early above (see the top-of-method `ROOT_BUILTIN_NAMES` guard) and never reach
			// this cascade install.
			return;
		}

		let current;
		try {
			current = target[key];
		} catch {
			// Unreachable: reads a routine stack FUNCTION slot; read-gating only gates terminal data
			// primitives (not functions) and the standard wrapper proxy get-trap does not throw returning
			// an existing function property — so target[key] cannot throw here.
			/* v8 ignore next */
			return;
		}
		if (typeof current === "function" && current.____slothletRoutineStack === true && current.____slothletRoutineName === winner.name) {
			return; // Already correctly stacked for the winning routine.
		}
		this.recording = false;
		try {
			// The framework's own install, not a write by whichever module's change scheduled it (#625).
			frameworkWrite(target, () => {
				target[key] = this.#buildStackedCallable(entry.apiPath, winner);
			});
		} catch {
			// Best-effort: a target that refuses the write (frozen, permission-gated) is left as-is.
		} finally {
			this.recording = true;
		}
	}

	/**
	 * Lifecycle subscriber: `impl:removed`. Prunes a removed module's raw contribution.
	 * @param {object} data - `impl:removed` event payload.
	 * @returns {void}
	 * @public
	 */
	onImplRemoved(data) {
		const apiPath = data?.apiPath;
		const moduleID = data?.moduleID;
		if (typeof apiPath !== "string" || !moduleID) return;
		this.raw = filterList(this.raw, (e) => !(e.apiPath === apiPath && e.moduleID === moduleID));
		MapMethods.get(this.rawWrappers, moduleID) == null ? undefined : MapMethods.delete(MapMethods.get(this.rawWrappers, moduleID), apiPath);
	}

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
	rekeyModulePath(moduleID, fromPath, toPath) {
		const prefix = `${fromPath}.`;
		const moduleWrappers = MapMethods.get(this.rawWrappers, moduleID);
		for (let ofIndex = 0, ofList = this.raw; ofIndex < ofList.length; ofIndex++) {
			const entry = ofList[ofIndex];
			if (entry.moduleID !== moduleID) continue;
			if (entry.apiPath !== fromPath && !StringMethods.startsWith(entry.apiPath, prefix)) continue;
			const next = entry.apiPath === fromPath ? toPath : `${toPath}.${StringMethods.slice(entry.apiPath, prefix.length)}`;
			if (moduleWrappers) {
				const wrapper = MapMethods.get(moduleWrappers, entry.apiPath);
				if (wrapper !== undefined) {
					MapMethods.delete(moduleWrappers, entry.apiPath);
					MapMethods.set(moduleWrappers, next, wrapper);
				}
			}
			ofList[ofIndex] = { ...entry, apiPath: next };
			this.#rawChanged();
		}
	}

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
	pruneSubtree(apiPath, moduleID) {
		const prefix = `${apiPath}.`;
		const matching = filterList(
			this.raw,
			(e) => e.moduleID === moduleID && (e.apiPath === apiPath || StringMethods.startsWith(e.apiPath, prefix))
		);
		if (matching.length === 0) return;
		this.raw = filterList(this.raw, (e) => !ArrayMethods.includes(matching, e));
		const moduleWrappers = MapMethods.get(this.rawWrappers, moduleID);
		if (!moduleWrappers) return;
		for (let ofIndex = 0, ofList = matching; ofIndex < ofList.length; ofIndex++) {
			const entry = ofList[ofIndex];
			this.slothlet.handlers.apiManager?.invalidateSpeculativeWrappers(MapMethods.get(moduleWrappers, entry.apiPath));
			MapMethods.delete(moduleWrappers, entry.apiPath);
		}
	}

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
	pruneModule(moduleID) {
		this.raw = filterList(this.raw, (e) => e.moduleID !== moduleID);
		const moduleWrappers = MapMethods.get(this.rawWrappers, moduleID);
		if (!moduleWrappers) return [];
		// A merge-loser's wrapper is never the live api-tree property at its path — ownership's
		// own unregister()/removePath() has nothing to invalidate it via. Without this, a
		// still-in-flight loader.materialize: true materialization on this detached wrapper (or
		// one of its own children) can complete after this prune and re-fire impl:changed,
		// re-capturing the just-removed module into `raw` (#372/#373 review, suppressed finding).
		// Recursive + children-before-parent ordering via ApiManager's own helper, since this
		// wrapper can itself carry adopted child wrappers.
		// A captured wrapper that is still the live node at its path is left alone and returned: it can be
		// a namespace this module created and other modules merged their children into, so the caller's
		// removal decides — after its restore/delete pass — whether it actually leaves the tree (#555).
		const liveKept = [];
		for (const wrapper of mapValues(moduleWrappers)) {
			this.slothlet.handlers.apiManager?.invalidateSpeculativeWrappers(wrapper, undefined, liveKept);
		}
		MapMethods.delete(this.rawWrappers, moduleID);
		return liveKept;
	}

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
	snapshotRawEntries(moduleID) {
		const snapshot = new Map();
		const moduleWrappers = MapMethods.get(this.rawWrappers, moduleID);
		// A module with nothing captured yet (a first mount) has nothing to snapshot: no scan of `raw` (#936).
		if (MapMethods.get(this.#index().byModule, moduleID) === undefined) return snapshot;
		ArrayMethods.forEach(this.raw, (entry, index) => {
			if (entry.moduleID === moduleID)
				MapMethods.set(snapshot, entry.apiPath, {
					fn: entry.fn,
					index,
					wrapper: moduleWrappers == null ? undefined : MapMethods.get(moduleWrappers, entry.apiPath)
				});
		});
		return snapshot;
	}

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
	snapshotRawEntry(apiPath, moduleID) {
		const index = this.#rawPosition(apiPath, moduleID);
		if (index === -1) return undefined;
		return {
			fn: this.raw[index].fn,
			index,
			wrapper:
				MapMethods.get(this.rawWrappers, moduleID) == null ? undefined : MapMethods.get(MapMethods.get(this.rawWrappers, moduleID), apiPath)
		};
	}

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
	revertRawEntry(apiPath, moduleID, priorEntry) {
		const idx = this.#rawPosition(apiPath, moduleID);
		if (priorEntry !== undefined) {
			const entry = { apiPath, moduleID, fn: priorEntry.fn };
			if (idx !== -1) this.#rawReplace(idx, entry);
			// The candidate's own touch deleted this pair outright (onImplCreated's non-function
			// guard) rather than overwriting it — re-insert at its ORIGINAL position instead of
			// appending, or a rejected re-touch would silently move this contributor to the end of
			// `raw`, changing `routines.stack: true`'s registration-order execution (#372/#373 review,
			// suppressed finding). Clamp to the current length in case other entries were removed
			// in the interim.
			else {
				listSplice(this.raw, Math.min(priorEntry.index, this.raw.length), 0, entry);
				this.#rawChanged();
			}
			// onImplCreated already overwrote rawWrappers with the candidate's own (about to be
			// invalidated by the caller) wrapper — restore tracking to whatever genuinely preceded
			// it, or drop it if nothing did, so a later lookup never finds a stale, already-invalid
			// reference (#372/#373 review, suppressed finding).
			if (priorEntry.wrapper) MapMethods.set(this.#moduleWrappers(moduleID), apiPath, priorEntry.wrapper);
			else
				MapMethods.get(this.rawWrappers, moduleID) == null
					? undefined
					: MapMethods.delete(MapMethods.get(this.rawWrappers, moduleID), apiPath);
		} else {
			if (idx !== -1) {
				listSplice(this.raw, idx, 1);
				this.#rawChanged();
			}
			MapMethods.get(this.rawWrappers, moduleID) == null
				? undefined
				: MapMethods.delete(MapMethods.get(this.rawWrappers, moduleID), apiPath);
		}
	}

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
	revertSpeculativeSubtree(api, moduleID, path, priorEntries, visited = new WeakSet()) {
		if (!api || (typeof api !== "object" && typeof api !== "function")) return;

		if (WeakSetMethods.has(visited, api)) {
			return;
		}
		WeakSetMethods.add(visited, api);

		const revert = (revertPath) => {
			const prior = MapMethods.get(priorEntries, revertPath);
			if (prior) {
				const idx = this.#rawPosition(revertPath, moduleID);
				// A raw entry captured earlier in the SAME candidate build can already have been
				// deleted outright by onImplCreated() — a non-function re-touch at the same
				// (apiPath, moduleID) drops the entry rather than overwriting it (see its own guard).
				// Only updating an EXISTING entry silently no-ops here, leaving the prior, genuinely
				// pre-candidate contribution unrestored even though this revert path was reached
				// specifically to bring it back (#372 review, suppressed finding).
				if (idx !== -1) this.#rawReplace(idx, { apiPath: revertPath, moduleID, fn: prior.fn });
				// Re-insert at the ORIGINAL registration position rather than appending — otherwise a
				// rejected re-touch silently moves this contributor to the end of `raw`, changing
				// `routines.stack: true`'s registration-order execution (#372/#373 review, suppressed
				// finding). Clamp to the current length in case other entries were removed meanwhile.
				else {
					listSplice(this.raw, Math.min(prior.index, this.raw.length), 0, { apiPath: revertPath, moduleID, fn: prior.fn });
					this.#rawChanged();
				}
				// Callers pair this with ApiManager#invalidateSpeculativeWrappers() on the concrete
				// tree for actual invalidation — this just keeps rawWrappers tracking in sync with the
				// just-restored raw entry (#372/#373 review, suppressed finding).
				if (prior.wrapper) MapMethods.set(this.#moduleWrappers(moduleID), revertPath, prior.wrapper);
				else
					MapMethods.get(this.rawWrappers, moduleID) == null
						? undefined
						: MapMethods.delete(MapMethods.get(this.rawWrappers, moduleID), revertPath);
			} else {
				this.raw = filterList(this.raw, (e) => !(e.apiPath === revertPath && e.moduleID === moduleID));
				MapMethods.get(this.rawWrappers, moduleID) == null
					? undefined
					: MapMethods.delete(MapMethods.get(this.rawWrappers, moduleID), revertPath);
			}
		};

		if (path) {
			revert(path);
		}

		// Members by descriptor, not entries: reading a member to see what it holds runs its getter, and a
		// getter run during the build is refused with permissions on — nobody the rules can name is reading
		// it, so its own member read fails closed (`layouts/dup-getter`'s pair of accessors, refused when
		// the rejected candidate's own revert walked them). The eager collision merge branch reads
		// descriptors for the same reason (see ApiAssignment). An accessor holds no stored member of its own
		// for the walk to revert, so it is passed by, as ownership's walk passes a getter by. The listing and
		// the descriptors are read off the node's shell and the module's own value wherever the walk can read
		// that value raw (see ownership's walkListedMembers and walkMemberDescriptor): a closed node's fixed
		// member may only be described with its value or refused with a throw, and the revert of a rejected
		// candidate whose module freezes what it exports crashed the composition the same way the open did
		// (#2688 review). A shape with no raw value to read — a lazy folder before its load, a module's own
		// Proxy front — answers through the wrapper's own traps, as these walks always did.
		const inner = resolveWrapper(api);
		for (let ofIndex = 0, ofList = walkListedMembers(api, inner); ofIndex < ofList.length; ofIndex++) {
			const key = ofList[ofIndex];
			// Skip the framework's own members, as ownership's registration walk does: the raw listing the
			// walk now reads surfaces the reserved keys the gated listing withheld, and a revert of one
			// would land on a path no module owns.
			const skipProps = ["___materialize", "____impl", "____slothletInternal"];
			if (ArrayMethods.includes(skipProps, key) || isFrameworkReservedKey(key)) {
				continue;
			}
			// Object.entries() listed the node's own enumerable members only; the descriptor walk keeps to
			// the same set. The descriptor is read the way the listing is (see ownership's
			// walkMemberDescriptor).
			const descriptor = walkMemberDescriptor(api, inner, key);
			if (!descriptor?.enumerable) continue;
			const value = descriptor.value;
			const childPath = path ? `${path}.${key}` : key;
			if (typeof value === "function" || (value && typeof value === "object")) {
				revert(childPath);

				if (typeof value === "object" && !Arrays.isArray(value)) {
					this.revertSpeculativeSubtree(value, moduleID, childPath, priorEntries, visited);
				}
			}
		}
	}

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
	revertSpeculativeState(moduleID, priorEntries) {
		// Iterate the UNION of this module's current raw paths and priorEntries' own keys, not just
		// the current ones: a path onImplCreated() already deleted outright (its non-function
		// re-touch guard, not an overwrite) has no current raw entry to find, so scoping to "paths
		// this moduleID currently has" would skip it entirely and never restore the pre-candidate
		// function priorEntries still remembers for it (#372 review, suppressed finding).
		const currentEntries = filterList(this.raw, (e) => e.moduleID === moduleID);
		const allPaths = setFrom(
			concatLists(
				mapList(currentEntries, (e) => e.apiPath),
				mapKeysToArray(priorEntries)
			)
		);
		const moduleWrappers = MapMethods.get(this.rawWrappers, moduleID);
		for (const path of setValues(allPaths)) {
			const prior = MapMethods.get(priorEntries, path);
			const currentEntry = ArrayMethods.find(currentEntries, (e) => e.apiPath === path);
			if (!currentEntry || currentEntry.fn !== prior?.fn) {
				// This pair's raw fn actually changed during the now-aborted build — invalidate the
				// candidate wrapper the change came from, then restore tracking to whatever
				// genuinely preceded it (or clear it if nothing did), so a later lookup never finds a
				// stale, already-invalid reference (#372/#373 review, suppressed finding).
				(moduleWrappers ? MapMethods.get(moduleWrappers, path) : undefined)?.___invalidate();
				if (prior?.wrapper) moduleWrappers == null ? undefined : MapMethods.set(moduleWrappers, path, prior.wrapper);
				else moduleWrappers == null ? undefined : MapMethods.delete(moduleWrappers, path);
			}
			if (prior) {
				const idx = this.#rawPosition(path, moduleID);
				if (idx !== -1) this.#rawReplace(idx, { apiPath: path, moduleID, fn: prior.fn });
				// Re-insert at the ORIGINAL registration position rather than appending — see
				// revertRawEntry()'s identical reasoning (#372/#373 review, suppressed finding).
				else {
					listSplice(this.raw, Math.min(prior.index, this.raw.length), 0, { apiPath: path, moduleID, fn: prior.fn });
					this.#rawChanged();
				}
			} else {
				this.raw = filterList(this.raw, (e) => !(e.apiPath === path && e.moduleID === moduleID));
			}
		}
	}

	/**
	 * Run one exact api path's contributors sequentially, awaiting each before the next, collecting
	 * both what each one returns AND what each one throws — best-effort, mirroring
	 * `module-manager.mjs`'s own `failure: "best-effort"` convention and the dispose semantics this
	 * replaces: every contributor gets a chance to run regardless of an earlier one failing.
	 *
	 * @description
	 * Each contributor is invoked via `Reflect.apply(fn, receiver, args)`, where `receiver` is that
	 * path's own PARENT node in the CURRENT composed api tree, so a contributor written as a method
	 * relying on `this` behaves identically to a direct call through the api.
	 * @param {string} apiPath - Exact composed api path (e.g. `"auth.initialize"`).
	 * @param {Array<{apiPath: string, moduleID: string, fn: Function}>} entries - This path's contributors.
	 * @param {Array} [args] - Arguments forwarded to every contributor.
	 * @returns {Promise<{results: Array<*>, failures: Array<{apiPath: string, moduleID: string, error: unknown}>}>}
	 * @private
	 */
	async #runEntries(apiPath, entries, args = []) {
		const lastDot = StringMethods.lastIndexOf(apiPath, ".");
		const parentPath = lastDot === -1 ? "" : StringMethods.slice(apiPath, 0, lastDot);
		const receiver = parentPath === "" ? this.slothlet.api : await this.#resolveContainer(this.slothlet.api, parentPath);
		if (receiver === undefined) {
			// #resolveContainer already treats a missing or permission-gated segment like a missing
			// one (returns undefined rather than throwing) — mirror that same best-effort skip here
			// instead of invoking every contributor with an invalid `this` binding, which would
			// produce a misleading failure (a TypeError from inside the contributor) rather than
			// correctly reflecting that the receiver itself couldn't be reached.
			return { results: [], failures: [] };
		}
		const results = [];
		const failures = [];
		// Each contributor runs EXACTLY as if called directly: inside the instance extent, attributed
		// to its OWN leaf wrapper, so its `self.*` and permission checks resolve against the contributor
		// itself — never a shared slot/instance identity. A routine fans a call out to every matching
		// contribution; it must not change the semantics of any one of them. This is why a per-path call
		// (`api.<path>.<name>()`) and the root cascade behave identically now — both funnel through here.
		// The wrapper is the LEAF wrapper captured in onImplCreated (pre-stacking, keyed
		// moduleID -> apiPath), NOT the stacked callable, so `runInContext` runs the raw impl and never
		// re-enters `runPath` (no recursion). Before this, the cascade invoked contributors with no
		// active extent, so a body reaching ambient `self.*` threw CONTEXT_NOT_ACTIVE_SELF
		// (CLDMV/slothlet#393).
		const contextManager = this.slothlet.contextManager;
		const instanceID = this.slothlet.instanceID;
		const canEnterExtent =
			contextManager &&
			typeof contextManager.runInContext === "function" &&
			contextManager.instances instanceof Map &&
			MapMethods.has(contextManager.instances, instanceID);
		for (let ofIndex = 0, ofList = entries; ofIndex < ofList.length; ofIndex++) {
			const { moduleID, fn } = ofList[ofIndex];
			// An automatic mode run records what it invokes, so the dispose builtins can tell a root hook
			// it already ran (#542).
			if (this.activeModeRun) {
				SetMethods.add(this.activeModeRun, fn);
				const leafWrapper =
					MapMethods.get(this.rawWrappers, moduleID) == null
						? undefined
						: MapMethods.get(MapMethods.get(this.rawWrappers, moduleID), apiPath);
				if (leafWrapper) SetMethods.add(this.activeModeRun, leafWrapper);
			}
			try {
				// Sequential-by-contract: each contributor must observe the previous one's completed side effects.
				if (canEnterExtent) {
					// `rawErrors: true` keeps the contributor's OWN thrown error intact (not re-cast to
					// CONTEXT_EXECUTION_FAILED) so the failure recorded below — and thus #throwAggregate's
					// `cause` — stays the contributor's error. A missing wrapper (undefined) still enters
					// the extent; `self` then resolves from the instance base store (store.self === the
					// composed api), only the per-contributor caller identity is absent for that one entry.
					const wrapper =
						MapMethods.get(this.rawWrappers, moduleID) == null
							? undefined
							: MapMethods.get(MapMethods.get(this.rawWrappers, moduleID), apiPath);
					listPush(results, await contextManager.runInContext(instanceID, fn, receiver, args, wrapper, true));
				} else {
					// Pre-load / post-teardown: no live extent to enter, so apply directly as before.
					listPush(results, await Reflect.apply(fn, receiver, args));
				}
			} catch (error) {
				// Best-effort: record the failure, attributed, and keep running the remaining contributors.
				listPush(failures, { apiPath, moduleID, error });
			}
		}
		return { results, failures };
	}

	/**
	 * Throw an aggregate `ROUTINE_FAILED` error for a batch of collected failures, chaining the
	 * first one as `cause` and carrying the full list in `details.failures` — never called when
	 * `failures` is empty.
	 * @param {Array<{apiPath: string, moduleID: string, error: unknown}>} failures - Collected failures, in the order they occurred.
	 * @returns {never}
	 * @throws {SlothletError} Always.
	 * @private
	 */
	#throwAggregate(failures) {
		// Each entry is plain data: the failure's api path, its module and what it threw.
		const failureEntries = mapList(failures, ({ apiPath, moduleID, error }) => ({ path: segmentsOf(apiPath), module: moduleID, error }));
		throw new SlothletError(
			"ROUTINE_FAILED",
			{
				path: segmentsOf(failures[0].apiPath),
				module: failures[0].moduleID,
				count: failures.length,
				failures: failureEntries
			},
			{ cause: failures[0].error }
		);
	}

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
	async runPath(apiPath, args = [], routine = null) {
		// Post-destroy() safety — see the identical guard + rationale in runCascade().
		if (!this.slothlet.api) return undefined;
		const pathEntries = filterList(this.raw, (entry) => entry.apiPath === apiPath);
		const scopedEntries = routine ? filterList(pathEntries, (entry) => this.#matches(routine, entry)) : pathEntries;
		const entries = this.#applyStackFilter(scopedEntries);
		const { results, failures } = await this.#runEntries(apiPath, entries, args);
		if (failures.length > 0) this.#throwAggregate(failures);
		return results.length === 1 ? results[0] : results;
	}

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
	async runPathFor(apiPath, key, args = [], routine = null) {
		// Post-destroy() safety — see the identical guard + rationale in runPath()/runCascade().
		if (!this.slothlet.api) return undefined;
		const pathEntries = filterList(this.raw, (entry) => entry.apiPath === apiPath && entry.moduleID === key);
		const entries = routine ? filterList(pathEntries, (entry) => this.#matches(routine, entry)) : pathEntries;
		if (entries.length === 0) {
			const available = this.contributorsAt(apiPath, routine);
			throw new SlothletError("INVALID_ARGUMENT", {
				argument: "key",
				expected: `a moduleID contributing "${routine?.name ?? "the routine"}" at "${apiPath}"${
					available.length ? ` (contributors: ${ArrayMethods.join(available, ", ")})` : " (no contributors at this path)"
				}`,
				received: String(key)
			});
		}
		const { results, failures } = await this.#runEntries(apiPath, entries, args);
		if (failures.length > 0) this.#throwAggregate(failures);
		// runPathFor selects a single (apiPath, moduleID) contributor and every `raw` mutator keeps at
		// most one entry per that pair, so after the empty-guard `results` always has length 1 — the
		// array-return arm is unreachable, kept only as a defensive fallback.
		return results.length === 1 ? results[0] : /* v8 ignore next */ results;
	}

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
	contributorsAt(apiPath, routine = null) {
		const pathEntries = filterList(this.raw, (entry) => entry.apiPath === apiPath);
		const entries = routine ? filterList(pathEntries, (entry) => this.#matches(routine, entry)) : pathEntries;
		return mapList(entries, (entry) => entry.moduleID);
	}

	/**
	 * Force-materialize every lazy-mode node under a given root — a generic version of
	 * `_collectLifecycleHooks`'s own walk (same cycle/depth guard, framework-internal skip, and
	 * materialization-failure bail — see src/slothlet.mjs) that visits every node unconditionally
	 * rather than checking each one for a single named export.
	 *
	 * @description
	 * A cascade needs COMPLETE information — every contribution anywhere the configured pattern
	 * could match — but `this.raw` only reflects whatever has fired `impl:created`/`impl:changed`
	 * SO FAR, and a lazy-mode node nothing has touched yet never fires that at all. Forcing
	 * materialization here, immediately before a cascade reads `this.raw`, is what fires those
	 * pending events and makes the registry complete — mirroring `_collectLifecycleHooks`'s own
	 * strategy of discovering fresh at invocation time rather than trusting a stale pre-built cache.
	 *
	 * Scope is precise, not blanket (see `docs/LIFECYCLE.md` — "Routines"): a bare mount-relative
	 * name never calls this at all (it loads only the node it names, see {@link #materializeFor}); a dotted or
	 * `recursive: true` mount-relative name calls this once per KNOWN mount root; a `^`-anchored
	 * name calls this once against the whole composed tree.
	 * @param {object} root - Node to walk (a specific mount's own object, or the whole composed api).
	 * @returns {Promise<void>}
	 * @private
	 */
	async #materializeTree(root) {
		if (!root) return;
		const seen = new Set();

		/**
		 * Recursively visit a node, force-materializing any unmaterialized lazy wrapper found.
		 * @param {object|Function} obj - Node to visit.
		 * @param {number} depth - Current recursion depth (capped at 15, mirroring `_collectLifecycleHooks`).
		 * @returns {Promise<void>}
		 */
		const visit = async (obj, depth = 0) => {
			const objType = typeof obj;
			if (!obj || (objType !== "object" && objType !== "function") || depth > 15 || SetMethods.has(seen, obj)) return;
			SetMethods.add(seen, obj);
			try {
				if (isFrameworkInternal(obj)) return;
				const wrapper = resolveWrapper(obj);
				if (wrapper) {
					if (wrapper.____slothletInternal.mode === "lazy" && !wrapper.____slothletInternal.state.materialized) {
						try {
							await wrapper.___materialize();
						} catch {
							return; // Materialization failed — do not descend into a broken subtree.
						}
					}
					for (let ofIndex = 0, ofList = Objects.keys(wrapper); ofIndex < ofList.length; ofIndex++) {
						const key = ofList[ofIndex];
						if (!isFrameworkReservedKey(key)) await visit(wrapper[key], depth + 1);
					}
					return;
				}
				for (let ofIndex = 0, ofList = Objects.keys(obj); ofIndex < ofList.length; ofIndex++) {
					const key = ofList[ofIndex];
					await visit(obj[key], depth + 1);
				}
			} catch {
				// Best-effort discovery: ignore errors from partially-constructed or attack-state wrappers.
			}
		};

		// Only the true api root has reserved builtin keys (RESERVED_ROOT_KEYS is root-depth-only —
		// a mount can legitimately export an ordinary module literally named "shutdown"/"destroy"/
		// "slothlet"), so the skip below must not apply when `root` is a mount root passed in from
		// `#materializeFor`'s per-mount loop.
		const isApiRoot = root === this.slothlet.api;
		for (let ofIndex = 0, ofList = Objects.keys(root); ofIndex < ofList.length; ofIndex++) {
			const key = ofList[ofIndex];
			// The api root's own builtins carry no routine contributors of their own — only nested content does.
			if (isApiRoot && (key === "slothlet" || key === "shutdown" || key === "destroy")) continue;
			// Unreachable: the root here (the composed api, or a mount-root wrapper from #materializeFor's
			// per-mount loop) never enumerates the framework's reserved keys at this top level —
			// this defensive skip mirrors the inner `visit`'s identical guard (which DOES see wrapper
			// internals as it recurses) but is never taken for a root node.
			/* v8 ignore if */
			if (isFrameworkReservedKey(key)) continue;
			await visit(root[key]);
		}
	}

	/**
	 * Force-materialize exactly what a dotted, non-recursive glob pattern (no `**`, no `{}`, not a
	 * `!`-negation — see {@link #materializeFor}) could match, walking one `.`-segment at a time
	 * instead of the pattern's entire remaining subtree — falling back to a subtree walk only from
	 * the exact node a `**` segment is reached at, never from the mount's own root.
	 *
	 * @description
	 * A single `*`/`?` never crosses a `.` boundary (`compilePattern()` compiles a lone `*` to
	 * `[^.]*`, never `.*`) — so a wildcard segment only ever needs ITS OWN level enumerated, never
	 * anything past it. `**` compiles to `.*` (crosses `.` freely, unbounded depth) — but only from
	 * the point it appears: `"admin.**"` still narrows to "admin" first via an ordinary literal
	 * step, and only THEN needs its remaining subtree walked in full, never a sibling of "admin" the
	 * same mount also contains. Each `.`-segment is handled on its own merits: a literal segment
	 * steps directly into that one named child (materializing it first if it's still an
	 * unmaterialized lazy wrapper); `**` force-materializes the CURRENT node's entire remaining
	 * subtree via {@link #materializeTree} and stops (nothing bounds it further); a `*`/`?` segment
	 * force-materializes the CURRENT node (so its direct children are real) and enumerates them,
	 * recursing into only the ones the segment's own compiled pattern actually matches — a
	 * mismatched sibling is left untouched. `{}` brace-expansion is resolved by the caller
	 * ({@link #materializeFor}, via `expandBraces()`) into concrete alternatives before this method
	 * ever runs, since a brace option can itself embed a literal `.` (e.g. `"{a.b,c}"`) that a
	 * naive `.`-split here couldn't tell apart from a real segment boundary.
	 * @param {object|Function} node - Current node (mount root on the initial call).
	 * @param {string[]} segments - Remaining `.`-split segments of the pattern still to resolve.
	 * @returns {Promise<void>}
	 * @private
	 */
	async #materializeGlobPath(node, segments) {
		if (node === null || node === undefined) return;
		const nodeType = typeof node;
		if (nodeType !== "object" && nodeType !== "function") return;

		// The current node itself may still be an unmaterialized lazy wrapper (a subfolder reached
		// via a previous segment) — force it now so its direct children are real, whichever branch
		// below needs them. The node the last segment names is loaded too: its own value can be the
		// contribution (a callable folder's own function, #754).
		const nodeWrapper = resolveWrapper(node);
		if (nodeWrapper && nodeWrapper.____slothletInternal.mode === "lazy" && !nodeWrapper.____slothletInternal.state.materialized) {
			try {
				await nodeWrapper.___materialize();
			} catch {
				return; // Materialization failed — nothing further to resolve down this branch.
			}
		}
		if (segments.length === 0) return;

		const segment = segments[0],
			rest = copyList(segments, 1);

		if (segment === "**") {
			// Unbounded from exactly here — `**` can span any further depth, so the current node's
			// own entire remaining subtree (already-materialized above, safe for #materializeTree to
			// read directly) is the narrowest target there is. Never re-walks from the mount's root.
			await this.#materializeTree(node);
			return;
		}

		if (!(RegExpMethods.exec(/[*?]/, segment) !== null)) {
			// Pure literal segment — step directly into the one named child, no enumeration needed.
			let child;
			try {
				child = node[segment];
			} catch {
				return; // Permission-gated or otherwise unreadable — treat like a missing segment.
			}
			await this.#materializeGlobPath(child, rest);
			return;
		}

		// Single-level wildcard (`*`/`?`, never `**`): enumerate this node's now-real direct
		// children and recurse only into the ones the segment's own compiled pattern actually
		// matches.
		let keys;
		try {
			keys = Objects.keys(node);
		} catch {
			// Unreachable: `node` was already force-materialized above, so it's a concrete object or
			// wrapper proxy — `Object.keys` on one never throws (only an exotic hand-built proxy with a
			// throwing ownKeys trap would, which the routine traversal never encounters).
			/* v8 ignore next */
			return;
		}
		const matches = this.#compile(segment);
		for (let ofIndex = 0, ofList = keys; ofIndex < ofList.length; ofIndex++) {
			const key = ofList[ofIndex];
			if (!matches(key)) continue;
			let child;
			try {
				child = node[key];
			} catch {
				continue;
			}
			await this.#materializeGlobPath(child, rest);
		}
	}

	/**
	 * Force-materialize whatever a configured routine's pattern could require (see
	 * {@link #requiresDescent} and {@link #materializeTree}) — for a bare mount-relative name, only
	 * the node it names at each mount's top level.
	 *
	 * @description
	 * A cascade needs COMPLETE information — every contribution anywhere the configured pattern
	 * could match — but `this.raw` only reflects whatever has fired `impl:created`/`impl:changed`
	 * SO FAR, and a lazy-mode node nothing has touched yet never fires that at all. Forcing
	 * materialization here, immediately before a cascade reads `this.raw`, is what fires those
	 * pending events and makes the registry complete.
	 *
	 * Scope is precise, not blanket, whenever a segment-by-segment walk can express it: a bare
	 * mount-relative name loads only the one top-level node it names in each mount (the node is always
	 * built, but a lazy node's own value, such as a callable folder's function, is there only once it
	 * loads, #754), and a negated bare name each mount's top-level nodes. Every other non-recursive, non-negated mount-relative name — literal, a single-level wildcard
	 * (`*`/`?`), a `**` anywhere in it, or `{}` brace-expansion — is walked one `.`-segment at a time
	 * via {@link #materializeGlobPath}, which descends only as far as each segment actually requires
	 * (never a sibling subtree the same mount also happens to contain): a literal segment steps into
	 * exactly that one child; a `*`/`?` segment only needs ITS OWN level enumerated, since a lone
	 * wildcard never crosses a `.` boundary (`compilePattern()` compiles it to `[^.]*`, not `.*`);
	 * `**` needs its remaining subtree walked in full, but only from wherever it's reached — e.g.
	 * `"admin.**"` still narrows to "admin" first, never a sibling of "admin". `{}` brace-expansion
	 * is resolved into concrete alternatives up front (`expandBraces()`, the same utility
	 * `compilePattern()` itself uses) since a brace option can embed a literal `.` a naive split here
	 * couldn't tell apart from a real segment boundary — e.g. `"a{a,b}.*"` walks only "aa" and "ab",
	 * never a sibling "ac" the same mount might also contain. Only `recursive: true` (an implicit
	 * `**.` prefix — unbounded from the mount's own root, not from any narrowing prefix) or a
	 * `!`-negated name (its matching set is a complement, inherently unbounded) walks a known mount's
	 * entire subtree outright. A `^`-anchored name walks the whole composed tree (the target could be
	 * anywhere at all).
	 * @param {{name: string, recursive: boolean}} routine - Normalized routine entry.
	 * @returns {Promise<void>}
	 * @private
	 */
	async #materializeFor(routine) {
		// A bare name names a node at a mount's own top level. The node is always built, but a lazy one's
		// own value (a callable folder's function) is only there once it loads (#754), so the named node
		// is loaded: one node per mount, or each top-level node of a mount for a negated bare name.
		const bare = !this.#requiresDescent(routine);
		if (StringMethods.startsWith(routine.name, "^")) {
			await this.#materializeTree(this.slothlet.api);
			return;
		}
		const ownership = this.slothlet.handlers.ownership;
		// Unreachable `: new Set()` arm — the ownership handler is always auto-registered (see
		// #isCurrentOwner's note), so the ternary always takes the truthy branch.
		const endpoints = ownership ? setFrom(mapValuesToArray(ownership.moduleEndpoints)) : /* v8 ignore next */ new Set();
		if (bare || (!routine.recursive && !StringMethods.startsWith(routine.name, "!"))) {
			// Every bounded shape (literal, `*`/`?`, `**`, `{}`) walks one `.`-segment at a time —
			// #materializeGlobPath descends only as far as each segment actually requires. Brace
			// alternatives are expanded into their own concrete segment chains first, since a brace
			// option can embed a literal `.` a naive split here couldn't distinguish from a real
			// segment boundary.
			const segmentChains =
				bare && StringMethods.startsWith(routine.name, "!")
					? [["*"]]
					: mapList(expandBraces(routine.name), (alternative) => splitText(alternative, "."));
			for (const endpoint of setValues(endpoints)) {
				// Same "." vs "" root-endpoint equivalence as #matches() above.
				const mountRoot =
					endpoint === "." || endpoint === "" ? this.slothlet.api : await this.#resolveContainer(this.slothlet.api, endpoint);
				if (mountRoot === null || mountRoot === undefined) continue;
				for (let ofIndex = 0, ofList = segmentChains; ofIndex < ofList.length; ofIndex++) {
					const segments = ofList[ofIndex];
					await this.#materializeGlobPath(mountRoot, segments);
				}
			}
			return;
		}
		// `recursive: true` (unbounded from the mount's own root) or a `!`-negated name (an unbounded
		// complement — precision doesn't help): walk each known mount's entire subtree.
		// Same "." vs "" root-endpoint equivalence as #matches() above.
		if (SetMethods.has(endpoints, ".") || SetMethods.has(endpoints, "")) {
			// The base endpoint's own subtree IS the whole composed api, so walking it already covers
			// every other mount — materializing each mount separately afterward would just re-walk
			// already-materialized ground for no new information.
			await this.#materializeTree(this.slothlet.api);
			return;
		}
		for (const endpoint of setValues(endpoints)) {
			const mountRoot = await this.#resolveContainer(this.slothlet.api, endpoint);
			await this.#materializeTree(mountRoot);
		}
	}

	/**
	 * Order a routine's matching api paths per its configured `order`: `"mount"` preserves each
	 * path's first-appearance position in raw registration order (`this.#groupByPath`'s `Map`
	 * already reflects that natively); `"depth"` sorts deepest-first (more dot-segments first),
	 * breaking ties by mount order — the deepest-first teardown convention the replaced
	 * `collectLifecycleHooks` mechanism always hardcoded, now the default for `shutdown`/`destroy`.
	 * @param {string[]} apiPaths - Matching paths, already in mount (first-appearance) order.
	 * @param {"mount"|"depth"} order - The routine's configured order.
	 * @returns {string[]} Reordered paths.
	 * @private
	 */
	#orderPaths(apiPaths, order) {
		if (order !== "depth") return apiPaths;
		return mapList(
			ArrayMethods.sort(
				mapList(apiPaths, (apiPath, index) => ({ apiPath, index, depth: splitText(apiPath, ".").length })),
				(a, b) => b.depth - a.depth || a.index - b.index
			),
			(entry) => entry.apiPath
		);
	}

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
	async runCascade(name, args = [], skipMaterialize = false) {
		// Post-destroy() safety, mirroring the removed `_collectLifecycleHooks`'s own
		// `if (!this.api) return []` guard: `destroy()` clears `slothlet.api` at the very end of its
		// own cleanup, and a second destroy()/shutdown() call must be a safe no-op, not re-run every
		// contributor again against a receiver that no longer exists.
		if (!this.slothlet.api) return undefined;
		const routine = this.#findRoutine(name);
		if (!routine) return undefined;
		if (!skipMaterialize) await this.#materializeFor(routine);
		const groups = this.#groupByPath(this.#contributorsFor(name));
		const orderedPaths = this.#orderPaths(mapKeysToArray(groups), routine.order);
		const results = [];
		const failures = [];
		for (let ofIndex = 0, ofList = orderedPaths; ofIndex < ofList.length; ofIndex++) {
			const apiPath = ofList[ofIndex];
			// Sequential-by-contract: cascade order is the entire point. Each contributor establishes
			// its own extent inside #runEntries (attributed to its own leaf wrapper), so a cascade runs
			// every contribution exactly as a direct call would (CLDMV/slothlet#393).
			const outcome = await this.#runEntries(apiPath, MapMethods.get(groups, apiPath), args);
			listPush(results, outcome.results.length === 1 ? outcome.results[0] : outcome.results);
			appendList(failures, outcome.failures);
		}
		if (failures.length > 0) this.#throwAggregate(failures);
		return results.length === 1 ? results[0] : results;
	}

	/**
	 * Run every configured routine of a given mode, in declared order. Shared by
	 * {@link runStartupModeRoutines}, {@link runShutdownModeRoutines}, and
	 * {@link runDestroyModeRoutines}.
	 * @param {"startup"|"shutdown"|"destroy"} mode - Mode to run.
	 * @returns {Promise<void>}
	 * @private
	 */
	async #runModeRoutines(mode) {
		// Recorded fresh on every run (#542), so a skipped run never leaves an earlier run's record behind.
		const invoked = new Set();
		MapMethods.set(this.modeRunInvoked, mode, invoked);
		if (!this.slothlet.config?.routines?.auto) return;
		const routines = filterList(this.#routines, (routine) => routine.mode === mode);
		if (routines.length === 0) return;
		for (let ofIndex = 0, ofList = routines; ofIndex < ofList.length; ofIndex++) {
			const routine = ofList[ofIndex];
			await this.#materializeFor(routine);
		}
		await this.rebuildStacks(this.slothlet.api);
		this.activeModeRun = invoked;
		try {
			for (let ofIndex = 0, ofList = routines; ofIndex < ofList.length; ofIndex++) {
				const routine = ofList[ofIndex];
				// Sequential-by-contract: routines run in declared order, each fully drained.
				// skipMaterialize: true — the loop above already force-materialized this exact routine;
				// letting runCascade() do it again would re-walk the same tree for no new information.
				await this.runCascade(routine.name, [], true);
			}
		} finally {
			this.activeModeRun = null;
		}
	}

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
	ranInModeRun(mode, value) {
		const invoked = MapMethods.get(this.modeRunInvoked, mode);
		if (!invoked || SetMethods.size(invoked) === 0 || !value) return false;
		if (SetMethods.has(invoked, value)) return true;
		const wrapper = resolveWrapper(value);
		return !!wrapper && (SetMethods.has(invoked, wrapper) || SetMethods.has(invoked, wrapper.____impl));
	}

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
	async runShutdownModeRoutines() {
		return this.#runModeRoutines("shutdown");
	}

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
	async runDestroyModeRoutines() {
		return this.#runModeRoutines("destroy");
	}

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
	async runStartupModeRoutines() {
		return this.#runModeRoutines("startup");
	}

	/**
	 * Resolve a dotted path against the composed api object, force-materializing any unmaterialized
	 * lazy-mode node encountered along the way.
	 *
	 * @description
	 * Without this, a path that is still an unmaterialized lazy wrapper when {@link rebuildStacks}
	 * writes its stacked callable would have that write silently discarded the moment something
	 * else later triggers materialization — materializing re-derives the node's properties from its
	 * source module, overwriting whatever was assigned before. Forcing materialization here first
	 * (mirroring `_collectLifecycleHooks`'s own lazy-materialize-first pattern) means the write
	 * always lands on a stable node.
	 * @param {object} api - Composed api (or any subtree) to resolve against.
	 * @param {string} path - Dotted path (`""` resolves to `api` itself).
	 * @returns {Promise<*>} The resolved node, or `undefined` if any segment is missing or fails to materialize.
	 * @private
	 */
	async #resolveContainer(api, path) {
		if (path === "") return api;
		let node = api;
		for (let ofIndex = 0, ofList = splitText(path, "."); ofIndex < ofList.length; ofIndex++) {
			const part = ofList[ofIndex];
			if (node === null || node === undefined) return undefined;
			try {
				node = node[part];
			} catch {
				// Best-effort: a permission-gated (or otherwise read-guarded) segment must not abort
				// the caller's cascade — treat it exactly like a missing segment.
				return undefined;
			}
			const wrapper = resolveWrapper(node);
			if (wrapper && wrapper.____slothletInternal.mode === "lazy" && !wrapper.____slothletInternal.state.materialized) {
				try {
					await wrapper.___materialize();
				} catch {
					return undefined;
				}
			}
		}
		return node;
	}

	/**
	 * Build the stacked callable for one exact api path — invoking each of that path's contributors
	 * in registration order, sequentially, awaiting each. Branded with `____slothletRoutineStack` as a
	 * public introspection marker (`fn.____slothletRoutineStack === true` identifies a
	 * routine-managed callable) — no longer load-bearing for double-invoke prevention since
	 * `collectLifecycleHooks` now expands into ordinary routines (see `Config.normalizeRoutines`)
	 * rather than running a separate parallel walk. Also branded with `____slothletRoutineName` (the
	 * exact `routine.name` it was built for) so a later reactive self-heal (#362) can tell whether an
	 * already-installed stack belongs to the correct routine — needed because two DIFFERENT routines
	 * can match the same exact apiPath (#366 review's "last-registered-routine-wins" test), and a
	 * stack tagged for the wrong one must be corrected, not mistaken for "already done".
	 * @param {string} apiPath - Exact composed api path.
	 * @param {object} routine - The routine config this callable is built for, threaded into
	 *   {@link runPath} so its entry filtering can't cross into a different routine sharing the
	 *   same exact apiPath (#366 review).
	 * @returns {Function} The stacked callable.
	 * @private
	 */
	#buildStackedCallable(apiPath, routine) {
		const manager = this;
		const stacked = async function slothletRoutineStack(...args) {
			return manager.runPath(apiPath, args, routine);
		};
		// #443: every descriptor here MUST be `configurable: true`. These callables are reached through
		// the composed unified-wrapper proxy, whose getOwnPropertyDescriptor trap relays the impl's own
		// descriptor. A bare `defineProperty` defaults to non-configurable, and reporting a
		// non-configurable descriptor for a property the proxy TARGET doesn't carry as own+non-configurable
		// violates the ES Proxy invariant — so `Object.getOwnPropertyDescriptor(slot, "for")` (or
		// `.contributors`, or a marker) throws once the slot is reached through the wrapper. Keeping them
		// configurable lets the trap report them without tripping the invariant; non-enumerable is retained.
		Objects.defineProperty(stacked, "____slothletRoutineStack", { __proto__: null, value: true, enumerable: false, configurable: true });
		Objects.defineProperty(stacked, "____slothletRoutineName", {
			__proto__: null,
			value: routine.name,
			enumerable: false,
			configurable: true
		});
		// #400: per-contributor selector + enumerator on the stacked callable.
		// `.for(key)` returns a callable that runs ONLY the contributor whose moduleID is `key` at this
		// exact path (see runPathFor). `.contributors` lists the moduleIDs present here (see
		// contributorsAt). Non-enumerable so they don't leak into spreads/enumeration of the callable,
		// but remain directly reachable as `api.<path>.<name>.for(key)` / `.contributors`.
		Objects.defineProperty(stacked, "for", {
			__proto__: null,
			value: (key) =>
				async function slothletRoutineFor(...args) {
					return manager.runPathFor(apiPath, key, args, routine);
				},
			enumerable: false,
			configurable: true
		});
		Objects.defineProperty(stacked, "contributors", {
			__proto__: null,
			get: () => manager.contributorsAt(apiPath, routine),
			enumerable: false,
			configurable: true
		});
		// The framework built this callable and its markers: a module's api.add that the stack takes in installs none of them.
		return markFrameworkRoutine(stacked);
	}

	/**
	 * Build the root-cascade callable for a routine. Forwards whatever arguments it's called with,
	 * unchanged, to every contributor at every matching path (#362 review — previously took no
	 * arguments at all). Branded with both the generic `____slothletRoutineStack` marker (any
	 * routine-managed callable) and a distinct `____slothletRoutineCascade` marker plus
	 * `____slothletRoutineName`, so a reactive self-heal (#362) can tell a cascade callable apart from
	 * an ordinary per-path stack — and confirm it's already correctly installed for THIS routine —
	 * without confusing the two, since a routine's own name can coincide with a root-level
	 * contributor's own apiPath (see {@link rebuildStacks}'s cascade-slot skip).
	 * @param {string} name - Routine name.
	 * @returns {Function} The cascade callable.
	 * @private
	 */
	#buildCascadeCallable(name) {
		const manager = this;
		const cascade = async function slothletRoutineCascade(...args) {
			// #529: the root cascade is permission-checked at entry against ordinary rules on its path; a
			// configured default routine's path is host-only by a built-in rule. Entry only — the
			// framework's own mode runs call runCascade() directly and are never gated.
			manager.slothlet._enforceInternalPermission?.(name);
			return manager.runCascade(name, args);
		};
		// #443: configurable for the same proxy-invariant reason as #buildStackedCallable — a cascade
		// callable can also be reached through the wrapper (e.g. a nested run-all slot), and a
		// non-configurable marker would trip getOwnPropertyDescriptor there. Non-enumerable is retained.
		Objects.defineProperty(cascade, "____slothletRoutineStack", { __proto__: null, value: true, enumerable: false, configurable: true });
		Objects.defineProperty(cascade, "____slothletRoutineCascade", { __proto__: null, value: true, enumerable: false, configurable: true });
		Objects.defineProperty(cascade, "____slothletRoutineName", { __proto__: null, value: name, enumerable: false, configurable: true });
		return markFrameworkRoutine(cascade);
	}

	/**
	 * Load a lazy node that sits where a routine's root cascade is about to be installed (#754). A bare
	 * routine name equal to a top-level node's name (`svc` for a callable folder `svc/svc.mjs`) puts the
	 * cascade in that node's place; the node's own function is one of the routine's contributions, and an
	 * eager tree has already captured it. A lazy node that has not loaded would be replaced before its
	 * function was ever seen, so it is loaded here first, with recording on so its contribution is captured.
	 * @param {object|Function} api - The composed api root.
	 * @param {string} name - The routine's name, which is the cascade's key on the root.
	 * @returns {Promise<void>}
	 * @private
	 *
	 * @example
	 * await this.#loadCascadeSlot(api, "svc");
	 */
	async #loadCascadeSlot(api, name) {
		let slot;
		try {
			slot = api[name];
		} catch {
			// A root member under the routine's name whose read throws (a getter that throws) can occur; the suite
			// builds none, and such a slot is left to the cascade write's own best-effort handling.
			/* v8 ignore next */
			return;
		}
		const slotWrapper = resolveWrapper(slot);
		if (!slotWrapper || slotWrapper.____slothletInternal.mode !== "lazy" || slotWrapper.____slothletInternal.state.materialized) return;
		const wasRecording = this.recording;
		this.recording = true;
		try {
			await slotWrapper.___materialize();
		} catch {
			// A node that fails to load contributes nothing; the cascade is installed either way.
		} finally {
			this.recording = wasRecording;
		}
	}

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
	async rebuildStacks(api) {
		if (!api || (typeof api !== "object" && typeof api !== "function")) return;
		this.recording = false;
		try {
			for (let ofIndex = 0, ofList = this.#routines; ofIndex < ofList.length; ofIndex++) {
				const routine = ofList[ofIndex];
				const groups = this.#groupByPath(this.#contributorsFor(routine.name));
				for (const apiPath of mapKeys(groups)) {
					const lastDot = StringMethods.lastIndexOf(apiPath, ".");
					const parentPath = lastDot === -1 ? "" : StringMethods.slice(apiPath, 0, lastDot);
					const key = lastDot === -1 ? apiPath : StringMethods.slice(apiPath, lastDot + 1);
					if (parentPath === "" && SetMethods.has(ROOT_BUILTIN_NAMES, key)) continue; // integrated via the existing dispose builtins instead
					// A contributor's own apiPath coinciding with this routine's OWN name (e.g. a
					// root-mounted module exporting `initialize`, routine named `initialize`) is a
					// cascade-owned slot, not a per-path-stack one — the cascade write below already
					// covers every contributor at this exact path (it's gathered into the SAME `groups`
					// via #contributorsFor either way). Writing a per-path stack here first was
					// previously harmless only because the cascade write unconditionally overwrote it a
					// few lines later in this same sweep; #362's reactive counterpart can't rely on that
					// second write always following, so both must agree the per-path stack is simply
					// never installed at this slot to begin with (#362 review).
					if (parentPath === "" && key === routine.name) continue;
					const target = await this.#resolveContainer(api, parentPath);
					if (target === null || target === undefined || (typeof target !== "object" && typeof target !== "function")) continue;
					try {
						// The framework's own install, not a write by the module whose `api.add` led here (#625).
						frameworkWrite(target, () => {
							target[key] = this.#buildStackedCallable(apiPath, routine);
						});
					} catch {
						// Best-effort: a target that refuses the write (frozen, permission-gated) is left as-is.
					}
				}

				if (SetMethods.has(ROOT_BUILTIN_NAMES, routine.name)) continue; // integrated via the existing dispose builtins instead
				if (!routine.cascade) continue; // #400: cascade:false suppresses the root run-all `api.<name>()` cascade
				const cascade = this.#buildCascadeCallable(routine.name);
				await this.#loadCascadeSlot(api, routine.name);
				try {
					// The framework's own install: the root holds the cascade as it is, not as a member the host assigned.
					frameworkWrite(api, () => {
						api[routine.name] = cascade;
					});
				} catch {
					// Best-effort — see above.
				}
				// Installed ONLY at the root `api.<name>` — never mirrored onto `api.slothlet.<name>`
				// (#399). See the matching note in `#reactivelyPatchStack`: `api.slothlet.*` is the
				// framework's own control namespace, and the `shutdown`/`destroy` dispose builtins that DO
				// live there are handled by api_builder (root builtin names `continue` above and never
				// reach this cascade install).
			}
		} finally {
			this.recording = true;
		}
	}
}
