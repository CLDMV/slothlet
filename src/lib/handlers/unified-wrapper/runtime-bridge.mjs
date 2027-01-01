/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/handlers/unified-wrapper/runtime-bridge.mjs
 *	@Date: 2026-11-25T00:00:00-08:00 (1795593600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:42:23-08:00 (1798825343)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Runtime bridge layer of the wrapper: the `self` and `context` a runtime exports.
 *
 * Both runtimes (async and live) export a `self` (an object form and a callable one, #803) and a `context`, Proxies
 * whose traps read the running call's store and hand what they read through the wrapper's views. The traps are the
 * same for both; what differs is how a runtime finds the store a trap reads and who it reads as, which the runtime hands
 * in as a {@link RuntimeAccess}. A runtime takes its finished Proxies from {@link runtimeTraps}.
 *
 *
 * Upward services: none; this layer reads only layers below it and the table's own entries.
 * @module @cldmv/slothlet/handlers/unified-wrapper/runtime-bridge
 * @internal
 */
import { SlothletError } from "#errors";
import { refuseStructureClose, isFixedDefinition } from "#helpers/structure-close";
import { internals as brandRecordInternals } from "#handlers/unified-wrapper/brand-record";
import {
	FunctionMethods,
	Map,
	MapMethods,
	NativeProxy,
	Reflect,
	setFrom,
	SetMethods,
	String,
	concatLists,
	mapEntries,
	WeakMap,
	WeakSet,
	WeakSetMethods,
	WeakMapMethods,
	ArrayMethods,
	TypeError,
	listPush,
	Arrays
} from "#helpers/intrinsics";
import { ownBindingsRefusal } from "#helpers/instance-imports";
import { isSelfToJSONProxy, selfToJSONProxy } from "#helpers/self-tojson";
import { segmentsOf } from "#helpers/segments";
import { identityCeilings } from "#handlers/trusted-root";
import { isBoxedPrimitive } from "#helpers/clone-context";
import { checkFrameworkScript } from "#helpers/framework-hashes";
// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();

// This file's share of #handlers/unified-wrapper/brand-record's internal bindings (taken once, as it loads).
const { delegateFront } = brandRecordInternals("lib/handlers/unified-wrapper/runtime-bridge");

/**
 * Bindings of the other parts of the wrapper this file uses, taken from the wrapper's method table when the chain is
 * registered (see `WrapperBase.linkLayer`), before any wrapper exists.
 */
let trustedRootOwn,
	readerDescriptor,
	contextRead,
	RUNTIME_CONTEXTS,
	selfChangeTarget,
	selfFrameworkView,
	selfReadAsDefiner,
	selfView,
	unwrapSelfView,
	RUNTIME_CALLABLE_SELVES,
	RUNTIME_SELVES,
	SELF_FRAMEWORK_ROOTS,
	frameDefiner,
	readAtLoadingTopLevel,
	makerInstanceID,
	readOnBehalf,
	CROSSINGS,
	readGatingOn,
	isSlothletValue,
	CONTEXT_HOST_VALUES,
	CONTEXT_WRITERS,
	isRefusal,
	SNAPSHOT_OMIT,
	resultViews,
	moduleProxyShapeEntry,
	rootGate,
	viewRecord,
	WALK_SHAPES;
/** The registered `UnifiedWrapper`: the only class this layer's constructor builds for. @type {Function|undefined} */
let realClass;

/**
 * How a runtime finds the store its `self` and `context` read, and who reads through them.
 * @typedef {object} RuntimeAccess
 * @property {function(object=): (object|null)} current - The store of the call `self` reads for, holding a `self`, or
 *   null. Given an object, the runtime may leave on it what it resolved (`store`, `identity`) for {@link access} and
 *   {@link hostFlow}.
 * @property {function(): (object|null)} store - The store `context` reads, or null.
 * @property {function(): (string|null)} loadingInstance - The instance whose file is loading in a store of its own
 *   with no call running, whose code then reads `self` as its definer; null when the runtime has none.
 * @property {function(PropertyKey): void} refuseUnknown - Refuse a read of `self` no call accounts for, before the
 *   read is refused for having no context (the live runtime's permission check); a no-op where there is none.
 * @property {function(object, object): boolean} hostFlow - Whether the store is one the host opened (`run()` /
 *   `scope()`) with no module call running.
 * @property {function(object): (object|null)} access - The access a read of a member hands the view it builds, from
 *   what {@link current} resolved, or null.
 * @property {symbol} bindKey - The key the binder of an instance's own `self` is read under (#803).
 * @property {Function} bind - That binder.
 */

/**
 * The root members of the framework's own: what `self` hands out under these names is a view of the framework member.
 * @type {Set<string>}
 * @private
 */
const FRAMEWORK_SELF_ROOTS = setFrom(["slothlet", "shutdown", "destroy"]);

/**
 * The plain data `JSON.stringify` writes for a value read through `self`, as the reader may read it (#803): each
 * member the reader is refused (its read, its description, or the `toJSON` the serialization looks up on it) is left
 * out, as a listing leaves it out, and never thrown for. An array element refused is written as `null`, where JSON
 * writes a member with no value. Everything else is what JSON does: `toJSON` is called with the member's key, a
 * function, a symbol and `undefined` are left out, a boxed primitive and a primitive are kept for JSON to write, and a
 * cycle throws the `TypeError` JSON throws.
 * @param {*} value - The value.
 * @param {string} key - Its key in its holder.
 * @param {Array<object>} stack - The objects being written, outermost first.
 * @param {boolean} [skipToJSON=false] - Do not look up `toJSON` on the value itself (it is the root being written).
 * @param {string[]|null} [code=null] - The keys whose read ran a getter at THIS node, added to when given, so the
 *   view over the node's data decides them for the read of their path and the call of their holder, as a node read
 *   decides a getter. Each node's keys are its own: a nested node's getters are decided at the nested node's view,
 *   never at the root's, and a name a nested getter shares with a top-level data member stays data at the top.
 * @param {string} [path=""] - The api path the node's data stands at, its members named under.
 * @param {Map<object, {path: string, code: Set<string>, proxy: boolean}>|null} [marks=null] - What the data of each
 *   nested node stands for, by that data, added to when given (the root's own keys travel in `code`).
 * @returns {*} The data, or {@link SNAPSHOT_OMIT}.
 * @private
 */
function jsonSnapshot(value, key, stack, skipToJSON = false, code = null, path = "", marks = null) {
	if (!skipToJSON && value !== null && (typeof value === "object" || typeof value === "function")) {
		let toJSON;
		try {
			toJSON = value.toJSON;
		} catch (error) {
			if (!isRefusal(error)) throw error;
		}
		if (typeof toJSON === "function") {
			try {
				value = Reflect.apply(toJSON, value, [key]);
			} catch (error) {
				if (!isRefusal(error)) throw error;
				return SNAPSHOT_OMIT;
			}
		}
	}
	if (value === undefined || typeof value === "function" || typeof value === "symbol") return SNAPSHOT_OMIT;
	if (value === null || typeof value !== "object" || isBoxedPrimitive(value)) return value;
	if (ArrayMethods.includes(stack, value)) throw new TypeError("Converting circular structure to JSON");
	listPush(stack, value);
	try {
		if (Arrays.isArray(value)) {
			const out = [];
			const length = value.length;
			for (let i = 0; i < length; i++) {
				let element;
				try {
					// An element's own getters are its own node's to mark: each element collects into an array of its own,
					// and an array node holds none of its own (its members are plain values).
					element = jsonSnapshot(
						value[i],
						String(i),
						stack,
						false,
						code !== null ? [] : null,
						path === "" ? String(i) : `${path}.${i}`,
						marks
					);
				} catch (error) {
					if (!isRefusal(error)) throw error;
					element = SNAPSHOT_OMIT;
				}
				listPush(out, element === SNAPSHOT_OMIT ? null : element);
			}
			if (marks !== null && path !== "") MapMethods.set(marks, out, moduleProxyShapeEntry(path, setFrom([]), value));
			return out;
		}
		const out = {};
		for (let ofIndex = 0, ofList = Reflect.ownKeys(value); ofIndex < ofList.length; ofIndex++) {
			const name = ofList[ofIndex];
			if (typeof name !== "string") continue;
			let member;
			try {
				const descriptor = Reflect.getOwnPropertyDescriptor(value, name);
				if (!descriptor?.enumerable) continue;
				if (code !== null && typeof descriptor.get === "function") {
					// A view over a held serialization describes a member it has not handed yet as a read of itself
					// (#2418): that accessor is the view's own hand-out, not the module's code. The member is code
					// when the view decides it as code — a key the walk that built the data read as code, or an
					// accessor the object behind the view holds — and data the view stands over otherwise.
					const record = viewRecord === undefined ? undefined : viewRecord(value);
					if (record === undefined) {
						listPush(code, name);
					} else {
						const held = Reflect.getOwnPropertyDescriptor(record.value, name);
						if ((record.code !== null && SetMethods.has(record.code, name)) || held === undefined || !("value" in held))
							listPush(code, name);
					}
				}
				const got = value[name];
				member = jsonSnapshot(got, name, stack, false, code !== null ? [] : null, path === "" ? name : `${path}.${name}`, marks);
			} catch (error) {
				if (!isRefusal(error)) throw error;
				continue;
			}
			if (member !== SNAPSHOT_OMIT) out[name] = member;
		}
		// What the data stands for travels with it, in the record every walk's shape carries.
		if (code !== null && marks !== null && path !== "") {
			MapMethods.set(marks, out, moduleProxyShapeEntry(path, setFrom(code), value));
		}
		return out;
	} finally {
		ArrayMethods.pop(stack);
	}
}

/**
 * The `toJSON` `self` answers for an api whose root is an object and has no `toJSON` member of its own (#803): the
 * data `JSON.stringify(api)` gives the host, read as the reader is (see {@link jsonSnapshot}), ended in the view over
 * it, which decides each member by the root's own paths for whoever reads it now — so what one reader is refused is
 * not missing for another who may read it, and a member a reader is refused is absent for it, under both
 * attributions. A refusal of a member the reader did not name never throws here; a read of that member by name still
 * does.
 * @this {object} The `self` being written.
 * @param {string} [key] - The key JSON passes.
 * @returns {*} The view over the data, or the data when no instance can be placed for it or nothing gates it now.
 * @internal
 */
function selfToJSON(key) {
	const code = [];
	const marks = new Map();
	const data = jsonSnapshot(this, typeof key === "string" ? key : "", [], true, code, "", marks);
	if (data === SNAPSHOT_OMIT) return undefined;
	// The data is what a view decides for whoever reads it now (see `resultViews`): what the maker of the snapshot was
	// denied is not missing for a reader who may read it, and a member a reader is refused is absent by the root's own
	// paths, under both attributions. A getter key the snapshot ran is the view's to decide for read and call. An
	// instance the frames cannot place keeps the plain data, as before.
	const definer = frameDefiner();
	const leaf = definer === null || definer === undefined ? null : (definer.wrapper ?? definer.leaves?.[0] ?? null);
	const slothlet = leaf === null ? null : leaf.____slothlet;
	if (slothlet === null || slothlet === undefined) return data;
	// Nothing gates the data when the gating is off now: it goes out as the plain snapshot, with no shape marked on
	// it, so a shape of this walk never stands on data a reader holds past the call.
	const gates = slothlet.handlers?.permissionManager;
	if (!readGatingOn(gates)) return data;
	WeakMapMethods.set(WALK_SHAPES, data, { path: "", code: setFrom(code) });
	for (const ofEntry of mapEntries(marks)) {
		WeakMapMethods.set(WALK_SHAPES, ofEntry[0], ofEntry[1]);
	}
	// The self form is what the api hands whoever serializes it: the getters of it run as the reader the view was
	// made for (#2418).
	const viewed = resultViews(rootGate(slothlet), data, "", [undefined], null, true);
	const handedRecord = viewRecord(viewed);
	if (handedRecord !== undefined) handedRecord.handed = true;
	return viewed;
}

/**
 * The `toJSON` the `self` proxy answers for an object root: the view route ({@link selfToJSON}) while the store's own
 * instance reads what it gates, the plain data otherwise — the instance the frames would place is only ever asked to
 * gate, so with nothing to gate the placement and the marking are waste on every serialization. The plain route asks
 * the gating again when it runs: a `toJSON` grabbed while a gating window was off is decided again once the window is
 * on, as a view held from before is. The route is decided by the `this` the held function runs on: a self proxy of
 * any of the store's forms takes the view route; a `this` that is not one serializes as plain data.
 * @param {object} ctx - The store active where `toJSON` is read: the one whose instance's gating `resultViews` would
 *   consult, since the frames place the code that serializes, and that code runs in this store.
 * @returns {function(string=): *} The `toJSON` to hand out.
 * @internal
 */
function selfToJSONFor(ctx) {
	const pm = ctx?.slothlet?.handlers?.permissionManager;
	if (readGatingOn(pm)) return selfToJSON;
	return function slothlet_selfToJSONPlain(key) {
		const gates = ctx?.slothlet?.handlers?.permissionManager;
		if (readGatingOn(gates) && isSelfToJSONProxy(this)) return Reflect.apply(selfToJSON, this, [key]);
		const data = jsonSnapshot(this, typeof key === "string" ? key : "", [], true);
		return data === SNAPSHOT_OMIT ? undefined : data;
	};
}

/**
 * Record the module storing a value in the runtime `context`, so another module reading it gets it as a value that
 * module handed it ({@link contextRead}). What the host stores, and what a module stores again after reading it
 * from the host, is the host's and is recorded for no one.
 * @param {object} ctx - The active context store.
 * @param {*} value - The value being stored.
 * @returns {void}
 * @internal
 *
 * @example
 * contextWritten(ctx, value);
 * ctx.context[prop] = value;
 */
function contextWritten(ctx, value) {
	if (value === null || (typeof value !== "object" && typeof value !== "function")) return;
	const writer = ctx?.currentWrapper;
	if (!writer?.____slothletInternal || !WeakSetMethods.has(trustedRootOwn.genuineWrappers, writer)) return;
	// A view keeps where its value came from; slothlet's own values are handed out their own way.
	if (WeakMapMethods.has(CROSSINGS, value) || isSlothletValue(value)) return;
	if (WeakSetMethods.has(CONTEXT_HOST_VALUES, value) || WeakMapMethods.has(CONTEXT_WRITERS, value)) return;
	WeakMapMethods.set(CONTEXT_WRITERS, value, writer);
}

/**
 * A member of the runtime `context` read by code a module handed out while no call runs (the host running a closure, a
 * method of returned data, a generator): read in the context of the instance its definer belongs to, as `self` is
 * ({@link selfReadAsDefiner}), so the code reads the context it was made in instead of nothing. Code whose
 * definer the frames cannot tell, the host's own code, and any code while `provenance` is off, read nothing.
 * @param {object} contextProxy - The runtime's `context`.
 * @param {string|symbol} prop - The member read.
 * @returns {*} The member, or undefined.
 * @internal
 *
 * @example
 * if (!ctx) return contextReadAsDefiner(context, prop);
 */
function contextReadAsDefiner(contextProxy, prop) {
	const definer = frameDefiner();
	if (definer === null || definer.unplaced) return undefined;
	const leaf = definer.wrapper ?? definer.leaves[0];
	const slothlet = leaf?.____slothlet;
	if (slothlet?.handlers?.permissionManager?.isEnabled?.() && slothlet.config?.permissions?.caller?.provenance === false) return undefined;
	const contextManager = slothlet?.contextManager;
	const instanceID = contextManager?.runInContext ? makerInstanceID(slothlet) : null;
	if (instanceID === null) return undefined;
	const read = MapMethods.get(RUNTIME_CONTEXTS, contextManager) ?? contextProxy;
	return readOnBehalf(undefined, () =>
		contextManager.runInContext(instanceID, () => read[prop], undefined, [], leaf, true, false, null, null, false, true)
	);
}

/**
 * Refuse replacing one of the framework's root members (`self.slothlet`, `self.shutdown`, `self.destroy`)
 * through the runtime `self` (#625); a definition or deletion goes through {@link selfChangeTarget}.
 * While the permission system is on, module code meets the write rules first; the names are reserved for
 * everyone, so the assignment is refused either way, in an isolated scope as outside one.
 *
 * @param {object} slothlet - Instance the change is made on.
 * @param {string|symbol} prop - Member of `self` changed.
 * @returns {void}
 * @throws {SlothletError} `PERMISSION_DENIED` when module code changes a framework root member the write
 *   rules protect, `LOOSE_SET_UNATTRIBUTED` when the live runtime cannot tell which call is executing, and
 *   `API_PATH_INVALID` for the reserved name otherwise.
 * @internal
 *
 * @example
 * assertFrameworkRootChange(ctx.slothlet, "slothlet"); // throws inside a module call
 */
function assertFrameworkRootChange(slothlet, prop) {
	if (typeof prop !== "string" || !SetMethods.has(SELF_FRAMEWORK_ROOTS, prop)) return;
	if (slothlet.handlers.apiManager.frameworkProtected()) {
		const identity = slothlet.contextManager?.getCallerIdentity?.(slothlet.instanceID);
		if (identity?.unresolved) {
			throw new slothlet.SlothletError("LOOSE_SET_UNATTRIBUTED", { path: segmentsOf(prop) });
		}
		// Code a caller supplied to another module's call changes it only where every module it acts for may (#597).
		if (identity?.currentWrapper) {
			for (
				let ofIndex = 0, ofList = concatLists([identity.currentWrapper], identityCeilings(identity));
				ofIndex < ofList.length;
				ofIndex++
			) {
				const writer = ofList[ofIndex];
				slothlet.handlers.apiManager.assertOwnedWrite([prop], writer);
			}
		}
	}
	// A reserved name, refused whoever assigns it, including inside an isolated scope, whose `self` takes the
	// assignment without reaching the api.
	slothlet.handlers.apiManager.normalizeApiPath([prop]);
}

/**
 * The targets of the callable `self` forms made for one instance's files: only these hold a function root's `prototype` fixed.
 * @type {WeakSet<Function>}
 * @private
 */
const OWN_TARGETS = new WeakSet();

/**
 * How each runtime's shared `self` forms read the running call's context: what {@link selfReadAsDefiner} hands a trap's
 * `use` is the `self` of the runtime the definer's instance runs, and the context it set up is read through that
 * runtime's stores, not through those of the runtime whose `self` was touched (#1762).
 * @type {WeakMap<object, Function>}
 * @private
 */
const RUNTIME_READERS = new WeakMap();

/**
 * Build a runtime's `self` (both forms) and `context`, and register them for reads made while no call runs (#726).
 * @param {object} contextManager - The runtime's context manager.
 * @param {RuntimeAccess} runtime - How the runtime reads its stores.
 * @returns {{objectSelf: object, callableSelf: Function, makeCallable: function(): Function, context: object}} The Proxies.
 * @internal
 *
 * @example
 * const { objectSelf, callableSelf, context } = runtimeTraps(asyncRuntime, access);
 */
function runtimeTraps(contextManager, runtime) {
	const { current: runningContext, store, loadingInstance, refuseUnknown, hostFlow, access, bindKey, bind } = runtime;
	// A file's own top level, while the file loads, has no `self` whatever store its flow holds (#1696): code it queued
	// (a microtask) and code it handed a leaf to run (a closure, which runs as the code that made it, #717) are its own
	// code too, so the store a leaf call it made left behind, or the node an earlier load left at its path, never gives
	// them one. The innermost code running tells it, as frame placement tells a definer from the leaf it handed code to:
	// a leaf's own code keeps its `self`.
	const current = (resolved) => (readAtLoadingTopLevel() ? null : runningContext(resolved));

	/**
	 * The api root a `self` handed to a trap's `use` stands for now: read through the runtime that `self` belongs to,
	 * which is the definer's (see {@link RUNTIME_READERS}).
	 * @param {object} self - The `self` handed to `use`.
	 * @returns {*} The root, or nothing.
	 */
	const rootOf = (self) => (WeakMapMethods.get(RUNTIME_READERS, self) ?? current)(null)?.self;

	/**
	 * What `self` hands out for a member read off the api root.
	 * @param {PropertyKey} prop - The member.
	 * @param {*} value - Its value.
	 * @param {object|null} [resolved=null] - What {@link current} resolved for the read.
	 * @returns {*} The view.
	 */
	const selfMember = (prop, value, resolved = null) => {
		if (typeof prop !== "string") return value;
		if (SetMethods.has(FRAMEWORK_SELF_ROOTS, prop)) return selfFrameworkView(value);
		return selfView(value, undefined, null, resolved === null ? null : access(resolved));
	};

	/**
	 * Whose code is touching `self`: the one answer every trap of it takes first. Module code that no call accounts for
	 * (a function a module handed out, run while no call runs, or run by the host inside a flow it opened) acts as its
	 * definer, told by its frames: `use` is made as that module, with the context of an ordinary call of it, so what it is
	 * given (a value, a refusal and its code) is what an ordinary call of the module gets. The host's own code in such a
	 * flow, and a module's own call, are not it: they get null and go on as before.
	 * @param {PropertyKey} prop - The member touched, named in a refusal.
	 * @param {function(object): *|null} [use] - What to do with `self` as the module; null reads `prop` of it.
	 * @param {boolean} [outsideAnyFlow=true] - Whether code running with no context at all is taken as its definer too (a read is;
	 *   a change with no context keeps being refused as it was).
	 * @returns {{ctx: object|null, resolved: object, read: {value: *}|null, atTopLevel?: boolean}} The context, what `use` gave as
	 *   the module, and whether the code touching `self` is a loading file's own top level.
	 */
	const asDefiner = (prop, use = null, outsideAnyFlow = true) => {
		const resolved = {};
		// What {@link current} answers, with the top-level read kept: a file's own top level is no definer of anything, and
		// is given no `self` to read or change as one (#1696).
		const atTopLevel = readAtLoadingTopLevel();
		const ctx = atTopLevel ? null : runningContext(resolved);
		if (atTopLevel) return { ctx, resolved, read: null, atTopLevel };
		// Code a module handed out, run while no call runs, reads `self` as its definer, told by its frames (#726).
		// Code a file started while it loaded has a store of its own: without a module to run as, it has no `self`.
		// Another instance's code running in that flow (a function an instance built by the loading file handed
		// out) is not the load's: it is read as its definer, as with no store.
		if (!ctx) return { ctx, resolved, read: outsideAnyFlow ? selfReadAsDefiner(objectSelf, prop, loadingInstance(), null, use) : null };
		// A flow the host opened (`run()` / `scope()`) names no module. A module's code running in it (a function it
		// handed out, run by the host there) still reads `self` as its definer; the host's own code reads it as the host.
		return { ctx, resolved, read: hostFlow(ctx, resolved) ? selfReadAsDefiner(objectSelf, prop, null, ctx.parentInstanceID, use) : null };
	};

	/**
	 * The own keys of `self` for a reader: those of the root it reads, and the `prototype` its target holds fixed.
	 * @param {*} root - The api root the reader reads, or nothing.
	 * @param {object} target - The target of the trap.
	 * @returns {Array<string|symbol>} The keys.
	 */
	const ownKeysOf = (root, target) => {
		if (!root) return [];
		const keys = Reflect.ownKeys(root);
		// A `prototype` the target holds fixed is listed whatever the root is now (proxy invariant).
		if (Reflect.getOwnPropertyDescriptor(target, "prototype")?.configurable === false && !ArrayMethods.includes(keys, "prototype")) {
			listPush(keys, "prototype");
		}
		return keys;
	};

	/**
	 * How `self` describes a member for a reader (see the `getOwnPropertyDescriptor` trap).
	 * @param {*} root - The api root the reader reads, or nothing.
	 * @param {object} target - The target of the trap.
	 * @param {PropertyKey} prop - The member.
	 * @returns {PropertyDescriptor|undefined} The description.
	 */
	const describeOwn = (root, target, prop, slothlet) => {
		if (!root) return undefined;
		let desc = Reflect.getOwnPropertyDescriptor(root, prop);
		// A function root's `prototype` (writable, not configurable) is described so through a `self` made for one instance:
		// its target holds it fixed from the first description, as the root's own does (#1656). The value is never read from
		// the target. The `self` the host and other code share is never given one, and a class root's `prototype`, which is
		// one value for no two readers, is described as a class node describes it.
		if (
			prop === "prototype" &&
			desc &&
			"value" in desc &&
			desc.configurable === false &&
			desc.writable === true &&
			WeakSetMethods.has(OWN_TARGETS, target)
		) {
			const value = selfMember(prop, desc.value);
			if (!Reflect.getOwnPropertyDescriptor(target, prop) && Reflect.isExtensible(target)) {
				Reflect.defineProperty(target, prop, {
					__proto__: null,
					value: undefined,
					writable: true,
					enumerable: false,
					configurable: false
				});
			}
			if (Reflect.getOwnPropertyDescriptor(target, prop)?.configurable === false) return { __proto__: null, ...desc, value };
		}
		// A fixed `prototype` the target holds stays described when the root is another kind after a reload.
		if (!desc && prop === "prototype") {
			const held = Reflect.getOwnPropertyDescriptor(target, prop);
			if (held && held.configurable === false) return held;
		}
		// An accessor is decided for the reader it is handed to (see rootReaderDescriptor): the root's own
		// description decided one it reports configurable already, and one the invariants bind — which the root
		// reports exactly as its target holds it, the engine requiring that of it — is decided here, over this
		// `self`'s own target, which holds none of it (#1921).
		if (desc && !("value" in desc) && desc.configurable === false && slothlet?.api) desc = readerDescriptor(slothlet, prop, desc, true);
		// If the property exists on root, return a descriptor that's always configurable
		// to avoid proxy invariant violations (since the proxy target is an empty object)
		if (desc) {
			return "value" in desc
				? { __proto__: null, ...desc, value: selfMember(prop, desc.value), configurable: true }
				: { __proto__: null, ...desc, configurable: true };
		}
		return undefined;
	};

	const selfTraps = {
		get(_, prop) {
			// The binder an instance's file is given its own `self` through (#803), answered whoever reads it.
			if (prop === bindKey) return bind;
			const { ctx, resolved, read, atTopLevel } = asDefiner(prop);
			// A file's own top level, while the file loads, runs before its leaves exist: it has no `self`, on a reload as on
			// the first load (#1696). Setup that needs the api belongs in a lifecycle routine.
			if (atTopLevel) throw new SlothletError("CONTEXT_NOT_ACTIVE_SELF", {});
			if (read) return read.value;
			if (!ctx) {
				refuseUnknown(prop);
				throw new SlothletError("CONTEXT_NOT_ACTIVE_SELF", {});
			}
			const value = ctx.self[prop];
			// An object root with no `toJSON` of its own serializes as `api` does for the host, less what the reader is
			// refused, which is left out rather than thrown for (#803).
			if (prop === "toJSON" && value === undefined && typeof ctx.self !== "function") return selfToJSONFor(ctx);
			return selfMember(prop, value, resolved);
		},
		ownKeys(target) {
			// Read as its definer, the keys are made of the definer's own `self` the same way: `target` is this trap's.
			const { ctx, read } = asDefiner("", (self) => ownKeysOf(rootOf(self), target));
			if (read) return read.value;
			return ownKeysOf(ctx?.self, target);
		},
		has(_, prop) {
			const { ctx, read } = asDefiner(prop, (self) => Reflect.has(self, prop));
			if (read) return read.value;
			if (!ctx) return false;
			return prop in ctx.self;
		},
		getOwnPropertyDescriptor(target, prop) {
			const { ctx, read } = asDefiner(prop, (self) => describeOwn(rootOf(self), target, prop));
			if (read) return read.value;
			return describeOwn(ctx?.self, target, prop, ctx?.slothlet);
		},
		// A change to `self` itself follows the rule a top-level `self.X = …` does and lands on the running
		// instance's api, never on the object behind `self`, which every module of every instance shares (#625).
		deleteProperty(_, prop) {
			const { ctx, read } = asDefiner(prop, (self) => Reflect.deleteProperty(self, prop), false);
			if (read) return read.value;
			if (!ctx) {
				throw new SlothletError("CONTEXT_NOT_ACTIVE_SELF", {});
			}
			return Reflect.deleteProperty(selfChangeTarget(ctx, prop), prop);
		},
		defineProperty(_, prop, descriptor) {
			const { ctx, read } = asDefiner(prop, (self) => Reflect.defineProperty(self, prop, descriptor), false);
			if (read) return read.value;
			if (!ctx) {
				throw new SlothletError("CONTEXT_NOT_ACTIVE_SELF", {});
			}
			const target = selfChangeTarget(ctx, prop);
			// A member `self` reported fixed would have to be fixed on that shared object: such a definition is refused. That
			// includes a new member whose descriptor leaves `configurable` out, which the language makes non-configurable.
			if (isFixedDefinition(target, prop, descriptor)) refuseStructureClose(ctx.slothlet, "STRUCTURE_CLOSE_WHERE_DEFINE_SELF", prop);
			if (descriptor.configurable === false) return false;
			if ("value" in descriptor) descriptor = { __proto__: null, ...descriptor, value: unwrapSelfView(descriptor.value) };
			return Reflect.defineProperty(target, prop, descriptor);
		},
		// `self` keeps its prototype and stays extensible: it is shared, so neither change could be confined to
		// one instance. The change is refused, after the rule for `self` as a whole has been applied.
		setPrototypeOf(_, proto) {
			const { ctx, read } = asDefiner("", (self) => Reflect.setPrototypeOf(self, proto), false);
			if (read) return read.value;
			// A kept `self` used where no call runs refuses as a definition there does: no instance is known there, so the
			// instance's option cannot apply.
			if (!ctx) throw new SlothletError("CONTEXT_NOT_ACTIVE_SELF", {});
			selfChangeTarget(ctx, null);
			return false;
		},
		preventExtensions() {
			const { ctx, read } = asDefiner("", (self) => Reflect.preventExtensions(self), false);
			if (read) return read.value;
			// A kept `self` used where no call runs closes nothing and answers as a definition there does. No instance is known
			// there, so the instance's option cannot apply.
			if (!ctx) throw new SlothletError("CONTEXT_NOT_ACTIVE_SELF", {});
			selfChangeTarget(ctx, null);
			if (Reflect.isExtensible(ctx.self)) refuseStructureClose(ctx.slothlet, "STRUCTURE_CLOSE_WHERE_CLOSING_SELF", "");
			return false;
		},
		set(_, prop, value) {
			// A view `self` handed out stands for its node: the node is what is stored (#625).
			value = unwrapSelfView(value);
			// Route through `apiManager.setOwnedProperty` so the assignment is
			// validated against the caller's owned apiPath. Falls back to a
			// direct `ctx.self[prop] = value` (Stage 1 behavior) if the slothlet
			// reference isn't available, so the silent-loss bug stays closed
			// even in unusual lifecycle states.
			const { ctx, read } = asDefiner(prop, (self) => Reflect.set(self, prop, value), false);
			if (read) return read.value;
			if (!ctx) {
				throw new SlothletError("CONTEXT_NOT_ACTIVE_SELF", {});
			}
			// Symbol-keyed writes (`self[sym] = …`) are never apiPaths — apiPaths
			// are dotted strings and ownership is path-based. Routing a symbol
			// through `setOwnedProperty(String(prop), …)` would stringify it to
			// "Symbol(…)" and set THAT string key instead of the symbol-keyed
			// property the assignment targeted. Write straight to `ctx.self` (a
			// full-isolation run's own api, or `boundApi`) so ordinary
			// JS semantics hold. A symbol is no api path of its own: the write is
			// held to the root of the tree, as a change to `self` as a whole is (#625).
			if (typeof prop === "symbol") {
				selfChangeTarget(ctx, prop);
				return Reflect.set(ctx.self, prop, value);
			}
			// A module never replaces the framework's namespace or root functions, isolated scope or not (#625).
			if (ctx.slothlet) assertFrameworkRootChange(ctx.slothlet, prop);
			// In a full-isolation run (`run()` / `scope()` with `isolation: "full"`, the default) `ctx.self` is the run's
			// own api (see the run layer): the write goes to it, which makes it through `apiManager.setOwnedProperty`
			// with every check the write below meets, and keeps it in the run.
			if (ctx.slothlet?.boundApi && ctx.self !== ctx.slothlet.boundApi) {
				return Reflect.set(ctx.self, prop, value);
			}
			const apiManager = ctx.slothlet?.handlers?.apiManager;
			if (apiManager && typeof apiManager.setOwnedProperty === "function") {
				// `currentWrapper` is the module currently executing (the one
				// doing `self.X = …`); `callerWrapper` is who *called* it.
				// Ownership is anchored to the currently executing module.
				// Code a caller supplied to another module's call writes as the supplier and every call of its ceiling,
				// and each of them has to own the path (#597).
				// The write's own answer: false when the root refuses it (closed, or a read-only member), as on a plain object (#960).
				return apiManager.setOwnedProperty(String(prop), value, trustedRootOwn.writersOf(ctx));
			} else {
				/* v8 ignore next */
				return Reflect.set(ctx.self, prop, value);
			}
		}
	};

	/**
	 * Use the api root `self` stands for now, as `get` reads a member of it (#803): in the running call's context, or,
	 * for code a module handed out run while no call runs, as its definer.
	 * @param {function(object): *} use - What is done with it.
	 * @returns {*} What `use` returned.
	 * @throws {SlothletError} CONTEXT_NOT_ACTIVE_SELF outside any context, with no definer to run as.
	 */
	const selfUse = (use) => {
		const resolved = {};
		// What {@link current} answers, with the top-level read kept for the refusal below.
		const atTopLevel = readAtLoadingTopLevel();
		const ctx = atTopLevel ? null : runningContext(resolved);
		if (!ctx) {
			if (atTopLevel) throw new SlothletError("CONTEXT_NOT_ACTIVE_SELF", {});
			const read = selfReadAsDefiner(objectSelf, "", loadingInstance(), null, use);
			if (read) return read.value;
			refuseUnknown("");
			throw new SlothletError("CONTEXT_NOT_ACTIVE_SELF", {});
		}
		if (hostFlow(ctx, resolved)) {
			const read = selfReadAsDefiner(objectSelf, "", null, ctx.parentInstanceID, use);
			if (read) return read.value;
		}
		return use(ctx.self);
	};

	// `self` for an api whose root is an object: an object target, as the api root's own is.
	// A brand call on `self` goes to the running call's api root, as every other use of `self` does.
	const runningSelf = () => current(null)?.self;
	const objectSelf = delegateFront(
		{},
		{
			...selfTraps,
			// The prototype the running call's api root reports, as `api` reports it to the host (#914); with no call
			// running, the target's own.
			getPrototypeOf(target) {
				const ctx = current(null);
				return ctx ? Reflect.getPrototypeOf(ctx.self) : Reflect.getPrototypeOf(target);
			}
		},
		runningSelf
	);
	selfToJSONProxy(objectSelf);

	// The traps of the callable `self` (#803): a call or construction of it is one of the api root, held to the root's call
	// rule as `self.call()` is, and it reports the root's prototype.
	const callableTraps = {
		...selfTraps,
		apply(_, thisArg, args) {
			return selfUse((root) => Reflect.apply(root, thisArg, args));
		},
		construct(_, args) {
			return selfUse((root) => Reflect.construct(root, args));
		},
		getPrototypeOf(target) {
			const ctx = current(null);
			return ctx ? Reflect.getPrototypeOf(ctx.self) : Reflect.getPrototypeOf(target);
		}
	};

	// A callable `self`. Its target is a bound function, as the api root's own target is when its root is a function, so it
	// is callable and constructible and has no `prototype` of its own to report. Each instance's files are given a `self` of
	// their own, so a `prototype` pinned on one target never reaches the `self` of another instance.
	const makeCallable = () => {
		const target = FunctionMethods.bind(function () {});
		WeakSetMethods.add(OWN_TARGETS, target);
		const callable = delegateFront(target, callableTraps, runningSelf);
		selfToJSONProxy(callable);
		return callable;
	};
	// The one the host's code and every file no instance owns is given: it holds nothing fixed.
	const callableSelf = delegateFront(
		FunctionMethods.bind(function () {}),
		callableTraps,
		runningSelf
	);
	selfToJSONProxy(callableSelf);

	// The user-provided context: what `slothlet.context.run()` / `scope()` set, read in the running call's store.
	const context = new NativeProxy(
		{},
		{
			get(_, prop) {
				const ctx = store();
				if (!ctx || !ctx.context) {
					// Code a module handed out, run while no call runs, reads the context of its definer's instance (#726).
					return contextReadAsDefiner(context, prop);
				}
				// Owner-locked keys (scope({ protect, owners })) read back as a recursive protected view so
				// nested writes stay enforced (#207); every other key returns the raw value unchanged. The
				// resolver lets the view identify the WRITER from the store active at write time — each
				// module call runs in its own derived store, so the wrap-time store's identity is stale.
				// What a module stored there reaches another module as values one module hands another do.
				return contextRead(ctx, trustedRootOwn.readProtectedContextValue(ctx, prop, store));
			},
			set(_, prop, value) {
				const ctx = store();
				if (!ctx || !ctx.context) {
					throw new SlothletError("CONTEXT_NOT_ACTIVE_WRITE", {});
				}
				// Owner-locked context keys (opt-in via scope({ protect, owners })): reject a write the
				// current caller doesn't own before mutating the context.
				trustedRootOwn.enforceContextKeyWrite(ctx, prop);
				contextWritten(ctx, value);
				ctx.context[prop] = value;
				return true;
			},
			ownKeys() {
				const ctx = store();
				if (!ctx || !ctx.context) return [];
				return Reflect.ownKeys(ctx.context);
			},
			has(_, prop) {
				const ctx = store();
				if (!ctx || !ctx.context) return false;
				return prop in ctx.context;
			},
			getOwnPropertyDescriptor(_, prop) {
				const ctx = store();
				if (!ctx || !ctx.context) return undefined;
				const descriptor = Reflect.getOwnPropertyDescriptor(ctx.context, prop);
				if (!descriptor || !("value" in descriptor)) return descriptor;
				return { __proto__: null, ...descriptor, value: contextRead(ctx, descriptor.value) };
			}
		}
	);

	// A read of `self` made while no call runs, through any runtime's `self`, reads through the `self` of the runtime the
	// definer's instance runs (#726); a read of `context` likewise.
	WeakMapMethods.set(RUNTIME_READERS, objectSelf, current);
	WeakMapMethods.set(RUNTIME_READERS, callableSelf, current);
	MapMethods.set(RUNTIME_SELVES, contextManager, objectSelf);
	MapMethods.set(RUNTIME_CALLABLE_SELVES, contextManager, callableSelf);
	MapMethods.set(RUNTIME_CONTEXTS, contextManager, context);
	return { objectSelf, callableSelf, makeCallable, context };
}

/** Whether {@link RuntimeBridgeLayer} has built its class: it builds one, for the wrapper's chain. @type {boolean} */
let built = false;

/**
 * Build this layer of the wrapper class over `Base`, once (see `unified-wrapper.mjs`).
 * @param {Function} Base - The class below this layer.
 * @returns {Function} The layer's class.
 * @internal
 */
export function RuntimeBridgeLayer(Base) {
	if (built) throw ownBindingsRefusal("lib/handlers/unified-wrapper/runtime-bridge", import.meta.url);
	built = true;
	return Base.layer(
		class RuntimeBridge extends Base {
			static {
				Base.define("bridge", { runtimeTraps });
				Base.linkLayer(this, (methods, registered) => {
					realClass = registered;
					trustedRootOwn = methods.uw.trustedRootOwn;
					readerDescriptor = methods.root.readerDescriptor;
					contextRead = methods.rules.contextRead;
					RUNTIME_CONTEXTS = methods.rules.RUNTIME_CONTEXTS;
					selfChangeTarget = methods.self.changeTarget;
					selfFrameworkView = methods.self.frameworkView;
					selfReadAsDefiner = methods.self.readAsDefiner;
					selfView = methods.self.view;
					unwrapSelfView = methods.views.unwrapSelfView;
					RUNTIME_CALLABLE_SELVES = methods.views.RUNTIME_CALLABLE_SELVES;
					RUNTIME_SELVES = methods.views.RUNTIME_SELVES;
					SELF_FRAMEWORK_ROOTS = methods.views.SELF_FRAMEWORK_ROOTS;
					frameDefiner = methods.uw.frameDefiner;
					readAtLoadingTopLevel = methods.uw.runtime_readAtLoadingTopLevel;
					makerInstanceID = methods.nodes.makerInstanceID;
					readOnBehalf = methods.read.onBehalf;
					CROSSINGS = methods.membrane.CROSSINGS;
					readGatingOn = methods.membrane.readGatingOn;
					isSlothletValue = methods.is.slothletValue;
					CONTEXT_HOST_VALUES = methods.rules.CONTEXT_HOST_VALUES;
					CONTEXT_WRITERS = methods.rules.CONTEXT_WRITERS;
					isRefusal = methods.is.refusal;
					SNAPSHOT_OMIT = methods.values.SNAPSHOT_OMIT;
					resultViews = methods.given.results;
					moduleProxyShapeEntry = methods.is.moduleProxyShapeEntry;
					rootGate = methods.root.gate;
					viewRecord = methods.given.viewRecord;
					WALK_SHAPES = methods.given.walkShapes;
				});
			}

			/**
			 * @param {object} slothlet - The instance the wrapper belongs to.
			 */
			constructor(slothlet) {
				if (new.target !== realClass) throw ownBindingsRefusal("lib/handlers/unified-wrapper/runtime-bridge", import.meta.url);
				super(slothlet);
			}
		}
	);
}
