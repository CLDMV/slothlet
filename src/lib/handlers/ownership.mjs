/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/handlers/ownership.mjs
 *	@Date: 2026-01-20T20:25:54-08:00 (1768969554)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T19:00:50-08:00 (1797822050)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Centralized ownership tracking for hot reload
 * @module @cldmv/slothlet/ownership
 * @internal
 */
import { segmentsOf } from "#helpers/segments";
import { util } from "#helpers/platform";
import { ComponentBase } from "#factories/component-base";
import { copySourceOf, isCompositionLayer, layerUnderlying } from "#helpers/composition";
import { foldLayers, kindOfValue } from "#helpers/api-layers";
import { internals as unifiedWrapperInternals } from "#handlers/unified-wrapper";
import {
	ArrayMethods,
	Arrays,
	Boolean,
	concatLists,
	copyList,
	filterList,
	listPush,
	listSplice,
	Map,
	mapEntries,
	mapEntriesToArray,
	mapFrom,
	mapList,
	MapMethods,
	Objects,
	Reflect,
	Set,
	setFrom,
	SetMethods,
	setToArray,
	setValues,
	StringMethods,
	WeakMap,
	WeakMapMethods,
	WeakRef,
	WeakRefMethods,
	WeakSet,
	regExpReplace,
	WeakSetMethods
} from "#helpers/intrinsics";
const wrapperOwn = unifiedWrapperInternals("lib/handlers/ownership");
const { resolveWrapper } = wrapperOwn;

/**
 * `register()`'s `source` value for a post-hoc "confirm this moduleID still owns this subtree"
 * re-touch (registerSubtree()'s own recursive walk) — as opposed to a genuine, freshly-evaluated
 * collision-mode decision. Never influences `isMergeLoss` (#372): the confirming call's
 * `collisionMode` is a fixed, context-free label, not a real outcome, so it must never override
 * an already-correctly-decided entry's position just because it happens to run after the real,
 * authoritative registration.
 * @type {string}
 */
// --- API-RULES condition markers (see docs/API-RULES/API-COLLISION-CONDITIONS.md) ---
// Rule 17 (O01): Collision mode `merge` — ~L145 (+ api-assignment.mjs)
// Rule 17 (O02): Collision mode `merge-replace` — api-assignment.mjs ~L405
// Rule 17 (O03): Collision mode `replace` — api-assignment.mjs ~L351
// Rule 17 (O04): Collision mode `skip` — ~L147
// Rule 17 (O05): Collision mode `warn` (context-dependent) — ~L150
// Rule 17 (O06): Collision mode `error` — ~L160
// Rule 17 (O07): forceOverwrite → replace — api-manager.mjs ~L1905
// Rule 17 (O08): Merge-loss (fn-vs-fn under merge) — ~L254 / ~L265
// Rule 17 (O09): Namespace-vs-callable → callable wins — api-assignment.mjs ~L602
// Rule 17 (O10): Wrapper/plain fall-through winners — api-assignment.mjs ~L715
// Rule 17 (O11): mergeApiObjects removeMissing — api-assignment.mjs ~L856
// Rule 17 (O12): Load/mount order (collision precedence) — module-sort.mjs ~L80
// Rule 17 (O13): Mount preflight collision throw — module-manager.mjs ~L427
// Rule 12 (F07) (O14): Cross-module replace shadow capture/restore — api-manager.mjs ~L941 / ~L3214
// Rule 12 (F07) (O15): userAssigned overrides survive replace/reload — api-manager.mjs ~L711

const REGISTRATION_SOURCE_CONFIRM = "subtree-confirm";

/**
 * `register()`'s `source` value for the one call site that genuinely evaluates a fresh,
 * per-call-aware collision decision (`ModesProcessor`, `src/lib/builders/modes-processor.mjs`) —
 * the only source a DUPLICATE registration's `isMergeLoss` correction may trust (#372).
 *
 * Every other source that can reach the duplicate branch is unreliable there, even though it's
 * perfectly fine for a FRESH (non-duplicate) registration:
 * - The generic `impl:created`/`impl:changed` subscriber (slothlet.mjs) registers with the
 *   instance's DEFAULT collision mode, not knowing a specific call's real, resolved mode. Its
 *   FIRST touch of a genuinely new (moduleID, apiPath) pair is a correct, standalone
 *   `isMergeLoss` computation (there is nothing yet to "correct") — but a SECOND, duplicate
 *   touch of that pair is not a new decision, just a re-fire (the same event fires twice per
 *   wrapper construction) or a side effect of an unrelated module's merge composition
 *   re-touching this module's already-decided wrapper. Trusting it there previously flipped an
 *   already-correct "replace" winner into a false merge-loss the moment ANY other module shared
 *   its path (an auth1/auth2 routines regression this exact scenario produced).
 * - `registerSubtree()`'s own confirming re-touch (`REGISTRATION_SOURCE_CONFIRM`) never carried a
 *   real decision to begin with.
 * @type {string}
 */
const REGISTRATION_SOURCE_AUTHORITATIVE = "core";

/**
 * Whether a value can key a WeakMap (an object or function).
 * @param {*} value - Value to test.
 * @returns {boolean} True for a non-null object or a function.
 * @private
 */
function isIndexable(value) {
	return (typeof value === "object" && value !== null) || typeof value === "function";
}

/**
 * Whether a registered value is a leaf member: a function or a primitive (an exported string, number, boolean,
 * `null`…), as opposed to a container. `undefined` is no value at all — a value-less marker registration.
 * @param {*} value - Registered value.
 * @returns {boolean} True for a function or a defined primitive.
 * @private
 */
function isLeafValue(value) {
	return value !== undefined && (typeof value === "function" || typeof value !== "object" || value === null);
}

/**
 * Make an ownership entry's `value` answer a node it no longer holds (see {@link OwnershipManager#unpinBelow}): the node
 * while anything else holds it, then the plain value. Writing the value sets it as a plain field again.
 * @param {object} entry - The entry.
 * @param {object|Function} node - The node it recorded.
 * @param {*} plain - The plain value the node held.
 * @returns {void}
 * @private
 */
function holdWeakly(entry, node, plain) {
	holdByRef(entry, { ref: new WeakRef(node), plain });
}

/**
 * How each entry {@link holdWeakly} changed holds its node: the weak reference and the plain value. An entry not here
 * holds its value as a plain field.
 * @type {WeakMap<object, {ref: WeakRef<object>, plain: *}>}
 * @private
 */
const WEAK_HOLDS = new WeakMap();

/**
 * Make an entry's `value` answer through a weak hold (see {@link holdWeakly}); the hold is kept as it is, so the entry
 * holds the node no more strongly than the entry the hold came from.
 * @param {object} entry - The entry.
 * @param {{ref: WeakRef<object>, plain: *}} hold - The weak reference to the node and the plain value it held.
 * @returns {void}
 * @private
 */
function holdByRef(entry, hold) {
	WeakMapMethods.set(WEAK_HOLDS, entry, hold);
	// The node the entry recorded is held no more strongly than its value: it answers while anything else holds the node.
	Objects.defineProperty(entry, "node", {
		__proto__: null,
		configurable: true,
		enumerable: true,
		get: () => {
			const held = WeakRefMethods.deref(hold.ref);
			return held === undefined ? null : resolveWrapper(held);
		},
		set: (value) => {
			Objects.defineProperty(entry, "node", { __proto__: null, configurable: true, enumerable: true, writable: true, value });
		}
	});
	Objects.defineProperty(entry, "value", {
		__proto__: null,
		configurable: true,
		enumerable: true,
		get: () => WeakRefMethods.deref(hold.ref) ?? hold.plain,
		set: (value) => {
			WeakMapMethods.delete(WEAK_HOLDS, entry);
			Objects.defineProperty(entry, "value", { __proto__: null, configurable: true, enumerable: true, writable: true, value });
		}
	});
}

/**
 * Record the node an entry brought on the entry, held no more strongly than the tree holds it: it answers while anything else
 * holds the node, so a reload or a removal that lets a tree go lets it be collected whatever the record says.
 * @param {object} entry - The entry.
 * @param {object|Function} node - The node.
 * @returns {void}
 * @private
 */
function holdNode(entry, node) {
	if (WeakMapMethods.has(WEAK_HOLDS, entry)) return;
	const ref = new WeakRef(node);
	Objects.defineProperty(entry, "node", {
		__proto__: null,
		configurable: true,
		enumerable: true,
		get: () => resolveWrapper(WeakRefMethods.deref(ref) ?? null),
		set: (value) => {
			Objects.defineProperty(entry, "node", { __proto__: null, configurable: true, enumerable: true, writable: true, value });
		}
	});
}

/**
 * The fields of an entry's value as the entry holds it, for a snapshot to restore: the weak hold when the entry has one,
 * so the snapshot holds the node no more strongly than the entry did, else the value itself.
 * @param {object} entry - The entry.
 * @returns {{value: *, weakHold: ({ref: WeakRef<object>, plain: *}|null)}} The value fields.
 * @private
 */
function valueFields(entry) {
	const weakHold = WeakMapMethods.get(WEAK_HOLDS, entry) ?? null;
	return weakHold ? { value: undefined, weakHold } : { value: entry.value, weakHold: null };
}

/**
 * Set an entry's value from {@link valueFields}: the weak hold again when it had one, else the value.
 * @param {object} entry - The entry.
 * @param {{value: *, weakHold?: ({ref: WeakRef<object>, plain: *}|null)}} fields - The value fields.
 * @returns {void}
 * @private
 */
function restoreValue(entry, fields) {
	if (fields.weakHold) holdByRef(entry, fields.weakHold);
	else entry.value = fields.value;
}

/**
 * Own enumerable string keys of `value` whose descriptor is a plain data property — an accessor is
 * skipped so indexing a module's exports never runs user getter code.
 * @param {object|Function} value - Value whose keys to list.
 * @returns {string[]} Data-property keys.
 * @private
 */
function ownDataKeys(value) {
	const keys = [];
	for (let ofIndex = 0, ofList = Reflect.ownKeys(value); ofIndex < ofList.length; ofIndex++) {
		const key = ofList[ofIndex];
		if (typeof key !== "string") continue;
		try {
			const descriptor = Objects.getOwnPropertyDescriptor(value, key);
			if (descriptor && descriptor.enumerable && "value" in descriptor) listPush(keys, key);
		} catch {
			// A namespace binding still in its temporal dead zone throws on inspection — skip it.
		}
	}
	return keys;
}

/**
 * Enumerable own string keys of a module namespace, tolerating a binding still in its temporal dead
 * zone (inspecting one throws during a circular import).
 * @param {object} mod - Module namespace.
 * @returns {string[]} Binding names.
 * @private
 */
function namespaceKeys(mod) {
	const keys = [];
	for (let ofIndex = 0, ofList = Reflect.ownKeys(mod); ofIndex < ofList.length; ofIndex++) {
		const key = ofList[ofIndex];
		if (typeof key !== "string") continue;
		try {
			if (Objects.getOwnPropertyDescriptor(mod, key)?.enumerable) listPush(keys, key);
		} catch {
			// Temporal-dead-zone binding — skip it.
		}
	}
	return keys;
}

/**
 * Read one module-namespace binding, tolerating a binding still in its temporal dead zone.
 * @param {object} mod - Module namespace.
 * @param {string} key - Binding name.
 * @returns {*} The bound value, or `undefined` when unreadable.
 * @private
 */
function readBinding(mod, key) {
	try {
		return mod[key];
	} catch {
		return undefined;
	}
}

/**
 * Read an own data property without invoking a getter, tolerating a binding still in its temporal
 * dead zone (a module namespace read during a circular import throws on access).
 * @param {object|Function} value - Object to read from.
 * @param {string} key - Property key.
 * @returns {*} The property value, or `undefined` when unreadable or an accessor.
 * @private
 */
function readOwnData(value, key) {
	try {
		const descriptor = Objects.getOwnPropertyDescriptor(value, key);
		return descriptor && "value" in descriptor ? descriptor.value : undefined;
	} catch {
		return undefined;
	}
}

/**
 * Whether `value` is, or is a node fronting, a Proxy the module made (not one of slothlet's own nodes).
 * @param {*} value - A member the bookkeeping walk reached.
 * @returns {boolean} True when the value's members are a user Proxy's to answer.
 * @internal
 *
 * @description
 * Object Proxies only: a Proxy over a function is not marked, matching the walks, which never record a callable
 * node's members below it either — a module merged onto a callable user Proxy answers its members as before.
 */
function frontsUserProxy(value) {
	const wrapper = resolveWrapper(value);
	let fronted = wrapper ? wrapper.____slothletInternal?.impl : value;
	if (isCompositionLayer(fronted)) fronted = layerUnderlying(fronted);
	return fronted !== null && typeof fronted === "object" && util.types.isProxy(fronted) && !resolveWrapper(fronted);
}

/**
 * Read `proxy[key]` for a bookkeeping walk without starting a lazy child's materialization (#462).
 *
 * @param {object} proxy - The wrapper proxy being walked.
 * @param {object} inner - The wrapper behind it (from `resolveWrapper`).
 * @param {string} key - Child key.
 * @returns {*} Exactly what `proxy[key]` returns, or `undefined` for a getter, which the walk does not run.
 * @internal
 *
 * @description
 * The proxy's get trap is the authoritative read: it builds child wrappers from the impl, unwraps
 * primitive leaves, and so on, so the walk reads through it. The one exception is a child that is
 * itself an unmaterialized lazy wrapper: for that child the trap returns the same stored proxy
 * unchanged, and its only other effect is to start a fire-and-forget `___materialize()`. That child
 * is read from the wrapper directly, so observing the tree never loads it.
 */
function readWithoutMaterializing(proxy, inner, key) {
	let stored;
	const own = Objects.getOwnPropertyDescriptor(inner, key);
	// A member that is a getter is read only when the program reads it, as in plain JavaScript; running
	// it here would run user code at load, and a getter that throws would fail the load.
	if (own && typeof own.get === "function") return undefined;
	if (own) {
		stored = inner[key];
	} else {
		const impl = inner.____slothletInternal?.impl;
		if (impl !== null && (typeof impl === "object" || typeof impl === "function")) {
			// The same holds for a getter the module's value owns (#585 review).
			if (typeof Objects.getOwnPropertyDescriptor(impl, key)?.get === "function") return undefined;
			stored = impl[key];
		}
	}
	const child = resolveWrapper(stored);
	if (child && child.____slothletInternal.mode === "lazy" && !child.____slothletInternal.state.materialized) {
		return stored;
	}
	return proxy[key];
}

/**
 * The segments of a container: an array is taken as it is, a path string is split at its dots (and at no escaped one).
 * @param {string|string[]} container - A container's api path, or its segments.
 * @returns {string[]} The segments; none for the root.
 * @private
 */
function containerSegments(container) {
	if (Arrays.isArray(container)) return container;
	if (container === "") return [];
	if (!StringMethods.includes(container, "\\")) return segmentsOf(container);
	const out = [];
	let current = "";
	for (let index = 0; index < container.length; index++) {
		const char = container[index];
		if (char === "\\" && index + 1 < container.length) current += container[++index];
		else if (char === ".") {
			listPush(out, current);
			current = "";
		} else current += char;
	}
	listPush(out, current);
	return out;
}

