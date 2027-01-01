/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/handlers/unified-wrapper/membrane.mjs
 *	@Date: 2026-11-25T00:00:00-08:00 (1795593600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-30T17:26:40-08:00 (1798680400)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Membrane layer of the wrapper: crossings between modules, carrying values across, hand-outs and given views.
 *
 * Upward services: none; this layer reads only layers below it and the table's own entries.
 * @module @cldmv/slothlet/handlers/unified-wrapper/membrane
 * @internal
 */

import { segmentsOf } from "#helpers/segments";
import { internals as builtinsJoinInternals } from "#helpers/builtins-join";
import { internals as brandRecordInternals } from "#handlers/unified-wrapper/brand-record";
import { DEFAULT_SEARCH_DEPTH, DEFAULT_SEARCH_PROPERTIES } from "#helpers/defaults";
import { isNode, util } from "#helpers/platform";
import { SlothletError } from "#errors";
import { identityCeilings } from "#handlers/trusted-root";
import { handsOutAsModule } from "#handlers/frame-placement";
import { absorbsFrameworkName, isFrameworkInternal } from "#handlers/framework-internals";
import { isSharedExport } from "#handlers/shared-values";
import { engineThenOf, ownDerive, ownReaction } from "#helpers/promise-context";
import { anyRunOpen, declaresPrivate, isRawRunView, rawBehind, rawContent, viewOf } from "#helpers/run-snapshot";
import { isFunctionSourcePatch } from "#helpers/function-source-context";
import {
	ArrayMethods,
	Arrays,
	asyncGeneratorSteps,
	Boolean,
	concatLists,
	copyList,
	filterList,
	FunctionMethods,
	Functions,
	functionSource,
	functionToString,
	generatorSteps,
	Iterator,
	listPush,
	Map,
	mapList,
	MapMethods,
	mapValuesToArray,
	NativeProxy,
	Objects,
	Promise,
	Promises,
	PrototypeFunctions,
	Reflect,
	Set,
	setFrom,
	SetMethods,
	setValues,
	splitText,
	String,
	StringMethods,
	Symbol,
	Symbols,
	WeakMap,
	WeakMapMethods,
	WeakSet,
	WeakSetMethods,
	WeakRefMethods,
	WeakRef,
	listSplice,
	mapEntriesToArray,
	ObjectMethods
} from "#helpers/intrinsics";

import { ownBindingsRefusal } from "#helpers/instance-imports";
import { checkFrameworkScript } from "#helpers/framework-hashes";
import { isSlothletProxy } from "#handlers/framework-internals";
import { copySourceOf, isCompositionLayer, layerUnderlying } from "#helpers/composition";
// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();
// This file's share of #helpers/builtins-join's internal bindings (taken once, as it loads).
const { engineOf } = builtinsJoinInternals("lib/handlers/unified-wrapper/membrane");

// This file's share of #handlers/unified-wrapper/brand-record's internal bindings (taken once, as it loads).
const {
	registryKind,
	enrollFront,
	objectRoute,
	UNHANDLED,
	standsForData,
	recordOf,
	forwardCall,
	forwardConstruct,
	isBufferKind,
	viewConstructor,
	NOT_ANSWERED
} = brandRecordInternals("lib/handlers/unified-wrapper/membrane");

/**
 * Bindings of the other parts of the wrapper this file uses, taken from the wrapper's method table when the chain is
 * registered (see `WrapperBase.link`), before any wrapper exists.
 */
let runtime_unwrapClassInstance,
	runtime_classInstanceCreator,
	trustedRootOwn,
	isLeafFileFunction,
	SELF_VIEW_NODES,
	SELF_INSTANCE_NODES,
	HOST_READER,
	PROTOTYPE_HANDLE_READER,
	isPrototypeHandle,
	unwrapSelfView,
	privateCallResult,
	selfReader,
	selfModuleReader,
	SELF_MEMBER_VIEWS,
	hasInternalSlots,
	inherits,
	selfMemberOf,
	ACTING_FOR,
	runsNoModuleCode,
	runsForHander,
	inheritedPrivate,
	selfView,
	assertOwnedWrite,
	isTerminalData,
	nodeAbove,
	readGateDecision,
	selfFormReadable,
	readGateFor,
	dataKind,
	dataReadOptions,
	nodeWrapperOf,
	nodeAtPath,
	isModuleDataMember,
	codeMemberAllowed,
	moduleProxyMemberOpen,
	GIVEN_VIEWS,
	prototypeGiven,
	ownsPrototype,
	MAKERS,
	INTRINSICS,
	isBindingMethod,
	isSharedValue,
	isSlothletValue,
	isModuleProxy,
	isBuiltinFunction,
	isEngineMember,
	engineMemberValue,
	engineOwnDescriptor,
	makerOf,
	runAsMaker,
	runNodeCode,
	snapshotBarrier,
	selfMemberView,
	runViewNode,
	runningRecord,
	isSlotObject,
	isNativeIterator,
	VM_SCRIPT,
	VM_NATIVE_SCRIPT,
	memberHoldsCode,
	holdsCode,
	gateLeafCopy,
	isCodeObject,
	isShared,
	permissionsOn,
	runningLeafOf,
	FUNCTION_NODES,
	nodeRefOf,
	frontingNode,
	classPrototypeSites,
	prototypeForHolder,
	atClassSite,
	PROTOTYPE_PATHS,
	prototypeHandedTo,
	isCarrier,
	moduleKey,
	sameModule,
	isOwnOrigin,
	isStepResult,
	behindMemberView,
	GUARD_VIEWS,
	capturedViewChildren,
	isConstructor,
	capturedView,
	resolveWrapper,
	leafOfCopy,
	constructorReadMayRefuse,
	CLASS_INSTANCES,
	WELL_KNOWN_SYMBOLS,
	TYPED_ARRAY_BYTE_LENGTH,
	TYPED_ARRAY_LENGTH,
	readerHoldsPrototype,
	isRefusal,
	runViewReals,
	frameworkViewTargets,
	isWrapper;
/** The registered `UnifiedWrapper`: the only class this layer's constructor builds for. @type {Function|undefined} */
let realClass;

/**
 * The key Node's `util.inspect` reads a custom inspect function from.
 * @type {symbol}
 * @private
 */
const INSPECT_CUSTOM = Symbols.for("nodejs.util.inspect.custom");

/**
 * Reader of the view a closed emitter's shell holds as its prototype (#667). The shell reports one prototype to whoever
 * asks, so the view stands as the node does: a change made through it is the running module's, and with none running it
 * has the standing a change through the node has.
 * @type {Readonly<{reader: string}>}
 * @private
 */
const SEALED_SHELL_READER = Objects.freeze({ reader: "sealed shell" });

/**
 * Run a function handed over from another module through its crossing view: a function of the engine's own runs for
 * that module ({@link ACTING_FOR}), and so does what it registers to run later (a promise's reaction it was bound to,
 * `Promise.prototype.then.bind(p, write)`), to which the runtime carries the module; any other runs its own module's
 * code, whose frames attribute what it does.
 * @param {object} state - The crossing view's state.
 * @param {function(): *} run - The call.
 * @returns {*} What it returned.
 * @private
 */
function crossRun(state, run) {
	if (!crossRunsForHander(state)) return run();
	listPush(ACTING_FOR, state.from);
	try {
		return run();
	} finally {
		ArrayMethods.pop(ACTING_FOR);
	}
}

/**
 * Whether a crossing view's function runs for the module that handed it over ({@link crossRun}).
 * @param {object} state - The crossing view's state.
 * @returns {boolean} True when it does.
 * @private
 */
function crossRunsForHander(state) {
	if (!state.from?.____slothletInternal || typeof state.original !== "function") return false;
	return state.handed || runsNoModuleCode(state.original);
}

/**
 * A member of its own a crossing view hands its reader, when it is a function that runs for the module the value came
 * from ({@link runsForHander}): its view, which runs it for that module ({@link handedView}), as when the
 * module hands it over as an argument. `undefined` for any other member.
 * @param {object} state - The crossing view's state.
 * @param {string|symbol} prop - The member.
 * @param {*} value - What it holds.
 * @returns {Function|undefined} The view, or `undefined`.
 * @private
 */
function crossHandedMember(state, prop, value) {
	if (typeof value !== "function" || WeakMapMethods.has(CROSSINGS, value) || !state.reader?.____slothletInternal) return undefined;
	if (!runsForHander(value, state.from) || !guardOn(state.slothlet)) return undefined;
	const own = Reflect.getOwnPropertyDescriptor(state.original, prop);
	if (!own || !("value" in own) || own.value !== value) return undefined;
	return handedView(value, state.reader, state.slothlet, state.from);
}

/**
 * The views of functions of the language's and Node's own that modules handed to others ({@link handedView}):
 * by function, then by the module handing it, then by the reader. One function is handed by many modules, and each view
 * runs for the module that handed it.
 * @type {WeakMap<Function, WeakMap<object, Map<*, Function>>>}
 * @private
 */
const HANDED_VIEWS = new WeakMap();

/**
 * A function of the language's or Node's own (`Reflect.set`, `util._extend`) that one module hands another as an
 * argument, as the other gets it: a view that runs it for the module that handed it ({@link crossRun}), with
 * what the reader calls it with reaching that module, so a target the reader holds as itself is the handing module's
 * view of it again. Such a function shared by everyone passes between modules as itself everywhere else.
 * @param {Function} fn - The function.
 * @param {object} reader - The wrapper of the module it is handed to.
 * @param {object} slothlet - The instance.
 * @param {object} from - The wrapper of the module handing it.
 * @returns {Function} The view, the same one for the same function, module and reader every time.
 * @private
 */
function handedView(fn, reader, slothlet, from) {
	let byFrom = WeakMapMethods.get(HANDED_VIEWS, fn);
	if (!byFrom) WeakMapMethods.set(HANDED_VIEWS, fn, (byFrom = new WeakMap()));
	let byReader = WeakMapMethods.get(byFrom, from);
	if (!byReader) WeakMapMethods.set(byFrom, from, (byReader = new Map()));
	const key = crossKey(reader);
	const held = MapMethods.get(byReader, key);
	if (held) return held;
	const view = crossView(fn, reader, slothlet, from, true);
	MapMethods.set(byReader, key, view);
	return view;
}

/**
 * The object a view of a given prototype stands for ({@link givenView}), or the value itself when it is no
 * such view: a view handed back in (`Object.setPrototypeOf(node, view)`) is the object.
 * @param {*} value - The value.
 * @returns {*} What is behind it.
 * @private
 */
function behindGivenView(value) {
	return WeakMapMethods.get(GIVEN_VIEWS, value)?.value ?? value;
}

/**
 * Whether a value handed out of a given prototype is handed out as it is: nothing a view is made of, one of
 * slothlet's own values, or the language's own.
 * @param {*} value - The value.
 * @returns {boolean} True when it is.
 * @private
 */
function givenAsIs(value) {
	if (value === null || (typeof value !== "object" && typeof value !== "function")) return true;
	return WeakSetMethods.has(INTRINSICS, engineOf(value)) || isSlothletValue(value) || WeakMapMethods.has(GIVEN_VIEWS, value);
}

/**
 * The read gate's verdict on a member read from a given prototype, at the path a member of the node by that name is
 * read at: decided for whoever reads now, and, when that is no module (a callback the host runs), for the module the
 * view was handed to, so a view a module kept reads no more than the module may.
 * @param {{gate: object, reader: object}} record - The view's record.
 * @param {string|symbol} prop - The member's key.
 * @param {string} [target] - The path decided, when it is not the member's own (a probe beneath it).
 * @returns {{allowed: boolean, caller: string|null, target: string}} The verdict, with the path decided.
 * @private
 */
function givenReadDecision(record, prop, target = memberPathOf(record.gate, prop)) {
	const { gate, reader } = record;
	const pm = gate.____slothlet.handlers?.permissionManager;
	if (!pm || !pm.isEnabled() || !pm.isReadGatingEnabled()) return { allowed: true, caller: null, target };
	const live = readGateDecision(gate, target, undefined);
	if (!live.allowed || live.caller !== null || !reader?.____slothletInternal) return { ...live, target };
	if (gate.____slothlet.handlers.apiManager.isRemovedCaller(reader)) {
		return { allowed: false, caller: String(reader.____slothletInternal.apiPath ?? ""), target };
	}
	return { ...readGateFor(gate, target, reader, { context: null }), target };
}

/**
 * Whether the rules leave the reader nothing to read at an object member of a given prototype: a read of the member's
 * path is refused, and so is a read of any member beneath it, with no more specific allow beneath it, as
 * {@link readsNothingBeneath} decides for the same member of a node's own.
 * @param {{gate: object, reader: object}} record - The view's record.
 * @param {string} prop - The member's key.
 * @returns {boolean} Whether the reader may read nothing there.
 * @private
 *
 * @example
 * // rule: allow reader.** → owner.config.partly.a; the prototype holds { nothing: {...}, partly: {...} }
 * Object.keys(Object.getPrototypeOf(self.owner.config)); // ["partly"]
 */
function givenReadsNothingBeneath(record, prop) {
	const targetPath = memberPathOf(record.gate, prop);
	if (givenReadDecision(record, prop, targetPath).allowed) return false;
	const probePath = `${targetPath}.${ANY_MEMBER_SEGMENT}`;
	const beneath = givenReadDecision(record, prop, probePath);
	if (beneath.allowed) return false;
	return !record.gate.____slothlet.handlers.permissionManager.allowsBeneath(beneath.caller, targetPath, probePath);
}

/**
 * Whether a member a given prototype holds is left out of what its view lists and describes: data the reader may not
 * read, and a getter whose path it may not read, as a node leaves them out of its own listing (see
 * {@link isReadRedacted}), and, from a listing, an object member the reader may read nothing beneath, as a node
 * leaves out the same member of its own (see {@link givenReadsNothingBeneath}). Read by descriptor: nothing of
 * the prototype runs.
 * @param {{value: object, gate: object, reader: object}} record - The view's record.
 * @param {string|symbol} prop - The member's key.
 * @param {boolean} [listing=false] - Whether the key is being listed (`ownKeys`): an object member is described still.
 * @returns {boolean} True when it is left out.
 * @private
 */
function givenWithheld(record, prop, listing = false) {
	const descriptor = Reflect.getOwnPropertyDescriptor(record.value, prop);
	if (!descriptor) return false;
	const isData = "value" in descriptor;
	// An object member is listed only while the reader may read something beneath it, as the same member of the node's
	// own is. What slothlet hands out as it is (a node, a view) is listed whatever the rules on its path say.
	if (listing && isData && typeof prop === "string") {
		const member = descriptor.value;
		if (member !== null && typeof member === "object" && !isTerminalData(member) && !givenAsIs(member))
			return givenReadsNothingBeneath(record, prop);
	}
	if (isData ? !isTerminalData(descriptor.value) : typeof descriptor.get !== "function") return false;
	return !givenReadDecision(record, prop).allowed;
}

/**
 * A member read from a given prototype, as the reader is handed it: data once the reader may read it at the node's
 * path plus the member's name, a function as the node at that path a read through the node hands out (call-gated
 * there), and an object as a view of its own one level down, whose members are read beneath that path.
 * @param {{value: object, gate: object, node: object|null, reader: object, members: Map}} record - The view's record.
 * @param {string|symbol} prop - The member's key.
 * @param {*} value - What the prototype answered.
 * @returns {*} What the reader is handed.
 * @throws {SlothletError} PERMISSION_DENIED when the reader may not read the member.
 * @private
 */
function givenMember(record, prop, value) {
	if (value === undefined) return undefined;
	if (isTerminalData(value)) {
		const decision = givenReadDecision(record, prop);
		if (!decision.allowed)
			throw new record.gate.____SlothletError("PERMISSION_DENIED", { caller: decision.caller, target: segmentsOf(decision.target) });
		return value;
	}
	if (givenAsIs(value)) return value;
	if (typeof value === "function") {
		// The engine's own functions are no one's code; any other is read as a member of the node is.
		if (isBuiltinFunction(value) || record.node === null || typeof record.node.___createChildWrapper !== "function") return value;
		return record.node.___createChildWrapper(prop, value) ?? value;
	}
	const held = MapMethods.get(record.members, prop);
	if (held !== undefined && held.value === value) return held.view;
	const gate = record.gate;
	const beneath = {
		____slothlet: gate.____slothlet,
		____SlothletError: gate.____SlothletError,
		____slothletInternal: { apiPath: memberPathOf(gate, prop), filePath: gate.____slothletInternal.filePath ?? null, impl: value }
	};
	const view = givenView(beneath, null, value, record.reader, record.assertWrite);
	MapMethods.set(record.members, prop, { value, view });
	return view;
}

/**
 * A prototype given to a node or to the api root, as module code reading that node is handed it: a view that reads
 * each member under the rules a member of the node by that name is read under, leaves out of its listings what the
 * reader may not read, answers `in` as the node does for a member of its own, and holds a change made through it to
 * the rules of a write at the node's path. The host is handed the object itself, and so is everyone while the
 * permission system is off. A prototype further up the chain is viewed the same way, at the same path.
 * @param {object} gate - What the read gate decides against: the node's wrapper, or a stand-in holding the path
 *   (see {@link rootGate}).
 * @param {object|null} node - The node's wrapper, which hands out the functions the prototype holds; null beneath it
 *   and at the root.
 * @param {object|Function} value - The prototype.
 * @param {object} reader - The module the view is handed to, or the reader standing for every holder of a closed node.
 * @param {function(): void} assertWrite - Refuses a change the code running now may not make at the node's path.
 * @returns {object} The view.
 * @private
 */
function givenView(gate, node, value, reader, assertWrite) {
	const record = { value, gate, node, reader, assertWrite, members: new Map(), link: null };
	const shadow = {};
	const view = new NativeProxy(shadow, {
		get: (_, prop, receiver) => givenMember(record, prop, Reflect.get(value, prop, receiver === view ? view : receiver)),
		has: (_, prop) => Reflect.has(value, prop),
		ownKeys: () => filterList(Reflect.ownKeys(value), (key) => !givenWithheld(record, key, true)),
		getOwnPropertyDescriptor: (_, prop) => {
			const descriptor = Reflect.getOwnPropertyDescriptor(value, prop);
			if (!descriptor || givenWithheld(record, prop)) return undefined;
			// The view holds nothing fixed, so each member is described as one that can still change.
			if ("value" in descriptor)
				return { __proto__: null, ...descriptor, value: givenMember(record, prop, descriptor.value), configurable: true };
			return {
				__proto__: null,
				get: typeof descriptor.get === "function" ? () => view[prop] : undefined,
				set:
					typeof descriptor.set === "function"
						? (written) => {
								view[prop] = written;
							}
						: undefined,
				enumerable: descriptor.enumerable,
				configurable: true
			};
		},
		getPrototypeOf: () => {
			const link = Reflect.getPrototypeOf(value);
			if (givenAsIs(link)) return link;
			if (record.link === null || record.link.value !== link) {
				record.link = { value: link, view: givenView(gate, node, link, reader, assertWrite) };
			}
			return record.link.view;
		},
		set: (_, prop, written, receiver) => {
			// A write reaching the view from an object that inherits from it lands on that object, as plain JS has it.
			if (receiver !== view) return Reflect.set(value, prop, written, receiver);
			assertWrite();
			return Reflect.set(value, prop, behindGivenView(unwrapSelfView(written)));
		},
		defineProperty: (_, prop, descriptor) => {
			assertWrite();
			// A name with the framework's prefix is absorbed as the node's own definition absorbs it (see absorbsFrameworkName).
			const absorbed = absorbsFrameworkName(_, prop, descriptor);
			if (absorbed !== undefined) return absorbed;
			// The view holds nothing fixed: a definition that would fix a member is made on the object itself, not here.
			if (descriptor.configurable !== true && !Reflect.getOwnPropertyDescriptor(value, prop)?.configurable) return false;
			return Reflect.defineProperty(value, prop, descriptor);
		},
		deleteProperty: (_, prop) => {
			assertWrite();
			return Reflect.deleteProperty(value, prop);
		},
		setPrototypeOf: (_, prototype) => {
			assertWrite();
			return Reflect.setPrototypeOf(value, behindGivenView(unwrapSelfView(prototype)));
		},
		// A view stays open: the object is closed on the object itself.
		preventExtensions: () => {
			assertWrite();
			return false;
		}
	});
	WeakMapMethods.set(GIVEN_VIEWS, view, record);
	return view;
}

/**
 * The view of a given prototype kept for a reader on a record (a node's, or the api root's): made once per prototype
 * and reader.
 * @param {object} holder - The record: its `prototypeViews` holds the views of the prototype it has now.
 * @param {object} gate - What the read gate decides against.
 * @param {object|null} node - The node's wrapper, or null at the root.
 * @param {object|Function} prototype - The prototype.
 * @param {object} reader - Who the view is for.
 * @param {function(): void} assertWrite - Refuses a change the code running now may not make at the path.
 * @returns {object} The view.
 * @private
 */
function givenViewOn(holder, gate, node, prototype, reader, assertWrite) {
	let views = holder.prototypeViews;
	if (views === undefined || views === null || views.of !== prototype) {
		views = { of: prototype, byReader: new WeakMap() };
		holder.prototypeViews = views;
	}
	let view = WeakMapMethods.get(views.byReader, reader);
	if (view === undefined) {
		view = givenView(gate, node, prototype, reader, assertWrite);
		WeakMapMethods.set(views.byReader, reader, view);
	}
	return view;
}

/**
 * The record behind each view of a serialized value (see {@link resultView}).
 * Kept apart from `GIVEN_VIEWS`, which records the views of given prototypes: that record says who a node's prototype
 * was handed to, this one the path each member of a value is decided at, and no view is both.
 * @type {WeakMap<object, object>}
 * @private
 */
const RESULT_VIEWS = new WeakMap();

/**
 * The shape each walk that builds a view's data made (see run.mjs's `walkShape`): the api path of the node it stands
 * for, and the keys of it that came from code — a getter's answer, read as the module making the walk. The view over
 * the shape decides each of those keys for the read of the member's path and the call of the node that holds it, and
 * views a shape a walk built for a node below at the path of the node it stands for.
 * @type {WeakMap<object, {path: string, code: Set<string>}>}
 * @private
 */
const WALK_SHAPES = new WeakMap();

/**
 * Whether a value is a view of a serialized value (see {@link resultView}).
 * @param {*} value - The value.
 * @returns {boolean} True for such a view.
 * @private
 */
function isResultView(value) {
	return value !== null && (typeof value === "object" || typeof value === "function") && WeakMapMethods.has(RESULT_VIEWS, value);
}

/**
 * The object a view of a serialized value stands for, or the value itself when it is no such view.
 * @param {*} value - The value.
 * @returns {*} What is behind it.
 * @private
 */
function behindResultView(value) {
	while (value !== null && (typeof value === "object" || typeof value === "function")) {
		const record = WeakMapMethods.get(RESULT_VIEWS, value);
		if (record === undefined) break;
		value = record.value;
	}
	return value;
}

/**
 * The module a view of a serialized value was made for, as the read gate takes a reader. The call it was made in is over
 * by the time another module reads the view and is not held on to, so the module's verdict is decided with no call
 * context: a condition sees the same thing whenever the view is read, never an answer that depends on when a
 * collector ran.
 * @param {object} record - The view's record.
 * @returns {{currentWrapper: object, ceiling: *, context: null}} The reader.
 * @private
 */
function madeReader(record) {
	const made = record.made;
	return { currentWrapper: made.currentWrapper, ceiling: made.ceiling, context: null };
}

/**
 * The api node a member of a serialized value is, or null when it is plain data.
 * @param {*} value - The member.
 * @returns {object|null} The node's wrapper.
 * @private
 */
function resultNodeOf(value) {
	const direct = resolveWrapper(value);
	if (direct !== null) return direct;
	const fronted = WeakMapMethods.get(SELF_VIEW_NODES, value) ?? WeakMapMethods.get(SELF_MEMBER_VIEWS, value)?.value ?? null;
	const viaView = fronted === null ? null : resolveWrapper(fronted);
	if (viaView !== null) return viaView;
	return isSlothletProxy(value) ? (nodeWrapperOf(value) ?? null) : null;
}

/**
 * Whether a value is handed out as itself rather than stood over by a view: a primitive, a built-in data object of
 * its kind (terminal data), or a node a view already stands over (see {@link resultNodeOf}). The one answer every
 * place that routes a serialized value between "the value itself" and "a view over it" asks. (This is the shape
 * question of the result views; the write-rights question of the same name further down is a different one.)
 * @param {*} value - The value.
 * @returns {boolean} Whether it is handed out as itself.
 * @private
 */
function standsAlone(value) {
	if (value === null || (typeof value !== "object" && typeof value !== "function")) return true;
	// A function is handed on as itself: the reader's JSON leaves a function member
	// out, and a module's own `toJSON` that answers a function reaches the reader as the function it is.
	if (typeof value === "function") return true;
	return isTerminalData(value) || resultNodeOf(value) !== null;
}

/**
 * The read gate's verdict at a path of a serialized value, for whoever reads now, wherever the view was made (a call
 * outside a run, a walk inside one, the host): under `permissions.caller.attribution` `"precise"` the module the view
 * was made for has to allow it as well, and under `"fast"` the reader alone decides. A reader that is no module (the
 * host) is held to the module the view was made for under `"precise"`, and may read every member under `"fast"`. A view
 * the host made is held to no module's rules but its reader's.
 * @param {object} record - The view's record.
 * @param {string} path - The api path.
 * @param {"read"|"call"} operation - The operation decided.
 * @returns {{allowed: boolean, caller: string|null}} The verdict.
 * @private
 */
function decideResultAt(record, path, operation) {
	const wrapper = record.wrapper;
	const live = readGateDecision(wrapper, path, undefined, record.kept, null, null, operation, false, undefined, record.heldData);
	if (!live.allowed || wrapper.____slothlet.config?.permissions?.caller?.attribution === "fast") return live;
	const made = record.made;
	if (made.currentWrapper === null) return live;
	// The module the view was made for is the one reading: its verdict is the one just made.
	if (live.caller !== null && made.ceiling == null && live.caller === String(made.currentWrapper.____slothletInternal?.apiPath ?? ""))
		return live;
	const mine = readGateDecision(wrapper, path, madeReader(record), null, null, null, operation, false, undefined, record.heldData);
	return mine.allowed ? live : mine;
}

/**
 * Whether a store's read gating is on now: the store's permission manager is enabled and read gating with it. The one
 * place the decision is made; the view routes and the plain delegate across the wrapper's parts all ask it.
 * @param {object|undefined} pm - The store's permission manager, or nothing when the store has none.
 * @returns {boolean} Whether reads gate now.
 * @private
 */
function readGatingOn(pm) {
	return pm?.isEnabled() === true && pm.isReadGatingEnabled() === true;
}

/**
 * The read gate's verdict on a member of a serialized value, at the view's path and the member's name, for whoever
 * reads now. Every verdict is asked fresh: an answer is kept for no reader and no epoch, since anything of a module's
 * may run between two reads of one view and a changed rule answers differently the moment it is made.
 * @param {object} record - The view's record.
 * @param {string} key - The member's key.
 * @param {{operation?: "read"|"call", holder?: boolean}} [how] - The operation, and whether the path asked is the
 *   holding object's own.
 * @returns {{allowed: boolean, caller: string|null}} The verdict.
 * @private
 */
function resultDecision(record, key, how = {}) {
	// The root's own path is the empty string, and a member of it is named by its key alone. A symbol key names its
	// path as its string does, as the read gate names a member's path (see memberPathOf).
	const joined = record.path === "" ? String(key) : `${record.path}.${String(key)}`;
	const path = how.holder === true ? record.path : joined;
	return resultDecisionPath(record, path, how);
}

/**
 * The read gate's verdict at a path of a serialized value, for whoever reads now (see {@link resultDecision}).
 * @param {object} record - The view's record.
 * @param {string} path - The api path decided.
 * @param {{operation?: "read"|"call"}} [how] - The operation.
 * @returns {{allowed: boolean, caller: string|null}} The verdict.
 * @private
 */
function resultDecisionPath(record, path, how = {}) {
	const operation = how.operation ?? "read";
	const slothlet = record.wrapper.____slothlet;
	const pm = slothlet.handlers.permissionManager;
	// With the permission system off, or read gating off, a reader is handed the plain object, as it is for a view made
	// then: a view held from before reads whole until gating is on again.
	if (!readGatingOn(pm)) return { allowed: true, caller: null };
	// Every verdict is asked fresh, for whoever reads now. An answer kept across a flow's reads is a cache the rules
	// refuse: a getter, an element's own `toJSON`, a Proxy's traps, the reader's replacer or a rule condition may run
	// between two reads of the same view and answer as another reader, and a rule added, removed or a mode, a gating or
	// a principal changed answers differently the moment it is made. Reuse stays inside one trap call, where nothing of
	// a module's runs between two uses.
	// The probe beneath the path asks the read of a member of it, decided where a member there is (see
	// {@link resultReadsNothingBeneathPath}).
	return decideResultAt(record, path, operation);
}

/**
 * Whether the rules leave the reader nothing at the object member of a serialized value that has its own key: the
 * member's path is refused and nothing beneath it is allowed, the probe beneath asked of a member of it, decided
 * where a member there is.
 * @param {object} record - The view's record.
 * @param {string} key - The member's key.
 * @returns {boolean} Whether the reader may read nothing there.
 * @private
 */
function resultReadsNothingBeneath(record, key) {
	const joined = record.path === "" ? String(key) : `${record.path}.${String(key)}`;
	return resultReadsNothingBeneathPath(record, joined);
}

/**
 * Whether the rules leave the reader nothing at an object member of a serialized value that stands at `path` (see
 * {@link resultReadsNothingBeneath}).
 * @param {object} record - The view's record.
 * @param {string} path - The member's api path.
 * @returns {boolean} Whether the reader may read nothing there.
 * @private
 */
function resultReadsNothingBeneathPath(record, path) {
	const decided = resultDecisionPath(record, path);
	if (decided.allowed) return false;
	// An array's element is decided by its own path: one refused there is a hole, whatever a member of it would answer.
	const permissionManager = record.wrapper.____slothlet.handlers.permissionManager;
	if (record.array) return !permissionManager.allowsBeneath(decided.caller, path, `${path}.${ANY_MEMBER_SEGMENT}`);
	// A rule on the member's path (`config.*`) need not reach what it holds: a member of it no rule names is asked, as a
	// node's listing asks it (`readsNothingBeneath`).
	const probe = `${path}.${ANY_MEMBER_SEGMENT}`;
	const beneath = resultDecisionPath(record, probe);
	return !beneath.allowed && !permissionManager.allowsBeneath(beneath.caller, path, probe);
}

/**
 * Whether the reader has a member of a module's own Proxy, or one that is a Proxy (`moduleProxyMemberOpen`).
 * @param {object} record - The view's record.
 * @param {string|symbol} key - The member's key.
 * @param {string|null} holderPath - The Proxy's own path, or null when the member is the Proxy.
 * @param {boolean} [array=false] - Whether the Proxy is over an array.
 * @returns {boolean} Whether the reader has it.
 * @private
 */
function resultProxyOpen(record, key, holderPath, array = false) {
	if (!readGatingOn(record.wrapper.____slothlet.handlers.permissionManager)) return true;
	const path = record.path === "" ? String(key) : `${record.path}.${String(key)}`;
	return moduleProxyMemberOpen(record.wrapper, path, holderPath, (at, operation) => resultDecisionPath(record, at, { operation }), {
		array,
		answer: holderPath === null ? undefined : () => resultRead(record, key)
	});
}

/**
 * Whether a member of a serialized value that is the module's own Proxy is absent for the reader: nothing at or beneath
 * its path is readable, or nothing lets the Proxy be asked for it, as the node's listing decides it
 * (`moduleProxyMemberOpen`).
 * @param {object} record - The view's record.
 * @param {string} key - The member's key.
 * @param {*} member - The member.
 * @returns {boolean} True when it is absent.
 * @private
 */
function resultProxyUnreadable(record, key, member) {
	return !resultProxyOpen(record, key, null, Arrays.isArray(member));
}

/**
 * Whether a code member of a serialized value is there for the reader: the rule a node's code member is decided by
 * (`codeMemberAllowed`), asked at the view's path.
 * @param {object} record - The view's record.
 * @param {string} key - The member's key.
 * @returns {boolean} Whether the reader may have the member's code run.
 * @private
 */
function resultCodeAllowed(record, key) {
	return codeMemberAllowed(
		(operation) => resultDecision(record, key, { operation }),
		() => resultDecision(record, key, { holder: true, operation: "call" })
	);
}

/**
 * Whether a member of a serialized value is the module's own Proxy, directly or behind the wrapper, crossing,
 * stand-in or composition layer the build put over it on the way out: the module's own Proxy is what the member is,
 * and its traps are the module's code, so its members are decided by path like one (#1994). The plain
 * {@link isModuleProxy} answers for the bare form; a member the build handed out through its own machinery — a node
 * whose impl fronts one, a crossing or stand-in of one, a layer laid over either, a view of a serialized value
 * standing for one — is the same member handed out, and stays excluded where it is slothlet's own value over
 * anything else.
 * @param {*} value - The member.
 * @returns {boolean} Whether the member is a module's own Proxy.
 * @private
 */
function isModuleProxyMember(value) {
	// A shape a walk built for a node whose impl is the module's own Proxy stands where the node stands: its view
	// answers the Proxy's members by path, as the node handed out does (#1994) — never as code the holder's call
	// covers, which would hide the whole Proxy behind an exact deny on its own path (#2418).
	const walked = WeakMapMethods.get(WALK_SHAPES, value);
	if (walked !== undefined && walked.proxy === true) return true;
	return moduleProxyUnderlying(value) !== undefined;
}

/**
 * What a module's own stand-in knows of a member on the original it fronts, answered from its own record with none
 * of the module's code run (#1523): `true` when the member was seen held, `false` when it was seen absent, `null`
 * when the state does not say. The state is kept by the membrane's own asks (see `asked` in {@link membrane}); a
 * member seen absent by the making sweep is answered `false`, and one the state has never seen is `null`, where the
 * asker falls back to its own consult. A value that is not a stand-in — nor a view, crossing or layer standing over
 * one — answers `null` the same way.
 * @param {*} value - The value, a stand-in or something standing over one.
 * @param {string|symbol} prop - The member.
 * @returns {boolean|null} What the state says, or `null`.
 * @private
 */
function settledProxyMember(value, prop) {
	let at = value;
	for (let depth = 0; depth < 64; depth++) {
		if (at === null || at === undefined || (typeof at !== "object" && typeof at !== "function")) return null;
		const record = WeakMapMethods.get(STAND_IN_RECORDS, at);
		if (record !== undefined) {
			if (record.asked === undefined || record.asked === null) return null;
			if (MapMethods.has(record.asked, prop)) return MapMethods.get(record.asked, prop);
			return record.swept === true ? false : null;
		}
		// The module's own Proxy itself (a node's impl is the module's value, and the stand-in is made when it is
		// handed out): the state made for it answers, whichever module's stand-in asked it — what the original
		// holds is the original's, not the asking module's.
		const state = WeakMapMethods.get(PROXY_MEMBER_STATES, at);
		if (state !== undefined) {
			if (MapMethods.has(state.asked, prop)) return MapMethods.get(state.asked, prop);
			return state.swept === true ? false : null;
		}
		if (isCompositionLayer(at)) {
			at = layerUnderlying(at);
			continue;
		}
		const next = rawBehind(at);
		if (next === at) {
			const crossing = WeakMapMethods.get(CROSSINGS, at);
			if (crossing !== undefined) {
				at = crossing.original;
				continue;
			}
			return null;
		}
		at = next;
	}
	return null;
}

/**
 * The module's own Proxy a member handed out through the build's machinery stands for, down through every wrapper,
 * crossing, stand-in, composition layer and view the build put over it on the way out, or undefined: what the
 * member's reads answer through, where the view standing over it decides its members by path (see
 * {@link isModuleProxyMember}). The plain {@link isModuleProxy} answers for the bare form; a member the build handed
 * out through its own machinery — a node whose impl fronts one, a crossing or stand-in of one, a layer laid over
 * either, a run's view of one — is the same member handed out, and stays excluded where it is slothlet's own value
 * over anything else.
 * @param {*} value - The member.
 * @returns {object|Function|undefined} The module's own Proxy the member stands for, or undefined.
 * @private
 */
function moduleProxyUnderlying(value) {
	if (value === null || value === undefined) return undefined;
	if (isModuleProxy(value)) return value;
	const crossing = WeakMapMethods.get(CROSSINGS, value);
	if (crossing !== undefined) return moduleProxyUnderlying(crossing.original);
	const standIn = WeakMapMethods.get(STAND_IN_RECORDS, value);
	if (standIn !== undefined) return moduleProxyUnderlying(standIn.original);
	if (isCompositionLayer(value)) return moduleProxyUnderlying(layerUnderlying(value));
	// A view of a serialized value standing for one stands where the value it was handed out for stands: what it
	// stands over decides. A walk inside a run meets a member of the data a run holds as the view the run was handed
	// it as (#1994) — the same member, so it is decided as the Proxy is.
	if (isResultView(value)) return moduleProxyUnderlying(behindResultView(value));
	// A run's view of one is the same member handed out through the run's own machinery: what the view reads through
	// decides, down to the instance's own value (a nested run's view reads through its parent's). The view's own traps
	// stay the framework's — isModuleProxy keeps answering false for the view itself — but the member is the Proxy,
	// and its members are decided by path like the Proxy's own are.
	if (WeakMapMethods.has(runViewReals, value)) return moduleProxyUnderlying(unwrapSelfView(WeakMapMethods.get(runViewReals, value)));
	// A view a reader of `self` holds of a node stands for that node, as the walk that left the member alone asks it.
	const wrapper = nodeWrapperOf(value);
	let impl = wrapper === null || wrapper === undefined ? undefined : wrapper.____slothletInternal?.impl;
	// A node the run handed the member out as can hold the member as a view the framework made of it — the run's view
	// of it, a framework view standing over one, or a view of its own standing over either (#1994), under a layer the
	// run laid over any of them: what the view stands for decides, as the member itself does, down through every view
	// and layer the build put over it, to the member itself.
	for (;;) {
		if (impl === null || impl === undefined) return undefined;
		if (isCompositionLayer(impl)) {
			impl = layerUnderlying(impl);
			continue;
		}
		let next = rawBehind(impl);
		if (next === impl) {
			// A stand-in the membrane made of the member hands the module's own value out as the module's (#726): what it
			// stands for is the value itself, whose own Proxy the member is — the same member a read outside the run sees.
			const standIn = WeakMapMethods.get(STAND_IN_RECORDS, impl);
			if (standIn !== undefined) next = standIn.original;
		}
		if (next === impl && WeakMapMethods.has(runViewReals, impl)) next = unwrapSelfView(WeakMapMethods.get(runViewReals, impl));
		if (next === impl && WeakMapMethods.has(frameworkViewTargets, impl)) next = WeakMapMethods.get(frameworkViewTargets, impl);
		if (next === impl && isSlothletValue(impl)) next = unwrapSelfView(impl);
		if (next !== impl) {
			impl = next;
			continue;
		}
		break;
	}
	return isModuleProxy(impl) ? impl : undefined;
}

/**
 * Whether a member a serialized value only inherits is there for the reader, found by descriptors with nothing of the
 * value run: a data member by the read of the member's path, an accessor — and a member behind a Proxy on the chain —
 * by the read of the member's path and the call of the object that holds it (see {@link resultCodeAllowed}).
 * @param {object} record - The view's record.
 * @param {string} key - The member's key.
 * @returns {boolean} Whether the reader may read it.
 * @private
 */
function resultInheritedAllowed(record, key) {
	let at = Reflect.getPrototypeOf(record.value);
	for (let depth = 0; depth < 64 && at !== null && (typeof at === "object" || typeof at === "function"); depth++) {
		if (isModuleProxyMember(at)) return resultCodeAllowed(record, key);
		const described = Reflect.getOwnPropertyDescriptor(at, key);
		if (described !== undefined) return "value" in described ? resultDecision(record, key).allowed : resultCodeAllowed(record, key);
		at = Reflect.getPrototypeOf(at);
	}
	return true;
}

/**
 * Refuse a call of a function a serialized value holds to a reader the rules deny the call of its path, as the call of a
 * function a node holds is refused.
 * @param {object} record - The view's record.
 * @param {string} key - The member's key.
 * @returns {void}
 * @throws {SlothletError} PERMISSION_DENIED when the reader may not call it.
 * @private
 */
function resultRefuseCall(record, key) {
	const decision = resultDecision(record, key, { operation: "call" });
	if (decision.allowed) return;
	throw new record.wrapper.____SlothletError("PERMISSION_DENIED", {
		caller: decision.caller,
		target: segmentsOf(`${record.path}.${String(key)}`)
	});
}

/**
 * The descriptor a view reports for an array's `length`: the view holds nothing fixed, so a `writable: false` over a
 * writable target is reported open, as the view reports every other member — the language refuses a fixed `length`
 * through a Proxy with a `TypeError` from its invariants.
 * @param {object} descriptor - The raw descriptor.
 * @returns {object} The descriptor to report.
 * @private
 */
function lengthDescriptorOf(descriptor) {
	return descriptor.writable === false ? { __proto__: null, ...descriptor, writable: true } : descriptor;
}

/**
 * Whether a member of a serialized value is absent from its view: data the reader may not read at the view's path and
 * the member's name, a getter whose path it may not read, and an object member it may read nothing beneath — for the
 * self form's snapshot, one it may read nothing of, its own members asked what the view asks of them (see
 * {@link selfFormReadable}). Read by descriptor: nothing of the value runs.
 * @param {object} record - The view's record.
 * @param {string|symbol} key - The member's key.
 * @param {boolean} [inherited=false] - Whether a member the value inherits counts.
 * @returns {boolean} True when it is absent.
 * @private
 */
function resultWithheld(record, key, inherited = false) {
	const value = record.value;
	if (record.array && key === "length") return false;
	// A symbol key is decided at the path the read gate uses, as a string key is: the member is looked up and decided
	// by the same steps, and an inherited engine symbol (`Symbol.iterator`, `Symbol.toPrimitive`) passes as the builtin
	// function member it is (a function member is not withheld at its key; its call is decided separately).
	// A module's own Proxy the view stands over: every key is decided by path before Get runs, whatever its
	// descriptors or its `has` answer, so a refused reader runs no trap of it and an allowed one gets what Get gives.
	if (record.proxy) return !resultProxyOpen(record, key, record.path, record.array);
	// A key the walk that built this view's data read as code (a getter's answer, read as the module making the walk):
	// decided for the read of the member's path and the call of the object that holds it, as a node read decides a
	// getter. A key the walk left out never gets here: it is absent for every reader.
	if (record.code !== null && SetMethods.has(record.code, key)) return !resultCodeAllowed(record, key);
	const descriptor = Reflect.getOwnPropertyDescriptor(value, key);
	if (!descriptor) {
		if (!inherited || !Reflect.has(value, key)) return false;
		// A member the value only inherits, found by descriptors with nothing of the value run: a data member by the
		// read of its path, an accessor — and a member behind a Proxy on the chain — by read and the holder's call.
		return !resultInheritedAllowed(record, key);
	}
	if (!("value" in descriptor)) return !resultCodeAllowed(record, key);
	const member = descriptor.value;
	// A run with its own tree holds its copy of a built-in data value behind a view of its own, which is data like the
	// value it copies, decided by its path: asked before the view is taken for a module's own Proxy.
	const behind = member !== null && typeof member === "object" ? unwrapSelfView(rawBehind(member)) : member;
	if (behind !== member && isTerminalData(behind)) return !resultDecision(record, key).allowed;
	// A member that is a module's own Proxy is there where it can be read: the read of its path and the probe beneath it,
	// before any trap of it runs, as the node's read and listing decide it. An exact deny, the holder's included, covers
	// the path it names alone (#1994) — what the Proxy answers is decided fresh, member by member, once the reader is
	// handed it (see the view over it).
	if (member !== null && typeof member === "object" && isModuleProxyMember(member)) return resultProxyUnreadable(record, key, member);
	if (member !== null && typeof member === "object" && !isTerminalData(member) && resolveWrapper(member) === null) {
		// The self form's snapshot is the maker's own traversal: what the snapshot lists is what the reader may read
		// of it. A data member of it the rules leave the reader nothing of is left out rather than listed and copied as
		// an empty object; one with something readable of it stays listed, and the view over the member decides each
		// member of it for whoever reads it now (#803). The member is asked as it is held — the live one, whose
		// functions the snapshot copy carries none of — the same questions the self proxy's own listing asks its keys
		// (see selfFormReadable), so a listing and the copy it serializes agree. Another record's data member the
		// reader may read nothing beneath is left out, as a listing leaves it out.
		const memberPath = record.path === "" ? String(key) : `${record.path}.${String(key)}`;
		// A folder, a file and a namespace are listed by name whatever the rules on their paths say, their members
		// decided beneath. The self form's snapshot holds a plain copy, so there the member is asked as the api holds
		// it; below it only a member a node stands for can be one, and a node holding a built-in data value is none.
		const node = nodeAtPath(record.wrapper.____slothlet, memberPath);
		if (record.self || (node !== null && !isTerminalData(node.____slothletInternal.impl))) {
			const described = record.self ? Reflect.getOwnPropertyDescriptor(record.origin, key) : undefined;
			if (!isModuleDataMember(record.wrapper, memberPath, described && "value" in described ? described.value : member)) return false;
		}
		if (record.self) {
			const live = resultDecision(record, key).allowed ? record.origin : null;
			const held = live !== null && typeof live === "object" ? Reflect.getOwnPropertyDescriptor(live, key) : undefined;
			return !selfFormReadable(record.wrapper, memberPath, held && "value" in held ? held.value : member, record.kept);
		}
		return resultReadsNothingBeneath(record, key);
	}
	if (typeof member === "function") return false;
	// The verdict is asked once here: the read that brought the key to this point already placed the caller, and
	// the same verdict asked twice in one read doubles the gate's cost without deciding anything more.
	return !resultDecision(record, key).allowed;
}

/**
 * What the serializer hands out for this reader at this step: the one place the gate ask and the hand-out are
 * composed (#2418). A member the reader may not read is absent (undefined); one it may read is handed what
 * {@link resultMember} gives. `read` is deferred: a withheld accessor is never run, as the view's get trap decides
 * before it reads.
 * @param {object} record - The view's record.
 * @param {string|symbol} key - The member's key.
 * @param {function(): *} read - What the value holds at the key, read only once the reader may read it.
 * @param {boolean} [inherited=false] - Whether a member the value inherits counts.
 * @returns {*} What is handed out, or undefined when it is withheld.
 * @private
 */
function resultHanded(record, key, read, inherited = false) {
	if (resultWithheld(record, key, inherited)) return undefined;
	return resultMember(record, key, read());
}

/**
 * The node whose module owns what a serialized value holds: the nearest node at or above the view's path. The node
 * being serialized is not it where another module is mounted beneath that node.
 * @param {object} record - The view's record.
 * @returns {object|null} The node, or null when there is none at or above the path.
 * @private
 */
function resultOwner(record) {
	const segments = record.path === "" ? [] : segmentsOf(record.path);
	for (let depth = segments.length; depth > 0; depth--) {
		const node = nodeAtPath(record.wrapper.____slothlet, ArrayMethods.join(copyList(segments, 0, depth), "."));
		if (node !== null) return node;
	}
	return null;
}

/**
 * Run code a serialized value holds (a method, a getter, a trap of a module's own Proxy): as a call of the node that
 * owns the view's path, by the function a node's own code is run by (`runNodeCode`), so it reads with its module's
 * rights and not with the reader's. The language's own functions and slothlet's run as they are, and so does the code
 * of an object the reader itself handed in.
 * @param {object} record - The view's record.
 * @param {Function} fn - The code.
 * @param {*} thisArg - Its receiver.
 * @param {Array<*>} args - Its arguments.
 * @returns {*} What it returned.
 * @private
 */
function runResultCode(record, fn, thisArg, args) {
	const owner = isBuiltinFunction(fn) || isSlothletValue(fn) ? null : resultOwner(record);
	if (owner === null) return Reflect.apply(fn, thisArg, args);
	const slothlet = record.wrapper.____slothlet;
	const reader = slothlet.contextManager?.getCallerIdentity?.(slothlet.instanceID)?.currentWrapper ?? null;
	if (reader !== null && isOwnOrigin(record.value, reader)) return Reflect.apply(fn, thisArg, args);
	// Boxed: a class instance handed back bare is wrapped on the way out, and a method that returns `this` must give the
	// object it was run on.
	return runNodeCode(owner, (...given) => ({ value: Reflect.apply(fn, thisArg, given) }), undefined, args, false).value;
}

/**
 * Whether reading a member of a serialized value runs a module's code: its own or an inherited getter, or a trap of a
 * module's own Proxy on the way. Found by descriptors, with nothing of the value run.
 * @param {object} record - The view's record.
 * @param {string|symbol} key - The member's key.
 * @returns {boolean} Whether it does.
 * @private
 */
function resultReadRunsCode(record, key) {
	if (record.proxy) return true;
	for (let holder = record.value; holder !== null; holder = Reflect.getPrototypeOf(holder)) {
		// A Proxy on the way answers with its traps: a module's own are its code, slothlet's views decide for the reader.
		if (util.types.isProxy(holder)) return isModuleProxy(holder);
		const described = Reflect.getOwnPropertyDescriptor(holder, key);
		if (described !== undefined) return typeof described.get === "function" && !isBuiltinFunction(described.get);
	}
	return false;
}

/**
 * Ask the value a view stands over for one of the things a module's own Proxy answers with a trap: the module's code
 * runs as its module (see {@link runResultCode}), a plain object answers directly.
 * @param {object} record - The view's record.
 * @param {Function} operation - The `Reflect` operation.
 * @param {...*} args - Its arguments past the value.
 * @returns {*} What it answered.
 * @private
 */
function resultAsk(record, operation, ...args) {
	const ask = () => Reflect.apply(operation, Reflect, concatLists([record.value], args));
	return record.proxy ? runResultCode(record, ask, undefined, []) : ask();
}

/**
 * The value of a member of a serialized value, read as the view hands it on: a data member is read as it is, a getter
 * of what the node's own code handed out runs as the reader the view was made for (#2418), and a getter of the node's
 * own data — a trap of a module's own Proxy with it — runs as the module that supplied it (see {@link runResultCode}).
 * @param {object} record - The view's record.
 * @param {string|symbol} key - The member's key.
 * @returns {*} The value.
 * @private
 */
function resultRead(record, key) {
	const read = () => Reflect.get(record.value, key, record.value);
	if (!resultReadRunsCode(record, key)) return read();
	if (record.proxy) return runResultCode(record, read, undefined, []);
	// A getter of what the node's own code handed out — a `toJSON` answer, the self form — runs as the reader the
	// view was made for: the serialization reads it for that reader, so the reads its own code makes count as that
	// reader's, as the twin's serialization's do (#2418). A view the host made holds its getter to whoever reads it
	// now: the read runs as the reading flow does. A getter of the node's own data runs as the module that supplied
	// it (see {@link runResultCode}), as a node read runs it.
	if (record.handed) {
		const reader = record.made.currentWrapper;
		if (reader === null) return read();
		const slothlet = record.wrapper.____slothlet;
		const manager = slothlet.contextManager;
		if (manager?.runInContext === undefined) return read();
		return manager.runInContext(slothlet.instanceID, read, undefined, [], reader, true, false, record.made.ceiling);
	}
	return runResultCode(record, read, undefined, []);
}

/**
 * What a `Map`'s or `Set`'s own method answers on a serialized value: the language's method run on the collection
 * itself. What `get` hands out is read as a member of the view at the entry's key (see {@link resultEntry}).
 * @param {object} record - The view's record.
 * @param {string|symbol} key - The method's key.
 * @param {Function} member - The language's method.
 * @param {*} self - What the method is called on.
 * @param {Array<*>} args - The call's arguments.
 * @returns {*} What the method answers.
 * @private
 */
function collectionCall(record, key, member, self, args) {
	const out = runResultCode(record, member, self === record.view ? record.value : behindResultView(self), args);
	if (key !== "get" || self !== record.view) return out;
	return resultEntry(record, String(args[0]), out);
}

/**
 * What an entry of a `Map` a serialized value holds is handed out as: read as a member of the view at the entry's key,
 * so an entry the reader may not read is absent, and an object entry is a view at that path, one holding an ancestor
 * again answering that ancestor's view.
 * @param {object} record - The view's record.
 * @param {string} key - The entry's key.
 * @param {*} entry - What the `Map` holds there.
 * @returns {*} What the reader is handed.
 * @private
 */
function resultEntry(record, key, entry) {
	if (entry === null || (typeof entry !== "object" && typeof entry !== "function"))
		return resultDecision(record, key).allowed ? entry : undefined;
	if (!standsAlone(entry)) {
		// An entry that is a module's own Proxy is decided as such a member is (see `resultWithheld`), before any trap of
		// it runs.
		if (typeof entry === "object" && isModuleProxyMember(entry) && resultProxyUnreadable(record, key, entry)) return undefined;
		if (typeof entry === "object" && !isTerminalData(entry) && resultReadsNothingBeneath(record, key)) return undefined;
		if (isTerminalData(entry) && !resultDecision(record, key).allowed) return undefined;
	}
	return resultHanded(record, key, () => entry);
}

/**
 * What a member of a serialized value is handed out as: a node as the node it is, a function as one that runs on the
 * object itself (so a `#private` field is read) once the reader's call of its path is allowed, and an object as a view
 * at the member's path, one that holds the ancestor again answering that ancestor's view.
 * @param {object} record - The view's record.
 * @param {string|symbol} key - The member's key.
 * @param {*} member - What the object holds there.
 * @param {boolean} [dry=false] - Whether the hand-out is the serializer's pre-decision walk's: nothing is stored,
 *   so the reader's own walk builds its views fresh and closes its own cycles.
 * @returns {*} What the reader is handed.
 * @private
 */
function resultMember(record, key, member, dry = false) {
	if (member === null || (typeof member !== "object" && typeof member !== "function")) return member;
	// A shape a walk built for a node below this one is viewed at the path of the node it stands for, not at the
	// member's own path under this one: its members are the node's, decided where the node's are.
	const walked = WeakMapMethods.get(WALK_SHAPES, member);
	if (walked !== undefined) {
		const held = MapMethods.get(record.members, key);
		if (held !== undefined && held.value === member) return held.view;
		// A shape the walk built for a node met again inside the walk that stands over it: the view closes on the
		// ancestor standing over the same shape, so the reader's JSON throws the circular `TypeError` as plain
		// JavaScript's does.
		for (let up = record; up !== null; up = up.parent) if (up.value === member) return up.view;
		const view = resultView(record.wrapper, member, walked.path, record.made, record.kept, record);
		if (!dry) MapMethods.set(record.members, key, { value: member, view });
		return view;
	}
	if (WeakMapMethods.has(RESULT_VIEWS, member)) {
		// A view of another reader's, nested in this one: a cycle through it closes on this one.
		const raw = behindResultView(member);
		for (let up = record; up !== null; up = up.parent) if (behindResultView(up.value) === raw) return up.view;
	}
	if (resultNodeOf(member) !== null) return member;
	if (typeof member === "function") {
		let method = WeakMapMethods.get(record.methods, member);
		if (method === undefined) {
			const view = record.view;
			const collection = record.collection;
			// A function the value holds as a member of its own is called as a function of a node is: when the rules allow it.
			const own = !collection && typeof key === "string" && Reflect.getOwnPropertyDescriptor(record.value, key) !== undefined;
			// The engine's generic methods are handed out as they are, so their `this` is the view and every element,
			// callback argument and write comes back through the traps. A builtin the value holds as a member of its own
			// stays call-gated and runs with the view as `this`, so its write goes through the traps too.
			const builtin = isBuiltinFunction(member);
			if (!collection && !own && builtin) return member;
			method = function (...args) {
				if (own) resultRefuseCall(record, key);
				if (collection) return collectionCall(record, key, member, this, args);
				const out = runResultCode(record, member, own && builtin ? this : this === view ? record.value : behindResultView(this), args);
				// A method that answers its own receiver hands back the view the reader holds (see privateCallResult): the
				// receiver is handed in as itself, so `return this` is the view, and a cycle through it closes as plain
				// JavaScript's does.
				if (this === view && privateCallResult(out, record.value, view) === view) return view;
				// A nested `toJSON` (one JSON.stringify reaches in its walk) gives what stands for this object, at its path.
				if (
					key === "toJSON" &&
					this === view &&
					out !== null &&
					typeof out === "object" &&
					out !== record.value &&
					resolveWrapper(out) === null
				) {
					// What a nested `toJSON` gave is handed out: its getters run as the reader the view was made for (#2418).
					const handed = resultView(record.wrapper, out, record.path, record.made, record.kept, record.parent);
					WeakMapMethods.get(RESULT_VIEWS, handed).handed = true;
					return handed;
				}
				// What the method returned that is the raw value of this view, of one it stands inside, or of a member of
				// either, is answered as that view: a method that returns `this` hands back the view the reader holds, so
				// a cycle through it closes as plain JavaScript's does. A run's view of a raw object the method returned
				// (a method a run wrote, answering its receiver) stands for the object behind it, read as that object.
				if (out !== null && typeof out === "object" && resolveWrapper(out) === null) {
					const behind = isRawRunView(out) ? rawBehind(out) : behindResultView(out);
					for (let up = record; up !== null; up = up.parent) {
						if (behindResultView(up.value) === behind || up.value === behind) return up.view;
						const helds = mapValuesToArray(up.members);
						for (let index = 0; index < helds.length; index++)
							if (helds[index].value === out || behindResultView(helds[index].value) === behind) return helds[index].view;
					}
				}
				return out;
			};
			WeakMapMethods.set(record.methods, member, method);
		}
		return method;
	}
	// The stand-in of a module's Promise (see `promiseStandIn`) is slothlet's own hand-out, settling to what is handed out
	// as the module's: it is passed on as it is, since `then` runs on a Promise alone and a view of it cannot be awaited.
	if (util.types.isPromise(member) && WeakMapMethods.has(STAND_IN_RECORDS, member)) return member;
	// A module's own Proxy is decided by path, member by member, once the reader is handed the view over it: its kind
	// is left unread, since reading it would run its traps before any key is decided.
	const isProxyMember = isModuleProxyMember(member);
	const kind = isProxyMember ? null : dataKind(member);
	if (!isProxyMember && kind !== "map" && kind !== "set" && (isTerminalData(member) || kind !== null)) return member;
	// A cycle closes on the view of the ancestor holding the same object.
	const behind = behindResultView(member);
	for (let up = record; up !== null; up = up.parent)
		if (up.value === member || behindResultView(up.value) === behind || up.origin === behind) return up.view;
	const held = MapMethods.get(record.members, key);
	if (held !== undefined && held.value === member) return held.view;
	// An array that is what a node above this one stands over leads back to that node, as the read of the member does:
	// the walk that came through the node closes there, where plain JavaScript's closes.
	if (Arrays.isArray(member) && !isProxyMember) {
		const above = nodeAbove(record.wrapper, member);
		if (above !== null && above !== undefined) return above;
	}
	// A member met again in the same serialization, by a route that is no ancestor's: the view already built for it
	// answers, as the copy walk answered one copy per object — per-object identity for the reader's own walk
	// (#2418). Only a serialization that can refuse the reader nothing carries the memo: where a rule reaches, each
	// path is decided for itself, as the copy decided at each path.
	let root = record;
	while (root.parent !== null) root = root.parent;
	if (root.memo !== undefined) {
		const memoed = MapMethods.get(root.memo, member);
		if (memoed !== undefined) return memoed;
	}
	const joined = record.path === "" ? String(key) : `${record.path}.${String(key)}`;
	const view = resultView(record.wrapper, member, joined, record.made, record.kept, record);
	if (!dry) {
		MapMethods.set(record.members, key, { value: member, view });
		if (root.memo !== undefined) MapMethods.set(root.memo, member, view);
	}
	return view;
}

/**
 * The serializer's pre-decision walk over a held serialization (#2418): the members are decided for the reader the
 * view was made for — through the same verdict {@link resultWithheld} gives and the same hand-out
 * {@link resultMember} gives, which {@link resultHanded} composes for the hand-out sites — so the getters the
 * serialization runs run when it is made, as the twin's walk ran them, and a walk of it that stops early (at a
 * cycle) has still run them. Once the walk refuses the reader something, the serialization is the view's to decide
 * from here on: only a member whose read runs the value's own code is still read here, and nothing is decided that
 * the view's own reads decide. Objects are visited once; a module's own Proxy is decided by path and never read here.
 * @param {object} record - The record of the top view of the serialization.
 * @param {Set<object>} seen - The records visited so far.
 * @returns {boolean} Whether the walk refused the reader nothing.
 * @private
 */
function resultWalkHanded(record, onPath) {
	// The objects on the current path only: an object held again beneath itself closes the walk there, and one held at
	// two keys is decided at each, by that path's rules — the same shape the copy walk walked (#2418). A dry hand-out
	// mints a throwaway view per arrival, so the records cannot carry the visit themselves.
	if (SetMethods.has(onPath, record.value)) return true;
	SetMethods.add(onPath, record.value);
	let clean = true;
	for (let ofIndex = 0, keys = Objects.keys(record.value); ofIndex < keys.length; ofIndex++) {
		const key = keys[ofIndex];
		if (!clean) {
			const described = Reflect.getOwnPropertyDescriptor(record.value, key);
			// Refused already: only a member whose read runs the value's own code is still read here, and only once the
			// reader may read it — nothing is decided that the view's own reads decide.
			if (described === undefined || "value" in described) continue;
			if (resultWithheld(record, key, true)) continue;
		} else if (resultWithheld(record, key, true)) {
			clean = false;
			continue;
		}
		// The hand-out is dry: what the walk mints is thrown away, so the reader's own walk builds its views fresh
		// and closes its own cycles (a stored view would carry this walk's parent chains, not the reader's).
		const member = resultMember(record, key, resultRead(record, key), true);
		if (!clean) continue;
		const inner = member !== null && typeof member === "object" ? WeakMapMethods.get(RESULT_VIEWS, member) : undefined;
		if (inner !== undefined && !inner.proxy && inner.code === null && !inner.collection && !resultWalkHanded(inner, onPath)) clean = false;
	}
	SetMethods.delete(onPath, record.value);
	return clean;
}

/**
 * The names of every key in the reach of what a view stands over, found by descriptors alone, with nothing run and
 * nothing asked (#2418): the member names a rule ending in another plain name cannot match, so the serializer's
 * could-refuse check can answer no for what it does reach. The names are null when the reach holds an accessor or a
 * value that serializes itself, since what those answer is not named by the object holding them; `decided` says a
 * name starts with an underscore, which no answer rules out.
 * @param {*} value - What the view stands over.
 * @returns {{names: Set<string>|null, decided: boolean}} The names, and whether one is left for later.
 * @private
 */
function resultReachNames(value) {
	const names = new Set();
	const found = { names, decided: false };
	const seen = new Set();
	const pending = [value];
	while (pending.length !== 0) {
		const at = ArrayMethods.pop(pending);
		if (at === null || typeof at !== "object" || SetMethods.has(seen, at)) continue;
		SetMethods.add(seen, at);
		if (isModuleProxyMember(at) || standsAlone(at) || isSlothletValue(at)) continue;
		const kind = dataKind(at);
		if (kind === "map" || kind === "set") continue;
		for (let index = 0, keys = Objects.keys(at); index < keys.length; index++) {
			const key = keys[index];
			const parts = StringMethods.includes(key, ".") ? splitText(key, ".") : [key];
			for (let part = 0; part < parts.length; part++) SetMethods.add(names, parts[part]);
			if (StringMethods.charCodeAt(parts[parts.length - 1], 0) === 95) found.decided = true;
			const described = Objects.getOwnPropertyDescriptor(at, key);
			if (described === undefined) continue;
			if (!("value" in described)) {
				found.names = null;
			} else if (described.value !== null && typeof described.value === "object" && typeof described.value.toJSON === "function") {
				found.names = null;
			} else if (
				described.value !== null &&
				typeof described.value === "object" &&
				!isTerminalData(described.value) &&
				resolveWrapper(described.value) === null &&
				!isSlothletValue(described.value)
			) {
				listPush(pending, described.value);
			}
		}
	}
	return found;
}

/**
 * Whether a rule could refuse the reader the view was made for something at or beneath the view's path (#2418): the
 * one check that decides whether the serialization is handed out as what gave it or as the view, before anything of
 * the value runs. Every caller the view was made for is asked, as the twin's walk asked them.
 * @param {object} record - The view's record.
 * @param {Set<string>|null} names - The names of every key beneath the path, when they are known.
 * @returns {boolean} True when some read could be refused.
 * @private
 */
function resultMayRefuseBeneath(record, names) {
	const slothlet = record.wrapper.____slothlet;
	const pm = slothlet.handlers?.permissionManager;
	if (!readGatingOn(pm)) return false;
	const callers = concatLists([record.made.currentWrapper], identityCeilings(record.made));
	for (let index = 0; index < callers.length; index++) {
		const caller = callers[index];
		if (pm.readMayRefuseBeneath(String(caller?.____slothletInternal?.apiPath ?? ""), record.path, names)) return true;
	}
	return false;
}

/**
 * Run the serializer's pre-decision walk for a held serialization's view (#2418). When no rule could refuse the
 * reader the view was made for anything beneath the path, what the `toJSON` gave is handed as it is — per-object
 * identity, and the language's own cycle TypeError where a walk of it meets one, as the twin handed what it refused
 * nothing of — and nothing of the value is decided here. When a rule could refuse, the view is what the reader
 * reads, and the walk runs the getters the reach holds (which the reader's walk of the view may never reach) and
 * tells the serialization whether it refused that reader nothing.
 * @param {*} viewed - What the serialization hands out (the view, or the value itself).
 * @returns {boolean} Whether the serialization refused the reader nothing.
 * @private
 */
function resultPreWalk(viewed) {
	const record = isResultView(viewed) ? WeakMapMethods.get(RESULT_VIEWS, viewed) : undefined;
	if (record === undefined || record.proxy || record.collection) return true;
	const { names, decided } = resultReachNames(record.value);
	if (decided || !resultMayRefuseBeneath(record, names)) {
		// Nothing can be refused beneath for the reader this view was made for: the serialization answers one view
		// per object — a member met again by any route answers the view already built for it (per-object identity,
		// as the copy walk answered) (#2418).
		record.memo = new Map();
		return true;
	}
	// The getters the serialization runs run here, decided for the reader, and the members the reader is refused are
	// known before the reader's own walk reads anything. When the walk refuses the reader nothing — a rule reaches
	// but refuses no member of what this value holds — the serialization is still one answer per object, and the
	// memo says so; when it refuses something, each path is decided for itself, as the copy decided at each path.
	const clean = resultWalkHanded(record, new Set());
	if (clean) record.memo = new Map();
	return clean;
}

/**
 * A value a `toJSON` gave, or a snapshot of a node's data, as readers are handed it: a view at the node's path that
 * reads each member under the rules a member of the node by that name is read under, for whoever reads it now (and,
 * under `"precise"` attribution, the module it was made for as well), so a view passed on is read as its new reader may
 * read it. A member the reader may not read is absent (not listed, `in` says false, a read gives `undefined`); getters
 * and methods run on the object itself; a change is held to the rules of a write at the path; an object met again on
 * the way down answers the view of the ancestor holding it, so a cycle closes. Nothing is copied.
 * @param {object} wrapper - The node being serialized.
 * @param {object|Function} value - The value.
 * @param {string} path - The api path the value stands at.
 * @param {{currentWrapper: (object|null), ceiling: *}} made - The module the view was made for (`null` for the host).
 * @param {{wrapper: object, reader: object}|null} kept - The access a node a module kept is making.
 * @param {object|null} [parent] - The record of the view this one is a member of.
 * @returns {object} The view.
 * @private
 *
 * @example
 * // rule: deny reader.** → owner.cfg.hidden; owner.cfg.toJSON() gives { pub: 1, hidden: "H" }
 * Object.keys(self.owner.cfg.toJSON()); // ["pub"]
 */
function resultView(wrapper, value, path, made, kept, parent = null) {
	const array = Arrays.isArray(value);
	// A module's own Proxy the view stands over: every one of its keys is decided by path before Get runs (see the
	// `get` trap), so no descriptor of it is read and no trap of it runs before a key is decided. Its kind is left
	// unread as well: a Proxy is decided by path, member by member, not by the kind its traps would report.
	const proxy = isModuleProxyMember(value);
	const kind = proxy ? null : dataKind(behindResultView(value));
	const walked = WeakMapMethods.get(WALK_SHAPES, value);
	const record = {
		wrapper,
		value,
		path,
		made,
		kept,
		parent,
		array,
		proxy,
		code: walked === undefined ? null : walked.code,
		// Whether the view's own target holds anything fixed: a member fixed through the view, or the view closed.
		pinned: false,
		collection: kind === "map" || kind === "set",
		origin: undefined,
		// Which paths hold data in what the view stands over (see heldDataOf), once for all of its members.
		heldData: parent === null ? null : parent.heldData,
		// Whether the view stands over what the node's own code handed out (a `toJSON` answer, the self form) rather
		// than over the node's own data: the getters of a handed value run as the reader the view was made for (#2418).
		handed: parent === null ? false : parent.handed,
		members: new Map(),
		// The serialization's per-object answer (#2418): set on the top record when nothing can be refused beneath
		// for the reader it was made for, and read through the parent chain. A member met again in the same
		// serialization answers the view already built for it, as the copy walk answered per object.
		memo: undefined,
		methods: new WeakMap(),
		view: null
	};
	const writeAt = {
		____slothlet: wrapper.____slothlet,
		____SlothletError: wrapper.____SlothletError,
		____slothletInternal: { apiPath: path }
	};
	const handler = {
		get: (_, key) => {
			if (record.pinned) {
				if (key === INSPECT_CUSTOM && Reflect.getOwnPropertyDescriptor(shadow, key)?.configurable === false) return RESULT_INSPECT;
				if (resultFixedRefused(record, shadow, key)) return undefined;
			}
			// A member the reader may not read is absent from the view, as from a copy with it left out. A symbol key is
			// decided at the path the read gate uses, as a string key is; a key only the prototype chain answers is
			// decided by descriptors with nothing of the value run, a member behind a Proxy on the chain by path before
			// Get runs. Both, with every own member, through the one composition the serializer hands out through
			// (#2418): withheld first, then the read, so a refused accessor is never run.
			return resultHanded(record, key, () => resultRead(record, key), true);
		},
		has: (_, key) => {
			if (record.pinned && Reflect.getOwnPropertyDescriptor(shadow, key) !== undefined) return true;
			// A module's own Proxy the view stands over: the key is decided by path before its has trap runs, as the get
			// and the descriptor traps decide theirs (see resultWithheld). One the view stands over that is not one: the
			// language's own answer decides, as it does for a plain object.
			if (record.proxy) return !resultWithheld(record, key, true) && resultAsk(record, Reflect.has, key);
			return Reflect.has(value, key) && !resultWithheld(record, key, true);
		},
		ownKeys: () => {
			// A closed view lists what it held when it was closed: the language asks for exactly those names.
			if (record.pinned && !Reflect.isExtensible(shadow)) return Reflect.ownKeys(shadow);
			return filterList(
				resultAsk(record, Reflect.ownKeys),
				(key) => (record.pinned && Reflect.getOwnPropertyDescriptor(shadow, key)?.configurable === false) || !resultWithheld(record, key)
			);
		},
		getOwnPropertyDescriptor: (_, key) => {
			if (record.pinned) {
				const held = Reflect.getOwnPropertyDescriptor(shadow, key);
				if (held === undefined) {
					if (!Reflect.isExtensible(shadow)) return undefined;
				} else {
					if (resultFixedRefused(record, shadow, key)) return "value" in held ? { __proto__: null, ...held, value: undefined } : undefined;
					if (!held.configurable && !held.writable) return held;
					const live = Reflect.getOwnPropertyDescriptor(value, key);
					if (live === undefined || !("value" in live)) return held;
					if (array && key === "length") return lengthDescriptorOf(live);
					return { __proto__: null, ...live, value: resultHanded(record, key, () => live.value), configurable: held.configurable };
				}
			}
			// A module's own Proxy the view stands over: the key is decided by path first, and the value described is
			// what Get gives, never what the Proxy's own descriptor claims.
			if (record.proxy) {
				if (resultWithheld(record, key)) return undefined;
				const proxyDescriptor = resultAsk(record, Reflect.getOwnPropertyDescriptor, key);
				if (!proxyDescriptor) return undefined;
				if (array && key === "length") return lengthDescriptorOf(proxyDescriptor);
				if ("value" in proxyDescriptor)
					return {
						__proto__: null,
						...proxyDescriptor,
						value: resultHanded(record, key, () => resultRead(record, key)),
						configurable: true
					};
				return {
					__proto__: null,
					get: () => record.view[key],
					set:
						typeof proxyDescriptor.set === "function"
							? (written) => {
									record.view[key] = written;
								}
							: undefined,
					enumerable: proxyDescriptor.enumerable,
					configurable: true
				};
			}
			const descriptor = Reflect.getOwnPropertyDescriptor(value, key);
			if (!descriptor || resultWithheld(record, key)) return undefined;
			if (array && key === "length") return lengthDescriptorOf(descriptor);
			// The view holds nothing fixed, so each member is described as one that can still change. A member the view
			// stands over as a view of its own is described with what was handed when it has been handed already, and
			// left for its read — an accessor, not a built value — until it is: a member the rules leave for later stays
			// lazy, and its read applies the rules as they are then (#2418). A member handed as itself (a primitive, a
			// node, a function, terminal data) is described with what the hand-out gives, as before.
			if ("value" in descriptor) {
				const member = descriptor.value;
				if (member !== null && typeof member === "object" && !standsAlone(member)) {
					const handedEntry = MapMethods.get(record.members, key);
					if (handedEntry !== undefined && handedEntry.value === member)
						return {
							__proto__: null,
							...descriptor,
							value: resultHanded(record, key, () => handedEntry.value),
							configurable: true
						};
					return { __proto__: null, enumerable: descriptor.enumerable, get: () => record.view[key], configurable: true };
				}
				return { __proto__: null, ...descriptor, value: resultHanded(record, key, () => member), configurable: true };
			}
			return {
				__proto__: null,
				get: () => record.view[key],
				set:
					typeof descriptor.set === "function"
						? (written) => {
								record.view[key] = written;
							}
						: undefined,
				enumerable: descriptor.enumerable,
				configurable: true
			};
		},
		getPrototypeOf: () => Reflect.getPrototypeOf(value),
		set: (_, key, written) => {
			assertOwnedWrite(writeAt, key);
			return Reflect.set(value, key, behindResultView(written), value);
		},
		defineProperty: (_, key, descriptor) => {
			assertOwnedWrite(writeAt, key);
			// The print hook a closed view lists is the view's own, not a member of the object.
			if (key === INSPECT_CUSTOM && RESULT_INSPECT !== null && !Reflect.isExtensible(shadow))
				return Reflect.defineProperty(shadow, key, descriptor);
			if (!Reflect.defineProperty(value, key, descriptor)) return false;
			// Fixed on the object itself first; the view's own target then holds what the language compares the answer with.
			// A new member defined with no attributes named is fixed too.
			if (record.pinned || Reflect.getOwnPropertyDescriptor(value, key)?.configurable === false) resultPin(record, shadow, key);
			return true;
		},
		deleteProperty: (_, key) => {
			assertOwnedWrite(writeAt, key);
			return Reflect.deleteProperty(value, key) && (!record.pinned || Reflect.deleteProperty(shadow, key));
		},
		setPrototypeOf: (_, prototype) => {
			assertOwnedWrite(writeAt, null);
			return Reflect.setPrototypeOf(value, behindResultView(prototype));
		},
		// The object is closed on the object itself, and the view's own target holds the names its closer may read.
		preventExtensions: () => {
			assertOwnedWrite(writeAt, null);
			if (record.collection || record.proxy || !Reflect.preventExtensions(value)) return false;
			const keys = filterList(Reflect.ownKeys(value), (key) => !resultWithheld(record, key));
			record.pinned = true;
			for (let index = 0; index < keys.length; index++) resultPin(record, shadow, keys[index]);
			Reflect.setPrototypeOf(shadow, Reflect.getPrototypeOf(value));
			return Reflect.preventExtensions(shadow);
		}
	};
	const shadow = array ? [] : {};
	// `util.inspect` reads a Proxy's target, never its traps: the hook has to be the shadow's own.
	if (RESULT_INSPECT !== null)
		Reflect.defineProperty(shadow, INSPECT_CUSTOM, {
			__proto__: null,
			value: RESULT_INSPECT,
			configurable: true,
			writable: true,
			enumerable: false
		});
	// A brand call on a view of a `Map` or `Set` runs the language's member on the collection, as a method read from the
	// view does (see collectionCall).
	const view = record.collection
		? enrollFront(shadow, handler, () => ({
				kind: () => registryKind(value),
				method: (prop, fn) =>
					function (...args) {
						return collectionCall(record, prop, fn, this, args);
					},
				getter: (prop, get) => Reflect.apply(get, value, [])
			}))
		: new NativeProxy(shadow, handler);
	record.view = view;
	WeakMapMethods.set(RESULT_VIEWS, view, record);
	return view;
}

/**
 * Whether the reader is refused a member the view's own target holds. One fixed read-only can only be answered with the
 * value held, so the refusal is raised, as for a fixed member of a frozen node.
 */
function resultFixedRefused(record, shadow, key) {
	const held = Reflect.getOwnPropertyDescriptor(shadow, key);
	if (held === undefined || key === INSPECT_CUSTOM || !resultWithheld(record, key)) return false;
	if (held.configurable || held.writable || !("value" in held)) return true;
	throw new record.wrapper.____SlothletError("PERMISSION_DENIED", {
		caller: resultDecision(record, key).caller,
		target: segmentsOf(`${record.path}.${String(key)}`)
	});
}

/** Hold on the view's own target what the object holds at a key, with the reader's own view of its value. */
function resultPin(record, shadow, key) {
	const described = Reflect.getOwnPropertyDescriptor(record.value, key);
	if (described === undefined) return;
	record.pinned = true;
	if (!("value" in described)) {
		const { view } = record;
		described.get = () => view[key];
		described.set = undefined;
	} else if (!(record.array && key === "length")) {
		described.value = described.writable || described.configurable ? undefined : resultMember(record, key, described.value);
	}
	Reflect.defineProperty(shadow, key, described);
}

/**
 * What a view of a serialized value shows its reader, as plain data for `util.inspect`: the members the view lists,
 * accessors kept as accessors and not run, and one stand-in per view, so a cycle prints as one.
 * @param {object} view - The view.
 * @param {Map<object, object>} shown - The stand-ins made so far.
 * @returns {object} The plain data.
 * @private
 */
function resultShown(view, shown) {
	const made = MapMethods.get(shown, view);
	if (made !== undefined) return made;
	const record = WeakMapMethods.get(RESULT_VIEWS, view);
	if (record.collection) return resultCloneOf(view);
	const plain = record.array ? [] : Objects.create(Reflect.getPrototypeOf(view));
	MapMethods.set(shown, view, plain);
	const keys = Reflect.ownKeys(view);
	for (let index = 0; index < keys.length; index++) {
		if (keys[index] === INSPECT_CUSTOM) continue;
		// A member the view refuses to describe is left out of the print, as the view leaves it out of itself: the
		// refused key is not read again, and what the print gives is what the reader may read (see the view's get).
		let described;
		try {
			described = Reflect.getOwnPropertyDescriptor(view, keys[index]);
		} catch (error) {
			if (!isRefusal(error)) throw error;
			continue;
		}
		if (described === undefined) continue;
		if ("value" in described) {
			if (isResultView(described.value)) described.value = resultShown(described.value, shown);
		} else {
			// A member the view has not handed yet is described as a read of itself (#2418): the print shows what the
			// reader may read of it, as it shows a member described with its value. A member the object behind the
			// view holds as an accessor of its own stays one, as the print shows the module's code.
			const held = Reflect.getOwnPropertyDescriptor(record.value, keys[index]);
			if (held !== undefined && "value" in held) {
				const handed = view[keys[index]];
				if (handed !== undefined)
					described = {
						__proto__: null,
						value: isResultView(handed) ? resultShown(handed, shown) : handed,
						enumerable: described.enumerable,
						configurable: true
					};
			}
		}
		Reflect.defineProperty(plain, keys[index], described);
	}
	return plain;
}

/**
 * The print hook of a view of a serialized value: the text of what the view shows its reader.
 * @type {Function|null}
 * @private
 */
const RESULT_INSPECT = isNode
	? function slothlet_resultInspect(depth, options) {
			if (!isResultView(this)) return this;
			return util.inspect(resultShown(this, new Map()), { ...options, depth: typeof depth === "number" ? depth : (options?.depth ?? 2) });
		}
	: null;

/**
 * A plain copy of what a view of a serialized value lets a reader read, for the platform's cloning functions: the
 * members the reader may read, as plain JavaScript's clone takes the members of an object. A `Map` is copied entry by
 * entry through the view's rules for `get`.
 * @param {*} value - The value.
 * @returns {object|undefined} The copy, or undefined when the value is no such view.
 * @private
 */
function resultCloneOf(value) {
	const record = isResultView(value) ? WeakMapMethods.get(RESULT_VIEWS, value) : undefined;
	if (record === undefined) return undefined;
	const raw = record.value;
	if (record.collection) {
		// A Set's entries are decided when they are read (see `collectionCall`), so the clone hands the Set itself; a
		// Map's must be decided in the copy, entry by entry, through `resultEntry` — which asks `standsAlone` per
		// entry like every other route does. This is the copy strategy, not the hand-out: the Set here is still what
		// `resultWithheld` and the entry read decide for whoever reads it.
		if (dataKind(behindResultView(raw)) === "set") return raw;
		const copy = new Map();
		MapMethods.forEach(raw, (entry, key) => {
			if (typeof key !== "string") {
				MapMethods.set(copy, key, entry);
				return;
			}
			const seen = resultEntry(record, key, entry);
			if (seen !== undefined || entry === undefined) MapMethods.set(copy, key, seen);
		});
		return copy;
	}
	const copy = record.array ? [] : {};
	const keys = Reflect.ownKeys(value);
	for (let ofIndex = 0; ofIndex < keys.length; ofIndex++) {
		const key = keys[ofIndex];
		if (typeof key !== "string") continue;
		const descriptor = Reflect.getOwnPropertyDescriptor(value, key);
		if (!descriptor || !descriptor.enumerable) continue;
		copy[key] = value[key];
	}
	if (record.array) copy.length = value.length;
	return copy;
}

/**
 * Whether a reader is the module that owns the data's path, by its own standing: a module mounted for itself, running
 * with no other module's call above it. The root module owns every file it loads, so there the read gate's own-file
 * answer decides what is read, and a reader there is handed a view like any other.
 * @param {object} slothlet - The instance.
 * @param {object} apiManager - Its api manager.
 * @param {string[]} parts - The data's api path.
 * @param {object} reader - The reader's wrapper.
 * @param {number} ceilings - How many other modules' calls it runs inside.
 * @returns {boolean} True for the owning module.
 * @private
 */
function ownsAlone(slothlet, apiManager, parts, reader, ceilings) {
	if (parts.length === 0 || ceilings !== 0 || !reader || !apiManager.ownershipEnforced()) return false;
	if (reader.____slothletInternal?.moduleID === slothlet.baseModuleID) return false;
	return apiManager.ownsPath(parts, reader);
}

/**
 * Which paths hold an object member of a module's data at and beneath a node, as they did when its serialization was
 * handed out: an exact deny on such a member covers what it holds, also once the instance's api holds the module no
 * longer. A module's own Proxy is none: a deny on its path covers that path alone.
 * @param {object} wrapper - The node.
 * @param {*} held - The object the node's members are found in: the snapshot of its data, or the node's own value where
 *   its `toJSON` answered something else.
 * @param {string} path - The node's api path.
 * @returns {function(string): boolean} Whether the path holds data.
 * @private
 */
function heldDataOf(wrapper, held, path) {
	const { dataMember } = dataReadOptions(wrapper.____slothlet, wrapper);
	const isObject = (value) =>
		value !== null && typeof value === "object" && !isModuleProxyMember(value) && resultNodeOf(value) === null && !isTerminalData(value);
	const memberOf = (holder, name) => Reflect.getOwnPropertyDescriptor(holder, name)?.value;
	// The paths above the node, and the topmost data beneath it: what a data member holds is data as well, so only the
	// folders and files down to there are looked over.
	const tops = new Set();
	const segments = path === "" ? [] : splitText(path, ".");
	for (let length = 1; length <= segments.length; length++) {
		const at = ArrayMethods.join(copyList(segments, 0, length), ".");
		if (dataMember(at)) SetMethods.add(tops, at);
	}
	if (!SetMethods.has(tops, path) && isObject(held)) {
		const seen = new Set();
		const pending = [{ holder: held, at: path }];
		while (pending.length > 0) {
			const { holder, at } = ArrayMethods.pop(pending);
			if (SetMethods.has(seen, holder)) continue;
			SetMethods.add(seen, holder);
			for (let index = 0, names = Objects.keys(holder); index < names.length; index++) {
				const member = memberOf(holder, names[index]);
				if (!isObject(member)) continue;
				const below = at === "" ? names[index] : `${at}.${names[index]}`;
				if (dataMember(below)) SetMethods.add(tops, below);
				else listPush(pending, { holder: member, at: below });
			}
		}
	}
	return (at) => {
		if (SetMethods.has(tops, at)) return true;
		if (path !== "" && !StringMethods.startsWith(at, `${path}.`)) return false;
		const names = splitText(path === "" ? at : StringMethods.slice(at, path.length + 1), ".");
		let value = held;
		let below = path;
		let data = SetMethods.has(tops, path);
		for (let index = 0; index < names.length; index++) {
			if (!isObject(value)) return false;
			value = memberOf(value, names[index]);
			below = below === "" ? names[index] : `${below}.${names[index]}`;
			data ||= SetMethods.has(tops, below);
		}
		return data && isObject(value);
	};
}

/**
 * What a node's serialization is handed out as for each reader in turn (see {@link resultView}): the view of a value a
 * `toJSON` gave, or of the snapshot of the node's data, whoever makes it: a module, a walk inside a run, or the host (a
 * view the host made is held to no module's rules but its reader's, so a module the host hands it to reads it as that
 * module may). The module that owns the node's path (which gets the value itself, as it gets its own data anywhere), and
 * a read while the permission system is off, are handed the value itself.
 * @param {object} wrapper - The node being serialized.
 * @param {*} data - The value.
 * @param {string} path - The node's api path.
 * @param {Array<{currentWrapper: object, ceiling?: *}|undefined>} readers - The readers (`undefined` for whoever is
 *   reading now, the host included).
 * @param {{wrapper: object, reader: object}|null} kept - The access a node a module kept is making: the module that
 *   kept it stands for a reader whose own flow cannot be told.
 * @param {boolean} [self=false] - Whether it is the self form's snapshot.
 * @param {*} [held=data] - The object the node's own members are found in, when the value is what a `toJSON` gave.
 * @returns {*} The value, or its view.
 * @private
 */
function resultViews(wrapper, data, path, readers, kept, self = false, held = data) {
	const slothlet = wrapper.____slothlet;
	const pm = slothlet.handlers?.permissionManager;
	if (!readGatingOn(pm)) return data;
	// What a module's function gave the framework is the object itself, never a crossing view of it: the view is the
	// reader's way in, and it reads the object's own members.
	data = uncross(data);
	if (standsAlone(data)) return data;
	const apiManager = slothlet.handlers?.apiManager;
	const parts = filterList(splitText(path, "."), Boolean);
	const heldData = heldDataOf(wrapper, held, path);
	let viewed = data;
	let previous = null;
	for (let ofIndex = 0; ofIndex < readers.length; ofIndex++) {
		let reader = readers[ofIndex];
		if (reader === undefined) {
			const identity = slothlet.contextManager?.getCallerIdentity?.(slothlet.instanceID);
			if (identity?.currentWrapper) {
				reader = { currentWrapper: identity.currentWrapper, ceiling: identity.ceiling };
				// The module that owns the path is handed its own data.
				if (ownsAlone(slothlet, apiManager, parts, identity.currentWrapper, identityCeilings(identity).length)) continue;
			} else if (identity?.unresolved && kept !== null) {
				// A flow no call accounts for, reaching in through a node a module kept, is that module's.
				reader = { currentWrapper: kept.reader, ceiling: null };
			} else {
				// The host made it (or nobody can be named): its reader decides what it reads, wherever it ends up.
				reader = { currentWrapper: null, ceiling: null };
			}
		} else if (ownsAlone(slothlet, apiManager, parts, reader.currentWrapper, reader.ceiling == null ? 0 : 1)) continue;
		// A module that is the one the last view was made for decides what that view decides.
		if (previous !== null && previous.currentWrapper === reader.currentWrapper && previous.ceiling == null && reader.ceiling == null)
			continue;
		const made = { currentWrapper: reader.currentWrapper, ceiling: reader.ceiling };
		previous = made;
		viewed = resultView(wrapper, viewed, path, made, kept);
		WeakMapMethods.get(RESULT_VIEWS, viewed).heldData = heldData;
		if (self) WeakMapMethods.get(RESULT_VIEWS, viewed).self = true;
		// The top object stands for the node's own object, so a member holding that object closes on it.
		let origin = wrapper.____slothletInternal.impl;
		const sources = slothlet.handlers?.ownership?.cloneSources;
		for (let i = 0; i < 64 && origin !== null && typeof origin === "object"; i++) {
			const next = (sources === undefined ? undefined : WeakMapMethods.get(sources, origin)) ?? copySourceOf(origin);
			if (next === undefined || next === null || next === origin) break;
			origin = next;
		}
		WeakMapMethods.get(RESULT_VIEWS, viewed).origin = origin;
	}
	return viewed;
}

/**
 * Each stand-in's maker, the wrapper it runs as, and its original. Internal: nothing reachable through a stand-in
 * reads it.
 * @type {WeakMap<object, {maker: object, owner: object, original: object}>}
 * @private
 */
const STAND_IN_RECORDS = new WeakMap();

/**
 * What a module's own Proxy was asked for and answered about its own members, by the Proxy itself: the state the
 * membrane kept when it made a stand-in over it (see `asked` in {@link membrane}). A node's impl is the module's
 * own value — the stand-in is made when the value is handed out — so the machinery's checks of a member consult it
 * by the Proxy, with none of its traps run (#1523). What the original holds is the original's, not the asking
 * module's, so one state per Proxy answers for every module that stands for it.
 * @type {WeakMap<object, {asked: Map<string|symbol, boolean>, swept: boolean}>}
 * @private
 */
const PROXY_MEMBER_STATES = new WeakMap();

/**
 * For each stand-in of a function made for what a call returned to a call's own code (see `ownReceiver`), that call,
 * or {@link MOVED} once slothlet has seen the stand-in handed anywhere else: handed out again, handed in to a call,
 * returned by a call. Read by {@link originOf}.
 * @type {WeakMap<object, object|symbol>}
 * @private
 */
const STAND_IN_ORIGINS = new WeakMap();

/**
 * What {@link STAND_IN_ORIGINS} holds for a stand-in seen handed somewhere other than the call it was made for.
 * @type {symbol}
 * @private
 */
const MOVED = Symbol("moved");

/**
 * The call whose own code receives what is being handed out right now (see {@link attributeResult}), or null.
 * @type {object|null}
 * @private
 */
let handOutReceiver = null;

/**
 * Record a function stand-in just made as handed to {@link handOutReceiver}, when there is one.
 * @param {object} standIn - The stand-in.
 * @returns {void}
 * @private
 */
function recordStandInOrigin(standIn) {
	if (handOutReceiver !== null) WeakMapMethods.set(STAND_IN_ORIGINS, standIn, handOutReceiver);
}

/**
 * Note that slothlet sees a value handed on: a stand-in recorded as handed to one call (see
 * {@link recordStandInOrigin}) is no longer that call's alone, unless it is being handed out to that call again.
 * A crossing view stands for the value behind it.
 * @param {*} value - The value.
 * @returns {void}
 * @private
 */
function noteMoved(value) {
	if (value === null || (typeof value !== "object" && typeof value !== "function")) return;
	const behind = WeakMapMethods.get(CROSSINGS, value)?.original ?? value;
	const origin = WeakMapMethods.get(STAND_IN_ORIGINS, behind);
	if (origin !== undefined && origin !== MOVED && origin !== handOutReceiver) WeakMapMethods.set(STAND_IN_ORIGINS, behind, MOVED);
}

/**
 * The call a stand-in was handed to alone (ID-D6): the call whose own code it was made for, while slothlet has seen it
 * handed nowhere else. Run there by that call's own code it is code the call obtained itself, which no call above
 * handed in (see `outerCallerCeiling`). Null for any other stand-in: wherever it runs inside a call that was handed
 * code, it may be code a call above handed in, however it reached the call (bound, behind a getter or a Proxy, nested
 * in data, kept from an earlier call).
 * @param {object} standIn - The stand-in.
 * @returns {object|null} The call, or null.
 * @private
 */
function originOf(standIn) {
	const origin = WeakMapMethods.get(STAND_IN_ORIGINS, standIn);
	return origin === undefined || origin === MOVED ? null : origin;
}

/**
 * For each stand-in of a method read through an object's stand-in, that object and its stand-in (D1): each object gets
 * stand-ins of its own methods, so a method knows which object it was read from.
 * @type {WeakMap<Function, {instance: object, holder: object}>}
 * @private
 */
const METHOD_RECEIVERS = new WeakMap();

/**
 * The stand-in of the object a method's stand-in was read through (D1), or undefined for any other value: a call of
 * the method on that stand-in, or on a view of it, runs on the object behind it.
 * @param {*} method - The method's stand-in.
 * @returns {object|undefined} The object's stand-in.
 * @private
 */
function methodHolderOf(method) {
	if (typeof method !== "function") return undefined;
	return WeakMapMethods.get(METHOD_RECEIVERS, method)?.holder;
}

/**
 * The call a stand-in being run was handed to alone, for {@link runAsMaker} (see {@link originOf}). A
 * method read through an object's stand-in answers for that object: run on it, the object's call; run with any other
 * receiver (another object, a method of another object called on this one, the class's own method read through the
 * class), none.
 * @param {Function} standIn - The stand-in being run.
 * @param {*} receiver - Its receiver, as handed to its module.
 * @returns {object|null} The call, or null.
 * @private
 */
function callOrigin(standIn, receiver) {
	const bound = WeakMapMethods.get(METHOD_RECEIVERS, standIn);
	if (bound === undefined) return originOf(standIn);
	return receiver === bound.instance ? originOf(bound.holder) : null;
}

/**
 * The views a module is handed of a caller's plain array or object holding the module's own stand-ins (see
 * {@link inboundView}), with the caller's value behind each.
 * @type {WeakMap<object, {maker: object, original: object}>}
 * @private
 */
const INBOUND_VIEWS = new WeakMap();

/**
 * The intrinsic prototypes holding a generator's and an async generator's `next`, `return` and `throw`.
 * @type {{generator: object, asyncGenerator: object}}
 * @private
 */
const GENERATOR_PROTOTYPES = {
	generator: Objects.getPrototypeOf(function* () {}).prototype,
	asyncGenerator: Objects.getPrototypeOf(async function* () {}).prototype
};

/**
 * The engine's methods that call a callback with what an object holds in its internal slots (a `Map`'s entries, what
 * a promise settles to, the values an iterator steps through), taken before any module's code runs. Called on a
 * stand-in, their callbacks get those values handed out as the module's (see membrane).
 * @type {Set<Function>}
 * @private
 */
const SLOT_CALLBACK_METHODS = setFrom(
	filterList(
		concatLists(
			[
				PrototypeFunctions.Map.forEach,
				PrototypeFunctions.Set.forEach,
				PrototypeFunctions.Promise.then,
				PrototypeFunctions.Promise.catch,
				PrototypeFunctions.Promise.finally
			],
			typeof Iterator === "function"
				? mapList(["forEach", "some", "every", "find", "reduce", "map", "filter", "flatMap"], (name) => PrototypeFunctions.Iterator[name])
				: []
		),
		(method) => typeof method === "function"
	)
);

/**
 * The engine's own readers of what a collection and a promise hold in their internal slots, taken before any module's
 * code runs, so a module replacing them on the prototypes changes nothing they read.
 * @type {{mapEntries: Function, setValues: Function, then: Function}}
 * @private
 */
const SLOT_READERS = {
	mapEntries: PrototypeFunctions.Map.entries,
	setValues: PrototypeFunctions.Set.values,
	then: PrototypeFunctions.Promise.then
};

/**
 * Register reactions with {@link SLOT_READERS}' `then`, as one of slothlet's own reactions (see `ownReaction` in
 * helpers/promise-context).
 * @param {Promise<*>} promise - The promise.
 * @param {Function} [onFulfilled] - Fulfillment reaction.
 * @param {Function} [onRejected] - Rejection reaction.
 * @returns {Promise<*>} What `then` returns.
 * @private
 */
const slotThen = (promise, onFulfilled, onRejected) => ownReaction(SLOT_READERS.then, promise, onFulfilled, onRejected);

/**
 * A stand-in's promise, settled by the reactions, made with the `Promise` taken at load as the stand-in always was.
 * @param {Promise<*>} promise - The module's promise.
 * @param {Function} onFulfilled - Fulfillment reaction.
 * @param {Function} onRejected - Rejection reaction.
 * @returns {Promise<*>} The stand-in.
 * @private
 */
function slotDerive(promise, onFulfilled, onRejected) {
	let settle;
	let fail;
	const standIn = new Promise((resolve, reject) => {
		settle = resolve;
		fail = reject;
	});
	slotThen(
		promise,
		(value) => settle(onFulfilled(value)),
		(reason) => {
			try {
				settle(onRejected(reason));
			} catch (error) {
				fail(error);
			}
		}
	);
	return standIn;
}

/**
 * How many levels of objects a value is looked into for code before it is taken to hold code (#597): the instance's
 * `permissions.search.depth`, or the default for an instance with no `permissions` config. Read as a plain number.
 * Together with {@link searchBudget} this is the code search.
 * @param {object|null|undefined} slothlet - The instance.
 * @returns {number} The levels.
 * @private
 */
const searchDepth = (slothlet) => slothlet?.config?.permissions?.search?.depth ?? DEFAULT_SEARCH_DEPTH;

/**
 * A fresh budget of the own properties one search reads, all levels together, before the value is taken to hold code
 * (#597): the instance's `permissions.search.properties`, or the default.
 * @param {object|null|undefined} slothlet - The instance.
 * @returns {{remaining: number}} The budget.
 * @private
 */
const searchBudget = (slothlet) => ({ remaining: slothlet?.config?.permissions?.search?.properties ?? DEFAULT_SEARCH_PROPERTIES });

/**
 * Whether a value is a promise of the engine's own, with nothing of a module's on it: its prototype is the
 * intrinsic one and it has no members of its own that reading what it settles to could reach, so that read runs none
 * of a module's code. Members under symbols of no registry and none of the language's are left out: `then` reads none
 * of them, its stand-in carries none of them, and Node keeps its own there on every promise made while an
 * `AsyncLocalStorage` runs on async hooks (its async ids and stores, while `AsyncContextFrame` is off).
 * @param {object} value - An object that is not a Proxy.
 * @returns {boolean} True for such a promise.
 * @private
 */
function isPlainPromise(value) {
	if (!util.types.isPromise(value) || Reflect.getPrototypeOf(value) !== Promise.prototype) return false;
	for (let ofIndex = 0, ofList = Reflect.ownKeys(value); ofIndex < ofList.length; ofIndex++) {
		const key = ofList[ofIndex];
		if (typeof key !== "symbol" || Symbols.keyFor(key) !== undefined || SetMethods.has(WELL_KNOWN_SYMBOLS, key)) return false;
	}
	return true;
}

/**
 * Whether plain data a module hands out holds a node's own function, or a module's copy of one (see
 * {@link gateLeafCopy}), within the bounds given: plain objects and arrays are looked into, by their
 * descriptors, so nothing of the data runs. Only while the instance's permission system is on: otherwise no call is
 * refused, and the data passes as itself.
 * @param {object} slothlet - The instance.
 * @param {object} value - The data.
 * @param {number} depth - Levels still allowed, this one included.
 * @param {{remaining: number}} budget - Properties still allowed.
 * @returns {boolean} True when it holds such a function.
 * @private
 */
function dataHoldsLeafFunction(slothlet, value, depth, budget) {
	if (depth <= 0 || !slothlet?.handlers?.permissionManager?.isEnabled?.()) return false;
	try {
		if (util.types.isProxy(value)) return false;
		const prototype = Reflect.getPrototypeOf(value);
		if (prototype !== null && prototype !== Objects.prototype && prototype !== Arrays.prototype) return false;
		if (Arrays.isArray(value) && value.length > budget.remaining) return false;
		const keys = Reflect.ownKeys(value);
		budget.remaining -= keys.length;
		if (budget.remaining < 0) return false;
		for (let ofIndex = 0, ofList = keys; ofIndex < ofList.length; ofIndex++) {
			const descriptor = Reflect.getOwnPropertyDescriptor(value, ofList[ofIndex]);
			if (!descriptor || !("value" in descriptor)) continue;
			const member = descriptor.value;
			if (typeof member === "function") {
				if (util.types.isProxy(member)) continue;
				const leaf = trustedRootOwn.implWrapperOf(member, slothlet);
				if (
					(leaf && WeakSetMethods.has(trustedRootOwn.genuineWrappers, leaf) && leaf.____slothlet === slothlet) ||
					leafOfCopy(slothlet, member) !== null
				)
					return true;
				continue;
			}
			if (member !== null && typeof member === "object" && dataHoldsLeafFunction(slothlet, member, depth - 1, budget)) return true;
		}
	} catch {
		// Data that refuses to be described is handed out as it is.
	}
	return false;
}

/**
 * How many module records hold generator objects mirrored onto their stand-ins (see {@link generatorStandIn}):
 * while none do, no call looks for any to mirror.
 * @type {number}
 * @private
 */
let mirroringMakers = 0;

/**
 * Whether two property descriptors describe the same member.
 * @param {PropertyDescriptor|undefined} a - One.
 * @param {PropertyDescriptor|undefined} b - The other.
 * @returns {boolean} True when they do.
 * @private
 */
function sameDescriptor(a, b) {
	if (a === undefined || b === undefined) return a === b;
	return (
		a.enumerable === b.enumerable &&
		a.configurable === b.configurable &&
		a.writable === b.writable &&
		"value" in a === "value" in b &&
		Objects.is(a.value, b.value) &&
		a.get === b.get &&
		a.set === b.set
	);
}

/**
 * A property descriptor with what it holds converted for the other side of a mirror.
 * @param {PropertyDescriptor} descriptor - The descriptor.
 * @param {function(*): *} convert - Converts a value.
 * @returns {PropertyDescriptor} The converted descriptor.
 * @private
 */
function convertDescriptor(descriptor, convert) {
	const converted = { __proto__: null, enumerable: descriptor.enumerable, configurable: descriptor.configurable };
	if ("value" in descriptor) {
		converted.value = convert(descriptor.value);
		converted.writable = descriptor.writable;
	} else {
		converted.get = descriptor.get === undefined ? undefined : convert(descriptor.get);
		converted.set = descriptor.set === undefined ? undefined : convert(descriptor.set);
	}
	return converted;
}

/**
 * Carry what one side of a mirrored generator object changed since the two last matched over to the other side
 * (#965): a member it added, changed or deleted is added, changed or deleted there, converted for it, the members run
 * in its `Reflect.ownKeys` order, and the other side is closed to extension when it is. Nothing of either side runs:
 * a generator object is an ordinary object, so reading and defining its members runs no code.
 *
 * A member moved in the order was deleted and added again since the two last matched, so the other side still holds it
 * as it was then, configurable: it is moved by deleting and adding it again there, before its new form is defined.
 * The order is carried only when the side's own changed, so a side that changed nothing never undoes the other's.
 * @param {Map<string|symbol, {original: PropertyDescriptor, standIn: PropertyDescriptor}>} seen - Each member's
 *   descriptor on each side when they last matched.
 * @param {Array<string|symbol>} matched - The members' order when the two last matched.
 * @param {object} from - The side whose changes are carried.
 * @param {object} to - The side they are carried to.
 * @param {function(*): *} convert - Converts a value for `to`.
 * @param {"original"|"standIn"} fromSide - Which side `from` is.
 * @returns {void}
 * @private
 */
function mirrorSide(seen, matched, from, to, convert, fromSide) {
	const toSide = fromSide === "original" ? "standIn" : "original";
	for (let ofIndex = 0, ofList = mapEntriesToArray(seen); ofIndex < ofList.length; ofIndex++) {
		const key = ofList[ofIndex][0];
		if (Reflect.getOwnPropertyDescriptor(from, key) !== undefined) continue;
		Reflect.deleteProperty(to, key);
		MapMethods.delete(seen, key);
	}
	const keys = Reflect.ownKeys(from);
	const changed = [];
	for (let ofIndex = 0; ofIndex < keys.length; ofIndex++) {
		const key = keys[ofIndex];
		const descriptor = Reflect.getOwnPropertyDescriptor(from, key);
		const known = MapMethods.get(seen, key);
		if (known !== undefined && sameDescriptor(descriptor, known[fromSide])) continue;
		const converted = convertDescriptor(descriptor, convert);
		// A member new to this side is added where it can still be moved; its own form is defined once it is in place.
		if (known === undefined) Reflect.defineProperty(to, key, { __proto__: null, ...converted, configurable: true });
		listPush(changed, { key, descriptor, converted });
	}
	let reordered = keys.length !== matched.length;
	for (let ofIndex = 0; !reordered && ofIndex < keys.length; ofIndex++) reordered = keys[ofIndex] !== matched[ofIndex];
	if (reordered) {
		// The longest start of the side's order the other side already holds in that order stays; each member past it is
		// moved to the end, in order.
		const order = Reflect.ownKeys(to);
		let inPlace = 0;
		for (let ofIndex = 0; ofIndex < order.length && inPlace < keys.length; ofIndex++) if (order[ofIndex] === keys[inPlace]) inPlace++;
		for (let ofIndex = inPlace; ofIndex < keys.length; ofIndex++) {
			const key = keys[ofIndex];
			const held = Reflect.getOwnPropertyDescriptor(to, key);
			if (held === undefined || !Reflect.deleteProperty(to, key)) continue;
			Reflect.defineProperty(to, key, held);
		}
	}
	for (let ofIndex = 0; ofIndex < changed.length; ofIndex++) {
		const entry = changed[ofIndex];
		Reflect.defineProperty(to, entry.key, entry.converted);
		MapMethods.set(seen, entry.key, {
			__proto__: null,
			[fromSide]: entry.descriptor,
			[toSide]: Reflect.getOwnPropertyDescriptor(to, entry.key)
		});
	}
	if (!Objects.isExtensible(from)) Objects.preventExtensions(to);
}

/**
 * Bring a generator object and its stand-in to match (#965): what the stand-in's holders changed is carried to the
 * generator object, then what the module changed is carried to the stand-in.
 * @param {object} mirror - The mirror (see {@link generatorStandIn}).
 * @returns {void}
 * @private
 */
function reconcileMirror(mirror) {
	if (mirror.busy) return;
	mirror.busy = true;
	try {
		const { maker, owner, original, standIn, seen } = mirror;
		mirrorSide(seen, mirror.order, standIn, original, (value) => handIn(maker, value), "standIn");
		mirrorSide(seen, mirror.order, original, standIn, (value) => handOut(maker, owner, value), "original");
		mirror.order = Reflect.ownKeys(original);
	} finally {
		mirror.busy = false;
	}
}

/**
 * Bring every generator object a module made and handed out to match its stand-in (#965), as its code is about to run
 * or has run: its code sees what the stand-ins' holders changed, and they see what its code changed. Stand-ins no one
 * holds any longer are dropped.
 * @param {object} wrapper - A wrapper of the module.
 * @returns {void}
 * @private
 */
function reconcileMade(wrapper) {
	if (mirroringMakers === 0 || !wrapper?.____slothlet) return;
	const makers = WeakMapMethods.get(MAKERS, wrapper.____slothlet);
	if (!makers) return;
	const moduleID = wrapper.____slothletInternal?.moduleID;
	const maker = moduleID ? MapMethods.get(makers.byID, moduleID) : WeakMapMethods.get(makers.byWrapper, wrapper);
	const mirrors = maker?.mirrors;
	if (!mirrors) return;
	for (let ofIndex = 0; ofIndex < mirrors.length;) {
		const standIn = WeakRefMethods.deref(mirrors[ofIndex]);
		const mirror = standIn === undefined ? undefined : WeakMapMethods.get(STAND_IN_RECORDS, standIn)?.mirror;
		if (mirror === undefined) {
			listSplice(mirrors, ofIndex, 1);
			continue;
		}
		reconcileMirror(mirror);
		ofIndex++;
	}
	if (mirrors.length === 0) {
		maker.mirrors = null;
		mirroringMakers--;
	}
}

/**
 * Run a call of a module's node with the generator objects the module handed out matched to their stand-ins before
 * and after it (see {@link reconcileMade}).
 * @param {object} wrapper - The node's wrapper.
 * @param {function(*, *, *): *} run - The call's trap.
 * @param {*} a - Its first argument.
 * @param {*} b - Its second argument.
 * @param {*} c - Its third argument.
 * @returns {*} What the call returned.
 * @private
 */
function runMirrored(wrapper, run, a, b, c) {
	if (mirroringMakers === 0) return run(a, b, c);
	reconcileMade(wrapper);
	try {
		return run(a, b, c);
	} finally {
		reconcileMade(wrapper);
	}
}

/**
 * The stand-in of a generator or async generator object a module made (#597): a generator of the same kind with the
 * same prototype — so its steps are the intrinsic `next`, `return` and `throw` — delegating each step to the
 * original, run as the module.
 *
 * The generator object's own members are the stand-in's, each the same kind of member with the same attributes, in the
 * same order, and the stand-in is closed to extension, sealed or frozen exactly when the generator object is (#965).
 * The two are separate objects, so they are matched whenever the module's code runs: before and after each step, each
 * call of the module's nodes and each run of code it handed out (an accessor of the generator object among them), and
 * as an async step or call settles. What the stand-in's holders changed is carried to the generator object first, then
 * what the module changed is carried to the stand-in.
 * @param {object} maker - The module's record.
 * @param {object} owner - The wrapper it runs as.
 * @param {object} original - The generator object.
 * @returns {object} The stand-in, the same one for the same generator and module every time.
 * @private
 */
function generatorStandIn(maker, owner, original) {
	const existing = WeakMapMethods.get(maker.made, original);
	if (existing) {
		const mirror = WeakMapMethods.get(STAND_IN_RECORDS, existing)?.mirror;
		if (mirror) reconcileMirror(mirror);
		return existing;
	}
	const isAsync = FunctionMethods.call(PrototypeFunctions.Object.isPrototypeOf, GENERATOR_PROTOTYPES.asyncGenerator, original);
	let mirror = null;
	// A step's result is no one's value (R3-D17): the step runs as the module and the value in it is handed out as the
	// module's, while the `{ value, done }` around it is a plain result, as the engine makes one (#758). An async step's
	// promise settles to such a result. The step runs as the module, so the two are matched around it; an async
	// generator's code runs on until its step settles, so they are matched again then.
	const step = (name) => (value) => {
		const box = { step: false, done: false };
		const take = (result) => {
			box.step = isStepResult(result);
			if (!box.step) return result;
			box.done = result.done;
			return result.value;
		};
		const handed = runAsMaker(
			owner,
			(input) => {
				// The step is read off the value, as the raw value is stepped. A real generator answers the engine's own step; a value
				// the platform took for one on its prototypes alone (the browser has no brand check) answers as it would unwrapped,
				// so a step the engine refuses on it throws the engine's own error, not another.
				const result = Reflect.apply(original[name], original, [input]);
				return isAsync ? ownDerive(result, take, undefined, slotThen) : take(result);
			},
			undefined,
			[handIn(maker, value)]
		);
		const wrap = (given) => {
			if (mirror) reconcileMirror(mirror);
			return box.step ? { value: given, done: box.done } : given;
		};
		return isAsync ? ownDerive(handed, wrap, undefined, slotThen) : wrap(handed);
	};
	const driver = { next: step("next"), return: step("return"), throw: step("throw") };
	driver[isAsync ? Symbol.asyncIterator : Symbol.iterator] = () => driver;
	const standIn = isAsync
		? (async function* () {
				return yield* driver;
			})()
		: (function* () {
				return yield* driver;
			})();
	Reflect.setPrototypeOf(standIn, Reflect.getPrototypeOf(original));
	WeakMapMethods.set(maker.made, original, standIn);
	mirror = { maker, owner, original, standIn, seen: new Map(), order: [], busy: false };
	WeakMapMethods.set(STAND_IN_RECORDS, standIn, { maker, owner, original, mirror });
	reconcileMirror(mirror);
	// A frozen generator object never changes again, and neither does its stand-in.
	if (!Objects.isFrozen(original)) {
		if (!maker.mirrors) {
			maker.mirrors = [];
			mirroringMakers++;
		}
		listPush(maker.mirrors, new WeakRef(standIn));
	}
	return standIn;
}

/**
 * The stand-in of a promise a module made (#597): a promise settling as it does, with what it settles to — a value or
 * a rejection — handed out as the module's (see {@link handOut}). A promise of a module's own class, or with
 * members of its own, is the module's code and is handed out as any other object is.
 * @param {object} maker - The module's record.
 * @param {object} owner - The wrapper it runs as.
 * @param {Promise} original - The promise.
 * @returns {Promise} The stand-in, the same one for the same promise and module every time.
 * @private
 */
function promiseStandIn(maker, owner, original) {
	const existing = WeakMapMethods.get(maker.made, original);
	if (existing) return existing;
	// Slothlet's own reaction, so the stand-in counts as handled whenever the module's promise does (#745).
	const standIn = ownDerive(
		original,
		(value) => {
			reconcileMade(owner);
			return handOut(maker, owner, value);
		},
		(reason) => {
			reconcileMade(owner);
			throw handOut(maker, owner, reason);
		},
		(source, onFulfilled, onRejected) => slotDerive(source, onFulfilled, onRejected)
	);
	WeakMapMethods.set(maker.made, original, standIn);
	WeakMapMethods.set(STAND_IN_RECORDS, standIn, { maker, owner, original });
	return standIn;
}

/**
 * Where the stand-ins a leaf makes of functions another leaf of its module handed out first are kept (#726), or null
 * when the stand-in already made is the one to hand out: the value is not a plain function, the same leaf made it, it
 * is a leaf's own function (which runs as that leaf whoever hands it out), it was not made as a stand-in, or it is
 * written in a leaf's file (its frames name its definer when it runs, so one stand-in serves every leaf, and a class
 * or closure two leaves return stays one value). What is left is code the stack cannot place on a leaf, a helper
 * file's own function above all: each leaf handing it out gets a stand-in recording that leaf.
 * @param {object} maker - The module's record.
 * @param {object} owner - The wrapper handing the value out.
 * @param {*} value - The value.
 * @param {object} made - The stand-in the module made of it first.
 * @returns {WeakMap<object, object>|null} The leaf's own stand-ins by original, or null.
 * @private
 */
function ownStandIns(maker, owner, value, made) {
	if (typeof value !== "function" || util.types.isProxy(value) || trustedRootOwn.hasImplWrapper(value, owner?.____slothlet)) return null;
	const record = WeakMapMethods.get(STAND_IN_RECORDS, made);
	if (!record || record.maker !== maker || record.original !== value || record.owner === owner) return null;
	if (isLeafFileFunction(value, [record.owner, owner])) return null;
	maker.madeBy ??= new WeakMap();
	let own = WeakMapMethods.get(maker.madeBy, owner);
	if (!own) WeakMapMethods.set(maker.madeBy, owner, (own = new WeakMap()));
	return own;
}

/**
 * {@link handOut} for an object or function, without noting where its stand-in goes.
 * @param {object} maker - The module's record.
 * @param {object} owner - The wrapper a new stand-in runs as.
 * @param {object|Function} value - The value.
 * @returns {*} What is handed out.
 * @private
 */
function handOutValue(maker, owner, value) {
	const inbound = WeakMapMethods.get(INBOUND_VIEWS, value);
	if (inbound) return inbound.original;
	// A crossing view the module was handed is another module's value: handed on as it is, decided for whoever it
	// reaches.
	if (WeakMapMethods.has(CROSSINGS, value)) return value;
	// A view handed out for a holder not known yet is slothlet's, decided for the holder it reaches (#667).
	const handedRecord = WeakMapMethods.get(SELF_MEMBER_VIEWS, value);
	if (handedRecord?.reader === SEALED_SHELL_READER || handedRecord?.reader === PROTOTYPE_HANDLE_READER) return value;
	// A prototype of a module's class, however the module holds it, is handed out for a holder not known yet: a view
	// deciding each write when it is made, which a holder reading it through `self` gets as reading it would (#667).
	const prototype = typeof value === "object" ? prototypeHandedTo(value, SEALED_SHELL_READER, owner.____slothlet) : value;
	if (prototype !== value) return prototype;
	if (
		isSlothletValue(value) ||
		WeakSetMethods.has(INTRINSICS, engineOf(value)) ||
		isSharedValue(value) ||
		WeakSetMethods.has(maker.handedIn, value)
	)
		return value;
	// A prototype of a class the module exports is handed out as it is (#597).
	if (WeakSetMethods.has(maker.exposed, value)) return value;
	// A class instance a method got as its receiver stands for its node (#625): it comes back as it is, so a view
	// hands it to the reader as the node, whose own write rule holds.
	if (WeakMapMethods.has(SELF_INSTANCE_NODES, value)) return value;
	const made = WeakMapMethods.get(maker.made, value);
	// A function a leaf hands out records that leaf (#726): when another leaf of the module hands the same function out,
	// it gets a stand-in of its own, so code the stack cannot place on a leaf (a helper file's own function) runs as
	// the leaf that handed it out, each time.
	const own = made ? ownStandIns(maker, owner, value, made) : null;
	if (made && !own) return made;
	try {
		if (own) {
			const mine = WeakMapMethods.get(own, value);
			if (mine) return mine;
			if (util.types.isGeneratorFunction(value) || util.types.isAsyncFunction(value)) return kindStandIn(maker, owner, value, own);
			return membrane(maker, owner, value, false, own);
		}
		if (util.types.isProxy(value)) return isModuleProxy(value) ? membrane(maker, owner, value) : value;
		if (typeof value === "function") {
			// The live runtime's `then` over the engine's is the engine's, as a built-in is.
			if (isFrameworkInternal(value) || isBuiltinFunction(value) || engineThenOf(value)) return value;
			// A leaf's own function is its module's and runs as that leaf, whichever module handed it out.
			const leaf = trustedRootOwn.implWrapperOf(value, owner.____slothlet);
			// Handed out as it is, it is that leaf's node: running it is a call of the node, which whoever runs it has
			// to be allowed, and it runs with the leaf's rights, as it does when the node is read from `self` (#726).
			// The node's rules decide its function however it is reached: a module that imports the leaf's file itself
			// holds a copy of the function, whose stand-in below is checked as a call of the node each time it runs (see
			// gateLeafCopy).
			const node =
				leaf && WeakSetMethods.has(trustedRootOwn.genuineWrappers, leaf) && leaf.____slothlet === owner.____slothlet
					? leaf.____slothletInternal.proxy
					: null;
			if (node && typeof node === "function") return node;
			const leafMaker = leaf ? makerOf(leaf) : maker;
			if (leafMaker !== maker && WeakMapMethods.has(leafMaker.made, value)) return WeakMapMethods.get(leafMaker.made, value);
			if (util.types.isGeneratorFunction(value) || util.types.isAsyncFunction(value)) return kindStandIn(leafMaker, leaf ?? owner, value);
			return membrane(leafMaker, leaf ?? owner, value);
		}
		if (util.types.isGeneratorObject(value)) return generatorStandIn(maker, owner, value);
		if (isPlainPromise(value)) return promiseStandIn(maker, owner, value);
		// Only a value that is itself code is a stand-in: data — plain objects and arrays, the language's and Node's own
		// objects — passes as itself however deep it nests, unsearched, and code nested in it is told by its frames when
		// it runs (#726).
		if (owner.____slothlet?.config?.permissions?.caller?.provenance !== false) {
			if (!isCodeObject(value)) {
				// Data holding a node's own function, or a module's copy of it, is handed out as a view, so a call of the
				// function read from it is the node's call (see gateLeafCopy) and not a call of the bare function.
				if (!dataHoldsLeafFunction(owner.____slothlet, value, searchDepth(owner.____slothlet), searchBudget(owner.____slothlet)))
					return value;
			}
			return membrane(maker, owner, value);
		}
		// With `provenance` off no frames are read, so nothing would tell code nested in data from its caller's: the
		// value is searched instead, as far as the code search reaches, and one holding code is handed out as the module's.
		if (!holdsCode(value, searchDepth(owner.____slothlet), searchBudget(owner.____slothlet))) return value;
		return membrane(maker, owner, value);
	} catch {
		// A value that refuses to be described is handed out as it is.
		return value;
	}
}

/**
 * What a module's code hands out, as whoever receives it gets it (#597): code the module made — a function, a
 * Proxy, a generator, and any object holding code — comes as a stand-in that runs it as the module (see
 * {@link runAsMaker}); a value handed to the module from outside, plain data, the language's own objects and
 * slothlet's own values come as they are. The same value from the same module is the same stand-in every time.
 * Nothing of the value runs to decide.
 * @param {object} maker - The module's record (see {@link makerOf}).
 * @param {object} owner - The wrapper a new stand-in runs as.
 * @param {*} value - The value.
 * @returns {*} What is handed out.
 * @private
 */
function handOut(maker, owner, value) {
	if (value === null || (typeof value !== "object" && typeof value !== "function")) return value;
	noteMoved(value);
	const handed = handOutValue(maker, owner, value);
	if (handed !== value) noteMoved(handed);
	return handed;
}

/**
 * Whether an instance a module constructs through a node is handed out as the node's module's, under `"fast"` as under
 * `"precise"`: its `constructor` is the node's function, whose members the rules could refuse the module a read of
 * (see {@link constructorReadMayRefuse}), so the instance has to hand back the node, not the function. The host
 * constructing, and a module no read beneath the node could be refused to, get the instance itself.
 * @param {object} wrapper - The node's wrapper.
 * @returns {boolean} True when the instance is handed out as the module's.
 * @private
 */
/**
 * Whether an object's prototype chain holds a `constructor` that is a function an api node stands for whose members
 * the rules could refuse `reader` a read of (see {@link constructorReadMayRefuse}). Found by descriptors alone.
 * @param {object} slothlet - The instance.
 * @param {object|null} reader - The module the object reaches.
 * @param {object} value - The object.
 * @returns {boolean} True when a read could be refused.
 * @private
 */
function instanceReadMayRefuse(slothlet, reader, value) {
	if (!reader?.____slothletInternal) return false;
	const readerPath = String(reader.____slothletInternal.apiPath ?? "");
	for (let link = Reflect.getPrototypeOf(value), depth = 0; link !== null && depth < 64; depth++) {
		// A Proxy on the chain runs code of its own to answer: what lies beyond it cannot be told without running it.
		if (util.types.isProxy(link)) return false;
		if (constructorReadMayRefuse(slothlet, readerPath, link)) return true;
		link = Reflect.getPrototypeOf(link);
	}
	return false;
}

/**
 * {@link attributeResult} once the receiver is set.
 * @param {object} owner - The wrapper whose call returned the value.
 * @param {object|Function} value - What the call returned.
 * @param {boolean} callerIsHost - Whether the host made the call.
 * @param {object|null} caller - The wrapper of the module that made the call, when one did.
 * @returns {*} What the caller gets.
 * @private
 */
function attributeResultTo(owner, value, callerIsHost, caller) {
	if (callerIsHost && typeof value === "object") {
		const behind = behindMemberView(value);
		if (knownPrototype(owner.____slothlet, behind) !== undefined) return behind;
	}
	const toModule = !callerIsHost && Boolean(caller?.____slothletInternal);
	// A run's view of an instance reaches the caller as the run's view of what the object itself reaches it as.
	if (WeakMapMethods.has(RUN_INSTANCE_VIEWS, value))
		return runInstanceTo(value, (made) => attributeResultTo(owner, made, callerIsHost, caller));
	// A crossing view the module was handed and hands back stands for another module's value: the host gets that value,
	// a module gets it as the guard decides for it.
	if (WeakMapMethods.has(CROSSINGS, value)) return toModule ? crossTo(value, caller, owner.____slothlet, owner) : uncross(value);
	let handed = value;
	if (!handsOutAsModule(owner)) {
		if (!permissionsOn(owner)) return value;
		// `"fast"` wraps nothing it hands out, but a node's own Proxy export handed back is still that node's member, run
		// as a call of the node, as under `"precise"` (#726).
		if (util.types.isProxy(value)) handed = WeakMapMethods.get(makerOf(owner).made, value) ?? value;
		// An instance whose `constructor` is a function an api node stands for, whose members the rules could refuse the
		// module it reaches, is the module's, as under `"precise"`: its `constructor` is then that node.
		else if (toModule && typeof value === "object" && instanceReadMayRefuse(owner.____slothlet, caller, value))
			handed = handOut(makerOf(owner), owner, value);
		// Under `"fast"` no stand-in records which module handed a function out (#1606), and the unread getters of that
		// module decide what a caller the rules may refuse is handed it as: the hand-out is recorded itself, the last
		// one for a function standing.
		else if (toModule && typeof value === "function" && !isShared(value)) noteModuleHanded(value, owner);
	} else handed = handOut(makerOf(owner), owner, value);
	// What a module's call hands another module, a stand-in of its code included, reaches it through the class prototype
	// guard.
	if (toModule) return crossTo(handed, caller, owner.____slothlet, owner);
	// The host holds it as it is; where it came from is kept for when the host hands it on.
	if (permissionsOn(owner) && !hostHandedHas(handed) && !isShared(handed)) {
		WeakMapMethods.set(HOST_HANDED, handed, new WeakRef(owner));
		// The value a stand-in stands for is what the module itself holds once the host hands the stand-in back to it.
		if (handed !== value && !hostHandedHas(value) && !isShared(value)) WeakMapMethods.set(HOST_HANDED, value, new WeakRef(owner));
	}
	return handed;
}

/**
 * The arguments each call was handed as its caller handed them, by the list the call's code receives (#1026): before
 * the class prototype guard and the hand-in turn them into what the callee holds. A list made later (a hook's) has no
 * entry, and nothing of it counts as the caller's.
 * @type {WeakMap<object, ArrayLike<*>>}
 * @private
 */
const HANDED_ARGUMENTS = new WeakMap();

/**
 * Record the arguments a call was handed as its caller handed them (see {@link HANDED_ARGUMENTS}).
 * @param {ArrayLike<*>} args - The list the call's code receives.
 * @param {ArrayLike<*>} asHanded - The list as the caller handed it.
 * @returns {void}
 * @private
 */
function noteHandedArguments(args, asHanded) {
	if (args !== null && typeof args === "object") WeakMapMethods.set(HANDED_ARGUMENTS, args, asHanded);
}

/**
 * The arguments a call was handed as its caller handed them (see {@link HANDED_ARGUMENTS}), or null.
 * @param {*} args - The list the call's code receives.
 * @returns {ArrayLike<*>|null} The list as handed, or null when none was recorded.
 * @private
 */
function handedArgumentsOf(args) {
	return args !== null && typeof args === "object" ? (WeakMapMethods.get(HANDED_ARGUMENTS, args) ?? null) : null;
}

/**
 * The form of a result its caller handed the call, if it handed one (#1026): the result itself, or the value behind
 * it (behind a crossing view, an inbound view or a stand-in, as far as they go), the first of these the caller holds.
 * @param {WeakSet<object>} held - What the caller handed the call (see `callerHeldCode`).
 * @param {object|Function} value - The result.
 * @returns {object|Function|undefined} That form, or undefined when the caller handed none of them.
 * @private
 */
function heldForm(held, value) {
	// A run's view of an instance stands for the object as each reader holds it: the caller's own view of it is the one
	// it handed.
	const family = WeakMapMethods.get(RUN_INSTANCE_VIEWS, value)?.family;
	if (family !== undefined) {
		for (let index = 0; index < family.length; index++) if (WeakSetMethods.has(held, family[index])) return family[index];
	}
	let current = value;
	for (let depth = 0; depth < 4; depth++) {
		if (WeakSetMethods.has(held, current)) return current;
		const viewed = viewedForm(held, current);
		if (viewed !== undefined) return viewed;
		if (isRawRunView(current)) {
			const raw = rawBehind(current);
			const viewedRaw = viewedForm(held, raw);
			if (viewedRaw !== undefined) return viewedRaw;
		}
		const behind =
			WeakMapMethods.get(CROSSINGS, current)?.original ??
			WeakMapMethods.get(INBOUND_VIEWS, current)?.original ??
			WeakMapMethods.get(STAND_IN_RECORDS, current)?.original;
		if (behind === undefined || behind === current) return undefined;
		current = behind;
	}
	return undefined;
}

/**
 * For a value a view of an instance was turned into on its way to the module owning the instance's class (see
 * {@link classOwnerInstance}), the views it was handed as: a result that is that value is the view again for the caller
 * that handed it (#1122).
 * @type {WeakMap<object, Array<object>>}
 * @private
 */
const VIEWED_FORMS = new WeakMap();

/**
 * Record that `view` was handed on as `value` (see {@link VIEWED_FORMS}).
 * @param {object} value - What the view was turned into.
 * @param {object} view - The view.
 * @returns {void}
 * @private
 */
function noteViewedForm(value, view) {
	let forms = WeakMapMethods.get(VIEWED_FORMS, value);
	if (forms === undefined) WeakMapMethods.set(VIEWED_FORMS, value, (forms = []));
	if (!ArrayMethods.includes(forms, view)) listPush(forms, view);
}

/**
 * The view among those `value` was handed as (see {@link VIEWED_FORMS}) that the caller handed the call, if any.
 * @param {WeakSet<object>} held - What the caller handed the call.
 * @param {object} value - A form of the result.
 * @returns {object|undefined} The view, or undefined.
 * @private
 */
function viewedForm(held, value) {
	const forms = WeakMapMethods.get(VIEWED_FORMS, value);
	if (forms === undefined) return undefined;
	for (let index = 0; index < forms.length; index++) {
		const form = forms[index];
		if (!WeakSetMethods.has(held, form)) continue;
		WeakSetMethods.add(CALLER_VIEWS, form);
		return form;
	}
	return undefined;
}

/**
 * The views handed back to a caller as the view it handed the call (see {@link viewedForm}): already the caller's, and
 * handed on as they are.
 * @type {WeakSet<object>}
 * @private
 */
const CALLER_VIEWS = new WeakSet();

/**
 * Whether a value is a view handed back to its caller as the view it handed the call (see {@link CALLER_VIEWS}).
 * @param {*} value - The value.
 * @returns {boolean} True for such a view.
 * @private
 */
function isCallerView(value) {
	return value !== null && typeof value === "object" && WeakSetMethods.has(CALLER_VIEWS, value);
}

/**
 * Whether the class an object is an instance of (its prototype's own `constructor`, found by descriptors) is fronted
 * by a node of the module `wrapper` belongs to.
 * @param {object} slothlet - The instance.
 * @param {object} value - The object, not a Proxy.
 * @param {object} wrapper - A wrapper of the module.
 * @returns {boolean} True when the module owns the class.
 * @private
 */
function ownsClassOf(slothlet, value, wrapper) {
	const prototype = Reflect.getPrototypeOf(value);
	if (prototype === null || prototype === Objects.prototype || util.types.isProxy(prototype)) return false;
	const constructor = Reflect.getOwnPropertyDescriptor(prototype, "constructor")?.value;
	if (typeof constructor !== "function" || Reflect.getOwnPropertyDescriptor(constructor, "prototype")?.value !== prototype) return false;
	const node = frontingNode(slothlet, constructor);
	const classWrapper = node === undefined ? null : resolveWrapper(node);
	return classWrapper !== null && asOneModule(slothlet, classWrapper, wrapper);
}

/**
 * What a module is handed for a view `self` gave its caller of an instance kept at an api path, when the module owns the
 * instance's class (#1122): the instance as the caller holds it (a stand-in, a crossing view of one, or the object), so
 * the class's own file gets the instance itself, as it does an instance handed over without being kept on a node. For
 * a view of a node holding the instance as its value, the instance, which stands for its node when it comes back (#625),
 * the node saved first for the runs open, as a method running on the instance has it. For a run's view of such a node,
 * the run's view of the instance (the instance itself for a class declaring `#private` names). Null for any other
 * value, and for a module that does not own the class: the view is handed on as it is, decided as any value crossing
 * between modules is.
 * @param {object} slothlet - The instance.
 * @param {*} value - The value handed over.
 * @param {object} wrapper - The wrapper of the module it is handed to.
 * @returns {object|null} The instance as the caller holds it, or null.
 * @private
 */
function classOwnerInstance(slothlet, value, wrapper) {
	if (value === null || (typeof value !== "object" && typeof value !== "function")) return null;
	// A run's view of a node holding the instance: the run's view of the instance, which reads it as the run does and
	// keeps what is written through it in the run, or the instance itself for a class declaring `#private` names, whose
	// methods run on the instance.
	const runNode = runViewNode(value);
	if (runNode !== null) {
		const impl = resolveWrapper(runNode)?.____slothletInternal?.impl;
		if (impl === null || typeof impl !== "object" || util.types.isProxy(impl) || Arrays.isArray(impl)) return null;
		if (!ownsClassOf(slothlet, impl, wrapper)) return null;
		const snap = runningRecord(slothlet)?.snap ?? null;
		return snap === null || snap.closed || declaresPrivate(impl) ? impl : viewOf(snap, impl);
	}
	if (WeakMapMethods.has(SELF_VIEW_NODES, value)) {
		const nodeWrapper = resolveWrapper(value);
		const internal = nodeWrapper?.____slothletInternal;
		const impl = internal?.impl;
		if (!internal || internal.invalid || impl === null || typeof impl !== "object" || util.types.isProxy(impl) || Arrays.isArray(impl))
			return null;
		// A node of a run's tree holding members the run gave it over its value stays the node (see runTreeHolds).
		if (internal.runHeldKeys !== undefined || internal.runHiddenKeys !== undefined) return null;
		if (!ownsClassOf(slothlet, impl, wrapper)) return null;
		if (anyRunOpen()) snapshotBarrier(nodeWrapper);
		WeakMapMethods.set(SELF_INSTANCE_NODES, impl, unwrapSelfView(value));
		return impl;
	}
	if (typeof value !== "object") return null;
	const record = WeakMapMethods.get(SELF_MEMBER_VIEWS, value);
	if (record === undefined || record.reader === SEALED_SHELL_READER || record.reader === PROTOTYPE_HANDLE_READER) return null;
	const held = record.value;
	if (held === null || typeof held !== "object") return null;
	const behind = WeakMapMethods.get(CROSSINGS, held)?.original ?? held;
	const standIn = WeakMapMethods.get(STAND_IN_RECORDS, behind);
	if (standIn !== undefined) return asOneModule(slothlet, standIn.owner, wrapper) ? held : null;
	if (util.types.isProxy(behind) || !ownsClassOf(slothlet, behind, wrapper)) return null;
	return held;
}

/**
 * What a module's call hands its caller (#597): see {@link handOut}. A prototype of a module's class returned
 * to the host is the object itself, as the host reading it gets it (#667): the call's caller receives the value, and
 * here it is known.
 * @param {object} owner - The wrapper whose call returned the value.
 * @param {*} value - What the call returned.
 * @param {boolean} [callerIsHost=false] - Whether the host made the call.
 * @param {object|null} [caller=null] - The wrapper of the module that made the call, when one did.
 * @param {object|null} [receiver=null] - The call whose own code receives the value, when that call was handed code
 *   (see `ownReceiver`): a function stand-in made for it here is recorded as handed to that call alone.
 * @param {WeakSet<object>|null} [held=null] - The code a module caller handed the call, as it holds it (see
 *   `callerHeldCode`).
 * @returns {*} What the caller gets.
 * @private
 */
function attributeResult(owner, value, callerIsHost = false, caller = null, receiver = null, held = null) {
	// An async call's code has run on until now: the generator objects its module handed out are matched again (#965).
	reconcileMade(owner);
	if (value === null || (typeof value !== "object" && typeof value !== "function")) return value;
	if (!owner?.____slothlet?.instanceID || !owner.____slothlet.contextManager?.runInContext) return value;
	// What a module handed the call and gets back is its value as it handed it, as in plain JavaScript (#1026): the
	// caller already holds it, so handing it back grants nothing. Decided before any stand-in is made of it.
	if (held !== null && !callerIsHost && caller?.____slothletInternal) {
		const own = heldForm(held, value);
		if (own !== undefined) {
			// Recorded as the caller's, as a value it hands over at the top level is, so the view it reads the result
			// through hands it over as itself too.
			recordOrigin(own, caller);
			return own;
		}
	}
	// A class instance the module's node itself fronts, handed back by its own code as its receiver (#625): the node,
	// whose own rules decide every access through it, as the read of it answers (#1448). Decided before any stand-in
	// is made of it, as the caller-held return above is.
	const echoed = typeof owner?.___instanceEchoNode === "function" ? owner.___instanceEchoNode(value, callerIsHost) : undefined;
	if (echoed !== undefined) return echoed;
	const previous = handOutReceiver;
	handOutReceiver = !callerIsHost && caller?.____slothletInternal ? receiver : null;
	try {
		noteMoved(value);
		return attributeResultTo(owner, value, callerIsHost, caller);
	} finally {
		handOutReceiver = previous;
	}
}

/**
 * What a module is handed for a node's own function, or a module's copy of one (see {@link gateLeafCopy}),
 * another module passes it: the node, for the node's own function (as handing it out gives, #726), and for a copy a
 * stand-in checked as a call of the node each time it runs. Null when the function is neither, belongs to the
 * receiving module itself, or the permission system is off or disabled: the function is then handed in as it is.
 * @param {object} maker - The receiving module's record.
 * @param {object} owner - The wrapper of the module's leaf it is handed to.
 * @param {Function} value - The function.
 * @returns {Function|null} What the module gets, or null.
 * @private
 */
function leafFunctionHandedIn(maker, owner, value) {
	const slothlet = owner?.____slothlet ?? maker?.owner?.____slothlet;
	if (!slothlet?.handlers?.permissionManager?.isEnabled?.() || util.types.isProxy(value)) return null;
	const leaf = trustedRootOwn.implWrapperOf(value, slothlet);
	if (leaf !== undefined) {
		if (!WeakSetMethods.has(trustedRootOwn.genuineWrappers, leaf) || leaf.____slothlet !== slothlet || makerOf(leaf) === maker) return null;
		const node = leaf.____slothletInternal.proxy;
		return typeof node === "function" ? node : null;
	}
	const node = leafOfCopy(slothlet, value);
	if (node === null) return null;
	const nodeMaker = makerOf(node);
	if (nodeMaker === maker) return null;
	if (util.types.isGeneratorFunction(value) || util.types.isAsyncFunction(value)) return kindStandIn(nodeMaker, node, value);
	return membrane(nodeMaker, node, value);
}

/**
 * What a module is handed (#597): a stand-in of its own value comes back as the value itself, as in plain
 * JavaScript; a caller's plain array or object holding such stand-ins comes as a view showing them as the module's
 * values (see {@link inboundView}); anything else as it is, recorded as handed to the module, so the module
 * handing it back hands back the very value.
 * @param {object} maker - The module's record.
 * @param {*} value - The value.
 * @param {object} [owner] - The wrapper of the module's leaf it is handed to.
 * @returns {*} What the module gets.
 * @private
 */
function handIn(maker, value, owner = maker.owner) {
	if (value === null || (typeof value !== "object" && typeof value !== "function")) return value;
	// A run's view of an instance reaches the module as the run's view of what the object itself reaches it as.
	if (WeakMapMethods.has(RUN_INSTANCE_VIEWS, value)) return runInstanceTo(value, (made) => handIn(maker, made, owner));
	// A crossing view handed in stands for a value: this module's own comes back as itself, another module's stays a
	// view, decided for this module.
	const crossing = WeakMapMethods.get(CROSSINGS, value);
	if (crossing) {
		const behind = crossing.original;
		const own = WeakMapMethods.get(STAND_IN_RECORDS, behind) ?? WeakMapMethods.get(INBOUND_VIEWS, behind);
		if (own?.maker === maker) return runHeldOriginal(own);
		if (WeakMapMethods.has(maker.made, behind)) return behind;
		noteMoved(value);
		return crossTo(value, owner, crossing.slothlet, crossing.from);
	}
	const record = WeakMapMethods.get(STAND_IN_RECORDS, value) ?? WeakMapMethods.get(INBOUND_VIEWS, value);
	// Back with the module that made it (a method's receiver, say), a stand-in is its value again: it went nowhere new.
	// One a run's tree handed out is the run's view of it, unless its class declares `#private` names (#1122).
	if (record?.maker === maker) return runHeldOriginal(record);
	noteMoved(value);
	if (record) return value;
	if (isSlothletValue(value) || WeakSetMethods.has(INTRINSICS, engineOf(value))) return value;
	if (WeakMapMethods.has(maker.made, value)) return value;
	// A node's own function, or a module's copy of it, reaches another module as a call of the node.
	if (typeof value === "function") {
		const asNode = leafFunctionHandedIn(maker, owner, value);
		if (asNode !== null) return asNode;
	}
	// A prototype of a module's, or plain data holding one, reaches this one as reading it would (#667).
	const carried = carryTo(value, owner, owner?.____slothlet ?? null);
	if (carried !== value) return carried;
	WeakSetMethods.add(maker.handedIn, value);
	return inboundView(maker, value, owner);
}

/**
 * Hand a list of arguments to a module (see {@link handIn}).
 * @param {object} maker - The module's record.
 * @param {ArrayLike<*>} args - The arguments.
 * @param {object} [owner] - The wrapper of the module's leaf they are handed to.
 * @returns {Array<*>|ArrayLike<*>} The arguments, the same list when nothing changed.
 * @private
 */
function handInAll(maker, args, owner = maker.owner) {
	let result = args;
	const count = args?.length ?? 0;
	for (let index = 0; index < count; index++) {
		const value = args[index];
		const handed = handIn(maker, value, owner);
		if (handed === value) continue;
		if (result === args) result = copyList(args);
		result[index] = handed;
	}
	return result;
}

/**
 * The views made of each module's inbound values, so the same value is the same view.
 * @type {WeakMap<object, WeakMap<object, object>>}
 * @private
 */
const INBOUND_BY_MAKER = new WeakMap();

/**
 * Whether a caller's plain array or object holds a stand-in of the module's own, within the code search ({@link searchDepth}).
 * @param {object} maker - The module's record.
 * @param {object} value - The value.
 * @param {number} depth - Levels still allowed.
 * @param {{remaining: number}} budget - Properties still allowed.
 * @returns {boolean} True when it does.
 * @private
 */
function holdsOwnStandIn(maker, value, depth, budget) {
	if (depth <= 0 || util.types.isProxy(value)) return false;
	const prototype = Reflect.getPrototypeOf(value);
	if (prototype !== Objects.prototype && prototype !== Arrays.prototype && prototype !== null) return false;
	if (Arrays.isArray(value) && value.length > budget.remaining) return false;
	const keys = Reflect.ownKeys(value);
	budget.remaining -= keys.length;
	if (budget.remaining < 0) return false;
	for (let ofIndex = 0, ofList = keys; ofIndex < ofList.length; ofIndex++) {
		const key = ofList[ofIndex];
		const member = Reflect.getOwnPropertyDescriptor(value, key)?.value;
		if (member === null || (typeof member !== "object" && typeof member !== "function")) continue;
		if (WeakMapMethods.get(STAND_IN_RECORDS, member)?.maker === maker) return true;
		if (typeof member === "object" && holdsOwnStandIn(maker, member, depth - 1, budget)) return true;
	}
	return false;
}

/**
 * A caller's plain array or object handed to a module, as the module sees it (#597): when it holds a stand-in of the
 * module's own value, a view of it reading each such stand-in as the value itself (`list.includes(own)`), and
 * writing what the module puts in it as the module hands it out. Anything else is the value itself. A member the
 * value holds fixed is read as it is.
 * @param {object} maker - The module's record.
 * @param {object|Function} value - The value.
 * @param {object} [owner] - The wrapper of the module's leaf it is handed to.
 * @returns {object|Function} What the module gets.
 * @private
 */
function inboundView(maker, value, owner = maker.owner) {
	if (typeof value !== "object") return value;
	let views = WeakMapMethods.get(INBOUND_BY_MAKER, maker);
	const existing = views == null ? undefined : WeakMapMethods.get(views, value);
	if (existing) return existing;
	try {
		if (!holdsOwnStandIn(maker, value, searchDepth(owner?.____slothlet), searchBudget(owner?.____slothlet))) return value;
	} catch {
		return value;
	}
	const fixed = (target, prop) => Reflect.getOwnPropertyDescriptor(target, prop)?.configurable === false;
	const inward = (target, prop, member) => (fixed(target, prop) ? member : handIn(maker, member));
	const view = new NativeProxy(value, {
		get: (target, prop, receiver) => inward(target, prop, Reflect.get(target, prop, receiver === view ? target : receiver)),
		set: (target, prop, next, receiver) =>
			Reflect.set(target, prop, handOut(maker, runningLeafOf(maker, owner), next), receiver === view ? target : receiver),
		getOwnPropertyDescriptor: (target, prop) => {
			const descriptor = Reflect.getOwnPropertyDescriptor(target, prop);
			if (!descriptor || !("value" in descriptor) || !descriptor.configurable) return descriptor;
			return { __proto__: null, ...descriptor, value: handIn(maker, descriptor.value) };
		},
		defineProperty: (target, prop, descriptor) =>
			// A name with the framework's prefix is absorbed as the node's own definition absorbs it (see absorbsFrameworkName).
			absorbsFrameworkName(target, prop, descriptor) ??
			Reflect.defineProperty(
				target,
				prop,
				"value" in descriptor
					? { __proto__: null, ...descriptor, value: handOut(maker, runningLeafOf(maker, owner), descriptor.value) }
					: descriptor
			)
	});
	if (!views) WeakMapMethods.set(INBOUND_BY_MAKER, maker, (views = new WeakMap()));
	WeakMapMethods.set(views, value, view);
	WeakMapMethods.set(INBOUND_VIEWS, view, { maker, original: value });
	return view;
}

/**
 * Functions standing in for an original's `toString`, so a stand-in's source reads as its original's.
 * @type {WeakMap<object, Function>}
 * @private
 */
const SOURCES = new WeakMap();

/**
 * The value behind a stand-in, as the module that made it gets it back: the value itself, or, for a stand-in a run's
 * tree handed out (see {@link runProxyView}) while that run is open, the run's view of it, unless its class declares
 * `#private` names, whose methods run on the object itself (#1122).
 * @param {{original: *, snap?: object}} record - The stand-in's record.
 * @returns {*} The value.
 * @private
 */
function runHeldOriginal(record) {
	const snap = record.snap;
	const original = record.original;
	if (snap === undefined || snap.closed || original === null || typeof original !== "object" || declaresPrivate(original)) return original;
	return viewOf(snap, original);
}

/**
 * The run's views of stand-ins and crossing views its tree handed out, by snapshot (see {@link runProxyView}).
 * @type {WeakMap<object, {standIns: WeakMap<object, object>, views: WeakMap<object, object>}>}
 * @private
 */
const RUN_PROXY_VIEWS = new WeakMap();

/**
 * What a run hands out for a stand-in, or a crossing view, of an ordinary object of a module's that its tree holds, or
 * a reader's view of one (#1122): a stand-in of the same object for the same module that reads it as the run reads it
 * and writes what is written through it in the run's own copy (see {@link membrane}), behind a crossing view for the
 * same reader when the tree held one. What it hands out is decided as the stand-in decides it, and a method runs on the
 * run's view of the object, or on the object itself for a class declaring `#private` names. Any other value is handed
 * out as it is.
 * @param {object} snap - The run's snapshot.
 * @param {*} value - The value the tree holds.
 * @returns {*} What the run hands out.
 * @internal
 */
function runProxyView(snap, value) {
	if (snap === null || snap === undefined || value === null || typeof value !== "object") return value;
	// A reader's view of a member stands for the value: the reader gets its view of what the run hands out for it.
	const member = WeakMapMethods.get(SELF_MEMBER_VIEWS, value);
	if (member !== undefined) {
		if (member.reader === SEALED_SHELL_READER || member.reader === PROTOTYPE_HANDLE_READER) return value;
		const inner = runProxyView(snap, member.value);
		return inner === member.value ? value : selfMemberView(inner, member.reader, member.slothlet, member.parts);
	}
	const crossing = WeakMapMethods.get(CROSSINGS, value);
	const behind = crossing ? crossing.original : value;
	const record = WeakMapMethods.get(STAND_IN_RECORDS, behind);
	let maker;
	let owner;
	let original;
	if (record !== undefined) {
		if (record.snap !== undefined) return value;
		({ maker, owner, original } = record);
	} else {
		if (!crossing || crossing.from === null || !crossing.from?.____slothletInternal) return value;
		owner = crossing.from;
		maker = makerOf(owner);
		original = behind;
	}
	if (original === null || typeof original !== "object" || util.types.isProxy(original) || Arrays.isArray(original)) return value;
	if (isSlotObject(original) || isNativeIterator(original) || isSharedValue(original)) return value;
	let kept = WeakMapMethods.get(RUN_PROXY_VIEWS, snap);
	if (kept === undefined) WeakMapMethods.set(RUN_PROXY_VIEWS, snap, (kept = { standIns: new WeakMap(), views: new WeakMap() }));
	const known = WeakMapMethods.get(kept.views, value);
	if (known !== undefined) return known;
	const standIn = WeakMapMethods.get(kept.standIns, original) ?? membrane(maker, owner, original, false, kept.standIns, snap);
	const view = crossing ? crossTo(standIn, crossing.reader, crossing.slothlet, crossing.from) : standIn;
	WeakMapMethods.set(kept.views, value, view);
	return view;
}

/**
 * The stand-in of a module's function, Proxy or object holding code (#597): the value itself to every reflection,
 * a membrane whose code runs as the module that made it (see {@link runAsMaker}) whoever runs it. Calling
 * or constructing it runs the original as the module; reading a member runs the module's getter as the module and
 * hands the member out as the module's (see {@link handOut}), so a function in a returned object, a getter,
 * a `then`, an iterator, a static method, a prototype's method are all the module's; a module's own Proxy has every
 * trap run as the module. What is handed in through it — arguments, a receiver, a value written — is handed to the
 * module (see {@link handIn}).
 *
 * The Proxy is built over a shadow, kept in step with the original for what the language fixes (a member that
 * cannot be reconfigured, an object that cannot be extended), so a member the original holds fixed is still handed
 * out as the module's.
 * @param {object} maker - The module's record.
 * @param {object} owner - The wrapper it runs as.
 * @param {Function|object} original - The value.
 * @param {boolean} [asNode=false] - Run its code as a call of its node, under no ceiling of its caller (#726).
 * @param {WeakMap<object, object>} [made=maker.made] - Where the stand-in is kept: the module's, or a leaf's own (see
 *   {@link ownStandIns}).
 * @param {object|null} [inRun=null] - The snapshot of the run whose tree handed the value out (see {@link runProxyView}):
 *   an ordinary object is then read as that run reads it, and written in the run's own copy of it (#1122).
 * @returns {Function|object} The stand-in, the same one for the same value and module every time.
 * @private
 */
function membrane(maker, owner, original, asNode = false, made = maker.made, inRun = null) {
	// A node's own value (a Proxy export) is checked as a call of its node, so it runs as one: under no ceiling of its
	// caller's. A value handed out runs under whoever runs it (#726).
	const runAs = (who, fn, thisArg = undefined, args = [], attribute = true) => runAsMaker(who, fn, thisArg, args, attribute, asNode);
	const existing = WeakMapMethods.get(made, original);
	if (existing) return existing;
	const isProxy = util.types.isProxy(original);
	const isFunction = typeof original === "function";
	// An object with internal slots carrying the module's code (see slotHoldsCode), or one of the language's own
	// iterators: the engine's own methods it is read for work on its slots, so they run on the object itself, not on its
	// stand-in.
	const isSlot = !isProxy && !isFunction && (isSlotObject(original) || isNativeIterator(original));
	// A compiled script of the module's: what its methods run is the module's code.
	const isScript =
		!isProxy &&
		!isFunction &&
		((VM_SCRIPT !== null && inherits(original, VM_SCRIPT)) || (VM_NATIVE_SCRIPT !== null && inherits(original, VM_NATIVE_SCRIPT)));
	// An ordinary object a run's tree handed out is read as the run reads it, and written in the run's copy (#1122).
	const ordinary = !isProxy && !isFunction && !isSlot && !isScript;
	/** The snapshot of the run the stand-in reads the object in, while that run is open, or null. */
	const runSnap = () => (ordinary && inRun !== null && !inRun.closed ? inRun : null);
	/** The receiver a member runs with in a run: the run's view of the object, unless its class declares `#private` names. */
	const runReceiver = (snap, from) => (from === original && !declaresPrivate(original) ? viewOf(snap, original) : from);
	/**
	 * The engine's methods as read from the stand-in, the same each read.
	 * @type {WeakMap<Function, Function>}
	 */
	const slotMethods = !isProxy && !isFunction ? new WeakMap() : null;
	/**
	 * An argument of an engine method that calls back with what the object holds (see SLOT_CALLBACK_METHODS), handed
	 * to the object: a callback gets each of those values handed out as the module's, and the object as its stand-in.
	 */
	const slotArgument = (arg) => {
		if (typeof arg !== "function") return handIn(maker, arg);
		return function (...values) {
			return Reflect.apply(
				arg,
				this,
				mapList(values, (item) => (item === original ? standIn : out(item)))
			);
		};
	};
	/**
	 * An engine method read from a slot object's stand-in, or a native binding's method read from any object's stand-in
	 * (#708): one called on the stand-in runs on the object, which native code needs as its receiver, and what it
	 * returns (a `Map`'s value, a `WeakRef`'s target, an iterator) is handed out as the module's.
	 */
	const slotMethod = (value, holder) => {
		if (slotMethods === null || typeof value !== "function" || util.types.isProxy(value)) return value;
		// The live runtime's `then`, installed over the engine's, is the engine's `then` with its reactions pinned.
		const engine = engineThenOf(value) ?? engineOf(value);
		if (!(isSlot || isScript)) {
			// Any other object: only a binding's method, which reads nothing of the object a module's code could run in.
			if (!isBindingMethod(engine, holder)) return value;
		}
		// A script's methods are Node's own, written in JavaScript.
		else if (!isBuiltinFunction(engine) && !(isScript && isSharedExport(engine))) return value;
		let method = WeakMapMethods.get(slotMethods, value);
		if (!method) {
			const name = engine.name;
			// On the original, the language's member runs, never a registry wrapper standing for it (#981, SF-9): decided on
			// the engine's function, it runs that function. The live runtime's `then` still runs as installed (its reactions
			// are pinned); a function a module supplies is never mapped.
			const runs = engineOf(value);
			method = {
				[name](...args) {
					if (this !== standIn) return Reflect.apply(value, this, args);
					if (isScript) return runAs(owner, value, original, handInAll(maker, args));
					const callsBack = SetMethods.has(SLOT_CALLBACK_METHODS, engine);
					return out(
						Reflect.apply(
							runs,
							original,
							mapList(args, (arg) => (callsBack ? slotArgument(arg) : handIn(maker, arg)))
						)
					);
				}
			}[name];
			WeakMapMethods.set(slotMethods, value, method);
		}
		return method;
	};
	const shadow = isFunction
		? isConstructor(original)
			? FunctionMethods.bind(function () {}, null)
			: () => {}
		: Arrays.isArray(original)
			? []
			: {};
	let standIn = null;
	// Operations on a module's Proxy already running as the module: one reached again while entering the module (its
	// node reading the Proxy's `default`) runs as it is, already the module's.
	let running = 0;
	/** Run an operation on a module's Proxy as the module, whose traps are its code. */
	const asMaker = (operation, attribute) => {
		if (running > 0) return attribute ? out(operation()) : operation();
		running++;
		try {
			return runAs(owner, operation, undefined, [], attribute);
		} finally {
			running--;
		}
	};
	/** Run an operation on the original: as the module for its own Proxy. */
	const exec = isProxy ? (operation) => asMaker(operation, false) : (operation) => operation();
	const out = (value) => handOut(maker, owner, value);
	// What the original was asked for and answered about its own members, kept beside the stand-in so the machinery's
	// own checks of a member need no ask of the Proxy (#1523): a module's own Proxy answers a descriptor ask with its
	// own trap, which is the module's code, and a reader held for a member must be refused with none of that run.
	// `asked` holds true for a member seen held and false for one seen absent; `swept` marks that the stand-in was
	// made over a full own-keys ask of the original, so a member it does not hold was seen absent as of that ask. A
	// member the module adds to the original itself afterwards is seen when an ask of the stand-in reaches it (the
	// descriptor ask below and the `set`, `defineProperty` and `deleteProperty` traps keep the state current); one
	// added with no ask of the stand-in in between is answered from the state as it was, as a sealed original's
	// settled copy is (see settle).
	const asked = isProxy ? new Map() : null;
	let swept = false;
	/** Ask the original for every key it holds, once at the stand-in's making, as the module. */
	const askSweep = () => {
		const keys = exec(() => Reflect.ownKeys(original));
		for (let i = 0; i < keys.length; i++) {
			const key = keys[i];
			const descriptor = exec(() => Reflect.getOwnPropertyDescriptor(original, key));
			MapMethods.set(asked, key, descriptor !== undefined);
			if (descriptor) sync(key, reported(descriptor));
		}
		swept = true;
	};
	/**
	 * This object's own stand-ins of the methods read through it (D1), made when first read.
	 * @type {WeakMap<Function, Function>|null}
	 */
	let methods = null;
	/**
	 * A function read through this object's stand-in: when it would be handed out as a stand-in of its own, the object's
	 * own stand-in of it, which records the object (see callOrigin). Only a method (a function with no
	 * `prototype` of its own, or a generator) is: a class, a constructor function and the `constructor` member keep the
	 * stand-in every holder shares, as do the members of a node's value, a function and a Proxy.
	 */
	const memberOut = (value, prop) => {
		const shared = out(value);
		if (isFunction || isProxy || asNode || prop === "constructor" || typeof value !== "function" || typeof shared !== "function")
			return shared;
		// Read by descriptor from a function that is not a Proxy: nothing of the module's runs.
		if (util.types.isProxy(value) || (Objects.hasOwn(value, "prototype") && !util.types.isGeneratorFunction(value))) return shared;
		const record = WeakMapMethods.get(STAND_IN_RECORDS, shared);
		if (record?.original !== value || WeakMapMethods.has(METHOD_RECEIVERS, shared)) return shared;
		methods ??= new WeakMap();
		const existing = WeakMapMethods.get(methods, value);
		if (existing) return existing;
		const own =
			util.types.isGeneratorFunction(value) || util.types.isAsyncFunction(value)
				? kindStandIn(record.maker, record.owner, value, methods)
				: membrane(record.maker, record.owner, value, false, methods);
		WeakMapMethods.set(METHOD_RECEIVERS, own, { instance: original, holder: standIn });
		return own;
	};
	/** The receiver a reflection is made through: the stand-in or another of the module's is the value behind it. */
	const receiverOf = (receiver) => (receiver === standIn ? original : handIn(maker, receiver));
	/**
	 * The class a prototype is the `prototype` of, read by descriptors alone, or null.
	 * @param {object} prototype - An object that is not a Proxy.
	 * @returns {Function|null} The class.
	 */
	const classOf = (prototype) => {
		const constructor = Reflect.getOwnPropertyDescriptor(prototype, "constructor")?.value;
		return typeof constructor === "function" && Reflect.getOwnPropertyDescriptor(constructor, "prototype")?.value === prototype
			? constructor
			: null;
	};
	/**
	 * A prototype as the stand-in reports it: a class's prototype is its own object unless the module handed the class
	 * itself out — so an instance stays an `instanceof` the class whoever holds the class as it is (one imported from
	 * its file, one an api node exports) — and any other prototype is handed out as the module's.
	 * @param {object|null} prototype - The original's prototype.
	 * @param {object} [reader=SEALED_SHELL_READER] - Who it is reported to: the code asking for it, so it gets what reading
	 *   the class's `prototype` gives it, or a holder not known yet (the closed shell's prototype).
	 */
	const prototypeOut = (prototype, reader = SEALED_SHELL_READER) => {
		if (prototype === null || typeof prototype !== "object" || util.types.isProxy(prototype)) return out(prototype);
		const owned = classOf(prototype);
		// While the permission system is on, it is checked for whoever writes through it (the class prototype guard).
		if (!owned || WeakMapMethods.has(maker.made, owned)) return atClassSite(owner.____slothlet, out(prototype));
		// One handed to the module (a subclass's, constructed for) is not the module's. An instance reports one prototype:
		// the handle at its class's own name (#667), as an instance a node holds does.
		if (WeakSetMethods.has(maker.handedIn, prototype)) return prototype;
		// The prototype of a class a node exports is what reading the class's `prototype` gives the code asking, decided
		// for that file: another file of the module may be refused what the class holds (a deny on its member).
		if (knownPrototype(owner.____slothlet, prototype) !== undefined)
			return atClassSite(owner.____slothlet, prototypeHandedTo(prototype, reader, owner.____slothlet));
		return atClassSite(owner.____slothlet, crossTo(prototype, reader, owner.____slothlet, owner));
	};
	/** A descriptor of the original's, as the stand-in reports it. */
	const reported = (descriptor, holderIsMade = true) => {
		if (!descriptor) return descriptor;
		const result = { ...descriptor };
		if ("value" in descriptor) result.value = holderIsMade ? out(descriptor.value) : descriptor.value;
		else {
			if ("get" in descriptor) result.get = holderIsMade ? out(descriptor.get) : descriptor.get;
			if ("set" in descriptor) result.set = holderIsMade ? out(descriptor.set) : descriptor.set;
		}
		return result;
	};
	/** Keep the shadow's copy of a member in step with the original, where the language fixes what is reported. */
	const sync = (prop, descriptor) => {
		if (asked !== null) MapMethods.set(asked, prop, descriptor !== undefined);
		const held = Reflect.getOwnPropertyDescriptor(shadow, prop);
		if (!descriptor) {
			if (held?.configurable) Reflect.deleteProperty(shadow, prop);
			return;
		}
		if (!descriptor.configurable || !Reflect.isExtensible(shadow) || held) Reflect.defineProperty(shadow, prop, descriptor);
	};
	/** Make the shadow match an original that cannot be extended, member for member. */
	const settle = () => {
		const keys = exec(() => Reflect.ownKeys(original));
		for (let i = 0; i < keys.length; i++) {
			const key = keys[i];
			const descriptor = reported(exec(() => Reflect.getOwnPropertyDescriptor(original, key)));
			if (asked !== null) MapMethods.set(asked, key, descriptor !== undefined);
			if (descriptor) Reflect.defineProperty(shadow, key, descriptor);
		}
		for (let ofIndex = 0, ofList = Reflect.ownKeys(shadow); ofIndex < ofList.length; ofIndex++) {
			const key = ofList[ofIndex];
			if (!(typeof keys === "string" ? StringMethods.includes(keys, key) : ArrayMethods.includes(keys, key))) {
				if (asked !== null) MapMethods.set(asked, key, false);
				Reflect.deleteProperty(shadow, key);
			}
		}
		if (!Reflect.isExtensible(shadow)) return;
		Reflect.setPrototypeOf(shadow, prototypeOut(exec(() => Reflect.getPrototypeOf(original))));
		Reflect.preventExtensions(shadow);
	};
	/** A member's value as the shadow holds it, where the language fixes it. */
	const fixedValue = (prop, value) => {
		const held = Reflect.getOwnPropertyDescriptor(shadow, prop);
		if (!held || held.configurable) return value;
		if ("value" in held) return held.writable ? value : held.value;
		return held.get === undefined ? undefined : value;
	};
	/**
	 * A member read from an ordinary original, its holder found by descriptors alone. A native binding's method comes
	 * back as one that runs on the original (see slotMethod), told apart by the holder it was found on, whether or not
	 * that holder was handed to the module (#708).
	 */
	const read = (prop, receiver, start = original) => {
		for (let holder = start, depth = 0; holder !== null && holder !== undefined && depth < 64; depth++) {
			if (util.types.isProxy(holder)) {
				if (!isModuleProxy(holder)) return Reflect.get(holder, prop, receiver);
				return runAs(owner, () => Reflect.get(holder, prop, receiver));
			}
			// A member of the language's own data prototype is read as the language defined it (see engineOwnDescriptor).
			const descriptor = engineOwnDescriptor(holder, prop);
			if (descriptor) {
				// A member of a value handed to the module from outside (a subclass's prototype) is not the module's.
				const holderIsMade = holder === original || holder === start || !WeakSetMethods.has(maker.handedIn, holder);
				if (!("value" in descriptor)) {
					if (typeof descriptor.get !== "function") return undefined;
					if (!holderIsMade || isBuiltinFunction(descriptor.get)) {
						const value = Reflect.apply(descriptor.get, receiver, []);
						return holderIsMade ? out(value) : value;
					}
					// A getter read on this object answers for it as its methods do (see callOrigin).
					return runAsMaker(owner, descriptor.get, receiver, [], true, asNode, receiver === original ? originOf(standIn) : null);
				}
				const value = descriptor.value;
				// A native binding's method needs the object itself as its receiver, whether or not its holder was handed in (#708).
				if (!isSlot && !isScript && typeof value === "function" && isBindingMethod(value, holder)) return slotMethod(value, holder);
				if (!holderIsMade) return value;
				// A class's `constructor` is the class as it is unless the module handed the class out (see prototypeOut).
				// One an api node stands for is that node, whose members are read under its own rules.
				if (prop === "constructor" && typeof value === "function" && classOf(holder) === value && !WeakMapMethods.has(maker.made, value))
					return frontingNodeNow(owner.____slothlet, value) ?? crossTo(value, SEALED_SHELL_READER, owner.____slothlet, owner);
				if ((value === functionToString || isFunctionSourcePatch(value)) && isFunction) {
					let source = WeakMapMethods.get(SOURCES, original);
					if (!source) {
						source = { toString: () => functionSource(original) }.toString;
						WeakMapMethods.set(SOURCES, original, source);
					}
					return source;
				}
				return memberOut(value, prop);
			}
			holder = Reflect.getPrototypeOf(holder);
		}
		return undefined;
	};
	/** A member written to an ordinary original: a setter it holds or inherits runs as the module. */
	const write = (prop, value, receiver, start = original, target = original) => {
		for (let holder = start, depth = 0; holder !== null && holder !== undefined && depth < 64; depth++) {
			if (util.types.isProxy(holder)) {
				if (!isModuleProxy(holder)) return Reflect.set(holder, prop, value, receiver);
				return runAs(owner, () => Reflect.set(holder, prop, value, receiver), undefined, [], false);
			}
			const descriptor = Reflect.getOwnPropertyDescriptor(holder, prop);
			if (descriptor) {
				if ("value" in descriptor) break;
				if (typeof descriptor.set !== "function") return false;
				if (WeakSetMethods.has(maker.handedIn, holder) || isBuiltinFunction(descriptor.set))
					Reflect.apply(descriptor.set, receiver, [value]);
				else runAs(owner, descriptor.set, receiver, [value], false);
				return true;
			}
			holder = Reflect.getPrototypeOf(holder);
		}
		return target === original ? Reflect.set(original, prop, value, receiver) : Reflect.set(target, prop, value);
	};
	const handler = {
		apply: (_shadow, thisArg, args) => {
			const receiver = receiverOf(thisArg);
			gateLeafCopy(owner.____slothlet, original, args, receiver);
			const handed = handInAll(maker, args);
			// Called on an object a run's tree handed out (see runProxyView), the method runs on the run's view of the object,
			// unless its class declares `#private` names: those run on the object itself (#1122).
			let runsOn = receiver;
			const holder = receiver !== thisArg ? uncross(thisArg) : undefined;
			const runOf = holder === undefined ? undefined : WeakMapMethods.get(STAND_IN_RECORDS, holder)?.snap;
			if (
				runOf &&
				!runOf.closed &&
				receiver !== null &&
				typeof receiver === "object" &&
				!util.types.isProxy(receiver) &&
				!declaresPrivate(receiver)
			)
				runsOn = viewOf(runOf, receiver);
			const result = runAsMaker(owner, original, runsOn, handed, true, asNode, callOrigin(standIn, receiver));
			// The object itself returned (`return this`) is what it was called on: the run's stand-in of it, as the caller is
			// handed it.
			const returned = runOf && result !== null && typeof result === "object" ? uncross(result) : undefined;
			if (returned !== undefined && (returned === receiver || returned === WeakMapMethods.get(maker.made, receiver))) {
				const crossing = WeakMapMethods.get(CROSSINGS, result);
				return crossing ? crossTo(holder, crossing.reader, crossing.slothlet, crossing.from) : holder;
			}
			return result;
		},
		construct: (_shadow, args, newTarget) => {
			gateLeafCopy(owner.____slothlet, original, args, undefined);
			const target = newTarget === standIn ? original : handIn(maker, newTarget);
			// A subclass's prototype is the subclass's, never the module's.
			if (target !== original && typeof target === "function") {
				const prototype = Reflect.getOwnPropertyDescriptor(target, "prototype")?.value;
				if (prototype !== null && typeof prototype === "object" && !WeakMapMethods.has(STAND_IN_RECORDS, prototype))
					WeakSetMethods.add(maker.handedIn, prototype);
			}
			return runAs(owner, (...constructArgs) => Reflect.construct(original, constructArgs, target), undefined, handInAll(maker, args));
		},
		get: (_shadow, prop, receiver) => {
			const from = receiverOf(receiver);
			if (isProxy)
				return fixedValue(
					prop,
					asMaker(() => Reflect.get(original, prop, from), true)
				);
			const own = Reflect.getOwnPropertyDescriptor(original, prop);
			if (own && !own.configurable) sync(prop, reported(own));
			// A private member the instance inherits from a module's prototype is read as through that prototype.
			inheritedPrivate(owner.____slothlet, original, prop)?.refusePrivate(prop);
			const snap = runSnap();
			if (snap !== null) return fixedValue(prop, slotMethod(read(prop, runReceiver(snap, from), rawContent(snap, original)), null));
			return fixedValue(prop, slotMethod(read(prop, from), null));
		},
		set: (_shadow, prop, value, receiver) => {
			const into = handIn(maker, value);
			const from = receiverOf(receiver);
			const snap = from === original ? runSnap() : null;
			if (snap !== null) return write(prop, into, runReceiver(snap, from), rawContent(snap, original), viewOf(snap, original));
			const done = isProxy ? asMaker(() => Reflect.set(original, prop, into, from), false) : write(prop, into, from);
			if (from === original) sync(prop, reported(exec(() => Reflect.getOwnPropertyDescriptor(original, prop))));
			return done;
		},
		has: (_shadow, prop) => {
			if (inheritedPrivate(owner.____slothlet, original, prop)?.privateHidden(prop)) return false;
			const snap = runSnap();
			if (snap !== null) return Reflect.has(rawContent(snap, original), prop);
			return exec(() => Reflect.has(original, prop));
		},
		deleteProperty: (_shadow, prop) => {
			const snap = runSnap();
			if (snap !== null) return Reflect.deleteProperty(viewOf(snap, original), prop);
			const done = exec(() => Reflect.deleteProperty(original, prop));
			if (done) sync(prop, undefined);
			return done;
		},
		ownKeys: () => {
			if (!exec(() => Reflect.isExtensible(original))) settle();
			const snap = Reflect.isExtensible(shadow) ? runSnap() : null;
			const keys = snap !== null ? Reflect.ownKeys(rawContent(snap, original)) : exec(() => Reflect.ownKeys(original));
			// The shadow was just settled to hold exactly these keys; they are listed in the original's order, as the
			// original lists them, not in the order the shadow came to hold them.
			if (!Reflect.isExtensible(shadow)) return keys;
			// Every member the shadow holds fixed is still the original's; the language requires it be listed.
			for (let ofIndex = 0, ofList = Reflect.ownKeys(shadow); ofIndex < ofList.length; ofIndex++) {
				const key = ofList[ofIndex];
				if (
					!(typeof keys === "string" ? StringMethods.includes(keys, key) : ArrayMethods.includes(keys, key)) &&
					!Reflect.getOwnPropertyDescriptor(shadow, key)?.configurable
				)
					listPush(keys, key);
			}
			return keys;
		},
		getOwnPropertyDescriptor: (_shadow, prop) => {
			// The framework's own marker is the stand-in's own record, asked to tell a stand-in from a wrapper by the
			// machinery that walks values (#2001's `hasOwn` ask): the stand-in is not a wrapper, and the ask of it is
			// slothlet's own, never the module's code to answer — the original is not consulted (#1523).
			if (prop === "____slothletInternal") return Reflect.getOwnPropertyDescriptor(shadow, prop);
			const snap = runSnap();
			const descriptor =
				snap !== null
					? Reflect.getOwnPropertyDescriptor(rawContent(snap, original), prop)
					: exec(() => Reflect.getOwnPropertyDescriptor(original, prop));
			// The answer is the state's: what the original was asked and answered, so the machinery's own checks need
			// no ask of the Proxy (#1523).
			if (asked !== null) MapMethods.set(asked, prop, descriptor !== undefined);
			if (!Reflect.isExtensible(shadow) || !exec(() => Reflect.isExtensible(original))) {
				settle();
				return Reflect.getOwnPropertyDescriptor(shadow, prop);
			}
			const result = reported(descriptor);
			sync(prop, result);
			return result;
		},
		defineProperty: (_shadow, prop, descriptor) => {
			// A name with the framework's prefix is absorbed as the node's own definition absorbs it (see absorbsFrameworkName).
			const absorbed = absorbsFrameworkName(_shadow, prop, descriptor);
			if (absorbed !== undefined) return absorbed;
			const into = { ...descriptor };
			if ("value" in descriptor) into.value = handIn(maker, descriptor.value);
			if ("get" in descriptor) into.get = handIn(maker, descriptor.get);
			if ("set" in descriptor) into.set = handIn(maker, descriptor.set);
			const snap = runSnap();
			if (snap !== null) return Reflect.defineProperty(viewOf(snap, original), prop, into);
			const done = exec(() => Reflect.defineProperty(original, prop, into));
			if (done) sync(prop, reported(exec(() => Reflect.getOwnPropertyDescriptor(original, prop))));
			return done;
		},
		getPrototypeOf: () => {
			if (!Reflect.isExtensible(shadow)) return Reflect.getPrototypeOf(shadow);
			// Reported to the code asking, as reading the class's `prototype` hands it to that code.
			return prototypeOut(
				exec(() => Reflect.getPrototypeOf(original)),
				selfReader(owner.____slothlet)
			);
		},
		setPrototypeOf: (_shadow, prototype) => {
			if (!Reflect.isExtensible(shadow)) return Reflect.getPrototypeOf(shadow) === prototype;
			return exec(() => Reflect.setPrototypeOf(original, handIn(maker, prototype)));
		},
		isExtensible: () => {
			const extensible = exec(() => Reflect.isExtensible(original));
			if (!extensible) settle();
			return Reflect.isExtensible(shadow);
		},
		preventExtensions: () => {
			const done = exec(() => Reflect.preventExtensions(original));
			if (done) settle();
			return done;
		}
	};
	// A brand call on the stand-in of a built-in data object runs the language's member on the object, as an engine
	// method read from the stand-in does (slotMethod): arguments handed in to the module, results handed out as its.
	// A static whose receiver is argument 0 (`Atomics.*`) runs the same way with the object there, as reading or writing
	// the element through the stand-in does; a typed array or `DataView` built over a buffer is built over the buffer
	// itself, as in plain JavaScript (the stand-in reads and writes the object through).
	// A module's own Proxy is asked for its whole member set once, as the module, at the stand-in's making (#1523):
	// the machinery's own checks of a member are answered from the state then and after, and a reader held for a
	// member is refused with none of the Proxy's traps run for it. Only while the permission system is on: with it
	// off, no reader is refused and the asks would only add the module's trap runs at handout.
	if (isProxy && owner.____slothlet.handlers?.permissionManager?.isEnabled() === true) {
		askSweep();
		WeakMapMethods.set(PROXY_MEMBER_STATES, original, { asked, swept });
	}
	standIn =
		registryKind(original) === undefined
			? new NativeProxy(shadow, handler)
			: enrollFront(shadow, handler, () => ({
					kind: () => registryKind(original),
					method: (prop, fn) => {
						const method = slotMethod(fn, null);
						return method === fn ? undefined : method;
					},
					getter: (prop, get) => out(Reflect.apply(get, original, [])),
					static: (entry, args) => {
						const handed = copyList(handInAll(maker, args));
						handed[0] = original;
						return out(Reflect.apply(entry.fn, undefined, handed));
					},
					construct: (name, args, newTarget) => {
						const native = viewConstructor(name);
						if (native === undefined || !isBufferKind(registryKind(original))) return UNHANDLED;
						const handed = copyList(handInAll(maker, args));
						handed[0] = original;
						return Reflect.construct(native, handed, newTarget);
					}
				}));
	WeakMapMethods.set(made, original, standIn);
	WeakMapMethods.set(
		STAND_IN_RECORDS,
		standIn,
		inRun === null ? { maker, owner, original, asked, swept } : { maker, owner, original, snap: inRun, asked, swept }
	);
	if (!asNode) recordStandInOrigin(standIn);
	// A leaf's own function stays recognisable as that leaf when it is handed over (see handedLeafFunctions).
	const leaf = trustedRootOwn.implWrapperOf(original, owner.____slothlet);
	if (leaf) trustedRootOwn.recordImplWrapper(standIn, leaf);
	trustedRootOwn.recordStandInFunction(standIn, original);
	return standIn;
}

/**
 * The stand-in of a module's generator function or async function (#597): a function of the same kind — so
 * `util.types` reports it as the original's kind — with the original's `name`, `length` and `prototype`, which runs
 * the original as the module. The original's other own members are read and written through it.
 * @param {object} maker - The module's record.
 * @param {object} owner - The wrapper it runs as.
 * @param {Function} original - The function.
 * @param {WeakMap<object, object>} [made=maker.made] - Where the stand-in is kept: the module's, or a leaf's own (see
 *   {@link ownStandIns}).
 * @returns {Function} The stand-in, the same one for the same function and module every time.
 * @private
 */
function kindStandIn(maker, owner, original, made = maker.made) {
	const existing = WeakMapMethods.get(made, original);
	if (existing) return existing;
	const run = (thisArg, args) => {
		const receiver = handIn(maker, thisArg);
		gateLeafCopy(owner.____slothlet, original, args, receiver);
		const handed = handInAll(maker, args);
		return runAsMaker(owner, original, receiver, handed, true, false, callOrigin(standIn, receiver));
	};
	const isGenerator = util.types.isGeneratorFunction(original);
	const isAsync = util.types.isAsyncFunction(original);
	let standIn;
	if (isGenerator && isAsync) {
		standIn = async function* (...args) {
			return yield* asyncGeneratorSteps(run(this, args));
		};
	} else if (isGenerator) {
		standIn = function* (...args) {
			return yield* generatorSteps(run(this, args));
		};
	} else {
		standIn = async function (...args) {
			return run(this, args);
		};
	}
	for (let ofIndex = 0, ofList = Reflect.ownKeys(original); ofIndex < ofList.length; ofIndex++) {
		const key = ofList[ofIndex];
		const descriptor = Reflect.getOwnPropertyDescriptor(original, key);
		if (!descriptor) continue;
		if (key === "prototype") {
			Reflect.defineProperty(standIn, key, { __proto__: null, value: descriptor.value, writable: descriptor.writable });
			continue;
		}
		if (key === "name" || key === "length") {
			Reflect.defineProperty(standIn, key, { __proto__: null, ...descriptor, value: descriptor.value });
			continue;
		}
		// Any other member is the original's, read and written through.
		Reflect.defineProperty(standIn, key, {
			__proto__: null,
			get: () => handOut(maker, owner, Reflect.get(original, key)),
			set: (value) => {
				Reflect.set(original, key, handIn(maker, value));
			},
			enumerable: descriptor.enumerable,
			configurable: true
		});
	}
	if (!Reflect.getOwnPropertyDescriptor(original, "name")) Reflect.deleteProperty(standIn, "name");
	WeakMapMethods.set(made, original, standIn);
	WeakMapMethods.set(STAND_IN_RECORDS, standIn, { maker, owner, original });
	recordStandInOrigin(standIn);
	const leaf = trustedRootOwn.implWrapperOf(original, owner.____slothlet);
	if (leaf) trustedRootOwn.recordImplWrapper(standIn, leaf);
	trustedRootOwn.recordStandInFunction(standIn, original);
	return standIn;
}

/**
 * The module whose call returned each object or function to the host while the permission system was on. The host
 * holds the value itself; handed on by the host to another module as it is, it reaches that module as a value the
 * first module handed it ({@link crossArguments}), and the module it came from as itself. The module is held weakly
 * (a `WeakRef`): the host may keep a value it was handed for as long as it likes, and once the instance that module
 * belongs to is gone — shut down, dropped — the record must not keep the module, and with it the instance, alive.
 * @type {WeakMap<object, WeakRef<object>>}
 * @private
 */
const HOST_HANDED = new WeakMap();

/**
 * The module a value the host holds was handed out by, or null when the record's module is gone or no record is.
 * @param {*} value - The value the host holds.
 * @returns {object|null} The wrapper of the module whose call returned it to the host.
 * @private
 */
function hostHandedOf(value) {
	const ref = WeakMapMethods.get(HOST_HANDED, value);
	return ref === undefined ? null : (WeakRefMethods.deref(ref) ?? null);
}

/**
 * Whether the host holds a value a live module handed out (see {@link HOST_HANDED}).
 * @param {*} value - The value the host holds.
 * @returns {boolean} The answer.
 * @private
 */
function hostHandedHas(value) {
	const ref = WeakMapMethods.get(HOST_HANDED, value);
	return ref !== undefined && WeakRefMethods.deref(ref) !== undefined;
}

/**
 * The functions a module handed another module out while `permissions.caller.attribution` is `"fast"` (#1606), by the
 * function, as the module that handed it out last: under `"fast"` no stand-in is made to carry the hand-out, and the
 * unread getters of the module that handed a function out decide what a caller the rules may refuse is handed it as,
 * so the hand-out is recorded itself. The module is held weakly (a `WeakRef`), as {@link HOST_HANDED}'s is: the
 * record dies with the instance.
 * @type {WeakMap<object, WeakRef<object>>}
 * @private
 */
const MODULE_HANDED = new WeakMap();

/**
 * The module a function was handed out by last under `"fast"` (see {@link MODULE_HANDED}), or null when no record is
 * or the recorded module is gone.
 * @param {*} value - The function.
 * @returns {object|null} The wrapper of the module that handed it out.
 * @private
 */
function moduleHandedOf(value) {
	const ref = WeakMapMethods.get(MODULE_HANDED, value);
	return ref === undefined ? null : (WeakRefMethods.deref(ref) ?? null);
}

/**
 * Record which module handed a function out under `"fast"` (see {@link MODULE_HANDED}).
 * @param {object|Function} value - The function.
 * @param {object} owner - The wrapper of the module that handed it out.
 * @returns {void}
 * @private
 */
function noteModuleHanded(value, owner) {
	WeakMapMethods.set(MODULE_HANDED, value, new WeakRef(owner));
}

/**
 * {@link frontingNode}, bound to the module reading now as a read of that node is (see
 * {@link functionNodeFor}).
 * @param {object} slothlet - The instance.
 * @param {Function} fn - The function.
 * @returns {Function|undefined} The node.
 * @private
 */
function frontingNodeNow(slothlet, fn) {
	const node = frontingNode(slothlet, fn);
	if (node === undefined || node === slothlet.boundApi) return node;
	return resolveWrapper(node).___functionNodeFor(fn) ?? node;
}

/**
 * The instance whose node fronts the class a prototype is the `prototype` of, found by descriptors (see
 * {@link CLASS_INSTANCES}), or null.
 * @param {object} prototype - The prototype.
 * @returns {object|null} The instance.
 * @private
 */
function classInstanceOf(prototype) {
	if (util.types.isProxy(prototype)) return null;
	const owner = Reflect.getOwnPropertyDescriptor(prototype, "constructor")?.value;
	return typeof owner === "function"
		? ((WeakMapMethods.get(CLASS_INSTANCES, owner) == null
				? undefined
				: WeakRefMethods.deref(WeakMapMethods.get(CLASS_INSTANCES, owner))) ?? null)
		: null;
}

/**
 * Where a prototype of a module's is known to be read (#667): every path recorded for it, and the `prototype` of the
 * class it is the prototype of at every name a node exports the class as, found by descriptors so none of the module's
 * code runs to find it, whether or not anything read it yet. `undefined` for any other value.
 * @param {object|null} slothlet - The instance the value crossed in, when known.
 * @param {*} value - The value.
 * @returns {{slothlet: object, sites: Array<{parts: string[], key: string, prop: string|null}>}|undefined} The sites.
 * @private
 */
function knownPrototype(slothlet, value) {
	if (value === null || typeof value !== "object") return undefined;
	const record = WeakMapMethods.get(PROTOTYPE_PATHS, value);
	const instance = record?.slothlet ?? slothlet ?? classInstanceOf(value);
	if (!instance) return undefined;
	const classSites = classPrototypeSites(instance, value);
	if (record === undefined && classSites.length === 0) return undefined;
	const sites = record === undefined ? [] : mapValuesToArray(record.sites);
	for (let ofIndex = 0, ofList = classSites; ofIndex < ofList.length; ofIndex++) {
		const site = ofList[ofIndex];
		if (!(record == null ? undefined : MapMethods.has(record.sites, site.key))) listPush(sites, site);
	}
	return { slothlet: instance, sites };
}

/**
 * The views made of each carrier, per reader (see {@link carrierView}).
 * @type {WeakMap<object, WeakMap<object, object>>}
 * @private
 */
const CARRIER_VIEWS = new WeakMap();

/**
 * A carrier as it reaches `reader` (see {@link carryTo}): a view handing each data member on as the reader would
 * get it, writing through to the carrier. A frozen carrier holds nothing a write could change, so the reader is handed a
 * frozen copy of it instead, each member carried, which the engine then checks the view's answers against. The same
 * view each time, for the same carrier and reader.
 * @param {object} value - The carrier.
 * @param {object} reader - Who it reaches.
 * @param {object|null} slothlet - The instance it crosses in, when known.
 * @returns {object} The view.
 * @private
 */
function carrierView(value, reader, slothlet) {
	let byReader = WeakMapMethods.get(CARRIER_VIEWS, value);
	const existing = byReader == null ? undefined : WeakMapMethods.get(byReader, reader);
	if (existing) return existing;
	const carry = (member) => carryTo(member, reader, slothlet);
	let view;
	if (Objects.isFrozen(value)) {
		view = Arrays.isArray(value) ? [] : Objects.create(Reflect.getPrototypeOf(value));
		for (let ofIndex = 0, ofList = Reflect.ownKeys(value); ofIndex < ofList.length; ofIndex++) {
			const key = ofList[ofIndex];
			const descriptor = Reflect.getOwnPropertyDescriptor(value, key);
			Reflect.defineProperty(
				view,
				key,
				"value" in descriptor ? { __proto__: null, ...descriptor, value: carry(descriptor.value) } : descriptor
			);
		}
		Objects.freeze(view);
	} else {
		// A member held read-only and non-configurable must be reported as it is (proxy invariant).
		const fixed = (descriptor) => descriptor && "value" in descriptor && !descriptor.configurable && !descriptor.writable;
		const carrierHandler = {
			get: (target, prop, receiver) => {
				const member = Reflect.get(target, prop, receiver === view ? target : receiver);
				return fixed(Reflect.getOwnPropertyDescriptor(target, prop)) ? member : carry(member);
			},
			set: (target, prop, next, receiver) => Reflect.set(target, prop, next, receiver === view ? target : receiver),
			getOwnPropertyDescriptor: (target, prop) => {
				const descriptor = Reflect.getOwnPropertyDescriptor(target, prop);
				return !descriptor || !("value" in descriptor) || fixed(descriptor)
					? descriptor
					: { __proto__: null, ...descriptor, value: carry(descriptor.value) };
			}
		};
		// A brand call on a carrier that is a built-in data object runs the language's member on it, what it answers carried
		// on as a member read is.
		view = !standsForData(value)
			? new NativeProxy(value, carrierHandler)
			: enrollFront(value, carrierHandler, () => objectRoute({ raw: () => value, hold: carry }));
	}
	if (!byReader) WeakMapMethods.set(CARRIER_VIEWS, value, (byReader = new WeakMap()));
	WeakMapMethods.set(byReader, reader, view);
	return view;
}

/**
 * Whether a carrier ({@link isCarrier}) holds a prototype of a module's as a data member, at any depth within
 * the code search ({@link searchDepth}). Nothing of the value runs to decide: an accessor is passed over.
 * @param {object|null} slothlet - The instance it crossed in, when known.
 * @param {object} value - The carrier.
 * @param {number} depth - Levels still allowed.
 * @param {{remaining: number}} budget - Properties still allowed.
 * @returns {boolean} True when it does.
 * @private
 */
function carriesPrototype(slothlet, value, depth, budget) {
	if (depth <= 0) return false;
	if (Arrays.isArray(value) && value.length > budget.remaining) return false;
	const keys = Reflect.ownKeys(value);
	budget.remaining -= keys.length;
	if (budget.remaining < 0) return false;
	for (let ofIndex = 0, ofList = keys; ofIndex < ofList.length; ofIndex++) {
		const key = ofList[ofIndex];
		const member = Reflect.getOwnPropertyDescriptor(value, key)?.value;
		if (member === null || typeof member !== "object" || util.types.isProxy(member)) continue;
		if (knownPrototype(slothlet, member) !== undefined) return true;
		if (isCarrier(member) && carriesPrototype(slothlet, member, depth - 1, budget)) return true;
	}
	return false;
}

/**
 * What a value reaches `reader` as when it crosses from one module to another through slothlet (#667): an argument, an
 * error a call threw or rejected with, a hook's payload, or an event's payload ({@link eventPayloadFor}). A
 * prototype of a module's reaches it as reading it at its path would
 * ({@link prototypeHandedTo}), and a carrier holding one at any depth as a view handing each member on the same
 * way ({@link carrierView}). Anything else, and everything while the permission system is off, passes as it
 * is.
 * @param {*} value - The value.
 * @param {object|null} reader - Who it reaches: a module's wrapper, the host (`null` or {@link HOST_READER}), or
 *   {@link SEALED_SHELL_READER} for a holder not known yet.
 * @param {object|null} slothlet - The instance it crosses in, when known.
 * @returns {*} What the reader gets.
 * @private
 */
function carryTo(value, reader, slothlet) {
	if (value === null || typeof value !== "object" || reader === null || reader === HOST_READER) return value;
	if (slothlet && !slothlet.handlers?.permissionManager?.isEnabled()) return value;
	try {
		if (knownPrototype(slothlet, value) !== undefined) return prototypeHandedTo(value, reader, slothlet);
		if (!isCarrier(value)) return value;
		if (!carriesPrototype(slothlet, value, searchDepth(slothlet), searchBudget(slothlet))) return value;
		return carrierView(value, reader, slothlet);
	} catch {
		// A value that refuses to be described is handed on as it is.
		return value;
	}
}

/**
 * Each run's view of an object `new` made through a class's view in the run (see `constructedView` in
 * `handlers/unified-wrapper/run`), with what it reads through and how to make the run's view of that object as another
 * reader holds it. Such a view reaches another module, or the host, as the run's view of what the object itself would
 * reach it as: the module that made the object reads its own object behind it (its own class's prototype), another
 * module its crossing.
 * @type {WeakMap<object, {made: object, remake: function(object): object, family: Array<object>}>}
 * @private
 */
const RUN_INSTANCE_VIEWS = new WeakMap();

/**
 * Whether two values stand for one object to one reader: the same value, or crossings of the same object made for
 * functions that share their views of other modules' values (see {@link crossKey}).
 * @param {*} a - A value.
 * @param {*} b - Another.
 * @returns {boolean} True when they do.
 * @private
 */
function sameCrossing(a, b) {
	if (a === b) return true;
	const left = WeakMapMethods.get(CROSSINGS, a);
	const right = WeakMapMethods.get(CROSSINGS, b);
	return left !== undefined && right !== undefined && left.original === right.original && crossKey(left.reader) === crossKey(right.reader);
}

/**
 * A run's view of an instance ({@link RUN_INSTANCE_VIEWS}) as a reader gets it: the run's view of what the object it
 * reads through reaches that reader as, by `convert`. The view itself when that is unchanged.
 * @param {object} value - The run's view.
 * @param {function(object): *} convert - How the object it reads through reaches the reader.
 * @returns {*} What the reader gets.
 * @private
 */
function runInstanceTo(value, convert) {
	const entry = WeakMapMethods.get(RUN_INSTANCE_VIEWS, value);
	const handed = convert(entry.made);
	return handed === entry.made ? value : entry.remake(handed);
}

/**
 * Each crossing view (see {@link crossView}), with the value it stands over, who it was handed to, and the
 * module the value came from.
 * @type {WeakMap<object, {original: object, reader: object, from: object|null, slothlet: object}>}
 * @private
 */
const CROSSINGS = new WeakMap();

/**
 * The crossing views made of each value: its first module's held inline, any other module's by module (see
 * {@link crossKey}). Every leaf of one module gets the same view, so a value one module hands another is the
 * same value in every function of the module it reaches, as it is in plain JavaScript.
 * @type {WeakMap<object, {key: object, view: object, reader: object, others: Map<object, object>|null}>}
 * @private
 */
const CROSSING_VIEWS = new WeakMap();

/**
 * The guard's promise of each plain promise, by module, so the same promise read twice is the same promise and only
 * one reaction is ever added to the original.
 * @type {WeakMap<Promise, Map<object, Promise>>}
 * @private
 */
const CROSSED_PROMISES = new WeakMap();

/**
 * Whether the class prototype guard holds in an instance: while its permission system is on, and after it shut down
 * with the system on. A module handed a view because it may not write another module's code keeps a view, and what it
 * reads through it stays viewed: the instance ending grants it nothing.
 * @param {object|null} slothlet - The instance.
 * @returns {boolean} True when it holds.
 * @private
 */
function guardOn(slothlet) {
	const permissionManager = slothlet?.handlers?.permissionManager;
	if (!permissionManager) return false;
	return permissionManager.isEnabled?.() === true || permissionManager.wasOnAtShutdown?.() === true;
}

/**
 * The object a value the membrane handed out stands for: behind a crossing view, an inbound view, a stand-in or a reader's
 * view of a member, as far as they go. The value itself when it stands for nothing else.
 * @param {*} value - The value.
 * @returns {*} The object it stands for.
 * @private
 */
function madeOriginal(value) {
	let current = value;
	// Each step goes from a view to the object it was made over, which existed before it, so the walk ends at an object no
	// view stands over, however many views are stacked.
	while (current !== null && (typeof current === "object" || typeof current === "function")) {
		const member = behindMemberView(current);
		const behind =
			WeakMapMethods.get(CROSSINGS, current)?.original ??
			WeakMapMethods.get(INBOUND_VIEWS, current)?.original ??
			WeakMapMethods.get(STAND_IN_RECORDS, current)?.original ??
			(member !== current ? member : undefined);
		if (behind === undefined || behind === current) break;
		current = behind;
	}
	return current;
}

/**
 * The object an element of a module's Proxy array stands for, when the element is the view slothlet's stand-in of that
 * Proxy made of what the Proxy's own trap answered: the object the trap answered, one level down. Any other element
 * stays as it is: a view a module handed in, or one made as a value crossed from another module, is what the array holds.
 * @param {object} standIn - The stand-in of a module's Proxy over an array.
 * @param {*} element - What reading the element answered.
 * @returns {*} The object the trap answered, or the element itself.
 * @private
 */
function standInAnswer(standIn, element) {
	if (element === null || typeof element !== "object") return element;
	const record = WeakMapMethods.get(STAND_IN_RECORDS, standIn);
	if (record === undefined) return element;
	const crossing = WeakMapMethods.get(CROSSINGS, element);
	// Made by the stand-in for its trap's answer: it crossed out as from the node the stand-in runs as. A view of a value from
	// any other module crossed out as from that module.
	if (crossing === undefined || crossing.from !== record.owner) return element;
	const original = crossing.original;
	return original !== null && typeof original === "object" && !util.types.isProxy(original) ? original : element;
}

/**
 * Whether a value is a crossing view.
 * @param {*} value - The value.
 * @returns {boolean} True for one.
 * @private
 */
function isCrossing(value) {
	return value !== null && (typeof value === "object" || typeof value === "function") && WeakMapMethods.has(CROSSINGS, value);
}

/**
 * The value a crossing view stands over, or the value itself.
 * @param {*} value - The value.
 * @returns {*} What it stands over.
 * @private
 */
function uncross(value) {
	return isCrossing(value) ? WeakMapMethods.get(CROSSINGS, value).original : value;
}

/**
 * The module a value was seen held as itself by, when it crossed to another module through slothlet (an argument, a
 * class a construction was made for): the guard hands it back to that module as itself.
 * @type {WeakMap<object, {slothlet: object, module: string|object, wrapper: object}>}
 * @private
 */
const CROSSING_ORIGINS = new WeakMap();

/**
 * The path each prototype no node exports is held to: that of the node that first handed it on (see
 * {@link writtenPrototypeFor}). One path per prototype, so a class and its instances report the same checked
 * view whichever of the module's functions handed each of them over.
 * @type {WeakMap<object, {parts: string[], known: boolean}>}
 * @private
 */
const CROSSED_PROTOTYPE_PATHS = new WeakMap();

/**
 * Whether a module's record (see {@link makerOf}) is held for a wrapper, without making one.
 * @param {object} wrapper - A module's wrapper.
 * @returns {boolean} True when it is.
 * @private
 */
function hasMaker(wrapper) {
	const makers = WeakMapMethods.get(MAKERS, wrapper.____slothlet);
	if (!makers) return false;
	const moduleID = wrapper.____slothletInternal?.moduleID;
	return moduleID ? MapMethods.has(makers.byID, moduleID) : WeakMapMethods.has(makers.byWrapper, wrapper);
}

/**
 * What the views made for a reader are kept under: its module's record (see {@link makerOf}), one per module of
 * an instance, or the reader itself when it is no module's wrapper, or one of a module removed since (its removal under
 * way included), whose record is gone and is not made again for it.
 * @param {object} reader - Who a view is for.
 * @returns {object} The key.
 * @private
 */
function crossKey(reader) {
	if (!reader?.____slothletInternal || !reader.____slothlet) return reader;
	if (!hasMaker(reader) && reader.____slothlet.handlers?.apiManager?.isRemovedCaller?.(reader) === true) return reader;
	return viewGroup(reader);
}

/**
 * The functions of a module that share the views made of other modules' values: those the write rules answer alike
 * (the same rules name them, see `PermissionManager#writeRulesFor`). A write another module's code makes through such
 * a view, a built-in one of them hands on to run included, is held to the rules of whoever holds the view, so a view
 * is shared only where that answer is the same. Most modules have one group, the module's record itself.
 * @param {object} reader - A module's wrapper.
 * @returns {{owner: object}} The group's record: the module's record (see {@link makerOf}) for functions the
 *   rules answer as the first of its wrappers, else one record per answer, whose `owner` is the first function of it.
 * @private
 */
function viewGroup(reader) {
	const maker = makerOf(reader);
	if (maker.owner === reader) return maker;
	const permissionManager = reader.____slothlet.handlers?.permissionManager;
	if (!permissionManager) return maker;
	const rulesOf = (wrapper) => permissionManager.writeRulesFor(String(wrapper.____slothletInternal?.apiPath ?? ""));
	const mine = rulesOf(reader);
	if (mine === rulesOf(maker.owner)) return maker;
	maker.viewGroups ??= new Map();
	let group = MapMethods.get(maker.viewGroups, mine);
	if (!group) MapMethods.set(maker.viewGroups, mine, (group = { owner: reader }));
	return group;
}

/**
 * Record that `wrapper`'s module held a value as itself when it handed it on (see {@link CROSSING_ORIGINS}). A value it
 * held through a crossing view, one of slothlet's own (another module's stand-in, a node), or one already recorded, is
 * left as it is.
 * @param {*} value - The value.
 * @param {object} wrapper - The module's wrapper.
 * @returns {void}
 * @private
 */
function recordOrigin(value, wrapper) {
	if (value === null || (typeof value !== "object" && typeof value !== "function") || WeakMapMethods.has(CROSSINGS, value)) return;
	if (WeakMapMethods.has(CROSSING_ORIGINS, value) || isSlothletValue(value)) return;
	const module = moduleKey(wrapper);
	if (module !== null) WeakMapMethods.set(CROSSING_ORIGINS, value, { slothlet: wrapper.____slothlet, module, wrapper });
}

/**
 * The api path of the module a value comes from, as segments: none when no module is known.
 * @param {object|null} from - The wrapper of the module it comes from.
 * @returns {string[]} The segments.
 * @private
 */
function crossFromParts(from) {
	return from?.____slothletInternal ? filterList(splitText(String(from.____slothletInternal.apiPath ?? ""), "."), Boolean) : [];
}

/**
 * A prototype some module wrote, reached by a reader through a value another module handed it (an instance, the class,
 * the prototype held in data), as the reader gets it while the permission system is on. One whose class a node exports
 * is handed on as reading it at that path would ({@link prototypeHandedTo}). Any other is the code of the
 * module that first handed it on and is held to that module's path: the object itself to a reader that may make every
 * write there, a checked view refusing a write the reader could not make there to any other. Handed on by no known
 * module, it is held to the root, which only the host owns. Every leaf of a module gets the same view.
 * @param {object} prototype - The prototype.
 * @param {object} reader - Who reads it.
 * @param {object} slothlet - The instance.
 * @param {object|null} from - The wrapper of the module it came from.
 * @returns {object} What the reader gets.
 * @private
 */
function writtenPrototypeFor(prototype, reader, slothlet, from) {
	if (isOwnOrigin(prototype, reader)) return prototype;
	// One view per module, or per group of its functions the write rules answer alike ({@link viewGroup}): the
	// first of the group stands for all of it, and each write is still decided for the module executing it. Whether the reader holds the object itself is the reader's own answer: files loaded from one
	// folder share a module, and the one standing for it may hold what a rule refuses this one. A file a write rule
	// keeps apart from the one standing for its module gets a view of its own, so a write through it that another
	// module's code makes (a bound built-in it hands on) is still held to what the file may write.
	let standing = reader?.____slothletInternal && reader.____slothlet ? viewGroup(reader).owner : reader;
	if (standing !== reader && !asOneModule(slothlet, standing, reader)) standing = reader;
	if (knownPrototype(slothlet, prototype) !== undefined) return prototypeHandedTo(prototype, reader, slothlet);
	let site = WeakMapMethods.get(CROSSED_PROTOTYPE_PATHS, prototype);
	if (site === undefined || (!site.known && from?.____slothletInternal)) {
		site = { parts: crossFromParts(from), known: Boolean(from?.____slothletInternal) };
		WeakMapMethods.set(CROSSED_PROTOTYPE_PATHS, prototype, site);
	}
	WeakSetMethods.add(MODULE_PROTOTYPES, prototype);
	if (site.known && mayWritePath(slothlet, reader, site.parts)) return prototype;
	// A view the reader's module already holds of it, handed over as data before anything showed it to be a prototype,
	// is the object the module knows: it refuses the same writes ({@link crossAssertWrite}).
	const views = WeakMapMethods.get(CROSSING_VIEWS, prototype);
	if (views !== undefined) {
		const key = crossKey(reader);
		const held = views.key === key ? views.view : views.others == null ? undefined : MapMethods.get(views.others, key);
		if (held) return held;
	}
	return selfMemberOf(prototype, standing, slothlet, site.parts, null);
}

/**
 * The objects slothlet has seen a module use as a prototype: each link some module wrote in the prototype chain of a
 * value that crossed between modules. Such an object is that module's code wherever it is reached afterwards, handed
 * on as data included: every change to it is held to the module's write rules.
 * @type {WeakSet<object>}
 * @private
 */
const MODULE_PROTOTYPES = new WeakSet();

/**
 * Whether `reader` may make every write at a path and beneath it, as the path's owner may: it owns the path, or write
 * rules grant it the whole subtree, and no write rule could refuse it one there.
 * @param {object} slothlet - The instance.
 * @param {object} reader - A module's wrapper.
 * @param {string[]} parts - The path.
 * @returns {boolean} True when it may.
 * @private
 */
function mayWritePath(slothlet, reader, parts) {
	if (!reader?.____slothletInternal || parts.length === 0) return false;
	const verdict = slothlet.handlers.permissionManager.writeSubtree(
		String(reader.____slothletInternal.apiPath ?? ""),
		ArrayMethods.join(parts, ".")
	);
	if (verdict === "deny") return false;
	if (verdict === "grant" && !slothlet.handlers.apiManager.isRemovedCaller(reader)) return true;
	return slothlet.handlers.apiManager.ownsPath(parts, reader);
}

/**
 * Whether `reader` may make every write at the path of the module a value comes from and beneath it
 * ({@link mayWritePath}). Such a reader gets the value itself; a prototype on it of a class exported elsewhere is
 * still decided at that class's path ({@link writtenPrototypeFor}).
 * @param {object} slothlet - The instance.
 * @param {object} reader - A module's wrapper.
 * @param {object|null} from - The wrapper of the module the value comes from.
 * @returns {boolean} True when it may.
 * @private
 */
function mayWriteFrom(slothlet, reader, from) {
	if (!from?.____slothletInternal) return false;
	return mayWritePath(slothlet, reader, crossFromParts(from));
}

/**
 * Whether a value inherits, from a prototype of a module's class, a member private to that module that privacy keeps
 * from `reader` ({@link readerHoldsPrototype}): held as itself, the value would hand it over unchecked. Found by
 * descriptors alone.
 * @param {object} slothlet - The instance.
 * @param {object} reader - A module's wrapper.
 * @param {*} value - The value, a stand-in or the async runtime's context wrapper standing for the value behind it.
 * @returns {boolean} True when it does.
 * @private
 */
function inheritsPrivateKept(slothlet, reader, value) {
	if (value === null || (typeof value !== "object" && typeof value !== "function")) return false;
	const subject = crossSubject(value);
	if (util.types.isProxy(subject)) return false;
	for (let holder = Reflect.getPrototypeOf(subject), depth = 0; holder !== null && depth < 64; depth++) {
		if (util.types.isProxy(holder) || WeakSetMethods.has(INTRINSICS, engineOf(holder)) || isSharedValue(holder)) return false;
		if (knownPrototype(slothlet, holder) !== undefined) {
			const keys = Reflect.ownKeys(holder);
			for (let ofIndex = 0; ofIndex < keys.length; ofIndex++) {
				const key = keys[ofIndex];
				if (typeof key === "string" && StringMethods.charCodeAt(key, 0) === 95) return !readerHoldsPrototype(slothlet, reader, holder);
			}
		}
		holder = Reflect.getPrototypeOf(holder);
	}
	return false;
}

/**
 * Whether a value holds none of a module's code, as far as the code search ({@link searchDepth}) reaches: no function, no Proxy, no class
 * instance, no prototype a module wrote, at any depth. A stand-in and the async runtime's context wrapper stand for the
 * value behind them. Nothing of the value runs to decide.
 * @param {*} value - The value.
 * @param {object|null} slothlet - The instance, whose `permissions.search` bounds the search.
 * @returns {boolean} True for plain data.
 * @private
 */
function holdsNoCode(value, slothlet) {
	if (value === null || (typeof value !== "object" && typeof value !== "function")) return true;
	const subject = crossSubject(value);
	if (typeof subject === "function" || util.types.isProxy(subject)) return false;
	try {
		return !isCodeObject(subject) && !memberHoldsCode(subject, searchDepth(slothlet) + 1, searchBudget(slothlet));
	} catch {
		// A value that refuses to be described is taken to hold code.
		return false;
	}
}

/**
 * Whether a carrier ({@link isCarrier}) holds, as a data member at any depth within the code search ({@link searchDepth}), a
 * function that runs for the module handing it on ({@link runsForHander}).
 * @param {object} value - The carrier.
 * @param {object} from - The wrapper of the module handing it on.
 * @param {number} depth - Levels still allowed.
 * @param {{remaining: number}} budget - Properties still allowed.
 * @returns {boolean} True when it does.
 * @private
 */
function carriesHanded(value, from, depth, budget) {
	if (depth <= 0) return false;
	if (Arrays.isArray(value) && value.length > budget.remaining) return false;
	const keys = Reflect.ownKeys(value);
	budget.remaining -= keys.length;
	if (budget.remaining < 0) return false;
	for (let ofIndex = 0, ofList = keys; ofIndex < ofList.length; ofIndex++) {
		const member = Reflect.getOwnPropertyDescriptor(value, ofList[ofIndex])?.value;
		if (member === null || (typeof member !== "object" && typeof member !== "function")) continue;
		if (runsForHander(member, from)) return true;
		if (typeof member === "object" && isCarrier(member) && carriesHanded(member, from, depth - 1, budget)) return true;
	}
	return false;
}

/**
 * Whether a value a module hands on stays a view for every other module, however much the receiver may write: a
 * function that runs for the module handing it ({@link runsForHander}), and plain data holding one as a member
 * of its own at any depth within the code search ({@link searchDepth}) (`{ fn: Reflect.set, target }`), whose member reaches the receiver
 * as that function's view ({@link crossHandedMember}). Nothing of the value runs to decide: an accessor is passed
 * over.
 * @param {*} value - The value handed on.
 * @param {object|null} from - The wrapper of the module handing it on.
 * @returns {boolean} True when it stays a view.
 * @private
 */
function viewedForHander(value, from) {
	if (runsForHander(value, from)) return true;
	if (value === null || typeof value !== "object" || !from?.____slothletInternal || !isCarrier(value)) return false;
	try {
		return carriesHanded(value, from, searchDepth(from.____slothlet), searchBudget(from.____slothlet));
	} catch {
		// A value that refuses to be described is viewed.
		return true;
	}
}

/**
 * Whether, and why, a value reaches `reader` as itself by write rights. `"writer"`: the reader may make every write at
 * the path the value comes from ({@link mayWriteFrom}), as the owner may. `"written"`: the module the value
 * comes from may make every write at the reader's path, and the value holds none of that module's code
 * ({@link holdsNoCode}): what the reader hands back, or stores where that module reads it as itself, stays the
 * value, and there is no code of the module's in it for the reader to change. Neither holds across a write rule that
 * refuses the other side: a module refused a write to the other is handed views of the other's values and has its own
 * handed on as views, since what the other stores into a value it holds as itself comes back.
 * @param {object} slothlet - The instance.
 * @param {object} reader - A module's wrapper.
 * @param {object|null} from - The wrapper of the module the value comes from.
 * @param {*} value - The value.
 * @returns {"writer"|"written"|null} Why it is handed as itself, or `null` when it is viewed.
 * @private
 */
function handedAsItself(slothlet, reader, from, value) {
	if (!from?.____slothletInternal) return null;
	if (mayWriteFrom(slothlet, reader, from)) return writeDeniedWithin(slothlet, from, reader) ? null : "writer";
	if (mayWriteFrom(slothlet, from, reader) && holdsNoCode(value, slothlet))
		return writeDeniedWithin(slothlet, reader, from) ? null : "written";
	return null;
}

/**
 * {@link handedAsItself} for a value: a value that stays a view for every module it is handed to
 * ({@link viewedForHander}) never reaches one as itself, and nor does an instance inheriting members private to
 * a module that privacy keeps from the reader ({@link inheritsPrivateKept}), however much it may write.
 * @param {*} value - The value.
 * @param {object} slothlet - The instance.
 * @param {object} reader - A module's wrapper.
 * @param {object|null} from - The wrapper of the module the value comes from.
 * @returns {"writer"|"written"|null} Why it is handed as itself, or `null` when it is viewed.
 * @private
 */
function handedAsItselfFor(value, slothlet, reader, from) {
	if (viewedForHander(value, from)) return null;
	const itself = handedAsItself(slothlet, reader, from, value);
	return itself !== null && inheritsPrivateKept(slothlet, reader, value) ? null : itself;
}

/**
 * Whether a write rule refuses `reader` a write somewhere in the subtree of a module of its own module id: modules
 * loaded from one folder share an id and own each other's paths, but a deny rule between them still holds, so what one
 * hands the other is viewed like another module's.
 * @param {object} slothlet - The instance.
 * @param {object} reader - A module's wrapper.
 * @param {object} from - The wrapper of the module the value comes from, of the same module id.
 * @returns {boolean} True when a rule refuses it.
 * @private
 */
function writeDeniedWithin(slothlet, reader, from) {
	if (reader === from) return false;
	const parts = crossFromParts(from);
	if (parts.length === 0) return false;
	return (
		slothlet.handlers.permissionManager.writeSubtree(String(reader.____slothletInternal.apiPath ?? ""), ArrayMethods.join(parts, ".")) ===
		"deny"
	);
}

/**
 * Whether two wrappers are of one module with nothing between them: the same module id, and no write rule refusing
 * either one a write in the other's subtree. What such a pair hands each other is handed as it is; a pair with a deny
 * rule between them is handed views in both directions, since what one stores into the other's value comes back.
 * @param {object} slothlet - The instance.
 * @param {object|null} a - A wrapper.
 * @param {object|null} b - Another.
 * @returns {boolean} True when they are.
 * @private
 */
function asOneModule(slothlet, a, b) {
	if (a === b) return true;
	if (!sameModule(a, b)) return false;
	return !writeDeniedWithin(slothlet, a, b) && !writeDeniedWithin(slothlet, b, a);
}

/**
 * Whether an object whose internal data holds no references ({@link isOpaqueData}) holds nothing else either,
 * so it can be handed on as it is: its prototype is the language's or Node's own, and it has no member of its own beyond
 * what its kind gives it. A typed array's members under string keys are read only where `permissions.gating.buffers`
 * asks for it: listing them lists every index, which costs milliseconds on a buffer of any size. Otherwise only its
 * prototype and its symbol keys are checked.
 * @param {object} value - Such an object.
 * @param {object|null} slothlet - The instance it crosses in.
 * @returns {boolean} True when nothing but its own data can be reached through it.
 * @private
 */
function isPristineData(value, slothlet) {
	const prototype = Reflect.getPrototypeOf(value);
	if (prototype !== null && !WeakSetMethods.has(INTRINSICS, engineOf(prototype)) && !isSharedValue(prototype)) return false;
	const types = util.types;
	if (types.isArrayBufferView(value) && !types.isDataView(value)) {
		if (Objects.getOwnPropertySymbols(value).length !== 0) return false;
		const listed = slothlet?.config?.permissions?.gating?.buffers;
		if (listed !== true && typeof listed !== "number") return true;
		// Past the cap the array is not listed, as with the option off.
		if (listed !== true && Reflect.apply(TYPED_ARRAY_BYTE_LENGTH, value, []) > listed * 1024) return true;
		// Its own keys are its indices, then any member stored under another name.
		return Reflect.ownKeys(value).length === Reflect.apply(TYPED_ARRAY_LENGTH, value, []);
	}
	const keys = Reflect.ownKeys(value);
	if (keys.length === 0) return true;
	if (types.isRegExp(value)) return keys.length === 1 && keys[0] === "lastIndex";
	if (types.isBoxedPrimitive(value) && typeof ObjectMethods.valueOf(value) === "string") {
		// A boxed string's own keys are its indices and its length.
		return keys.length === ObjectMethods.valueOf(value).length + 1 && keys[keys.length - 1] === "length";
	}
	return false;
}

/**
 * Whether an object's internal data holds no reference to another object: a date, a regular expression, a buffer, a
 * typed array, a `DataView`, or a boxed primitive.
 * @param {object} value - An object that is not a Proxy.
 * @returns {boolean} True for one.
 * @private
 */
function isOpaqueData(value) {
	const types = util.types;
	return (
		types.isDate(value) ||
		types.isRegExp(value) ||
		types.isAnyArrayBuffer(value) ||
		types.isArrayBufferView(value) ||
		types.isBoxedPrimitive(value)
	);
}

/**
 * Whether an object is the own prototype of a class some module or the host wrote (`C.prototype`), told by
 * descriptors alone: its `constructor` is a function whose `prototype` is the object. The language's and packages'
 * own prototypes are not.
 * @param {object} value - An object that is not a Proxy.
 * @returns {boolean} True for such a prototype.
 * @private
 */
function isWrittenClassPrototype(value) {
	if (WeakSetMethods.has(INTRINSICS, engineOf(value)) || isSharedValue(value) || isSlothletValue(value)) return false;
	const constructor = Reflect.getOwnPropertyDescriptor(value, "constructor")?.value;
	return typeof constructor === "function" && Reflect.getOwnPropertyDescriptor(constructor, "prototype")?.value === value;
}

/**
 * The guard's promise of a plain promise another module handed on: it settles as the promise does, with what it
 * settles to crossed for the reader. The same promise for the same module every time.
 * @param {Promise} promise - The promise.
 * @param {object} reader - Who it reaches.
 * @param {object} slothlet - The instance.
 * @param {object|null} from - The wrapper of the module it comes from.
 * @returns {Promise} The guard's promise.
 * @private
 */
function crossPromise(promise, reader, slothlet, from) {
	const key = crossKey(reader);
	let byKey = WeakMapMethods.get(CROSSED_PROMISES, promise);
	const existing = byKey == null ? undefined : MapMethods.get(byKey, key);
	if (existing) return existing;
	// Slothlet's own reaction, so the crossed promise counts as handled whenever the module's promise does (#745).
	const crossed = ownDerive(
		promise,
		(settled) => crossTo(settled, reader, slothlet, from),
		(reason) => {
			throw crossTo(reason, reader, slothlet, from);
		},
		slotThen
	);
	if (!byKey) WeakMapMethods.set(CROSSED_PROMISES, promise, (byKey = new Map()));
	MapMethods.set(byKey, key, crossed);
	return crossed;
}

/**
 * Whether a value another module hands on is seen by its reader through a crossing view while the permission system is
 * on: any object or function that holds, or can later be given, a reference to another object. Primitives, the
 * language's own objects and functions, packages' and slothlet's own values, slothlet's views, and objects whose
 * internal data holds no references and that hold nothing else (dates, regular expressions, buffers, typed arrays, boxed
 * primitives, see {@link isPristineData}) pass as they are. A stand-in of another module's code is viewed like
 * the code it stands for.
 * @param {object|Function} value - The value.
 * @param {object|null} [slothlet] - The instance it crosses in, whose `permissions.gating.buffers` decides whether a
 *   typed array's own keys are listed.
 * @returns {boolean} True when it is viewed.
 * @private
 */
function needsCrossing(value, slothlet = null) {
	if (typeof value === "object" && runtime_unwrapClassInstance(value) !== value) return true;
	if (WeakMapMethods.has(STAND_IN_RECORDS, value)) return true;
	if (WeakSetMethods.has(INTRINSICS, engineOf(value)) || isSlothletValue(value) || isSharedValue(value)) return false;
	if (
		WeakMapMethods.has(SELF_MEMBER_VIEWS, value) ||
		WeakMapMethods.has(SELF_VIEW_NODES, value) ||
		WeakSetMethods.has(GUARD_VIEWS, value) ||
		WeakMapMethods.has(INBOUND_VIEWS, value)
	)
		return false;
	if (resolveWrapper(value) !== null || WeakMapMethods.has(capturedViewChildren, value) || isFrameworkInternal(value)) return false;
	if (typeof value === "function") return util.types.isProxy(value) || !isBuiltinFunction(value);
	if (util.types.isProxy(value)) return true;
	if (isOpaqueData(value)) return !isPristineData(value, slothlet);
	return true;
}

/**
 * What a value reaches `reader` as when another module hands it on while the permission system is on (the class
 * prototype guard): the reader may change data it is handed, but never the code of a module it may not write, however
 * it gets to it. A prototype a module wrote is checked ({@link writtenPrototypeFor}); any other object or
 * function, a stand-in of another module's code included, is a crossing view ({@link crossView}) through which
 * every value read later — an instance, the class, a member the owner stored after handing the object on — reaches the
 * reader the same way. The host, the module the value came from, a module that may make every write at the path it
 * comes from, and every reader while the system is off get the value itself; a crossing view handed on again is decided
 * anew for whoever it reaches. Where the value cannot be
 * described it is viewed, never handed on as it is.
 * @param {*} value - The value.
 * @param {object|null|undefined} reader - Who it reaches: a module's wrapper, the host (`null` or {@link HOST_READER}),
 *   or {@link SEALED_SHELL_READER} for a holder not known yet.
 * @param {object|null} slothlet - The instance it crosses in, when known.
 * @param {object|null} [from] - The wrapper of the module it comes from, when known.
 * @returns {*} What the reader gets.
 * @private
 */
function crossTo(value, reader, slothlet, from = null) {
	if (value === null || (typeof value !== "object" && typeof value !== "function")) return value;
	// A run's view of an instance reaches the reader as the run's view of what the object itself reaches it as.
	if (WeakMapMethods.has(RUN_INSTANCE_VIEWS, value)) return runInstanceTo(value, (made) => crossTo(made, reader, slothlet, from));
	const crossing = WeakMapMethods.get(CROSSINGS, value);
	if (crossing) {
		value = crossing.original;
		from = crossing.from ?? from;
		slothlet ??= crossing.slothlet;
	}
	// A prototype's handle is the same object to every reader, and decides each access itself; code nothing could refuse
	// an access through it, the host among them, gets the object behind it.
	if (isPrototypeHandle(value)) return prototypeForHolder(slothlet, reader, value);
	if (reader === null || reader === undefined || reader === HOST_READER) return value;
	slothlet ??= reader?.____slothlet ?? from?.____slothlet ?? null;
	if (!guardOn(slothlet)) return value;
	const isModule = Boolean(reader.____slothletInternal);
	// A class instance a node holds, handed back by one of its own methods, stands for its node (#625): the reader gets
	// its view of the node, whose own write rule holds.
	if (isModule && typeof value === "object" && WeakMapMethods.has(SELF_INSTANCE_NODES, runtime_unwrapClassInstance(value)))
		return selfView(value, reader);
	// A stand-in comes from the module that made it. One of the reader's own module stays the stand-in here, as it is
	// between two functions of one module; handed in as an argument it becomes the value again (see handIn).
	const record = WeakMapMethods.get(STAND_IN_RECORDS, value);
	if (record) from ??= record.owner;
	// The async runtime's context wrapper of a class instance (#328) stands for the instance: the reader's own module's
	// comes back as the instance it made; another module's comes from that module.
	const creator = typeof value === "object" ? runtime_classInstanceCreator(value) : null;
	if (creator !== null) {
		if (isModule && asOneModule(slothlet, creator, reader)) return runtime_unwrapClassInstance(value);
		from ??= creator;
	}
	if (isModule && from !== null && asOneModule(slothlet, from, reader)) return value;
	// A function of the language's own a module handed over, handed on again, still runs for the module that handed it.
	if (crossing?.handed && isModule) return handedView(value, reader, slothlet, from);
	// A value the reader's own module held as itself when it handed it on comes back to it as itself.
	if (isOwnOrigin(value, reader)) return value;
	// A view already made of it for the reader's module is what the module holds, except in a function of the module
	// that may write everything at the path the value comes from: the view was made for another of the module's
	// functions, and this one gets the value itself, as it would have had it read the value first.
	const views = WeakMapMethods.get(CROSSING_VIEWS, value);
	if (views !== undefined) {
		const key = crossKey(reader);
		const held = views.key === key ? views.view : views.others == null ? undefined : MapMethods.get(views.others, key);
		if (held) {
			if (!isModule) return held;
			// The function the view was made for, and each one decided since, was refused the value itself already.
			// That answer holds for the rules it was given under: a rule added or removed since (or the system switched
			// off and on) has every function decided again.
			const state = WeakMapMethods.get(CROSSINGS, held);
			const epoch = slothlet.handlers.permissionManager.ruleEpoch;
			if (state.epoch !== epoch) {
				state.epoch = epoch;
				state.readerDecided = false;
				state.decided = null;
			}
			if (state.reader === reader ? state.readerDecided : state.decided ? WeakSetMethods.has(state.decided, reader) : false) return held;
			const itself = handedAsItselfFor(value, slothlet, reader, from);
			if (itself !== null) {
				if (itself === "writer") recordOrigin(value, from);
				return value;
			}
			if (state.reader === reader) state.readerDecided = true;
			else WeakSetMethods.add((state.decided ??= new WeakSet()), reader);
			return held;
		}
	}
	try {
		// A prototype handed out for a holder not known yet is decided for this one.
		const sealed = WeakMapMethods.get(SELF_MEMBER_VIEWS, value);
		if (sealed?.reader === SEALED_SHELL_READER) value = sealed.value;
		// The async runtime's context wrapper of a class instance (#328), and a stand-in, stand for a value: what it is
		// decides.
		const plain = record ? record.original : runtime_unwrapClassInstance(value);
		if (plain !== null && typeof plain === "object" && !util.types.isProxy(plain)) {
			if (WeakSetMethods.has(MODULE_PROTOTYPES, plain) || knownPrototype(slothlet, plain) !== undefined || isWrittenClassPrototype(plain))
				return writtenPrototypeFor(plain, reader, slothlet, from);
		}
		if (!needsCrossing(value, slothlet)) return value;
		// A module that may write everything at the path the value comes from gets the value itself, as the owner does.
		// Handed back to the module it came from, it is that module's own value again. A module the value's module may
		// write gets a view all the same: the value's code is still its module's.
		// A function that runs no module's code is the module's that hands it on, however much the reader may write: it
		// stays a view, so what it writes is that module's to write too ({@link crossRun}).
		const itself = isModule ? handedAsItselfFor(value, slothlet, reader, from) : null;
		if (itself !== null) {
			if (itself === "writer") recordOrigin(value, from);
			return value;
		}
		// A promise the other module holds is viewed like any other object, not followed: no reaction is added to it
		// until the reader adds one through the view (`then`, `catch`, `await`), so whether its rejection counts as
		// handled is what the owner and the reader made it, as in plain JavaScript.
		if (record && typeof value === "object" && util.types.isPromise(value)) return crossPromise(value, reader, slothlet, from);
		return crossView(value, reader, slothlet, from);
	} catch (error) {
		// A refusal is the reader's answer. Anything else (a value that refuses to be described, a stack with no room
		// left) leaves the value undecided: it is viewed, never handed on as it is.
		if (inherits(error, SlothletError)) throw error;
		return crossView(value, reader, slothlet, from);
	}
}

/**
 * Record the prototypes some module wrote in the chain of a value crossing between modules (see
 * {@link MODULE_PROTOTYPES}). Only the chain is read, which runs none of the value's code; a Proxy in it, the
 * language's own prototypes and those of Node's and slothlet's own values end the walk.
 * @param {object|Function} value - The value crossing, not a Proxy.
 * @returns {void}
 * @private
 */
function notePrototypes(value) {
	for (let link = Reflect.getPrototypeOf(value), depth = 0; link !== null && depth < 64; depth++) {
		if (
			WeakSetMethods.has(INTRINSICS, engineOf(link)) ||
			WeakSetMethods.has(MODULE_PROTOTYPES, link) ||
			util.types.isProxy(link) ||
			isSharedExport(link)
		)
			return;
		if (isSlothletValue(link)) return;
		WeakSetMethods.add(MODULE_PROTOTYPES, link);
		link = Reflect.getPrototypeOf(link);
	}
}

/**
 * A crossing view (see {@link crossTo}): the value to every reflection, read and written through, with every
 * value read from it — a member, a prototype, a call's result or error, a member of a `Map` or `Set`, a `WeakRef`'s
 * target — reaching the reader as values another module hands on do, and every value the reader puts into it reaching
 * the module the value came from the same way. The view is lazy: nothing is searched when it is made, so a member the
 * owner stores later is seen as well. It stands over a shadow kept in step with the value for what the language fixes.
 * Data members stay the reader's to change; the value's code does not ({@link crossAssertWrite}).
 * @param {object|Function} original - The value.
 * @param {object} reader - Who it reaches.
 * @param {object} slothlet - The instance.
 * @param {object|null} from - The wrapper of the module it comes from.
 * @param {boolean} [handed] - A function of the language's or Node's own handed on as an argument
 *   ({@link handedView}), which keeps its views itself.
 * @returns {object|Function} The view, the same one for the same value and module every time.
 * @private
 */
function crossView(original, reader, slothlet, from, handed = false) {
	// The views of a value: its first module's held inline, any other module's in a map made only then.
	const key = crossKey(reader);
	const views = handed ? null : WeakMapMethods.get(CROSSING_VIEWS, original);
	if (views != null) {
		if (views.key === key) return views.view;
		const other = views.others == null ? undefined : MapMethods.get(views.others, key);
		if (other) return other;
	}
	const isFunction = typeof original === "function";
	// What the value inherits from that a module wrote is that module's code from here on, however it is reached.
	if (!util.types.isProxy(original)) notePrototypes(original);
	const shadow = isFunction
		? isConstructor(original)
			? FunctionMethods.bind(function () {}, null)
			: () => {}
		: Arrays.isArray(original)
			? []
			: Objects.create(CROSSING_SHADOW_PROTOTYPE);
	// `util.inspect` reads a Proxy's target, never its traps: the hook has to be the shadow's own, or inherited by it.
	if (CROSSING_INSPECT !== null && (isFunction || Arrays.isArray(original)))
		Reflect.defineProperty(shadow, INSPECT_CUSTOM, {
			__proto__: null,
			value: CROSSING_INSPECT,
			configurable: true,
			writable: true,
			enumerable: false
		});
	const state = {
		original,
		reader,
		slothlet,
		from,
		view: null,
		onOriginal: null,
		methods: null,
		pinned: false,
		// The function the view is made for was just refused the value itself, under the rules as they are now.
		epoch: slothlet?.handlers?.permissionManager?.ruleEpoch ?? 0,
		readerDecided: true,
		decided: null,
		handed
	};
	// A brand call on a crossing view of a built-in data object runs the language's member on the value, as one of the
	// language's methods read through the view does (crossEngineMethod): arguments crossed in, results crossed out.
	// A value that is itself a front of this copy (a stand-in of a module's built-in, a class instance's wrapper, a node)
	// answers through its own record, with the arguments crossed in and what it answers (or throws) crossed out.
	const view = !standsForData(original)
		? new NativeProxy(shadow, CROSSING_HANDLER)
		: enrollFront(shadow, CROSSING_HANDLER, () => ({
				kind: () => {
					const record = recordOf(original);
					return record === undefined ? registryKind(original) : Reflect.apply(record.kind, record, []);
				},
				answer: (key, args, front) => {
					if (recordOf(original) === undefined) return NOT_ANSWERED;
					let answer;
					try {
						answer = forwardCall(
							original,
							front,
							key,
							mapList(args, (arg) => crossIn(state, arg))
						);
					} catch (error) {
						throw crossOut(state, error);
					}
					return answer === UNHANDLED ? answer : crossOut(state, answer);
				},
				method: (prop, fn) => crossEngineMethod(state, fn) ?? undefined,
				getter: (prop, get) => {
					if (!crossRunsOnOriginal(state)) return UNHANDLED;
					let answer;
					try {
						answer = Reflect.apply(get, original, []);
					} catch (error) {
						throw crossOut(state, error);
					}
					return crossOut(state, answer);
				},
				// A static whose receiver is argument 0 (`Atomics.*`) runs on the value as the language's methods read through
				// the view do (crossEngineMethod): the rest of its arguments crossed in, what it answers crossed out.
				static: (entry, args) => {
					if (!crossRunsOnOriginal(state)) return UNHANDLED;
					const handed = mapList(args, (arg) => crossIn(state, arg));
					handed[0] = original;
					let answer;
					try {
						answer = Reflect.apply(entry.fn, undefined, handed);
					} catch (error) {
						throw crossOut(state, error);
					}
					return crossOut(state, answer);
				},
				// A typed array or `DataView` built over the buffer is built over the buffer itself, as in plain JavaScript: the
				// reader's own object over memory it reads and writes through the view anyway. A value that is itself a front
				// of this copy builds through its own record.
				construct: (name, args, newTarget) => {
					const native = viewConstructor(name);
					if (native === undefined) return UNHANDLED;
					const handed = mapList(args, (arg, index) => (index === 0 ? arg : crossIn(state, arg)));
					try {
						if (recordOf(original) !== undefined) return forwardConstruct(original, state.view, name, handed, newTarget);
						if (!isBufferKind(registryKind(original)) || !crossRunsOnOriginal(state)) return UNHANDLED;
						handed[0] = original;
						return Reflect.construct(native, handed, newTarget);
					} catch (error) {
						throw crossOut(state, error);
					}
				}
			}));
	state.view = view;
	WeakMapMethods.set(CROSSING_STATES, shadow, state);
	WeakMapMethods.set(CROSSINGS, view, state);
	if (handed) return view;
	if (views == null) WeakMapMethods.set(CROSSING_VIEWS, original, { key, view, reader, others: null });
	else MapMethods.set((views.others ??= new Map()), key, view);
	return view;
}

/**
 * The state of each crossing view, by its shadow (see {@link crossView}). `onOriginal` is whether the
 * language's and Node's own methods run on the value itself ({@link crossRunsOnOriginal}), told when first
 * asked; `methods` holds those methods as the view hands them out; `pinned` is whether the shadow holds anything;
 * `readerDecided` is whether the function the view was made for was found not to be handed the value itself, and
 * `decided` holds the other functions of its module found so, both under the rules as they were at `epoch` (the
 * permission manager's `ruleEpoch`): a rule change since has each decided again.
 * @type {WeakMap<object, {original: object, reader: object, slothlet: object, from: object|null, view: object, onOriginal: boolean|null, methods: WeakMap<Function, Function>|null, pinned: boolean, epoch: number, readerDecided: boolean, decided: WeakSet<object>|null}>}
 * @private
 */
const CROSSING_STATES = new WeakMap();

/**
 * A value read through a crossing view, as its reader gets it.
 * @param {object} state - The view's state.
 * @param {*} member - The value.
 * @returns {*} What the reader gets.
 * @private
 */
function crossOut(state, member) {
	if (member === null || (typeof member !== "object" && typeof member !== "function")) return member;
	return crossTo(member, state.reader, state.slothlet, state.from);
}

/**
 * A value the reader puts into the value behind a crossing view, as the module the value came from gets it (the host,
 * when none is known).
 * @param {object} state - The view's state.
 * @param {*} member - The value.
 * @returns {*} What is stored.
 * @private
 */
function crossIn(state, member) {
	if (member === null || (typeof member !== "object" && typeof member !== "function")) return member;
	if (member === state.view) return state.original;
	return crossTo(member, state.from ?? HOST_READER, state.slothlet, state.reader?.____slothletInternal ? state.reader : null);
}

/**
 * A descriptor of the value behind a crossing view, as the view reports it.
 * @param {object} state - The view's state.
 * @param {PropertyDescriptor|undefined} descriptor - The descriptor.
 * @returns {PropertyDescriptor|undefined} The reported descriptor.
 * @private
 */
function crossDescribe(state, descriptor) {
	if (!descriptor) return descriptor;
	const result = { ...descriptor };
	if ("value" in descriptor) result.value = crossOut(state, descriptor.value);
	else {
		if ("get" in descriptor) result.get = crossOut(state, descriptor.get);
		if ("set" in descriptor) result.set = crossOut(state, descriptor.set);
	}
	return result;
}

/**
 * Keep a crossing view's shadow in step with a member the language fixes: one the value holds fixed, or any member once
 * the shadow is closed, where what it holds is what the view has to report.
 * @param {object} shadow - The shadow.
 * @param {object} state - The view's state.
 * @param {string|symbol} prop - The member.
 * @param {PropertyDescriptor|undefined} descriptor - Its reported descriptor.
 * @returns {void}
 * @private
 */
function crossSync(shadow, state, prop, descriptor) {
	const open = Reflect.isExtensible(shadow);
	if (!descriptor) {
		if (!open) Reflect.deleteProperty(shadow, prop);
		return;
	}
	if (descriptor.configurable && open) return;
	if (!open && !Reflect.getOwnPropertyDescriptor(shadow, prop)) return;
	if (Reflect.defineProperty(shadow, prop, descriptor)) state.pinned = true;
}

/**
 * The prototype a crossing view reports: a prototype some module wrote is code, never data, whether or not a class
 * owns it, and reaches the reader checked ({@link writtenPrototypeFor}).
 * @param {object} state - The view's state.
 * @param {object|null} raw - The prototype of the value behind the view.
 * @returns {object|null} What the reader gets.
 * @private
 */
function crossPrototype(state, raw) {
	if (raw === null || (typeof raw !== "object" && typeof raw !== "function")) return raw;
	// A stand-in's prototype for a holder not known yet, and the context wrapper of one, stand for the prototype.
	const sealed = WeakMapMethods.get(SELF_MEMBER_VIEWS, raw);
	const standIn = WeakMapMethods.get(STAND_IN_RECORDS, raw);
	if (sealed?.reader === PROTOTYPE_HANDLE_READER) return raw;
	const prototype = sealed?.reader === SEALED_SHELL_READER ? sealed.value : standIn ? standIn.original : runtime_unwrapClassInstance(raw);
	if (
		typeof prototype === "object" &&
		!util.types.isProxy(prototype) &&
		!WeakSetMethods.has(INTRINSICS, engineOf(prototype)) &&
		!isSharedValue(prototype) &&
		!isSlothletValue(prototype)
	)
		return atClassSite(state.slothlet, writtenPrototypeFor(prototype, state.reader, state.slothlet, state.from));
	return crossOut(state, raw);
}

/**
 * Make a closed value's crossing view report what the language fixes: its shadow holds every member, as the reader gets
 * it, and its prototype, and is closed too. Run again for a shadow already closed, it brings the shadow up to date with
 * what the owner changed since: a member's value, or a member removed.
 * @param {object} shadow - The shadow.
 * @param {object} state - The view's state.
 * @returns {void}
 * @private
 */
function crossSettle(shadow, state) {
	const keys = Reflect.ownKeys(state.original);
	const open = Reflect.isExtensible(shadow);
	for (let ofIndex = 0, ofList = Reflect.ownKeys(shadow); ofIndex < ofList.length; ofIndex++) {
		const key = ofList[ofIndex];
		if (!ArrayMethods.includes(keys, key) && key !== INSPECT_CUSTOM) Reflect.deleteProperty(shadow, key);
	}
	for (let ofIndex = 0, ofList = keys; ofIndex < ofList.length; ofIndex++) {
		const key = ofList[ofIndex];
		if (!open && !Reflect.getOwnPropertyDescriptor(shadow, key)) continue;
		const descriptor = crossDescribe(state, Reflect.getOwnPropertyDescriptor(state.original, key));
		if (descriptor) Reflect.defineProperty(shadow, key, descriptor);
	}
	state.pinned = true;
	if (!open) return;
	Reflect.setPrototypeOf(shadow, crossPrototype(state, Reflect.getPrototypeOf(state.original)));
	Reflect.preventExtensions(shadow);
}

/**
 * Whether the language's and Node's own methods read through a crossing view run on the value itself rather than on the
 * view: an object with internal slots (a `Map`, a `Set`, a `WeakRef`, a date, an iterator, a boxed primitive), whose
 * methods work only on the object, and an instance of a class no module wrote (a `URL`, an emitter, a stream), whose
 * methods check the object they are called on. A plain object, an array and a function take them through the view.
 * @param {object} state - The view's state.
 * @returns {boolean} True when they run on the value.
 * @private
 */
function crossRunsOnOriginal(state) {
	if (state.onOriginal !== null) return state.onOriginal;
	const { original } = state;
	let answer = false;
	if (typeof original !== "function" && !util.types.isProxy(original)) {
		const types = util.types;
		answer =
			hasInternalSlots(original) ||
			isNativeIterator(original) ||
			types.isMapIterator(original) ||
			types.isSetIterator(original) ||
			types.isGeneratorObject(original) ||
			types.isBoxedPrimitive(original);
		// A prototype of the language's or Node's own other than a plain object's or an array's: a class no module wrote,
		// or a module's subclass of one.
		for (let link = Reflect.getPrototypeOf(original), depth = 0; !answer && link !== null && depth < 64; depth++) {
			if (util.types.isProxy(link) || link === Objects.prototype || link === Arrays.prototype) break;
			if (WeakSetMethods.has(INTRINSICS, engineOf(link)) || isSharedValue(link)) answer = true;
			link = Reflect.getPrototypeOf(link);
		}
	}
	state.onOriginal = answer;
	return answer;
}

/**
 * One of the language's or Node's own methods read through a crossing view of a value they run on
 * ({@link crossRunsOnOriginal}): it runs on the value itself, its results handed on to the reader and what the
 * reader passes it handed to the module the value came from. A callback the engine calls back with what the value holds
 * gets each of those as the reader gets it. Null for any other value read.
 * @param {object} state - The view's state.
 * @param {*} fn - The value read.
 * @returns {Function|null} The method, the same each read.
 * @private
 */
function crossEngineMethod(state, fn) {
	if (typeof fn !== "function" || util.types.isProxy(fn)) return null;
	if (!(WeakSetMethods.has(INTRINSICS, engineOf(fn)) || isBuiltinFunction(fn) || isSharedExport(fn))) return null;
	if (!crossRunsOnOriginal(state)) return null;
	const { original } = state;
	state.methods ??= new WeakMap();
	let method = WeakMapMethods.get(state.methods, fn);
	if (!method) {
		const name = fn.name;
		const callsBack = SetMethods.has(SLOT_CALLBACK_METHODS, engineThenOf(fn) ?? engineOf(fn));
		// The language's member behind a registry wrapper runs, never the wrapper (#981).
		const engine = engineOf(fn);
		// A step of one of the language's own iterators answers with an object the engine makes for that step.
		const steps =
			(name === "next" || name === "return" || name === "throw") &&
			(WeakSetMethods.has(INTRINSICS, engineOf(fn)) || isBuiltinFunction(fn)) &&
			(isNativeIterator(original) ||
				util.types.isMapIterator(original) ||
				util.types.isSetIterator(original) ||
				util.types.isGeneratorObject(original));
		method = {
			[name](...args) {
				const receiver = this === state.view ? original : this;
				const handed = mapList(args, (arg) =>
					callsBack && typeof arg === "function"
						? function (...values) {
								return crossIn(
									state,
									Reflect.apply(
										arg,
										this === original ? state.view : this,
										mapList(values, (item) => crossOut(state, item))
									)
								);
							}
						: crossIn(state, arg)
				);
				let result;
				try {
					result = Reflect.apply(engine, receiver, handed);
				} catch (error) {
					throw crossOut(state, error);
				}
				// The step's result is no one's value: the reader gets a result of its own, holding what the step gave as
				// the reader gets it. Viewing the result itself would make a view for every element stepped over.
				if (steps && isStepResult(result)) return { value: crossOut(state, result.value), done: result.done };
				// An async generator's step settles to such a result: the reader's promise settles to a result of its own (#758).
				if (steps && util.types.isPromise(result)) {
					return ownReaction(
						SLOT_READERS.then,
						result,
						(settled) => (isStepResult(settled) ? { value: crossOut(state, settled.value), done: settled.done } : crossOut(state, settled)),
						(reason) => Promises.reject(crossOut(state, reason))
					);
				}
				return crossOut(state, result);
			}
		}[name];
		WeakMapMethods.set(state.methods, fn, method);
	}
	return method;
}

/**
 * The value a crossing view's members are decided on: a stand-in, and the async runtime's context wrapper, stand for
 * the value behind them.
 * @param {object|Function} original - The value behind the view.
 * @returns {object|Function} The value whose members decide.
 * @private
 */
function crossSubject(original) {
	return WeakMapMethods.get(STAND_IN_RECORDS, original)?.original ?? runtime_unwrapClassInstance(original);
}

/**
 * Whether a member of the value behind a crossing view is code of the module the value came from: a function, or an
 * accessor, that the reader's module did not put there itself.
 * @param {object} state - The view's state.
 * @param {PropertyDescriptor} descriptor - The member's descriptor on the value.
 * @returns {boolean} True for the owner's code.
 * @private
 */
function crossIsOwnersCode(state, descriptor) {
	if (!("value" in descriptor)) return true;
	const held = descriptor.value;
	if (typeof held !== "function") return false;
	// A function the reader's module stored there is the reader's to replace.
	const crossing = WeakMapMethods.get(CROSSINGS, held);
	if (crossing) return !(crossing.from !== null && state.reader?.____slothletInternal && sameModule(crossing.from, state.reader));
	return !isOwnOrigin(held, state.reader);
}

/**
 * Refuse a change through a crossing view that would change code of the module the value came from, unless whoever
 * makes it may write that module's path: the view's reader and the module executing both have to be allowed, so a
 * function another module runs for the reader gets it nothing. Data stays the reader's to change. Code is:
 *
 * - everything about a function (a class's statics, its `prototype`, its own prototype);
 * - everything about an object slothlet has seen a module use as a prototype ({@link MODULE_PROTOTYPES}), handed on
 *   as data: a member replaced, added or removed;
 * - the prototype of any value (`Object.setPrototypeOf`);
 * - a member of the value's own holding a function or accessor the reader's module did not put there (replaced,
 *   redefined or deleted), except an assignment its own setter takes;
 * - a member a prototype some module wrote holds as a function or accessor (shadowed by a member of the value's own),
 *   except an assignment its setter takes.
 * @param {object} state - The view's state.
 * @param {string|symbol|null} prop - The member changed, or null for the value as a whole.
 * @param {"set"|"define"|"delete"|"prototype"} change - The change.
 * @returns {void}
 * @throws {SlothletError} `LOOSE_SET_NOT_OWNED` or `PERMISSION_DENIED` when it is refused, `LOOSE_SET_UNATTRIBUTED` for
 *   code the live runtime cannot attribute.
 * @private
 */
function crossAssertWrite(state, prop, change) {
	const { original, slothlet } = state;
	if (!slothlet?.handlers?.apiManager?.ownershipEnforced?.()) return;
	// A stand-in, and the async runtime's context wrapper, stand for the value whose members decide.
	const subject = crossSubject(original);
	// A function, and an object some module uses as a prototype, are code whole: every member, new ones included.
	let held = typeof original === "function" || change === "prototype" || WeakSetMethods.has(MODULE_PROTOTYPES, subject);
	if (!held && !util.types.isProxy(subject)) {
		const own = Reflect.getOwnPropertyDescriptor(subject, prop);
		if (own) {
			held = crossIsOwnersCode(state, own) && !(change === "set" && !("value" in own) && typeof own.set === "function");
		} else if (change !== "delete") {
			for (let link = Reflect.getPrototypeOf(subject), depth = 0; link !== null && depth < 64; depth++) {
				if (util.types.isProxy(link) || WeakSetMethods.has(INTRINSICS, engineOf(link)) || isSharedValue(link)) break;
				const inherited = Reflect.getOwnPropertyDescriptor(link, prop);
				if (inherited) {
					const isCode = !("value" in inherited) || typeof inherited.value === "function";
					held = isCode && !(change === "set" && !("value" in inherited) && typeof inherited.set === "function");
					break;
				}
				link = Reflect.getPrototypeOf(link);
			}
		}
	}
	if (!held) return;
	const parts = crossFromParts(state.from);
	if (typeof prop === "string") listPush(parts, prop);
	const identity = slothlet.contextManager?.getCallerIdentity?.(slothlet.instanceID);
	if (identity?.unresolved) {
		throw new slothlet.SlothletError("LOOSE_SET_UNATTRIBUTED", { path: segmentsOf(ArrayMethods.join(parts, ".")) });
	}
	const writers = new Set();
	if (state.reader?.____slothletInternal) SetMethods.add(writers, state.reader);
	if (identity?.currentWrapper) {
		SetMethods.add(writers, identity.currentWrapper);
		for (let i = 0, ceilings = identityCeilings(identity); i < ceilings.length; i++) SetMethods.add(writers, ceilings[i]);
	}
	for (const writer of setValues(writers)) slothlet.handlers.apiManager.assertOwnedWrite(parts, writer);
}

/**
 * What `util.inspect` prints for a crossing view: the value behind it, printed by slothlet's own inspector, so a view
 * shows as the value does in a log. `util.inspect` calls it with the view as `this`. Nothing of the value is handed to
 * the reader but the text. Null where there is no inspector (a browser).
 * @type {Function|null}
 * @private
 */
const CROSSING_INSPECT = isNode
	? function slothlet_crossInspect(depth, options) {
			const state = WeakMapMethods.get(CROSSINGS, this);
			if (!state) return this;
			const behind = WeakMapMethods.get(STAND_IN_RECORDS, state.original)?.original ?? runtime_unwrapClassInstance(state.original);
			return util.inspect(behind, { ...options, depth: typeof depth === "number" ? depth : (options?.depth ?? 2) });
		}
	: null;

/**
 * What the shadow of a crossing view of a plain object inherits from: only the inspect hook, so making a view defines
 * nothing on its shadow.
 * @type {object}
 * @private
 */
const CROSSING_SHADOW_PROTOTYPE = Objects.create(
	null,
	CROSSING_INSPECT === null
		? {}
		: { [INSPECT_CUSTOM]: { __proto__: null, value: CROSSING_INSPECT, configurable: true, writable: true, enumerable: false } }
);

/**
 * The traps of every crossing view (see {@link crossView}), each finding its view's state by the shadow.
 * @type {ProxyHandler<object>}
 * @private
 */
const CROSSING_HANDLER = {
	get(shadow, prop, receiver) {
		const state = WeakMapMethods.get(CROSSING_STATES, shadow);
		if (state.pinned) {
			if (!Reflect.isExtensible(shadow)) crossSettle(shadow, state);
			const held = Reflect.getOwnPropertyDescriptor(shadow, prop);
			if (held && !held.configurable && "value" in held && !held.writable) return held.value;
		}
		const { original } = state;
		const own = receiver === state.view;
		// A private member the value inherits from a module's prototype is read as through that prototype.
		inheritedPrivate(state.slothlet, crossSubject(original), prop)?.refusePrivate(prop);
		// A member the language defines on a data object is read as the language defined it: one a module put in its place
		// on the language's prototype never runs on, or is handed, the value itself. A stand-in answers through its own
		// handler, which reads such a member the same way.
		const value =
			own && !util.types.isProxy(original) && isEngineMember(original, prop)
				? engineMemberValue(original, prop)
				: Reflect.get(original, prop, own ? original : receiver);
		if (value === null || (typeof value !== "object" && typeof value !== "function")) return value;
		const fixed = Reflect.getOwnPropertyDescriptor(original, prop);
		if (fixed && !fixed.configurable) crossSync(shadow, state, prop, crossDescribe(state, fixed));
		// The prototype read by its accessor is the prototype, as `Object.getPrototypeOf` reports it.
		if (prop === "__proto__" && !fixed) {
			const prototype = Reflect.getPrototypeOf(original);
			if (prototype === value || WeakMapMethods.has(STAND_IN_RECORDS, original)) return crossPrototype(state, prototype);
		}
		if (own) {
			const handed = crossHandedMember(state, prop, value);
			if (handed !== undefined) return handed;
		}
		return crossEngineMethod(state, value) ?? crossOut(state, value);
	},
	set(shadow, prop, value, receiver) {
		const state = WeakMapMethods.get(CROSSING_STATES, shadow);
		const own = receiver === state.view;
		if (own) {
			if (prop === "__proto__" && !Reflect.getOwnPropertyDescriptor(state.original, prop)) crossAssertWrite(state, null, "prototype");
			else crossAssertWrite(state, prop, "set");
		}
		const into = own ? state.original : crossIn(state, receiver);
		const done = Reflect.set(state.original, prop, crossIn(state, value), into);
		const fixed = Reflect.getOwnPropertyDescriptor(state.original, prop);
		if (fixed && (!fixed.configurable || state.pinned)) crossSync(shadow, state, prop, crossDescribe(state, fixed));
		return done;
	},
	has(shadow, prop) {
		const state = WeakMapMethods.get(CROSSING_STATES, shadow);
		if (state.pinned && !Reflect.isExtensible(shadow)) crossSettle(shadow, state);
		if (inheritedPrivate(state.slothlet, crossSubject(state.original), prop)?.privateHidden(prop)) return false;
		return Reflect.has(state.original, prop);
	},
	deleteProperty(shadow, prop) {
		const state = WeakMapMethods.get(CROSSING_STATES, shadow);
		crossAssertWrite(state, prop, "delete");
		const done = Reflect.deleteProperty(state.original, prop);
		if (done && state.pinned) Reflect.deleteProperty(shadow, prop);
		return done;
	},
	ownKeys(shadow) {
		const state = WeakMapMethods.get(CROSSING_STATES, shadow);
		if (!Reflect.isExtensible(state.original) || !Reflect.isExtensible(shadow)) crossSettle(shadow, state);
		if (!Reflect.isExtensible(shadow)) {
			// A closed shadow's members are the ones reported, in the value's order: a member pinned to the shadow while it
			// was open sits there ahead of the value's others, and the language fixes which members are reported, not their
			// order (#965).
			const held = Reflect.ownKeys(shadow);
			const inOrder = filterList(Reflect.ownKeys(state.original), (key) => ArrayMethods.includes(held, key));
			for (let ofIndex = 0; ofIndex < held.length; ofIndex++)
				if (!ArrayMethods.includes(inOrder, held[ofIndex])) listPush(inOrder, held[ofIndex]);
			return inOrder;
		}
		const keys = Reflect.ownKeys(state.original);
		if (state.pinned)
			for (let ofIndex = 0, ofList = Reflect.ownKeys(shadow); ofIndex < ofList.length; ofIndex++) {
				const key = ofList[ofIndex];
				if (!ArrayMethods.includes(keys, key) && !Reflect.getOwnPropertyDescriptor(shadow, key)?.configurable) listPush(keys, key);
			}
		return keys;
	},
	getOwnPropertyDescriptor(shadow, prop) {
		const state = WeakMapMethods.get(CROSSING_STATES, shadow);
		if (!Reflect.isExtensible(state.original) || !Reflect.isExtensible(shadow)) {
			crossSettle(shadow, state);
			return Reflect.getOwnPropertyDescriptor(shadow, prop);
		}
		const result = crossDescribe(state, Reflect.getOwnPropertyDescriptor(state.original, prop));
		crossSync(shadow, state, prop, result);
		return result;
	},
	defineProperty(shadow, prop, descriptor) {
		const state = WeakMapMethods.get(CROSSING_STATES, shadow);
		crossAssertWrite(state, prop, "define");
		// A name with the framework's prefix is absorbed as the node's own definition absorbs it (see absorbsFrameworkName).
		const absorbed = absorbsFrameworkName(shadow, prop, descriptor);
		if (absorbed !== undefined) return absorbed;
		const into = { ...descriptor };
		if ("value" in descriptor) into.value = crossIn(state, descriptor.value);
		if ("get" in descriptor) into.get = crossIn(state, descriptor.get);
		if ("set" in descriptor) into.set = crossIn(state, descriptor.set);
		const done = Reflect.defineProperty(state.original, prop, into);
		if (done) crossSync(shadow, state, prop, crossDescribe(state, Reflect.getOwnPropertyDescriptor(state.original, prop)));
		return done;
	},
	getPrototypeOf(shadow) {
		if (!Reflect.isExtensible(shadow)) return Reflect.getPrototypeOf(shadow);
		const state = WeakMapMethods.get(CROSSING_STATES, shadow);
		return crossPrototype(state, Reflect.getPrototypeOf(state.original));
	},
	setPrototypeOf(shadow, prototype) {
		const state = WeakMapMethods.get(CROSSING_STATES, shadow);
		// The prototype it already reports changes nothing.
		const reported = Reflect.isExtensible(shadow)
			? crossPrototype(state, Reflect.getPrototypeOf(state.original))
			: Reflect.getPrototypeOf(shadow);
		if (reported === prototype) return true;
		if (!Reflect.isExtensible(shadow)) return false;
		crossAssertWrite(state, null, "prototype");
		return Reflect.setPrototypeOf(state.original, crossIn(state, prototype));
	},
	isExtensible(shadow) {
		const state = WeakMapMethods.get(CROSSING_STATES, shadow);
		if (!Reflect.isExtensible(state.original)) crossSettle(shadow, state);
		return Reflect.isExtensible(shadow);
	},
	preventExtensions(shadow) {
		const state = WeakMapMethods.get(CROSSING_STATES, shadow);
		if (typeof state.original === "function") crossAssertWrite(state, null, "prototype");
		const done = Reflect.preventExtensions(state.original);
		if (done) crossSettle(shadow, state);
		return done;
	},
	apply(shadow, thisArg, args) {
		const state = WeakMapMethods.get(CROSSING_STATES, shadow);
		let result;
		try {
			const receiver = crossIn(state, thisArg);
			// A node's own function, or a module's copy of it, is a call of the node whoever runs it.
			gateLeafCopy(state.slothlet, state.original, args, receiver, true, state);
			// A function of the engine's own the runner gives one that runs for the module that handed it (a scheduler, a
			// promise's `then`) runs for that module too, whenever it is called back.
			const forHander = crossRunsForHander(state);
			const given = mapList(args, (arg) => {
				const behind = forHander ? uncross(arg) : arg;
				return forHander && runsForHander(behind, state.from)
					? handedView(behind, state.reader, state.slothlet, state.from)
					: crossIn(state, arg);
			});
			result = crossRun(state, () => Reflect.apply(state.original, receiver, given));
		} catch (error) {
			throw crossOut(state, error);
		}
		return crossOut(state, result);
	},
	construct(shadow, args, newTarget) {
		const state = WeakMapMethods.get(CROSSING_STATES, shadow);
		gateLeafCopy(state.slothlet, state.original, args, undefined, true, state);
		let target = state.original;
		if (newTarget !== state.view) {
			// A class the reader constructs for is its own: what it makes the instance's prototype is the reader's.
			target = uncross(newTarget);
			if (state.reader?.____slothletInternal && typeof target === "function") {
				recordOrigin(target, state.reader);
				const prototype = Reflect.getOwnPropertyDescriptor(target, "prototype")?.value;
				if (prototype !== null && typeof prototype === "object") recordOrigin(prototype, state.reader);
			}
		}
		let result;
		try {
			result = Reflect.construct(
				state.original,
				mapList(args, (arg) => crossIn(state, arg)),
				target
			);
		} catch (error) {
			throw crossOut(state, error);
		}
		// A function of the language's own runs no module's code: what it builds for a class of the reader's (a subclass of
		// `Date`, a foreign `new.target`) is the reader's own object, as in plain JavaScript.
		if (target !== state.original && state.reader?.____slothletInternal && crossRunsForHander(state)) recordOrigin(result, state.reader);
		return crossOut(state, result);
	}
};

/**
 * A segment no api path holds, standing for every member beneath a path in {@link readsNothingBeneath}.
 * @type {string}
 * @private
 */
const ANY_MEMBER_SEGMENT = "\u0000member";

/**
 * The api path of a node's member: the member's own name at the api root, whose path is empty.
 * @param {object} wrapper - The node's wrapper, or the api root's gate (see {@link rootGate}).
 * @param {string|symbol} prop - The member's key.
 * @returns {string} The member's path.
 * @private
 */
function memberPathOf(wrapper, prop) {
	const base = wrapper.____slothletInternal.apiPath;
	return base ? base + "." + String(prop) : String(prop);
}

/** Whether {@link MembraneLayer} has built its class: it builds one, for the wrapper's chain. @type {boolean} */
let built = false;

/**
 * Whether an instance a module constructs through a node is handed out as the node's module's under `"fast"`, as
 * under `"precise"` (see {@link instanceHoldsReads}).
 * @param {object} wrapper - The node's wrapper.
 * @returns {boolean} True when the instance is handed out as the module's.
 * @private
 */
function instanceHoldsReads(wrapper) {
	const slothlet = wrapper.____slothlet;
	const permissionManager = slothlet.handlers?.permissionManager;
	if (!permissionManager?.isEnabled?.()) return false;
	const reader = selfModuleReader(slothlet);
	if (reader === null) return false;
	if (!reader?.____slothletInternal) return true;
	return permissionManager.readMayRefuseBeneath(
		String(reader.____slothletInternal.apiPath ?? ""),
		String(wrapper.____slothletInternal.apiPath ?? "")
	);
}

/**
 * Build this layer of the wrapper class over `Base`, once (see `unified-wrapper.mjs`).
 * @param {Function} Base - The class below this layer.
 * @returns {Function} The layer's class.
 * @internal
 */
export function MembraneLayer(Base) {
	if (built) throw ownBindingsRefusal("lib/handlers/unified-wrapper/membrane", import.meta.url);
	built = true;
	return Base.layer(
		class Membrane extends Base {
			static {
				Base.define("membrane", {
					isModuleProxyMember,
					reconcileMade,
					runMirrored,
					INSPECT_CUSTOM,
					SEALED_SHELL_READER,
					behindGivenView,
					STAND_IN_RECORDS,
					methodHolderOf,
					isCallerView,
					runProxyView,
					INBOUND_VIEWS,
					searchDepth,
					searchBudget,
					attributeResult,
					noteHandedArguments,
					handedArgumentsOf,
					membrane,
					hostHandedOf,
					moduleHandedOf,
					frontingNodeNow,
					knownPrototype,
					carryTo,
					CROSSINGS,
					RUN_INSTANCE_VIEWS,
					sameCrossing,
					guardOn,
					uncross,
					readGatingOn,
					madeOriginal,
					standInAnswer,
					settledProxyMember,
					CROSSING_ORIGINS,
					recordOrigin,
					asOneModule,
					crossTo,
					ANY_MEMBER_SEGMENT,
					memberPathOf
				});
				Base.define("given", {
					asIs: givenAsIs,
					member: givenMember,
					viewOn: givenViewOn,
					results: resultViews,
					isView: isResultView,
					viewRecord: (view) => (isResultView(view) ? WeakMapMethods.get(RESULT_VIEWS, view) : undefined),
					withheld: resultWithheld,
					preWalk: resultPreWalk,
					clone: resultCloneOf,
					walkShapes: WALK_SHAPES
				});
				Base.linkLayer(this, (methods, registered) => {
					realClass = registered;
					INTRINSICS = methods.values.INTRINSICS;
					hasInternalSlots = methods.has.internalSlots;
					holdsCode = methods.holds.code;
					inheritedPrivate = methods.inherited.private;
					inherits = methods.values.inherits;
					isBindingMethod = methods.is.bindingMethod;
					isBuiltinFunction = methods.is.builtinFunction;
					isEngineMember = methods.is.engineMember;
					engineMemberValue = methods.is.engineMemberValue;
					engineOwnDescriptor = methods.is.engineOwnDescriptor;
					isCarrier = methods.is.carrier;
					isCodeObject = methods.is.codeObject;
					isConstructor = methods.is.constructor;
					isModuleProxy = methods.is.moduleProxy;
					isRefusal = methods.is.refusal;
					runViewReals = methods.run.runViewReals;
					frameworkViewTargets = methods.rules.FRAMEWORK_VIEW_TARGETS;
					isNativeIterator = methods.is.nativeIterator;
					isOwnOrigin = methods.is.ownOrigin;
					isPrototypeHandle = methods.is.prototypeHandle;
					isShared = methods.is.shared;
					isSharedValue = methods.is.sharedValue;
					isSlothletValue = methods.is.slothletValue;
					isSlotObject = methods.is.slotObject;
					isStepResult = methods.is.stepResult;
					isTerminalData = methods.is.terminalData;
					nodeAbove = methods.is.nodeAbove;
					ownsPrototype = methods.values.ownsPrototype;
					VM_NATIVE_SCRIPT = methods.values.VM_NATIVE_SCRIPT;
					VM_SCRIPT = methods.values.VM_SCRIPT;
					FUNCTION_NODES = methods.nodes.FUNCTION_NODES;
					MAKERS = methods.nodes.MAKERS;
					nodeRefOf = methods.node.refOf;
					classPrototypeSites = methods.nodes.classPrototypeSites;
					makerOf = methods.nodes.makerOf;
					moduleKey = methods.module.key;
					prototypeForHolder = methods.prototype.forHolder;
					prototypeGiven = methods.prototype.given;
					prototypeHandedTo = methods.prototype.handedTo;
					assertOwnedWrite = methods.rules.assertOwnedWrite;
					gateLeafCopy = methods.rules.gateLeafCopy;
					memberHoldsCode = methods.rules.memberHoldsCode;
					readGateDecision = methods.read.gateDecision;
					selfFormReadable = methods.read.selfFormReadable;
					dataKind = methods.values.dataKind;
					dataReadOptions = methods.values.dataReadOptions;
					nodeWrapperOf = methods.node.wrapperOf;
					nodeAtPath = methods.node.atPath;
					isModuleDataMember = methods.read.isModuleDataMember;
					codeMemberAllowed = methods.read.codeMemberAllowed;
					moduleProxyMemberOpen = methods.read.moduleProxyMemberOpen;
					readGateFor = methods.read.gateFor;
					runAsMaker = methods.run.asMaker;
					runNodeCode = methods.read.runNodeCode;
					snapshotBarrier = methods.run.snapshotBarrier;
					selfMemberView = methods.self.memberView;
					runViewNode = methods.run.runViewNode;
					runningRecord = methods.run.runningRecord;
					runningLeafOf = methods.run.runningLeafOf;
					runsForHander = methods.run.runsForHander;
					runsNoModuleCode = methods.run.runsNoModuleCode;
					capturedViewChildren = methods.captured.viewChildren;
					GIVEN_VIEWS = methods.views.GIVEN_VIEWS;
					GUARD_VIEWS = methods.views.GUARD_VIEWS;
					HOST_READER = methods.views.HOST_READER;
					PROTOTYPE_HANDLE_READER = methods.views.PROTOTYPE_HANDLE_READER;
					PROTOTYPE_PATHS = methods.views.PROTOTYPE_PATHS;
					atClassSite = methods.views.atClassSite;
					behindMemberView = methods.views.behindMemberView;
					capturedView = methods.captured.view;
					frontingNode = methods.views.frontingNode;
					permissionsOn = methods.views.permissionsOn;
					sameModule = methods.views.sameModule;
					selfMemberOf = methods.self.memberOf;
					selfModuleReader = methods.self.moduleReader;
					selfReader = methods.self.reader;
					selfView = methods.self.view;
					unwrapSelfView = methods.views.unwrapSelfView;
					privateCallResult = methods.run.privateCallResult;
					SELF_INSTANCE_NODES = methods.views.SELF_INSTANCE_NODES;
					SELF_MEMBER_VIEWS = methods.views.SELF_MEMBER_VIEWS;
					SELF_VIEW_NODES = methods.views.SELF_VIEW_NODES;
					ACTING_FOR = methods.uw.ACTING_FOR;
					isLeafFileFunction = methods.is.leafFileFunction;
					resolveWrapper = methods.uw.resolveWrapper;
					runtime_classInstanceCreator = methods.uw.runtime_classInstanceCreator;
					runtime_unwrapClassInstance = methods.uw.runtime_unwrapClassInstance;
					trustedRootOwn = methods.uw.trustedRootOwn;
					leafOfCopy = methods.uw.leafOfCopy;
					constructorReadMayRefuse = methods.nodes.constructorReadMayRefuse;
					CLASS_INSTANCES = methods.nodes.CLASS_INSTANCES;
					WELL_KNOWN_SYMBOLS = methods.values.WELL_KNOWN_SYMBOLS;
					TYPED_ARRAY_BYTE_LENGTH = methods.values.TYPED_ARRAY_BYTE_LENGTH;
					TYPED_ARRAY_LENGTH = methods.values.TYPED_ARRAY_LENGTH;
					readerHoldsPrototype = methods.nodes.readerHoldsPrototype;
					isWrapper = methods.brand.isWrapper;
				});
			}

			/**
			 * @param {object} slothlet - The instance the wrapper belongs to.
			 */
			constructor(slothlet) {
				if (new.target !== realClass) throw ownBindingsRefusal("lib/handlers/unified-wrapper/membrane", import.meta.url);
				super(slothlet);
			}

			/**
			 * The prototype a node was given, as whoever reads the node now is handed it (see {@link givenView}): the
			 * object itself to the host and while the permission system is off, and to module code its own view, the same one on
			 * every read, kept on the node's record for as long as the node has that prototype.
			 * @param {object} wrapper - The node's wrapper.
			 * @param {object|Function|null} prototype - The prototype the node was given.
			 * @param {{wrapper: object, reader: object}|null} [kept] - The access a node a module kept is making.
			 * @returns {object|Function|null} What the reader is handed.
			 * @private
			 */
			___givenPrototypeFor(prototype, kept = null) {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/membrane", import.meta.url);
				const wrapper = this;
				if (givenAsIs(prototype)) return prototype;
				const slothlet = wrapper.____slothlet;
				if (!slothlet?.handlers?.permissionManager?.isEnabled()) return prototype;
				const reader = selfModuleReader(slothlet) ?? kept?.reader ?? null;
				if (reader === null || reader === HOST_READER) return prototype;
				return givenViewOn(wrapper.____slothletInternal, wrapper, wrapper, prototype, reader, () => assertOwnedWrite(wrapper, null));
			}

			/**
			 * Construct a module's exported class or constructor function through its node (#597): the body runs as the module,
			 * as a call of the node runs, and the instance is handed out as the module's. A subclass `new` was applied to (a
			 * class extending the node) is the constructing code's, never the module's.
			 * @param {object} wrapper - The node's wrapper.
			 * @param {Function} constructor - The class or function.
			 * @param {Array<*>} args - The arguments.
			 * @param {Function} newTarget - What `new` was applied to, or the constructor itself.
			 * @returns {object} The instance.
			 * @private
			 */
			___constructAsNode(constructor, args, newTarget) {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/membrane", import.meta.url);
				const wrapper = this;

				if (!wrapper?.____slothlet?.instanceID || !wrapper.____slothlet.contextManager?.runInContext)
					return Reflect.construct(constructor, args, newTarget);
				if (!handsOutAsModule(wrapper)) {
					const instance = Reflect.construct(constructor, args, newTarget);
					// Under `"fast"` the instance is handed out as it is, unless its `constructor` would hand out a function whose
					// members the rules could refuse the module: then it is the module's, as under `"precise"`. A subclass's
					// `super()` (another `newTarget`) gets its own instance.
					if (newTarget !== constructor || !instanceHoldsReads(wrapper)) return instance;
					return handOut(makerOf(wrapper), wrapper, instance);
				}
				const maker = makerOf(wrapper);
				// The class's prototype is what `api.x.Class.prototype` reads, so its instances report that very object.
				wrapper.___exposePrototype(Reflect.getOwnPropertyDescriptor(constructor, "prototype")?.value);
				const target = newTarget === constructor ? constructor : handIn(maker, newTarget);
				if (target !== constructor && typeof target === "function") {
					const prototype = Reflect.getOwnPropertyDescriptor(target, "prototype")?.value;
					if (prototype !== null && typeof prototype === "object" && !WeakMapMethods.has(STAND_IN_RECORDS, prototype))
						WeakSetMethods.add(maker.handedIn, prototype);
				}
				return runAsMaker(
					wrapper,
					(...constructArgs) => Reflect.construct(constructor, constructArgs, target),
					undefined,
					handInAll(maker, args),
					true,
					true
				);
			}

			/**
			 * {@link crossArguments} for values handed to a module by a known caller: a call's arguments, and what slothlet
			 * itself hands a module's code for someone else (an event's payload to a listener).
			 * @param {object} wrapper - The wrapper of the module handed the values.
			 * @param {ArrayLike<*>} args - The values.
			 * @param {object|null} caller - The wrapper of the module handing them over, or null for the host.
			 * @returns {ArrayLike<*>} The values, the same list when nothing changed.
			 * @private
			 */
			___crossArgumentsFrom(args, caller) {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/membrane", import.meta.url);
				const wrapper = this;
				const slothlet = wrapper?.____slothlet;
				if (!args?.length || !slothlet?.handlers?.permissionManager?.isEnabled?.()) return args;
				if (caller !== null && asOneModule(slothlet, caller, wrapper)) return args;
				let result = args;
				for (let index = 0; index < args.length; index++) {
					let value = args[index];
					if (value === null || (typeof value !== "object" && typeof value !== "function")) continue;
					// A view the caller holds of an instance kept on a node reaches the module owning the instance's class as
					// the instance the view stands for, as the instance itself would (#1122).
					const instance = caller === null ? null : classOwnerInstance(slothlet, value, wrapper);
					if (instance !== null) {
						const view = value;
						value = instance;
						noteViewedForm(instance, view);
						if (isRawRunView(instance)) noteViewedForm(rawBehind(instance), view);
						const behind = WeakMapMethods.get(CROSSINGS, instance)?.original;
						if (behind !== undefined) noteViewedForm(behind, view);
						const original = WeakMapMethods.get(STAND_IN_RECORDS, behind ?? instance)?.original;
						if (original !== undefined) noteViewedForm(original, view);
						if (result === args) result = copyList(args);
						result[index] = value;
						// The object itself, kept as it is, or the run's view of it, is the module's own instance: it needs no crossing.
						if (behind === undefined && original === undefined) continue;
					}
					let from = caller;
					if (caller === null) {
						// The host's own values are handed in as they are. What a module's call returned to the host, passed on as it
						// is, still comes from that module.
						from = hostHandedOf(value) ?? (typeof value === "object" ? hostHandedOf(runtime_unwrapClassInstance(value)) : null) ?? null;
						if (from === null && !WeakMapMethods.has(CROSSINGS, value) && !WeakMapMethods.has(RUN_INSTANCE_VIEWS, value)) continue;
					} else {
						// What the caller holds as itself is its own: handed back to it later, it is the value again.
						recordOrigin(value, caller);
						if (typeof value === "function" && !isSlothletValue(value)) {
							const prototype = Reflect.getOwnPropertyDescriptor(value, "prototype")?.value;
							if (prototype !== null && typeof prototype === "object") recordOrigin(prototype, caller);
						}
					}
					// A function of the language's or Node's own the caller hands over runs for the caller, with its target.
					const crossed =
						from !== null && guardOn(slothlet) && runsForHander(value, from) && !WeakMapMethods.has(CROSSINGS, value)
							? handedView(value, wrapper, slothlet, from)
							: crossTo(value, wrapper, slothlet, from);
					if (crossed === value) continue;
					if (result === args) result = copyList(args);
					result[index] = crossed;
				}
				return result;
			}

			/**
			 * The arguments a call into a module is handed (see {@link handIn}): a stand-in of that module's own values
			 * comes back as the value itself, as it would in plain JavaScript (`registry.remove(registry.get(name))`); a
			 * stand-in of another module's value stays one.
			 * @param {object} wrapper - The wrapper being called.
			 * @param {Array<*>} args - The call's arguments.
			 * @returns {Array<*>} The arguments, the same array when nothing changed.
			 * @private
			 */
			___ownArguments(args) {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/membrane", import.meta.url);
				const wrapper = this;
				if (!args?.length || !wrapper?.____slothlet?.instanceID || !handsOutAsModule(wrapper)) return args;
				return handInAll(makerOf(wrapper), args, wrapper);
			}

			/**
			 * The prototype a function node reports (#667), as its function's own `[[Prototype]]` is: the engine's
			 * (`Function.prototype`, `AsyncFunction.prototype`, …) as it is, and a class of the module's (the base class a derived
			 * class extends) as the node fronting it, bound to the reading module as a read of that node is. A class of the module's
			 * no node fronts is not reported: handing it out would hand out the module's code with no node's checks around it.
			 * @param {UnifiedWrapper} wrapper - The node's wrapper.
			 * @param {Function} fn - Its function.
			 * @returns {object|Function|null} The prototype to report, or `null`.
			 * @private
			 */
			___functionNodePrototype(fn) {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/membrane", import.meta.url);
				const wrapper = this;
				const prototype = ownsPrototype(wrapper) ? wrapper.___recordedPrototype() : Objects.getPrototypeOf(fn);
				if (prototype === null || prototype === Functions.prototype) return prototype;
				// One given to the node is no part of the module's function: the host is handed it as it is, and module code its
				// own view of it (see givenView).
				if (prototypeGiven(wrapper)) return wrapper.___givenPrototypeFor(prototype);
				if (typeof prototype !== "function") {
					return memberHoldsCode(prototype, searchDepth(wrapper.____slothlet) + 1, searchBudget(wrapper.____slothlet)) ? null : prototype;
				}
				return wrapper.___functionNodeFor(prototype) ?? null;
			}

			/**
			 * The node fronting a function of the module's (see {@link FUNCTION_NODES}), bound to the module reading now as a read
			 * of that node is, or `undefined` when no node of the instance fronts it.
			 * @param {UnifiedWrapper} wrapper - A node of the instance, read now.
			 * @param {Function} fn - The function.
			 * @returns {Function|undefined} The node, or `undefined`.
			 * @private
			 */
			___functionNodeFor(fn) {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/membrane", import.meta.url);
				const wrapper = this;
				const node = nodeRefOf(FUNCTION_NODES, wrapper.____slothlet, fn);
				if (node === undefined) return undefined;
				const permissionManager = wrapper.____slothlet.handlers?.permissionManager;
				if (!permissionManager?.isEnabled() || permissionManager.isCaptureEnabled?.() === false) return node;
				const identity = wrapper.____slothlet.contextManager?.getCallerIdentity?.();
				return identity?.currentWrapper ? capturedView(node, identity.currentWrapper, true, identity.ceiling ?? null) : node;
			}
		}
	);
}
