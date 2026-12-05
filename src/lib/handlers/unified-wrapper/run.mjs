/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/handlers/unified-wrapper/run.mjs
 *	@Date: 2026-11-25T00:00:00-08:00 (1795593600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-02T15:12:34-08:00 (1796253154)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Run layer of the wrapper: run views, checkpoints and run snapshots, and the run write.
 *
 * Upward services (from layers above this one, reached through the method table): FRAMEWORK_MEMBERS (views),
 *  builtinBehind (views), hasOwn (views), heldValue (root), rootGate (root), selfView (views), unwrapSelfView
 *  (views).
 * @module @cldmv/slothlet/handlers/unified-wrapper/run
 * @internal
 */

import { util } from "#helpers/platform";
import { handOn, markPromiseView, ownReaction } from "#helpers/promise-context";
import { isCompositionLayer, layerUnderlying } from "#helpers/composition";
import { isFrameworkMemberName, isFrameworkReservedKey } from "#helpers/reserved-keys";
import { absorbsFrameworkName, internals as frameworkInternalsInternals, isFrameworkInternal } from "#handlers/framework-internals";
import { failureRecord, rememberFailure, rememberedFailure, unwrapThrown } from "#handlers/hook-manager";
import { isSharedExport } from "#handlers/shared-values";
import {
	ArrayMethods,
	Arrays,
	FunctionMethods,
	functionSource,
	listPush,
	Map,
	MapMethods,
	NativeProxy,
	Objects,
	Promise,
	PromiseMethods,
	PrototypeFunctions,
	Reflect,
	RegExpMethods,
	Set,
	SetMethods,
	Symbol,
	WeakMap,
	WeakMapMethods,
	WeakSet,
	WeakSetMethods,
	Symbols,
	setFrom,
	copyList as listCopy,
	concatLists,
	Functions,
	ObjectProtoSetter,
	setToArray,
	mapKeys,
	setValues,
	mapValues,
	mapEntriesToArray,
	listUnshift,
	String,
	splitText
} from "#helpers/intrinsics";
import {
	beforeChange,
	builtinKind,
	checkpointDeep,
	checkpointOnce,
	domainOf,
	isDefaultPrototype,
	isLanguagePrototype,
	runsOpen,
	saveDefaultPrototype,
	savedThisWindow,
	isSharedLive,
	versionAt,
	CURRENT,
	shallowCopy,
	builtinCopy,
	currentBuiltinCopy,
	isRawRunView,
	handOutRaw,
	handOutSettled,
	ownCopy,
	rawBehind,
	rawContent,
	declaresPrivate,
	anyRunOpen
} from "#helpers/run-snapshot";
import { RUN_COPY, RUN_SELF } from "#helpers/flow-stores";

import { ownBindingsRefusal } from "#helpers/instance-imports";
import { internals as callerPinningInternals } from "#helpers/caller-pinning";
const { markSlothletProxy } = frameworkInternalsInternals("lib/handlers/unified-wrapper/run");
const { isCallerLocked } = callerPinningInternals("lib/handlers/unified-wrapper/run");

/**
 * Bindings of the other parts of the wrapper this file uses, taken from the wrapper's method table when the chain is
 * registered (see `WrapperBase.link`), before any wrapper exists.
 */
let trustedRootOwn,
	fileNodes,
	outerCallerCeiling,
	hasOwn,
	FRAMEWORK_WRITES,
	holdsDataKind,
	assertOwnedWrite,
	nodeWrapperOf,
	nodeOpen,
	readOnBehalf,
	ownsPrototype,
	moduleObjectOf,
	INTRINSICS,
	isSlothletValue,
	makerOf,
	makerInstanceID,
	resolveWrapper,
	viewAccessor,
	unwrapSelfView,
	selfView,
	builtinBehind,
	isApiNode,
	inheritedAtStart,
	holdsOwnMember,
	hasInternalSlots,
	enforceRead,
	registerRunView,
	isLazyStandIn,
	rootGate,
	sameLookup,
	FRAMEWORK_MEMBERS,
	registerFrameworkMember,
	FRAMEWORK_MEMBER_NAMES,
	takeRefusedChange,
	WAITING_CHAINS,
	isWrapper,
	originalAccessor,
	reconcileMade,
	uncross,
	runtime_unwrapClassInstance,
	STAND_IN_RECORDS,
	RUN_INSTANCE_VIEWS,
	runProxyView,
	sameCrossing,
	isHostRead;
/** The registered `UnifiedWrapper`: the only class this layer's constructor builds for. @type {Function|undefined} */
let realClass;

/**
 * Whether a function runs none of a module's code of its own: the engine's (`Function.prototype.toString` reports
 * native code), a bound function among them. A bound function whose target is a module's function runs that function,
 * whose frames attribute what it does whatever {@link ACTING_FOR} holds. Decided from the source text alone, so nothing
 * of the function runs.
 * @param {Function} fn - The function, not a Proxy.
 * @returns {boolean} True when it reports native code.
 * @private
 */
function runsNoModuleCode(fn) {
	if (util.types.isProxy(fn)) return false;
	return RegExpMethods.exec(/\{\s*\[native code\]\s*\}\s*$/, functionSource(fn)) !== null;
}

/**
 * Whether a function a module hands on runs for that module wherever it runs ({@link ACTING_FOR}): it runs none of a
 * module's code of its own, so no frame of the handing module's says whose its writes are. A bound built-in, an
 * anonymous one (a promise's resolver), a function of the language's own and one of Node's (`util._extend`) are; a
 * module's own function, whose frames attribute what it does, and slothlet's own values, are not.
 * @param {*} value - The value handed on.
 * @param {object|null} from - The wrapper of the module handing it on.
 * @returns {boolean} True when it runs for that module.
 * @private
 */
function runsForHander(value, from) {
	if (typeof value !== "function" || !from?.____slothletInternal || util.types.isProxy(value)) return false;
	if (isSlothletValue(value) || isFrameworkInternal(value)) return false;
	return WeakSetMethods.has(INTRINSICS, value) || isSharedExport(value) || runsNoModuleCode(value);
}

/**
 * The change a full-isolation run's `self` is making to a node of the tree the run reads but does not own yet, while it
 * makes it: the node (a wrapper, or the instance's bound api for the root), the member, and where the change goes
 * instead of the node. The node's own trap checks the change as it checks any change, and stores it there in place of
 * the node only once every check has passed (see {@link takeRunWrite}).
 * @type {{node: object, prop: string|symbol, sink: function(object): boolean}|null}
 * @private
 */
const runShared = {
	__proto__: null,
	RUN_WRITE: null
};

/**
 * Make a change through a node of the api for a full-isolation run's `self`: the node's own trap decides it, and a
 * change it lets through is handed to `sink` instead of being made on the node.
 * @param {object} node - The wrapper (or bound api) whose trap the change reaches.
 * @param {string|symbol|null} prop - The member changed; null for a change to the node itself (its prototype, its
 *   extensibility).
 * @param {function(object): boolean} sink - Takes the change (`{op, value}`, `{op, descriptor}`, `{op: "prototype",
 *   prototype}` or `{op: "close"}`); returns its answer.
 * @param {function(): *} change - Makes the change on the node.
 * @returns {*} What `change` returned.
 * @internal
 */
function runWrite(node, prop, sink, change) {
	const previous = runShared.RUN_WRITE;
	runShared.RUN_WRITE = { node, prop, sink };
	try {
		return change();
	} finally {
		runShared.RUN_WRITE = previous;
	}
}

/**
 * The sink a change a trap is about to make goes to instead of the node (see {@link runWrite}): only for the
 * change the run's `self` is making on this very node and member, once. Null for every other change.
 * @param {object} node - The wrapper (or bound api) making the change.
 * @param {string|symbol|null} prop - The member; null for a change to the node itself.
 * @returns {function(object): boolean|null} The sink, or null.
 * @internal
 */
function takeRunWrite(node, prop) {
	const pending = runShared.RUN_WRITE;
	if (pending === null || pending.node !== node || pending.prop !== prop) return null;
	runShared.RUN_WRITE = null;
	return pending.sink;
}

/**
 * Run one half of an accessor {@link viewAccessor} found, as the module the node belongs to, on `receiver`.
 * @param {{wrapper: object}} accessor - The accessor.
 * @param {Function} half - Its getter or setter.
 * @param {*} receiver - The `this` it runs with.
 * @param {Array<*>} args - Its arguments.
 * @returns {*} What it returned.
 * @internal
 */
function runViewAccessor(accessor, half, receiver, args) {
	return accessor.wrapper.___runAccessor(half, receiver, args);
}

/**
 * Marks a member a node's saved version leaves to the node as it is now (an accessor, a member of a module's own Proxy):
 * a read of it in a run reads it live.
 * @type {{live: true}}
 * @private
 */
const SNAPSHOT_LIVE_MEMBER = Objects.freeze({ __proto__: null, live: true });

/**
 * What a node holds now, as a run that started before its next change reads it (see `helpers/run-snapshot`): each
 * member the node holds on itself (a child node, or a value it keeps) and each its value holds, with the attributes it
 * has, as the node's own traps would find it. Accessors and the members of a module's own Proxy are left to be read
 * live; an accessor is kept as well, for a run to read once the node no longer holds it. Nothing runs: only the node's own store and its value are read, by their descriptors.
 * @param {UnifiedWrapper} wrapper - The node's wrapper.
 * @returns {{members: Map<PropertyKey, (object|symbol)>, extensible: boolean}} The content.
 * @private
 */
function captureNode(wrapper) {
	const members = new Map();
	const keep = (key, described) => {
		if (described === undefined || isFrameworkReservedKey(key) || MapMethods.has(members, key)) return;
		if (!("value" in described)) {
			// Read live while the node holds it; kept as it was, for a run to read once the instance deletes it.
			const original = originalAccessor(described);
			MapMethods.set(members, key, {
				__proto__: null,
				live: true,
				accessor: { __proto__: null, get: original.get, set: original.set, enumerable: described.enumerable === true }
			});
			return;
		}
		// A child node answering a value in its place (a primitive a file exports) is kept as that value.
		let value = described.value;
		const child = value !== null && (typeof value === "object" || typeof value === "function") ? resolveWrapper(value) : null;
		if (child !== null && child.___holdsValue()) value = child.___heldValue();
		MapMethods.set(members, key, {
			__proto__: null,
			value,
			enumerable: described.enumerable === true,
			writable: described.writable !== false
		});
	};
	// A node fronting a module's own object holds what that object holds (the node follows it on its next read): the
	// object is read, so a change the module made through its own variable and the node has not followed yet is not
	// taken for the node's. A node of a run's tree holds its members itself: it does not follow the object.
	const object = inRunTree(wrapper) ? null : moduleObjectOf(wrapper);
	// Whether the node takes new members and the prototype it holds, as they are now.
	const open = nodeOpen(wrapper);
	const prototype = snapshotPrototype(wrapper);
	if (object !== null) {
		const keys = Reflect.ownKeys(object);
		for (let index = 0; index < keys.length; index++) keep(keys[index], Reflect.getOwnPropertyDescriptor(object, keys[index]));
		return { members, extensible: open && Reflect.isExtensible(object), prototype };
	}
	const own = Reflect.ownKeys(wrapper);
	for (let index = 0; index < own.length; index++) keep(own[index], Reflect.getOwnPropertyDescriptor(wrapper, own[index]));
	const impl = wrapper.____slothletInternal.impl;
	if (impl !== null && (typeof impl === "object" || typeof impl === "function")) {
		if (util.types.isProxy(impl) && !isCompositionLayer(impl)) {
			// A module's own Proxy answers for itself: its members are read live.
		} else {
			const held = layerUnderlying(impl);
			const keys = Reflect.ownKeys(held);
			for (let index = 0; index < keys.length; index++) {
				const key = keys[index];
				// A function's own `length`, `name`, `arguments` and `caller` are the language's, answered by the node as they
				// are now. Its `prototype` is the object it held then, which the instance may replace.
				if (typeof held === "function" && (key === "length" || key === "name" || key === "arguments" || key === "caller")) {
					if (!MapMethods.has(members, key)) MapMethods.set(members, key, SNAPSHOT_LIVE_MEMBER);
					continue;
				}
				keep(key, Reflect.getOwnPropertyDescriptor(held, key));
			}
		}
	}
	return { members, extensible: open, prototype };
}

/**
 * Marks a prototype the snapshot cannot tell (see {@link snapshotPrototype}).
 * @type {symbol}
 * @private
 */
const SNAPSHOT_UNKNOWN_PROTOTYPE = Symbol("slothlet.snapshot.unknownPrototype");

/**
 * The prototype a node holds now, as slothlet holds it (no reader's view of it): its array's, its built-in's, its
 * module object's, the one its record holds, or its value's. Read by the platform only, nothing of the module runs.
 * @param {UnifiedWrapper} wrapper - The node's wrapper.
 * @returns {object|null|symbol} The prototype, or {@link SNAPSHOT_UNKNOWN_PROTOTYPE}.
 * @private
 */
function snapshotPrototype(wrapper) {
	const internal = wrapper.____slothletInternal;
	const impl = internal.impl;
	if (internal.runPrototype !== undefined) return internal.runPrototype.prototype;
	if (Arrays.isArray(impl)) return Reflect.getPrototypeOf(layerUnderlying(impl));
	if (impl !== null && typeof impl === "object" && util.types.isProxy(impl) && !isCompositionLayer(impl)) return SNAPSHOT_UNKNOWN_PROTOTYPE;
	if (holdsDataKind(impl)) return Reflect.getPrototypeOf(impl);
	const moduleObject = moduleObjectOf(wrapper);
	if (moduleObject !== null) return Reflect.getPrototypeOf(moduleObject);
	if (ownsPrototype(wrapper)) return wrapper.___recordedPrototype();
	if (impl !== null && (typeof impl === "object" || typeof impl === "function")) return Reflect.getPrototypeOf(layerUnderlying(impl));
	return SNAPSHOT_UNKNOWN_PROTOTYPE;
}

/**
 * Save the prototypes of a module's own a node inherits from (and its class's prototype, for a class), for the runs
 * open (see {@link checkpointBuiltin}): the module's code changes them as themselves.
 * @param {object|null} domain - The instance's domain.
 * @param {UnifiedWrapper} node - The node's wrapper.
 * @returns {void}
 * @private
 */
function checkpointNodePrototypes(domain, node) {
	const prototype = snapshotPrototype(node);
	if (prototype !== SNAPSHOT_UNKNOWN_PROTOTYPE && !isLanguagePrototype(prototype) && resolveWrapper(prototype) === null)
		checkpointBuiltin(domain, prototype);
	// A function's own prototype is a class's, or holds what the module put on it, and is saved as any object is. A plain
	// function's that still holds only its `constructor` is saved as the function only, its content made when a run that
	// started before the module gave it more reads it (see saveDefaultPrototype).
	const classPrototype = node.___wrapperClassPrototype();
	if (classPrototype === null || isLanguagePrototype(classPrototype)) return;
	const fn = layerUnderlying(node.____slothletInternal.impl);
	if (isDefaultPrototype(classPrototype, fn)) saveDefaultPrototype(domain, classPrototype, fn);
	else checkpointBuiltin(domain, classPrototype);
}

/**
 * A change a run's view makes to a node the instance closed (froze, sealed, or made non-extensible) after the run
 * started: the node took it when the run started, so it is held to the write rules at its path and kept by the run,
 * without going through the node, which no longer takes it.
 * @param {*} node - The node, as the run's view reads through it.
 * @param {string|symbol} prop - The member.
 * @param {"set"|"define"|"delete"|"prototype"|"close"} op - The change (a member's, or the node's own: its prototype, or
 *   closing it, with a null `prop`).
 * @param {*} payload - The value, descriptor or prototype.
 * @param {function(object): boolean} sink - Where the run keeps it.
 * @returns {boolean} Whether it was kept.
 * @internal
 */
function runWriteSinceClosed(node, prop, op, payload, sink) {
	const wrapper = nodeWrapperOf(node);
	if (wrapper === null) return false;
	assertOwnedWrite(wrapper, prop);
	if (op === "set") return sink({ op, value: wrapper.___wrapOnSet(prop, payload) });
	if (op === "define") return sink({ op, descriptor: payload });
	if (op === "prototype") return sink({ op, prototype: payload });
	if (op === "close") return sink({ op });
	return sink({ op: "delete" });
}

/**
 * The `run()` / `scope()` record of the code running now for an instance (see `RUN_COPY` in `helpers/flow-stores`), or
 * null outside any run.
 * @param {object} slothlet - The instance.
 * @returns {object|null} The record.
 * @private
 */
function runningRecord(slothlet) {
	const contextManager = slothlet?.contextManager;
	let record = contextManager?.tryGetContext?.(slothlet.instanceID)?.[RUN_COPY];
	if (record === undefined || record === null) {
		const active = contextManager?.tryGetContext?.();
		record = active?.slothlet === slothlet ? (active[RUN_COPY] ?? null) : null;
	}
	return record === null || record.torn ? null : record;
}

/**
 * Save a value the instance hands out as itself (a `Map`, a `Date`, an object a leaf returned) and what it reaches,
 * once per window while a run is open: the code it is handed to may change it where slothlet does not see the change
 * (host code calling through `api` inside a run included), and the runs open read it as it was (see `checkpointDeep`
 * in `helpers/run-snapshot`). Shared live objects are left alone.
 * @param {object} slothlet - The instance.
 * @param {*} value - The value handed out.
 * @returns {void}
 * @private
 */
function checkpointHandout(slothlet, value) {
	if (value === null || typeof value !== "object" || RUN_VIEW_ACCESS !== 0) return;
	noteHandedBuiltin(slothlet, value);
	const domain = domainOf(slothlet);
	if (!runsOpen(domain) || savedThisWindow(domain, value) || util.types.isProxy(value)) return;
	checkpointBuiltin(domain, value);
}

/**
 * How deep in reads and calls a run's `self` makes through a node the code running is (see
 * {@link throughRunView}): what such a read or call hands back reaches the run as its own copy or view, never
 * as itself, so it is not saved for the other runs.
 * @type {number}
 * @private
 */
let RUN_VIEW_ACCESS = 0;

/**
 * What a reader in a full-isolation run is handed for a plain object or an array a member getter answered (#1143): the
 * run's own copy of it, one per original object per run (see `ownCopy` in `helpers/run-snapshot`), so a write the reader
 * makes through it stays in the run and its identity holds within the run. Anything else is handed out as the getter
 * returned it: a plain object the run holds of its own, a prototype, a Proxy, a built-in, and every read made outside a
 * full-isolation run.
 * @param {object} slothlet - The instance.
 * @param {string|symbol} prop - The member the getter answered.
 * @param {*} value - What the getter returned.
 * @returns {*} The value handed out.
 * @internal
 */
function runGetterCopy(slothlet, prop, value) {
	if (prop === "prototype" || value === null || typeof value !== "object" || util.types.isProxy(value)) return value;
	if (slothlet.____buildDepth > 0) return value;
	const record = runningRecord(slothlet);
	const runSelf = record === null ? undefined : record[RUN_SELF];
	if (runSelf === undefined || runSelf === null || record.frameworkOps > 0) return value;
	const snap = record.snap;
	if (snap === null || snap === undefined || snap.closed) return value;
	if (WeakSetMethods.has(runSelf.local, value)) return value;
	const prototype = Reflect.getPrototypeOf(value);
	return prototype === Objects.prototype || prototype === Arrays.prototype || prototype === null ? ownCopy(snap, value) : value;
}

/**
 * Make a read or call a run's `self` makes through a node (see {@link RUN_VIEW_ACCESS}).
 * @template T
 * @param {function(): T} access - The read or call.
 * @returns {T} What it returns.
 * @internal
 */
function throughRunView(access) {
	RUN_VIEW_ACCESS++;
	try {
		return access();
	} finally {
		RUN_VIEW_ACCESS--;
	}
}

/**
 * How deep in a trap of one of a run's views the code running is (see {@link viewTraps}): what a view reads or changes
 * through the api root or a node is the run's, never the host's (see {@link hostOnInstance}).
 * @type {number}
 * @private
 */
let VIEW_TRAP_DEPTH = 0;

/**
 * A run view's proxy handler, each trap but a call counted in {@link VIEW_TRAP_DEPTH} while it runs: the view reads
 * and changes the run's tree through the root and the nodes it holds, also when the host is the one using the view.
 * @param {object} handler - The view's handler.
 * @returns {object} The handler the view's proxy is built on.
 * @private
 */
function viewTraps(handler) {
	const traps = { __proto__: null };
	for (let index = 0, keys = Reflect.ownKeys(handler); index < keys.length; index++) {
		const name = keys[index];
		const trap = handler[name];
		if (name === "apply" || name === "construct" || typeof trap !== "function") {
			traps[name] = trap;
			continue;
		}
		traps[name] = function slothlet_runViewTrap(a, b, c, d) {
			VIEW_TRAP_DEPTH++;
			try {
				return FunctionMethods.call(trap, handler, a, b, c, d);
			} finally {
				VIEW_TRAP_DEPTH--;
			}
		};
	}
	return traps;
}

/**
 * Read `access` as one of a run's views does (see {@link VIEW_TRAP_DEPTH}).
 * @template T
 * @param {function(): T} access - The read.
 * @returns {T} What it returns.
 * @private
 */
function asRunView(access) {
	VIEW_TRAP_DEPTH++;
	try {
		return access();
	} finally {
		VIEW_TRAP_DEPTH--;
	}
}

/**
 * Whether the code running now is the host's, in a run that has a tree of its own, reaching the api root or a node of
 * the instance's tree: the host's `api` is the instance's api in a run, and a host that uses it there chooses not to be
 * isolated, so what it reads and changes through it is the instance's (see {@link asInstance}). Module code, a run's
 * `self` and the run's view the host gets from `run.self()` keep to the run's tree.
 * @param {object} slothlet - The instance.
 * @param {object} gate - The node's wrapper, or the root's gate, whose caller is resolved.
 * @returns {boolean} True when the access is the host's on the instance.
 * @internal
 */
function hostOnInstance(slothlet, gate) {
	if (VIEW_TRAP_DEPTH !== 0 || HOST_CHANGE_DEPTH !== 0 || runShared.RUN_WRITE !== null) return false;
	// A build (the run's tree being made, and what the run kept written into it) and the framework's own changes are not
	// the host's.
	if (slothlet.____buildDepth > 0 || MapMethods.has(FRAMEWORK_WRITES, slothlet.boundApi)) return false;
	const record = runningRecord(slothlet);
	if (record === null || record.values === null || record.values === undefined) return false;
	// The framework's own operations in the run (an add, a remove, a reload) read and change the run's tree through the
	// root, as `api.slothlet.api.add()` does (see asFrameworkOp).
	if (record.frameworkOps > 0) return false;
	return isHostRead(gate);
}

/**
 * How deep in one of the host's changes through `api` the code running is (see {@link hostChange}): the change is made
 * on each tree as it is made there, never handed on again.
 * @type {number}
 * @private
 */
let HOST_CHANGE_DEPTH = 0;

/**
 * The clock that orders the changes a run makes before it has a tree of its own: those a full-isolation run's `self`
 * keeps, and those that reach the instance (see {@link noteInstanceChange}). Both are written into the run's tree, once
 * it has one, in the order made.
 * @type {number}
 * @private
 */
let RUN_CHANGE_TICK = 0;

/**
 * The changes to the instance's tree a run keeps when it has no tree of its own yet (see {@link noteInstanceChange}),
 * by the trap that made each, as a {@link RunWrite}: a member set, defined or deleted, and a prototype given to or a
 * closing of the object itself (`prop` null). Sealing and freezing reach the traps as definitions and a closing.
 * @type {object}
 * @private
 */
const INSTANCE_CHANGES = {
	__proto__: null,
	set: (prop, value) => ({ __proto__: null, op: "set", prop, value }),
	defineProperty: (prop, descriptor) => ({ __proto__: null, op: "define", prop, descriptor: { __proto__: null, ...descriptor } }),
	deleteProperty: (prop) => ({ __proto__: null, op: "delete", prop }),
	setPrototypeOf: (prototype) => ({ __proto__: null, op: "prototype", prop: null, prototype }),
	preventExtensions: () => ({ __proto__: null, op: "close", prop: null })
};

/**
 * Keep a change made in a run that has no tree of its own yet and reaching the instance (the host's change through
 * `api`, and with partial isolation module code's through `self`): a tree the run gets later is copied from the instance
 * as of the run's start, which leaves the change out, so the change is written into that tree too (see
 * {@link carryRunChanges}), and reads in the run give back what was written (#1129). A full-isolation run's `self`
 * keeps its own changes (see `makeRunSelf`); a build's and the framework's own changes are not the run's.
 * @param {object} slothlet - The instance.
 * @param {Array<string|symbol>} parts - The path of the object changed, from the api root.
 * @param {string} trap - The trap that made the change (see {@link INSTANCE_CHANGES}); any other is not kept.
 * @param {*} b - The trap's second argument (the member, or the prototype given).
 * @param {*} c - The trap's third argument (the value set, or the descriptor defined).
 * @returns {void}
 * @internal
 */
function noteInstanceChange(slothlet, parts, trap, b, c) {
	const make = INSTANCE_CHANGES[trap];
	if (make === undefined) return;
	if (VIEW_TRAP_DEPTH !== 0 || HOST_CHANGE_DEPTH !== 0 || runShared.RUN_WRITE !== null) return;
	if (slothlet.____buildDepth > 0 || MapMethods.has(FRAMEWORK_WRITES, slothlet.boundApi)) return;
	const record = preForkRecord(slothlet);
	if (record === null) return;
	if (record.instanceChanges === null || record.instanceChanges === undefined) record.instanceChanges = [];
	listPush(record.instanceChanges, { __proto__: null, ...make(b, c), parts: listCopy(parts), tick: ++RUN_CHANGE_TICK });
}

/**
 * The record of the run the code running now is in, when that run has no tree of its own yet and reads the instance
 * as of its start (the runs whose tree is copied as of then, see Slothlet#startOf); null otherwise.
 * @param {object} slothlet - The instance.
 * @returns {object|null} The record.
 * @private
 */
function preForkRecord(slothlet) {
	const record = runningRecord(slothlet);
	if (record === null || (record.values !== null && record.values !== undefined) || record.frameworkOps > 0) return null;
	const snap = record.snap;
	return snap === null || snap === undefined || snap.closed ? null : record;
}

/**
 * Keep a built-in object (a `Map`, a `Set`, a `Date`, a typed array) the instance hands out as itself to code in a run
 * that has no tree of its own yet (the host through `api`, and module code through `self` with partial isolation):
 * that code changes the object itself, where slothlet sees no change, and reads it as it is. The tree the run gets
 * later takes the object as it is then, not as of the run's start (see {@link takeHandedBuiltins}, #1129).
 * @param {object} slothlet - The instance.
 * @param {object} value - The object handed out.
 * @returns {void}
 * @private
 */
function noteHandedBuiltin(slothlet, value) {
	if (VIEW_TRAP_DEPTH !== 0 || builtinKind(value) === null) return;
	const record = preForkRecord(slothlet);
	if (record === null) return;
	if (record.handedBuiltins === null || record.handedBuiltins === undefined) record.handedBuiltins = new Set();
	SetMethods.add(record.handedBuiltins, value);
}

/**
 * Before a run's tree is copied as of the run's start: each built-in object the instance handed out as itself to the
 * run's code (see {@link noteHandedBuiltin}) is taken into the run as it is now, so the run's tree holds what that code
 * changed on it. A built-in the run already has a copy of its own of (one its full-isolation `self` read) keeps that
 * copy.
 * @param {object} record - The run's record.
 * @param {object} snap - The run's snapshot.
 * @returns {void}
 * @internal
 */
function takeHandedBuiltins(record, snap) {
	const handed = record.handedBuiltins ?? null;
	record.handedBuiltins = null;
	if (handed === null) return;
	for (let index = 0, list = setToArray(handed); index < list.length; index++) currentBuiltinCopy(snap, list[index]);
}

/**
 * Write into a run's new tree what the run changed before it had one: what its `self` kept (full isolation, see
 * `makeRunSelf`) and, when the tree was copied from the instance as of the run's start, what the run's changes made on
 * the instance since (see {@link noteInstanceChange}), in the order made.
 * @param {object} slothlet - The instance.
 * @param {object} record - The run's record.
 * @param {"copy"|"reload"|"restart"} kind - What built the tree.
 * @param {function(function(): void): void} asBuild - Runs code as the build of the run's tree.
 * @param {boolean} fromStart - Whether the tree was copied as of the run's start.
 * @returns {void}
 * @internal
 */
function carryRunChanges(slothlet, record, kind, asBuild, fromStart) {
	const changes = record.instanceChanges ?? null;
	record.instanceChanges = null;
	const carried = fromStart && kind === "copy" ? changes : null;
	// What the runs this one is in changed on the instance before they had a tree of their own: a tree this run gets is
	// built as of the outermost run's start (see `RunSnapshot`'s base), which leaves their changes out, so they go in
	// with the run's own, in the order made (#1136, #1135).
	const outer = [];
	for (let above = record.parent; above !== null && above !== undefined; above = above.parent) {
		const held = above.instanceChanges;
		if (held !== null && held !== undefined) listUnshift(outer, held);
	}
	const runSelf = record[RUN_SELF];
	if (runSelf !== undefined && runSelf !== null) {
		runSelf.adopted(kind, asBuild, carried, outer);
		return;
	}
	if (carried === null || carried.length === 0) return;
	let merged = carried;
	for (let index = 0; index < outer.length; index++) merged = mergeChanges(merged, outer[index]);
	asBuild(() => asRunView(() => slothlet.handlers.apiManager.carryRunWrites(merged)));
}

/**
 * Merge two lists of a run's changes, each in the order made, into one in that order (see {@link RUN_CHANGE_TICK}).
 * @param {object[]} first - The changes.
 * @param {object[]} second - The other changes.
 * @returns {object[]} Both, in the order made.
 * @private
 */
function mergeChanges(first, second) {
	const merged = [];
	let at = 0;
	let other = 0;
	while (at < first.length || other < second.length) {
		if (other >= second.length || (at < first.length && first[at].tick < second[other].tick)) listPush(merged, first[at++]);
		else listPush(merged, second[other++]);
	}
	return merged;
}

/**
 * The node at a path of the tree the code running now reads: the api root's member at the path's first name, and each
 * member below it at the next.
 * @param {object} slothlet - The instance.
 * @param {Array<string|symbol>} parts - The path.
 * @returns {object|Function|undefined} The node, or undefined when the tree has nothing there.
 * @private
 */
function nodeAtPath(slothlet, parts) {
	let node = slothlet.boundApi;
	for (let index = 0; index < parts.length; index++) {
		if (node === null || (typeof node !== "object" && typeof node !== "function")) return undefined;
		node = node[parts[index]];
	}
	return node === null || (typeof node !== "object" && typeof node !== "function") ? undefined : node;
}

/**
 * Make one of the host's changes through `api` (a write, a definition, a deletion, a prototype or a closing) in a run
 * that has a tree of its own, the way the host's `api` answers there: the change goes to the instance, and is made in
 * the run's tree too, at the same path, when the run's tree has it, so the host reads and calls what it changed in the
 * run as well. A change the instance refuses is not made in the run.
 * @param {object} slothlet - The instance.
 * @param {boolean} onInstance - Whether the node changed is the instance's (else the run's tree's).
 * @param {function(): boolean} here - The change on the node itself.
 * @param {function(object): boolean} there - The same change on the other tree's node at the node's path.
 * @param {Array<string|symbol>} parts - The node's path.
 * @returns {boolean} What the change on the node itself answered.
 * @internal
 */
function hostChange(slothlet, onInstance, here, there, parts) {
	HOST_CHANGE_DEPTH++;
	try {
		if (onInstance) {
			const done = asInstance(slothlet, here);
			if (!done) return done;
			const node = nodeAtPath(slothlet, parts);
			if (node !== undefined) there(node);
			return done;
		}
		const node = asInstance(slothlet, () => nodeAtPath(slothlet, parts));
		if (node !== undefined && !asInstance(slothlet, () => there(node))) return false;
		return here();
	} finally {
		HOST_CHANGE_DEPTH--;
	}
}

/**
 * Run one of the framework's own operations on the api tree (`api.slothlet.api.add()`, `remove()`, a `reload(path)`),
 * counted on the run's record while it runs: what it reads and changes through the api root is the run's tree, never
 * the host's access to the instance (see hostOnInstance).
 * @template T
 * @param {object} slothlet - The instance.
 * @param {function(): T} operation - The operation.
 * @returns {T} What it returns.
 * @internal
 */
function asFrameworkOp(slothlet, operation) {
	const record = runningRecord(slothlet);
	if (record === null) return operation();
	record.frameworkOps = (record.frameworkOps ?? 0) + 1;
	const done = () => {
		record.frameworkOps--;
	};
	let result;
	try {
		result = operation();
	} catch (error) {
		done();
		throw error;
	}
	// Every operation counted here is async: it settles once.
	/* v8 ignore next 4 */
	if (result === null || typeof result !== "object" || typeof result.then !== "function") {
		done();
		return result;
	}
	return PromiseMethods.then(
		result,
		(value) => {
			done();
			return value;
		},
		(error) => {
			done();
			throw error;
		}
	);
}

/**
 * Run the host's `access` as the instance's own code does: in the flow running now, without its run's copy, so the api
 * root and the nodes read and change the instance's tree, and work it starts (a lazy node loading) does too.
 * @template T
 * @param {object} slothlet - The instance.
 * @param {function(): T} access - The access.
 * @returns {T} What it returns.
 * @internal
 */
function asInstance(slothlet, access) {
	const contextManager = slothlet.contextManager;
	const captured = contextManager.snapshotFlow(slothlet.instanceID);
	// A run always runs in a store of the instance's: the guard is for a manager that has none.
	/* v8 ignore next */
	if (captured === null) return access();
	// Called only for the host (see hostOnInstance), whose access the flow is trusted for as the host's own.
	return contextManager.runInSnapshotFlowSync(slothlet.instanceID, { ...captured, copy: null, trusted: true }, access);
}

/**
 * Save `value` and what it reaches for the runs open, once per window (see `checkpointDeep` in `helpers/run-snapshot`):
 * the value itself even when a node fronts it, and below it only what no node fronts and no Proxy answers for (a node
 * is saved by its own barrier, and reading a Proxy would run its code).
 * @param {object|null} domain - The instance's domain.
 * @param {object} value - The value.
 * @returns {void}
 * @private
 */
function checkpointBuiltin(domain, value) {
	checkpointDeep(domain, value, new Set(), (held) => held !== value && (util.types.isProxy(held) || resolveWrapper(held) !== null));
}

/**
 * The promises {@link checkpointSettled} handed out, by the promise a call returned.
 * @type {WeakMap<Promise<*>, Promise<*>>}
 * @private
 */
const SETTLED_CHECKPOINTS = new WeakMap();

/**
 * Save the built-ins a node holds for the runs open (see {@link checkpointBuiltin}): the one it fronts, the
 * ones it keeps as values of its own (a `Map` a file exports is kept on the file's node as it is), and the ones its
 * value holds. Read by descriptors only.
 * @param {object|null} domain - The instance's domain.
 * @param {UnifiedWrapper} node - The node's wrapper.
 * @returns {void}
 * @private
 */
function checkpointNodeBuiltins(domain, node) {
	const keys = Reflect.ownKeys(node);
	for (let index = 0; index < keys.length; index++) {
		if (isFrameworkReservedKey(keys[index])) continue;
		const described = Reflect.getOwnPropertyDescriptor(node, keys[index]);
		if (described !== undefined && "value" in described && builtinKind(described.value) !== null)
			checkpointBuiltin(domain, described.value);
	}
	// A composed node (a file's default export with named exports beside it) holds its value under the framework's layer
	// (see helpers/composition): the value itself is what is saved. A module's own Proxy is left alone.
	const impl = layerUnderlying(node.____slothletInternal.impl);
	if (impl === null || typeof impl !== "object" || util.types.isProxy(impl)) return;
	// A node over a built-in (a `Map` a file exports) holds its entries in the built-in itself.
	if (builtinKind(impl) !== null) checkpointBuiltin(domain, impl);
	const names = Objects.keys(impl);
	for (let index = 0; index < names.length; index++) {
		const described = Reflect.getOwnPropertyDescriptor(impl, names[index]);
		if (described !== undefined && "value" in described && builtinKind(described.value) !== null)
			checkpointBuiltin(domain, described.value);
	}
}

/**
 * Save a node as it is before the instance changes it, for the runs that started since it last changed (see
 * `beforeChange` in `helpers/run-snapshot`): called by every trap that changes a node. A change a run's `self` is making
 * (kept in the run), a build, the framework's own bookkeeping, a node of a run's own tree, and a lazy node not loaded
 * yet are left alone.
 * @param {UnifiedWrapper} wrapper - The node's wrapper.
 * @returns {void}
 * @private
 */
function snapshotBarrier(wrapper) {
	const slothlet = wrapper.____slothlet;
	const domain = domainOf(slothlet);
	if (!runsOpen(domain)) return;
	if (runShared.RUN_WRITE !== null && runShared.RUN_WRITE.node === wrapper) return;
	if (slothlet.____buildDepth > 0 || MapMethods.has(FRAMEWORK_WRITES, wrapper)) return;
	const internal = wrapper.____slothletInternal;
	if (internal.mode === "lazy" && !internal.state.materialized) return;
	// A node of a run's own tree is saved for the runs opened in that run, which read it as of their start on it.
	if (inRunTree(wrapper)) {
		beforeChange(slothlet._runTreeSnapshot?.(internal.epoch) ?? null, wrapper, captureNode);
		return;
	}
	// Once per window: later changes in the same window find the node saved already.
	if (!beforeChange(domain, wrapper, captureNode)) return;
	// A node over a built-in (a `Map`) holds its entries in the built-in, which a method running on it changes as itself;
	// a composed node holds it under the framework's layer.
	const impl = layerUnderlying(internal.impl);
	if (impl !== null && typeof impl === "object" && !util.types.isProxy(impl) && builtinKind(impl) !== null) checkpointBuiltin(domain, impl);
}

/**
 * Record the prototype a node has, as soon as what the node is, is known: its function's own for a function node, and
 * `Object.prototype` for any other value, as an object slothlet composed has in plain JavaScript. It is kept on the
 * node's own record and replaced with the node's value, so a reload or an add that gives the node a new value gives it
 * that value's prototype. `Object.setPrototypeOf` on the node changes it (see {@link ownsPrototype}).
 * @param {object} wrapper - The node's wrapper.
 * @returns {void}
 * @private
 */
function fillPrototype(wrapper) {
	const internal = wrapper.____slothletInternal;
	const impl = internal.impl;
	internal.prototypeOf = impl;
	internal.prototypeGiven = false;
	if (typeof impl !== "function") internal.prototype = impl !== null && typeof impl === "object" ? Objects.prototype : null;
	// A module's own Proxy answers for itself, through its traps, whenever it is asked.
	else internal.prototype = util.types.isProxy(impl) && !isCompositionLayer(impl) ? null : Reflect.getPrototypeOf(impl);
}

/**
 * Whether a node belongs to a tree a run built of its own (see `Slothlet#ownTree`), which is built from the very module
 * values the instance's tree uses: a change the node would make to one of those values is the node's own instead.
 * @param {UnifiedWrapper} wrapper - The node's wrapper.
 * @returns {boolean} True for a node of a run's tree.
 * @private
 */
function inRunTree(wrapper) {
	return (wrapper.____slothletInternal.epoch ?? 0) < 0;
}

/**
 * The arrays a node of a run's tree holds as its own copy of the module's (see {@link ownRunTreeArray}).
 * @type {WeakSet<Array<*>>}
 * @private
 */
const RUN_TREE_ARRAYS = new WeakSet();

/**
 * Before a node of a run's tree changes the array it fronts, give it a copy of its own: the array is the module's,
 * which the instance's tree fronts too, so what the run changes lands in the copy and is gone with the run.
 * @param {UnifiedWrapper} wrapper - The node's wrapper.
 * @returns {void}
 * @private
 */
function ownRunTreeArray(wrapper) {
	const internal = wrapper.____slothletInternal;
	const array = internal.impl;
	if (!Arrays.isArray(array) || isCompositionLayer(array) || util.types.isProxy(array) || WeakSetMethods.has(RUN_TREE_ARRAYS, array))
		return;
	// A closed array takes no change, and the node refuses it as the array would.
	if (!Reflect.isExtensible(array)) return;
	const copy = [];
	for (let index = 0, keys = Reflect.ownKeys(array); index < keys.length; index++) {
		if (keys[index] !== "length") Reflect.defineProperty(copy, keys[index], Reflect.getOwnPropertyDescriptor(array, keys[index]));
	}
	copy.length = array.length;
	if (Reflect.getPrototypeOf(copy) !== Reflect.getPrototypeOf(array)) Reflect.setPrototypeOf(copy, Reflect.getPrototypeOf(array));
	WeakSetMethods.add(RUN_TREE_ARRAYS, copy);
	internal.impl = copy;
}

/**
 * Record that a node of a run's tree holds a member on its wrapper (see {@link runTreeHolds}).
 * @param {UnifiedWrapper} wrapper - The node's wrapper.
 * @param {string|symbol} prop - The member.
 * @returns {void}
 * @private
 */
function markRunTreeHeld(wrapper, prop) {
	SetMethods.add((wrapper.____slothletInternal.runHeldKeys ??= new Set()), prop);
	const hidden = wrapper.____slothletInternal.runHiddenKeys;
	if (hidden !== undefined) SetMethods.delete(hidden, prop);
}

/**
 * Whether a node of a run's tree removed, in the run, a member the live value it fronts holds: the value keeps it, and
 * the node answers as the value would without it.
 * @param {UnifiedWrapper} wrapper - The node's wrapper.
 * @param {string|symbol} prop - The member.
 * @returns {boolean} True when the member is gone from the node.
 * @private
 */
function runTreeHides(wrapper, prop) {
	const hidden = wrapper.____slothletInternal.runHiddenKeys;
	return hidden !== undefined && SetMethods.has(hidden, prop) && !hasOwn(wrapper, prop);
}

/**
 * Run a module's code as the module that made it (#597): the wrapper is who runs, with no ceiling from whoever runs
 * it, as a call to the module's function through `self` runs. The run is checked for code it did not make: code of
 * another module running inside it is that module's, under this one as its ceiling, and code that cannot be placed
 * is its caller's, under this one (see resolveSupplier).
 * @param {object} owner - The wrapper the code runs as.
 * @param {Function} fn - The code.
 * @param {*} [thisArg] - Its receiver.
 * @param {Array<*>} [args=[]] - Its arguments.
 * @param {boolean} [attribute=true] - Hand what it returns back as the module's too (see {@link attributeResult}).
 * @param {boolean} [asNode=false] - Run its code as a call of its node, under no ceiling of its caller (#726).
 * @param {object|null} [origin=null] - For a stand-in, the call it was handed to alone (see {@link originOf}).
 * @returns {*} What it returned.
 * @private
 */
function runAsMaker(owner, fn, thisArg = undefined, args = [], attribute = true, asNode = false, origin = null) {
	// The generator objects the module handed out are matched to their stand-ins around its code (#965).
	reconcileMade(owner);
	try {
		return runAsMakerRaw(owner, fn, thisArg, args, attribute, asNode, origin);
	} catch (error) {
		// What the module's code threw is the module's: it is read as the module, wherever it is reported (#599).
		rememberMadeFailure(owner, error);
		throw error;
	} finally {
		reconcileMade(owner);
	}
}

/**
 * Keep a record of a failure of a module's code that reads it as that module (see failureRecord), unless one is kept
 * already: the innermost code it was thrown from stands.
 * @param {object} owner - The wrapper the code ran as.
 * @param {*} error - What it threw or rejected with.
 * @returns {object} The failure's record.
 * @private
 */
function rememberMadeFailure(owner, error) {
	return (
		rememberedFailure(error) ??
		rememberFailure(
			error,
			// Each reader's answer comes back boxed: handed back bare, an error would be examined (and wrapped) as a value
			// the module's code returned.
			failureRecord(error, (read, value) => runAsMakerRaw(owner, (target) => ({ value: read(target) }), undefined, [value], false).value)
		)
	);
}

/**
 * {@link runAsMaker} without recording what the code throws: the readers a failure's record runs go through
 * here, so a reader that throws is not itself recorded.
 * @param {object} owner - The wrapper the code runs as.
 * @param {Function} fn - The code.
 * @param {*} [thisArg] - Its receiver.
 * @param {Array<*>} [args=[]] - Its arguments.
 * @param {boolean} [attribute=true] - Hand what it returns back as the module's too.
 * @param {boolean} [asNode=false] - Run its code as a call of its node, under no ceiling of its caller (#726).
 * @param {object|null} [origin=null] - For a stand-in, the call it was handed to alone (see {@link originOf}).
 * @returns {*} What it returned.
 * @private
 */
function runAsMakerRaw(owner, fn, thisArg = undefined, args = [], attribute = true, asNode = false, origin = null) {
	const contextManager = owner.____slothlet?.contextManager;
	if (!contextManager?.runInContext || !owner.____slothlet.instanceID) return Reflect.apply(fn, thisArg, args);
	// An instance that is gone (shut down) has no context to run its code in: the code runs outside every instance, as
	// plain code no instance's api is reachable from — never as whoever happens to be reading.
	const instanceID = makerInstanceID(owner.____slothlet);
	if (instanceID === null) return contextManager.runDetached(fn, thisArg, args);
	// The code's own reads are its own: a reader snapshot being completed for is not passed on into it. A stand-in of a
	// value handed out records its definer and grants nothing: the caller running it, read now, is its ceiling, so every
	// access has to be allowed for both (#726). A node's own code (an accessor or a Proxy export of an api object, `new`
	// on an exported class) is checked as a call of its node, and runs as that call does, under no ceiling of its caller.
	const ceiling = asNode ? null : outerCallerCeiling(contextManager, instanceID, owner.____slothlet, origin);
	return readOnBehalf(undefined, () =>
		contextManager.runInContext(instanceID, fn, thisArg, args, owner, true, false, ceiling, null, attribute, true)
	);
}

/**
 * The leaf of a module whose code is running right now, when it is that module's: what that code writes into a value
 * it was handed is handed out as that leaf's (see {@link inboundView}). Otherwise the given wrapper.
 * @param {object} maker - The module's record.
 * @param {object} fallback - The wrapper to use otherwise.
 * @returns {object} The wrapper.
 * @private
 */
function runningLeafOf(maker, fallback) {
	const slothlet = fallback?.____slothlet;
	const current = slothlet?.contextManager?.tryGetContext?.(slothlet.instanceID)?.currentWrapper ?? null;
	return current && WeakSetMethods.has(trustedRootOwn.genuineWrappers, current) && makerOf(current) === maker ? current : fallback;
}

/**
 * Guards a promoted return value so unawaited consumption fails loudly (#253).
 *
 * @param {Promise<*>} promise - The promoted pipeline's result.
 * @param {string} path - The api path, named in the thrown error.
 * @param {Function} SlothletErrorCtor - The instance's SlothletError constructor.
 * @returns {Promise<*>} A proxy over the promise: `then`/`catch`/`finally` (and everything else)
 *   behave normally, but the value-coercion channels throw a named error.
 * @internal
 *
 * @description
 * A synchronous target promoted by an attached async hook returns a Promise where a value was
 * contracted. The caller's code was correct when written and broke because ANOTHER module attached
 * a hook — silently yielding NaN under arithmetic surfaces that far from the cause. The coercion
 * channels (`Symbol.toPrimitive`, `valueOf`, `toString`, `toJSON`) therefore throw an error naming
 * the path; `await` and explicit promise chaining are untouched. Promotion is transient — the same
 * path returns a plain value again once the async hook is removed — so the guard exists only on
 * promoted calls, never on genuinely-async targets whose callers already expect a Promise.
 */
function guardPromotedResult(promise, path, SlothletErrorCtor) {
	const refuse = () => {
		throw new SlothletErrorCtor("HOOK_PROMOTED_RESULT_NOT_AWAITED", { path });
	};
	const guarded = new NativeProxy(promise, {
		get(target, prop, receiver) {
			if (prop === Symbol.toPrimitive || prop === "valueOf" || prop === "toString" || prop === "toJSON") {
				return refuse;
			}
			const value = Reflect.get(target, prop, receiver);
			// Promise methods must run against the real promise (native brand checks reject
			// proxies) — and ONLY those are rebound. Binding every function-valued property is
			// observable: `constructor` would read back as a bound function instead of Promise.
			if (prop === "then" || prop === "catch" || prop === "finally") return FunctionMethods.bind(value, target);
			return value;
		}
	});
	// The guard stands for the promise: deriving from it joins the promise's class (#745).
	return markPromiseView(guarded, promise);
}

/**
 * Extract the original error from a SlothletError wrapper if present.
 * Hooks should receive the actual error that occurred, not the wrapped SlothletError.
 * @param {Error} error - Error to unwrap
 * @returns {Error} Original error if wrapped, otherwise the error itself
 * @private
 */
function unwrapError(error) {
	// A failure with a record (see readTargetFailure) is unwrapped through it, as the code it belongs to: its
	// accessors are that code's, and this runs in the caller's flow.
	const read = rememberedFailure(error);
	if (read) return read.originalError();
	return unwrapThrown(error);
}

/** The key `util.inspect` reads a custom hook from (the platform shim gives the same one in a browser). */
const INSPECT_KEY = Symbols.for("nodejs.util.inspect.custom");

/**
 * Separates the segments of an api path in the keys a run's `self` keeps its writes under (a segment may hold a dot).
 * @type {string}
 * @private
 */
const RUN_PATH_SEPARATOR = "\u0001";

/**
 * The framework's own members of `self`, which a run's `self` hands out as the run's views of them (see `frameworkViewAt`
 * in {@link makeRunSelf}).
 * @type {Set<string>}
 * @private
 */
const RUN_FRAMEWORK_ROOTS = setFrom(["slothlet", "shutdown", "destroy"]);

/**
 * The fields of a property descriptor, in the order a definition through a run's view of the framework's namespace
 * applies them.
 * @type {string[]}
 * @private
 */
const RUN_DESCRIPTOR_FIELDS = ["value", "writable", "get", "set", "enumerable", "configurable"];

/**
 * The record of the run whose view of a node is passing a change on to the view it reads through (an outer run's view),
 * while it does: the change is kept by the inner run (see {@link makeRunSelf}).
 * @type {function(object): boolean|null}
 * @private
 */
let delegatedRunSink = null;

/**
 * The run whose view is being read by a run opened in it, and the nested run's start on it, while it is (see
 * `readThroughOuter` in {@link makeRunSelf}).
 * @type {{run: object, start: number}|null}
 * @private
 */
let outerReadAt = null;

/**
 * What each view a run's `self` hands out reads through: a function read through a view and called with the view as
 * its receiver runs on that node, as it would on the node itself.
 * @type {WeakMap<object, *>}
 * @private
 */
const RUN_VIEW_REALS = new WeakMap();

/**
 * The prototype every array inherits its methods from, as it was when slothlet loaded.
 * @type {object}
 * @private
 */
const ARRAY_PROTOTYPE = Reflect.getPrototypeOf([]);

/**
 * Whether a key is an array index (`"0"`, `"12"`).
 * @param {string|symbol} prop - The key.
 * @returns {boolean} True for an index.
 * @private
 */
function isArrayIndexKey(prop) {
	if (typeof prop !== "string" || RegExpMethods.exec(/^(?:0|[1-9]\d*)$/, prop) === null) return false;
	// Keys from 2^32 - 1 up are ordinary members.
	return prop.length < 10 || (prop.length === 10 && prop < "4294967295");
}

/**
 * The run behind each view a run's `self` hands out.
 * @type {WeakMap<object, object>}
 * @private
 */
const RUN_OF_VIEW = new WeakMap();

/**
 * Functions read through a run's views, as handed out (see {@link runViewFunction}).
 * @type {WeakMap<Function, Function>}
 * @private
 */
const RUN_VIEW_FUNCTIONS = new WeakMap();

/**
 * How each view a run's `self` hands out of a node makes a change to the node itself (its prototype, its
 * extensibility): an inner run's view reading through it hands it the change, kept by the inner run (see
 * {@link makeRunSelf}).
 * @type {WeakMap<object, function("prototype"|"close", (object|null|undefined), function(object): boolean): boolean>}
 * @private
 */
const RUN_VIEW_NODE_CHANGES = new WeakMap();

/**
 * The receiver a function a run's view handed out runs with when it is called on the run's view of a node fronting an
 * instance of a class that declares `#private` fields: the instance itself, where its private fields are, once the
 * node's file is saved for the runs open (see {@link checkpointFile}), as before a call through the node. Null
 * for any other node.
 * @param {*} node - The node the view reads through.
 * @returns {object|null} The instance.
 * @internal
 */
function privateCallReceiver(node) {
	const wrapper = nodeWrapperOf(node);
	const impl = wrapper?.____slothletInternal?.impl;
	if (impl === null || impl === undefined || typeof impl !== "object") return null;
	const instance = layerUnderlying(impl);
	// A Proxy is asked nothing: reading its prototype would run its traps.
	if (instance === null || typeof instance !== "object" || util.types.isProxy(instance) || !declaresPrivate(instance)) return null;
	wrapper.___checkpointFile();
	return instance;
}

/**
 * The instance a method called on one of a run's views runs on, for a view of a node fronting an instance of a class
 * that declares `#private` fields (see {@link privateCallReceiver}); null for any other receiver.
 * @param {*} thisArg - The receiver the method was called with.
 * @returns {object|null} The instance.
 * @private
 */
function privateCallReceiverOf(thisArg) {
	if (thisArg === null || (typeof thisArg !== "object" && typeof thisArg !== "function")) return null;
	if (!WeakMapMethods.has(RUN_VIEW_REALS, thisArg)) return null;
	return privateCallReceiver(WeakMapMethods.get(RUN_VIEW_REALS, thisArg));
}

/**
 * Call a method a run's view hands out. It runs with the view itself as `this`, so what it reads and writes is the
 * run's, except for an instance of a class that declares `#private` fields, whose methods run on the instance itself
 * (the object the node the view reads through fronts), where the private fields are: whichever version of the method
 * the run reads, the one it held at the start included. Its public members still read as of the run's start through
 * the view; what such a method changes through `this` is the instance's. Run on the instance, the instance itself, as a
 * method returning `this` hands it back, is the view it was called on, and anything else it returns reaches the caller
 * as outside a run.
 * @param {Function} method - The method.
 * @param {*} thisArg - The receiver it was called with.
 * @param {Array<*>} args - The arguments.
 * @returns {*} What the caller gets.
 * @private
 */
function callOnRunView(method, thisArg, args) {
	const instance = privateCallReceiverOf(thisArg);
	if (instance === null) return Reflect.apply(method, thisArg, args);
	return privateCallResult(Reflect.apply(method, instance, args), instance, thisArg);
}

/**
 * What a method that ran on the instance behind one of a run's views (see {@link callOnRunView}) hands its caller: the
 * instance, as the method returned it or as it comes back through its node or the runtime's wrapper of it, is the view
 * the method was called on; anything else is what the method returned.
 * @param {*} result - What the method returned.
 * @param {object} instance - The instance it ran on.
 * @param {object} thisArg - The view it was called on.
 * @returns {*} What the caller gets.
 * @private
 */
function privateCallResult(result, instance, thisArg) {
	if (result === null || (typeof result !== "object" && typeof result !== "function")) return result;
	if (result === instance) return thisArg;
	const impl = nodeWrapperOf(result)?.____slothletInternal?.impl;
	if (impl !== null && impl !== undefined && typeof impl === "object" && layerUnderlying(impl) === instance) return thisArg;
	return runtime_unwrapClassInstance(result) === instance ? thisArg : result;
}

/**
 * The node the instance saves versions of for a node a run's view reads (see `helpers/run-snapshot`): the node itself,
 * or, for a node of a copy of the tree the run started on (built for the run when the instance changed that tree, see
 * `Slothlet#copyForSharers`), the node at the same path in the tree the run started on. The view reaches a node of the
 * copy only through members the instance has not changed since the run started, so that path holds the node the copy
 * was made from. Read by descriptors only, so no getter or trap runs.
 * @param {*} node - The node, as the view reads through it.
 * @param {object} snap - The run's snapshot.
 * @returns {*} The node whose versions answer for it.
 * @private
 */
function startNodeOf(node, snap) {
	const root = snap.root;
	if (root === null || root === undefined || (typeof root !== "object" && typeof root !== "function")) return node;
	const wrapper = nodeWrapperOf(node);
	if (wrapper === null) return node;
	const internal = wrapper.____slothletInternal;
	// A node of the tree the run started on (or of any tree but a copy) answers for itself.
	if ((internal.epoch ?? 0) >= 0 || typeof internal.apiPath !== "string" || internal.apiPath === "") return node;
	const segments = splitText(internal.apiPath, ".");
	let holder = root;
	let found = node;
	for (let index = 0; index < segments.length; index++) {
		const described = Reflect.getOwnPropertyDescriptor(holder, segments[index]);
		const child = described !== undefined && "value" in described ? resolveWrapper(described.value) : null;
		if (child === null) return node;
		holder = child;
		found = described.value;
	}
	return found;
}

/**
 * The target of a view a full-isolation run's `self` hands out (#803), holding the hook Node's `util.inspect` reads:
 * Node shows a Proxy's target rather than what its traps report, so the hook hands it what the view reads through, which
 * shows what the reading code may read, as `self` shows outside the run. What the run wrote is not shown.
 * @param {object|Function} shell - The empty target.
 * @param {object} parentSelf - What the view reads through.
 * @returns {object|Function} The target.
 * @private
 */
function runViewShell(shell, parentSelf) {
	Objects.defineProperty(shell, INSPECT_KEY, {
		__proto__: null,
		value: function inspectScopeSelf() {
			return parentSelf;
		},
		writable: false,
		enumerable: false,
		configurable: true
	});
	return shell;
}

/**
 * Load the node a stand-in stands for (see {@link isLazyStandIn}), without reading the member it stands for: a run's view
 * over a stand-in reads that member through its own views once the node has loaded, so a getter on the path runs once
 * (see `makeRunSelf` in `handlers/unified-wrapper/run`). A change queued through a stand-in that the node refused fails it, as
 * awaiting the stand-in does.
 * @param {object} standIn - The stand-in.
 * @returns {Promise<void>} Settles once the node has loaded.
 * @internal
 */
async function loadStandIn(standIn) {
	const wrapper = resolveWrapper(standIn);
	if (wrapper === null) return;
	if (!wrapper.____slothletInternal.state.materialized) await wrapper.___materialize();
	const refused = takeRefusedChange(wrapper, WeakMapMethods.get(WAITING_CHAINS, standIn) ?? []);
	if (refused) throw refused;
}

/**
 * Record a stand-in for one of the framework's root members (a view of the
 * `slothlet` namespace) as that member, so module code reading it through the scope's `self` is handed the same
 * view of it as outside the scope ({@link selfFrameworkView}). Anything else is left unrecorded.
 *
 * @param {object} copy - The stand-in.
 * @param {*} member - The value it stands in for.
 * @returns {object} `copy`.
 * @internal
 *
 * @example
 * registerFrameworkMemberCopy(viewOf(api.slothlet), api.slothlet);
 */
function registerFrameworkMemberCopy(copy, member) {
	const slothlet = WeakMapMethods.get(FRAMEWORK_MEMBERS, member);
	if (slothlet) registerFrameworkMember(copy, slothlet, WeakMapMethods.get(FRAMEWORK_MEMBER_NAMES, member));
	return copy;
}

/**
 * Whether a value read through a node now is the member a node's saved version holds: the same child node (or a view of
 * it), the node fronting the same object, or the same value.
 * @param {*} live - What the node hands out now.
 * @param {*} held - What the version holds.
 * @returns {boolean} True when they are one.
 * @internal
 */
function sameSnapshotMember(live, held) {
	if (live === held) return true;
	if (live === null || (typeof live !== "object" && typeof live !== "function")) return false;
	if (held === null || (typeof held !== "object" && typeof held !== "function")) return false;
	const liveWrapper = nodeWrapperOf(live);
	if (liveWrapper === null) return false;
	const heldWrapper = nodeWrapperOf(held);
	if (heldWrapper !== null) return heldWrapper === liveWrapper;
	const internal = liveWrapper.____slothletInternal;
	return internal.impl === held || internal.sourceValue === held || internal.moduleObject === held;
}

/**
 * The content a node had when a run started, when the instance has changed it since (see {@link captureNode}),
 * or null when the node is as it was.
 * @param {*} node - The node, as the run's view reads through it.
 * @param {object|null|undefined} snap - The run's snapshot (see `helpers/run-snapshot`).
 * @returns {{members: Map<PropertyKey, (object|symbol)>}|null} The content.
 * @internal
 */
function nodeVersion(node, snap) {
	if (snap === null || snap === undefined || snap.closed) return null;
	const wrapper = nodeWrapperOf(node);
	if (wrapper === null) return null;
	const held = versionAt(snap.instance, wrapper, snap.base);
	return held === CURRENT ? null : held;
}

/**
 * The prototype of a class a function node fronts (its function's own `prototype`), as the module holds it, or null.
 * @param {*} node - The node.
 * @returns {object|null} The prototype.
 * @internal
 */
function classPrototypeOf(node) {
	const wrapper = nodeWrapperOf(node);
	return wrapper === null ? null : wrapper.___wrapperClassPrototype();
}

/**
 * Whether a saved version of an object holds other than the object does now: other members, other attributes, or
 * another prototype. Read by descriptors only.
 * @param {object} content - The version (or the object itself).
 * @param {object} raw - The object.
 * @returns {boolean} True when it does.
 * @private
 */
function contentChanged(content, raw) {
	if (content === raw) return false;
	if (Reflect.getPrototypeOf(content) !== Reflect.getPrototypeOf(raw)) return true;
	const keys = Reflect.ownKeys(raw);
	if (Reflect.ownKeys(content).length !== keys.length) return true;
	for (let index = 0; index < keys.length; index++) {
		const now = Reflect.getOwnPropertyDescriptor(raw, keys[index]);
		const then = Reflect.getOwnPropertyDescriptor(content, keys[index]);
		if (then === undefined || !sameLookup({ from: content, described: then }, { from: raw, described: now })) return true;
	}
	return false;
}

/**
 * The prototype a run reads a node as inheriting from, when that differs from what the node reports now: the one it
 * held when the run started, when the instance set another on it since, or the run's view of it, when the instance
 * changed that prototype of a module's own since (see {@link inheritedAtStart}). Undefined when the run reads
 * the node's prototype as the node reports it.
 * @param {*} node - The node, as the run's view reads through it.
 * @param {{prototype?: (object|null|symbol)}|null} version - The node's saved version, if any.
 * @param {object} snap - The run's snapshot.
 * @returns {{prototype: (object|null)}|undefined} The prototype.
 * @internal
 */
function prototypeAtStart(node, version, snap) {
	const wrapper = nodeWrapperOf(node);
	if (wrapper === null || snap === null || snap === undefined || snap.closed) return undefined;
	const held = wrapper.___startPrototypes(version);
	if (held === undefined) return undefined;
	const { start, now } = held;
	if (start === null || isLanguagePrototype(start) || resolveWrapper(start) !== null)
		return start === now ? undefined : { prototype: start };
	if (start === now && !contentChanged(rawContent(snap, start), start)) return undefined;
	return { prototype: handOutRaw(snap, start) };
}

/**
 * Whether `node.__proto__ = x` on a node runs the language's own `__proto__` setter, as the set trap does for a node
 * fronting a module's own object that holds no `__proto__` member (#757); any other node takes it as a member write.
 * @param {*} node - The node, as a run's view reads through it.
 * @returns {boolean} True when the assignment sets the prototype.
 * @internal
 */
function protoAssignSetsPrototype(node) {
	const wrapper = nodeWrapperOf(node);
	return wrapper !== null && !hasOwn(wrapper, "__proto__") && moduleObjectOf(wrapper) !== null;
}

/**
 * Whether a node fronts a live object a run shares with the instance (an `EventEmitter`, an `EventTarget`): a run is
 * handed the node itself, so its listeners and what it emits or sets work both ways (see `isSharedLive` in
 * `helpers/run-snapshot`).
 * @param {*} value - The node, as read.
 * @returns {boolean} True for one.
 * @private
 */
function frontsSharedLive(value) {
	if (typeof value !== "object" || value === null) return false;
	const impl = nodeWrapperOf(value)?.____slothletInternal?.impl;
	return impl !== null && typeof impl === "object" && !util.types.isProxy(impl) && isSharedLive(impl);
}

/**
 * A function read through a run's view, as handed out: called with one of the run's views as its receiver, it runs on
 * the node the view reads through, as it would when read off that node.
 * @param {Function} fn - The function.
 * @returns {Function} The function as handed out.
 * @private
 */
function runViewFunction(fn) {
	let handed = WeakMapMethods.get(RUN_VIEW_FUNCTIONS, fn);
	if (handed === undefined) {
		// Called with one of the run's views as its receiver, it runs on that view: what it reads is what the run reads,
		// and what it writes stays in the run, as a method called on a copy of an object works on the copy.
		handed = new NativeProxy(fn, {
			__proto__: null,
			apply: (target, thisArg, args) => callOnRunView(target, thisArg, args)
		});
		WeakMapMethods.set(RUN_VIEW_FUNCTIONS, fn, handed);
	}
	return handed;
}

/**
 * Build a full-isolation run's `self` (`run()` / `scope()` with `isolation: "full"`): the run's own api, as the run sees
 * it, before and after the run has a tree of its own.
 *
 * @description
 * Phase 4 gives a run a tree of its own on its first change to the tree (`api.slothlet.api.add()` and the like). Until
 * then the run reads the tree it started on, which it shares, and a write through `self` must not reach that tree. This
 * `self` reads and writes through the ordinary path, with one difference:
 *
 * - **Reads** go to the node the reader is handed, every time, through the reader's own view of it and its read gate.
 *   Nothing is kept from one read to the next, so no reader is answered from another reader's read. What the run wrote
 *   at a member is read in place of the member, after the read rules for the member it stands in for have passed.
 *   Every node read is handed out as a view of this `self`, a lazy node's function included, so a write made below it is
 *   the run's too. Data, built-in objects (a `Map`, a `Buffer`, a `Date`) and other values are handed out as read. A
 *   plain object a member getter answers is the run's own copy of it (#1143): a write made through it stays in the run.
 * - **Writes**, definitions and deletions are made through the node they reach, whose own checks (key validation,
 *   ownership, permission write rules, the writer as the runtime attributes it) decide them as they do any write. A
 *   change the node lets through is kept in the run's record (see `runWrite` in `handlers/unified-wrapper`)
 *   instead of being made on the node.
 * - Once the run has a tree of its own, what it kept is written into that tree (see {@link Slothlet#ownTree} and
 *   `ApiManager#carryRunWrites`), and from then on this `self` reads and writes the run's tree as the instance's `self`
 *   does: `api` and `self` agree in the run.
 *
 * A change to a node itself — its prototype (`Object.setPrototypeOf`), its extensibility (`Object.preventExtensions`,
 * `seal`, `freeze`) — is a write at the node's path, checked by the node as an assignment is, and kept by the run: a
 * prototype it sets is the one the view reports and inherits through, and closing a view closes the run's view of the
 * node: its members as the run reads them then are fixed on it, and every other view of the node in the run reads it as
 * that view holds it. The node itself keeps its prototype and stays open. A run that later gets a tree of its own has
 * the prototype and the closing (and what the run changed on the closed node) written into that tree's node, in the
 * order made, and its views then read that node closed.
 *
 * A class's `prototype` read through a node is handed out as the run's view of it, as the framework's namespace is: a
 * change made to it, or below it, is checked as a write at its path and kept by the run, also once the run has a tree of
 * its own, which shares the prototype with the instance. `new` through the class's view makes a real instance of the
 * class and hands out the run's view of it, which reads what the run wrote to the prototype (see constructedView).
 *
 * @param {object} slothlet - The instance.
 * @param {object} parentSelf - The `self` the run starts from: the instance's bound api, or an outer run's `self`.
 * @param {object|null} record - The run's copy record (see `copyForRun` in `helpers/flow-stores`), or null.
 * @returns {object|Function} The run's `self`.
 * @private
 */
function makeRunSelf(slothlet, parentSelf, record) {
	// The run's snapshot (see helpers/run-snapshot): what it reads of the instance is the instance as of its start.
	const snap = record?.snap ?? null;
	const run = {
		// parent path key → (member → the change the run made there)
		entries: new Map(),
		// the changes, in the order made
		log: [],
		// path key → names below it that the run's changes reach (namespaces only the run wrote)
		below: new Map(),
		// path key → (what a view reads through → the view)
		views: new Map(),
		// path key → the view of a namespace only the run wrote
		synthetic: new Map(),
		// nodes the run wrote: a change below one is the run's own
		local: new WeakSet(),
		// the run's changes to the framework's namespace, in the order made (see frameworkViewAt)
		nsLog: [],
		// namespace path key → (member → the change the run made there)
		nsEntries: new Map(),
		// namespace path key → (what a view reads through → the view)
		nsViews: new Map(),
		// path key → the prototype the run gave the node there
		protos: new Map(),
		// path key → the node the run closed there and the view that closed it (see closedAt)
		closes: new Map(),
		// path key → the run's own copy of the array the node there holds, once the run changed it
		arrays: new Map(),
		// array copy → the tick of the run's clock it was made at (see `outerHeld`)
		arraysMade: new WeakMap(),
		// object `new` made through a view → the run's view of it (see constructedView)
		instances: new WeakMap(),
		forked: false,
		parent: WeakMapMethods.get(RUN_OF_VIEW, parentSelf) ?? null
	};
	/**
	 * Read through an outer run's view as of this run's start on it: what the outer run writes after this one opened
	 * does not reach this one.
	 * @template T
	 * @param {function(): T} read - The read.
	 * @returns {T} What it read.
	 */
	const readThroughOuter = (read) => {
		if (run.parent === null || snap === null || snap.parent === null) return read();
		const previous = outerReadAt;
		outerReadAt = { run: run.parent, start: snap.start };
		try {
			return read();
		} finally {
			outerReadAt = previous;
		}
	};
	/**
	 * What this run holds of its own (a member map, an array copy, the prototypes it gave), as the read being made reads
	 * it: a run opened in this one reads it as of its own start (see readThroughOuter).
	 * @template T
	 * @param {T|undefined} held - What the run holds now.
	 * @param {boolean} [copy=false] - Whether it is a copy the run made, which a run opened before it was made does not read.
	 * @returns {T|undefined} What the read reads.
	 */
	const outerHeld = (held, copy = false) => {
		if (held === undefined || outerReadAt === null || outerReadAt.run !== run || snap === null) return held;
		if (copy && (WeakMapMethods.get(run.arraysMade, held) ?? 0) >= outerReadAt.start) return undefined;
		const version = versionAt(snap, held, outerReadAt.start);
		return version === CURRENT ? held : version;
	};
	/**
	 * The content a node of an outer run's own tree (one that run got when it changed its tree, see
	 * `Slothlet#_runTreeSnapshot`) had when this run started on that run: null while it is as it was then, undefined for a
	 * node of no outer run's tree.
	 * @param {*} node - The node, as the view reads through it.
	 * @returns {object|null|undefined} The content.
	 */
	const outerTreeVersion = (node) => {
		if (snap === null || snap.parent === null) return undefined;
		const wrapper = nodeWrapperOf(node);
		const epoch = wrapper === null ? 0 : (wrapper.____slothletInternal.epoch ?? 0);
		if (epoch >= 0) return undefined;
		const owner = slothlet._runTreeSnapshot?.(epoch) ?? null;
		if (owner === null) return undefined;
		for (let at = snap; at.parent !== null; at = at.parent) {
			if (at.parent !== owner) continue;
			const held = versionAt(owner, wrapper, at.start);
			return held === CURRENT ? null : held;
		}
		return undefined;
	};
	/**
	 * The root of this run's own tree as a run opened in this one reads it now (see readThroughOuter): the members it
	 * held when that run started, when this run changed it since; null otherwise.
	 * @returns {object|null} The root's saved members.
	 */
	const ownRootAtOuterRead = () => {
		if (outerReadAt === null || outerReadAt.run !== run || snap === null) return null;
		const api = slothlet.api;
		if (api === null || api === undefined || (typeof api !== "object" && typeof api !== "function")) return null;
		const held = versionAt(snap, api, outerReadAt.start);
		return held === CURRENT ? null : held;
	};
	const keyOf = (parts) => ArrayMethods.join(parts, RUN_PATH_SEPARATOR);
	/**
	 * What a view of the node at a path stands for, the same for every view of it whoever read it: the node's wrapper,
	 * or what the view reads through when that is no node (an object the run wrote, a namespace only the run wrote).
	 * @param {*} real - What the view reads through.
	 * @returns {*} The node.
	 */
	const nodeOfView = (real) => (real === undefined ? run : (nodeWrapperOf(real) ?? real));
	/**
	 * The view that closed the node at a path in the run, when the run closed that node there: every view of the node
	 * reads it closed as that view holds it (a run opened in this one, as of its own start). A node the run put at the
	 * path after it closed another is not closed by that.
	 * @param {string} key - The path key.
	 * @param {*} real - What a view of the node there reads through.
	 * @returns {object|Function|undefined} The view.
	 */
	const closedAt = (key, real) => {
		const closes = outerHeld(run.closes);
		const held = closes === undefined ? undefined : MapMethods.get(closes, key);
		return held !== undefined && held.node === nodeOfView(real) ? held.view : undefined;
	};
	/**
	 * Keep a change the run made.
	 * @param {string[]} parts - The path of the node changed.
	 * @param {string|symbol} prop - The member.
	 * @param {object} change - The change as the node's trap handed it.
	 * @returns {boolean} True.
	 */
	const keep = (parts, prop, change) => {
		if (change.parts) {
			parts = listCopy(change.parts, 0, change.parts.length - 1);
			prop = change.parts[change.parts.length - 1];
		}
		const key = keyOf(parts);
		let members = MapMethods.get(run.entries, key);
		if (members === undefined) {
			members = new Map();
			MapMethods.set(run.entries, key, members);
		}
		const entry = { __proto__: null, ...change, parts, prop, tick: ++RUN_CHANGE_TICK };
		// A run opened in this one reads what this one had written when it opened: what it held here is kept first.
		if (snap !== null) beforeChange(snap, members, shallowCopy);
		MapMethods.set(members, prop, entry);
		listPush(run.log, entry);
		for (let index = 0; index < parts.length; index++) {
			const above = keyOf(listCopy(parts, 0, index));
			let names = MapMethods.get(run.below, above);
			if (names === undefined) {
				names = new Set();
				MapMethods.set(run.below, above, names);
			}
			SetMethods.add(names, parts[index]);
		}
		const value = change.op === "define" ? change.descriptor.value : change.value;
		if (value !== null && (typeof value === "object" || typeof value === "function")) WeakSetMethods.add(run.local, value);
		return true;
	};
	/**
	 * The store of the code running now, for the writers a write through the root is made as.
	 * @returns {object|null} The store.
	 */
	const runningStore = () =>
		slothlet.contextManager?.tryGetContext?.(slothlet.instanceID) ?? slothlet.contextManager?.tryGetContext?.() ?? null;

	/**
	 * The view of the node at `parts` that reads through `real`.
	 * @param {string[]} parts - The node's path.
	 * @param {*} real - What the view reads through: the reader's node, an outer run's view, or undefined for a
	 *   namespace only the run wrote.
	 * @param {boolean} local - Whether the node is one the run wrote (or lies below one).
	 * @returns {object|Function} The view.
	 */
	const viewAt = (parts, real, local) => {
		const key = keyOf(parts);
		// A node the run closed reads as the view that closed it holds it (#1133).
		const shut = closedAt(key, real);
		if (shut !== undefined) return shut;
		if (real === undefined) {
			const made = MapMethods.get(run.synthetic, key);
			if (made !== undefined) return made;
		} else {
			const byReal = MapMethods.get(run.views, key);
			const made = byReal === undefined ? undefined : WeakMapMethods.get(byReal, real);
			if (made !== undefined) return made;
		}
		const view = makeView(parts, real, local);
		if (real === undefined) MapMethods.set(run.synthetic, key, view);
		else {
			let byReal = MapMethods.get(run.views, key);
			if (byReal === undefined) {
				byReal = new WeakMap();
				MapMethods.set(run.views, key, byReal);
			}
			WeakMapMethods.set(byReal, real, view);
		}
		return view;
	};

	/**
	 * Make a view (see {@link viewAt}).
	 * @param {string[]} parts - The node's path.
	 * @param {*} real - What it reads through.
	 * @param {boolean} local - Whether the node is the run's own.
	 * @returns {object|Function} The view.
	 */
	const makeView = (parts, real, local) => {
		const key = keyOf(parts);
		const atRoot = parts.length === 0 && real === parentSelf;
		const atInstanceRoot = atRoot && !WeakMapMethods.has(RUN_OF_VIEW, parentSelf);
		const callable = typeof real === "function";
		// A view of an array is an array, as the node it reads through is: its target is one.
		const arrayView = !callable && Arrays.isArray(real);
		const shell = runViewShell(callable ? FunctionMethods.bind(function () {}) : arrayView ? [] : {}, real ?? {});
		const own = (prop) => {
			// A run opened in this one reads what this one had written when it opened (see readThroughOuter).
			const members = outerHeld(MapMethods.get(run.entries, key));
			return members === undefined ? undefined : MapMethods.get(members, prop);
		};
		const below = (prop) => {
			const names = typeof prop === "string" ? MapMethods.get(run.below, key) : undefined;
			return names !== undefined && SetMethods.has(names, prop);
		};
		let syncing = false;
		/**
		 * Give this view what the view that closed the node holds (see closedAt): its members, prototype and closing.
		 * @param {object|Function} other - The view that closed the node.
		 * @returns {void}
		 */
		const syncShell = (other) => {
			syncing = true;
			try {
				const keys = Reflect.ownKeys(other);
				const held = setFrom(keys);
				for (let index = 0, mine = Reflect.ownKeys(shell); index < mine.length; index++)
					if (!SetMethods.has(held, mine[index])) Reflect.deleteProperty(shell, mine[index]);
				for (let index = 0; index < keys.length; index++) {
					const described = Reflect.getOwnPropertyDescriptor(other, keys[index]);
					if (described !== undefined) Reflect.defineProperty(shell, keys[index], { __proto__: null, ...described });
				}
				if (Reflect.isExtensible(shell)) Reflect.setPrototypeOf(shell, Reflect.getPrototypeOf(other));
				Reflect.preventExtensions(shell);
			} finally {
				syncing = false;
			}
		};
		/**
		 * Give this view what the node of the run's tree holds, once that node is closed: its members as the view hands
		 * them out, with the attributes the node gives them, its prototype and its closing.
		 * @param {object|Function} node - The node.
		 * @returns {void}
		 */
		const mirrorNode = (node) => {
			syncing = true;
			try {
				const keys = Reflect.ownKeys(node);
				const held = setFrom(keys);
				for (let index = 0, mine = Reflect.ownKeys(shell); index < mine.length; index++)
					if (!SetMethods.has(held, mine[index])) Reflect.deleteProperty(shell, mine[index]);
				for (let index = 0; index < keys.length; index++) {
					const described = Reflect.getOwnPropertyDescriptor(node, keys[index]);
					if (described === undefined) continue;
					const given = { __proto__: null, ...described };
					if ("value" in given) given.value = forkedHandOut(keys[index], given.value);
					Reflect.defineProperty(shell, keys[index], given);
				}
				if (Reflect.isExtensible(shell)) {
					Reflect.setPrototypeOf(shell, Reflect.getPrototypeOf(view));
					Reflect.preventExtensions(shell);
				}
			} finally {
				syncing = false;
			}
		};
		/**
		 * Whether the view is closed: closed itself, or another view of the node closed it in the run (a view read before
		 * that, by whoever read it), which this one then answers as; once the run has a tree of its own, whether that
		 * tree's node is closed, which the view then answers as (#1133).
		 * @returns {boolean} True when closed.
		 */
		const closed = () => {
			if (syncing) return false;
			if (forked()) {
				const node = treeNode();
				if (node !== null && !Reflect.isExtensible(node)) mirrorNode(node);
			} else {
				const other = closedAt(key, real);
				if (other !== undefined && other !== view) syncShell(other);
			}
			return !Reflect.isExtensible(shell);
		};
		// The run's own copy of the array, once the run changed it: every view of the node at this path reads it.
		const arrayCopy = () => (arrayView ? outerHeld(MapMethods.get(run.arrays, key), true) : undefined);
		// Whether the run's copy of the array answers for `prop`: its elements and `length`, and any member it holds.
		const copyAnswers = (copy, prop) => copy !== undefined && (Objects.hasOwn(copy, prop) || isArrayIndexKey(prop));
		/**
		 * The run's copy of the array, made from what the view reads now on the run's first change to it.
		 * @returns {Array<*>} The copy.
		 */
		const takeArrayCopy = () => {
			let copy = MapMethods.get(run.arrays, key);
			if (copy === undefined) {
				copy = [];
				// Copied from what the run reads: the array as of the run's start, when the instance changed it since.
				const version = snapshotOf();
				const heldAt = (name) => {
					const held = version === null ? undefined : MapMethods.get(version.members, name);
					return held === undefined || held.live ? undefined : held;
				};
				const length = heldAt("length")?.value ?? Reflect.get(real, "length");
				for (let index = 0; index < length; index++) {
					const name = String(index);
					const held = heldAt(name);
					if (held !== undefined) copy[index] = snapshotValue(held.value);
					else if (version === null && Reflect.getOwnPropertyDescriptor(real, name) !== undefined) copy[index] = Reflect.get(real, name);
				}
				copy.length = length;
				MapMethods.set(run.arrays, key, copy);
				if (snap !== null) WeakMapMethods.set(run.arraysMade, copy, snap.clock);
			}
			return copy;
		};
		// What the view reads through once the run has a tree of its own: a node read before still answers for the
		// run's tree (phase 4 forwards it there); a namespace only the run wrote is found in that tree by its path.
		const current = () => {
			if (real !== undefined) return real;
			// The run's tree, read as the run's views read it, also when the host calls through the view.
			return asRunView(() => {
				let node = slothlet.boundApi;
				for (let index = 0; index < parts.length && node !== null && node !== undefined; index++) node = node[parts[index]];
				return node;
			});
		};
		const forked = () => run.forked && delegatedRunSink === null;
		/**
		 * The node at the view's path in the run's own tree, read there whatever the view reads through (a node read
		 * before the run had that tree is the instance's): what a closing through the view closes once the run has a tree
		 * of its own. The root keeps its own way (the run's view of it closes alone), so it has none.
		 * @returns {object|Function|null} The node.
		 */
		const treeNode = () => {
			if (parts.length === 0) return null;
			const node = asRunView(() => {
				let at = slothlet.boundApi;
				for (let index = 0; index < parts.length && at !== null && at !== undefined; index++) at = at[parts[index]];
				return at;
			});
			return node !== null && (typeof node === "object" || typeof node === "function") ? node : null;
		};
		/**
		 * What awaiting the view over a stand-in settles with (see readMember): the stand-in's node loads, and the view's
		 * path is read again from the run's root.
		 * @param {function(*): *} [onFulfilled] - Called with the value.
		 * @param {function(*): *} [onRejected] - Called with the error.
		 * @returns {Promise<*>} The promise `then` makes.
		 */
		const standInThen = (onFulfilled, onRejected) => {
			// Only the node loads here: the member is read once, through the run's views, below.
			const loaded = loadStandIn(unwrapSelfView(real));
			const read = PromiseMethods.then(loaded, () => {
				let value = root;
				for (let index = 0; index < parts.length && value !== null && value !== undefined; index++) value = value[parts[index]];
				return value;
			});
			return PromiseMethods.then(read, onFulfilled, onRejected);
		};
		// The node's content as of the run's start, when the instance changed it since (see helpers/run-snapshot); null
		// while it is as it was, and for what the view does not read of the instance (a node the run wrote, the root, an
		// outer run's view, the run's own tree).
		const snapshotOf = () => {
			if (
				snap === null ||
				local ||
				real === undefined ||
				real === null ||
				atInstanceRoot ||
				run.forked ||
				WeakMapMethods.has(RUN_OF_VIEW, real)
			)
				return null;
			// A node of an outer run's own tree reads as that run held it when this one started on it.
			const outer = outerTreeVersion(real);
			return outer !== undefined ? outer : nodeVersion(startNodeOf(real, snap), snap);
		};
		// What a saved member is handed out as: a node as `self` hands it to the reader.
		const snapshotValue = (value) => (isApiNode(value) ? selfView(value) : value);
		// The instance's root as of the run's start, when the instance changed it since (a member replaced, added or
		// deleted): the members its api held then. Null while it is as it was, and for every view but the root's.
		const rootVersion = () => {
			if (snap === null || !atInstanceRoot || run.forked) return null;
			// The root the run started on: the instance saves its versions there, also once the run reads a copy of its tree.
			const api = snap.root ?? slothlet.api;
			if (api === null || api === undefined || (typeof api !== "object" && typeof api !== "function")) return null;
			const held = versionAt(snap.instance, api, snap.base);
			return held === CURRENT ? null : held;
		};
		/**
		 * The prototype the root had when the run started, from its saved version, when the instance gave it another since.
		 * @param {object} atStart - The root's saved version (see rootVersion).
		 * @returns {object|null|undefined} The prototype, or undefined while the root has the same one.
		 */
		const rootStartPrototype = (atStart) => {
			const roots = slothlet.____rootPrototypes;
			if (roots === undefined) return undefined;
			const from = Reflect.getPrototypeOf(atStart);
			return from === roots.held() ? undefined : from;
		};
		// Whether a member of the root is one the snapshot answers for: a member of the api, not one of the framework's.
		const rootMember = (prop) => typeof prop === "string" && !SetMethods.has(RUN_FRAMEWORK_ROOTS, prop);
		/**
		 * A value read at `prop`, as the view hands it out.
		 * @param {string|symbol} prop - The member.
		 * @param {*} value - What was read.
		 * @param {boolean} childLocal - Whether it is the run's own.
		 * @returns {*} The value handed out.
		 */
		const handOut = (prop, value, childLocal) => {
			const member = value !== null && (typeof value === "object" || typeof value === "function");
			// The framework's own root members (the namespace, `shutdown`, `destroy`) are handed out as the run's views of
			// them, so a change made to one, or below one, stays in the run.
			if (atRoot && member && typeof prop === "string" && SetMethods.has(RUN_FRAMEWORK_ROOTS, prop)) {
				return registerFrameworkMemberCopy(frameworkViewAt([prop], value), value);
			}
			// `instanceof` against the class holds for an instance inheriting through the run's view of its prototype.
			if (prop === Symbol.hasInstance && callable && typeof value === "function") return hasInstanceOf(value);
			if (typeof prop === "symbol" || (atRoot && SetMethods.has(RUN_FRAMEWORK_ROOTS, prop))) return value;
			// An emitter or `EventTarget` is a live object the run shares with the instance: its node, as read.
			if (!childLocal && isApiNode(value) && frontsSharedLive(value)) return value;
			// A built-in data object (a `Map`, a `Set`, a `Date`, a typed array), or a node fronting one, is the run's own copy
			// of it, made on the run's first read from what it held when the run started: a real object of its kind, whose
			// changes stay in the run.
			if (snap !== null && !childLocal && member) {
				const builtin = builtinBehind(value);
				if (builtin !== null) return builtinCopy(snap, builtin);
				// A stand-in, or a crossing view, of an ordinary object of a module's reads the object as the run does, and
				// what is written through it stays in the run (#1122).
				if (typeof value === "object" && util.types.isProxy(value)) {
					const viewed = runProxyView(snap, value);
					if (viewed !== value) return viewed;
				}
			}
			// A stand-in for a node not loaded yet is the run's view of it too, so what it settles with is read through the
			// run's views once the node has loaded (see standInThen).
			if (
				WeakMapMethods.has(RUN_OF_VIEW, value) ||
				isApiNode(value) ||
				(snap !== null && !childLocal && isLazyStandIn(unwrapSelfView(value)))
			) {
				return viewAt(concatLists(parts, [prop]), value, childLocal || WeakSetMethods.has(run.local, value));
			}

			// A class's prototype is no node: it is handed out as the run's view of it, so a change made to it stays in the run.
			if (prop === "prototype" && callable && !childLocal && value !== null && typeof value === "object") {
				return frameworkViewAt(concatLists(parts, [prop]), value, false, true);
			}
			// A function the language gives every object or function (`constructor`, `toString`, `hasOwnProperty`) works on the
			// view as on the node and is handed out as it is; any other runs on the node when the view is its receiver.
			if (typeof value !== "function" || typeof prop !== "string") return value;
			if (value === Reflect.get(Objects.prototype, prop) || value === Reflect.get(Functions.prototype, prop)) return value;
			// Any other function the root holds as its own (a routine's root cascade) is no node, so no node trap keeps a
			// change made to it in the run: it is handed out as the run's view of it, as the framework's members are. Called
			// through the root, it runs on what the root's view reads through, as before.
			if (atRoot && !WeakSetMethods.has(run.local, value) && Reflect.getOwnPropertyDescriptor(real, prop) !== undefined) {
				return frameworkViewAt([prop], value, true);
			}
			return runViewFunction(value);
		};
		/**
		 * What a member getter's answer becomes for the run, when it is a plain object or an array of the instance's (#1143):
		 * the run's own copy of it, one per original object per run (see `ownCopy` in `helpers/run-snapshot`), so a write made through
		 * it stays in the run and its identity holds within the run. A plain object the run holds of its own, a node, a run's
		 * view, a Proxy, a built-in or a prototype is handed out as the getter returned it, as `handOut` hands them out.
		 * @param {string} prop - The member the getter answered.
		 * @param {*} value - What the getter returned.
		 * @returns {*} The value handed out.
		 */
		const getterCopy = (prop, value) => {
			if (
				snap === null ||
				prop === "prototype" ||
				value === null ||
				typeof value !== "object" ||
				util.types.isProxy(value) ||
				WeakSetMethods.has(run.local, value) ||
				WeakMapMethods.has(RUN_OF_VIEW, value) ||
				isRawRunView(value)
			)
				return value;
			// A run or scope open in this one reads through this view while its own record runs (its `self` is this view
			// under partial isolation): what it reads is its own, on the instance as it is now — not a copy of this run's.
			if (runningRecord(slothlet) !== record) return value;
			const prototype = Reflect.getPrototypeOf(value);
			return prototype === Objects.prototype || prototype === Arrays.prototype || prototype === null ? ownCopy(snap, value) : value;
		};
		/**
		 * What a call through the view hands back, as the run is handed it: an object the function returned as itself (one
		 * its module keeps, say) is the run's view of it, read as of the run's start, and a built-in the run's own copy.
		 * Nodes, views and shared live objects are handed back as they are.
		 * @param {*} result - What the call returned.
		 * @returns {*} What the run is handed.
		 */
		const runResult = (result) => {
			if (snap === null || result === null || typeof result !== "object") return result;
			// An outer run's view of an object it returned is read as this run reads that object.
			if (isRawRunView(result)) return handOutRaw(snap, result);
			if (isApiNode(result) || WeakMapMethods.has(RUN_OF_VIEW, result) || util.types.isProxy(result)) return result;
			// What an async call settles with is handed to the run as what it returns is.
			if (util.types.isPromise(result)) return handOutSettled(snap, result, runResult);
			return handOutRaw(snap, result);
		};
		let hasInstance = null;
		/**
		 * The `Symbol.hasInstance` the class view answers: the class's own answer, or whether `instance` inherits through
		 * the run's view of the class's prototype.
		 * @param {Function} own - The class's own `Symbol.hasInstance`.
		 * @returns {Function} The function handed out.
		 */
		const hasInstanceOf = (own) => {
			if (hasInstance !== null && hasInstance.own === own) return hasInstance.fn;
			const fn = (instance) => {
				if (Reflect.apply(own, real, [instance])) return true;
				if (instance === null || (typeof instance !== "object" && typeof instance !== "function")) return false;
				const prototype = Reflect.get(view, "prototype");
				// The run's view of the class's own prototype (read as of the run's start) stands for it too.
				const classPrototype = classPrototypeOf(real);
				for (let proto = Reflect.getPrototypeOf(instance); proto !== null; proto = Reflect.getPrototypeOf(proto)) {
					if (proto === prototype || (classPrototype !== null && proto === classPrototype)) return true;
					if (classPrototype !== null && isRawRunView(proto) && rawBehind(proto) === classPrototype) return true;
				}
				return false;
			};
			hasInstance = { own, fn };
			return fn;
		};
		// The prototype the run gave the node, if it gave one.
		const given = () => {
			const protos = outerHeld(run.protos);
			return MapMethods.has(protos, key) ? { prototype: MapMethods.get(protos, key) } : null;
		};
		/**
		 * Hold a read of what the run wrote at `prop` to the read rules of the member it stands in for: the member read
		 * as the reader reads it, and the value at the member's path.
		 * @param {string|symbol} prop - The member.
		 * @param {*} value - What the run wrote there.
		 * @returns {void}
		 */
		const gateShadow = (prop, value) => {
			if (real === undefined || real === null || typeof prop !== "string") return;
			Reflect.get(real, prop);
			const gate = atInstanceRoot ? rootGate(slothlet) : nodeWrapperOf(real);
			if (gate) enforceRead(gate, prop, unwrapSelfView(value));
		};
		// Whether the view reads the node's prototypes as of the run's start (see inheritedAtStart): what it reads
		// of the instance, as snapshotOf() does.
		const startable = () =>
			snap !== null &&
			!local &&
			real !== undefined &&
			real !== null &&
			!atInstanceRoot &&
			!run.forked &&
			!WeakMapMethods.has(RUN_OF_VIEW, real);
		/**
		 * Read a member the node inherits, from where the run reads it as of its start (see inheritedAtStart):
		 * checked by the node's read gate for the reader, with the view as the receiver, so a getter runs once, on it.
		 * @param {string|symbol} prop - The member.
		 * @param {object|null} from - Where it is read.
		 * @param {*} receiver - The receiver of the read.
		 * @returns {*} The value.
		 */
		const inheritedRead = (prop, from, receiver) => {
			const value = from === null ? undefined : Reflect.get(from, prop, receiver);
			const gate = typeof prop === "string" ? nodeWrapperOf(real) : null;
			if (gate) enforceRead(gate, prop, value);
			if (value !== null && typeof value === "object" && !isApiNode(value)) return handOutRaw(snap, value);
			return handOut(prop, value, local);
		};
		/**
		 * Read a member before the run has a tree of its own.
		 * @param {string|symbol} prop - The member.
		 * @param {*} receiver - The receiver of the read.
		 * @returns {*} The value.
		 */
		const readMember = (prop, receiver) => {
			// A read through a stand-in for a node not loaded yet waits for the node to load, then is made again through the
			// run's views, so it reads the node as of the run's start, as a read made after the load does.
			if (prop === "then" && snap !== null && !local && real !== null && real !== undefined && isLazyStandIn(unwrapSelfView(real)))
				return standInThen;
			if (arrayView) {
				const copy = arrayCopy();
				if (copyAnswers(copy, prop)) {
					if (!Objects.hasOwn(copy, prop)) return undefined;
					const value = copy[prop];
					gateShadow(prop, value);
					return handOut(prop, value, local);
				}
				// An array method works on the view itself, as it works on any array: what it reads and writes is the run's.
				if (
					typeof prop === "string" &&
					prop !== "length" &&
					!isArrayIndexKey(prop) &&
					Reflect.has(ARRAY_PROTOTYPE, prop) &&
					Reflect.getOwnPropertyDescriptor(real, prop) === undefined &&
					given() === null
				) {
					return Reflect.get(ARRAY_PROTOTYPE, prop);
				}
			}
			const entry = own(prop);
			if (entry !== undefined) {
				if (entry.op === "delete") return undefined;
				if (entry.op === "define" && !("value" in entry.descriptor)) {
					gateShadow(prop, undefined);
					return typeof entry.descriptor.get === "function" ? Reflect.apply(entry.descriptor.get, receiver, []) : undefined;
				}
				const value = entry.op === "define" ? entry.descriptor.value : entry.value;
				gateShadow(prop, value);
				return handOut(prop, value, true);
			}
			// A member the node does not hold itself is inherited from the prototype the run gave it, if it gave one: a namespace
			// only the run wrote holds nothing else.
			const gave = given();
			if (real === undefined || real === null) {
				if (below(prop)) return viewAt(concatLists(parts, [prop]), undefined, true);
				return gave === null || gave.prototype === null ? undefined : Reflect.get(gave.prototype, prop, receiver);
			}
			if (gave !== null && Reflect.getOwnPropertyDescriptor(real, prop) === undefined) {
				return gave.prototype === null ? undefined : Reflect.get(gave.prototype, prop, receiver);
			}
			// A member of the root the instance replaced, added or deleted since the run started reads as it was then, through
			// the root's read gate for the reader.
			const atStart = rootMember(prop) ? rootVersion() : null;
			if (atStart !== null) {
				const held = Reflect.getOwnPropertyDescriptor(atStart, prop);
				if (held === undefined) {
					if (Objects.hasOwn(slothlet.api, prop)) {
						gateShadow(prop, undefined);
						return undefined;
					}
					// A member the root held neither then nor now is inherited from the prototype the root had then.
					const from = rootStartPrototype(atStart);
					if (from !== undefined) {
						const value = from === null ? undefined : Reflect.get(from, prop, receiver);
						enforceRead(rootGate(slothlet), prop, unwrapSelfView(value));
						return handOut(prop, value, local);
					}
				} else if ("value" in held && held.value !== Reflect.getOwnPropertyDescriptor(slothlet.api, prop)?.value) {
					enforceRead(rootGate(slothlet), prop, unwrapSelfView(held.value));
					return handOut(prop, selfView(held.value), local);
				} else if (!("value" in held)) {
					// An accessor the root held then that it holds no longer, or holds another way now, runs as it was then.
					const now = Reflect.getOwnPropertyDescriptor(slothlet.api, prop);
					if (now === undefined || "value" in now || now.get !== held.get) {
						enforceRead(rootGate(slothlet), prop, undefined);
						return typeof held.get === "function" ? handOut(prop, Reflect.apply(held.get, receiver, []), local) : undefined;
					}
				}
			}
			// A getter the module's object holds runs with the view as `this`, so it reads what the run wrote. A plain object
			// it answers is the run's own copy of it (#1143), so a write made through it stays in the run.
			const accessor = atInstanceRoot ? null : viewAccessor(real, prop);
			if (accessor !== null) {
				const gate = nodeWrapperOf(real);
				if (gate) enforceRead(gate, prop, undefined);
				return typeof accessor.get === "function"
					? handOut(prop, getterCopy(prop, runViewAccessor(accessor, accessor.get, receiver, [])), local)
					: undefined;
			}
			// What the instance changed since the run started reads as it was then. The read is made through the node all the
			// same, so the node's own read gate decides it for the reader, against the rules the run holds.
			const version = snapshotOf();
			if (version !== null) {
				const held = MapMethods.get(version.members, prop);
				if (held === undefined) {
					// What the node did not hold itself it inherited from the prototypes it inherited from then: read there when
					// that answers otherwise now, and through the node when it answers the same.
					const inherited = inheritedAtStart(real, version, snap, prop, true);
					if (inherited !== undefined && !inherited.same) return inheritedRead(prop, inherited.from, receiver);
					if ((inherited === undefined || !inherited.found) && holdsOwnMember(real, prop)) {
						gateShadow(prop, undefined);
						return undefined;
					}
				} else if (held.accessor !== undefined && !holdsOwnMember(real, prop)) {
					// An accessor the node held then and the instance deleted since runs as it was then. A plain object it
					// answers is the run's own copy of it (#1143), as one a getter still held answers.
					const gate = nodeWrapperOf(real);
					if (gate) enforceRead(gate, prop, undefined);
					const getter = held.accessor.get;
					if (typeof getter !== "function") return undefined;
					return handOut(
						prop,
						getterCopy(prop, gate ? runViewAccessor({ wrapper: gate }, getter, receiver, []) : Reflect.apply(getter, receiver, [])),
						local
					);
				} else if (!held.live) {
					const live = throughRunView(() => Reflect.get(real, prop));
					if (sameSnapshotMember(live, held.value)) return handOut(prop, live, local);
					const gate = nodeWrapperOf(real);
					if (gate) enforceRead(gate, prop, unwrapSelfView(held.value));
					return handOut(prop, snapshotValue(held.value), local);
				}
			} else if (startable()) {
				// A member the node inherits from a prototype of a module's own the instance changed since the run started
				// reads as it was then.
				const inherited = inheritedAtStart(real, null, snap, prop, false);
				if (inherited !== undefined && !inherited.same) return inheritedRead(prop, inherited.from, receiver);
			}
			let value = WeakMapMethods.has(RUN_OF_VIEW, real)
				? readThroughOuter(() => Reflect.get(real, prop))
				: throughRunView(() => Reflect.get(real, prop));
			// A member of the instance's root is handed to a reader as `self` hands it: a view keeping who read it.
			if (atInstanceRoot && typeof prop === "string" && !SetMethods.has(RUN_FRAMEWORK_ROOTS, prop)) value = selfView(value);
			if (value === undefined && below(prop)) return viewAt(concatLists(parts, [prop]), undefined, true);
			return handOut(prop, value, local);
		};
		/**
		 * Make a change through the view: on the node, checked by it and kept by the run.
		 * @param {"set"|"define"|"delete"} op - The change.
		 * @param {string|symbol} prop - The member.
		 * @param {*} payload - The value or descriptor.
		 * @returns {boolean} Whether it was made.
		 */
		const change = (op, prop, payload) => {
			const apply = (target) =>
				op === "set"
					? Reflect.set(target, prop, payload)
					: op === "define"
						? Reflect.defineProperty(target, prop, payload)
						: Reflect.deleteProperty(target, prop);
			if (closed()) {
				// Once the run has a tree of its own, made on that tree's closed node, which the view then answers as.
				if (forked()) {
					const node = treeNode();
					if (node === null || Reflect.isExtensible(node)) return apply(shell);
					const done = apply(node);
					closed();
					return done;
				}
				// Made on what the view that closed the node holds, as the language makes it on a closed object.
				const other = closedAt(key, real);
				if (other !== undefined && other !== view) {
					const done = apply(other);
					syncShell(other);
					return done;
				}
				const done = apply(shell);
				// A change made to a node the run closed before it has a tree of its own is kept for that tree, in the order made.
				if (done && other === view && !run.forked && delegatedRunSink === null && parts.length !== 0) {
					listPush(run.log, {
						__proto__: null,
						op,
						parts: listCopy(parts),
						prop,
						...(op === "set" ? { value: payload } : op === "define" ? { descriptor: { __proto__: null, ...payload } } : {}),
						tick: ++RUN_CHANGE_TICK
					});
				}
				return done;
			}
			if (forked()) return apply(current());
			// A node the run wrote is the run's own: the change is made on it, by its own checks.
			if (local && real !== undefined) return apply(real);
			// A setter the module's object holds runs with the view as `this`, so what it writes stays in the run.
			if (op === "set" && !atInstanceRoot && delegatedRunSink === null) {
				const accessor = viewAccessor(real, prop);
				if (accessor !== null) {
					if (typeof accessor.set !== "function") return false;
					runViewAccessor(accessor, accessor.set, view, [payload]);
					return true;
				}
			}
			let sink = delegatedRunSink ?? ((made) => keep(parts, prop, made));
			// A change to an array is made on the run's own copy of it, once the node has let it through.
			if (arrayView && delegatedRunSink === null) {
				const copy = takeArrayCopy();
				const kept = sink;
				sink = (made) => {
					// A run opened in this one reads the copy as it was when it opened.
					if (snap !== null) beforeChange(snap, copy, shallowCopy);
					const done =
						made.op === "set"
							? Reflect.set(copy, prop, made.value)
							: made.op === "define"
								? Reflect.defineProperty(copy, prop, made.descriptor)
								: Reflect.deleteProperty(copy, prop);
					if (done) kept(made);
					return done;
				};
			}
			// An outer run's view: the change goes through it, kept by this run.
			if (WeakMapMethods.has(RUN_OF_VIEW, real)) {
				const previous = delegatedRunSink;
				delegatedRunSink = sink;
				try {
					return apply(real);
				} finally {
					delegatedRunSink = previous;
				}
			}
			const apiManager = slothlet.handlers.apiManager;
			const writers = () => trustedRootOwn.writersOf(runningStore() ?? {});
			if (real === undefined) {
				// A namespace only the run wrote: a write below it is checked as a write at its full path.
				const path = ArrayMethods.join(concatLists(parts, [String(prop)]), ".");
				if (op === "set" && typeof prop === "string") {
					runWrite(slothlet.boundApi, path, sink, () => apiManager.setOwnedProperty(path, payload, writers()));
					return true;
				}
				const writing = writers();
				for (let index = 0; index < writing.length; index++)
					if (writing[index]) apiManager.assertOwnedWrite(concatLists(parts, [String(prop)]), writing[index]);
				return sink(op === "delete" ? { op } : { op, descriptor: payload });
			}
			if (atInstanceRoot && op === "set" && typeof prop === "string") {
				// A write at the root is the one a top-level `self.X = …` makes: through `setOwnedProperty`.
				runWrite(slothlet.boundApi, String(prop), sink, () =>
					apiManager.setOwnedProperty(String(prop), unwrapSelfView(payload), writers())
				);
				return true;
			}
			// A node the instance closed after the run started took the change when the run started: the run keeps it as
			// the node took it then.
			const version = atInstanceRoot ? null : snapshotOf();
			if (version !== null && version.extensible === true && !nodeOpen(real)) {
				const held = MapMethods.get(version.members, prop);
				if (held !== undefined && !held.live && op === "set" && !held.writable) return false;
				return runWriteSinceClosed(real, prop, op, payload, sink);
			}
			const node = atInstanceRoot ? slothlet.boundApi : nodeWrapperOf(real);
			return runWrite(node, prop, sink, () => apply(real));
		};

		/**
		 * Make a change to the node itself through the view: checked by the node as a write at its path, and kept by the
		 * run (a prototype the view then reports, or the view closed).
		 * @param {"prototype"|"close"} op - The change.
		 * @param {object|null} [prototype] - The prototype, for `"prototype"`.
		 * @param {function(object): boolean} [sink] - Where an inner run's view keeps the change, when it hands it on.
		 * @returns {boolean} Whether it was made.
		 */
		const nodeChange = (op, prototype, sink) => {
			const keepHere = sink === undefined;
			sink ??= (made) => {
				if (made.op === "prototype") {
					// A run opened in this one reads the prototypes this one gave as they were when it opened.
					if (snap !== null) beforeChange(snap, run.protos, shallowCopy);
					MapMethods.set(run.protos, key, made.prototype);
					// Kept in the order made, for the tree the run gets later (see run.adopted).
					listPush(run.log, {
						__proto__: null,
						op: "prototype",
						parts: listCopy(parts),
						prop: null,
						prototype: made.prototype,
						tick: ++RUN_CHANGE_TICK
					});
				} else if (made.op === "close" && !local && parts.length !== 0) {
					// Kept in the order made, for the tree the run gets later (see run.adopted, #1133).
					listPush(run.log, { __proto__: null, op: "close", parts: listCopy(parts), prop: null, tick: ++RUN_CHANGE_TICK });
				}
				return true;
			};
			// A node the run wrote is the run's own: the change is made on it.
			if (local && real !== undefined) {
				if (!keepHere) return sink({ op, prototype });
				return op === "prototype" ? Reflect.setPrototypeOf(real, prototype) : Reflect.preventExtensions(real);
			}
			// An outer run's view: the change is checked through it, kept by this run.
			const outer = WeakMapMethods.get(RUN_VIEW_NODE_CHANGES, real);
			if (outer !== undefined) return outer(op, prototype, sink);
			if (real === undefined) {
				// A namespace only the run wrote: checked as a write at its path.
				const apiManager = slothlet.handlers.apiManager;
				const writing = trustedRootOwn.writersOf(runningStore() ?? {});
				for (let index = 0; index < writing.length; index++) if (writing[index]) apiManager.assertOwnedWrite(parts, writing[index]);
				return sink({ op, prototype });
			}
			// The root is the instance's api, which keeps its prototype and stays open for a run: closing the root's view
			// closes the run's view, and a prototype is taken only as the one it has.
			if (atInstanceRoot) return op === "close" ? sink({ op }) : Reflect.getPrototypeOf(view) === prototype;
			const node = nodeWrapperOf(real);
			if (node === null) return false;
			// A node the instance closed after the run started took either change when the run started: the run keeps it as
			// the node took it then, checked as a write at the node's path.
			const version = snapshotOf();
			if (version !== null && version.extensible === true && !nodeOpen(real)) return runWriteSinceClosed(real, null, op, prototype, sink);
			// Both changes are checked as the node checks a prototype set on it (closing is the same write): the views
			// between the reader and the node each decide it as they decide one, and the node hands it to the sink.
			// Closing goes that way too, as no view between may answer a close it did not make itself.
			return runWrite(
				node,
				null,
				(made) => sink(op === "close" ? { op } : made),
				() => Reflect.setPrototypeOf(real, op === "prototype" ? prototype : Reflect.getPrototypeOf(real))
			);
		};

		/**
		 * A function's own `prototype` read once the run has a tree of its own: the run's view of it, the same one the run
		 * was handed before (see handOut), since the run's tree shares the prototype with the instance. Anything else is
		 * handed out as read.
		 * @param {string|symbol} prop - The member.
		 * @param {*} value - What was read.
		 * @returns {*} The value handed out.
		 */
		const forkedPrototype = (prop, value) => {
			if (prop !== "prototype" || !callable || local || value === null || typeof value !== "object") return value;
			return frameworkViewAt(concatLists(parts, [prop]), value, false, true);
		};
		/**
		 * A value read once the run has a tree of its own: a node of that tree as the run's view of it, which reads and
		 * writes the node as it is (see forked) and hands out a class's `prototype` as the run's view of it (see
		 * forkedPrototype); an emitter or `EventTarget` as the shared node, as before the run had a tree of its own.
		 * @param {string|symbol} prop - The member.
		 * @param {*} value - What was read.
		 * @returns {*} The value handed out.
		 */
		const forkedHandOut = (prop, value) => {
			// A run opened in this one reads through this view and hands out its own views of what it reads (as of its start).
			if (outerReadAt !== null && outerReadAt.run === run) return value;
			if (typeof prop === "string" && value !== null && (typeof value === "function" || typeof value === "object")) {
				if (!(atRoot && SetMethods.has(RUN_FRAMEWORK_ROOTS, prop)) && isApiNode(value) && !frontsSharedLive(value))
					return viewAt(concatLists(parts, [prop]), value, local || WeakSetMethods.has(run.local, value));
				// A stand-in, or a crossing view, of an ordinary object of a module's, as before the run had a tree of its own.
				if (snap !== null && !local && typeof value === "object" && util.types.isProxy(value)) {
					const viewed = runProxyView(snap, value);
					if (viewed !== value) return viewed;
				}
			}
			return forkedPrototype(prop, value);
		};

		/**
		 * The run's view of an object `new` made through the view: the object is a real instance of the class, with the
		 * class's own prototype, so `instanceof` holds for it everywhere and `Object.getPrototypeOf` reports that
		 * prototype. A member it does not hold itself is read from the run's view of the class's prototype, so it reads
		 * what the run wrote there, and its methods run with the view as `this`. A class with `#private` fields has its
		 * methods run on the object itself, where the fields are. What `new` hands back that is no instance of the class
		 * (an object the constructor returned) is handed out as it is.
		 * @param {*} node - The class's node the object was made through.
		 * @param {*} made - What `new` made.
		 * @returns {*} The view, or `made`.
		 */
		const constructedView = (node, made) => {
			if (made === null || typeof made !== "object" || WeakMapMethods.has(RUN_OF_VIEW, made)) return made;
			const known = WeakMapMethods.get(run.instances, made);
			if (known !== undefined) return known;
			const classPrototype = Reflect.getPrototypeOf(made);
			const prototypeView = Reflect.get(view, "prototype");
			if (prototypeView === classPrototype || prototypeView === null || typeof prototypeView !== "object") return made;
			if (classPrototype !== classPrototypeOf(node) && classPrototype !== WeakMapMethods.get(RUN_VIEW_REALS, prototypeView)) return made;
			return instanceView(made, prototypeView, []);
		};

		/**
		 * The run's view of an object `new` made through the view (see constructedView), as one reader holds the object:
		 * the object itself, a crossing of it, or a stand-in of it. Handed to another module or the host, the view is the
		 * run's view of the object as that reader holds it, so its prototype is the one that reader reads for the class;
		 * each reader holds one view of the object (`family`), so a view handed back is the one it handed on.
		 * @param {object} made - The object as the reader holds it.
		 * @param {object} prototypeView - The run's view of the class's prototype.
		 * @param {Array<object>} family - The run's views of the same object.
		 * @returns {object} The view.
		 */
		const instanceView = (made, prototypeView, family) => {
			const classPrototype = Reflect.getPrototypeOf(made);
			// The object itself, where its `#private` fields are: behind the stand-in or view the module boundary or the runtime
			// made of it. Whether its class declares them is asked of it, not of the stand-in, whose class is the reader's view.
			const crossed = uncross(made);
			const object = WeakMapMethods.get(STAND_IN_RECORDS, crossed)?.original ?? runtime_unwrapClassInstance(crossed);
			const hidden = declaresPrivate(object);
			const own = hidden ? object : made;
			const methods = hidden ? new WeakMap() : null;
			// The class's own prototype, as the object holds it. A stand-in reports the prototype for whoever reads it: the
			// reader's view of it to the reader the view was made for, the class's own prototype to the class's own file (a
			// method of the class running with the view as `this`).
			const objectPrototype = object === made || util.types.isProxy(object) ? classPrototype : Reflect.getPrototypeOf(object);
			// Whether the object still inherits from the class's prototype (the run may give it another).
			const inherits = () => {
				const prototype = Reflect.getPrototypeOf(made);
				return prototype === classPrototype || prototype === objectPrototype;
			};
			const fromObject = (prop) => !inherits() || Objects.hasOwn(made, prop);
			const instance = markSlothletProxy(
				new NativeProxy(made, {
					__proto__: null,
					get(_t, prop, receiver) {
						const value = fromObject(prop) ? Reflect.get(made, prop, receiver) : Reflect.get(prototypeView, prop, receiver);
						if (!hidden || typeof value !== "function") return value;
						let handed = WeakMapMethods.get(methods, value);
						if (handed === undefined) {
							// The class's own method (one the run did not write), on an object the reader holds through a stand-in or
							// view: called as the reader calls it on that stand-in, so it runs on the object and what it returns reaches
							// the reader as it does outside a run.
							const asReaderHolds = object !== made && WeakMapMethods.has(RUN_VIEW_REALS, value);
							handed = new NativeProxy(value, {
								__proto__: null,
								apply: (target, thisArg, args) => {
									const result =
										thisArg !== instance
											? Reflect.apply(target, thisArg, args)
											: asReaderHolds
												? Reflect.apply(Reflect.get(made, prop, made), made, args)
												: Reflect.apply(target, own, args);
									// The object itself, as a method returning `this` hands it back, is the run's view of it.
									return result === own || result === made ? instance : result;
								}
							});
							WeakMapMethods.set(methods, value, handed);
						}
						return handed;
					},
					set(_t, prop, value, receiver) {
						if (fromObject(prop)) return Reflect.set(made, prop, value, receiver);
						return Reflect.set(prototypeView, prop, value, receiver);
					},
					has(_t, prop) {
						if (fromObject(prop)) return prop in made;
						return prop in prototypeView;
					}
				})
			);
			WeakMapMethods.set(run.instances, made, instance);
			listPush(family, instance);
			WeakMapMethods.set(RUN_INSTANCE_VIEWS, instance, {
				made,
				family,
				remake: (other) => {
					const known = WeakMapMethods.get(run.instances, other);
					if (known !== undefined) return known;
					for (let index = 0; index < family.length; index++) {
						if (sameCrossing(WeakMapMethods.get(RUN_INSTANCE_VIEWS, family[index]).made, other)) return family[index];
					}
					return instanceView(other, prototypeView, family);
				}
			});
			return instance;
		};

		const callTraps = callable
			? {
					// Called with one of the run's views as its receiver, the function runs on that view (see runViewFunction).
					apply: (_t, thisArg, args) => {
						// Once the run has a tree of its own the call goes to that tree's node as before: a receiver that is one of
						// the run's views is the node that view reads through.
						if (forked()) {
							// A `#private` class's method runs on the instance itself there too (see callOnRunView).
							const instance = privateCallReceiverOf(thisArg);
							if (instance !== null) return privateCallResult(Reflect.apply(current(), instance, args), instance, thisArg);
							const receiver = WeakMapMethods.has(RUN_OF_VIEW, thisArg)
								? (WeakMapMethods.get(RUN_VIEW_REALS, thisArg) ?? thisArg)
								: thisArg;
							return Reflect.apply(current(), receiver, args);
						}
						let instance = null;
						const result = throughRunView(() => {
							instance = privateCallReceiverOf(thisArg);
							return Reflect.apply(real, instance ?? thisArg, args);
						});
						// Run on the instance, what it returns reaches the caller as outside a run (see callOnRunView).
						return instance === null ? runResult(result) : privateCallResult(result, instance, thisArg);
					},
					// `new` on the view makes a real instance of the class (the class's own prototype) and hands out the run's view
					// of it, which reads what the run wrote to the prototype (see constructedView). A subclass's own constructor
					// is its own new target, as before.
					construct: (_t, args, newTarget) => {
						const node = forked() ? current() : real;
						if (newTarget !== view) return Reflect.construct(node, args, newTarget);
						return constructedView(node, Reflect.construct(node, args));
					}
				}
			: {};
		const view = markSlothletProxy(
			new NativeProxy(
				shell,
				viewTraps({
					__proto__: null,
					...callTraps,
					get(_t, prop, receiver) {
						if (closed()) return Reflect.get(shell, prop, receiver);
						if (forked()) {
							const node = current();
							if (node === null || node === undefined) return undefined;
							// A run opened in this one reads this run's root as of its start on it.
							const atOuterStart = parts.length === 0 && typeof prop === "string" ? ownRootAtOuterRead() : null;
							const held = atOuterStart === null ? undefined : Reflect.getOwnPropertyDescriptor(atOuterStart, prop);
							const value =
								atOuterStart === null
									? Reflect.get(node, prop)
									: held === undefined
										? Objects.hasOwn(node, prop)
											? undefined
											: Reflect.get(node, prop)
										: "value" in held
											? held.value
											: typeof held.get === "function"
												? Reflect.apply(held.get, node, [])
												: undefined;
							// A member of the root is handed to a reader as `self` hands it, as before the run had a tree of its own: a
							// view keeping who read it, also for a run opened in this one, which reads it through this view.
							if (parts.length === 0 && typeof prop === "string" && !SetMethods.has(RUN_FRAMEWORK_ROOTS, prop))
								return forkedHandOut(prop, selfView(value));
							return forkedHandOut(prop, value);
						}
						return readMember(prop, receiver);
					},
					set(_t, prop, value) {
						// `view.__proto__ = x` on a view of a node fronting a module's own object runs the language's own `__proto__`
						// setter on the view, as the node runs it on itself: the prototype is set through the view, and kept by the
						// run. Anywhere else it is a member write, which the node checks as it checks one.
						if (
							prop === "__proto__" &&
							!closed() &&
							!forked() &&
							!local &&
							protoAssignSetsPrototype(real) &&
							Reflect.getOwnPropertyDescriptor(view, prop) === undefined
						) {
							Reflect.apply(ObjectProtoSetter, view, [value]);
							return true;
						}
						return change("set", prop, value);
					},
					defineProperty(_t, prop, descriptor) {
						return change("define", prop, descriptor);
					},
					deleteProperty(_t, prop) {
						return change("delete", prop, undefined);
					},
					has(_t, prop) {
						if (closed()) return Reflect.has(shell, prop);
						if (forked()) {
							const node = current();
							const atOuterStart = parts.length === 0 && typeof prop === "string" ? ownRootAtOuterRead() : null;
							if (atOuterStart !== null) return Objects.hasOwn(atOuterStart, prop) || (!Objects.hasOwn(node, prop) && prop in node);
							return node !== null && node !== undefined && prop in node;
						}
						const copy = arrayCopy();
						if (copyAnswers(copy, prop)) return Objects.hasOwn(copy, prop);
						const entry = own(prop);
						if (entry !== undefined) return entry.op !== "delete";
						if (below(prop)) return true;
						if (real === undefined || real === null) {
							const gave = given();
							return gave !== null && gave.prototype !== null && prop in gave.prototype;
						}
						const version = snapshotOf();
						if (version !== null) {
							if (MapMethods.has(version.members, prop)) return true;
							const inherited = inheritedAtStart(real, version, snap, prop, true);
							if (inherited !== undefined && (inherited.found || !inherited.same)) return inherited.from !== null && prop in inherited.from;
							if (holdsOwnMember(real, prop)) return false;
						} else if (startable()) {
							const inherited = inheritedAtStart(real, null, snap, prop, false);
							if (inherited !== undefined && !inherited.same) return inherited.from !== null && prop in inherited.from;
						}
						const atStart = rootMember(prop) ? rootVersion() : null;
						if (atStart !== null) {
							if (Objects.hasOwn(atStart, prop)) return true;
							if (Objects.hasOwn(slothlet.api, prop)) return false;
							const from = rootStartPrototype(atStart);
							if (from !== undefined) return from !== null && prop in from;
						}
						const gave = given();
						if (gave !== null && Reflect.getOwnPropertyDescriptor(real, prop) === undefined)
							return gave.prototype !== null && prop in gave.prototype;
						return WeakMapMethods.has(RUN_OF_VIEW, real) ? readThroughOuter(() => prop in real) : prop in real;
					},
					ownKeys() {
						if (closed()) return Reflect.ownKeys(shell);
						const node = forked() ? current() : real;
						const copy = forked() ? undefined : arrayCopy();
						if (copy !== undefined) {
							// The run's copy of the array lists its elements and `length`; the node's other members follow.
							const listed = setFrom(Reflect.ownKeys(copy));
							for (let index = 0, held = Reflect.ownKeys(node); index < held.length; index++) {
								if (!isArrayIndexKey(held[index]) && held[index] !== "length") SetMethods.add(listed, held[index]);
							}
							return setToArray(listed);
						}
						let keys = setFrom(
							node === undefined || node === null
								? []
								: WeakMapMethods.has(RUN_OF_VIEW, node)
									? readThroughOuter(() => Reflect.ownKeys(node))
									: Reflect.ownKeys(node)
						);
						const version = forked() ? null : snapshotOf();
						if (version !== null) {
							// The members the node held when the run started, in their order, then what else it lists that it does not
							// hold itself.
							const listed = new Set();
							for (const name of mapKeys(version.members))
								if (SetMethods.has(keys, name) || !holdsOwnMember(real, name)) SetMethods.add(listed, name);
							for (const name of setValues(keys))
								if (!SetMethods.has(listed, name) && !holdsOwnMember(real, name)) SetMethods.add(listed, name);
							keys = listed;
						}
						const atStart = forked() ? null : rootVersion();
						if (atStart !== null) {
							// The root lists the members its api held when the run started, in their order then, and the framework's own.
							const listed = new Set();
							for (let index = 0, names = Reflect.ownKeys(atStart); index < names.length; index++)
								if (rootMember(names[index]) || SetMethods.has(keys, names[index])) SetMethods.add(listed, names[index]);
							for (const name of setValues(keys))
								if (!SetMethods.has(listed, name) && !(rootMember(name) && Objects.hasOwn(slothlet.api, name)))
									SetMethods.add(listed, name);
							keys = listed;
						}
						if (!forked()) {
							const members = outerHeld(MapMethods.get(run.entries, key));
							if (members !== undefined) {
								for (const entry of mapValues(members)) {
									if (entry.op === "delete") SetMethods.delete(keys, entry.prop);
									else SetMethods.add(keys, entry.prop);
								}
							}
							const names = MapMethods.get(run.below, key);
							if (names !== undefined) for (const name of setValues(names)) SetMethods.add(keys, name);
						}
						// The shell's own fixed keys stay listed (proxy invariant).
						for (let index = 0, held = Reflect.ownKeys(shell); index < held.length; index++) {
							const fixed = Reflect.getOwnPropertyDescriptor(shell, held[index]);
							if (fixed && !fixed.configurable) SetMethods.add(keys, held[index]);
						}
						return setToArray(keys);
					},
					getOwnPropertyDescriptor(_t, prop) {
						if (closed()) return Reflect.getOwnPropertyDescriptor(shell, prop);
						const fixed = Reflect.getOwnPropertyDescriptor(shell, prop);
						// An array's `length` is fixed on the shell (an array's own is never configurable) and holds the length read.
						if (arrayView && prop === "length" && fixed) return { __proto__: null, ...fixed, value: Reflect.get(view, "length") };
						if (fixed && !fixed.configurable) return fixed;
						if (!forked()) {
							const copy = arrayCopy();
							if (copyAnswers(copy, prop)) {
								const held = Reflect.getOwnPropertyDescriptor(copy, prop);
								if (held === undefined) return undefined;
								return { __proto__: null, ...held, value: readMember(prop, view), configurable: true };
							}
							const entry = own(prop);
							if (entry !== undefined) {
								if (entry.op === "delete") return undefined;
								if (entry.op === "define") {
									const described = { __proto__: null, ...entry.descriptor, configurable: true };
									if ("value" in described) described.value = readMember(prop, view);
									return described;
								}
								return { __proto__: null, value: readMember(prop, view), writable: true, enumerable: true, configurable: true };
							}
							if ((real === undefined || real === null) && below(prop))
								return { __proto__: null, value: readMember(prop, view), writable: true, enumerable: true, configurable: true };
							const atStart = rootMember(prop) ? rootVersion() : null;
							if (atStart !== null) {
								const held = Reflect.getOwnPropertyDescriptor(atStart, prop);
								if (held === undefined) {
									if (Objects.hasOwn(slothlet.api, prop)) return undefined;
								} else if ("value" in held) {
									return {
										__proto__: null,
										value: readMember(prop, view),
										writable: held.writable !== false,
										enumerable: held.enumerable === true,
										configurable: true
									};
								} else return { __proto__: null, ...held, configurable: true };
							}
							const version = snapshotOf();
							if (version !== null) {
								const held = MapMethods.get(version.members, prop);
								if (held === undefined) {
									if (holdsOwnMember(real, prop)) return undefined;
								} else if (held.accessor !== undefined && !holdsOwnMember(real, prop)) {
									const { get, set, enumerable } = held.accessor;
									return { __proto__: null, get, set, enumerable, configurable: true };
								} else if (!held.live) {
									return {
										__proto__: null,
										value: readMember(prop, view),
										writable: held.writable,
										enumerable: held.enumerable,
										configurable: true
									};
								}
							}
						}
						const node = forked() ? current() : real;
						if (node === undefined || node === null) return undefined;
						const desc = WeakMapMethods.has(RUN_OF_VIEW, node)
							? readThroughOuter(() => Reflect.getOwnPropertyDescriptor(node, prop))
							: Reflect.getOwnPropertyDescriptor(node, prop);
						if (!desc) {
							// A namespace only the run wrote below the node (`self["ns.child"] = …`) is a member it lists, as it reads it.
							if (!forked() && below(prop))
								return { __proto__: null, value: readMember(prop, view), writable: true, enumerable: true, configurable: true };
							return undefined;
						}
						if (!("value" in desc)) return { __proto__: null, ...desc, configurable: true };
						return {
							__proto__: null,
							...desc,
							value: forked() ? forkedHandOut(prop, desc.value) : readMember(prop, view),
							configurable: true
						};
					},
					getPrototypeOf() {
						if (closed()) return Reflect.getPrototypeOf(shell);
						const gave = given();
						if (gave !== null) return gave.prototype;
						// The root reports the prototype it had when the run started, when the instance gave it another since.
						const atStart = atInstanceRoot && !forked() ? rootVersion() : null;
						const from = atStart === null ? undefined : rootStartPrototype(atStart);
						if (from !== undefined) return slothlet.____rootPrototypes.reported(from);
						const node = forked() ? current() : real;
						if (node === undefined || node === null) return Objects.prototype;
						const inherited = startable() ? prototypeAtStart(real, snapshotOf(), snap) : undefined;
						if (inherited !== undefined) return inherited.prototype;
						return WeakMapMethods.has(RUN_OF_VIEW, node)
							? readThroughOuter(() => Reflect.getPrototypeOf(node))
							: Reflect.getPrototypeOf(node);
					},
					setPrototypeOf(_t, prototype) {
						if (closed()) return Reflect.setPrototypeOf(shell, prototype);
						if (forked() && given() === null) return Reflect.setPrototypeOf(current(), prototype);
						return nodeChange("prototype", prototype);
					},
					isExtensible() {
						return !closed();
					},
					// Closing the view fixes the members the run reads now on the view itself, as closing an object fixes
					// what it holds, so the view then answers as a closed object does, and so does every other view of the
					// node in the run (see closedAt). The node stays as it is. Once the run has a tree of its own, the closing
					// is made on that tree's node, the run's own, which every view of it then answers as (#1133).
					preventExtensions() {
						if (closed()) return true;
						if (forked()) {
							const node = treeNode();
							if (node !== null) {
								if (!Reflect.preventExtensions(node)) return false;
								return closed();
							}
						}
						// Closing the node is a write at its path, checked before the view closes.
						if (!forked() && !nodeChange("close")) return false;
						if (arrayView) shell.length = Reflect.get(view, "length");
						const keys = Reflect.ownKeys(view);
						for (let index = 0; index < keys.length; index++) {
							let described;
							try {
								described = Reflect.getOwnPropertyDescriptor(view, keys[index]);
							} catch {
								continue;
							}
							if (described) Reflect.defineProperty(shell, keys[index], { __proto__: null, ...described, configurable: true });
						}
						Reflect.setPrototypeOf(shell, Reflect.getPrototypeOf(view));
						const done = Reflect.preventExtensions(shell);
						if (!forked()) {
							// A run opened in this one reads the nodes this one closed as they were when it opened.
							if (snap !== null) beforeChange(snap, run.closes, shallowCopy);
							MapMethods.set(run.closes, key, { __proto__: null, node: nodeOfView(real), view });
						}
						return done;
					}
				})
			)
		);
		WeakMapMethods.set(RUN_VIEW_REALS, view, real);
		WeakMapMethods.set(RUN_OF_VIEW, view, run);
		WeakMapMethods.set(RUN_VIEW_NODE_CHANGES, view, (op, prototype, sink) => (forked() ? false : nodeChange(op, prototype, sink)));
		registerRunView(view, real);
		return view;
	};

	/**
	 * The run's view of a member of the framework's namespace (`self.slothlet` and the objects below it).
	 *
	 * @description
	 * The namespace is the framework's own object, not an api node, so no node trap keeps a change made to it in the run.
	 * This view does: a read goes to the namespace every time (an object member as the run's view of it), and an
	 * assignment, definition or deletion is decided by the member's own attributes (a read-only member or a closed object
	 * refuses it, an accessor's setter runs with the view as `this`) and then kept by the run instead of being made on the
	 * namespace. Who may make a change is decided before it reaches the view: module code reads the namespace through the
	 * framework's view of it, which holds the change to the write rules first. Once the run has a tree of its own, the view
	 * reads and writes that tree's namespace, and what the run kept is written there (see `carryFrameworkWrites`).
	 *
	 * The same view keeps a run's changes to the framework's other root members (`self.shutdown`, `self.destroy`), to a
	 * function held by the namespace (`self.slothlet.shutdown`), and to any other root member that is no node of the
	 * api (a routine's root cascade).
	 *
	 * @param {string[]} parts - The member's api path (`["slothlet"]`, `["slothlet", "metadata"]`, `["shutdown"]`).
	 * @param {object|Function} real - What the view reads through: the member, or an outer run's view of it.
	 * @param {boolean} [receivers=false] - Whether a call through the view with another of the run's views as its
	 *   receiver runs on what that view reads through (as a function read through a node's view does).
	 * @param {boolean} [held=false] - Whether the value is one a node holds (a class's prototype, and what is below it)
	 *   rather than the framework's: a change to it is checked as a write at its path first, and stays with the view
	 *   once the run has a tree of its own, which shares the value with the instance.
	 * @returns {object|Function} The view.
	 */
	const frameworkViewAt = (parts, real, receivers = false, held = false) => {
		const key = (held ? "\u0002" : "") + keyOf(parts);
		let byReal = MapMethods.get(run.nsViews, key);
		if (byReal === undefined) {
			byReal = new WeakMap();
			MapMethods.set(run.nsViews, key, byReal);
		}
		let made = WeakMapMethods.get(byReal, real);
		if (made === undefined) {
			made = makeFrameworkView(parts, real, receivers, held);
			WeakMapMethods.set(byReal, real, made);
		}
		return made;
	};

	/**
	 * Make a view of a member of the framework's namespace (see {@link frameworkViewAt}).
	 * @param {string[]} parts - The member's api path.
	 * @param {object|Function} real - What it reads through.
	 * @param {boolean} receivers - See {@link frameworkViewAt}.
	 * @param {boolean} detached - The `held` of {@link frameworkViewAt}.
	 * @returns {object|Function} The view.
	 */
	const makeFrameworkView = (parts, real, receivers, detached) => {
		const key = (detached ? "\u0002" : "") + keyOf(parts);
		// An array's view has an array for its target, so `Array.isArray` answers for it as for the array (#1112).
		const arrayShell = typeof real !== "function" && Arrays.isArray(real);
		const shell = runViewShell(typeof real === "function" ? FunctionMethods.bind(function () {}) : arrayShell ? [] : {}, real);
		const closed = () => !Reflect.isExtensible(shell);
		// A value a node holds is the instance's in the run's tree too: the view keeps reading it and keeping what the run changes.
		const forked = () => !detached && run.forked && delegatedRunSink === null;
		// What the view reads of the value: a value a node holds (a class's prototype) as of the run's start, when the
		// instance changed it since (see helpers/run-snapshot); the framework's own members, and an outer run's view, as they are.
		const content = () =>
			detached && snap !== null && !snap.closed && !WeakMapMethods.has(RUN_VIEW_REALS, real) ? rawContent(snap, real) : real;
		/**
		 * Check a change to a value a node holds as a write at its path (`prop` below it, or the value itself), as the
		 * same change is checked outside the run.
		 * @param {string|symbol|null} prop - The member changed, or null for the value itself.
		 * @returns {void}
		 * @throws {SlothletError} When the writer may not make it.
		 */
		const guard = (prop) => {
			if (!detached) return;
			const apiManager = slothlet.handlers.apiManager;
			const at = typeof prop === "string" ? concatLists(parts, [prop]) : parts;
			if (!apiManager.writeChecked(at)) return;
			const writing = trustedRootOwn.writersOf(runningStore() ?? {});
			for (let index = 0; index < writing.length; index++) if (writing[index]) apiManager.assertOwnedWrite(at, writing[index]);
		};
		// The prototype the run gave the value, if it gave one.
		let given = null;
		// The member in the run's own tree, once it has one.
		const current = () => {
			let node = slothlet.boundApi;
			for (let index = 0; index < parts.length && node !== null && node !== undefined; index++) node = node[parts[index]];
			return node;
		};
		const own = (prop) => {
			const members = MapMethods.get(run.nsEntries, key);
			return members === undefined ? undefined : MapMethods.get(members, prop);
		};
		const keepChange = (prop, entry) => {
			let members = MapMethods.get(run.nsEntries, key);
			if (members === undefined) {
				members = new Map();
				MapMethods.set(run.nsEntries, key, members);
			}
			MapMethods.set(members, prop, entry);
			if (!detached) listPush(run.nsLog, { __proto__: null, parts, prop, ...entry });
			return true;
		};
		/**
		 * The member's attributes as the run sees them: what the run defined there, else the namespace's own.
		 * @param {string|symbol} prop - The member.
		 * @returns {object|undefined} The descriptor, its value as the namespace holds it.
		 */
		const attributes = (prop) => {
			const entry = own(prop);
			if (entry !== undefined) return entry.op === "delete" ? undefined : entry.descriptor;
			return Reflect.getOwnPropertyDescriptor(content(), prop);
		};
		/**
		 * A value read at `prop`, as the view hands it out: an object or function member of the namespace as the run's view
		 * of it.
		 * @param {string|symbol} prop - The member.
		 * @param {*} value - What was read.
		 * @returns {*} The value handed out.
		 */
		const handOutMember = (prop, value) => {
			if (typeof prop !== "string" || value === null || (typeof value !== "object" && typeof value !== "function")) return value;
			if (detached) {
				// An object with internal state (a `Map`, a `Date`) answers its own methods only as itself.
				if (hasInternalSlots(value) || isApiNode(value)) return value;
				// A function's own `prototype` is fixed on it, but no member of the view's target: it is the run's view of it too.
				if (prop === "prototype" && typeof real === "function") return frameworkViewAt(concatLists(parts, [prop]), value, false, true);
			}
			const described = Reflect.getOwnPropertyDescriptor(content(), prop);
			// A member fixed on the namespace is handed out as it is: a proxy must report a fixed member as the object
			// holds it.
			if (!described || !("value" in described) || (!described.configurable && !described.writable)) return value;
			return frameworkViewAt(concatLists(parts, [prop]), value, false, detached);
		};
		// What the member's prototype holds at `prop`: what a member the run deleted reads as, as on an ordinary object.
		const inherited = (prop, receiver) => {
			const proto = given !== null ? given.prototype : Reflect.getPrototypeOf(content());
			return proto === null ? undefined : Reflect.get(proto, prop, receiver);
		};
		const read = (prop, receiver) => {
			const entry = own(prop);
			if (entry !== undefined) {
				if (entry.op === "delete") return inherited(prop, receiver);
				if (!("value" in entry.descriptor)) {
					return typeof entry.descriptor.get === "function" ? Reflect.apply(entry.descriptor.get, receiver, []) : undefined;
				}
				return entry.descriptor.value;
			}
			const held = content();
			const described = Reflect.getOwnPropertyDescriptor(held, prop);
			if (described === undefined && given !== null) return inherited(prop, receiver);
			if (described && !("value" in described)) {
				return typeof described.get === "function" ? Reflect.apply(described.get, receiver, []) : undefined;
			}
			return handOutMember(prop, Reflect.get(held, prop));
		};
		/**
		 * Define `prop` in the run as the language defines it on an ordinary object: refused on a closed object or a fixed
		 * member it would change, else kept by the run.
		 * @param {string|symbol} prop - The member.
		 * @param {object} descriptor - The descriptor.
		 * @returns {boolean} Whether it was made.
		 */
		const define = (prop, descriptor) => {
			const held = attributes(prop);
			if (held === undefined) {
				if (!Reflect.isExtensible(content())) return false;
				const accessor = "get" in descriptor || "set" in descriptor;
				const made = accessor
					? { __proto__: null, get: descriptor.get, set: descriptor.set }
					: { __proto__: null, value: descriptor.value, writable: descriptor.writable === true };
				made.enumerable = descriptor.enumerable === true;
				made.configurable = descriptor.configurable === true;
				return keepChange(prop, { op: "define", descriptor: made });
			}
			const accessor = "get" in descriptor || "set" in descriptor;
			const heldAccessor = !("value" in held);
			if (!held.configurable) {
				if (descriptor.configurable === true) return false;
				if ("enumerable" in descriptor && descriptor.enumerable !== held.enumerable) return false;
				if (accessor || heldAccessor) {
					if (!accessor || !heldAccessor) return !accessor && !("value" in descriptor) && !("writable" in descriptor);
					if (("get" in descriptor && descriptor.get !== held.get) || ("set" in descriptor && descriptor.set !== held.set)) return false;
				} else if (!held.writable) {
					if (descriptor.writable === true) return false;
					if ("value" in descriptor && !Objects.is(descriptor.value, held.value)) return false;
				}
			}
			let made;
			if (accessor && !heldAccessor)
				made = { __proto__: null, get: descriptor.get, set: descriptor.set, enumerable: held.enumerable, configurable: held.configurable };
			else if (!accessor && heldAccessor && ("value" in descriptor || "writable" in descriptor))
				made = {
					__proto__: null,
					value: descriptor.value,
					writable: descriptor.writable === true,
					enumerable: held.enumerable,
					configurable: held.configurable
				};
			else made = { __proto__: null, ...held };
			for (let index = 0; index < RUN_DESCRIPTOR_FIELDS.length; index++) {
				const field = RUN_DESCRIPTOR_FIELDS[index];
				if (field in descriptor) made[field] = descriptor[field];
			}
			if ("value" in made && !("value" in descriptor) && !heldAccessor && own(prop) === undefined)
				made.value = handOutMember(prop, held.value);
			return keepChange(prop, { op: "define", descriptor: made });
		};

		/**
		 * An assignment to an object inheriting from the value (an instance's own member, which reaches the value only
		 * because the instance holds no such member): a setter or a read-only member the value holds decides it, else it
		 * is made on the receiver, as on an ordinary object.
		 * @param {string|symbol} prop - The member.
		 * @param {*} value - The value assigned.
		 * @param {object} receiver - The object assigned to.
		 * @returns {boolean} Whether it was made.
		 */
		const inheritedSet = (prop, value, receiver) => {
			let held = attributes(prop);
			for (
				let proto = given !== null ? given.prototype : Reflect.getPrototypeOf(content());
				proto !== null && held === undefined;
				proto = Reflect.getPrototypeOf(proto)
			)
				held = Reflect.getOwnPropertyDescriptor(proto, prop);
			if (held !== undefined && !("value" in held)) {
				if (typeof held.set !== "function") return false;
				Reflect.apply(held.set, receiver, [value]);
				return true;
			}
			if (held !== undefined && !held.writable) return false;
			const existing = Reflect.getOwnPropertyDescriptor(receiver, prop);
			if (existing !== undefined) {
				if (!("value" in existing) || !existing.writable) return false;
				return Reflect.defineProperty(receiver, prop, { __proto__: null, value });
			}
			return Reflect.defineProperty(receiver, prop, { __proto__: null, value, writable: true, enumerable: true, configurable: true });
		};

		const view = new NativeProxy(
			shell,
			viewTraps({
				__proto__: null,
				...(typeof real === "function"
					? {
							apply: (_t, thisArg, args) =>
								Reflect.apply(
									forked() ? current() : real,
									thisArg === view
										? real
										: receivers && WeakMapMethods.has(RUN_VIEW_REALS, thisArg)
											? WeakMapMethods.get(RUN_VIEW_REALS, thisArg)
											: thisArg,
									args
								),
							construct: (_t, args) => Reflect.construct(forked() ? current() : real, args)
						}
					: {}),
				get(_t, prop, receiver) {
					if (closed()) return Reflect.get(shell, prop, receiver);
					if (forked()) return Reflect.get(current(), prop);
					return read(prop, receiver);
				},
				set(_t, prop, value, receiver) {
					if (closed()) return Reflect.set(shell, prop, value);
					if (forked()) return Reflect.set(current(), prop, value);
					// What an object inheriting from the value assigns (an instance's own member): made on it, as on an ordinary object.
					if (receiver !== view && detached) return inheritedSet(prop, value, receiver);
					// An outer view of the namespace: the change is this view's, as the language sends it to the receiver.
					if (receiver !== view) return Reflect.set(real, prop, value, receiver);
					guard(prop);
					// A name with the framework's prefix is absorbed as the node's own assignment absorbs it.
					if (isFrameworkMemberName(prop)) return true;
					let held = attributes(prop);
					if (held === undefined) {
						// Inherited: a setter or a read-only member on the prototype decides it, as on an ordinary object.
						for (
							let proto = given !== null ? given.prototype : Reflect.getPrototypeOf(content());
							proto !== null && held === undefined;
							proto = Reflect.getPrototypeOf(proto)
						) {
							held = Reflect.getOwnPropertyDescriptor(proto, prop);
						}
						if (held !== undefined) {
							if (!("value" in held)) {
								if (typeof held.set !== "function") return false;
								Reflect.apply(held.set, view, [value]);
								return true;
							}
							if (!held.writable) return false;
						}
						return define(prop, { __proto__: null, value, writable: true, enumerable: true, configurable: true });
					}
					if (!("value" in held)) {
						if (typeof held.set !== "function") return false;
						Reflect.apply(held.set, view, [value]);
						return true;
					}
					if (!held.writable) return false;
					return define(prop, { __proto__: null, value });
				},
				defineProperty(_t, prop, descriptor) {
					if (closed()) return Reflect.defineProperty(shell, prop, descriptor);
					if (forked()) return Reflect.defineProperty(current(), prop, descriptor);
					guard(prop);
					// A name with the framework's prefix is absorbed as the node's own definition absorbs it (see absorbsFrameworkName).
					const absorbed = absorbsFrameworkName(_t, prop, descriptor);
					if (absorbed !== undefined) return absorbed;
					return define(prop, descriptor);
				},
				deleteProperty(_t, prop) {
					if (closed()) return Reflect.deleteProperty(shell, prop);
					if (forked()) return Reflect.deleteProperty(current(), prop);
					guard(prop);
					const held = attributes(prop);
					if (held === undefined) return true;
					if (!held.configurable) return false;
					return keepChange(prop, { op: "delete" });
				},
				has(_t, prop) {
					if (closed()) return Reflect.has(shell, prop);
					if (forked()) return prop in current();
					const entry = own(prop);
					const held = content();
					if (entry !== undefined) {
						if (entry.op !== "delete") return true;
						const proto = given !== null ? given.prototype : Reflect.getPrototypeOf(held);
						return proto !== null && prop in proto;
					}
					if (given !== null && Reflect.getOwnPropertyDescriptor(held, prop) === undefined)
						return given.prototype !== null && prop in given.prototype;
					return prop in held;
				},
				ownKeys() {
					if (closed()) return Reflect.ownKeys(shell);
					if (forked()) return setToArray(setFrom(concatLists(Reflect.ownKeys(current()), Reflect.ownKeys(shell))));
					const keys = setFrom(Reflect.ownKeys(content()));
					const members = MapMethods.get(run.nsEntries, key);
					if (members !== undefined) {
						const changed = mapEntriesToArray(members);
						for (let index = 0; index < changed.length; index++) {
							if (changed[index][1].op === "delete") SetMethods.delete(keys, changed[index][0]);
							else SetMethods.add(keys, changed[index][0]);
						}
					}
					for (let index = 0, held = Reflect.ownKeys(shell); index < held.length; index++) SetMethods.add(keys, held[index]);
					return setToArray(keys);
				},
				getOwnPropertyDescriptor(_t, prop) {
					if (closed()) return Reflect.getOwnPropertyDescriptor(shell, prop);
					// An array shell's own `length` is fixed (non-configurable): it is reported so, with the length the view reads.
					const shellLength = arrayShell && prop === "length";
					const fixed = Reflect.getOwnPropertyDescriptor(shell, prop);
					if (fixed && !fixed.configurable && !shellLength) return fixed;
					const held = forked() ? Reflect.getOwnPropertyDescriptor(current(), prop) : attributes(prop);
					if (held === undefined) return undefined;
					if (shellLength) return { __proto__: null, ...held, value: forked() ? held.value : read(prop, view), configurable: false };
					// Reported configurable: the shell holds none of the members, so a fixed one could not be reported (proxy
					// invariant); a change to it is still refused by the view.
					if (!("value" in held)) return { __proto__: null, ...held, configurable: true };
					return { __proto__: null, ...held, value: forked() ? held.value : read(prop, view), configurable: true };
				},
				getPrototypeOf() {
					if (closed()) return Reflect.getPrototypeOf(shell);
					if (given !== null) return given.prototype;
					return Reflect.getPrototypeOf(forked() ? current() : content());
				},
				setPrototypeOf(_t, prototype) {
					if (closed()) return Reflect.setPrototypeOf(shell, prototype);
					if (forked()) return Reflect.setPrototypeOf(current(), prototype);
					if (!detached) return Reflect.getPrototypeOf(real) === prototype;
					// A value a node holds takes the prototype in the run, checked as a write at its path.
					guard(null);
					if (!Reflect.isExtensible(real)) return Reflect.getPrototypeOf(real) === prototype;
					given = { prototype };
					return true;
				},
				isExtensible() {
					return Reflect.isExtensible(shell);
				},
				// Closing the view fixes the members the run reads now on the view itself; the namespace stays as it is.
				preventExtensions() {
					if (closed()) return true;
					guard(null);
					if (forked()) Reflect.preventExtensions(current());
					const keys = Reflect.ownKeys(view);
					for (let index = 0; index < keys.length; index++) {
						const described = Reflect.getOwnPropertyDescriptor(view, keys[index]);
						if (described) Reflect.defineProperty(shell, keys[index], { __proto__: null, ...described, configurable: true });
					}
					Reflect.setPrototypeOf(shell, Reflect.getPrototypeOf(view));
					return Reflect.preventExtensions(shell);
				}
			})
		);
		WeakMapMethods.set(RUN_VIEW_REALS, view, real);
		// A value a node holds, written into the api, is stored as the value (see unwrapSelfView).
		if (detached) registerRunView(view, real);
		return view;
	};

	/**
	 * Write what the run kept of its changes to the framework's namespace into the namespace of the run's own tree.
	 * @param {object[]} log - The changes, in the order made.
	 * @returns {void}
	 */
	const carryFrameworkWrites = (log) => {
		for (let index = 0; index < log.length; index++) {
			const entry = log[index];
			let node = slothlet.boundApi;
			for (let step = 0; step < entry.parts.length && node !== null && node !== undefined; step++) node = node[entry.parts[step]];
			if (node === null || (typeof node !== "object" && typeof node !== "function")) continue;
			try {
				if (entry.op === "delete") Reflect.deleteProperty(node, entry.prop);
				else {
					const descriptor = { __proto__: null, ...entry.descriptor };
					if ("value" in descriptor) {
						let value = descriptor.value;
						while (WeakMapMethods.has(RUN_VIEW_REALS, value)) value = WeakMapMethods.get(RUN_VIEW_REALS, value);
						descriptor.value = unwrapSelfView(value);
					}
					Reflect.defineProperty(node, entry.prop, descriptor);
				}
			} catch {
				// A member the run's tree holds differently (fixed there) keeps what the tree holds.
			}
		}
	};

	const root = viewAt([], parentSelf, false);
	/**
	 * The run's tree has been built: what the run kept before is written into it (a copy of the tree it read), and from
	 * now on its `self` reads and writes that tree. A rebuild from disk or the original config (a reload or restart in
	 * the run) carries no runtime write, and none of these either.
	 * @param {"copy"|"reload"|"restart"} kind - What built the tree.
	 * @param {function(function(): void): void} asBuild - Runs code as the build of the run's tree.
	 * @param {object[]|null} [instanceChanges=null] - What the run's changes made on the instance before it had a tree,
	 *   when the tree was copied as of the run's start (see carryRunChanges): written in with what the run kept, in the
	 *   order made.
	 * @returns {void}
	 */
	run.adopted = (kind, asBuild, instanceChanges = null, outerChanges = null) => {
		if (run.forked) return;
		if (kind === "copy") {
			const logs = [];
			for (let outer = run; outer !== null; outer = outer.parent) if (!outer.forked) listUnshift(logs, outer.log);
			// Every change goes in among the others in the order made: the runs' own, and what they changed on the
			// instance before they had a tree of their own, the runs above included (#1136).
			let merged = [];
			for (let index = 0; index < logs.length; index++) merged = mergeChanges(merged, logs[index]);
			if (outerChanges !== null)
				for (let index = 0; index < outerChanges.length; index++) merged = mergeChanges(merged, outerChanges[index]);
			if (instanceChanges !== null && instanceChanges.length !== 0) merged = mergeChanges(merged, instanceChanges);
			const nsLogs = [];
			for (let outer = run; outer !== null; outer = outer.parent) if (!outer.forked) listUnshift(nsLogs, outer.nsLog);
			// What the run kept is the run's: written through the root as the run's views write, never as the host's.
			asBuild(() =>
				asRunView(() => {
					if (merged.length !== 0) slothlet.handlers.apiManager.carryRunWrites(merged);
					for (let index = 0; index < nsLogs.length; index++) carryFrameworkWrites(nsLogs[index]);
				})
			);
		}
		run.forked = true;
	};
	if (record !== null && record !== undefined) record[RUN_SELF] = run;
	return root;
}

/**
 * The node a run's view reads through, when `value` is one of the views a run's `self` hands out, or null (#1122).
 * @param {*} value - A value.
 * @returns {*} The node, or null.
 * @private
 */
function runViewNode(value) {
	if (value === null || (typeof value !== "object" && typeof value !== "function") || !WeakMapMethods.has(RUN_OF_VIEW, value)) return null;
	return WeakMapMethods.get(RUN_VIEW_REALS, value) ?? null;
}

/** Whether {@link RunLayer} has built its class: it builds one, for the wrapper's chain. @type {boolean} */
let built = false;

/**
 * Build this layer of the wrapper class over `Base`, once (see `unified-wrapper.mjs`).
 * @param {Function} Base - The class below this layer.
 * @returns {Function} The layer's class.
 * @internal
 */
export function RunLayer(Base) {
	if (built) throw ownBindingsRefusal("lib/handlers/unified-wrapper/run", import.meta.url);
	built = true;
	return Base.layer(
		class Run extends Base {
			static {
				Base.define("run", {
					nodeVersion,
					sameSnapshotMember,
					runsNoModuleCode,
					runsForHander,
					shared: runShared,
					takeRunWrite,
					snapshotPrototype,
					runningRecord,
					getterCopy: runGetterCopy,
					snapshotBarrier,
					fillPrototype,
					inRunTree,
					ownRunTreeArray,
					markRunTreeHeld,
					treeHides: runTreeHides,
					asMaker: runAsMaker,
					runningLeafOf,
					guardPromotedResult,
					unwrapError,
					makeRunSelf,
					RUN_VIEW_ACCESS,
					hostOnInstance,
					hostChange,
					noteInstanceChange,
					carryRunChanges,
					nodeAtPath,
					takeHandedBuiltins,
					asInstance,
					asFrameworkOp,
					asRunView,
					runViewNode,
					SETTLED_CHECKPOINTS,
					captureNode
				});
				Base.define("checkpoint", {
					handout: checkpointHandout,
					nodeBuiltins: checkpointNodeBuiltins,
					nodePrototypes: checkpointNodePrototypes
				});
				Base.define("is", { callerLocked: isCallerLocked });
				Base.linkLayer(this, (methods, registered) => {
					reconcileMade = methods.membrane.reconcileMade;
					uncross = methods.membrane.uncross;
					STAND_IN_RECORDS = methods.membrane.STAND_IN_RECORDS;
					RUN_INSTANCE_VIEWS = methods.membrane.RUN_INSTANCE_VIEWS;
					runProxyView = methods.membrane.runProxyView;
					sameCrossing = methods.membrane.sameCrossing;
					runtime_unwrapClassInstance = methods.uw.runtime_unwrapClassInstance;
					isHostRead = methods.is.hostRead;
					originalAccessor = methods.nodes.originalAccessor;
					realClass = registered;
					INTRINSICS = methods.values.INTRINSICS;
					holdsDataKind = methods.holds.dataKind;
					isSlothletValue = methods.is.slothletValue;
					ownsPrototype = methods.values.ownsPrototype;
					makerInstanceID = methods.nodes.makerInstanceID;
					makerOf = methods.nodes.makerOf;
					moduleObjectOf = methods.module.objectOf;
					nodeOpen = methods.node.open;
					nodeWrapperOf = methods.node.wrapperOf;
					FRAMEWORK_WRITES = methods.rules.FRAMEWORK_WRITES;
					assertOwnedWrite = methods.rules.assertOwnedWrite;
					readOnBehalf = methods.read.onBehalf;
					hasOwn = methods.has.own;
					fileNodes = methods.uw.fileNodes;
					outerCallerCeiling = methods.uw.outerCallerCeiling;
					resolveWrapper = methods.uw.resolveWrapper;
					trustedRootOwn = methods.uw.trustedRootOwn;
					viewAccessor = methods.nodes.viewAccessor;
					unwrapSelfView = methods.views.unwrapSelfView;
					selfView = methods.self.view;
					builtinBehind = methods.views.builtinBehind;
					isApiNode = methods.is.apiNode;
					inheritedAtStart = methods.inherited.atStart;
					holdsOwnMember = methods.holds.ownMember;
					hasInternalSlots = methods.has.internalSlots;
					enforceRead = methods.rules.enforceRead;
					registerRunView = methods.rules.registerRunView;
					isLazyStandIn = methods.is.lazyStandIn;
					rootGate = methods.root.gate;
					sameLookup = methods.nodes.sameLookup;
					FRAMEWORK_MEMBERS = methods.views.FRAMEWORK_MEMBERS;
					registerFrameworkMember = methods.rules.registerFrameworkMember;
					FRAMEWORK_MEMBER_NAMES = methods.rules.FRAMEWORK_MEMBER_NAMES;
					takeRefusedChange = methods.waiting.takeRefusedChange;
					WAITING_CHAINS = methods.nodes.WAITING_CHAINS;
					isWrapper = methods.brand.isWrapper;
				});
			}

			/**
			 * @param {object} slothlet - The instance the wrapper belongs to.
			 */
			constructor(slothlet) {
				if (new.target !== realClass) throw ownBindingsRefusal("lib/handlers/unified-wrapper/run", import.meta.url);
				super(slothlet);
			}

			/**
			 * What a node stores for a value assigned to it outside a build (wrap-on-set, #329): an object or function becomes a
			 * node of its own, wrapped as `api.slothlet.api.add()` wraps one and marked as user-assigned; a primitive, a proxy, a
			 * node, and a value the node cannot wrap are stored as they are.
			 * @param {object} wrapper - The node written.
			 * @param {string|symbol} prop - The member.
			 * @param {*} value - The value assigned.
			 * @returns {*} What the node stores.
			 * @private
			 */
			___wrapOnSet(prop, value) {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/run", import.meta.url);
				const wrapper = this;
				let stored = value;
				if (
					value !== null &&
					(typeof value === "object" || typeof value === "function") &&
					!util.types.isProxy(value) &&
					resolveWrapper(value) === null
				) {
					// deferChildAdopt: a user-assigned object is wrapped lazily so an arbitrarily deep
					// grafted chain is not adopted recursively at assignment (#329 / #247 unbounded depth).
					const wrapped = wrapper.___createChildWrapper(prop, value, null, true);
					if (wrapped !== null && wrapped !== undefined) {
						const wrappedInternal = resolveWrapper(wrapped);
						// `wrapped` is guarded non-null/undefined above, and `___createChildWrapper` only ever
						// returns a resolvable UnifiedWrapper here (a nested wrapper proxy, or the value itself
						// when it was already a wrapper) — its null/undefined/opaque/cycle returns are excluded
						// by that guard. So `wrappedInternal` is always truthy; the else can't be reached.
						/* v8 ignore else - wrappedInternal is always a resolved wrapper here (see above); the else is unreachable */
						if (wrappedInternal) wrappedInternal.____slothletInternal.userAssigned = true;
						stored = wrapped;
					}
				}
				return stored;
			}

			/**
			 * The prototype a node holds as a run reads it, as of the run's start: the one its saved version holds (when the
			 * instance changed the node since), else the one it holds now. Undefined when the snapshot cannot tell it.
			 * @param {UnifiedWrapper} wrapper - The node's wrapper.
			 * @param {{prototype?: (object|null|symbol)}|null} version - The node's saved version, if any.
			 * @returns {{start: (object|null), now: (object|null)}|undefined} The prototype at the start and the one now.
			 * @private
			 */
			___startPrototypes(version) {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/run", import.meta.url);
				const wrapper = this;
				const now = snapshotPrototype(wrapper);
				const start = version !== null && version !== undefined && version.prototype !== undefined ? version.prototype : now;
				if (start === SNAPSHOT_UNKNOWN_PROTOTYPE || now === SNAPSHOT_UNKNOWN_PROTOTYPE) return undefined;
				return { start, now };
			}

			/**
			 * Save a prototype of a module's own a node hands out as itself (its class's, or the one it inherits from), for the
			 * runs open (see {@link checkpointHandout}). The language's own prototypes, nodes and Proxies are left alone.
			 * @param {UnifiedWrapper} wrapper - The node's wrapper.
			 * @param {*} prototype - The prototype.
			 * @returns {void}
			 * @private
			 */
			___checkpointPrototypeHandout(prototype) {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/run", import.meta.url);
				const wrapper = this;
				if (prototype === null || typeof prototype !== "object" || prototype === SNAPSHOT_UNKNOWN_PROTOTYPE) return;
				if (isLanguagePrototype(prototype) || resolveWrapper(prototype) !== null) return;
				checkpointHandout(wrapper.____slothlet, prototype);
			}

			/**
			 * Before a file's code runs while a run is open: save every node of the file once per window (see
			 * `checkpointOnce` in `helpers/run-snapshot`), so a change the code makes to what the file exports through its own
			 * variables does not reach the runs open.
			 * @param {UnifiedWrapper} wrapper - The leaf about to run.
			 * @returns {void}
			 * @private
			 */
			___checkpointFile() {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/run", import.meta.url);
				const wrapper = this;
				const slothlet = wrapper.____slothlet;
				const domain = domainOf(slothlet);
				if (!runsOpen(domain)) return;
				const filePath = wrapper.____slothletInternal.filePath;
				if (!filePath) return;
				// Once per file per window, whichever flow calls first: a call from a run saves what the instance holds then too,
				// which is what the runs open read, and it spares every later call the work of telling whether it runs in one.
				checkpointOnce(domain, filePath, () => {
					const nodes = fileNodes(slothlet, filePath);
					for (let index = 0; index < nodes.length; index++) {
						const node = nodes[index];
						if (node.____slothlet !== slothlet) continue;
						const internal = node.____slothletInternal;
						if (internal.invalid || (internal.mode === "lazy" && !internal.state.materialized)) continue;
						beforeChange(domain, node, captureNode);
						// What the file exports as built-ins (a `Map`) and the prototypes of its own its code changes as themselves.
						checkpointNodeBuiltins(domain, node);
						checkpointNodePrototypes(domain, node);
					}
				});
			}

			/**
			 * Before a function a node's impl holds is handed out as it is rather than as a node of its own (a named export
			 * beside a file's default export that is a `Map`, which the node's composition layer holds): while a run is open,
			 * the node's file is saved for the runs open (see {@link ___checkpointFile}), as before a call through a node,
			 * since the caller runs the file's code with it.
			 * @param {*} value - What is handed out.
			 * @returns {void}
			 * @private
			 */
			___checkpointCodeHandout(value) {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/run", import.meta.url);
				if (typeof value === "function" && anyRunOpen()) this.___checkpointFile();
			}

			/**
			 * The prototype on a node's record (see {@link fillPrototype}), recorded now when the node was handed its value
			 * without it (a value put back as it was, or moved from another node). Until the node is given one, the record follows
			 * its value: a module that changes its own function's prototype changes what its node has.
			 * @param {object} wrapper - The node's wrapper.
			 * @returns {object|Function|null} The prototype.
			 * @private
			 */
			___recordedPrototype() {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/run", import.meta.url);
				const wrapper = this;
				const internal = wrapper.____slothletInternal;
				if (internal.prototypeOf !== internal.impl || (!internal.prototypeGiven && typeof internal.impl === "function")) {
					fillPrototype(wrapper);
				}
				return internal.prototype;
			}

			/**
			 * The prototype a node of a run's tree reads a member it removed from (see {@link runTreeHides}) through.
			 * @param {UnifiedWrapper} wrapper - The node's wrapper.
			 * @returns {object|null} The prototype.
			 * @private
			 */
			___runTreeHiddenFrom() {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/run", import.meta.url);
				const wrapper = this;
				return Reflect.getPrototypeOf(wrapper.____slothletInternal.proxy ?? wrapper);
			}

			/**
			 * Run a call whose permission gate was deferred for a principal resolve (#459), returning its result
			 * through the same contract the #253 hook promotion uses.
			 *
			 * @param {object} wrapper - Target UnifiedWrapper.
			 * @param {Promise<void>} gate - The deferred gate from {@link deferForPrincipals}.
			 * @param {function(): *} run - Performs the call once the gate passes (enforcement already done).
			 * @returns {Promise<*>} The call's result. A genuinely-async leaf's callers already hold a Promise
			 *   contract, so it is returned plainly; a sync leaf's is guarded so value-coercion of the
			 *   unawaited Promise throws a named error instead of silently misbehaving.
			 * @private
			 */
			___runAfterPrincipalGate(gate, run) {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/run", import.meta.url);
				const wrapper = this;
				// Once the gate passes, the call's result is handed on into `promoted` by one of slothlet's own reactions, never
				// by adopting it in a job of the engine's, which would read as the caller handling it (#745).
				let settle;
				let fail;
				const promoted = new Promise((resolve, reject) => {
					settle = resolve;
					fail = reject;
				});
				ownReaction(
					PrototypeFunctions.Promise.then,
					gate,
					() => {
						try {
							handOn(run(), () => promoted, settle, fail);
						} catch (error) {
							fail(error);
						}
					},
					fail
				);
				const impl = wrapper.____slothletInternal.impl;
				const leafIsAsync = util.types.isAsyncFunction(impl) || util.types.isAsyncFunction(impl?.default);
				return leafIsAsync ? promoted : guardPromotedResult(promoted, wrapper.____slothletInternal.apiPath, wrapper.____SlothletError);
			}

			/**
			 * The record of a target's failure (#599): the one kept for it (the innermost code it was thrown from), or a new one that
			 * reads it as the target.
			 *
			 * Unwrapping the error, formatting its stack and naming its class each read accessors the code that threw it may have
			 * put there (or a Proxy's traps). Read in the caller's flow, after the target returned, they would run with the
			 * caller's identity; the record reads them as the code they belong to, each at most once and only when something asks
			 * (see failureRecord), so reporting the failure reads nothing off it in the caller's flow.
			 *
			 * @param {object} wrapper - The target's wrapper.
			 * @param {*} error - What the target threw or rejected with.
			 * @returns {object} The failure's record.
			 * @private
			 */
			___readTargetFailure(error) {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/run", import.meta.url);
				const wrapper = this;
				return rememberMadeFailure(wrapper, error);
			}
		}
	);
}