/**
 * Add a segment to a container's key, escaping the dots and backslashes in it so a segment that holds a dot stays one
 * segment.
 * @param {string} segment - The segment.
 * @param {string} [upTo=""] - The container's key so far.
 * @returns {string} The key with the segment added.
 * @private
 */
function escapeSegment(segment, upTo = "") {
	const escaped =
		StringMethods.includes(segment, ".") || StringMethods.includes(segment, "\\") ? regExpReplace(/[\\.]/g, segment, "\\$&") : segment;
	return upTo === "" ? escaped : `${upTo}.${escaped}`;
}

/**
 * The key a container is kept under in the write table: its segments joined with the dots inside them escaped, so
 * `api["box.h"]` and `api.box.h` are two containers. A path without such a dot reads as it is written.
 * @param {string|string[]} container - A container's api path, or its segments.
 * @returns {string} The key.
 * @private
 */
function containerKey(container) {
	if (!Arrays.isArray(container)) return container;
	let key = "";
	for (let index = 0; index < container.length; index++) key = escapeSegment(container[index], key);
	return key;
}

/**
 * Whether a value can be a node of the api: an object or a function.
 * @param {*} value - The value.
 * @returns {boolean} True for an object or a function.
 * @private
 */
function isNodeValue(value) {
	return value !== null && (typeof value === "object" || typeof value === "function");
}

/**
 * Whether a write's descriptor can change what a container below its key holds: it stores an object or a function.
 * @param {PropertyDescriptor} descriptor - The descriptor as defined.
 * @returns {boolean} True for a node or a function.
 * @private
 */
function writeShapes(descriptor) {
	if (!("value" in descriptor)) return false;
	return isNodeValue(descriptor.value);
}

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
	static slothletProperty = "ownership";

	/**
	 * Create an OwnershipManager instance.
	 * @param {object} slothlet - Slothlet class instance.
	 */
	constructor(slothlet) {
		super(slothlet);
		/** @type {Map<string, Set<string>>} */
		this.moduleToPath = new Map(); // moduleID → Set<apiPath>
		/** @type {Map<string, Array<object>>} */
		this.pathToModule = new Map(); // apiPath → Array<{moduleID, source, timestamp, value}>
		this._unregisteredModules = new Set(); // moduleIDs that have been explicitly unregistered
		this.moduleEndpoints = new Map(); // moduleID → mount endpoint (e.g. ".", "lib.config")
		/** @type {Map<string, Set<string>>} */
		this.moduleMounts = new Map(); // moduleID → every live mount endpoint (a host may mount one id at several paths, #625)
		// moduleID → Map<endpoint, "replace"|"merge-replace"> — the winning collision mode each of the
		// module's api.add() calls placed its content under (#524). See setPlacementMode().
		/** @type {Map<string, Map<string, string>>} */
		this.placementModes = new Map();
		// filePath → { values: WeakMap<value, exportPath>, members: WeakMap<value, {key: exportPath}> } —
		// where each value a loaded file exported sits inside that file's module namespace (#484).
		this.exportIndex = new Map();
		// clone → the value it was cloned from, so an origin lookup sees through an eager-mode clone.
		this.cloneSources = new WeakMap();
		// The place in the order: one counter for the instance. The base load is 0; each add and each write takes the next.
		this._seq = 1;
		// moduleID → Map<mount, { seq, mode }>: the place each of the module's adds took, and the mode it really used.
		/** @type {Map<string, Map<string, {seq: number, mode: string}>>} */
		this.moduleAdds = new Map();
		// api path → Set<child api path>: the members recorded under a path, so they are found without scanning every path.
		/** @type {Map<string, Set<string>>} */
		this.children = new Map();
		// container api path → Map<key, write layer[]>: what code assigned, defined or deleted on a node, in the order it did.
		/** @type {Map<string, Map<string|symbol, object[]>>} */
		this.writes = new Map();
		// container → the layer whose value the container holds now, worked out once and kept until a layer changes the answer.
		/** @type {Map<string, object|null>} */
		this._holders = new Map();
		// The order of the members within one add: each entry takes the next number when it is registered.
		/** @type {number} */
		this._n = 0;
	}

	/**
	 * Forget the holders worked out so far: a layer changed what a container may hold.
	 * @returns {void}
	 * @private
	 */
	_touch() {
		if (this._holders.size > 0) MapMethods.clear(this._holders);
	}

	/**
	 * Take the next place in the order.
	 * @returns {number} A number no layer has had on this instance.
	 * @public
	 *
	 * @example
	 * const seq = ownership.nextSeq();
	 */
	nextSeq() {
		return this._seq++;
	}

	/**
	 * Record the place an `api.add()` takes, before it builds, so every entry the add registers carries it.
	 * @param {string} moduleID - The module the add mounts.
	 * @param {string} mount - The add's mount path (`""` for the root).
	 * @param {string} mode - The collision mode the add really uses.
	 * @returns {{mark: {seq: number, mode: string}, previous: {seq: number, mode: string}|null, fresh: boolean}} The place the add has, and
	 *   what the module had at this mount before, to give back with {@link OwnershipManager#restoreAdd} if the add is abandoned.
	 * @public
	 *
	 * @description
	 * A module added again at the same mount keeps its place under a merging mode and takes a new one under a replacing mode.
	 *
	 * @example
	 * const { mark } = ownership.beginAdd("tools", "util", "replace");
	 */
	beginAdd(moduleID, mount, mode, folder = null) {
		let marks = MapMethods.get(this.moduleAdds, moduleID);
		if (!marks) {
			marks = new Map();
			MapMethods.set(this.moduleAdds, moduleID, marks);
		}
		const previous = MapMethods.get(marks, mount) ?? null;
		const replacing = mode === "replace" || mode === "merge-replace";
		const mark = previous && !replacing ? previous : { seq: this.nextSeq(), mode: replacing ? mode : "merge", folder };
		// Open while the add places its members.
		mark.open = true;
		MapMethods.set(marks, mount, mark);
		return { mark, previous, fresh: previous === null };
	}

	/**
	 * The add that took `mark` has placed its members: what registers under the module later is placed by where it hangs.
	 * @param {{open?: boolean}} mark - The mark {@link OwnershipManager#beginAdd} returned.
	 * @returns {void}
	 * @public
	 */
	endAdd(mark) {
		mark.open = false;
	}

	/**
	 * Give back the place a module had at a mount before {@link OwnershipManager#beginAdd}.
	 * @param {string} moduleID - The module.
	 * @param {string} mount - The mount path.
	 * @param {{seq: number, mode: string}|null} previous - What `beginAdd` returned as `previous`.
	 * @returns {void}
	 * @public
	 */
	restoreAdd(moduleID, mount, previous) {
		this._touch();
		const marks = MapMethods.get(this.moduleAdds, moduleID);
		if (!marks) return;
		const mark = MapMethods.get(marks, mount);
		if (previous) {
			previous.open = false;
			MapMethods.set(marks, mount, previous);
		} else {
			MapMethods.delete(marks, mount);
			// A place the abandoned add took itself: what it recorded under it goes with it.
			if (mark) this.dropAdd(mark.seq);
		}
		if (MapMethods.get(this.moduleAdds, moduleID) === marks && MapMethods.size(marks) === 0) MapMethods.delete(this.moduleAdds, moduleID);
	}

	/**
	 * The place and mode of the add that is building at `apiPath` for `moduleID`, to be carried to the registration of what the
	 * add's build made, which a lazy node makes after the add ends.
	 * @param {string} moduleID - The module being added.
	 * @param {string} apiPath - The path of the node being built.
	 * @returns {{seq: number, mode: string, mount: string}|null} The open add's mark, or null when no add of the module is open there.
	 * @public
	 */
	openMarkFor(moduleID, apiPath) {
		const marks = MapMethods.get(this.moduleAdds, moduleID);
		if (!marks) return null;
		let found = null;
		for (const ofEntry of mapEntries(marks)) {
			const mount = ofEntry[0];
			const covers = mount === "" || apiPath === mount || StringMethods.startsWith(apiPath, `${mount}.`);
			if (covers && ofEntry[1].open === true && (found === null || mount.length > found.mount.length)) {
				found = { seq: ofEntry[1].seq, mode: ofEntry[1].mode, mount };
			}
		}
		return found;
	}

	/**
	 * The mark of the add whose build made what a registration is for, when no earlier add of the module brought the same file.
	 * @param {string} moduleID - The registering module.
	 * @param {{seq: number, mode: string, mount: string}|null} addMark - The mark the node was built under, if it carries one.
	 * @param {string|null} filePath - The file the registration is for.
	 * @returns {{seq: number, mode: string, mount: string}|null} The mark, or null to place the entry by the module's first add.
	 * @private
	 */
	#addMarkFor(moduleID, addMark, filePath) {
		if (addMark === null || addMark === undefined) return null;
		const marks = MapMethods.get(this.moduleAdds, moduleID);
		if (marks && typeof filePath === "string") {
			for (const ofEntry of mapEntries(marks)) {
				const folder = ofEntry[1].folder;
				if (ofEntry[1].seq < addMark.seq && typeof folder === "string" && StringMethods.startsWith(filePath, `${folder}/`)) return null;
			}
		}
		return addMark;
	}

	/**
	 * The place an entry registered for `moduleID` at `apiPath` takes: the base load's, the add's that mounts the path, or a
	 * place of its own for a registration no add announced.
	 * @param {string} moduleID - The registering module.
	 * @param {string} apiPath - The path registered.
	 * @param {string} collisionMode - The collision mode the registration carries.
	 * @returns {{seq: number, mode: string, mount: string}} The place, the mode and the mount.
	 * @private
	 */
	#markFor(moduleID, apiPath, collisionMode, source = "core") {
		if (moduleID === this.slothlet?.baseModuleID) return { seq: 0, mode: "base", mount: "" };
		let marks = MapMethods.get(this.moduleAdds, moduleID);
		let match = null;
		let matchLength = -1;
		let building = null;
		let buildingLength = -1;
		if (marks) {
			for (const ofEntry of mapEntries(marks)) {
				const mount = ofEntry[0];
				const covers = mount === "" || apiPath === mount || StringMethods.startsWith(apiPath, `${mount}.`);
				if (!covers) continue;
				if (mount.length > matchLength) {
					match = { seq: ofEntry[1].seq, mode: ofEntry[1].mode, mount };
					matchLength = mount.length;
				}
				if (ofEntry[1].open === true && mount.length > buildingLength) {
					building = { seq: ofEntry[1].seq, mode: ofEntry[1].mode, mount };
					buildingLength = mount.length;
				}
			}
		}
		// The module's earliest add that covers the path. Eager placement is first come: a module added again over what it already
		// holds keeps its place, so a member a lazy node registers later, or a deeper mount registers first, is placed the same.
		let first = match;
		if (marks) {
			for (const ofEntry of mapEntries(marks)) {
				const mount = ofEntry[0];
				const covers = mount === "" || apiPath === mount || StringMethods.startsWith(apiPath, `${mount}.`);
				if (covers && (first === null || ofEntry[1].seq < first.seq)) first = { seq: ofEntry[1].seq, mode: ofEntry[1].mode, mount };
			}
		}
		// What an add is placing now is that add's, when it replaces; one that merges leaves the earlier place.
		if (building && (building.mode === "replace" || building.mode === "merge-replace" || first === null)) return building;
		if (first !== null) return first;
		// A member module code created takes no place of its own in the order: it has no add, and its write layer stands for it.
		if (source === "created") return { seq: this.nextSeq(), mode: "merge", mount: apiPath };
		// A registration no add announced (a host's member, a test): its own place, shared by the module's later ones.
		const mode = collisionMode === "replace" || collisionMode === "merge-replace" ? collisionMode : "merge";
		if (!marks) {
			marks = new Map();
			MapMethods.set(this.moduleAdds, moduleID, marks);
		}
		const mark = { seq: this.nextSeq(), mode };
		MapMethods.set(marks, "", mark);
		return { seq: mark.seq, mode, mount: "" };
	}

	/**
	 * The path one level above `apiPath`.
	 * @param {string} apiPath - A non-root api path.
	 * @returns {string} Its parent; `""` for a top-level path.
	 * @private
	 */
	#parentOf(apiPath) {
		const at = StringMethods.lastIndexOf(apiPath, ".");
		return at === -1 ? "" : StringMethods.slice(apiPath, 0, at);
	}

	/**
	 * Record `apiPath` and each path above it in the children index.
	 * @param {string} apiPath - A path that now has an entry.
	 * @returns {void}
	 * @private
	 */
	#linkPath(apiPath) {
		let child = apiPath;
		while (child !== "") {
			const parent = this.#parentOf(child);
			let members = MapMethods.get(this.children, parent);
			if (!members) {
				members = new Set();
				MapMethods.set(this.children, parent, members);
			}
			if (SetMethods.has(members, child)) return;
			SetMethods.add(members, child);
			child = parent;
		}
	}

	/**
	 * Take `apiPath` out of the children index once nothing is recorded at it or under it, and the paths above it that hold
	 * nothing else.
	 * @param {string} apiPath - A path that lost its entries.
	 * @returns {void}
	 * @private
	 */
	#unlinkPath(apiPath) {
		let child = apiPath;
		while (child !== "") {
			if (MapMethods.has(this.pathToModule, child) || (MapMethods.get(this.children, child)?.size ?? 0) > 0) return;
			MapMethods.delete(this.children, child);
			const parent = this.#parentOf(child);
			const members = MapMethods.get(this.children, parent);
			if (members) {
				SetMethods.delete(members, child);
				if (SetMethods.size(members) === 0) MapMethods.delete(this.children, parent);
			}
			child = parent;
		}
	}

	/**
	 * The paths recorded directly under `apiPath`, found through the index.
	 * @param {string} apiPath - The parent path; `""` for the root.
	 * @returns {string[]} The child paths.
	 * @public
	 *
	 * @example
	 * ownership.childPaths("math"); // ["math.add", "math.sub"]
	 */
	childPaths(apiPath) {
		return setToArray(MapMethods.get(this.children, apiPath));
	}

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
	indexModuleExports(filePath, mod) {
		if (typeof filePath !== "string" || !filePath || !isIndexable(mod)) return;
		// Merge into an existing entry rather than replace it: the same file loaded again (a reload, or
		// a second mount of it) yields new value identities, while wrappers from an earlier load may
		// still be looked up against the earlier ones.
		const isCommonJS = StringMethods.endsWith(filePath, ".cjs") || Objects.hasOwn(mod, "module.exports");
		let entry = MapMethods.get(this.exportIndex, filePath);
		if (!entry) {
			entry = { values: new WeakMap(), members: new WeakMap(), keys: new Map(), commonJS: isCommonJS };
			MapMethods.set(this.exportIndex, filePath, entry);
		}
		// Top-level keys by NAME, with the value each held, for a value that has no identity to look up (a
		// primitive — objects and functions resolve through the WeakMaps above, so they are not held here).
		// The latest load of the file wins (a reload can change a primitive's value); within one load a named
		// binding is recorded before, and wins over, a default-object member of the same name.
		const keysThisLoad = new Set();
		const setKey = (key, value, exportPath) => {
			if (isIndexable(value) || SetMethods.has(keysThisLoad, key)) return;
			SetMethods.add(keysThisLoad, key);
			MapMethods.set(entry.keys, key, { value, exportPath });
		};
		const setPath = (value, exportPath) => {
			if (isIndexable(value) && !WeakMapMethods.has(entry.values, value)) WeakMapMethods.set(entry.values, value, exportPath);
		};
		// The namespace's own bindings are read through `[[Get]]`: a real ESM namespace exposes them as
		// data properties, but a loader-provided namespace (a test runner's module runner, a custom
		// `config.import`) may expose each binding as an accessor. Members BELOW the namespace are read
		// as plain data only, so indexing never runs a module's own getter code.
		const namedKeys = isCommonJS ? [] : filterList(namespaceKeys(mod), (key) => key !== "default" && key !== "module.exports");
		for (let ofIndex = 0, ofList = namedKeys; ofIndex < ofList.length; ofIndex++) {
			const key = ofList[ofIndex];
			const value = readBinding(mod, key);
			setPath(value, [key]);
			setKey(key, value, [key]);
		}
		const defaultValue = readBinding(mod, "default");
		setPath(defaultValue, ["default"]);
		if (isIndexable(defaultValue)) {
			for (let ofIndex = 0, ofList = ownDataKeys(defaultValue); ofIndex < ofList.length; ofIndex++) {
				const key = ofList[ofIndex];
				const value = readOwnData(defaultValue, key);
				setPath(value, ["default", key]);
				setKey(key, value, ["default", key]);
			}
		}
		for (let ofIndex = 0, ofList = namedKeys; ofIndex < ofList.length; ofIndex++) {
			const key = ofList[ofIndex];
			const value = readBinding(mod, key);
			if (!isIndexable(value)) continue;
			for (let ofIndex = 0, ofList = ownDataKeys(value); ofIndex < ofList.length; ofIndex++) {
				const member = ofList[ofIndex];
				setPath(readOwnData(value, member), [key, member]);
			}
		}
	}

	/**
	 * Whether `filePath` was loaded as a CommonJS module (its exports are `module.exports`) (#484).
	 * @param {string} filePath - Absolute path of a loaded file.
	 * @returns {boolean} True for a CommonJS module; false for ES modules and files never indexed.
	 * @public
	 *
	 * @example
	 * ownership.isCommonJSModule("/abs/api/text.cjs"); // true
	 */
	isCommonJSModule(filePath) {
		return MapMethods.get(this.exportIndex, filePath)?.commonJS === true;
	}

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
	recordComposedContent(filePath, content, members, self = null) {
		if (typeof filePath !== "string" || !isIndexable(content)) return;
		const entry = MapMethods.get(this.exportIndex, filePath);
		if (!entry) return;
		if (self && !WeakMapMethods.has(entry.values, content)) WeakMapMethods.set(entry.values, content, self);
		if (members && Objects.keys(members).length > 0) {
			WeakMapMethods.set(entry.members, content, { ...(WeakMapMethods.get(entry.members, content) || {}), ...members });
		}
	}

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
	noteClone(clone, original) {
		if (clone !== original && isIndexable(clone) && isIndexable(original)) WeakMapMethods.set(this.cloneSources, clone, original);
	}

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
	resolveExportPath(filePath, value) {
		const found = this.#lookupIndexed(filePath, value, "values");
		return found ? copyList(found) : null;
	}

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
	resolveExportPathByKey(filePath, key, value) {
		if (typeof filePath !== "string") return null;
		const found =
			MapMethods.get(this.exportIndex, filePath) == null ? undefined : MapMethods.get(MapMethods.get(this.exportIndex, filePath).keys, key);
		return found && Objects.is(found.value, value) ? copyList(found.exportPath) : null;
	}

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
	resolveMemberExportPaths(filePath, value) {
		return this.#lookupIndexed(filePath, value, "members") ?? null;
	}

	/**
	 * Shared lookup for {@link OwnershipManager#resolveExportPath} / {@link OwnershipManager#resolveMemberExportPaths}.
	 * @param {string|null} filePath - File the value came from.
	 * @param {*} value - Value to look up; clone links, composition layers and copies are followed back to the original.
	 * @param {"values"|"members"} table - Which index table to read.
	 * @returns {*} The indexed entry, or `undefined`.
	 * @private
	 */
	#lookupIndexed(filePath, value, table) {
		if (typeof filePath !== "string") return undefined;
		const entry = MapMethods.get(this.exportIndex, filePath);
		if (!entry) return undefined;
		let current = value;
		const seen = new Set();
		while (isIndexable(current) && !SetMethods.has(seen, current)) {
			// `table` is "values" or "members": both WeakMaps.
			const found = WeakMapMethods.get(entry[table], current);
			if (found) return found;
			SetMethods.add(seen, current);
			// A node's impl can be the build's version of the export rather than the export: a clone, a composition layer
			// over it (a callable folder's function with the folder's members added, #1090), or a copy of it.
			current =
				WeakMapMethods.get(this.cloneSources, current) ?? (isCompositionLayer(current) ? layerUnderlying(current) : copySourceOf(current));
		}
		return undefined;
	}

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
	getOrigin(apiPath) {
		const owner = this.getCurrentOwner(apiPath);
		if (!owner) return null;
		return {
			moduleID: owner.moduleID,
			filePath: owner.filePath ?? null,
			exportPath: owner.exportPath ? copyList(owner.exportPath) : null,
			members: owner.memberExportPaths ?? null
		};
	}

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
	refreshOrigin(moduleID, apiPath, origin) {
		const entry =
			MapMethods.get(this.pathToModule, apiPath) == null
				? undefined
				: ArrayMethods.find(MapMethods.get(this.pathToModule, apiPath), (candidate) => candidate.moduleID === moduleID);
		if (!entry || !origin?.exportPath) return;
		if (origin.filePath) entry.filePath = origin.filePath;
		entry.exportPath = origin.exportPath;
		entry.memberExportPaths = origin.memberExportPaths ?? null;
	}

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
	pinLiveEntries(apiPath, wrapper, impl, resolve) {
		this._touch();
		for (let ofIndex = 0, ofList = MapMethods.get(this.pathToModule, apiPath) ?? []; ofIndex < ofList.length; ofIndex++) {
			const entry = ofList[ofIndex];
			if (resolve(entry.value) === wrapper) {
				entry.value = impl;
				// The recorded value is the impl the wrapper held, so the Proxy mark follows it (#1627), as it follows
				// every value overwrite in register() and restoreEntry().
				entry.frontsUserProxy = impl !== null && typeof impl === "object" && frontsUserProxy(impl);
			}
		}
	}

	/**
	 * Stop a module's entries below a path from holding their nodes: a reload that resets a lazy folder without loading it
	 * parks the nodes below it, which are released when nothing else holds them, and the folder's next load records what
	 * it builds then. Until then an entry answers the node while anything holds it, as it did before the reset (a
	 * rollback restores it, its kind reads as the node's), and the plain value the node held once the node is gone.
	 * Writing the entry's value sets it as before.
	 * @param {string} apiPath - The folder's path; its own entries stay as they are.
	 * @param {string} moduleID - The module whose entries are changed.
	 * @returns {void}
	 * @public
	 *
	 * @example
	 * ownership.unpinBelow("ns", moduleID);
	 */
	unpinBelow(apiPath, moduleID) {
		this._touch();
		const prefix = `${apiPath}.`;
		for (const ofEntry of mapEntries(this.pathToModule)) {
			if (!StringMethods.startsWith(ofEntry[0], prefix)) continue;
			const stack = ofEntry[1];
			for (let ofIndex = 0; ofIndex < stack.length; ofIndex++) {
				const entry = stack[ofIndex];
				if (entry.moduleID !== moduleID) continue;
				const node = entry.value;
				const wrapper = resolveWrapper(node);
				if (wrapper) holdWeakly(entry, node, wrapper.____slothletInternal.impl);
			}
		}
	}

	/**
	 * Give an entry registered from another the weak hold the other has (see {@link OwnershipManager#unpinBelow}), so the
	 * copy holds the node no more strongly than the entry it was made from. An entry whose value the registration did
	 * not set to that entry's answer is left as it is.
	 * @param {object} fromEntry - The entry the registration was made from.
	 * @param {object|null} toEntry - The entry the registration left, or null when it left none.
	 * @returns {void}
	 * @public
	 *
	 * @example
	 * ownership.keepHold(entry, ownership.register({ moduleID, apiPath, value: entry.value, source }));
	 */
	keepHold(fromEntry, toEntry) {
		this._touch();
		const weakHold = WeakMapMethods.get(WEAK_HOLDS, fromEntry);
		if (!weakHold || !toEntry || toEntry === fromEntry) return;
		const descriptor = Objects.getOwnPropertyDescriptor(toEntry, "value");
		if (!descriptor || !("value" in descriptor) || descriptor.value !== fromEntry.value) return;
		holdByRef(toEntry, weakHold);
	}

	/**
	 * Record a module's mount endpoint (the apiPath it was loaded/added at).
	 * This is the module's ownership root — the subtree it is allowed to write
	 * to via `self.X = …`. Base modules use `"."`.
	 * @param {string} moduleID - Module identifier.
	 * @param {string} endpoint - Mount endpoint (`"."` for base modules).
	 * @returns {void}
	 * @public
	 */
	setModuleEndpoint(moduleID, endpoint) {
		// Callers (addApiComponent, base load) always pass a real string moduleID;
		// the type guard is defensive against a malformed/absent ID.
		/* v8 ignore else */
		if (typeof moduleID === "string" && moduleID) {
			MapMethods.set(this.moduleEndpoints, moduleID, endpoint);
			let mounts = MapMethods.get(this.moduleMounts, moduleID);
			if (!mounts) {
				mounts = new Set();
				MapMethods.set(this.moduleMounts, moduleID, mounts);
			}
			SetMethods.add(mounts, endpoint);
		}
	}

	/**
	 * Every live mount endpoint of a module (#625): one id may be mounted at several paths.
	 * @param {string} moduleID - Module identifier.
	 * @returns {string[]} The endpoints; empty when the module is not mounted.
	 * @public
	 */
	getModuleMounts(moduleID) {
		return setToArray(MapMethods.get(this.moduleMounts, moduleID));
	}

	/**
	 * Forget one mount endpoint of a module (#625). When another mount remains and the recorded endpoint was this
	 * one, the recorded endpoint becomes a remaining mount.
	 * @param {string} moduleID - Module identifier.
	 * @param {string} endpoint - The mount endpoint removed.
	 * @returns {number} How many mounts the module has left.
	 * @public
	 */
	releaseMount(moduleID, endpoint) {
		const mounts = MapMethods.get(this.moduleMounts, moduleID);
		if (!mounts) return 0;
		SetMethods.delete(mounts, endpoint);
		if (SetMethods.size(mounts) === 0) {
			MapMethods.delete(this.moduleMounts, moduleID);
			return 0;
		}
		if (MapMethods.get(this.moduleEndpoints, moduleID) === endpoint)
			MapMethods.set(this.moduleEndpoints, moduleID, ArrayMethods.at(setToArray(mounts), -1));
		return SetMethods.size(mounts);
	}

	/**
	 * Look up a module's mount endpoint.
	 * @param {string} moduleID - Module identifier.
	 * @returns {string|undefined} The mount endpoint, or undefined if unknown.
	 * @public
	 */
	getModuleEndpoint(moduleID) {
		return MapMethods.get(this.moduleEndpoints, moduleID);
	}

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
	setPlacementMode(moduleID, endpoint, collisionMode) {
		const modes = MapMethods.get(this.placementModes, moduleID);
		const previous = (modes == null ? undefined : MapMethods.get(modes, endpoint)) ?? null;
		if (collisionMode === "replace" || collisionMode === "merge-replace") {
			if (modes) MapMethods.set(modes, endpoint, collisionMode);
			else MapMethods.set(this.placementModes, moduleID, mapFrom([[endpoint, collisionMode]]));
		} else if (modes) {
			MapMethods.delete(modes, endpoint);
			if (MapMethods.size(modes) === 0) MapMethods.delete(this.placementModes, moduleID);
		}
		return previous;
	}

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
	getPlacementMode(moduleID, apiPath) {
		const modes = MapMethods.get(this.placementModes, moduleID);
		if (!modes || typeof apiPath !== "string") return null;
		let match = null;
		let matchLength = -1;
		for (const ofEntry of mapEntries(modes)) {
			const endpoint = ofEntry[0],
				mode = ofEntry[1];
			const covers = endpoint === "" || apiPath === endpoint || StringMethods.startsWith(apiPath, `${endpoint}.`);
			if (covers && endpoint.length > matchLength) {
				match = mode;
				matchLength = endpoint.length;
			}
		}
		return match;
	}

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
	 * @returns {Object|null} Registration entry or null if skipped
	 * @public
	 */
	register(options) {
		const entry = this.#registerEntry(options);
		this._touch();
		if (entry) {
			// Where the member stands among the others of its add, and the module's own node at this path: kept on the entry,
			// so the node is known whether the key holds it now or another module's value hid it.
			const node = resolveWrapper(options.node ?? options.value);
			if (node !== null && (entry.node === null || entry.node.____slothletInternal.invalid === true)) holdNode(entry, node);
		}
		return entry;
	}

	/**
	 * Register an entry (see {@link OwnershipManager#register}).
	 * @param {object} options - The options `register` takes.
	 * @returns {Object|null} Registration entry or null if skipped
	 * @private
	 */
	#registerEntry({
		moduleID,
		apiPath,
		value,
		source = "core",
		collisionMode = "error",
		filePath = null,
		exportPath = null,
		memberExportPaths = null,
		addMark = null
	}) {
		// Validate inputs
		if (!moduleID || typeof moduleID !== "string") {
			throw new this.SlothletError("OWNERSHIP_MODULE_ID_INVALID", { module: moduleID });
		}
		// Allow empty string for root-level registrations
		if (apiPath !== "" && (!apiPath || typeof apiPath !== "string")) {
			throw new this.SlothletError("OWNERSHIP_API_PATH_INVALID", { path: segmentsOf(apiPath) });
		}

		// Guard: reject registration for modules that have been explicitly unregistered.
		// This prevents stale ownership entries from being re-created when async lazy
		// materialization completes after a module has already been removed via api.remove().
		if (SetMethods.has(this._unregisteredModules, moduleID)) {
			return null;
		}

		// Check for conflicts
		const currentOwner = this.getCurrentOwner(apiPath);
		if (currentOwner && currentOwner.moduleID !== moduleID) {
			// Handle conflict based on collision mode
			if (collisionMode === "merge" || collisionMode === "replace" || collisionMode === "merge-replace") {
				// Allow registration - will merge or replace
			} else if (collisionMode === "skip") {
				// Skip registration silently
				return null;
			} else if (collisionMode === "warn") {
				// Skip registration but emit warning (printed unless the instance is silent)
				new this.SlothletWarning("WARNING_OWNERSHIP_CONFLICT", {
					path: segmentsOf(apiPath),
					owner: currentOwner.moduleID,
					incoming: moduleID
				});
				return null;
			} else {
				// error mode - throw
				throw new this.SlothletError("OWNERSHIP_CONFLICT", {
					path: segmentsOf(apiPath),
					owner: currentOwner.moduleID,
					incoming: moduleID
				});
			}
		}

		// Add to moduleToPath
		if (!MapMethods.has(this.moduleToPath, moduleID)) {
			MapMethods.set(this.moduleToPath, moduleID, new Set());
		}
		SetMethods.add(MapMethods.get(this.moduleToPath, moduleID), apiPath);

		// Add to pathToModule stack
		if (!MapMethods.has(this.pathToModule, apiPath)) {
			MapMethods.set(this.pathToModule, apiPath, []);
			this.#linkPath(apiPath);
		}

		// Check for duplicate registration - if this moduleID is already in the stack, don't add again
		const stack = MapMethods.get(this.pathToModule, apiPath);
		const existingEntry = ArrayMethods.find(stack, (entry) => entry.moduleID === moduleID);
		if (existingEntry) {
			// Update existing entry instead of creating duplicate
			existingEntry.source = source;
			existingEntry.timestamp = this.clock.now();
			// A module added again at this mount under a replacing mode takes the new place; under a merging mode it keeps its old one.
			const mark = this.#markFor(moduleID, apiPath, collisionMode, source);
			if ((mark.mode === "replace" || mark.mode === "merge-replace") && existingEntry.seq !== mark.seq) {
				existingEntry.seq = mark.seq;
				existingEntry.mode = mark.mode;
				existingEntry.mount = mark.mount;
			}
			// Do not downgrade a known value to `undefined`: the same path is registered more than
			// once for a leaf (a namespace/marker registration omits the value while the leaf's own
			// registration carries the callable), and under lazy the value-less one can arrive last.
			// Overwriting unconditionally erased the function value, so kindOf misclassified the leaf
			// as data and leaves() dropped it. Guard it exactly as filePath below already is.
			if (value !== undefined) {
				existingEntry.value = value;
			}
			// The origin (#484) is a (filePath, exportPath) pair: a registration from a DIFFERENT file
			// replaces both together (a stale exportPath must never pair with a new file), while a
			// same-file registration that carries no exportPath — a value-less namespace/marker touch —
			// never downgrades one already recorded, exactly like `value` above.
			if (filePath !== null && filePath !== existingEntry.filePath) {
				existingEntry.exportPath = exportPath;
				existingEntry.memberExportPaths = memberExportPaths;
			} else {
				if (exportPath !== null) existingEntry.exportPath = exportPath;
				if (memberExportPaths !== null) existingEntry.memberExportPaths = memberExportPaths;
			}
			if (filePath !== null) {
				existingEntry.filePath = filePath;
			}
			// A node fronting a module's own Proxy keeps that mark on its entry (#1627): the walks register the node
			// and nothing under it (#1525), so a write to one of the Proxy's members climbs to this path, and the climb
			// must answer only the module that contributed the Proxy — never a module merged onto the node. A
			// value-less registration (a namespace/marker touch) leaves an established mark alone, as the known
			// `value` above is left alone; any new value replaces it, so a rebuild that stops exporting the Proxy
			// clears it.
			if (value !== undefined) {
				existingEntry.frontsUserProxy = value !== null && typeof value === "object" && frontsUserProxy(value);
			}
			// A later, more-authoritative registration for the SAME (moduleID, apiPath) pair can
			// correct an earlier call's `isMergeLoss` determination. The framework's generic
			// `impl:created` listener (slothlet.mjs) registers every construction with the
			// instance's DEFAULT collision mode — it has no visibility into a per-call override
			// (e.g. `forceOverwrite`, or a `merge` override on a `replace`-default instance) — and
			// typically fires (from inside the wrapper constructor) BEFORE the caller's own,
			// correctly-collisionMode-aware registration (modes-processor.mjs) for the same pair.
			// Since only the FIRST call for a pair decides the initial flag, this duplicate call,
			// now carrying the real mode, must be able to correct it (#365, #372).
			//
			// ONLY when this duplicate call's source is REGISTRATION_SOURCE_AUTHORITATIVE — see its
			// own doc comment for the full reasoning. In short: every OTHER source that reaches this
			// branch (the generic subscriber's own duplicate re-fire, an unrelated module's merge
			// composition re-touching this module's wrapper, registerSubtree()'s confirming walk)
			// carries no real, freshly-evaluated collision decision, and trusting any of them here
			// flipped an already-correctly-decided entry into a false merge-loss the moment ANY
			// other module shared its path — regressing the ownership rollback-chain test AND (in a
			// second attempt) a routines auth1/auth2 collision test, each via a different one of
			// these unreliable sources (#372 review).
			// Scoped to the same `typeof value === "function"` leaf case the fresh-registration
			// branch below uses — a container/namespace entry is never flagged a merge loss,
			// matching that restriction.
			if (typeof existingEntry.value === "function" && source === REGISTRATION_SOURCE_AUTHORITATIVE) {
				if (collisionMode === "replace" || collisionMode === "merge-replace") {
					existingEntry.isMergeLoss = false;
					// #currentEntry() returns the LAST non-loss entry, so clearing isMergeLoss alone
					// isn't enough when a LATER module has since taken the path: replace/merge-replace
					// means this registration's write genuinely overwrote whatever was live, so it must
					// also become the most-recent entry positionally, or a later module's own (still
					// non-loss) entry keeps winning the scan even though this one is what's actually
					// live now (#372 review — A/merge-B/replace-C, then re-add B with replace: without
					// repositioning, C stays reported as current even after B's replace overwrote it).
					const idx = ArrayMethods.indexOf(stack, existingEntry);
					if (idx !== -1 && idx !== stack.length - 1) {
						listSplice(stack, idx, 1);
						listPush(stack, existingEntry);
					}
				} else if (collisionMode === "merge") {
					// A real collision only exists when some OTHER entry is CURRENTLY the non-loser
					// this one must defer to — not merely because other entries exist at all. In the
					// normal A-wins/B-loses merge stack, an authoritative re-registration of A itself
					// must stay non-loss: `stack.length > 1` (true because B is also present) wrongly
					// flagged A too, and #currentEntry() then fell back to B — ownership diverging
					// from the composed tree (#372 review).
					//
					// That OTHER entry must ALSO be function-valued — mirroring the fresh-registration
					// isMergeLoss check below. An object/namespace entry is never itself flagged a loss
					// (a container has no single "winner"), so it always reads as non-loss regardless
					// of whether it genuinely still owns the path; api-assignment.mjs's merge resolution
					// falls through to a direct replace when the existing side is a plain object and
					// the incoming side is callable, meaning a function re-registering here can be the
					// actual live winner even with an object entry sitting in the stack. Treating that
					// object entry as "the non-loser to defer to" wrongly re-flagged the function a
					// loser (#372 review, suppressed finding).
					existingEntry.isMergeLoss = ArrayMethods.some(
						stack,
						(entry) => entry !== existingEntry && !entry.isMergeLoss && typeof entry.value === "function"
					);
				}
				// skip/warn/error duplicates are defensive/rejected re-touches, not a fresh
				// collision outcome — never second-guess an already-established isMergeLoss
				// determination here.
			}
			return existingEntry;
		}

		// A genuine LEAF "merge" collision (a different module's function already owns this exact
		// path) must NOT become the new current owner: merge mode's real tree composition
		// (syncWrapper()) keeps the EXISTING function at a colliding leaf, never the incoming one —
		// unlike replace/merge-replace, where the incoming value does win. Scoped to `typeof value
		// === "function"` deliberately: a CONTAINER/namespace merge (value is an object — two
		// modules' namespaces combining their distinct children under the same path) has no single
		// "winner" to prefer — both genuinely coexist as children, so last-registered-wins is the
		// right (existing) behavior there and must be left alone. Tagged on the entry itself,
		// rather than encoded via stack position, so the determination survives an unrelated LATER
		// entry at this path being removed — #currentEntry()/getCurrentOwner() skip a flagged entry
		// regardless of where it sits in the stack (#372: a merge loser must stay suppressed even
		// after whichever module beat it is itself later removed, not resurface as an accidental
		// new "winner"). Excludes an administrative re-touch (see the duplicate branch above for
		// why) since its `collisionMode` label carries no real collision decision either.
		// Also requires the EXISTING owner's value to be a function: api-assignment.mjs's merge
		// resolution only keeps the existing side when it's actually a callable (wrapper vs wrapper,
		// or wrapper vs plain-merged-into-impl) — when the existing value is a plain object/namespace
		// and the incoming value is callable, mergeApiObjects has no way to merge a function INTO a
		// plain object and falls through to a direct replace, so the incoming registration is the
		// actual live winner despite arriving under "merge". Flagging it a loser there made
		// getCurrentOwner()/getCurrentValue() report the stale, no-longer-live object (#372 review).
		// The mirror shape of the function-vs-function case above: api-assignment.mjs's merge
		// resolution only swaps `targetApi[key]` to the incoming value when the EXISTING side is
		// non-callable and the incoming side is callable (`!existingIsCallable && valueIsCallable`).
		// When it's the other way around — the existing owner is already callable and the incoming
		// registration is a plain object/namespace — there is no matching branch to reassign the
		// slot; the generic wrapper-merge loop below it runs instead, which merges the incoming
		// object's children ONTO the existing callable wrapper and leaves that wrapper's own
		// identity (and therefore `targetApi[key]`) untouched. The incoming object is never the live
		// value in that shape, so its registration must be flagged a loss too, or `#currentEntry()`'s
		// "last non-loss wins" scan hands callers the no-longer-live namespace instead of the
		// still-live callable (#372/#373 review, suppressed finding).
		// A primitive member (an exported string or number) is a leaf like a function: merge keeps whatever
		// already sits at the key (syncWrapper adds only keys the existing namespace lacks), so an incoming value
		// loses to an existing leaf of either kind, and an incoming primitive also loses to an existing namespace.
		const isMergeLoss =
			source !== REGISTRATION_SOURCE_CONFIRM &&
			Boolean(currentOwner) &&
			currentOwner.moduleID !== moduleID &&
			collisionMode === "merge" &&
			((isLeafValue(value) && isLeafValue(currentOwner.value)) ||
				(isLeafValue(currentOwner.value) && typeof value === "object" && value !== null) ||
				(isLeafValue(value) && typeof value !== "function" && typeof currentOwner.value === "object" && currentOwner.value !== null));

		const mark = this.#addMarkFor(moduleID, addMark, filePath) ?? this.#markFor(moduleID, apiPath, collisionMode, source);
		const entry = {
			moduleID,
			source,
			timestamp: this.clock.now(),
			value,
			filePath,
			exportPath,
			memberExportPaths,
			isMergeLoss,
			// Where the add that brought this sits in the order, how it really placed, and where it was mounted.
			seq: mark.seq,
			mode: mark.mode,
			mount: mark.mount,
			// The place among the members of its add, and the module's own node at the path (set by register()).
			n: ++this._n,
			node: null
		};
		// The same mark the duplicate branch keeps current (#1627): whatever site recorded the node — the load's
		// confirming walk, the generic impl:created subscriber a lazy materialization fires, a merge — an entry whose
		// value fronts a module's own Proxy answers only that module from a deeper path's climb.
		if (value !== undefined) {
			entry.frontsUserProxy = value !== null && typeof value === "object" && frontsUserProxy(value);
		}

		listPush(stack, entry);
		return entry;
	}

	/**
	 * Find the entry a stack's readers should treat as "current": the last entry, in registration
	 * order, that isn't flagged `isMergeLoss`.
	 * @param {Array<{moduleID: string, isMergeLoss?: boolean}>} stack - A path's ownership stack.
	 * @returns {Object|undefined} The current entry, or `undefined` for an empty stack.
	 * @private
	 *
	 * @description
	 * Falls back to the literal last entry when every entry in the stack is flagged — the
	 * first-ever registration at a path is never itself a merge loss, so this only matters for a
	 * stack this invariant has somehow already broken; kept as a defensive floor so a lookup never
	 * returns nothing for a non-empty stack.
	 *
	 * An entry a cross-module `replace` took off the api ({@link OwnershipManager#shadowSubtree}) is never
	 * current: its value is not live anywhere. A stack holding only such entries has no current entry.
	 */
	#currentEntry(stack) {
		// Unreachable: every caller passes a non-empty stack — getCurrentOwner() returns early on an
		// empty/absent stack before calling here, and the removePath() call sites reach here only after
		// their own non-empty guard / the stack.length===0 delete branch. Kept as a defensive floor.
		/* v8 ignore if */
		if (!stack || stack.length === 0) return undefined;
		let fallback;
		for (let i = stack.length - 1; i >= 0; i--) {
			if (stack[i].shadowedBy) continue;
			if (!stack[i].isMergeLoss) return stack[i];
			if (fallback === undefined) fallback = stack[i];
		}
		return fallback;
	}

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
	shadowSubtree(apiPath, byModuleID) {
		this._touch();
		const prefix = `${apiPath}.`;
		for (let ofIndex = 0, ofList = mapEntriesToArray(this.pathToModule); ofIndex < ofList.length; ofIndex++) {
			const ofEntry = ofList[ofIndex],
				path = ofEntry[0];
			if (apiPath !== "" && path !== apiPath && !StringMethods.startsWith(path, prefix)) continue;
			for (let i = 0, stack = ofEntry[1]; i < stack.length; i++) {
				if (stack[i].moduleID !== byModuleID && !stack[i].shadowedBy) stack[i].shadowedBy = byModuleID;
			}
		}
	}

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
	unshadowSubtree(apiPath, byModuleID) {
		this._touch();
		const prefix = `${apiPath}.`;
		for (let ofIndex = 0, ofList = mapEntriesToArray(this.pathToModule); ofIndex < ofList.length; ofIndex++) {
			const ofEntry = ofList[ofIndex],
				path = ofEntry[0];
			if (apiPath !== "" && path !== apiPath && !StringMethods.startsWith(path, prefix)) continue;
			for (let i = 0, stack = ofEntry[1]; i < stack.length; i++) {
				if (stack[i].shadowedBy === byModuleID) delete stack[i].shadowedBy;
			}
		}
	}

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
	unregister(moduleID) {
		this._touch();
		const paths = MapMethods.get(this.moduleToPath, moduleID);
		if (!paths) {
			return { removed: [], rolledBack: [] };
		}

		// Mark this module as unregistered so that late-arriving async registrations
		// (e.g., from in-flight lazy materialization) are silently rejected.
		SetMethods.add(this._unregisteredModules, moduleID);

		const removed = [];
		const rolledBack = [];

		for (const apiPath of setValues(paths)) {
			const result = this.removePath(apiPath, moduleID);

			if (result.action === "delete") {
				listPush(removed, apiPath);
			} else if (result.action === "restore") {
				listPush(rolledBack, {
					apiPath,
					restoredTo: result.restoreModuleId,
					wasCurrent: result.wasCurrent
				});
			}
		}

		MapMethods.delete(this.moduleToPath, moduleID);
		MapMethods.delete(this.moduleEndpoints, moduleID);
		MapMethods.delete(this.moduleMounts, moduleID);
		MapMethods.delete(this.placementModes, moduleID);
		MapMethods.delete(this.moduleAdds, moduleID);
		// The module is gone, so nothing it took off the api with a replace stays hidden: the removal puts
		// those members back (rollback and shadow re-attach), and their modules own them again.
		this.unshadowSubtree("", moduleID);

		return { removed, rolledBack };
	}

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
	markUnregistered(moduleID) {
		SetMethods.add(this._unregisteredModules, moduleID);
		MapMethods.delete(this.moduleEndpoints, moduleID);
		MapMethods.delete(this.moduleMounts, moduleID);
		MapMethods.delete(this.placementModes, moduleID);
		MapMethods.delete(this.moduleAdds, moduleID);
	}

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
	clearUnregistered(moduleID) {
		SetMethods.delete(this._unregisteredModules, moduleID);
	}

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
	 * previous owners exist, the path is restored to the previous owner.
	 *
	 * @example
	 * const result = ownership.removePath("plugins.tools", "module-a");
	 */
	removePath(apiPath, moduleID = null) {
		this._touch();
		const stack = MapMethods.get(this.pathToModule, apiPath);
		if (!stack) {
			return { action: "none", removedModuleId: null, restoreModuleId: null };
		}

		// Find and remove entry — an explicit moduleID targets it directly; the default (remove
		// "current") must resolve the same skip-merge-loss entry getCurrentOwner() would, not just
		// the literal last element (#372: a merge loser can sit anywhere in the stack).
		const index = moduleID
			? ArrayMethods.findIndex(stack, (entry) => entry.moduleID === moduleID)
			: ArrayMethods.indexOf(stack, this.#currentEntry(stack));
		if (index === -1) {
			return { action: "none", removedModuleId: null, restoreModuleId: null };
		}
		// Whether the removed entry was the one live at the path: only then does a restore change the live value.
		const wasCurrent = stack[index] === this.#currentEntry(stack);
		const unpacked1 = listSplice(stack, index, 1),
			removed = unpacked1[0];
		const removedModuleId = removed.moduleID;
		// What the removed module's replace had taken off the api at this path is eligible again.
		for (let i = 0; i < stack.length; i++) {
			if (stack[i].shadowedBy === removedModuleId) delete stack[i].shadowedBy;
		}
		if (removedModuleId && MapMethods.has(this.moduleToPath, removedModuleId)) {
			const pathSet = MapMethods.get(this.moduleToPath, removedModuleId);
			SetMethods.delete(pathSet, apiPath);
			if (SetMethods.size(pathSet) === 0) {
				MapMethods.delete(this.moduleToPath, removedModuleId);
				MapMethods.delete(this.moduleAdds, removedModuleId);
			}
		}

		// If stack empty, delete path entirely
		if (stack.length === 0) {
			MapMethods.delete(this.pathToModule, apiPath);
			this.#unlinkPath(apiPath);
			return { action: "delete", removedModuleId, restoreModuleId: null, wasCurrent };
		}

		// Otherwise, restore to previous owner — skip a stale merge-loss entry so a module that
		// lost a collision earlier doesn't accidentally resurface as "current" just because
		// whichever module beat it is the one being removed now (#372).
		const previous = this.#currentEntry(stack);
		// Every remaining entry is off the api under a cross-module replace: nothing is live to restore to.
		if (!previous) return { action: "none", removedModuleId, restoreModuleId: null, wasCurrent };
		return {
			action: "restore",
			removedModuleId,
			restoreModuleId: previous.moduleID,
			wasCurrent
		};
	}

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
	removeSubtree(apiPath) {
		this._touch();
		const prefix = `${apiPath}.`;
		for (let ofIndex = 0, ofList = mapEntriesToArray(this.pathToModule); ofIndex < ofList.length; ofIndex++) {
			const ofEntry = ofList[ofIndex],
				path = ofEntry[0],
				stack = ofEntry[1];
			if (!StringMethods.startsWith(path, prefix)) continue;
			for (let ofIndex = 0, ofList = stack; ofIndex < ofList.length; ofIndex++) {
				const entry = ofList[ofIndex];
				const pathSet = MapMethods.get(this.moduleToPath, entry.moduleID);
				// register(), removePath() and unregister() update pathToModule and moduleToPath together, so a module listed
				// at a path has that path in its set; the check guards maps left out of step.
				/* v8 ignore if */
				if (!pathSet) continue;
				SetMethods.delete(pathSet, path);
				if (SetMethods.size(pathSet) === 0) {
					MapMethods.delete(this.moduleToPath, entry.moduleID);
					MapMethods.delete(this.moduleAdds, entry.moduleID);
				}
			}
			MapMethods.delete(this.pathToModule, path);
			this.#unlinkPath(path);
		}
	}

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
	forgetPath(apiPath) {
		this._touch();
		this.removeSubtree(apiPath);
		const stack = MapMethods.get(this.pathToModule, apiPath);
		if (!stack) return;
		for (let ofIndex = 0, ofList = stack; ofIndex < ofList.length; ofIndex++) {
			const pathSet = MapMethods.get(this.moduleToPath, ofList[ofIndex].moduleID);
			// Kept in step with pathToModule, as in removeSubtree above.
			/* v8 ignore if */
			if (!pathSet) continue;
			SetMethods.delete(pathSet, apiPath);
			if (SetMethods.size(pathSet) === 0) {
				MapMethods.delete(this.moduleToPath, ofList[ofIndex].moduleID);
				MapMethods.delete(this.moduleAdds, ofList[ofIndex].moduleID);
			}
		}
		MapMethods.delete(this.pathToModule, apiPath);
		this.#unlinkPath(apiPath);
	}

	/**
	 * The write layers recorded at one key of a container, in the order they were made.
	 * @param {string} container - The container's key (see {@link containerKey}); `""` for the root.
	 * @param {string|symbol} key - The key.
	 * @param {boolean} [create=false] - Make the list when there is none.
	 * @returns {object[]|undefined} The list, or `undefined` when none is recorded and `create` is false.
	 * @private
	 */
	#writeList(container, key, create = false) {
		let keys = MapMethods.get(this.writes, container);
		if (!keys) {
			if (!create) return undefined;
			keys = new Map();
			MapMethods.set(this.writes, container, keys);
		}
		let list = MapMethods.get(keys, key);
		if (!list && create) {
			list = [];
			MapMethods.set(keys, key, list);
		}
		return list;
	}

	/**
	 * Forget a key's write list once it is empty, and the container's table once that is empty.
	 * @param {string} container - The container's key.
	 * @param {string|symbol} key - The key.
	 * @returns {void}
	 * @private
	 */
	#pruneWrites(container, key) {
		const keys = MapMethods.get(this.writes, container);
		if (!keys) return;
		if ((MapMethods.get(keys, key)?.length ?? 0) === 0) MapMethods.delete(keys, key);
		if (MapMethods.size(keys) === 0) MapMethods.delete(this.writes, container);
	}

	/**
	 * Whether anything is recorded under a key, for a delete to hide: an add layer at the key or below it, or a write
	 * layer of another writer or value.
	 * @param {string[]} segments - The container's segments.
	 * @param {string|symbol} key - The key.
	 * @param {object[]|undefined} list - The write layers left at the key.
	 * @returns {boolean} True when there is something to hide.
	 * @private
	 */
	#holdsBeneath(segments, key, list) {
		if (list !== undefined && list.length > 0) return true;
		if (typeof key !== "string") return false;
		const path = ArrayMethods.join(concatLists(segments, [key]), ".");
		return MapMethods.has(this.pathToModule, path) || MapMethods.has(this.children, path);
	}

	/**
	 * Record a write layer: code assigned, defined or deleted a key on a node.
	 * @param {object} write - The write.
	 * @param {string|string[]} write.container - The api path of the node written on, or its segments when a key holds a dot;
	 *   `""` for the root.
	 * @param {string|symbol} write.key - The key written.
	 * @param {string|null} [write.writer=null] - The module id whose code wrote, or `null` for the host.
	 * @param {number|null} [write.on=null] - The `seq` of the layer whose value the container held when the write was made.
	 * @param {PropertyDescriptor|null} write.descriptor - The descriptor as defined, never read through a getter; `null` for a delete.
	 * @param {object|Function|null} [write.was=null] - The node the key held before the write, so a write of that node back
	 *   puts the key as it was (see {@link OwnershipManager#clearDelete}).
	 * @param {string|null} [write.onModule=null] - The module of the add layer the write was made on, when it was made on one.
	 * @param {string|null} [write.onMount=null] - The mount that add took.
	 * @param {boolean} [write.pending=false] - The write waits to land on a node that has not loaded: the layer stands beside the
	 *   ones it will replace, which stay where they are until it lands (see {@link OwnershipManager#landWrite}).
	 * @returns {object|null} The layer: `{ seq, write: true, writer, on, descriptor }`; `null` for a delete of a key nothing
	 *   is recorded under.
	 * @public
	 *
	 * @description
	 * A key holds at most one write per writer and value: a newer write by the same writer on the same value takes the
	 * place of the older one, so the table does not grow with how often a key is written. A delete takes the same place,
	 * and leaves no layer of its own when nothing is recorded under the key for it to hide.
	 *
	 * @example
	 * ownership.recordWrite({ container: "math", key: "pi", writer: null, on: 1, descriptor: { value: 3, writable: true } });
	 */
	recordWrite({ container, key, writer = null, on = null, onModule = null, onMount = null, descriptor, was = null, pending = false }) {
		const at = containerKey(container);
		const list = this.#writeList(at, key);
		const layer = { seq: 0, write: true, writer, on, descriptor };
		// The add the write was made on, so a full reload can find that add again under the number it takes then.
		if (onModule !== null) {
			layer.onModule = onModule;
			layer.onMount = onMount;
		}
		if (was !== null && was !== undefined) layer.was = new WeakRef(was);
		if (pending) {
			layer.seq = this.nextSeq();
			layer.pending = true;
			// The layers it will replace stay in the table, out of sight, until it lands: a removal or a refusal in the
			// meantime finds them where they were.
			let shadowed = false;
			const kept = [];
			for (let ofIndex = 0, ofList = list ?? []; ofIndex < ofList.length; ofIndex++) {
				const older = ofList[ofIndex];
				if (older.writer === writer && older.on === on && older.replacedBy === undefined) {
					older.replacedBy = layer;
					shadowed = true;
				} else if (older.replacedBy === undefined) listPush(kept, older);
			}
			if (descriptor === null && shadowed && !this.#holdsBeneath(containerSegments(container), key, kept)) layer.hidden = true;
			listPush(this.#writeList(at, key, true), layer);
			this._touch();
			return layer;
		}
		// The same writer's layer, the newest of all and the newest at the key, written again over a value no container is
		// built from: it keeps its place, and holds the new descriptor.
		if (list !== undefined && descriptor !== null) {
			const last = list[list.length - 1];
			if (
				last !== undefined &&
				last.seq === this._seq - 1 &&
				last.pending !== true &&
				last.writer === writer &&
				last.on === on &&
				last.descriptor !== null &&
				!writeShapes(descriptor) &&
				!writeShapes(last.descriptor)
			) {
				last.descriptor = descriptor;
				if (last.was === undefined && layer.was !== undefined) last.was = layer.was;
				return last;
			}
		}
		const found = this.#replaceOlder(list ?? [], layer, Infinity);
		// A delete that only takes away this writer's own write, over a key nothing else brought, leaves the key as it was before.
		if (layer.descriptor === null && found.replaced && !this.#holdsBeneath(containerSegments(container), key, list)) {
			this.#pruneWrites(at, key);
			if (found.reshaped || (typeof key === "string" && MapMethods.has(this._holders, escapeSegment(key, at)))) this._touch();
			return null;
		}
		layer.seq = this.nextSeq();
		listPush(this.#writeList(at, key, true), layer);
		// A delete only changes a holder already worked out at the key or below it, and a holder below a key is only worked out
		// together with the key's own path, so a delete with none cached there leaves the cache as it is.
		if (
			found.reshaped ||
			(layer.descriptor !== null && writeShapes(layer.descriptor)) ||
			(typeof key === "string" && MapMethods.has(this._holders, escapeSegment(key, at)))
		)
			this._touch();
		return layer;
	}

	/**
	 * Take the older write layers of the layer's writer on the same value out of their list: the layer replaces them, and
	 * keeps what the first of them took off.
	 * @param {object[]} list - The write layers at the key.
	 * @param {object} layer - The layer that replaces them.
	 * @param {number} below - Only the layers placed before this `seq` go.
	 * @returns {{replaced: boolean, reshaped: boolean}} Whether any went, and whether any of them changed what a container may hold.
	 * @private
	 */
	#replaceOlder(list, layer, below) {
		let reshaped = false;
		let replaced = false;
		for (let index = list.length - 1; index >= 0; index--) {
			const older = list[index];
			if (older === layer || older.seq >= below || older.writer !== layer.writer || older.on !== layer.on) continue;
			// A change over a key holding nothing took nothing off: what the layer it replaces took off stays what this one did.
			if (layer.was === undefined && older.was) layer.was = older.was;
			replaced = true;
			if (older.descriptor !== null && writeShapes(older.descriptor)) reshaped = true;
			older.gone = true;
			listSplice(list, index, 1);
		}
		return { replaced, reshaped };
	}

	/**
	 * A write that waited for its node to load has landed: it replaces the older writes of the same writer on the same value,
	 * as a write made at once does, and keeps the place it was recorded in.
	 * @param {string|string[]} container - The api path of the container, or its segments.
	 * @param {string|symbol} key - The key.
	 * @param {object} layer - The layer {@link OwnershipManager#recordWrite} returned for the pending write.
	 * @returns {boolean} Whether the layer stands: false when it was replaced meanwhile, or is a delete that took away the
	 *   write it deleted and stands for nothing.
	 * @public
	 */
	landWrite(container, key, layer) {
		const at = containerKey(container);
		const list = this.#writeList(at, key);
		if (!list || ArrayMethods.indexOf(list, layer) === -1) return false;
		layer.pending = false;
		delete layer.hidden;
		const found = this.#replaceOlder(list, layer, layer.seq);
		if (layer.descriptor === null && found.replaced) {
			const without = filterList(list, (other) => other !== layer);
			if (!this.#holdsBeneath(containerSegments(container), key, without)) {
				layer.gone = true;
				listSplice(list, ArrayMethods.indexOf(list, layer), 1);
				this.#pruneWrites(at, key);
				if (found.reshaped) this._touch();
				return false;
			}
		}
		if (
			found.reshaped ||
			(layer.descriptor !== null && writeShapes(layer.descriptor)) ||
			(typeof key === "string" && MapMethods.has(this._holders, escapeSegment(key, at)))
		)
			this._touch();
		return true;
	}

	/**
	 * Take one write layer off a key, as far as it was recorded.
	 * @param {string|string[]} container - The api path of the container, or its segments.
	 * @param {string|symbol} key - The key.
	 * @param {object} layer - The layer {@link OwnershipManager#recordWrite} returned.
	 * @returns {boolean} Whether the layer was there.
	 * @public
	 */
	dropWrite(container, key, layer) {
		// A layer taken off is not given back by a write that replaced it and is refused later.
		layer.gone = true;
		const at = containerKey(container);
		const list = this.#writeList(at, key);
		const index = list ? ArrayMethods.indexOf(list, layer) : -1;
		if (index === -1) return false;
		listSplice(list, index, 1);
		// The layers it was to replace are the key's again.
		for (let ofIndex = 0; ofIndex < list.length; ofIndex++) if (list[ofIndex].replacedBy === layer) delete list[ofIndex].replacedBy;
		this.#pruneWrites(at, key);
		this._touch();
		return true;
	}

	/**
	 * Take the write layers a replaced tree held into this one, after a full reload has replayed the adds: the writes stay
	 * live on the nodes the reload keeps, so they stay on record. They take places above the replayed adds, in the order they
	 * were made, and each is made on the add layer it was made on, found again by its module and mount.
	 * @param {Array<[string, Array<[string|symbol, object[]]>]>} exported - The `writes` of {@link OwnershipManager#exportState}.
	 * @param {string|null} [replacedBase=null] - The base module id of the replaced tree, whose adds are this tree's base load.
	 * @returns {number} How many layers were carried.
	 * @public
	 */
	carryWrites(exported, replacedBase = null) {
		const all = [];
		for (let ofIndex = 0; ofIndex < exported.length; ofIndex++) {
			const keys = exported[ofIndex][1];
			for (let ofKey = 0; ofKey < keys.length; ofKey++) {
				for (let at = 0; at < keys[ofKey][1].length; at++)
					listPush(all, { container: exported[ofIndex][0], key: keys[ofKey][0], layer: keys[ofKey][1][at] });
			}
		}
		ArrayMethods.sort(all, (a, b) => a.layer.seq - b.layer.seq);
		const renumbered = new Map();
		let carried = 0;
		for (let ofIndex = 0; ofIndex < all.length; ofIndex++) {
			const { container, key, layer } = all[ofIndex];
			let on = layer.on;
			if (layer.onModule !== undefined) {
				const mark =
					layer.onModule === replacedBase
						? { seq: 0 }
						: MapMethods.get(MapMethods.get(this.moduleAdds, layer.onModule) ?? new Map(), layer.onMount);
				// The add the write was made on is not in the new tree: the write has nothing to stand on.
				if (mark === undefined) continue;
				on = mark.seq;
			} else if (on !== null && on !== 0 && MapMethods.has(renumbered, on)) {
				on = MapMethods.get(renumbered, on);
			}
			const next = { ...layer, seq: this.nextSeq(), on };
			MapMethods.set(renumbered, layer.seq, next.seq);
			listPush(this.#writeList(container, key, true), next);
			carried++;
		}
		if (carried > 0) this._touch();
		return carried;
	}

	/**
	 * Take off a key what a writer's change took off it, because that very node was written back.
	 * @param {string|string[]} container - The api path of the container, or its segments.
	 * @param {string|symbol} key - The key.
	 * @param {string|null} writer - The module id whose code wrote, or `null` for the host.
	 * @param {object|Function} [node] - The node written back. Without one, every delete layer of the writer goes.
	 * @param {boolean} [byPath=false] - A layer that did not record which node it took off goes too: the caller has seen that the
	 *   node written back stands at this key's own path.
	 * @returns {number} How many layers were removed.
	 * @public
	 *
	 * @description
	 * Only the writer's own layers go, and with a node only those that took that node off: a delete of it, or the write
	 * that stood in place of the delete.
	 *
	 * @example
	 * ownership.clearDelete("pair", "second", null, node);
	 */
	clearDelete(container, key, writer = null, node = undefined, byPath = false) {
		const at = containerKey(container);
		const list = this.#writeList(at, key);
		if (!list) return 0;
		let removed = 0;
		for (let index = list.length - 1; index >= 0; index--) {
			const layer = list[index];
			if (layer.writer !== writer) continue;
			if (node === undefined) {
				if (layer.descriptor !== null) continue;
			} else if (layer.was) {
				if (WeakRefMethods.deref(layer.was) !== node) continue;
			} else if (!byPath || layer.descriptor !== null) continue;
			listSplice(list, index, 1);
			removed++;
		}
		this.#pruneWrites(at, key);
		if (removed > 0) this._touch();
		return removed;
	}

	/**
	 * The layers recorded at a key of a container, in order: what each add brought there and what code wrote.
	 * @param {string|string[]} container - The api path of the container, or its segments; `""` for the root.
	 * @param {string|symbol} key - The key.
	 * @returns {object[]} The layers, oldest first, in the form {@link foldLayers} reads. An add layer is
	 *   `{ seq, mode, kind, members, moduleID, path, entry }`; a write layer is as {@link OwnershipManager#recordWrite} made it.
	 * @public
	 *
	 * @example
	 * foldLayers(ownership.layersAt("math", "add"));
	 */
	layersAt(container, key) {
		const out = [];
		if (typeof key === "string") {
			const path = ArrayMethods.join(concatLists(containerSegments(container), [key]), ".");
			const stack = MapMethods.get(this.pathToModule, path) ?? [];
			for (let ofIndex = 0, ofList = stack; ofIndex < ofList.length; ofIndex++) {
				const entry = ofList[ofIndex];
				// A member module code created is no add: the write layer that made it stands for it.
				if (entry.source === "created") continue;
				listPush(out, {
					seq: entry.seq,
					mode: entry.mode,
					kind: this.#kindOf(entry),
					members: this.#bringsMembers(entry, path),
					atMount: entry.mount === path,
					moduleID: entry.moduleID,
					path,
					entry
				});
			}
		}
		const writes = this.#writeList(containerKey(container), key) ?? [];
		for (let ofIndex = 0, ofList = writes; ofIndex < ofList.length; ofIndex++) {
			// A layer a waiting write is to replace, and a waiting delete that is to leave nothing, stand for nothing until it lands.
			if (ofList[ofIndex].replacedBy === undefined && ofList[ofIndex].hidden !== true) listPush(out, ofList[ofIndex]);
		}
		return ArrayMethods.sort(out, (a, b) => a.seq - b.seq);
	}

	/**
	 * The kind of what an add brought, read from the node it brought when it brought one: a function stays a function whatever
	 * proxy stands for it, and a namespace a namespace.
	 * @param {object} entry - An add layer's entry.
	 * @returns {string} The kind (see {@link kindOfValue}).
	 * @private
	 */
	#kindOf(entry) {
		const node = entry.node !== null && entry.node !== undefined ? entry.node : resolveWrapper(entry.value);
		if (node === null) return kindOfValue(entry.value);
		const impl = node.____slothletInternal.impl;
		// A node that has not loaded holds no value yet: it is a namespace until it does.
		if (impl === undefined || impl === null) return node.____slothletInternal.state.materialized ? "null" : "namespace";
		if (typeof impl === "function" || (typeof impl === "object" && typeof impl.default === "function")) return "function";
		return kindOfValue(impl) === "primitive" ? "primitive" : "namespace";
	}

	/**
	 * The layer whose value a container holds now: what a write made on it is made `on`.
	 * @param {string|string[]} container - The container's api path, or its segments; `""` for the root.
	 * @returns {object|null} The layer, or `null` when nothing is recorded on the way to the container (the root's value is
	 *   the base's, place 0).
	 * @public
	 *
	 * @description
	 * Goes down the path one key at a time, handing each level the floor and the standing layers of the one above. A level
	 * nothing is recorded at keeps the holder of the level above. The answer is kept for each container on the way until a
	 * layer is added or removed that can change it, so a write finds its holder with one lookup.
	 *
	 * @example
	 * ownership.holderOf("tools.math"); // the add layer whose node `tools.math` is
	 */
	holderOf(container) {
		const at = containerKey(container);
		if (MapMethods.has(this._holders, at)) return MapMethods.get(this._holders, at);
		let holder = null;
		let since = 0;
		let standing = null;
		let upTo = "";
		const keys = containerSegments(container);
		for (let ofIndex = 0, ofList = keys; ofIndex < ofList.length; ofIndex++) {
			const key = ofList[ofIndex];
			const layers = this.layersAt(copyList(keys, 0, ofIndex), key);
			if (layers.length > 0) {
				const fold = foldLayers(layers, since, { standing });
				if (fold.holder !== null) holder = fold.holder;
				since = fold.floor;
				standing = setFrom(fold.standing);
			}
			upTo = escapeSegment(key, upTo);
			MapMethods.set(this._holders, upTo, holder);
		}
		MapMethods.set(this._holders, at, holder);
		return holder;
	}

	/**
	 * The layer whose value a node is: what a write made on that node is made `on`, whatever the node's key holds now.
	 * @param {object|Function} node - The node's raw wrapper.
	 * @returns {object|null} The layer that brought the node: the add that did, or the write that made it. `null` when no layer
	 *   still recorded brought it (a node whose module is gone).
	 * @public
	 *
	 * @example
	 * ownership.holderOfNode(rawWrapper)?.seq;
	 */
	holderOfNode(node) {
		const internal = node.____slothletInternal;
		const path = internal?.apiPath;
		if (typeof path !== "string") return null;
		// A node a write made is that write's: the layer that holds the key now is the node's holder when it holds this node.
		const holder = this.holderOf(internal.apiSegments ?? path);
		if (holder !== null && holder.write === true && holder.descriptor !== null && "value" in holder.descriptor) {
			if (resolveWrapper(holder.descriptor.value) === node) return holder;
		}
		const stack = MapMethods.get(this.pathToModule, path);
		// An entry module code created is no layer (see layersAt); the node it stands for belongs to the write that made it.
		return stack === undefined ? null : (ArrayMethods.find(stack, (entry) => entry.node === node && entry.source !== "created") ?? null);
	}

	/**
	 * Whether the module that registered `entry` also registered something under its path (a function with members of its own).
	 * @param {object} entry - An add layer's entry.
	 * @param {string} path - Its api path.
	 * @returns {boolean} True when a path directly below has an entry of the same module.
	 * @private
	 */
	#bringsMembers(entry, path) {
		for (const child of setValues(MapMethods.get(this.children, path) ?? new Set())) {
			const stack = MapMethods.get(this.pathToModule, child);
			if (stack && ArrayMethods.some(stack, (candidate) => candidate.moduleID === entry.moduleID)) return true;
		}
		return false;
	}

	/**
	 * Take a module's layers out of the record: its adds at `underPath` and below, and the writes it made there.
	 * @param {string} moduleID - The module.
	 * @param {string|null} [underPath=null] - Limit to this path and below; `null` for every path.
	 * @returns {{adds: Array<{path: string, entry: object}>, writes: Array<{container: string, key: string|symbol, layer: object}>}}
	 *   What was dropped.
	 * @public
	 *
	 * @example
	 * const { adds } = ownership.dropModule("plugin", "tools");
	 */
	dropModule(moduleID, underPath = null) {
		this._touch();
		const under = (path) => underPath === null || underPath === "" || path === underPath || StringMethods.startsWith(path, `${underPath}.`);
		const adds = [];
		const owned = MapMethods.get(this.moduleToPath, moduleID);
		for (let ofIndex = 0, ofList = setToArray(owned); ofIndex < ofList.length; ofIndex++) {
			const path = ofList[ofIndex];
			if (!under(path)) continue;
			const stack = MapMethods.get(this.pathToModule, path);
			const index = stack ? ArrayMethods.findIndex(stack, (entry) => entry.moduleID === moduleID) : -1;
			if (index !== -1) {
				listPush(adds, { path, entry: stack[index] });
				listSplice(stack, index, 1);
				for (let ofIndex = 0, ofList = stack; ofIndex < ofList.length; ofIndex++) {
					if (ofList[ofIndex].shadowedBy === moduleID) delete ofList[ofIndex].shadowedBy;
				}
				if (stack.length === 0) {
					MapMethods.delete(this.pathToModule, path);
					this.#unlinkPath(path);
				}
			}
			SetMethods.delete(owned, path);
		}
		if (owned && SetMethods.size(owned) === 0) {
			MapMethods.delete(this.moduleToPath, moduleID);
			MapMethods.delete(this.moduleAdds, moduleID);
		}
		const writes = this.#dropWrites((container, layer) => layer.writer === moduleID && under(container));
		return { adds, writes };
	}

	/**
	 * Note what a module's removal is about to take out of the record, so {@link OwnershipManager#restoreModule} can put it
	 * back as it was: the module's entries with their places in each stack, what it recorded beside them, and every write
	 * layer with its flags.
	 * @param {string} moduleID - The module.
	 * @returns {object} The note; hand it to {@link OwnershipManager#restoreModule}.
	 * @public
	 *
	 * @example
	 * const note = ownership.noteModule("plugin");
	 */
	noteModule(moduleID) {
		const stacks = [];
		const shadowed = [];
		for (
			let ofIndex = 0, ofList = setToArray(MapMethods.get(this.moduleToPath, moduleID) ?? new Set());
			ofIndex < ofList.length;
			ofIndex++
		) {
			const stack = MapMethods.get(this.pathToModule, ofList[ofIndex]);
			if (!stack) continue;
			listPush(stacks, [ofList[ofIndex], copyList(stack)]);
			for (let at = 0; at < stack.length; at++) if (stack[at].shadowedBy === moduleID) listPush(shadowed, stack[at]);
		}
		const writes = [];
		for (let ofIndex = 0, ofList = mapEntriesToArray(this.writes); ofIndex < ofList.length; ofIndex++)
			for (let ofKey = 0, keyList = mapEntriesToArray(ofList[ofIndex][1]); ofKey < keyList.length; ofKey++) {
				const layers = copyList(keyList[ofKey][1]);
				listPush(writes, {
					container: ofList[ofIndex][0],
					key: keyList[ofKey][0],
					layers,
					flags: mapList(layers, (layer) => [layer, layer.gone, layer.replacedBy, layer.on, layer.onModule, layer.onMount])
				});
			}
		const adds = MapMethods.get(this.moduleAdds, moduleID);
		return {
			moduleID,
			owned: setFrom(setToArray(MapMethods.get(this.moduleToPath, moduleID))),
			stacks,
			shadowed,
			writes,
			adds: adds === undefined ? null : mapFrom(mapEntriesToArray(adds)),
			endpoint: MapMethods.has(this.moduleEndpoints, moduleID) ? [MapMethods.get(this.moduleEndpoints, moduleID)] : null,
			mounts: MapMethods.has(this.moduleMounts, moduleID) ? [MapMethods.get(this.moduleMounts, moduleID)] : null,
			placement: MapMethods.has(this.placementModes, moduleID) ? [MapMethods.get(this.placementModes, moduleID)] : null,
			unregistered: SetMethods.has(this._unregisteredModules, moduleID)
		};
	}

	/**
	 * Put back what {@link OwnershipManager#noteModule} noted and a removal took out: each entry at the place it held in its
	 * stack, each write layer it dropped at its place in its list, and what the module recorded beside them. Entries and
	 * layers that were recorded since stay.
	 * @param {object} note - What `noteModule` returned.
	 * @returns {void}
	 * @public
	 *
	 * @example
	 * ownership.restoreModule(note);
	 */
	restoreModule(note) {
		this._touch();
		const { moduleID } = note;
		const owned = MapMethods.get(this.moduleToPath, moduleID) ?? new Set();
		for (let ofIndex = 0, ofList = setToArray(note.owned); ofIndex < ofList.length; ofIndex++) SetMethods.add(owned, ofList[ofIndex]);
		MapMethods.set(this.moduleToPath, moduleID, owned);
		for (let ofIndex = 0; ofIndex < note.stacks.length; ofIndex++) {
			const path = note.stacks[ofIndex][0];
			const before = note.stacks[ofIndex][1];
			let stack = MapMethods.get(this.pathToModule, path);
			if (!stack) {
				stack = [];
				MapMethods.set(this.pathToModule, path, stack);
				this.#linkPath(path);
			}
			for (let at = 0; at < before.length; at++) {
				if (ArrayMethods.includes(stack, before[at])) continue;
				listSplice(stack, at < stack.length ? at : stack.length, 0, before[at]);
			}
		}
		for (let ofIndex = 0; ofIndex < note.shadowed.length; ofIndex++) note.shadowed[ofIndex].shadowedBy = moduleID;
		for (let ofIndex = 0; ofIndex < note.writes.length; ofIndex++) {
			const { container, key, layers, flags } = note.writes[ofIndex];
			const list = this.#writeList(container, key, true);
			for (let at = 0; at < layers.length; at++) {
				if (ArrayMethods.includes(list, layers[at])) continue;
				listSplice(list, at < list.length ? at : list.length, 0, layers[at]);
			}
			for (let at = 0; at < flags.length; at++) {
				const layer = flags[at][0];
				layer.gone = flags[at][1];
				if (flags[at][2] === undefined) delete layer.replacedBy;
				else layer.replacedBy = flags[at][2];
				layer.on = flags[at][3];
				if (flags[at][4] !== undefined) {
					layer.onModule = flags[at][4];
					layer.onMount = flags[at][5];
				}
			}
		}
		if (note.adds !== null) MapMethods.set(this.moduleAdds, moduleID, note.adds);
		if (note.endpoint !== null) MapMethods.set(this.moduleEndpoints, moduleID, note.endpoint[0]);
		if (note.mounts !== null) MapMethods.set(this.moduleMounts, moduleID, note.mounts[0]);
		if (note.placement !== null) MapMethods.set(this.placementModes, moduleID, note.placement[0]);
		if (!note.unregistered) SetMethods.delete(this._unregisteredModules, moduleID);
	}

	/**
	 * Hand the writes made on the values a module's adds brought to the layer that holds the node after it, or drop them,
	 * before the module's own layers are taken out (see {@link OwnershipManager#dropModule}).
	 * @param {string} moduleID - The module.
	 * @param {string|null} [underPath=null] - Limit to adds at this path and below; `null` for every path.
	 * @returns {Array<{container: string, key: string|symbol}>} The keys whose write layers were dropped.
	 * @public
	 *
	 * @description
	 * A write belongs to the value it was made on and leaves with it, with one exception: when the module's value took a key
	 * that held nothing, the module did not replace, and the next layer at the key joined it, the node stays the api's and the
	 * write stays on it, made on that next layer. The writes the module made itself are not looked at here; `dropModule`
	 * takes them.
	 *
	 * @example
	 * const gone = ownership.rehome("plugin", "tools");
	 */
	rehome(moduleID, underPath = null) {
		const under = (path) => underPath === null || underPath === "" || path === underPath || StringMethods.startsWith(path, `${underPath}.`);
		// For each add layer of the module in scope: the layer that takes its place, or null when its writes go with it.
		const next = new Map();
		const owned = MapMethods.get(this.moduleToPath, moduleID);
		for (let ofIndex = 0, ofList = setToArray(owned); ofIndex < ofList.length; ofIndex++) {
			const path = ofList[ofIndex];
			if (!under(path)) continue;
			const stack = MapMethods.get(this.pathToModule, path) ?? [];
			const own = ArrayMethods.find(stack, (entry) => entry.moduleID === moduleID);
			if (own === undefined) continue;
			MapMethods.set(next, `${path}\u0000${own.seq}`, this.#successorOf(path, own, stack, moduleID));
		}
		const dropped = [];
		let moved = false;
		for (let ofIndex = 0, ofList = mapEntriesToArray(this.writes); ofIndex < ofList.length; ofIndex++) {
			const container = ofList[ofIndex][0];
			const segments = containerSegments(container);
			for (let ofKey = 0, keyList = mapEntriesToArray(ofList[ofIndex][1]); ofKey < keyList.length; ofKey++) {
				const list = copyList(keyList[ofKey][1]);
				for (let at = 0; at < list.length; at++) {
					const layer = list[at];
					if (layer.writer === moduleID || layer.on === null || layer.on === undefined) continue;
					// The add layer the write was made on: the deepest path at or above the container where the module has it.
					let found = null;
					for (let depth = segments.length; depth >= 0 && found === null; depth--) {
						const path = ArrayMethods.join(copyList(segments, 0, depth), ".");
						if (MapMethods.has(next, `${path}\u0000${layer.on}`)) found = path;
					}
					if (found === null) continue;
					const heir = MapMethods.get(next, `${found}\u0000${layer.on}`);
					if (heir === null) {
						this.dropWrite(container, keyList[ofKey][0], layer);
						listPush(dropped, { container, key: keyList[ofKey][0] });
						continue;
					}
					layer.on = heir.seq;
					if (layer.onModule !== undefined) {
						layer.onModule = heir.moduleID;
						layer.onMount = heir.mount;
					}
					moved = true;
				}
			}
		}
		if (moved) this._touch();
		return dropped;
	}

	/**
	 * The add layer that holds a node once the module's layer at the path is gone, when the writes made on the module's value
	 * stay on it (see {@link OwnershipManager#rehome}).
	 * @param {string} path - The path.
	 * @param {object} own - The module's entry at the path.
	 * @param {object[]} stack - The path's stack.
	 * @param {string} moduleID - The module.
	 * @returns {object|null} The next entry, or `null` when the writes go with the module.
	 * @private
	 */
	#successorOf(path, own, stack, moduleID) {
		if (own.mode === "replace") return null;
		const later = ArrayMethods.find(stack, (entry) => entry.seq > own.seq && entry.moduleID !== moduleID && entry.source !== "created");
		if (later === undefined) return null;
		const at = StringMethods.lastIndexOf(path, ".");
		const container = at === -1 ? "" : StringMethods.slice(path, 0, at);
		const key = StringMethods.slice(path, at + 1);
		const layers = this.layersAt(container, key);
		// The module's value took a key that held nothing.
		const before = foldLayers(
			filterList(layers, (layer) => layer.seq < own.seq),
			0
		);
		if (before.kind !== "nothing") return null;
		// The next layer joined it: it stands, and the module's layer is still the holder.
		const after = foldLayers(
			filterList(layers, (layer) => layer.seq <= later.seq),
			0
		);
		if (!ArrayMethods.includes(after.standing, later.seq) || after.holder === null || after.holder.entry !== own) return null;
		return later;
	}

	/**
	 * Forget what is recorded at a path and below it for every module and every write: the path left the api whole, as
	 * `remove(path)` takes it, and nothing it held stays on record.
	 * @param {string} apiPath - The path.
	 * @returns {Array<{container: string, key: string|symbol}>} The keys whose write layers were dropped.
	 * @public
	 *
	 * @description
	 * The module that holds the path itself is left to {@link OwnershipManager#dropModule}; this takes the entries below the
	 * path, and the writes at the path's key and under it.
	 *
	 * @example
	 * ownership.dropPath("tools.math");
	 */
	dropPath(apiPath) {
		this.removeSubtree(apiPath);
		const at = StringMethods.lastIndexOf(apiPath, ".");
		const parent = at === -1 ? "" : StringMethods.slice(apiPath, 0, at);
		const last = StringMethods.slice(apiPath, at + 1);
		const prefix = `${apiPath}.`;
		const dropped = [];
		for (let ofIndex = 0, ofList = mapEntriesToArray(this.writes); ofIndex < ofList.length; ofIndex++) {
			const container = ofList[ofIndex][0];
			const inside = container === apiPath || StringMethods.startsWith(container, prefix);
			for (let ofKey = 0, keyList = mapEntriesToArray(ofList[ofIndex][1]); ofKey < keyList.length; ofKey++) {
				if (!inside && !(container === parent && keyList[ofKey][0] === last)) continue;
				const list = copyList(keyList[ofKey][1]);
				for (let index = 0; index < list.length; index++) {
					this.dropWrite(container, keyList[ofKey][0], list[index]);
					listPush(dropped, { container, key: keyList[ofKey][0] });
				}
			}
		}
		return dropped;
	}

	/**
	 * Take the add layers a failed add placed out of the record, with the writes made on what they brought.
	 * @param {number} seq - The add's place in the order.
	 * @returns {{adds: Array<{path: string, entry: object}>, writes: Array<{container: string, key: string|symbol, layer: object}>}}
	 *   What was dropped.
	 * @public
	 *
	 * @example
	 * ownership.dropAdd(7);
	 */
	dropAdd(seq) {
		this._touch();
		const adds = [];
		for (let ofIndex = 0, ofList = mapEntriesToArray(this.pathToModule); ofIndex < ofList.length; ofIndex++) {
			const path = ofList[ofIndex][0],
				stack = ofList[ofIndex][1];
			for (let index = stack.length - 1; index >= 0; index--) {
				const entry = stack[index];
				if (entry.seq !== seq) continue;
				listPush(adds, { path, entry });
				listSplice(stack, index, 1);
				const owned = MapMethods.get(this.moduleToPath, entry.moduleID);
				if (owned) {
					SetMethods.delete(owned, path);
					if (SetMethods.size(owned) === 0) {
						MapMethods.delete(this.moduleToPath, entry.moduleID);
						MapMethods.delete(this.moduleAdds, entry.moduleID);
					}
				}
			}
			if (stack.length === 0) {
				MapMethods.delete(this.pathToModule, path);
				this.#unlinkPath(path);
			}
		}
		const writes = this.#dropWrites((container, layer) => layer.on === seq);
		return { adds, writes };
	}

	/**
	 * Remove every write layer `matches` accepts.
	 * @param {function(string, object): boolean} matches - Receives the container path and the layer.
	 * @returns {Array<{container: string, key: string|symbol, layer: object}>} The layers removed.
	 * @private
	 */
	#dropWrites(matches) {
		const dropped = [];
		for (let ofIndex = 0, ofList = mapEntriesToArray(this.writes); ofIndex < ofList.length; ofIndex++) {
			const container = ofList[ofIndex][0];
			for (let ofKey = 0, keyList = mapEntriesToArray(ofList[ofIndex][1]); ofKey < keyList.length; ofKey++) {
				const key = keyList[ofKey][0],
					list = keyList[ofKey][1];
				for (let index = list.length - 1; index >= 0; index--) {
					if (!matches(container, list[index])) continue;
					listPush(dropped, { container, key, layer: list[index] });
					listSplice(list, index, 1);
				}
				this.#pruneWrites(container, key);
			}
		}
		return dropped;
	}

	/**
	 * Get current owner of API path
	 * @param {string} apiPath - API path to check
	 * @returns {Object|null} Current owner entry or null
	 * @public
	 */
	getCurrentOwner(apiPath) {
		const stack = MapMethods.get(this.pathToModule, apiPath);
		if (!stack || stack.length === 0) return null;
		// No current entry when every entry is off the api under a cross-module replace (shadowSubtree()).
		return this.#currentEntry(stack) ?? null;
	}

	/**
	 * Get current value for API path
	 * @param {string} apiPath - API path to check
	 * @returns {*} Current value or undefined
	 * @public
	 */
	getCurrentValue(apiPath) {
		const owner = this.getCurrentOwner(apiPath);
		if (!owner) return undefined;

		const value = owner.value;

		// If value is a wrapper proxy, unwrap it to get the raw implementation.
		// Use resolveWrapper (checks the proxy registry directly) rather than
		// `"____impl" in value`, which goes through the hasTrap - and ____impl is now blocked there.
		const rawWrapper = resolveWrapper(value);
		if (rawWrapper) {
			return rawWrapper.____impl;
		}

		return value;
	}

	/**
	 * Get all paths owned by module
	 * @param {string} moduleID - Module to query
	 * @returns {Array<string>} Array of API paths
	 * @public
	 */
	getModulePaths(moduleID) {
		return setToArray(MapMethods.get(this.moduleToPath, moduleID));
	}

	/**
	 * Get ownership history for path
	 * @param {string} apiPath - API path to query
	 * @returns {Array<Object>} Ownership history stack
	 * @public
	 */
	getPathHistory(apiPath) {
		return MapMethods.get(this.pathToModule, apiPath) || [];
	}

	/**
	 * Check if module owns path
	 * @param {string} moduleID - Module to check
	 * @param {string} apiPath - API path to check
	 * @returns {boolean} True if module owns path
	 * @public
	 */
	ownsPath(moduleID, apiPath) {
		const owner = this.getCurrentOwner(apiPath);
		return owner && owner.moduleID === moduleID;
	}

	/**
	 * Diagnostic summary of ownership: how many api paths are registered, how many each module owns, and the paths
	 * more than one module holds (their owners, oldest first).
	 * @returns {{ count: number, modules: Array<{ module: string, count: number }>, conflicts: Array<{ path: string[], owners: string[] }> }}
	 *   The summary.
	 * @public
	 */
	getDiagnostics() {
		return {
			count: MapMethods.size(this.pathToModule),
			modules: mapList(mapEntriesToArray(this.moduleToPath), (entry2) => {
				const id = entry2[0],
					paths = entry2[1];
				return {
					module: id,
					count: SetMethods.size(paths)
				};
			}),
			conflicts: mapList(
				filterList(mapEntriesToArray(this.pathToModule), (entry3) => {
					const _ = entry3[0],
						stack = entry3[1];
					return stack.length > 1;
				}),
				(entry4) => {
					const path = entry4[0],
						stack = entry4[1];
					return {
						path: segmentsOf(path),
						owners: mapList(stack, (e) => e.moduleID)
					};
				}
			)
		};
	}

	/**
	 * Get ownership info for a specific API path
	 * @param {string} apiPath - API path to check
	 * @returns {Set<string>|null} Set of moduleIDs that own this path, or null if path not found
	 * @public
	 */
	getPathOwnership(apiPath) {
		const stack = MapMethods.get(this.pathToModule, apiPath);
		if (!stack || stack.length === 0) {
			return null;
		}
		return setFrom(mapList(stack, (entry) => entry.moduleID));
	}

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
	 * @param {boolean} [options.top=true] - The call is the add's own root, not a member walked from one.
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
	registerSubtree(api, moduleID, path, { collisionMode = "merge", visited = new WeakSet(), top = true } = {}) {
		if (api === undefined) return;
		const claims = collisionMode === "replace" || collisionMode === "merge-replace";
		// A member that is no object (a primitive, `null`, a plain function) is one entry and has nothing under it. A function
		// node an add mounts itself carries its members like an object does.
		if (api === null || (typeof api !== "object" && !(typeof api === "function" && top && resolveWrapper(api) !== null))) {
			if (path) this.#confirm(moduleID, path, api, claims);
			return;
		}

		// Prevent infinite recursion on circular references
		if (WeakSetMethods.has(visited, api)) {
			return;
		}
		WeakSetMethods.add(visited, api);

		// Register this level if path exists
		if (path) {
			this.#confirm(moduleID, path, api, claims);
		}

		// Recursively register children. Reads go through the proxy (its get trap produces the values
		// callers see) EXCEPT for a child that is an unmaterialized lazy wrapper: reading that one
		// through the trap returns the same stored proxy but also starts a fire-and-forget
		// `___materialize()`, which left a freshly added lazy mount mid-materialization when
		// `api.slothlet.api.add()` resolved and made what add() returned depend on timing (#462). Such a
		// child registers its own descendants when it materializes.
		const inner = resolveWrapper(api);
		const entries = inner ? mapList(Objects.keys(api), (key) => [key, readWithoutMaterializing(api, inner, key)]) : Objects.entries(api);
		for (let ofIndex = 0, ofList = entries; ofIndex < ofList.length; ofIndex++) {
			const ofEntry = ofList[ofIndex],
				key = ofEntry[0],
				value = ofEntry[1];
			// Skip internal properties
			const skipProps = ["___materialize", "____impl", "____slothletInternal"];
			if (ArrayMethods.includes(skipProps, key)) {
				continue;
			}

			const childPath = path ? `${path}.${key}` : key;
			// Every member is the module's: an exported string or number is registered and claimed exactly like
			// an exported function (load-time registration already records primitives; this walk must agree).
			if (value !== undefined) {
				this.#confirm(moduleID, childPath, value, claims);

				// Recurse for objects (not functions with properties), but not into a node that fronts a module's own
				// Proxy: its members are the Proxy's to answer, and they are read only when the program reads them, as in
				// plain JavaScript. Walking them ran the Proxy's traps at load in eager mode only — a lazy node is never
				// walked below — so what the module's own code saw differed by mode.
				if (value !== null && typeof value === "object" && !Arrays.isArray(value) && !frontsUserProxy(value)) {
					this.registerSubtree(value, moduleID, childPath, { collisionMode, visited, top: false });
				}
			}
		}
	}

	/**
	 * One {@link OwnershipManager#registerSubtree} registration, optionally claiming the path (#524).
	 * @param {string} moduleID - Module identifier (owner).
	 * @param {string} apiPath - API path to register.
	 * @param {*} value - The value at the path.
	 * @param {boolean} claim - Whether `moduleID`'s content is what is live at the path, so its entry must
	 *   become the path's current owner.
	 * @returns {void}
	 * @private
	 */
	#confirm(moduleID, apiPath, value, claim) {
		// A replacing add claims the entries its nodes already have; the node's own construction registers it, so the walk makes none
		// (an entry made here would hold the node strongly).
		if (claim && value !== null && (typeof value === "object" || typeof value === "function")) {
			if (ArrayMethods.find(MapMethods.get(this.pathToModule, apiPath) ?? [], (entry) => entry.moduleID === moduleID) === undefined) return;
		}
		this._touch();
		const entry = this.register({
			moduleID,
			apiPath,
			value,
			source: REGISTRATION_SOURCE_CONFIRM,
			collisionMode: "merge",
			filePath: null
		});
		// The walk goes in key order: that is the order of the members within the add.
		if (entry) entry.n = ++this._n;
		if (!claim || !entry) return;
		entry.isMergeLoss = false;
		// Claimed: the module's content is live at the path again.
		delete entry.shadowedBy;
		const stack = MapMethods.get(this.pathToModule, apiPath);
		const index = ArrayMethods.indexOf(stack, entry);
		if (index !== stack.length - 1) {
			listSplice(stack, index, 1);
			listPush(stack, entry);
		}
	}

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
	snapshotModuleEntries(moduleID) {
		const snapshot = new Map();
		for (const path of setValues(MapMethods.get(this.moduleToPath, moduleID))) {
			const entry =
				MapMethods.get(this.pathToModule, path) == null
					? /* v8 ignore next */ undefined
					: ArrayMethods.find(MapMethods.get(this.pathToModule, path), (candidate) => candidate.moduleID === moduleID);
			// `entry` is always found here: a path present in moduleToPath[moduleID] always has a matching
			// pathToModule entry, because register(), removePath() and unregister() update both maps in
			// lockstep. The `!entry` arm is a defensive floor against a map desync no public path produces
			// (reproducing it would require hand-corrupting the internal maps — a tautology, not a test).
			/* v8 ignore if */
			if (!entry) continue;
			MapMethods.set(snapshot, path, {
				...valueFields(entry),
				filePath: entry.filePath,
				exportPath: entry.exportPath ?? null,
				memberExportPaths: entry.memberExportPaths ?? null,
				source: entry.source,
				isMergeLoss: entry.isMergeLoss,
				seq: entry.seq,
				mode: entry.mode,
				mount: entry.mount
			});
		}
		return snapshot;
	}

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
	restoreEntry(moduleID, apiPath, snapshot) {
		this._touch();
		const entry =
			MapMethods.get(this.pathToModule, apiPath) == null
				? undefined
				: ArrayMethods.find(MapMethods.get(this.pathToModule, apiPath), (candidate) => candidate.moduleID === moduleID);
		if (!entry) return;
		restoreValue(entry, snapshot);
		// The restored value is what is live at the path again, so the Proxy mark follows it (#1627): a candidate's
		// overwrite could have set or cleared it, and the restore puts both back together. Unlike register()'s
		// duplicate branch there is no value-less touch to respect — the restore overwrites the value outright, and
		// an entry whose value is nothing never legitimately carries the mark.
		// The mark is read from the entry after the restore, not from the snapshot: a weakly held entry's snapshot
		// carries no value of its own, and restoreValue puts back the value the entry holds again.
		const restored = entry.value;
		entry.frontsUserProxy = restored !== undefined && restored !== null && typeof restored === "object" && frontsUserProxy(restored);
		entry.filePath = snapshot.filePath;
		entry.exportPath = snapshot.exportPath ?? null;
		entry.memberExportPaths = snapshot.memberExportPaths ?? null;
		entry.source = snapshot.source;
		entry.isMergeLoss = snapshot.isMergeLoss;
		// The place the entry had in the order, which a replacing add that was abandoned moved.
		if (snapshot.seq !== undefined) {
			entry.seq = snapshot.seq;
			entry.mode = snapshot.mode;
			entry.mount = snapshot.mount;
		}
	}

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
	snapshotPathEntry(apiPath, moduleID) {
		const entry =
			MapMethods.get(this.pathToModule, apiPath) == null
				? undefined
				: ArrayMethods.find(MapMethods.get(this.pathToModule, apiPath), (candidate) => candidate.moduleID === moduleID);
		if (!entry) return undefined;
		return {
			...valueFields(entry),
			filePath: entry.filePath,
			exportPath: entry.exportPath ?? null,
			memberExportPaths: entry.memberExportPaths ?? null,
			source: entry.source,
			isMergeLoss: entry.isMergeLoss,
			seq: entry.seq,
			mode: entry.mode,
			mount: entry.mount
		};
	}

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
	revertSpeculativeSubtree(api, moduleID, path, priorEntries, visited = new WeakSet()) {
		// A callable leaf (a function-typed wrapper proxy) is a common top-level shape here — unlike
		// registerSubtree()'s callers, which only ever pass its own already-`typeof === "object"`
		// children recursively, addApiComponent's cleanup call passes `apiToMerge` directly, which is
		// frequently a Rule-13-hoisted callable. Excluding functions here would silently no-op the
		// exact case this method exists for.
		if (!api || (typeof api !== "object" && typeof api !== "function")) return;

		// Prevent infinite recursion on circular references
		if (WeakSetMethods.has(visited, api)) {
			return;
		}
		WeakSetMethods.add(visited, api);

		const revert = (revertPath) => {
			const prior = MapMethods.get(priorEntries, revertPath);
			if (prior) {
				this.restoreEntry(moduleID, revertPath, prior);
			} else {
				this.removePath(revertPath, moduleID);
			}
		};

		// Revert this level if path exists
		if (path) {
			revert(path);
		}

		// Recursively revert children
		for (let ofIndex = 0, ofList = Objects.entries(api); ofIndex < ofList.length; ofIndex++) {
			const ofEntry = ofList[ofIndex],
				key = ofEntry[0],
				value = ofEntry[1];
			// Skip internal properties
			const skipProps = ["___materialize", "____impl", "____slothletInternal"];
			if (ArrayMethods.includes(skipProps, key)) {
				continue;
			}

			const childPath = path ? `${path}.${key}` : key;
			// Primitive members included, as registerSubtree() registers them.
			if (value !== undefined) {
				revert(childPath);

				// Recurse for objects (not functions with properties), but not into a node that fronts a module's own
				// Proxy, exactly as registerSubtree() does not: walking it ran the Proxy's traps on a rejected
				// candidate (#1627). Nothing was registered under the Proxy, so there is nothing under it to revert.
				if (value !== null && typeof value === "object" && !Arrays.isArray(value) && !frontsUserProxy(value)) {
					this.revertSpeculativeSubtree(value, moduleID, childPath, priorEntries, visited);
				}
			}
		}
	}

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
	revertSpeculativeState(moduleID, priorEntries) {
		this._touch();
		for (let ofIndex = 0, ofList = setToArray(MapMethods.get(this.moduleToPath, moduleID)); ofIndex < ofList.length; ofIndex++) {
			const path = ofList[ofIndex];
			const prior = MapMethods.get(priorEntries, path);
			if (prior) {
				this.restoreEntry(moduleID, path, prior);
			} else {
				this.removePath(path, moduleID);
			}
		}
	}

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
	snapshotStacks(apiPath) {
		const prefix = apiPath === "." ? "" : apiPath;
		const snapshot = new Map();
		for (const ofEntry of mapEntries(this.pathToModule)) {
			const path = ofEntry[0],
				stack = ofEntry[1];
			if (prefix === "" || path === prefix || StringMethods.startsWith(path, `${prefix}.`)) {
				MapMethods.set(
					snapshot,
					path,
					mapList(stack, (entry) => ({ entry, isMergeLoss: entry.isMergeLoss }))
				);
			}
		}
		return snapshot;
	}

	/**
	 * The module that owned a path in a {@link OwnershipManager#snapshotStacks} snapshot.
	 * @param {Array<{entry: Object, isMergeLoss: boolean}>|undefined} prior - One path's snapshotted stack.
	 * @returns {string|undefined} The owning moduleID, or undefined when the path had no stack.
	 * @public
	 */
	snapshotOwner(prior) {
		if (!prior || prior.length === 0) return undefined;
		for (let i = prior.length - 1; i >= 0; i--) {
			if (!prior[i].isMergeLoss) return prior[i].entry.moduleID;
		}
		// Defensive floor, as in #currentEntry: register() never leaves a stack all merge-losses.
		/* v8 ignore next */
		return prior[prior.length - 1].entry.moduleID;
	}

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
	 * goes beneath them. Paths the reloaded modules owned are left as the rebuild registered them.
	 */
	restoreStacks(snapshot, moduleIDs) {
		this._touch();
		for (const ofEntry of mapEntries(snapshot)) {
			const path = ofEntry[0],
				prior = ofEntry[1];
			if (SetMethods.has(moduleIDs, this.snapshotOwner(prior))) continue;
			const stack = MapMethods.get(this.pathToModule, path);
			if (!stack) continue;
			const kept = filterList(prior, ({ entry }) => ArrayMethods.includes(stack, entry));
			const keptEntries = setFrom(mapList(kept, ({ entry }) => entry));
			const added = filterList(stack, (entry) => !SetMethods.has(keptEntries, entry));
			for (let ofIndex = 0, ofList = kept; ofIndex < ofList.length; ofIndex++) {
				const { entry, isMergeLoss } = ofList[ofIndex];
				entry.isMergeLoss = isMergeLoss;
			}
			Reflect.apply(
				ArrayMethods.splice,
				undefined,
				concatLists(
					[stack],
					concatLists(
						[0, stack.length],
						added,
						mapList(kept, ({ entry }) => entry)
					)
				)
			);
		}
	}

	/**
	 * Clear all ownership data
	 * @public
	 */
	clear() {
		this._touch();
		MapMethods.clear(this.moduleToPath);
		MapMethods.clear(this.pathToModule);
		SetMethods.clear(this._unregisteredModules);
		MapMethods.clear(this.moduleEndpoints);
		MapMethods.clear(this.moduleMounts);
		MapMethods.clear(this.placementModes);
		MapMethods.clear(this.exportIndex);
		MapMethods.clear(this.moduleAdds);
		MapMethods.clear(this.children);
		MapMethods.clear(this.writes);
		this._seq = 1;
		this._n = 0;
	}

	/**
	 * Export ownership state for preservation during reload
	 * @returns {Object} Serializable ownership state
	 * @public
	 */
	exportState() {
		return {
			moduleToPath: mapList(mapEntriesToArray(this.moduleToPath), (entry5) => {
				const id = entry5[0],
					paths = entry5[1];
				return [id, setToArray(paths)];
			}),
			// The lists and the layers are copies: an entry or a layer recorded after the export is not in it. An entry stays the one
			// entry, since the hold of one that holds its value weakly is kept by its identity (see keepHold), and a hold that is
			// let go of later is let go of in every copy.
			pathToModule: mapList(mapEntriesToArray(this.pathToModule), (entry4) => [entry4[0], mapList(entry4[1], (entry) => entry)]),
			moduleAdds: mapList(mapEntriesToArray(this.moduleAdds), (entry6) => [
				entry6[0],
				mapList(mapEntriesToArray(entry6[1]), (mark) => [mark[0], { ...mark[1] }])
			]),
			writes: mapList(mapEntriesToArray(this.writes), (entry7) => [
				entry7[0],
				mapList(mapEntriesToArray(entry7[1]), (keyed) => [keyed[0], mapList(keyed[1], (layer) => ({ ...layer }))])
			]),
			seq: this._seq,
			n: this._n
		};
	}

	/**
	 * Import ownership state from exported data
	 * @param {Object} state - Previously exported state
	 * @public
	 */
	importState(state) {
		this._touch();
		// Clear current state
		this.clear();

		// Restore moduleToPath
		// `state` is what exportState() made: arrays of [key, value] entries.
		for (let i = 0; i < state.moduleToPath.length; i++) {
			MapMethods.set(this.moduleToPath, state.moduleToPath[i][0], setFrom(state.moduleToPath[i][1]));
		}

		// Restore pathToModule
		for (let i = 0; i < state.pathToModule.length; i++) {
			MapMethods.set(this.pathToModule, state.pathToModule[i][0], state.pathToModule[i][1]);
			this.#linkPath(state.pathToModule[i][0]);
		}
		// The layers' places and the writes, when the state carries them (an older export has none).
		for (let i = 0; i < (state.moduleAdds ?? []).length; i++) {
			MapMethods.set(this.moduleAdds, state.moduleAdds[i][0], mapFrom(state.moduleAdds[i][1]));
		}
		for (let i = 0; i < (state.writes ?? []).length; i++) {
			MapMethods.set(this.writes, state.writes[i][0], mapFrom(state.writes[i][1]));
		}
		if (typeof state.seq === "number") this._seq = state.seq;
		if (typeof state.n === "number") this._n = state.n;
	}
}
