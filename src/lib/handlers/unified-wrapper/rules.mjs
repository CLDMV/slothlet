/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/handlers/unified-wrapper/rules.mjs
 *	@Date: 2026-11-25T00:00:00-08:00 (1795593600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:42:22-08:00 (1798825342)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Rules layer of the wrapper: read gates, capabilities, ownership and standing checks, the framework's own writes and members, and access attribution.
 *
 * Upward services (from layers above this one, reached through the method table): ANY_MEMBER_SEGMENT (membrane),
 *  CROSSINGS (membrane), FRAMEWORK_MEMBERS (views), HOST_READER (views), PINNED_CODE_MEMBERS (views),
 *  PROTOTYPE_HANDLE_READER (views), RESTART_FORWARD_TRAPS (waiting), RUN_VIEWS (views), SELF_FRAMEWORK_ROOTS
 *  (views), asOneModule (membrane), behindPinnedCode (root), capturedView (views), capturedViewShadows (views),
 *  carryTo (membrane), checkedStandIn (waiting), crossArgumentsFrom (membrane), crossTo (membrane), functionOf
 *  (views), hasOwn (views), heldValue (root), memberPathOf (membrane), ownArguments (membrane), ownInstances
 *  (views), rootGate (root), runAsMaker (run), searchBudget (membrane), searchDepth (membrane), selfModuleCeilings
 *  (views), selfWriteHasStanding (views), uncross (membrane).
 * @module @cldmv/slothlet/handlers/unified-wrapper/rules
 * @internal
 */

import { treeBorrow } from "#helpers/tree-borrow";
import { segmentsOf } from "#helpers/segments";
import { internals as builtinsJoinInternals } from "#helpers/builtins-join";
import { internals as brandRecordInternals } from "#handlers/unified-wrapper/brand-record";
import { isNode, util, EventEmitter } from "#helpers/platform";
import { isCompositionLayer, layerForwards, layerHeldKeys, layerUnderlying } from "#helpers/composition";
import { SlothletError } from "#errors";
import { refuseStructureClose, refusesStructureClose, isFixedDefinition, closeKindIsStructure, aliasChain } from "#helpers/structure-close";
import { isFrameworkReservedKey } from "#helpers/reserved-keys";
import { combineCeilings, identityCeilings } from "#handlers/trusted-root";
import { absorbsFrameworkName, isFrameworkInternal, isFrameworkMarkerKey } from "#handlers/framework-internals";
import {
	ArrayMethods,
	Arrays,
	Boolean,
	concatLists,
	copyList,
	filterList,
	FunctionMethods,
	listPush,
	Map,
	mapList,
	MapMethods,
	NativeObject,
	NativeProxy,
	Number,
	Objects,
	PromiseMethods,
	Reflect,
	Set,
	SetMethods,
	setFrom,
	setToArray,
	splitText,
	String,
	StringMethods,
	Symbol,
	WeakMap,
	WeakMapMethods,
	WeakSet,
	WeakSetMethods
} from "#helpers/intrinsics";

import { ownBindingsRefusal } from "#helpers/instance-imports";
import { INSTANCE_FIELD } from "#helpers/flow-stores";
import { anyRunOpen, isRawRunView, rawBehind } from "#helpers/run-snapshot";
import { inheritsBuiltin } from "#helpers/builtin-forms";
import { internals as capabilityContextInternals } from "#helpers/capability-context";
import { checkFrameworkScript } from "#helpers/framework-hashes";
// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();

// This file's share of #helpers/builtins-join's internal bindings (taken once, as it loads).
const { engineOf } = builtinsJoinInternals("lib/handlers/unified-wrapper/rules");

// This file's share of #handlers/unified-wrapper/brand-record's internal bindings (taken once, as it loads).
const { enrollFront, objectRoute, standsForData } = brandRecordInternals("lib/handlers/unified-wrapper/rules");
const { UNATTRIBUTED_READER, loadingTopLevel } = capabilityContextInternals("lib/handlers/unified-wrapper/rules");

/**
 * Bindings of the other parts of the wrapper this file uses, taken from the wrapper's method table when the chain is
 * registered (see `WrapperBase.link`), before any wrapper exists.
 */
let trustedRootOwn,
	WALK_CODE,
	EXTRACT_MEMBERS,
	unwrapSelfView,
	moduleProxyMember,
	releaseReplacedImplRecords,
	handedLeafFunctions,
	frameDefiner,
	calledByHost,
	hostCodeStart,
	hostStartedByNames,
	readNearStack,
	runtime_codeWritersOnStack,
	leafOfCopy,
	hasOwn,
	HOST_READER,
	PROTOTYPE_HANDLE_READER,
	RUN_VIEWS,
	selfModuleCeilings,
	selfWriteHasStanding,
	ACTING_FOR,
	FRAMEWORK_MEMBERS,
	SELF_FRAMEWORK_ROOTS,
	isTerminalData,
	dataReadOptions,
	holdsAssignedData,
	isDataMemberNode,
	isBuiltinFunctionMember,
	ownHalf,
	runHeldHalf,
	PINNED_CODE_MEMBERS,
	checkedStandIn,
	behindPinnedCode,
	prototypeGiven,
	INTRINSICS,
	isSharedValue,
	isSlothletValue,
	isModuleProxy,
	moduleProxyRoute,
	isBuiltinFunction,
	makerOf,
	runAsMaker,
	searchDepth,
	searchBudget,
	holdsCode,
	nodeAtPath,
	carryTo,
	CROSSINGS,
	uncross,
	asOneModule,
	crossTo,
	functionOf,
	isArrayMember,
	ANY_MEMBER_SEGMENT,
	memberPathOf,
	rootGate,
	capturedViewShadows,
	capturedView,
	isRestartStale,
	ownObjectSite,
	ownObjectNode,
	isArrayIndex,
	SlothletTypeError,
	RESTART_FORWARD_TRAPS,
	setResyncStaleTargets,
	UnifiedWrapper,
	resolveWrapper,
	registeredWrapper,
	isWrapper,
	isClassInstance,
	inherits,
	isPrivateFunctionMember,
	hostOnInstance,
	runShared,
	hostChange,
	asHostInstanceChange,
	noteInstanceChange,
	runNodeAtPath,
	runStoredViewFor,
	nodeInCycle,
	runSelfDelegated,
	heldMemberDescriptor,
	noteMemberChange,
	madeOriginal,
	runtime_unwrapClassInstance,
	answerNode,
	answerNodesBelow,
	STAND_IN_RECORDS,
	moduleHandedOf;
/** The registered `UnifiedWrapper`: the only class this layer's constructor builds for. @type {Function|undefined} */
let realClass;

/**
 * Nodes the framework itself is writing right now, each with how many of its writes to it are open.
 *
 * Held only for the synchronous extent of one write (see {@link frameworkWrite}), never across an
 * `await`, so no module code that runs while a framework operation is suspended — the module that started
 * it, another call of the same leaf, or any other module — can find it set.
 * @type {Map<UnifiedWrapper|object, number>}
 * @private
 */
const FRAMEWORK_WRITES = new Map();

/**
 * The instances' api root proxies ({@link registerRoot}).
 * @type {WeakSet<object>}
 * @private
 */
const ROOT_PROXIES = new WeakSet();

/**
 * The segments of a node's api path, with a symbol-keyed segment put back (#936): the framework names a node under a
 * symbol key by the symbol's text, `Symbol(Symbol.toPrimitive)`, whose dot splits it as the path is split. A well-known
 * symbol is the symbol again; another symbol's text names nothing that can be found.
 * @param {string[]} parts - The path split at its dots.
 * @returns {Array<string|symbol>} The segments.
 * @private
 */
function symbolSegments(parts) {
	const segments = [];
	for (let index = 0; index < parts.length; index++) {
		const part = parts[index];
		if (StringMethods.startsWith(part, "Symbol(") && !StringMethods.endsWith(part, ")") && index + 1 < parts.length) {
			const text = part + "." + parts[index + 1];
			const name = StringMethods.slice(text, 7, -1);
			const known = StringMethods.startsWith(name, "Symbol.") ? Symbol[StringMethods.slice(name, 7)] : undefined;
			listPush(segments, typeof known === "symbol" ? known : text);
			index++;
			continue;
		}
		listPush(segments, part);
	}
	return segments;
}

/**
 * A node's expression from the api root, as the engine names it in a TypeError for the node (#1303): `api.ns` for
 * the node at `ns`, `api.ns.deep` for a member below it, `api[Symbol(…)]` for a symbol-keyed segment.
 * @param {UnifiedWrapper} wrapper - The node's wrapper.
 * @param {Array<PropertyKey>} propChain - The member chain below the node (a waiting proxy's), or none.
 * @returns {string} The expression.
 * @internal
 */
export function nodeExpression(wrapper, propChain) {
	const apiPath = wrapper.____slothletInternal.apiPath;
	const segments = concatLists(apiPath ? symbolSegments(splitText(String(apiPath), ".")) : [], propChain);
	let text = "api";
	for (let index = 0; index < segments.length; index++) {
		const segment = segments[index];
		text += typeof segment === "symbol" ? "[" + String(segment) + "]" : "." + segment;
	}
	return text;
}

/**
 * Make one write of the framework's own to a node: a mount, removal, or rebuild step of `api.add` /
 * `remove` / `reload`, or the framework fixing a node's integrity to match its module's value.
 *
 * Such a write runs through the same traps a module's `self.X.Y = …` reaches, and in whatever context the
 * operation was started from, often a module's. It is not that module's write, so the ownership rule
 * ({@link assertOwnedWrite}) lets it through, for this node and only while `write` runs.
 *
 * @param {object} node - The node written: a wrapper proxy or wrapper, or an instance's api root. Anything else needs
 *   no exemption.
 * @param {function(): *} write - The write; synchronous.
 * @returns {*} What `write` returns.
 * @internal
 *
 * @example
 * frameworkWrite(parent, => { parent[key] = value; });
 */
function frameworkWrite(node, write) {
	// The api root has no wrapper: its proxy stands for itself (see assertRootChange).
	const wrapper = resolveWrapper(node) ?? (WeakSetMethods.has(ROOT_PROXIES, node) ? node : null);
	if (!wrapper) return write();
	MapMethods.set(FRAMEWORK_WRITES, wrapper, (MapMethods.get(FRAMEWORK_WRITES, wrapper) ?? 0) + 1);
	try {
		return write();
	} finally {
		const open = MapMethods.get(FRAMEWORK_WRITES, wrapper) - 1;
		if (open > 0) MapMethods.set(FRAMEWORK_WRITES, wrapper, open);
		else MapMethods.delete(FRAMEWORK_WRITES, wrapper);
	}
}

/**
 * Refuse an access a module makes through an api node it was handed once its instance has shut down: the node reads,
 * lists, describes and calls nothing for it then, whatever it was allowed while the instance ran. The host reading its
 * own `api` is no module's access and is not refused here.
 * @param {object} slothlet - The instance the node belongs to.
 * @param {object} reader - Who the node was handed to.
 * @returns {void}
 * @throws {SlothletError} CONTEXT_NOT_ACTIVE_SELF once the instance has shut down, as a read of `self` then is.
 * @private
 */
function refuseEndedAccess(slothlet, reader) {
	if (reader === HOST_READER || slothlet?.____ended !== true) return;
	// A prototype's handle is the same object to every reader, and no call runs once the instance has shut down: whose
	// code makes the access is read from the stack, as for a capability (see runtime_assertCapability). The host's own
	// code (and a package's it runs) goes on as before; a module's code, and code no one accounts for, is refused.
	if (reader === PROTOTYPE_HANDLE_READER) {
		const writers = runtime_codeWritersOnStack(slothlet);
		if (writers !== null && writers.length === 0) return;
	}
	throw new slothlet.SlothletError("CONTEXT_NOT_ACTIVE_SELF", {});
}

/**
 * Record a full-isolation run's view of a node with what it reads through, so a view written into the api is stored as
 * that node, as a view `self` hands out outside a run is ({@link unwrapSelfView}).
 * @param {object} view - The run's view.
 * @param {*} real - What it reads through.
 * @returns {object} `view`.
 * @internal
 */
function registerRunView(view, real) {
	WeakMapMethods.set(RUN_VIEWS, view, real);
	return view;
}

/**
 * Refuse a change a reader's view makes to a node with no standing of its own ({@link selfWriteHasStanding}):
 * such a change is the reader's, and goes through only under a path the reader owns and may write. The host owns
 * the whole tree; code that could not be attributed owns none of it.
 *
 * @param {object} slothlet - Instance the node belongs to.
 * @param {object|null} owner - Wrapper of the node changed, or null when there is none to check against.
 * @param {object} reader - The reader the view belongs to.
 * @param {string|symbol|null} prop - Member being changed, or null for a change to the node itself.
 * @returns {void}
 * @throws {SlothletError} `LOOSE_SET_NOT_OWNED` or `PERMISSION_DENIED` for a change outside what the reader owns or may
 *   write, as an ordinary call of the reader's module gets; `CONTEXT_NOT_ACTIVE_SELF` only for a reader that could not be
 *   attributed, or a change with no node to check against.
 * @private
 */
function refuseWriteWithoutStanding(slothlet, owner, reader, prop) {
	const parts = owner ? filterList(splitText(String(owner.____slothletInternal.apiPath), "."), Boolean) : [];
	if (owner && typeof prop === "string") listPush(parts, prop);
	// With the system off only a change to the framework's own is checked (its keys on the node); disabled, none.
	// The host's reader goes through either way, so its write skips the frame read standing may make.
	if (!slothlet.handlers.apiManager.writeChecked(parts) || reader === HOST_READER) return;
	// A job of the engine's no call accounts for (a then getter the engine runs while it resolves one, #1455) writes
	// with no standing of its own, as the async runtime's ambient for the job names no module: held to the reader.
	// `selfWriteHasStanding` holds the job apart itself, so the identity is read once here.
	if (selfWriteHasStanding(slothlet)) return;
	if (reader !== UNATTRIBUTED_READER && owner) {
		// Held to the reader, the write meets the reader's write rules as well as its ownership (#625).
		if (slothlet.handlers.apiManager.mayWrite(parts, reader)) {
			slothlet.handlers.apiManager.assertOwnedWrite(parts, reader);
			// A node the view stands for can front another node (#1394): the change lands at the fronted
			// node's real path, so the reader meets the fronted path's rules too — checked here, before the
			// fronted node's traps run, which a caller the frame cannot attribute would otherwise meet as a host
			// write. A chain of nodes fronting nodes is walked to its end; a node already passed is a cycle, and
			// the walk stops there.
			const seen = setFrom([owner]);
			let node = owner;
			for (;;) {
				const impl = node.____slothletInternal?.impl;
				const fronted = impl !== null && impl !== undefined ? resolveWrapper(impl) : null;
				if (fronted === null || SetMethods.has(seen, fronted)) break;
				SetMethods.add(seen, fronted);
				const frontedParts = filterList(splitText(String(fronted.____slothletInternal.apiPath), "."), Boolean);
				if (typeof prop === "string") listPush(frontedParts, prop);
				if (!slothlet.handlers.apiManager.writeChecked(frontedParts)) break;
				slothlet.handlers.apiManager.assertOwnedWrite(frontedParts, reader);
				node = fronted;
			}
			return;
		}
		// A change the reader may not make is refused as an ordinary call of the reader's module is: by what it does not own.
		slothlet.handlers.apiManager.assertOwnedWrite(parts, reader);
	}
	throw new slothlet.SlothletError("CONTEXT_NOT_ACTIVE_SELF", {});
}

/**
 * A view is its reader's: a write another module's code, or the host's, makes through it has to be the reader's to make
 * as well, so a function the reader hands someone to run (a bound built-in, which has no frame of the reader's) writes
 * nothing the reader could not. A write the reader's own module makes is decided for the leaf executing it alone,
 * unless a write rule keeps the two apart (files loaded from one folder share a module): then it is held to both.
 * @param {object} slothlet - The instance.
 * @param {object} reader - Who the view belongs to.
 * @param {object|null} writer - Who the write is made as: the module executing, or null for the host.
 * @param {string[]} parts - The api path written.
 * @returns {void}
 * @throws {SlothletError} `LOOSE_SET_NOT_OWNED` or `PERMISSION_DENIED` when the reader may not make the write.
 * @private
 */
function assertReaderWrite(slothlet, reader, writer, parts) {
	if (!reader?.____slothletInternal || reader === writer) return;
	if (writer !== null && asOneModule(slothlet, writer, reader)) return;
	if (!slothlet.handlers.apiManager.ownershipEnforced()) return;
	slothlet.handlers.apiManager.assertOwnedWrite(parts, reader);
}

/**
 * The name each of the framework's root members is served under on the api (`slothlet`, `shutdown`, `destroy`).
 * @type {WeakMap<object, string>}
 * @private
 */
const FRAMEWORK_MEMBER_NAMES = new WeakMap();

/**
 * The views {@link selfFrameworkView} built, per member and per reader, and the member behind each.
 * @type {WeakMap<object, WeakMap<object, object>>}
 * @private
 */
const FRAMEWORK_VIEWS = new WeakMap();

/** @type {WeakMap<object, object>} */
const FRAMEWORK_VIEW_TARGETS = new WeakMap();

/**
 * Record one of the framework's own root members of an instance's api, so module code reading it through
 * `self` is handed a view of it ({@link selfFrameworkView}).
 *
 * @param {object|Function} member - The `slothlet` namespace, `shutdown`, or `destroy`.
 * @param {object} slothlet - Instance it belongs to.
 * @param {string} name - The name it is served under on the api.
 * @returns {object|Function} `member`.
 * @internal
 *
 * @example
 * registerFrameworkMember(slothletNamespace, this.____slothlet, "slothlet");
 */
function registerFrameworkMember(member, slothlet, name) {
	if (member !== null && (typeof member === "object" || typeof member === "function")) {
		WeakMapMethods.set(FRAMEWORK_MEMBERS, member, slothlet);
		WeakMapMethods.set(FRAMEWORK_MEMBER_NAMES, member, name);
	}
	return member;
}

/**
 * Run `use` as a framework view's use on behalf of `reader`, made with no caller of its own.
 * @param {object} reader - The reader the view belongs to.
 * @param {Function} use - The use.
 * @returns {*} What `use` returns.
 * @private
 */
function asViewReader(reader, use) {
	listPush(VIEW_READER_RUNS, reader);
	try {
		return use();
	} finally {
		ArrayMethods.pop(VIEW_READER_RUNS);
	}
}

/**
 * Build (or reuse) a reader's view of a member of the framework's namespace; see {@link selfFrameworkView}.
 *
 * @param {*} member - The member.
 * @param {object} slothlet - Instance it belongs to.
 * @param {object} reader - The reader the view belongs to.
 * @param {string} path - The member's api path (`slothlet.hook`), for the refusal of a change to it.
 * @returns {*} The view, or `member` when it is no object.
 * @private
 */
function frameworkViewOf(member, slothlet, reader, path) {
	if (member === null || (typeof member !== "object" && typeof member !== "function")) return member;
	if (WeakMapMethods.has(FRAMEWORK_VIEW_TARGETS, member)) return member;
	let byReader = WeakMapMethods.get(FRAMEWORK_VIEWS, member);
	if (!byReader) {
		byReader = new WeakMap();
		WeakMapMethods.set(FRAMEWORK_VIEWS, member, byReader);
	}
	const cached = WeakMapMethods.get(byReader, reader);
	if (cached) return cached;

	// Made with no standing of its own, a use of the view is the reader's: it runs as that module. Run that
	// way it has no caller, yet it is no host call either: what pins "the caller" pins the reader instead.
	const asReader = (use) => {
		if (selfWriteHasStanding(slothlet)) return use();
		if (reader === UNATTRIBUTED_READER) {
			throw new slothlet.SlothletError("CONTEXT_NOT_ACTIVE_SELF", {});
		}
		return slothlet.contextManager.runInContext(slothlet.instanceID, () => asViewReader(reader, use), undefined, [], reader, true);
	};
	const unwrap = (value) =>
		value !== null && (typeof value === "object" || typeof value === "function")
			? (WeakMapMethods.get(FRAMEWORK_VIEW_TARGETS, value) ?? value)
			: value;
	const isFixed = (descriptor) => descriptor && "value" in descriptor && !descriptor.configurable && !descriptor.writable;
	const childPath = (prop) => (typeof prop === "string" ? `${path}.${prop}` : path);
	// Who makes a change through the view: the module executing now, or, for a change made with no standing of its
	// own, the reader; `null` for a change the host makes inside a `run()` / `scope()` it opened, which goes through as
	// it would on the member itself.
	const changeWriter = (parts) => {
		const identity = slothlet.contextManager?.getCallerIdentity?.(slothlet.instanceID);
		if (identity?.unresolved) {
			throw new slothlet.SlothletError("LOOSE_SET_UNATTRIBUTED", { path: segmentsOf(ArrayMethods.join(parts, ".")) });
		}
		// A change a job of the engine's makes, which no call accounts for (a then getter run while one resolves,
		// #1455): no standing of its own, as the async runtime's ambient for the job names no module — made as the
		// reader, not as the definer the job's answer names.
		if (identity?.currentWrapper && !identity.record?.orphanJob) return identity.currentWrapper;
		if (selfWriteHasStanding(slothlet, identity)) return null;
		if (reader === UNATTRIBUTED_READER) {
			throw new slothlet.SlothletError("CONTEXT_NOT_ACTIVE_SELF", {});
		}
		return reader;
	};
	// A module never changes the framework's namespace, unless a host rule lifted the built-in write rules (#625): with
	// the permission system on or off alike, only disabled leaves it open. Returns the module making the change.
	const refuseChange = (prop) => {
		if (!slothlet.handlers.apiManager.frameworkProtected()) return null;
		const parts = splitText(prop === null ? path : childPath(prop), ".");
		const writer = changeWriter(parts);
		// Code a caller supplied to another module's call changes it only where every module it acts for may (#597).
		if (writer !== null) {
			for (let ofIndex = 0, ofList = concatLists([writer], selfModuleCeilings(slothlet, writer)); ofIndex < ofList.length; ofIndex++) {
				const call = ofList[ofIndex];
				slothlet.handlers.apiManager.assertOwnedWrite(parts, call);
			}
		}
		return writer;
	};
	// Once the instance has shut down, the view reads, lists, describes, calls and changes nothing: it is only ever handed
	// to module code.
	const refuseEnded = () => refuseEndedAccess(slothlet, reader);
	// A brand call on a view of a namespace member that is a built-in data object runs the language's member on it as
	// the reader, as a use of the view does; a member that changes it is a change to the namespace at its path. What it
	// hands back (a result, an iterator's steps, what a callback is handed) is a view at the member's path, as the view's
	// own reads hand out what the member holds, and the member itself is the view; a view passed in is the member it
	// stands for.
	const brandRoute = () =>
		objectRoute({
			raw: () => member,
			gate: (_prop, access) => {
				refuseEnded();
				if (access !== "read" && access !== "arg0-read") refuseChange(null);
			},
			crossIn: (args) => mapList(args, unwrap),
			held: (value) => frameworkViewOf(value, slothlet, reader, path),
			around: asReader
		});
	const viewHandler = {
		get(target, prop) {
			refuseEnded();
			return asReader(() => {
				// An accessor a module placed on the namespace runs with the view as `this`, never the member behind it,
				// which acts for no reader at all (#625).
				const value = Reflect.get(target, prop, view);
				if (value === null || (typeof value !== "object" && typeof value !== "function")) return value;
				if (isFixed(Reflect.getOwnPropertyDescriptor(target, prop))) return value;
				// What the language's own prototypes give every object or function (`constructor`, `toString`) is no member of
				// the namespace: it reads as it is, as at an api node.
				if (inheritsBuiltin(target, prop)) return value;
				return frameworkViewOf(value, slothlet, reader, childPath(prop));
			});
		},
		getOwnPropertyDescriptor(target, prop) {
			refuseEnded();
			return asReader(() => {
				const descriptor = Reflect.getOwnPropertyDescriptor(target, prop);
				if (!descriptor || !descriptor.configurable) return descriptor;
				// An accessor's functions are members too: kept and called later, they run as the reader, and a
				// change to them is refused like any other.
				if (!("value" in descriptor)) {
					return {
						__proto__: null,
						...descriptor,
						get: frameworkViewOf(descriptor.get, slothlet, reader, childPath(prop)),
						set: frameworkViewOf(descriptor.set, slothlet, reader, childPath(prop))
					};
				}
				return { __proto__: null, ...descriptor, value: frameworkViewOf(descriptor.value, slothlet, reader, childPath(prop)) };
			});
		},
		apply(target, thisArg, args) {
			refuseEnded();
			// The receiver is passed as given: a view of the namespace stays the view, so a function a module placed on
			// it never gets the member behind it, which acts for no reader at all (#625).
			return asReader(() => Reflect.apply(target, thisArg, args));
		},
		construct(target, args, newTarget) {
			refuseEnded();
			return asReader(() => Reflect.construct(target, args, newTarget === view ? target : newTarget));
		},
		set(target, prop, value) {
			refuseEnded();
			refuseChange(prop);
			return asReader(() => Reflect.set(target, prop, unwrap(value)));
		},
		defineProperty(target, prop, descriptor) {
			refuseEnded();
			refuseChange(prop);
			// A name with the framework's prefix is absorbed as the node's own definition absorbs it (see absorbsFrameworkName).
			const absorbed = absorbsFrameworkName(target, prop, descriptor);
			if (absorbed !== undefined) return absorbed;
			return asReader(() => Reflect.defineProperty(target, prop, descriptor));
		},
		deleteProperty(target, prop) {
			refuseEnded();
			refuseChange(prop);
			return asReader(() => Reflect.deleteProperty(target, prop));
		},
		setPrototypeOf(target, proto) {
			refuseEnded();
			refuseChange(null);
			return asReader(() => Reflect.setPrototypeOf(target, proto));
		},
		preventExtensions(target) {
			refuseEnded();
			refuseChange(null);
			return asReader(() => Reflect.preventExtensions(target));
		},
		// `in`, and asking for the prototype or extensibility, answer as the member does while the instance runs. A bare
		// list of its names has no trap: with one the engine checks each fixed member against the member itself, which the
		// built-in rules refuse module code (a function's `prototype`). Listing with descriptors is refused above.
		has(target, prop) {
			refuseEnded();
			return Reflect.has(target, prop);
		},
		getPrototypeOf(target) {
			refuseEnded();
			return Reflect.getPrototypeOf(target);
		},
		isExtensible(target) {
			refuseEnded();
			return Reflect.isExtensible(target);
		}
	};
	const view = standsForData(member) ? enrollFront(member, viewHandler, brandRoute) : new NativeProxy(member, viewHandler);
	WeakMapMethods.set(byReader, reader, view);
	WeakMapMethods.set(FRAMEWORK_VIEW_TARGETS, view, member);
	return view;
}

/**
 * The readers a framework view is running a use for right now, with no caller of its own
 * ({@link frameworkViewOf}); innermost last.
 * @type {object[]}
 * @private
 */
const VIEW_READER_RUNS = [];

/**
 * The module a framework view runs the executing code as, when that view was used with no caller of its
 * own (a function of `self.slothlet` a module kept, called later from outside any call) (#625).
 *
 * Run that way the code has no caller, which reads as "called from the host". What pins the caller
 * (`pin.caller`) pins this module instead, so a kept function never acts as the host.
 *
 * @param {object} slothlet - Instance the executing code runs in.
 * @returns {object|null} The reader's wrapper, or null when the executing code is no such use.
 * @internal
 *
 * @example
 * const pinned = metadata.callerWrapper() ?? frameworkViewCaller(slothlet);
 */
function frameworkViewCaller(slothlet) {
	if (VIEW_READER_RUNS.length === 0) return null;
	const reader = VIEW_READER_RUNS[VIEW_READER_RUNS.length - 1];
	// Only while the reader is what executes: a callback pinned to the host that the use runs is the host.
	return slothlet.contextManager.getCallerIdentity(slothlet.instanceID)?.currentWrapper === reader ? reader : null;
}

/**
 * What a definition's `valueOf` gives for an accessor definition, which stores no value (see {@link placingTrap}).
 * @type {symbol}
 * @private
 */
const NO_STORED_VALUE = Symbol("slothlet.noStoredValue");

/**
 * A proxy trap that writes a member of `wrapper`, wrapped so ownership follows what module code stores: a node the
 * write builds for an object or function belongs to the module owning the member, and a member the write creates is
 * recorded as the writing module's own once the write stands; a deleted member a module created is no one's (see
 * {@link ApiManager#writeOwnerOf}, {@link ApiManager#recordCreated}, {@link ApiManager#forgetCreated}). Host code, the
 * framework's own writes, the build, symbol keys and framework-reserved keys are written as the trap writes them, and
 * a delete any of them makes still drops the record of a member module code created.
 *
 * @param {object} wrapper - The node whose trap it is.
 * @param {function(...*): boolean} trap - The `set`, `defineProperty` or `deleteProperty` trap.
 * @param {?function(Array<*>): *} valueOf - The value the trap's arguments store; null for a deletion.
 * @param {string} kind - What the trap writes: `set`, `define` or `delete`, as the write journal names it (#1486).
 * @returns {function(...*): boolean} The wrapped trap.
 * @private
 *
 * @example
 * const set = placingTrap(wrapper, setTrap, (args) => args[2], "set");
 */
function placingTrap(wrapper, trap, valueOf, kind) {
	const place = placingTrapOf(wrapper, trap, valueOf);
	return (...args) => {
		const journal = wrapper.____slothlet.____writeJournal;
		if (journal == null || journal.open <= 0 || journal.replaying) return FunctionMethods.apply(place, undefined, args);
		const prop = args[1];
		if ((typeof prop !== "string" && typeof prop !== "symbol") || isFrameworkReservedKey(prop) || receiverIsForeign(wrapper, args[3]))
			return FunctionMethods.apply(place, undefined, args);
		// A write made in a run's own tree is no write to the instance: only the instance's live nodes are journaled.
		const internal = wrapper.____slothletInternal;
		if ((internal.epoch ?? 0) < 0 || wrapper.____slothlet.api !== wrapper.____slothlet[INSTANCE_FIELD]("api"))
			return FunctionMethods.apply(place, undefined, args);
		// A full-isolation run's write through a node of the instance is kept in the run's own record: the node's trap hands it to
		// the run, and the instance's node is not written (see takeRunWrite).
		const heldForRun = runShared.RUN_WRITE;
		if (heldForRun !== null && heldForRun.node === wrapper && heldForRun.prop === prop)
			return FunctionMethods.apply(place, undefined, args);
		// A node not loaded yet loads first, so whether the member was there is known.
		if (internal.mode === "lazy" && !internal.state.materialized && !internal.state.inFlight) wrapper.___materialize();
		const existed = Reflect.getOwnPropertyDescriptor(wrapper, prop) !== undefined;
		const done = FunctionMethods.apply(place, undefined, args);
		if (done) {
			const entry = { wrapper, key: prop, kind, existed };
			if (kind === "set") entry.value = args[2];
			else if (kind === "define") entry.descriptor = args[2];
			listPush(journal.list, entry);
		}
		return done;
	};
}

/**
 * The ownership-following write `placingTrap` wraps (see there).
 * @param {object} wrapper - The node whose trap it is.
 * @param {function(...*): boolean} trap - The trap.
 * @param {?function(Array<*>): *} valueOf - The value the trap's arguments store; null for a deletion.
 * @returns {function(...*): boolean} The wrapped trap.
 * @private
 *
 * @example
 * const place = placingTrapOf(wrapper, setTrap, (args) => args[2]);
 */
function placingTrapOf(wrapper, trap, valueOf) {
	return (...args) => {
		// A write the language hands a receiver of its own (#1278) lands on that receiver: the node's paths are not
		// what is written, so nothing is recorded for anyone on them.
		if (receiverIsForeign(wrapper, args[3])) return FunctionMethods.apply(trap, undefined, args);
		const prop = args[1];
		const slothlet = wrapper.____slothlet;
		if (
			typeof prop !== "string" ||
			isFrameworkReservedKey(prop) ||
			MapMethods.has(FRAMEWORK_WRITES, wrapper) ||
			slothlet.____buildDepth > 0
		)
			return FunctionMethods.apply(trap, undefined, args);
		const internal = wrapper.____slothletInternal;
		const parts = filterList(splitText(String(internal.apiPath), "."), Boolean);
		listPush(parts, prop);
		const apiManager = slothlet.handlers.apiManager;
		// A member deleted drops the record of it when it was one module code created (see ApiManager#forgetCreated;
		// #1483), whoever deleted it — a module or the host — as a delete at the root does: nothing is left to own,
		// so a module no longer reads what someone else puts where its creation was, and whoever creates the member
		// anew creates it as their own.
		// A full-isolation run's change is kept by the run, not made on the node (see takeRunWrite): so is the record.
		const forRun = runShared.RUN_WRITE !== null && runShared.RUN_WRITE.node === wrapper && runShared.RUN_WRITE.prop === prop;
		if (valueOf === null) {
			if (forRun && apiManager.createdOnly(parts)) runShared.RUN_WRITE.created = null;
			const removed = FunctionMethods.apply(trap, undefined, args);
			if (removed && !forRun) apiManager.forgetCreated(parts);
			return removed;
		}
		const identity = slothlet.contextManager?.getCallerIdentity?.(slothlet.instanceID);
		const writer = identity && !identity.unresolved ? (identity.currentWrapper ?? null) : null;
		const stored = valueOf(args);
		// A definition that names no value and no accessor (`{ enumerable: false }`) holds no member to own. An
		// accessor defined on the node stores no value, but it is a member the writer creates, so it is the
		// writer's (#1736).
		if (stored === NO_STORED_VALUE && !("get" in args[2] || "set" in args[2])) return FunctionMethods.apply(trap, undefined, args);
		// The node loads first, as the trap would load it, so what it already holds is known and adopted as its own.
		if (internal.mode === "lazy" && !internal.state.materialized && !internal.state.inFlight) wrapper.___materialize();
		if (writer === null) {
			// A host write below the top is a placement only where the host's own delete holds the member absent
			// (#1710): the write-back stands above the tombstone, so removing what was added over it unwinds to
			// the write-back, not to the delete. A plain host creation at a nested path records nothing, as the
			// loaded tree reads: the base module owns what it loaded by ancestry, and a created entry here would
			// answer the nearest-registered-ancestor walk for the paths beneath, refusing the module mounted over
			// that subtree the writes that are its own — the module a merge-replace brought writing the carried
			// member it carries (#1732). The top level keeps its own rule: an assignment on self places itself
			// (see ApiManager#hostWriteOwnerOf's callers at the root).
			const ownership = slothlet.handlers.ownership;
			if (!ownership?.isHostAbsent?.(ArrayMethods.join(parts, "."))) return FunctionMethods.apply(trap, undefined, args);
			const placed = apiManager.hostWriteOwnerOf(parts);
			if (placed === null) return FunctionMethods.apply(trap, undefined, args);
			ownership?.beginRealPlacement?.();
			let written;
			try {
				written = FunctionMethods.apply(trap, undefined, args);
				if (written) apiManager.recordCreated(parts, placed.owner, stored);
			} finally {
				ownership?.endRealPlacement?.();
			}
			return written;
		}
		const placed = apiManager.writeOwnerOf(parts, writer);
		if (placed === null) return FunctionMethods.apply(trap, undefined, args);
		if (forRun && placed.created) runShared.RUN_WRITE.created = placed.owner;
		// A write that creates the member records that one creation itself; the wrap-on-set inside the write is told
		// so its construction event registers nothing beside it — one write, one record (#1736).
		const written = apiManager.placeAs(wrapper, placed.owner, () => FunctionMethods.apply(trap, undefined, args), placed.created === true);
		if (written && placed.created && !forRun)
			apiManager.recordCreated(parts, placed.owner, stored === NO_STORED_VALUE ? undefined : stored);
		return written;
	};
}

/**
 * Refuse a change a module makes below the top level of the api to a subtree it does not own (#625).
 *
 * `self.X.Y = …` reaches the wrapper at `self.X`, not the runtime `self` set trap, so the ownership rule
 * the top-level write follows ({@link ApiManager#assertOwnedWrite}) is applied here to the member's full
 * api path — or, for a change to the node itself (its prototype, its extensibility), to the node's own
 * path. The caller is the module executing now. Host code owns the whole tree, and a write the framework makes itself ({@link frameworkWrite})
 * is not the module's. A symbol key is never an api path of its own, but it is held to the same rule as a
 * string key: a change under one meets the rule of the node it is made on, so a module writes symbol-keyed
 * members only on nodes it owns.
 *
 * @param {object} wrapper - Wrapper receiving the change.
 * @param {string|symbol|null} prop - Member being written, or null for a change to the node itself.
 * @returns {boolean} Whether the write was admitted but held to the load (`"deferred"`, #2379): the caller makes it
 *   as a queued change instead of landing it on the node before it has loaded.
 * @throws {SlothletError} `LOOSE_SET_NOT_OWNED` when the executing module does not own the path, and
 *   `LOOSE_SET_UNATTRIBUTED` when the live runtime cannot tell which call is executing.
 * @private
 */
function assertOwnedWrite(wrapper, prop, operation = null) {
	if (MapMethods.has(FRAMEWORK_WRITES, wrapper)) return false;
	const parts = filterList(splitText(String(wrapper.____slothletInternal.apiPath), "."), Boolean);
	if (typeof prop === "string") listPush(parts, prop);
	return assertOwnedWriteAt(wrapper, parts, null, wrapper, true, operation) === true;
}

/**
 * Refuse a call of the node at `targetPath` to the module executing now, as a call through `self` is checked, with the path
 * the caller names: a view that stands at a path whose node has not loaded holds its parent's wrapper, whose own path is another
 * member's. Nothing is checked while the permission system is off or when the executing code cannot be told.
 *
 * @param {object} wrapper - A wrapper of the instance.
 * @param {string} targetPath - The node's api path.
 * @param {Array<*>} args - The call's arguments.
 * @returns {void}
 * @throws {SlothletError} PERMISSION_DENIED when a caller may not call it.
 * @private
 */
function enforceCallAtPath(wrapper, targetPath, args) {
	const slothlet = wrapper.____slothlet;
	const permissionManager = slothlet.handlers?.permissionManager;
	if (!permissionManager?.isEnabled()) return;
	const identity = slothlet.contextManager?.getCallerIdentity?.(slothlet.instanceID);
	if (!identity || identity.unresolved) return;
	for (let ofIndex = 0, ofList = concatLists([identity.currentWrapper], identityCeilings(identity)); ofIndex < ofList.length; ofIndex++) {
		const caller = ofList[ofIndex];
		if (caller)
			enforceCallAs(wrapper, permissionManager, caller, targetPath, identity.context ?? null, { args, target: targetPath }, false);
	}
}

/**
 * Decide a call to a node that has not loaded yet when it is made, by the path the caller names, as the call is decided once
 * the node has loaded: a call the rules refuse throws `PERMISSION_DENIED` at the call, and one they allow goes on to wait for the
 * load. Nothing is decided here, and the call is left to the decision it gets after the load, when the permission system is off,
 * when the target is a private name (module privacy needs the node's own file), when changes queued through stand-ins may move
 * the node, and when a principal a rule requires is stale (the call is then promoted, as a loaded node's is).
 * The check of a leaf's own function handed over as a value, the refusal of a removed caller, and the crossing of the arguments before
 * conditions see them are decided once the node has loaded.
 * A node a module keeps inside returned data (`(await caller.handBox()).node.peek()`) reaches a stand-in that has not loaded and is decided here like any call.
 *
 * @param {object} wrapper - The wrapper the stand-in waits for.
 * @param {string} targetPath - The api path of the node the stand-in stands for.
 * @param {Array<*>} args - The call's arguments.
 * @returns {void}
 * @throws {SlothletError} PERMISSION_DENIED when a caller may not call it.
 * @private
 */
function enforceUnloadedCall(wrapper, targetPath, args) {
	const permissionManager = wrapper.____slothlet.handlers?.permissionManager;
	if (!permissionManager?.isEnabled() || permissionManager.isPrivateTarget?.(targetPath)) return;
	if (wrapper.____slothletInternal.pendingChanges?.length) return;
	const decision = loadingCaller(wrapper.____slothlet, resolveEnforcedCaller(wrapper));
	if (decision.verdict === "allow") return;
	if (decision.verdict === "deny")
		throw new wrapper.____SlothletError("PERMISSION_DENIED", { caller: null, target: segmentsOf(targetPath) });
	const runtimeContext = decision.ctx?.context ?? null;
	const callers = concatLists([decision.callerWrapper], decision.ceilings);
	for (let ofIndex = 0; ofIndex < callers.length; ofIndex++) {
		const internal = callers[ofIndex].____slothletInternal;
		const stale = permissionManager.stalePrincipals?.(
			internal?.apiPath ?? "",
			targetPath,
			internal?.filePath ?? null,
			null,
			runtimeContext
		);
		if (stale && stale.length !== 0) return;
	}
	for (let ofIndex = 0; ofIndex < callers.length; ofIndex++) {
		enforceCallAs(wrapper, permissionManager, callers[ofIndex], targetPath, runtimeContext, { args, target: targetPath }, false);
	}
}

/**
 * The rule {@link assertOwnedWrite} applies, for a change at a full api path: the one a loaded node applies to
 * a change to its member, and a lazy stand-in to a change at the path it stands for, before the node has loaded (#653).
 *
 * @param {object} wrapper - A wrapper of the instance the change is made in.
 * @param {string[]} parts - Segments of the api path changed.
 * @param {{store: object|null|undefined, identity: object}|null} [by=null] - The module making the change, when the
 *   same synchronous call has resolved it already; `null` to resolve it here.
 * @param {object|null} [on=null] - The node the change is made on, when it answers for the paths around it (see `dataReadOptions`).
 * @param {boolean} [takesOverNode=true] - Whether the change takes the node at the path itself over (a delete or a
 *   replace does, and a member set through one does), which decides whether an unloaded target waits for the load on
 *   the private member the file may hold beneath it (#2379). The stand-in freeze's own ask takes none over — it lands
 *   on the view (#625) — and the node's own traps answer the takeover when the freeze reaches them.
 * @returns {boolean} Whether the write was admitted but held to the load (`"deferred"`, #2379 — see
 *   {@link ApiManager#assertOwnedWrite}): the caller makes it as a queued change instead of landing it.
 * @throws {SlothletError} `LOOSE_SET_NOT_OWNED`, `LOOSE_SET_UNATTRIBUTED`, or `PERMISSION_DENIED`, as
 *   {@link assertOwnedWrite}.
 * @private
 */
function assertOwnedWriteAt(wrapper, parts, by = null, on = null, takesOverNode = true, operation = null) {
	const slothlet = wrapper.____slothlet;
	if (!slothlet.handlers.apiManager.writeChecked(parts)) return false;
	// The executing call's identity, never the store's own caller field: under the live runtime that field
	// names whichever call entered last, which is not who is running once calls overlap.
	const identity = by !== null ? by.identity : slothlet.contextManager?.getCallerIdentity?.(slothlet.instanceID);
	// Code the live runtime cannot attribute to one of several suspended calls is module code with no
	// owner to check against: refused, rather than handed the host's standing.
	if (identity?.unresolved) {
		throw new wrapper.____SlothletError("LOOSE_SET_UNATTRIBUTED", { path: segmentsOf(ArrayMethods.join(parts, ".")) });
	}
	const caller = identity?.currentWrapper;
	if (!caller) {
		// No module's call runs: a module's function the host runs writes by its own module's rules (#1979).
		const writer = hostRunDefiner(slothlet, false, null, { write: true }, identity);
		if (writer !== null) return slothlet.handlers.apiManager.assertOwnedWrite(parts, writer, null, on, takesOverNode, operation);
		return false;
	}
	// Code a caller supplied to another module's call writes only where every module it acts for owns (#597).
	let deferred = false;
	for (let ofIndex = 0, ofList = concatLists([caller], identityCeilings(identity)); ofIndex < ofList.length; ofIndex++) {
		const writer = ofList[ofIndex];
		if (slothlet.handlers.apiManager.assertOwnedWrite(parts, writer, null, on, takesOverNode, operation)) deferred = true;
	}
	// A function another module handed over to run, which runs none of that module's code (a bound built-in), makes the
	// write for that module too, which has to be allowed it.
	for (let actIndex = 0; actIndex < ACTING_FOR.length; actIndex++) {
		const actor = ACTING_FOR[actIndex];
		if (actor !== caller && actor.____slothlet === slothlet) assertReaderWrite(slothlet, actor, caller, parts);
	}
	return deferred;
}

/**
 * The plain write's own decision at `parts`, for a view a refused hand-out is made for ({@link RUNNING_READER} in
 * views, #2367): the module executing, its ceilings and the calls it acts for, the host with none running — the same
 * answer a plain write of the path gets, wherever the view reached the writer from.
 * @param {object} slothlet - The instance.
 * @param {string[]} parts - Segments of the api path the write is made at.
 * @returns {void}
 * @throws {SlothletError} `LOOSE_SET_NOT_OWNED`, `LOOSE_SET_UNATTRIBUTED`, or `PERMISSION_DENIED`, as
 *   {@link assertOwnedWriteAt}.
 * @private
 */
function assertOwnedWriteRunning(slothlet, parts) {
	// The view's write decision answers for the module executing now. A module's code the host called, whose read
	// carried the view across a tick, names no caller to the call context — the frames say whose code the write is
	// (#2367), the same answer the hand-out decision took for the reader.
	const identity = slothlet.contextManager?.getCallerIdentity?.(slothlet.instanceID);
	const caller = identity?.currentWrapper ?? (identity?.unresolved ? null : runningModuleReader(slothlet));
	if (!caller) {
		assertOwnedWriteAt(rootGate(slothlet), parts, null);
		return;
	}
	// The executing module's own answer first, on its own standing: its denial is the plain write's, and no ceiling's
	// covering grant defers it (#2379) into an answer the plain write would not have given.
	assertOwnedWriteAt(rootGate(slothlet), parts, { identity: { currentWrapper: caller } });
	// Code that owns the path may still run for a call that may not (#597): every module the code acts for has to be
	// allowed the write too. A ceiling's refusal stands; its own covering grant defers its own write, not this one.
	if (identity?.currentWrapper === caller) {
		for (let ofIndex = 0, ofList = identityCeilings(identity); ofIndex < ofList.length; ofIndex++) {
			slothlet.handlers.apiManager.assertOwnedWrite(parts, ofList[ofIndex]);
		}
	}
}

/**
 * The access a node a module kept is making into the node it stands for, while it makes it: that node, and the
 * module the kept node reads for. Read once, by the check of that node it is making (see
 * {@link resolveEnforcedCaller}).
 * @type {{wrapper: object, reader: object}|null}
 * @private
 */
const rulesShared = {
	__proto__: null,
	capturedAccess: null,
	describingAsHeld: null,
	handedEntry: null
};

/**
 * The access a node a module kept is making through a getter of the node it stands for, while it makes it: that node,
 * and the module the kept node reads for. Taken once, by the getter's own check (see `runAccessor`), and set only for
 * the length of one read by {@link withKeptAccessorRead}.
 * @type {{wrapper: object, reader: object}|null}
 * @private
 */
let keptAccessorRead = null;

/**
 * Make one read with the access a kept node is making set for the getters it runs, then put back what was set before.
 * @param {{wrapper: object, reader: object}} kept - The access: the node read through, and the module it reads for.
 * @param {function(): *} read - The read.
 * @returns {*} What the read returns.
 * @private
 */
function withKeptAccessorRead(kept, read) {
	const previous = keptAccessorRead;
	keptAccessorRead = kept;
	try {
		return read();
	} finally {
		keptAccessorRead = previous;
	}
}

/**
 * The access a node a module kept is making while a read it made runs one of the node's getters: the getter takes it
 * once, before any code of the module runs (#661).
 * @type {{wrapper: object, reader: object}|null}
 * @private
 */

/**
 * Take the access a kept node is making into `wrapper`, if it is making one, so no other check can.
 * @param {object} wrapper - The node being accessed.
 * @returns {{wrapper: object, reader: object}|null} The access, or `null`.
 * @private
 *
 * @example
 * const kept = takeCapturedAccess(wrapper);
 */
function takeCapturedAccess(wrapper) {
	if (rulesShared.capturedAccess?.wrapper !== wrapper) return null;
	const kept = rulesShared.capturedAccess;
	rulesShared.capturedAccess = null;
	return kept;
}

/**
 * The node or view the next trap is entered on with an access handed to it (see {@link readWithAccess}).
 * @type {object|null}
 * @private
 */
let handedAccessKey = null;

/**
 * The access handed to that trap.
 * @type {{filled: boolean, done: boolean, manager: object|null, store: object|null|undefined, identity: object|undefined}|null}
 * @private
 */
let handedAccess = null;

/**
 * One access a module's code makes through a view (a member read, a description of a member): who is making it is
 * resolved at most once, by the first check of the access that asks, and every later check of the same access takes
 * that answer instead of reading the stack again.
 *
 * One access runs several of slothlet's traps, one inside another: the view of `self`, the view that keeps its reader,
 * the node. The code making the access is the same for all of them, as only slothlet's own code runs between the
 * outermost trap and each check. The answer never leaves the access: it travels only in the traps' own variables and
 * through a hand-over the next trap takes as it starts ({@link takeAccess}), so code that runs inside the
 * access (a getter, a module's Proxy, a listener) and makes an access of its own starts a new one, and the answer is
 * dropped when the trap that began the access returns ({@link endAccess}), so nothing kept from it answers
 * for a later access.
 * @returns {{filled: boolean, done: boolean, manager: object|null, store: object|null|undefined, identity: object|undefined}} The access.
 * @private
 *
 * @example
 * const access = beginAccess();
 * try {
 * 	return readWithAccess(access, inner, child, prop, child);
 * } finally {
 * 	endAccess(access);
 * }
 */
function beginAccess() {
	return { filled: false, done: false, manager: null, store: undefined, identity: undefined };
}

/**
 * End an access its trap began: its answer is no longer taken by anything that still holds it.
 * @param {object|null} access - The access.
 * @returns {void}
 * @private
 */
function endAccess(access) {
	if (access !== null) access.done = true;
}

/**
 * Take the access handed to a trap, as the trap starts and before any other code runs. Whatever was handed is
 * dropped, whether or not it was meant for this trap, so it reaches no trap entered later.
 * @param {object} key - The node's wrapper, or the view, the trap belongs to.
 * @returns {object|null} The access, or null when none was handed to this trap.
 * @private
 */
function takeAccess(key) {
	if (handedAccessKey === null) return null;
	const access = handedAccessKey === key ? handedAccess : null;
	handedAccessKey = null;
	handedAccess = null;
	return access;
}

/**
 * Who is making an access, as `contextManager.getCallerIdentity(instanceID)` answers it: resolved once per access.
 * An answer resolved on another store (a node of another instance reached inside the same access) is not taken.
 * @param {object|null} access - The access, or null to resolve it now.
 * @param {object|null|undefined} contextManager - The instance's context manager.
 * @param {string} [instanceID] - The instance the identity is read for, as `getCallerIdentity` takes it.
 * @returns {object|undefined} The identity.
 * @private
 */
function accessIdentity(access, contextManager, instanceID) {
	if (access === null || access.done || !contextManager?.tryGetContext || !contextManager.getCallerIdentity)
		return contextManager?.getCallerIdentity?.(instanceID);
	const store = contextManager.tryGetContext(instanceID);
	if (access.filled) {
		return access.manager === contextManager && access.store === store ? access.identity : contextManager.getCallerIdentity(instanceID);
	}
	const identity = contextManager.getCallerIdentity(instanceID);
	access.manager = contextManager;
	access.store = store;
	access.identity = identity;
	access.filled = true;
	return identity;
}

/**
 * The identity of an access with the store it was read on, in the form a permission check takes as resolved already
 * (see {@link resolveEnforcedCaller}), or null when the access gives none for this node.
 * @param {object|null} access - The access.
 * @param {object} wrapper - The node being checked.
 * @returns {{store: object|null|undefined, identity: object|undefined}|null} The resolved identity.
 * @private
 */
function accessEntry(access, wrapper) {
	if (access === null || access.done) return null;
	const contextManager = wrapper.____slothlet.contextManager;
	if (!contextManager?.tryGetContext || !contextManager.getCallerIdentity) return null;
	const instanceID = wrapper.____slothlet.instanceID;
	const identity = accessIdentity(access, contextManager, instanceID);
	if (access.manager !== contextManager || access.identity !== identity) return null;
	const store = contextManager.tryGetContext(instanceID);
	return access.store === store ? { store, identity } : null;
}

/**
 * Read a member of a node for an access, handing the access to the node's own trap. Only the node's current proxy is
 * handed it: its traps take what is handed as they start. Anything else is read as it is.
 * @param {object|null} access - The access.
 * @param {object} key - The wrapper of the node, or the view, whose trap takes it.
 * @param {object} target - The node or view read.
 * @param {string|symbol} prop - The member.
 * @param {*} receiver - The receiver.
 * @returns {*} The member.
 * @private
 */
function readWithAccess(access, key, target, prop, receiver) {
	if (access === null || access.done || !takesAccess(key, target)) return Reflect.get(target, prop, receiver);
	handedAccessKey = key;
	handedAccess = access;
	try {
		return Reflect.get(target, prop, receiver);
	} finally {
		handedAccessKey = null;
		handedAccess = null;
	}
}

/**
 * Describe a member of a node for an access, handing the access to the node's own trap (see
 * {@link readWithAccess}).
 * @param {object|null} access - The access.
 * @param {object} key - The wrapper of the node, or the view, whose trap takes it.
 * @param {object} target - The node or view described.
 * @param {string|symbol} prop - The member.
 * @returns {PropertyDescriptor|undefined} The descriptor.
 * @private
 */
function describeWithAccess(access, key, target, prop) {
	if (access === null || access.done || !takesAccess(key, target)) return Reflect.getOwnPropertyDescriptor(target, prop);
	handedAccessKey = key;
	handedAccess = access;
	try {
		return Reflect.getOwnPropertyDescriptor(target, prop);
	} finally {
		handedAccessKey = null;
		handedAccess = null;
	}
}

/**
 * Whether the first code a read or a description of `target` runs is a trap that takes a handed access: a view that
 * keeps its reader (keyed by itself), or the current proxy of the node `key` is the wrapper of.
 * @param {object} key - The view, or the node's wrapper.
 * @param {object} target - What is read.
 * @returns {boolean} True when it is.
 * @private
 */
function takesAccess(key, target) {
	if (key === target) return WeakMapMethods.has(capturedViewShadows, target);
	return key.____slothletInternal?.proxy === target;
}

/**
 * Resolve the enforcing caller identity for a permission-gated call/read, failing closed on an
 * absent or forged caller inside an active context.
 *
 * Verdicts:
 * - `"allow"` — permit without a rule check. Only two situations qualify: (a) no active context AND
 *   the instance's base store carries the {@link TRUSTED_ROOT} marker (a genuinely host-initiated
 *   call/read), or (b) the explicit `permissions.caller.anonymous` opt-out is set.
 * - `"deny"` — fail closed: a caller identity is expected but missing (context present, no
 *   `currentWrapper`) or forged (a `currentWrapper` not in {@link genuineWrappers}).
 * - `"enforce"` — a genuine inter-module caller is present; proceed to `enforceAccess`. Returns the
 *   `callerWrapper` and `ctx` for path resolution, and the `ceilings` when the caller is code supplied to
 *   another call (#597): that call has to be allowed as well, never instead.
 *
 * @param {object} wrapper - The target UnifiedWrapper being called/read.
 * @param {{currentWrapper: object, context: object}|null} [ctxOverride] - Explicit caller context
 *   (the read gate's waiting-proxy snapshot; `null` means "captured no caller"). Omitted for the live
 *   getContext() path.
 * @param {{wrapper: object, reader: object}|null} [kept] - The access a node a module kept is making into this
 *   node, taken by the trap making the check (see {@link takeCapturedAccess}).
 * @param {{store: object|null, identity: object}|null} [preResolved=null] - A caller identity already resolved
 *   for this call, with the store it was read on; taken instead of reading either again.
 * @param {boolean} [tellHost=true] - Whether to tell by its frames who made a call no flow names a caller for. False only
 *   where no rule can refuse any module the target (see {@link callerCouldBeRefused}), so who made it cannot matter.
 * @returns {{verdict: "allow"|"deny", identity?: object, ctx?: object}|{verdict: "enforce", callerWrapper: object, ceilings: ReadonlyArray<object>, ctx: object, identity: object}}
 *   The verdict, with the identity it was decided on and the store it was read from.
 * @private
 */
function resolveEnforcedCaller(wrapper, ctxOverride, kept = null, preResolved = null, tellHost = true) {
	// Scope both the store and the caller lookup to THIS wrapper's instance. The context managers
	// are singletons shared by every instance, so an outer instance mid-call (e.g. a leaf booting a
	// second `slothlet()`) would otherwise be seen as this instance's caller and enforced against
	// this instance's rules — a cross-instance contamination the isolation contract forbids (#290).
	const ownInstanceID = wrapper.____slothlet.instanceID;
	// A caller identity resolved earlier in this same call, before an await that would lose it (see
	// applyWithEntry), is taken as it was resolved.
	const ctx = preResolved
		? preResolved.store
		: ctxOverride !== undefined
			? ctxOverride
			: wrapper.____slothlet.contextManager?.tryGetContext?.(ownInstanceID);
	// Ask the context manager who is calling rather than reading the store's `currentWrapper`.
	// Under the live runtime that field is a single slot shared by every in-flight call, so a call
	// resuming from an `await` can read another module's identity; the manager disambiguates. An
	// explicit `ctxOverride` is already a snapshot of one reader, so it is taken as given.
	let identity = preResolved
		? preResolved.identity
		: ctxOverride !== undefined
			? ctxOverride
			: wrapper.____slothlet.contextManager?.getCallerIdentity?.(ownInstanceID);
	// Identity was ambiguous and could not be attributed. Deny outright — falling through to the
	// absent-caller branch below would hand it the host-initiated exemption, which is precisely
	// the privilege it must not inherit. This is context-live's ambiguous answer: two api paths of one
	// module suspended and resuming in a file they share, with no frame to tell them apart (#512). Only
	// code no suspended call accounts for, reaching in through a node a module kept, is settled by it: the
	// access is that module's, and no more than it may do (#661). A tie between calls stays refused.
	// A module's function the host called itself while other calls wait is no waiting call's, and its frames say whose it
	// is: told by them, as while nothing waits (see hostRunDefiner) (#1524).
	if (identity?.unresolved && identity.unaccounted && !kept && !preResolved && ctxOverride === undefined) {
		const held = {};
		const definer = hostRunDefiner(wrapper.____slothlet, false, null, held, identity);
		if (definer) identity = { currentWrapper: definer, callerWrapper: identity.callerWrapper, ceiling: held.ceiling ?? undefined };
	}
	if (identity?.unresolved) {
		if (!kept || !identity.unaccounted) return { verdict: "deny", identity, ctx };
		identity = { currentWrapper: kept.reader };
	}
	// The live runtime names no caller for code that picked up after a bare `await` with no call waiting for it: nothing
	// is entered and nothing is suspended, so the identity is the host's. Code of the instance's own making the access
	// then is told by its frames, as code run while no call runs is (see hostRunDefiner), and held to its definer and
	// to every module of the instance (docs/PERMISSIONS.md, "A flow no call waits for"), so a node the host handed a
	// module answers that code as a read through `self` does. Nor does either runtime name one for a module's function the
	// host calls itself, or for a host function that function calls: they are told by their frames the same way (#1524).
	// An identity handed in or read from a snapshot is taken as it is.
	if (tellHost && !identity?.currentWrapper && !identity?.unresolved && !preResolved && ctxOverride === undefined) {
		const held = {};
		// The identity this gate just resolved is the one the definer read needs: nothing runs between the two
		// points (the checks above are straight-line reads of the identity's fields), so the definer read takes
		// it instead of resolving who is calling once more.
		const definer = hostRunDefiner(wrapper.____slothlet, false, null, held, identity);
		if (definer) identity = { ...identity, currentWrapper: definer, ceiling: held.ceiling ?? undefined };
	}
	const callerWrapper = identity?.currentWrapper;
	if (!callerWrapper) {
		// No active module caller. Allow only a genuinely host-initiated call/read: the resolved
		// context carries the trusted-root marker. That marker lives on the instance's base store and
		// is propagated onto scope stores descended from it (host-level `run()`/`scope()`), but never
		// onto a module's execution store — so a stripped/forged context with no caller fails closed.
		// `ctx` is the live/scope store in live mode or inside a run(); when there is no active context
		// (async mode outside a call, `ctx` null) fall back to the instance's base store.
		// A run's store put back for work the run left behind stands for the instance's own: the work keeps the run's
		// context, never the run's standing (see `reopenFlowStore` in context-live).
		const instances = wrapper.____slothlet.contextManager?.instances;
		const store =
			ctx && ctx[trustedRootOwn.REOPENED_FLOW] !== true
				? ctx
				: instances
					? MapMethods.get(instances, wrapper.____slothlet.instanceID)
					: undefined;
		if (store && store[trustedRootOwn.TRUSTED_ROOT] === true) return { verdict: "allow", identity, ctx };
		if (wrapper.____slothlet.config?.permissions?.caller?.anonymous) return { verdict: "allow", identity, ctx };
		return { verdict: "deny", identity, ctx };
	}
	// A caller identity is present but not a genuine wrapper — a forged object. Fail closed.
	if (!WeakSetMethods.has(trustedRootOwn.genuineWrappers, callerWrapper)) return { verdict: "deny", identity, ctx };
	// Code a caller supplied to another call runs as the supplier, and the call it runs inside has to allow
	// the access too, as does every call of its ceiling (#597). A ceiling that is not a genuine wrapper is forged
	// like a caller would be.
	const ceilings = identityCeilings(identity);
	for (let i = 0; i < ceilings.length; i++)
		if (!WeakSetMethods.has(trustedRootOwn.genuineWrappers, ceilings[i])) return { verdict: "deny", identity, ctx };
	return { verdict: "enforce", callerWrapper, ceilings, ctx, identity };
}

/**
 * Gate a read of what a node reports about itself (`slothlet.node(target)`) as a read of the node's own path.
 *
 * @description
 * The report is the framework's, not a member of the module, so it is checked against the node's path: a reader the
 * rules let read the node is answered, and one they deny it is refused, the name of the report taking no part. Off
 * while permissions or read gating are off, as every read gate is.
 * @param {object} wrapper - The node's wrapper (for a stand-in, its node's wrapper).
 * @param {string} nodePath - The node's api path.
 * @param {{currentWrapper: object, ceiling: *, context: object|null}|undefined} callerOverride - The reader, or
 *   undefined for the live caller.
 * @returns {void}
 * @throws {SlothletError} PERMISSION_DENIED when the rules deny the reader the node.
 * @private
 *
 * @example
 * enforceNodeReportRead(inner, "d.fn", { currentWrapper: reader, ceiling: null, context });
 */
function enforceNodeReportRead(wrapper, nodePath, callerOverride) {
	const pm = wrapper.____slothlet.handlers?.permissionManager;
	if (!pm || !pm.isEnabled() || !pm.isReadGatingEnabled()) return;
	const decision = readGateDecision(wrapper, nodePath, callerOverride);
	if (decision.allowed) return;
	throw new wrapper.____SlothletError("PERMISSION_DENIED", {
		caller: decision.caller,
		target: segmentsOf(nodePath)
	});
}

/**
 * Read a member of a plain holder for a walk taking a node's data, by descriptors alone: the holder's own member when
 * it holds one, then its prototype chain's. An accessor met on the way, or a Proxy anywhere on the chain, is the
 * module's code the walk does not run: the walk's WALK_CODE marker answers instead, and the walk reads the member
 * through the gated read it makes as the module it runs for.
 * @param {object|Function} holder - The plain holder read.
 * @param {string|symbol} prop - The member read.
 * @returns {*} The member's value, or WALK_CODE where reading it would run the module's code.
 * @private
 */
function extractChainRead(holder, prop) {
	let at = holder;
	for (let depth = 0; depth < 64 && at !== null && (typeof at === "object" || typeof at === "function"); depth++) {
		if (util.types.isProxy(at)) return WALK_CODE;
		const described = Reflect.getOwnPropertyDescriptor(at, prop);
		if (described !== undefined) {
			if (!("value" in described)) return WALK_CODE;
			return at[prop];
		}
		at = Reflect.getPrototypeOf(at);
	}
	return undefined;
}

/**
 * Enforce read-level permission gating for a property read off a module API path.
 *
 * Default-on whenever permissions are configured; opt out via `permissions.gating.read: false`. Gates **terminal data values** — primitives
 * and built-in objects (`Buffer`, every `TypedArray` view, `ArrayBuffer`, `DataView`,
 * `Map`, `Set`, `WeakMap`, `WeakSet`, `Date`, `RegExp`, `Promise`, `Error`). Plain
 * objects, arrays, and functions become child namespace/callable `UnifiedWrapper`
 * proxies and are left ungated, so namespace traversal stays free and calls are
 * gated by `applyTrap`. External reads (no caller context) are exempt, mirroring
 * call enforcement. Shared by the `getTrap` chokepoints and the waiting-proxy
 * resolver so eager and lazy reads are gated identically.
 *
 * @param {object} wrapper - Parent UnifiedWrapper whose property is being read.
 * @param {string|symbol} prop - Property name being read.
 * @param {*} resolvedValue - The value about to be returned to the reader.
 * @param {{currentWrapper: object, context: object}|null} [callerOverride] - Explicit
 *   caller context. Supplied by the waiting-proxy resolver, which snapshots the
 *   reader's live store during synchronous chain traversal at proxy-creation time —
 *   the chain walk runs inside the caller's body, so the store still reflects the
 *   actual reader. The waitingProxyCache is keyed by caller identity AND bucketed
 *   per-request-context (WeakMap by `context` object) so different modules — or the
 *   same module under different `context.run({...}, …)` scopes — never share one
 *   snapshot; this keeps conditional rules evaluating against the correct context.
 *   Omitted for synchronous getTrap reads, which read the live context directly.
 * @param {{wrapper: object, reader: object}|null} [kept] - The access a node a module kept is making.
 * @param {object|null} [access] - The access the read is part of.
 * @param {boolean} [moduleOnly=false] - Decide only what a module reads: the host's read is allowed as it is.
 * @returns {void}
 * @throws {SlothletError} PERMISSION_DENIED when the read is denied by a rule.
 * @private
 */
function enforceRead(wrapper, prop, resolvedValue, callerOverride, kept = null, access = null, moduleOnly = false) {
	const pm = wrapper.____slothlet.handlers?.permissionManager;
	// Cheap short-circuit first: skip all classification work when gating is off.
	if (!pm || !pm.isEnabled() || !pm.isReadGatingEnabled()) return;
	if (!isTerminalData(resolvedValue) && !isPrivateFunctionMember(wrapper, prop, resolvedValue)) return;
	// A function's own `name` and `length` are read as plain JS reads them, whatever the rules say of the function.
	if (isBuiltinFunctionMember(wrapper, prop)) return;

	const targetPath = memberPathOf(wrapper, prop);
	// A member of a module's own Proxy was decided, and reported, as it was read off the Proxy (see ___runAccessor):
	// this check of the same read sends a refusal alone. A Proxy over an array is read as an array is, here alone.
	const impl = wrapper.____slothletInternal?.impl;
	const report = moduleProxyMember(impl) && !Arrays.isArray(impl) ? "refusal" : undefined;
	const decision = readGateDecision(wrapper, targetPath, callerOverride, kept, access, null, "read", moduleOnly, report);
	if (decision.allowed) return;
	throw new wrapper.____SlothletError("PERMISSION_DENIED", {
		caller: decision.caller,
		target: segmentsOf(targetPath)
	});
}

/**
 * The options an enforcement takes when its events are reported by another step of the same access.
 * @param {object|null} options - The enforcement's options.
 * @param {"none"|"refusal"|null|undefined} report - What to send; every event when not given.
 * @returns {object|null} The options.
 * @private
 */
function reportOptions(options, report) {
	return report ? { ...options, report } : options;
}

/**
 * Resolve the read-gate verdict for `targetPath`, emitting the usual audit events.
 *
 * getTrap reads use the live context; the waiting-proxy resolver passes an explicit caller
 * (the context store, or null) captured when the proxy was created. Fail closed on an absent
 * or forged caller inside an active context; host-initiated reads stay allowed via
 * trusted-root. Routed through `enforceAccess` (not the silent `checkAccess`) so every denial
 * — including one that only redacts a key from enumeration — emits `permission:denied`.
 *
 * @param {object} wrapper - Parent UnifiedWrapper whose property is being read.
 * @param {string} targetPath - Fully-qualified api path of the value being read.
 * @param {{currentWrapper: object, context: object}|null} [callerOverride] - Explicit caller context.
 * @param {{wrapper: object, reader: object}|null} [kept] - The access a node a module kept is making (see
 *   {@link resolveEnforcedCaller}).
 * @param {object|null} [access] - The access the read is part of.
 * @param {{store: object|null|undefined, identity: object|undefined}|null} [pinned] - The reader resolved earlier,
 *   when the read is answered after the access that made it has ended (see {@link pinReader}).
 * @param {"read"|"call"} [operation="read"] - The operation decided, by the rules whose access level covers it: a
 *   read, or the call running a getter is.
 * @param {boolean} [moduleOnly=false] - Decide only what a module reads: a host read is allowed.
 * @param {"none"|"refusal"} [report] - What the decision sends, where another step of the read reports it.
 * @param {Function|null} [heldData=null] - Which paths hold data in a value held since it was read, for
 *   a path the instance's api no longer answers for (see `dataReadOptions`).
 * @returns {{allowed: boolean, caller: string|null}} Verdict and the resolved caller path.
 * @private
 */
function readGateDecision(
	wrapper,
	targetPath,
	callerOverride,
	kept = null,
	access = null,
	pinned = null,
	operation = "read",
	moduleOnly = false,
	report = undefined,
	heldData = null
) {
	// #283: slothlet's OWN reserved marker keys (____isVersionDispatcher/____logicalPath) are framework
	// machinery, not a consumer's module-private member. When they are carried by a branded
	// framework-internal wrapper (a version dispatcher, or a wrapper it merged into), exempt reads of
	// exactly those keys — by OBJECT IDENTITY, never by name. A consumer member of the same name lives
	// on a NON-branded wrapper and stays denied by the #269 host-privacy rule.
	if (isFrameworkInternal(wrapper)) {
		// slice(lastIndexOf + 1) yields the terminal segment, and the whole string when there is no
		// dot (lastIndexOf → -1 → slice(0)) — no separate branch needed.
		const leafKey = StringMethods.slice(targetPath, StringMethods.lastIndexOf(targetPath, ".") + 1);
		if (isFrameworkMarkerKey(leafKey)) return { allowed: true, caller: null };
	}
	// The live caller of an access that resolved it already is taken as resolved; an explicit caller is never replaced.
	let decision = resolveEnforcedCaller(
		wrapper,
		callerOverride,
		kept,
		callerOverride === undefined ? (pinned ?? accessEntry(access, wrapper)) : null
	);
	if (callerOverride === undefined && !pinned && !moduleOnly) decision = loadingCaller(wrapper.____slothlet, decision);
	if (decision.verdict === "allow") {
		// A read that decides only what a module reads leaves the host's answer as it is.
		if (moduleOnly) return { allowed: true, caller: null };
		// Host-initiated, normally exempt — but a module-private target still routes through
		// enforcement so the `permissions.private.host` policy applies and is audited (#260).
		const hostPm = wrapper.____slothlet.handlers.permissionManager;
		if (
			hostPm.isPrivateTarget?.(targetPath) &&
			!hostPm.enforceAccess(null, targetPath, null, wrapper.____slothletInternal.filePath, null)
		) {
			return { allowed: false, caller: null };
		}
		return { allowed: true, caller: null };
	}
	if (decision.verdict === "deny") return { allowed: false, caller: null };
	const { callerWrapper, ceilings, ctx } = decision;
	// Code of a module that is gone is allowed no call: the rules naming its old path are another module's now (#625).
	if (wrapper.____slothlet.handlers.apiManager.isRemovedCaller(callerWrapper)) {
		return { allowed: false, caller: String(callerWrapper.____slothletInternal.apiPath ?? "") };
	}
	let verdict = readGateFor(wrapper, targetPath, callerWrapper, ctx, operation, heldData, report);
	// Both the supplier of the code reading and every call of its ceiling have to be allowed (#597).
	for (let i = 0; i < ceilings.length; i++) {
		const ceiling = ceilings[i];
		if (!verdict.allowed) return verdict;
		verdict = readGateFor(wrapper, targetPath, ceiling, ctx, operation, heldData, report);
	}
	return verdict;
}

/**
 * The one rule for a member whose read runs code, on a node and in a serialized value alike: the read of the member's
 * path, then the call of the object that holds it (a getter runs as its holder's code is read), then the call of the
 * member's own path (its own code runs there). A member of a module's own Proxy is not asked here (see
 * {@link moduleProxyMemberOpen}).
 * @param {function(string): {allowed: boolean}} decideMember - The verdict at the member's path.
 * @param {function(): {allowed: boolean}} decideHolderCall - The verdict on the call of the holder's path.
 * @returns {boolean} Whether the member is there for the reader.
 * @private
 */
function codeMemberAllowed(decideMember, decideHolderCall) {
	if (!decideMember("read").allowed) return false;
	if (!decideHolderCall().allowed) return false;
	return decideMember("call").allowed;
}

/**
 * Run code a node holds as a call of that node: as the node's module, under no ceiling of whoever reads or writes (see
 * `runAsMaker`). A node's accessor or Proxy trap and the code a serialized value holds are run by it.
 * @param {object} wrapper - The node the code belongs to.
 * @param {Function} fn - The code.
 * @param {*} thisArg - Its receiver.
 * @param {Array<*>} args - Its arguments.
 * @param {boolean} attribute - Hand what it returns back as the module's.
 * @param {boolean} [saved=true] - Whether the file's exports are saved for the open runs first: the code changes what
 *   the file exports through its own variables as a call of the file does, so while a run is open they are saved before
 *   it runs outside every run (a call inside a run saves nothing). A walk of the framework's own saves nothing.
 * @returns {*} What it returned.
 * @private
 */
function runNodeCode(wrapper, fn, thisArg, args, attribute, saved = true) {
	if (saved && anyRunOpen()) wrapper.___checkpointFile();
	return wrapper.____slothlet._borrowers !== 0
		? treeBorrow.outside(runAsMaker, wrapper, fn, thisArg, args, attribute, true)
		: runAsMaker(wrapper, fn, thisArg, args, attribute, true);
}

/**
 * Whether a member whose read runs code — a getter of its own or one the value inherits, or a member that is a
 * module's own Proxy — is there for the reader of a node (see {@link codeMemberAllowed}). Nothing of the member runs
 * before the rule allows it (see the walk's `makerRead`, which asks the same verdicts).
 * @param {object} wrapper - The node's wrapper, or the root's gate.
 * @param {string} key - The member's key.
 * @param {object|string|undefined} [reader] - Who reads, when the verdict is asked for a reader named elsewhere;
 *   resolved from the flow when none is given (an explicit `null` names no caller, as `readGateDecision` takes it).
 * @param {{wrapper: object, reader: object}|null} [kept=null] - The access a node a module kept is making.
 * @returns {boolean} Whether the reader may read it and call its holder.
 * @private
 */
function codeReadAllowed(wrapper, key, reader, kept = null) {
	const path = memberPathOf(wrapper, key);
	const nodePath = String(wrapper.____slothletInternal?.apiPath ?? "");
	const decide = (at, operation) => readGateDecision(wrapper, at, reader, kept, null, null, operation);
	const impl = wrapper.____slothletInternal?.impl;
	// What a module's Proxy answers is decided where it is read, on that one answer (see `___runAccessor`): asked here
	// is only whether its traps may run and whether anything at or beneath the path is left.
	if (moduleProxyMember(impl)) return moduleProxyMemberOpen(wrapper, path, nodePath, decide, { array: Arrays.isArray(impl) });
	return codeMemberAllowed(
		(operation) => decide(path, operation),
		() => decide(nodePath, "call")
	);
}

/**
 * The verdict that opens a module's own Proxy to a caller for a member, or null when nothing does: the call of the
 * member's path, an allow rule naming something beneath it, the call of the node that holds the Proxy (its traps are
 * that node's code), or the call of any member no rule names, since an exact deny on the node covers its path alone
 * (#1994). The read of a member and the listing of the Proxy both ask it, so they agree. A deny on the member itself
 * is decided on what the Proxy answers.
 * @param {object} wrapper - The node the question is asked for.
 * @param {string} memberPath - The api path asked.
 * @param {string} under - The path an allow rule may name something beneath.
 * @param {string} nodePath - The api path of the node holding the Proxy.
 * @param {function(string): {allowed: boolean, caller: string|null}} decideCall - The verdict on a call of a path.
 * @returns {{allowed: boolean, caller: string|null}|null} The verdict that opens it, or null.
 * @private
 */
function moduleProxyCallOpen(wrapper, memberPath, under, nodePath, decideCall) {
	const call = decideCall(memberPath);
	if (call.allowed) return call;
	const permissionManager = wrapper.____slothlet.handlers.permissionManager;
	if (permissionManager.allowsBeneath(call.caller, under, `${under}.${ANY_MEMBER_SEGMENT}`, "call"))
		return { allowed: true, caller: call.caller };
	const node = decideCall(nodePath);
	if (node.allowed) return node;
	const any = decideCall(`${nodePath}.${ANY_MEMBER_SEGMENT}`);
	return any.allowed ? any : null;
}

/**
 * The one answer to whether a caller has a member of a module's own Proxy, or a member that is one: its traps may be
 * asked for it (see {@link moduleProxyCallOpen}), and the read of its path, or of something beneath it, is allowed.
 * @param {object} wrapper - The node the question is asked for.
 * @param {string} path - The member's api path.
 * @param {string|null} holderPath - The path of the Proxy the member is read off, or null when the member is the Proxy.
 * @param {function(string, string): {allowed: boolean, caller: string|null}} decide - The verdict at a path.
 * @param {{array?: boolean, answer?: function(): *, described?: boolean}} [how] - `array`: the Proxy is over an array,
 *   which is read as an array is, with no call asked. `answer`: what the Proxy answers for the member, asked last and
 *   with the traps open: a function is handed out whatever the rules say of it, a value only by the read of its path.
 *   `described`: an object is described whatever is left of it, as a plain object's member is.
 * @returns {boolean} Whether the caller has it.
 * @private
 */
function moduleProxyMemberOpen(wrapper, path, holderPath, decide, { array = false, answer = undefined, described = false } = {}) {
	const probe = `${path}.${ANY_MEMBER_SEGMENT}`;
	const decideCall = (at) => decide(at, "call");
	if (!array && moduleProxyCallOpen(wrapper, holderPath === null ? probe : path, path, holderPath ?? path, decideCall) === null)
		return false;
	if (decide(path, "read").allowed) return true;
	const beneath = decide(probe, "read");
	const left = beneath.allowed || wrapper.____slothlet.handlers.permissionManager.allowsBeneath(beneath.caller, path, probe);
	if (answer === undefined) return left;
	const held = answer();
	return typeof held === "function" || (!isTerminalData(held) && (left || described));
}

/**
 * Whether a module may have a module's own Proxy asked for a member: the Proxy's traps are the module's code, so
 * nothing of them runs for a reader the rules refuse (see {@link moduleProxyCallOpen}).
 * @param {object} wrapper - The node holding the Proxy.
 * @param {string} memberPath - The api path of the member read.
 * @param {{wrapper: object, reader: object}|null} kept - The access a node a module kept is making.
 * @returns {{allowed: boolean, caller: string|null}} Whether the traps may run, and the caller.
 * @private
 */
function moduleProxyTrapsOpen(wrapper, memberPath, kept) {
	// Silent while it is only asked whether the traps may run: the read itself is reported on what they answer.
	const decideCall = (path, report = "none") => readGateDecision(wrapper, path, undefined, kept, null, null, "call", true, report);
	const nodePath = String(wrapper.____slothletInternal?.apiPath ?? "");
	return moduleProxyCallOpen(wrapper, memberPath, memberPath, nodePath, decideCall) ?? decideCall(memberPath, null);
}

/**
 * The read gate's verdict for one caller.
 * @param {object} wrapper - Parent UnifiedWrapper whose property is being read.
 * @param {string} targetPath - Fully-qualified api path of the value being read.
 * @param {object} callerWrapper - The caller to check.
 * @param {object|null} ctx - The caller's context store.
 * @param {"read"|"call"} [operation="read"] - The operation decided (see {@link readGateDecision}).
 * @param {"none"|"refusal"} [report] - What the decision sends (see {@link readGateDecision}).
 * @returns {{allowed: boolean, caller: string|null}} Verdict and the caller's path.
 * @private
 */
function readGateFor(wrapper, targetPath, callerWrapper, ctx, operation = "read", heldData = null, report = undefined) {
	// The ?./?? fallbacks are defensive — apiPath/filePath are always set on live wrappers.
	/* v8 ignore start */
	const callerPath = callerWrapper.____slothletInternal?.apiPath ?? "";
	const callerFilePath = callerWrapper.____slothletInternal?.filePath ?? null;
	const targetFilePath = wrapper.____slothletInternal.filePath ?? null;
	/* v8 ignore stop */

	// `ctx.context ?? null` — the `?? null` fallback is defensive; the contextManager
	// always supplies a `.context` (at minimum `{}`), so the null branch is unreachable
	// in practice, parallel to the v8-ignored defensives above.
	// A read whose decision nobody could see or be refused by is allowed without consulting the rule set, so a long
	// array serialized to a module reader costs no per-index rule walk. The question is asked of the read's own path:
	// the wrapper handing the read out can sit anywhere (a node handed on is read through a wrapper named where it was
	// made), so a rule on the target or an ancestor of it is only seen when asked of the target. A read the
	// fail-closed checks refuse is still refused: who reads was resolved before this.
	const ownFile = callerFilePath !== null && callerFilePath === targetFilePath;
	if (!wrapper.____slothlet.handlers.permissionManager.callerMatters(targetPath, { ownFile })) return { allowed: true, caller: callerPath };
	const allowed = wrapper.____slothlet.handlers.permissionManager.enforceAccess(
		callerPath,
		targetPath,
		callerFilePath,
		targetFilePath,
		/* v8 ignore next */
		ctx.context ?? null,
		null,
		reportOptions(operation === "read" ? dataReadOptions(wrapper.____slothlet, wrapper, heldData) : null, report)
	);
	return { allowed, caller: callerPath };
}

/**
 * Who is reading, for an accessor run while a read is completed on a reader's behalf after the reader's own flow is
 * gone (a lazy chain resolving after an await): that reader's snapshot, `null` for the host, or `undefined` when the
 * read is the live flow's own.
 * @type {object|null|undefined}
 * @private
 */
let accessorReader = undefined;

/**
 * Make a read on a reader's behalf: any accessor it runs takes `reader` as who is reading (see {@link accessorReader}).
 * @template T
 * @param {object|null} reader - The reader's identity snapshot, or null for the host.
 * @param {function(): T} read - The read.
 * @returns {T} What the read returned.
 * @private
 */
function readOnBehalf(reader, read) {
	const previous = accessorReader;
	accessorReader = reader;
	try {
		return read();
	} finally {
		accessorReader = previous;
	}
}

/**
 * How deep the framework's own bookkeeping reads are running (see {@link asBookRead}): a member read one makes of a
 * node backed by a module's own Proxy runs the module's traps — module code, which is checked as a call on the node
 * (#632) — and the framework's own walk that made the read runs in no caller's context by design (#597), so the check
 * would refuse it as an unknown one (#1548). The walk is not a call by an unknown caller, so while one of its reads
 * runs, that read's accessor run is not gated. Code the accessor itself runs resolves its own caller and stays gated.
 * @type {number}
 * @private
 */
let bookReadDepth = 0;

/**
 * Run one of the framework's own bookkeeping reads of the tree — a member `readApiMember` asks for to answer what a
 * node holds (a mount's collision probe, a walk down to it, a removal's read), never a caller's read through the api.
 * @template T
 * @param {function(): T} read - The read.
 * @returns {T} What it read.
 * @internal
 *
 * @example
 * asBookRead(() => container[key]);
 */
function asBookRead(read) {
	bookReadDepth++;
	try {
		return read();
	} finally {
		bookReadDepth--;
	}
}

/**
 * Check that whoever reads a member of a node holding the module's code — a static method, a function's own
 * `prototype` and the methods on it, a member the module defined on its function — may call the node (#632). The
 * member is handed out as it is, not as a node of its own, so it carries no gate when it is called: reading it is
 * where the node's own call check is made, as running one of the node's getters is (see {@link runAccessor}).
 * Data, the language's own values and slothlet's own nodes are read as before.
 * @param {object} wrapper - The node's wrapper.
 * @param {*} value - The member read.
 * @param {{wrapper: object, reader: object}|null} [kept] - The access a node a module kept is making (see
 *   {@link resolveEnforcedCaller}).
 * @returns {void}
 * @throws {SlothletError} PERMISSION_DENIED when the reader may not call the node.
 * @private
 */
function enforceCodeMember(wrapper, value, kept = null) {
	const permissionManager = wrapper.____slothlet.handlers?.permissionManager;
	if (!permissionManager?.isEnabled()) return;
	if (!memberHoldsCode(value, searchDepth(wrapper.____slothlet) + 1, searchBudget(wrapper.____slothlet))) return;
	if (accessorReader === undefined) enforcePermission(wrapper, [], false, kept);
	else if (accessorReader?.currentWrapper) wrapper.___enforceAccessorReader(accessorReader, []);
}

/**
 * What a frozen function node or function root holds fixed for a member holding the module's code (its `prototype`, a
 * static method): a stand-in for the value, every use of which is checked as a call of the node, for whoever makes it.
 * A frozen object must describe each member it holds as it holds it, to every reader, so `Object.keys`, `for…in` and
 * `Object.isFrozen` hand the description of every member to whoever lists the node. Holding the value itself, that
 * description had to be refused to a reader that may not call the node, and the listing with it. The stand-in can be
 * described to anyone: the host and a module that may call the node use it as the value, and a module that may not is
 * refused each read, call or change made through it, as it is refused reading the member.
 * @param {object} gate - The node's wrapper, or the api root's stand-in for the gate (see {@link rootGate}).
 * @param {object|Function} value - The member's value.
 * @returns {object|Function} The stand-in.
 * @private
 *
 * @example
 * Object.freeze(api.math.Calc);
 * Object.keys(self.math.Calc); // [] to a module that may not call it, no longer refused
 * self.math.Calc.prototype; // still refused
 */
function pinnedCodeMember(gate, value) {
	return checkedStandIn(() => enforceCodeMember(gate, value), value);
}

/**
 * Whether each value a node holds is built-in data or an error ({@link gateDataNodeMember}), decided once per
 * value: what a value is does not change.
 * @type {WeakMap<object, boolean>}
 * @private
 */
const DATA_NODE_IMPLS = new WeakMap();

/**
 * Run an operation on a wrapper's impl — a key check, a description, a listing — as the module the node belongs to
 * when the impl is a module's own Proxy, whose traps are that module's code (#597); otherwise as it is.
 * @template T
 * @param {object} wrapper - The node's wrapper.
 * @param {function(object): T} operation - The operation, handed the impl.
 * @returns {T} What it returned.
 * @private
 */
function onImpl(wrapper, operation) {
	const impl = wrapper.____slothletInternal.impl;
	return isModuleProxy(impl) ? wrapper.___runAccessor(() => operation(impl), undefined, [], true) : operation(impl);
}

/**
 * Record a class instance a node was handed as it is (a file's default export) as the value the node was built from,
 * as a node of a member read off another value records its own (#972): the node then answers the instance's prototype
 * and takes one set on it as the instance does. A value the node was handed for a position of another value keeps the
 * record that position gave it.
 * @param {object} wrapper - The node's wrapper.
 * @param {*} value - The value the node was handed.
 * @returns {void}
 * @private
 */
function noteInstanceSource(wrapper, value) {
	const internal = wrapper.____slothletInternal;
	if (hasOwn(internal, "sourceValue") && !internal.instanceSource) return;
	if (internal.impl === value && definesOnInstance(wrapper)) {
		internal.sourceValue = value;
		internal.instanceSource = true;
	} else if (internal.instanceSource) {
		delete internal.sourceValue;
		internal.instanceSource = false;
	}
}

/**
 * Whether a node holds a class instance as it is, whose members a write or a definition through the node lands on, as
 * one made on the instance itself does (#589, #971): not an emitter or a live grafted object, which keep their own rules.
 * @param {object} wrapper - The node's wrapper.
 * @returns {boolean} True for such a node.
 * @private
 */
function definesOnInstance(wrapper) {
	const impl = wrapper.____slothletInternal.impl;
	return (
		impl !== null &&
		typeof impl === "object" &&
		!util.types.isProxy(impl) &&
		isClassInstance(impl) &&
		!wrapper.____slothletInternal.deferChildAdopt &&
		!(EventEmitter && inherits(impl, EventEmitter))
	);
}

/**
 * Whether a node fronts a value a module keeps whole and live (a class instance, an emitter, a value grafted at
 * runtime), whose members the node reads from the value itself.
 * @param {UnifiedWrapper} wrapper - The node's wrapper.
 * @returns {boolean} True for such a node.
 * @private
 */
function frontsLiveValue(wrapper) {
	const internal = wrapper.____slothletInternal;
	const impl = internal.impl;
	if (impl === null || (typeof impl !== "object" && typeof impl !== "function")) return false;
	return internal.deferChildAdopt || (EventEmitter && inherits(impl, EventEmitter)) || isClassInstance(impl);
}

/**
 * The definer of the code making a call while no call runs (#726): when the frames tell it is a module's code (a
 * function the module handed out, run by the host), that code's definer, the nearest leaf frame of its file or the
 * file's module. For host code a module's code called while no call runs, the leaf whose code called it (#1524). Null
 * while a call runs, for the host's own code, with the permission system off or `provenance` off, and for code of another
 * instance. With `unaccounted`, code the live runtime finds no call for is read the same way. For a write
 * (`held.write`, #1979), null also where nothing on the stack names one module: a file several running instances hold
 * with nothing telling their copies apart, code in a script that is not its file's, or a helper file several api files
 * import. Such a write is not checked, whatever order the modules were added in.
 * @param {object} slothlet - The instance of the node called.
 * @param {boolean} [unaccounted=false] - Read code no call accounts for by its frames too.
 * @param {{store?: object|null, identity?: object}|null} [resolved=null] - Receives the caller identity this read
 *   resolved and the store it resolved it on, as {@link liveEntry} gives them, so a call made right after
 *   takes it instead of reading it again.
 * @param {{write?: boolean, ceiling?: object|ReadonlyArray<object>|null}|null} [held=resolved] - Receives, as
 *   `ceiling`, who else the code is held to. With `write` true the question is asked for a write.
 * @param {object|undefined|null} [identityRead=null] - The caller identity a read moments before resolved, in the same
 *   synchronous flow (see resolveEnforcedCaller); taken instead of resolving who is calling again.
 * @param {boolean} [always=false] - Name the module whether or not rules are active: who a print hook answers does not
 *  depend on them.
 * @returns {object|null} The definer's wrapper.
 * @private
 */
function hostRunDefiner(slothlet, unaccounted = false, resolved = null, held = resolved, identityRead = null, always = false) {
	const contextManager = slothlet?.contextManager;
	if (!contextManager?.runInContext || (!always && !slothlet.handlers?.permissionManager?.isEnabled?.())) return null;
	if (!always && slothlet.config?.permissions?.caller?.provenance === false) return null;
	// An identity read moments before, in the same synchronous flow, is taken as it was resolved: resolving
	// who is calling once more reads the stack again, and the answer is the same one (see
	// resolveEnforcedCaller, the only caller that hands one in).
	const identity = identityRead ?? contextManager.getCallerIdentity?.(slothlet.instanceID);
	if (resolved && identity) {
		resolved.store = contextManager.tryGetContext?.(slothlet.instanceID) ?? null;
		resolved.identity = identity;
	}
	if (identity?.currentWrapper) return null;
	// Code using a view outside any flow was told at the view's entry (#2565): from here the frames read no longer reach it.
	const named = contextManager.tryGetContext?.(slothlet.instanceID)?.[trustedRootOwn.TOLD_CALLER];
	if (named !== undefined) {
		if (held) held.ceiling = named.ceiling;
		return named.wrapper;
	}
	// Code no waiting call accounts for is told by its frames where the host's own code called it (#1524).
	if (identity?.unresolved && !(identity.unaccounted && (unaccounted || calledByHost(slothlet.instanceID)))) return null;
	// The host's own code started it, told by the scripts on the stack alone: no frame is converted for a file placed already.
	if (!identity?.pinnedToHost && hostStartedByNames(slothlet.instanceID, hostRunDefiner)) return null;
	const stack = readNearStack();
	// The host's code: run as the host only where the host started it. Host code a module's code called runs as far as that
	// code may (#717, #726), told by the frames further out (see hostCodeStart); code pinned to the host stays the host's.
	if (!identity?.pinnedToHost) {
		const started = hostCodeStart(slothlet.instanceID, stack);
		if (started === true) return null;
		if (started.caller !== null) return started.caller.____slothlet === slothlet ? started.caller : null;
	}
	const definer = frameDefiner(contextManager.runningInstanceID?.() ?? null, stack);
	// Code of a file several running instances hold, with nothing naming which of them is running, or code at a file of
	// theirs running in a script that is not the file's: it names some module's file, so it is not run as the host's.
	if (definer?.shared || definer?.foreign) {
		if (held?.write) return null;
		// Nothing says which module's code it is, on either runtime: a leaf a rule could refuse some module through is
		// not run for it as the host's. A leaf no rule could refuse anyone through never reads this far — its call is
		// allowed without the read (see callerCouldBeRefused) — so shared or foreign code calling it is allowed too.
		throw new SlothletError("PERMISSION_DENIED", { caller: null, target: segmentsOf("self") });
	}
	// A helper file several api files import: the frames cannot say which of them the code writes for.
	if (held?.write && definer?.several) return null;
	const leaf = definer?.wrapper;
	if (!leaf || leaf.____slothlet !== slothlet) return null;
	// The others the code is held to as well: the leaves further out on the stack, and, for a helper file's own code,
	// every other module importing the helper.
	if (held && definer.callers?.length) held.ceiling = Reflect.apply(combineCeilings, undefined, definer.callers);
	return leaf;
}

/**
 * The module whose code reads right now, from the frames alone: the leaf whose file defines the code on the stack
 * ({@link frameDefiner}), for a read a module makes through the api it holds rather than through a view — the call
 * context names no caller there (the host started it), and the hand-out decision still asks for the reader's own
 * write standing at the path (#2367). The host's own code and code no leaf of this instance defines read for no
 * module: null, and the value crosses as itself. Ambiguous code (a helper several modules import, shared or foreign
 * code) reads for no module either, as the write walk answers for it (see {@link hostRunDefiner}).
 * @param {object} slothlet - The instance.
 * @returns {object|null} The module's wrapper, or null when no module's code is running.
 * @private
 */
function runningModuleReader(slothlet) {
	const contextManager = slothlet?.contextManager;
	if (!contextManager?.runInContext || !slothlet.handlers?.permissionManager?.isEnabled?.()) return null;
	const stack = readNearStack();
	const definer = frameDefiner(slothlet.instanceID, stack);
	if (!definer || definer.shared || definer.foreign || definer.several) return null;
	const leaf = definer.wrapper;
	return leaf && leaf.____slothlet === slothlet ? leaf : null;
}

/**
 * Whether a member of a value can hold a module's code, as {@link holdsCode} reads one.
 * @param {*} member - The member.
 * @param {number} depth - Levels still allowed below the value.
 * @param {{remaining: number}} budget - Properties still allowed.
 * @returns {boolean} True when it can hold code.
 * @private
 */
function memberHoldsCode(member, depth, budget) {
	if (member === null || (typeof member !== "object" && typeof member !== "function")) return false;
	if (isSlothletValue(member) || WeakSetMethods.has(INTRINSICS, engineOf(member)) || isSharedValue(member)) return false;
	if (util.types.isProxy(member)) return true;
	if (typeof member === "function") return !isBuiltinFunction(member);
	return holdsCode(member, depth - 1, budget);
}

/**
 * Refuse a call of a stand-in whose function is a module's copy of a node's own function (see `leafOfCopy` in
 * `handlers/frame-placement`) when the node's rules refuse the caller: a module that imports or requires a leaf's file
 * itself holds the file's function under a module of its own, and running it is a call of the node however it was
 * reached. Checked as a call of the node is, for the live caller and every call it runs inside; nothing is checked
 * while the permission system is off or disabled, or for any other function.
 * A view over a node's own function itself (a crossing view another module was handed) is checked the same way, with
 * `ownToo`; a stand-in never stands for one (handing it out gives the node).
 * @param {object} slothlet - The instance.
 * @param {*} original - The function the stand-in stands for.
 * @param {ArrayLike<*>} args - The call's arguments, as the caller passed them.
 * @param {*} thisArg - The call's receiver.
 * @param {boolean} [ownToo=false] - Check a node's own function as well.
 * @returns {void}
 * @throws {SlothletError} `PERMISSION_DENIED` when the node's rules refuse the call.
 * @private
 */
function gateLeafCopy(slothlet, original, args, thisArg, ownToo = false, state = null) {
	if (typeof original !== "function" || !slothlet?.handlers?.permissionManager?.isEnabled?.()) return;
	let leaf = trustedRootOwn.implWrapperOf(original, slothlet);
	if (leaf === undefined && ownToo && state !== null) {
		// A function slothlet cannot name (#1606): the unread getters of the module that handed it out, which the
		// caller may be refused, run once, as their own module and not through the caller's check, and what one
		// answers is what the call is decided by.
		const decided = unresolvedLeafOf(slothlet, original, state.from);
		if (decided !== undefined && decided.refuse !== undefined) throw unreadGetterRefusal(slothlet, decided.refuse);
		leaf = decided?.leaf;
	}
	if (leaf !== undefined) {
		if (ownToo && WeakSetMethods.has(trustedRootOwn.genuineWrappers, leaf) && leaf.____slothlet === slothlet)
			enforcePermission(leaf, args, false, null, null, null, thisArg);
		return;
	}
	const node = leafOfCopy(slothlet, original);
	if (node === null) return;
	enforcePermission(node, args, false, null, null, null, thisArg);
}

/**
 * The unread getters of the modules of an instance (#1606), by the module's id, as the resolution last derived them:
 * the accessor members of the nodes the ownership stack holds for the module and of the nodes below them, and
 * whether any rule, for any caller, could refuse one of their answers. Derived from the stack, and from the nodes'
 * own members by descriptor, so nothing of a module's runs to list them; kept until the rule epoch or the module's
 * version changes, and a record whose getter the node no longer holds is dropped, so a reload's getters are listed
 * from its own nodes.
 * @type {WeakMap<object, Map<string, {epoch: number, version: number, records: Array<object>, matters: boolean}>>}
 * @private
 */
const UNREAD_GETTERS = new WeakMap();

/**
 * How deep below a module's mounted node the walk for its unread getters goes, and how many nodes it visits: a
 * module's own subtree, however it is nested. A node below it that is its own module's mount is the other module's,
 * found through that module's own paths.
 * @type {number}
 * @private
 */
const UNREAD_GETTER_DEPTH = 8;

/**
 * How many nodes one derivation of a module's unread getters may visit at most.
 * @type {number}
 * @private
 */
const UNREAD_GETTER_BUDGET = 256;

/**
 * One unread getter of a module (#1606): the node it belongs to, its key, the getter itself, and the api path its
 * answer is recorded at.
 * @typedef {{wrapper: object, key: string, getter: Function, path: string}} UnreadGetter
 */

/**
 * The unread getters of the module `from` belongs to (#1606), and whether any rule, for any caller, could refuse one
 * of their answers: the accessor members of the nodes the ownership stack holds for the module and of the nodes
 * below them. Found by descriptors alone, so nothing of the module's runs to list them: an accessor the node holds
 * as its own member, or one the object it fronts holds (a class instance's, along its prototype) — never one a
 * module's own Proxy answers, which has none to run. Kept until the rule epoch or the module's version changes.
 *
 * @param {object} slothlet - The instance.
 * @param {object} from - The module that handed the function out.
 * @param {string} moduleID - The module's id.
 * @param {number} epoch - The current rule epoch.
 * @param {number} version - The module's current unread-getter version.
 * @returns {{records: Array<UnreadGetter>, matters: boolean}} The getters, and whether any rule could refuse one.
 * @private
 */
function unreadGettersOf(slothlet, from, moduleID, epoch, version) {
	let byModule = WeakMapMethods.get(UNREAD_GETTERS, slothlet);
	if (byModule === undefined) {
		byModule = new Map();
		WeakMapMethods.set(UNREAD_GETTERS, slothlet, byModule);
	}
	const cached = MapMethods.get(byModule, moduleID);
	if (cached !== undefined && cached.epoch === epoch && cached.version === version) return cached;
	const records = [];
	const seen = new Set();
	const budget = { remaining: UNREAD_GETTER_BUDGET };
	const ownership = slothlet.handlers.ownership;
	const paths = ownership === undefined || ownership === null ? undefined : MapMethods.get(ownership.moduleToPath, moduleID);
	const list = paths === undefined ? null : setToArray(paths);
	for (let index = 0; list !== null && index < list.length; index++) {
		const node = nodeAtPath(slothlet, list[index]);
		if (node === null || node === undefined) continue;
		collectUnreadGetters(node, records, seen, budget, UNREAD_GETTER_DEPTH);
	}
	const permissionManager = slothlet.handlers.permissionManager;
	let matters = false;
	for (let index = 0; index < records.length && !matters; index++) matters = permissionManager.unreadGetterMayRefuse(records[index].path);
	const derived = { epoch, version, records, matters };
	MapMethods.set(byModule, moduleID, derived);
	return derived;
}

/**
 * Add the accessor members of one node and the nodes below it (#1606) to a derivation's records: each getter once,
 * by the node and its key. A getter the node holds as its own member is its adopted one (the read of it runs the
 * module's own getter); one the object it fronts holds is found on the object, its own or inherited along its
 * prototype, and run as the module's own. The walk reads descriptors alone, so nothing of the module's runs, and
 * never enters a node whose module is gone or one below another module's mount.
 *
 * @param {object} wrapper - The node.
 * @param {Array<UnreadGetter>} records - The derivation's records, added to.
 * @param {Set<object>} seen - The nodes visited, added to.
 * @param {{remaining: number}} budget - The nodes the derivation may still visit.
 * @param {number} depth - The levels still to walk.
 * @returns {void}
 * @private
 */
function collectUnreadGetters(wrapper, records, seen, budget, depth) {
	if (depth <= 0 || budget.remaining <= 0) return;
	if (wrapper === null || (typeof wrapper !== "object" && typeof wrapper !== "function") || SetMethods.has(seen, wrapper)) return;
	SetMethods.add(seen, wrapper);
	const internal = wrapper.____slothletInternal;
	if (internal === undefined || internal === null || internal.invalid === true || internal.removed === true) return;
	budget.remaining -= 1;
	const path = typeof internal.apiPath === "string" ? internal.apiPath : "";
	const held = new Set();
	for (let index = 0, keys = Reflect.ownKeys(wrapper); index < keys.length; index++) {
		const key = keys[index];
		if (typeof key !== "string") continue;
		const descriptor = Objects.getOwnPropertyDescriptor(wrapper, key);
		if (descriptor === undefined || typeof descriptor.get !== "function") continue;
		pushUnreadGetter(wrapper, key, path, records, held, descriptor);
	}
	const impl = internal.impl;
	if (impl !== null && typeof impl === "object" && !util.types.isProxy(impl) && !isTerminalData(impl)) {
		for (let holder = impl, hops = 0; holder !== null && holder !== undefined && holder !== Objects.prototype && hops < 4; hops++) {
			for (let index = 0, keys = Reflect.ownKeys(holder); index < keys.length; index++) {
				const key = keys[index];
				if (typeof key !== "string" || SetMethods.has(held, key)) continue;
				const descriptor = Reflect.getOwnPropertyDescriptor(holder, key);
				if (descriptor === undefined || typeof descriptor.get !== "function") continue;
				pushUnreadGetter(wrapper, key, path, records, held);
			}
			holder = Objects.getPrototypeOf(holder);
		}
	}
	if (depth <= 1) return;
	for (let index = 0, keys = Reflect.ownKeys(wrapper); index < keys.length; index++) {
		const key = keys[index];
		const descriptor = Objects.getOwnPropertyDescriptor(wrapper, key);
		if (descriptor === undefined || !("value" in descriptor)) continue;
		const child = resolveWrapper(descriptor.value);
		if (child !== null) collectUnreadGetters(child, records, seen, budget, depth - 1);
	}
	// The nodes standing for what the node's getters answered hang off it unindexed, so the member walk above does
	// not reach them: their own getters (one beneath another getter, a class instance's accessor) are the module's.
	if (typeof answerNodesBelow === "function") {
		const below = answerNodesBelow(wrapper);
		const list = below === undefined || below === null ? null : setToArray(below);
		for (let index = 0; list !== null && index < list.length; index++) {
			const answer = list[index];
			if (SetMethods.has(seen, answer)) continue;
			collectUnreadGetters(answer, records, seen, budget, depth - 1);
		}
	}
}

/**
 * Add one getter of a node to a derivation's records (#1606): the module's own getter for the key, found from the
 * object the node fronts where it holds one, or the accessor the node itself carries; never `then`, which an `await`
 * asks for, a framework key, or an engine accessor.
 *
 * @param {object} wrapper - The node.
 * @param {string} key - The member's key.
 * @param {string} path - The node's api path.
 * @param {Array<UnreadGetter>} records - The derivation's records, added to.
 * @param {Set<string>} held - The keys of the node recorded so far, added to.
 * @param {PropertyDescriptor} descriptor - The descriptor the walk found the accessor in: the node's own, or one the
 *   object it fronts holds, along its prototype (a class instance's accessor) — what the node answers with.
 * @returns {void}
 * @private
 */
function pushUnreadGetter(wrapper, key, path, records, held, descriptor) {
	if (key === "then" || isFrameworkReservedKey(key)) return;
	if (SetMethods.has(held, key)) return;
	SetMethods.add(held, key);
	const accessor = typeof wrapper.___implAccessor === "function" ? wrapper.___implAccessor(key) : null;
	const getter =
		accessor !== null && accessor.proxy !== true && typeof accessor.descriptor?.get === "function"
			? accessor.descriptor.get
			: typeof descriptor?.get === "function"
				? descriptor.get
				: Objects.getOwnPropertyDescriptor(wrapper, key)?.get;
	if (typeof getter !== "function") return;
	listPush(records, { wrapper, key, getter, path: path === "" ? key : `${path}.${key}` });
}

/**
 * What a call of a function slothlet cannot name is decided by (#1606): the unread getters of the module that handed
 * the function out, which the caller may be refused, run once, as their own module and not through the caller's
 * check, and what one answers is recorded as the node standing at the getter's path — which the call is then decided
 * by, as the same function stored as a data member is. No getter runs when no rule, for any caller, could refuse one
 * of the module's unread getters, or when the caller was told already and nothing has changed since: the caller is
 * found only then, and what it was told holds until a rule, the module, or a recorded answer changes.
 *
 * @param {object} slothlet - The instance.
 * @param {*} original - The function being used, as the caller holds it.
 * @param {object|null} from - The module that handed it out, or null when none is known.
 * @param {Array<object>|null} [readers=null] The callers to decide for, resolved already, when the call's own gate
 *   has them; resolved here when not.
 * @returns {object|string|undefined} The node the use is decided by, the path of the getter whose throw refuses the
 *   caller's unidentified functions of the module, or undefined when nothing decides it.
 * @private
 */
function unresolvedLeafOf(slothlet, original, from, readers = null) {
	const permissionManager = slothlet.handlers.permissionManager;
	if (!permissionManager.isEnabled() || !permissionManager.unreadGettersPossible()) return undefined;
	const raw = madeOriginal(original);
	if (raw === null || (typeof raw !== "object" && typeof raw !== "function") || util.types.isProxy(raw)) return undefined;
	if (trustedRootOwn.implWrapperOf(raw, slothlet) !== undefined || leafOfCopy(slothlet, raw) !== null) return undefined;
	const moduleID = from?.____slothletInternal?.moduleID;
	if (typeof moduleID !== "string" || moduleID === "") return undefined;
	const epoch = permissionManager.ruleEpoch;
	const version = permissionManager.unreadModuleVersion(moduleID);
	const unread = unreadGettersOf(slothlet, from, moduleID, epoch, version);
	if (unread.records.length === 0 || !unread.matters) return undefined;
	const identity = readers === null ? slothlet.contextManager?.getCallerIdentity?.(slothlet.instanceID) : null;
	const caller = readers === null ? identity?.currentWrapper : readers[0];
	if (caller === undefined || caller === null) return undefined;
	if (caller.____slothletInternal?.moduleID === moduleID) return undefined;
	// What a caller was told is kept per the caller's module, not the leaf that happens to run: every leaf of the
	// module is told the same about the module that handed the function out (#1606). The ceilings of the caller —
	// every call its ceiling runs inside — are resolved only when the caller is not told yet: what it was told
	// decides without them.
	const callerID = String(caller.____slothletInternal?.moduleID ?? "");
	const memo = permissionManager.unreadMemoGet(callerID, moduleID, epoch, version);
	if (memo !== undefined) return memo.refuse === null ? undefined : { refuse: memo.refuse };
	if (readers === null) readers = concatLists([caller], identityCeilings(identity));
	if (readers.length === 0) return undefined;
	return resolveUnreadGetters(slothlet, raw, from, moduleID, epoch, version, unread.records, readers, callerID, permissionManager);
}

/**
 * Run the unread getters of a module (#1606) that a reader may be refused, until one answers `raw`: each runs once,
 * as its own module and not through the caller's check (as a read of it as the module does), its answer is recorded
 * as the node standing at the getter's path, and a promise it answered is left alone, its rejection marked handled —
 * a run of the getter no reader asked for never ends a process. A getter that threw answers nothing and is not run
 * again; when none answered and one threw, the caller's unidentified functions of the module are refused until a
 * read answers, and the getter whose throw said so is named.
 *
 * @param {object} slothlet - The instance.
 * @param {object|Function} raw - The function being used.
 * @param {object|null} from - The module that handed the function out, as the resolution was given it.
 * @param {string} moduleID - The handing module's id.
 * @param {number} epoch - The current rule epoch.
 * @param {number} version - The module's current unread-getter version.
 * @param {Array<UnreadGetter>} records - The module's unread getters.
 * @param {Array<object>} readers - The callers to decide for.
 * @param {string} callerID - The caller module's id, what its memo is kept under.
 * @param {object} permissionManager - The instance's permission manager.
 * @returns {{leaf: object}|{refuse: string}|undefined} The node the use is decided by, the getter whose throw
 *   refuses it, or undefined when nothing decides it.
 * @private
 */
function resolveUnreadGetters(slothlet, raw, from, moduleID, epoch, version, records, readers, callerID, permissionManager) {
	let refused = null;
	let currentVersion = version;
	// A getter that answered may have made a node the first listing could not see (one getter beneath another, a class
	// instance's accessor): the listing is made again from what now stands, and the getters it holds are decided too.
	// A getter runs once, so the passes end.
	for (;;) {
		let recorded = false;
		for (let index = 0; index < records.length; index++) {
			const record = records[index];
			const state = permissionManager.unreadGetterState(record.wrapper, record.key);
			if (state !== undefined) {
				// A getter that threw answers nothing and is not run again (#1606): its throw refuses a reader who
				// may be refused it still, whoever asked before. The memo only caches what a resolution told one
				// caller — the getter's own throw is the refusal's record, so a rule added after it, and a second
				// denied module's call, are decided by it the same way.
				if (state === "threw") {
					let refuses = false;
					for (let ofIndex = 0; ofIndex < readers.length && !refuses; ofIndex++)
						refuses = permissionManager.unreadGetterRefuses(String(readers[ofIndex]?.____slothletInternal?.apiPath ?? ""), record.path);
					if (refuses) refused ??= record.path;
				}
				continue;
			}
			let refuses = false;
			for (let ofIndex = 0; ofIndex < readers.length && !refuses; ofIndex++)
				refuses = permissionManager.unreadGetterRefuses(String(readers[ofIndex]?.____slothletInternal?.apiPath ?? ""), record.path);
			if (!refuses) continue;
			permissionManager.unreadGetterMarkRun(record.wrapper, record.key, false);
			try {
				const answer = runAsMaker(record.wrapper, record.getter, record.wrapper.____slothletInternal.proxy, [], false, true);
				// A promise the getter answered is not followed: the run of the getter no reader asked for leaves its
				// rejection handled, so it never ends a process (#1606).
				if (answer !== null && typeof answer === "object" && util.types.isPromise(answer)) PromiseMethods.catch(answer, () => {});
				// Under fast attribution with the async runtime a class instance arrives inside the context wrapper that runtime
				// puts on it; the check looks at the instance behind it, and the node records that instance.
				const value = runtime_unwrapClassInstance(madeOriginal(answer));
				if (
					value !== null &&
					(typeof value === "object" || typeof value === "function") &&
					!util.types.isProxy(value) &&
					!isTerminalData(value) &&
					trustedRootOwn.implWrapperOf(value, slothlet) === undefined &&
					registeredWrapper(value) === undefined
				) {
					answerNode(record.wrapper, record.key, value);
					recorded = true;
				}
			} catch {
				permissionManager.unreadGetterMarkRun(record.wrapper, record.key, true);
				if (refused === null) refused = record.path;
			}
			const leaf = trustedRootOwn.implWrapperOf(raw, slothlet);
			if (leaf !== undefined) {
				permissionManager.unreadMemoSet(callerID, moduleID, epoch, currentVersion, null);
				return { leaf };
			}
		}
		if (!recorded) break;
		currentVersion = permissionManager.unreadModuleVersion(moduleID);
		records = unreadGettersOf(slothlet, from, moduleID, epoch, currentVersion).records;
	}
	permissionManager.unreadMemoSet(callerID, moduleID, epoch, currentVersion, refused);
	return refused === null ? undefined : { refuse: refused };
}

/**
 * The module that handed a function out (#1606): the one the caller's view of it crossed out as from, the maker of
 * the stand-in that stands for it, or — under `permissions.caller.attribution: "fast"`, where no stand-in is made —
 * the module the hand-out of the function was recorded as (see `moduleHandedOf`). Null when none of the instance's
 * modules handed it over.
 *
 * @param {*} value - The function as the caller holds it.
 * @returns {object|null} The module's wrapper, or null.
 * @private
 */
function handedFrom(value) {
	return WeakMapMethods.get(CROSSINGS, value)?.from ?? WeakMapMethods.get(STAND_IN_RECORDS, value)?.owner ?? moduleHandedOf(value) ?? null;
}

/**
 * The refusal a resolution's thrown getter asks for (#1606): the caller's unidentified functions of the module are
 * refused until a read answers, and the getter that threw names itself.
 *
 * @param {object} slothlet - The instance.
 * @param {string} getterPath - The api path of the getter that threw.
 * @returns {SlothletError} The error to throw.
 * @private
 */
function unreadGetterRefusal(slothlet, getterPath) {
	const identity = slothlet.contextManager?.getCallerIdentity?.(slothlet.instanceID);
	const callerPath = String(identity?.currentWrapper?.____slothletInternal?.apiPath ?? "");
	return new SlothletError(
		"PERMISSION_DENIED",
		{ caller: callerPath, target: segmentsOf(getterPath) },
		{ hint: "HINT_UNREAD_GETTER_REFUSED" }
	);
}

/**
 * Each runtime's own `context`, by its context manager, as {@link RUNTIME_SELVES} holds each runtime's `self`.
 * @type {Map<object, object>}
 * @private
 */
const RUNTIME_CONTEXTS = new Map();

/**
 * The module that stored each object or function in the runtime `context` (see {@link contextWritten}).
 * @type {WeakMap<object, object>}
 * @private
 */
const CONTEXT_WRITERS = new WeakMap();

/**
 * Values a module read from the runtime `context` that no module stored there: the host's, which a module storing them
 * again under another key does not make its own.
 * @type {WeakSet<object>}
 * @private
 */
const CONTEXT_HOST_VALUES = new WeakSet();

/**
 * A value read from the runtime `context`, as whoever reads it gets it: what the host stored is the value itself, shared
 * as the host meant it to be; what a module stored reaches another module through the class prototype guard
 * ({@link crossTo}), and the host and the module that stored it as itself. Only the value stored under a key is
 * covered: what a module puts into an object the host shares there is plain JavaScript between the modules holding it.
 * @param {object} ctx - The active context store.
 * @param {*} value - The value read.
 * @returns {*} What the reader gets.
 * @internal
 *
 * @example
 * return contextRead(ctx, ctx.context[prop]);
 */
function contextRead(ctx, value) {
	if (value === null || (typeof value !== "object" && typeof value !== "function")) return value;
	const reader = ctx?.currentWrapper;
	const isModule = Boolean(reader?.____slothletInternal) && WeakSetMethods.has(trustedRootOwn.genuineWrappers, reader);
	if (WeakMapMethods.has(CROSSINGS, value)) return isModule ? crossTo(value, reader, reader.____slothlet, null) : uncross(value);
	if (!isModule) return value;
	const writer = WeakMapMethods.get(CONTEXT_WRITERS, value);
	if (writer === undefined) {
		if (!isSlothletValue(value)) WeakSetMethods.add(CONTEXT_HOST_VALUES, value);
		return value;
	}
	return crossTo(value, reader, reader.____slothlet, writer);
}

/**
 * One value as a module gets it handed as a call's argument by `caller` (see {@link crossArgumentsFrom},
 * {@link ownArguments}, {@link ownInstances}): another module's as a view while the permission system
 * is on, its own as itself.
 * @param {object} wrapper - The wrapper of the module handed the value.
 * @param {*} value - The value.
 * @param {object|null} caller - The wrapper of the module handing it over, or null for the host.
 * @returns {*} What the module gets.
 * @private
 */
function handedAsArgument(wrapper, value, caller) {
	return wrapper.___ownInstances(wrapper.___ownArguments(wrapper.___crossArgumentsFrom([value], caller)))[0];
}

/**
 * What an event's payload reaches a listener as (#667): slothlet's event dispatcher hands it from the module that
 * emitted it to the module that registered the listener, so it crosses between modules as an argument does
 * ({@link carryTo}). A listener the host registered, and one of the emitting module's own, gets it as it was
 * emitted, as does everyone while the permission system is off.
 * @param {*} payload - The payload.
 * @param {object|null} listener - The wrapper of the module that registered the listener, or null for the host.
 * @param {object|null} emitter - The wrapper of the module that emitted it, or null for the host.
 * @param {object} slothlet - The instance.
 * @returns {*} What the listener is handed.
 * @public
 */
function eventPayloadFor(payload, listener, emitter, slothlet) {
	if (payload === null || (typeof payload !== "object" && typeof payload !== "function") || !listener?.____slothletInternal) return payload;
	const caller = emitter?.____slothletInternal ? emitter : null;
	if (caller !== null && makerOf(caller) === makerOf(listener)) return payload;
	// It is handed over as a call's argument is: what a module's call returned to the host and the host emits as it is
	// still comes from that module, and the listener's own module's value comes back to it as itself.
	const handed = handedAsArgument(listener, payload, caller);
	// What the host emits of its own is handed on as it is, a prototype of a module's as reading it would (#667).
	if (handed === payload && caller === null) return carryTo(payload, listener, slothlet);
	return handed;
}

/**
 * Whether `prop` is an api member of the wrapper, so a read must resolve to it rather than to
 * anything the wrapper or its proxy target would otherwise answer for that name (the wrapper's own
 * `name` / `length` / `toString` / …, or a function target's own `prototype`). A member is an export
 * of the loaded module (#475) — an own member adopted onto the wrapper, or an own key of an object
 * impl that keeps its members (a grafted or EventEmitter impl) — or an entry of the wrapper's folder
 * (#571), such as `session/name/` or `session/prototype.mjs`.
 * A function impl's own `name` / `length` are the function's, not exports, so function impls never
 * count.
 *
 * An unloaded lazy module's exports are unknown, so they never count: the wrapper answers until the
 * module loads. Deciding otherwise would mean loading (or parsing) the module to find out, which
 * defeats lazy mode — slothlet itself reads `name` on wrappers routinely. A lazy folder's entries are
 * different: the build already listed them, and handed them to the wrapper as `memberNames`, which
 * count until the folder loads.
 * @param {object} wrapper - The UnifiedWrapper whose property is being read.
 * @param {string|symbol} prop - Property key.
 * @returns {boolean} True when the read must resolve to the member.
 * @private
 */
function hasOwnMember(wrapper, prop) {
	if (typeof prop !== "string") return false;
	if (hasOwn(wrapper, prop)) return true;
	const internal = wrapper.____slothletInternal;
	// The folder's entry names only stand in for members that are not composed yet: once the wrapper
	// has loaded, its own members are the truth, so a member removed later stops counting (#571 review).
	// A removed node holds none either (#1539): the scan stands in for a load that can never happen, and
	// no invalidated wrapper holds a member, as eager's removed node does not.
	if (
		internal.mode === "lazy" &&
		!internal.state.materialized &&
		!internal.invalid &&
		(internal.memberNames ? SetMethods.has(internal.memberNames, prop) : false)
	)
		return true;
	const impl = internal.impl;
	// A member a callable's composition layer holds is the module's (a named export that won the slot of
	// the function's own `name` or `length`), not the function's built-in (#585 review).
	if (typeof impl === "function" && isCompositionLayer(impl) && ArrayMethods.includes(layerHeldKeys(impl), prop)) return true;
	if (Arrays.isArray(impl)) return isArrayMember(impl, prop) && hasOwn(impl, prop);
	return impl !== null && typeof impl === "object" && hasOwn(impl, prop);
}

/**
 * Whether a value is plain data: an object whose prototype is `Object.prototype` or null, or an array, and no Proxy.
 * @param {*} value - The value.
 * @returns {boolean} True when it is.
 * @private
 */
function isPlainData(value) {
	if (value === null || typeof value !== "object" || util.types.isProxy(value)) return false;
	if (Arrays.isArray(value)) return true;
	const prototype = Objects.getPrototypeOf(value);
	return prototype === Objects.prototype || prototype === null;
}

/**
 * Whether what stands at a path is an object member of a module's data, as opposed to a folder, a file, a function or a
 * namespace of the framework. Only a member of data is left out of a listing or a copy when the rules leave the reader
 * nothing of it: every other member is listed by name whatever the rules refuse beneath it.
 * @param {object} wrapper - The node whose member it is.
 * @param {string} targetPath - The member's api path.
 * @param {*} [member] - The member's value, as it is held, when the caller has it.
 * @returns {boolean} Whether it is data.
 * @private
 *
 * @example
 * // owner.mjs: export const config = { a: 1 };
 * isModuleDataMember(root, "owner.config", config); // true
 * isModuleDataMember(root, "owner", owner); // false: a file
 */
function isModuleDataMember(wrapper, targetPath, member = undefined) {
	// An object written to the api after it was built is data too, and so is a plain object or array no node stands for
	// yet, which only data holds (#826).
	const memberNode =
		nodeAtPath(wrapper.____slothlet, targetPath) ?? (member !== null && typeof member === "object" ? resolveWrapper(member) : null);
	const plainMember = member !== null && typeof member === "object" && isCompositionLayer(member) ? layerUnderlying(member) : member;
	const unwrappedData = memberNode === null && (holdsAssignedData(wrapper) || isPlainData(plainMember));
	// A node built under an object the host assigned is data, whatever flags its own construction left on it.
	let underAssigned = false;
	const standsForObject =
		memberNode === null
			? member !== null && typeof member === "object"
			: !memberNode.____slothletInternal.isCallable && !isDataMemberNode(memberNode);
	if (standsForObject) {
		const segs = splitText(String(targetPath), ".");
		for (let i = 1; i < segs.length && !underAssigned; i++) {
			const above = nodeAtPath(wrapper.____slothlet, ArrayMethods.join(copyList(segs, 0, i), "."));
			if (above !== null && holdsAssignedData(above)) underAssigned = true;
		}
	}
	return isDataMemberNode(memberNode) || underAssigned || unwrappedData;
}

/**
 * Whether the rules leave a reader nothing to read at the path of an object member of a module's data (see
 * {@link isDataMemberNode}): a read there is refused, and so is a
 * read of any member beneath it (`config.nested.**`, or a deny on `config.nested` alone, which covers what a member of a
 * module's data holds). Such a member is no data the reader may see, and is left out of what lists or serializes the
 * object holding it, as a member holding a value the reader may not read is. A more specific allow beneath it
 * (`config.nested.public`) leaves the member listed, holding what that allow lets through.
 * @param {object} wrapper - The node whose member it is.
 * @param {string} targetPath - The member's api path.
 * @param {{currentWrapper: object, context: object}|undefined} callerOverride - The reader, when it is not the one
 *   reading now.
 * @param {{wrapper: object, reader: object}|null} [kept] - The access a node a module kept is making.
 * @param {object|null} [access] - The read of `self` this is part of, when it was resolved already.
 * @param {*} [member] - The member's value, when the caller has it.
 * @param {"none"|"refusal"} [report] - What the decisions send, where another step of the read reports it.
 * @returns {boolean} Whether the reader may read nothing there.
 * @private
 *
 * @example
 * // rule: deny reader.** → owner.config.nested.**
 * Object.keys(self.owner.config); // ["prim", "open"], as for a denied primitive member
 */
function readsNothingBeneath(wrapper, targetPath, callerOverride, kept = null, access = null, member = undefined, report = undefined) {
	const decide = (path) => readGateDecision(wrapper, path, callerOverride, kept, access, null, "read", false, report);
	if (decide(targetPath).allowed) return false;
	if (!isModuleDataMember(wrapper, targetPath, member)) return false;
	const probePath = `${targetPath}.${ANY_MEMBER_SEGMENT}`;
	const beneath = decide(probePath);
	if (beneath.allowed) return false;
	// A more specific allow beneath the member lets what it names through, so the member is listed with just that.
	return !wrapper.____slothlet.handlers.permissionManager.allowsBeneath(beneath.caller, targetPath, probePath);
}

/**
 * Whether the reader may read something of a member of the self form: the read of the member's path, and for an
 * object member — the member itself, as it is held, whose functions a snapshot copy carries none of — something of
 * it. Its own members are asked what the read gate asks of them, a data member by the read of its path, an accessor
 * also by the call of the object that holds it, an object member by its own members; a member that is a Proxy is
 * decided by path like a module's own Proxy is, its kind left unread, so no trap of it runs for the listing. A
 * member a node hands out through its own traps is unwrapped to the member as it is held (see `unwrapSelfView`),
 * so a data member's view is decided as the data is, and never by the holder's call the listing asks for nothing
 * of. The first member that survives answers. String keys only: a symbol key reaches neither a listing nor a copy
 * through.
 * @param {object} wrapper - The node the member is read off (the api root's, for the self form).
 * @param {string} path - The member's api path.
 * @param {*} value - The member's value, as it is held.
 * @param {{wrapper: object, reader: object}|null} [kept] - The access a node a module kept is making.
 * @param {object|null} [access] - The read this is part of, when it was resolved already.
 * @param {Set<*>} [seen] - The values asked on the way down, against a cycle.
 * @returns {boolean} Whether anything of the member survives for the reader.
 * @private
 *
 * @example
 * // rules: deny reader.** → owner.config.**
 * // the reader's copy of `self` holds no `owner.config`, and a getter it may not call is left
 * // out of it, rather than listed and copied as an empty object
 */
function selfFormReadable(wrapper, path, value, kept = null, access = null, seen = new Set()) {
	if (value === null || typeof value !== "object" || SetMethods.has(seen, value)) {
		return readGateDecision(wrapper, path, undefined, kept, access).allowed;
	}
	SetMethods.add(seen, value);
	const subkeys = Objects.keys(value);
	for (let ofIndex = 0; ofIndex < subkeys.length; ofIndex++) {
		const subkey = subkeys[ofIndex];
		const joined = path === "" ? subkey : `${path}.${subkey}`;
		const descriptor = Reflect.getOwnPropertyDescriptor(value, subkey);
		if (descriptor && !("value" in descriptor)) {
			// An accessor the copy would run: the read of its path and the call of the object that holds it.
			if (
				readGateDecision(wrapper, joined, undefined, kept, access).allowed &&
				readGateDecision(wrapper, path, undefined, kept, access, null, "call").allowed
			)
				return true;
			continue;
		}
		// A member a node hands out through its own traps stands for the member as it is held: the view a read
		// gives (a member view a node handed out, a run's view, a guard's) is unwrapped to it, so the member is
		// decided as its own value is — the listing never asks the holder's call for a data member's view.
		const member = unwrapSelfView(rawBehind(descriptor?.value));
		if (member !== null && typeof member === "object") {
			// An api node the member is handed out as is read as the member is: the read of its path and the probe
			// beneath it, as a listing decides a node member (see `isReadRedacted`). The node is a Proxy like any
			// wrapper is, so it is told from a module's own Proxy the build handed out raw by the node behind it.
			if (resolveWrapper(member) !== null) {
				if (readsNothingBeneath(wrapper, joined, undefined, kept, access, member)) continue;
				return true;
			}
			// A Proxy beneath: the module's own Proxy is decided as the holder's call and the probe beneath it are (see
			// `isReadRedacted`) — its traps are the module's code, so reading through it is a call of the holder. Any
			// other Proxy — a view the framework built over the member — is decided by path alone, its kind left
			// unread, so no trap of it runs for the listing.
			if (util.types.isProxy(member)) {
				const moduleProxy = moduleProxyMember(member);
				if (moduleProxy) {
					const decide = (at, operation) => readGateDecision(wrapper, at, undefined, kept, access, null, operation);
					if (moduleProxyMemberOpen(wrapper, joined, null, decide, { array: Arrays.isArray(member) })) return true;
					continue;
				}
				if (readsNothingBeneath(wrapper, joined, undefined, kept, access, member)) continue;
				return true;
			}
			if (selfFormReadable(wrapper, joined, member, kept, access, seen)) return true;
			continue;
		}
		if (readGateDecision(wrapper, joined, undefined, kept, access).allowed) return true;
	}
	return false;
}

/**
 * Refuse a change module code makes to the api root that the same change at a node would be refused: a member
 * assigned, defined or deleted is a write at its name, and a change to the root itself (its prototype, its
 * extensibility) or under a symbol a write at the root's own path, which only who owns the whole tree may make. The
 * framework's namespace and root functions are refused to module code, as an assignment through `self` is.
 * @param {object} slothlet - The instance.
 * @param {string|symbol|null} prop - The member changed, or null for the root itself.
 * @returns {void}
 * @throws {SlothletError} `LOOSE_SET_NOT_OWNED`, `LOOSE_SET_UNATTRIBUTED` or `PERMISSION_DENIED`, as at a node.
 * @internal
 */
function assertRootChange(slothlet, prop) {
	if (slothlet.____buildDepth > 0 || MapMethods.has(FRAMEWORK_WRITES, slothlet.boundApi)) return;
	assertOwnedWriteAt(rootGate(slothlet), typeof prop === "string" ? [prop] : []);
	if (!SetMethods.has(SELF_FRAMEWORK_ROOTS, prop)) return;
	const identity = slothlet.contextManager?.getCallerIdentity?.(slothlet.instanceID);
	if (identity?.currentWrapper || identity?.unresolved) slothlet.handlers.apiManager.normalizeApiPath([prop]);
}

/**
 * A fixed descriptor of the node's target, as the invariants require it, once the caller may read its value.
 *
 * @param {object} wrapper - The node's wrapper.
 * @param {string|symbol} prop - The key.
 * @param {PropertyDescriptor|undefined} descriptor - The target's own descriptor.
 * @param {boolean} [asHeld=false] - Whether a view is asking for the member as it is held (see
 *   {@link describeAsHeld}), which no reader's rules decide.
 * @param {{wrapper: object, reader: object}|null} [kept] - The access a node a module kept is making (see
 *   {@link resolveEnforcedCaller}).
 * @returns {PropertyDescriptor|undefined} The descriptor.
 * @throws {SlothletError} PERMISSION_DENIED for a read-only value the caller may not read.
 * @private
 */
function fixedDescriptor(wrapper, prop, descriptor, asHeld = false, kept = null) {
	// A view mirroring this member onto its shadow asks for it as it is held (see describeAsHeld).
	if (asHeld) return descriptor;
	// A stand-in for the module's code is described to anyone: each use of it is checked (see pinnedCodeMember).
	if (
		descriptor &&
		"value" in descriptor &&
		!descriptor.configurable &&
		!descriptor.writable &&
		!WeakMapMethods.has(PINNED_CODE_MEMBERS, descriptor.value)
	)
		wrapper.___gateFixedValue(prop, descriptor.value, kept);
	return descriptor;
}

/**
 * The member a view is asking its node to describe as it is held, whoever reads it: that node and key, taken by
 * the node's descriptor trap as it starts, before any code that read might run can make a read of its own.
 * @type {{wrapper: object, prop: string|symbol}|null}
 * @private
 */

/**
 * Where a key of an array node is held: the composition layer for a member it holds (a named export), and
 * otherwise the module's own array under it, which a write or delete through the layer would only hide.
 *
 * @param {Array<*>} impl - The node's impl: the module's array, or a composition layer over it.
 * @param {string|symbol} prop - The key.
 * @returns {Array<*>} The object to change.
 * @private
 */
function arrayKeyHolder(impl, prop) {
	return isCompositionLayer(impl) && !ArrayMethods.includes(layerHeldKeys(impl), prop) ? layerUnderlying(impl) : impl;
}

/**
 * Refuse a call by code of a module that is gone (#625): it owns nothing, and the rules naming its old path are
 * another module's now, so none of them allows it anything.
 * @param {object} wrapper - The wrapper being called.
 * @param {object} callerWrapper - The calling module's wrapper.
 * @param {string} targetPath - The called path.
 * @returns {void}
 * @throws {SlothletError} `PERMISSION_DENIED` when the caller's module is gone.
 * @private
 */
function refuseRemovedCaller(wrapper, callerWrapper, targetPath) {
	if (!wrapper.____slothlet.handlers.apiManager.isRemovedCaller(callerWrapper)) return;
	throw new wrapper.____SlothletError("PERMISSION_DENIED", {
		caller: String(callerWrapper.____slothletInternal.apiPath ?? ""),
		target: segmentsOf(targetPath)
	});
}

/**
 * Whether who made a call could matter to its verdict, so the frames have to be read to tell a function of a module's the
 * host called itself from the host's own code. False for a call into a target no deny, no conditional rule and no `requires`
 * can keep from any module (with a deny policy, one open to every module by an unconditional `**` allow), made on the async
 * runtime with primitive arguments, no hook to fire, no module removed or reloaded, and no audit of each decision: whoever
 * made it, the call is allowed, and nothing it is handed or hands back is decided by who made it.
 * @param {object} wrapper - The target's wrapper.
 * @param {object} permissionManager - The instance's permission manager.
 * @param {string} targetPath - The called path.
 * @param {Array<*>} callArgs - The call's arguments.
 * @param {*} thisArg - The call's receiver.
 * @param {object|null} kept - The access of a node a module kept, when the call is one.
 * @param {object|null} preResolved - The caller identity resolved before the call, when there is one.
 * @returns {boolean} True when who made the call has to be told.
 * @private
 */
function callerCouldBeRefused(wrapper, permissionManager, targetPath, callArgs, thisArg, kept, preResolved) {
	const slothlet = wrapper.____slothlet;
	// The live runtime names a caller for what runs in a flow no call waits for, from its frames.
	if (slothlet.contextManager?.carriesFlowCaller === false || kept !== null || preResolved !== null) return true;
	if (!permissionManager.callerMatters || permissionManager.callerMatters(targetPath)) return true;
	if (slothlet.handlers.apiManager.anyCallerGone || slothlet.handlers.hookManager?.mayMatch?.(targetPath)) return true;
	// A value crossing the call is handed over as a view by who the caller is.
	if (
		thisArg !== undefined &&
		thisArg !== null &&
		!isSlothletValue(thisArg) &&
		(typeof thisArg === "object" || typeof thisArg === "function")
	)
		return true;
	for (let index = 0, count = callArgs?.length ?? 0; index < count; index++) {
		const value = callArgs[index];
		if (value !== null && (typeof value === "object" || typeof value === "function")) return true;
	}
	return false;
}

/**
 * Enforce call/construct-level permission gating for a wrapper invocation.
 *
 * Shared by `applyTrap` (function calls) and `constructTrap` (`new` construction) so
 * both enforcement points behave identically. Only inter-module calls are gated —
 * external user code has no caller context and is exempt (mirroring the read gate).
 * When a caller context is present, the caller's api/file path and the target
 * wrapper's api/file path are resolved and handed to `enforceAccess`; a denied
 * verdict throws `PERMISSION_DENIED`.
 *
 * @param {object} wrapper - The target UnifiedWrapper being called or constructed.
 * @param {Array<*>} callArgs - The arguments of the call/construct being gated, threaded into the
 *   rule's function conditions as `{ args, target }` (#455) so a condition can authorize on the
 *   resource named in the call itself.
 * @param {boolean} [promote=false] - Whether this gate may defer to an async principal resolve
 *   (#459). True only for a call (applyTrap); construct must answer synchronously, so a stale
 *   principal there leaves its rule a non-match.
 * @param {{store?: object|null, identity?: object}|null} [resolved=null] - Receives the caller identity the gate
 *   resolved and the store it resolved it on, so the call can be entered with it instead of reading it again.
 * @param {{store: object|null, identity: object}|null} [preResolved=null] - A caller identity resolved for this
 *   call before an await (see applyWithEntry), enforced instead of reading the identity again.
 * @returns {Promise<void>|undefined} `undefined` when the gate was decided synchronously; a Promise
 *   when `promote` is set and a required principal is stale — it resolves once the principals are
 *   current and the call is allowed, and rejects with PERMISSION_DENIED otherwise.
 * @param {{wrapper: object, reader: object}|null} [kept] - The access a node a module kept is making (see
 *   {@link resolveEnforcedCaller}).
 * @throws {SlothletError} PERMISSION_DENIED when the call/construct is denied by a rule.
 * @private
 */
function enforcePermission(wrapper, callArgs, promote = false, kept = null, resolved = null, preResolved = null, thisArg = undefined) {
	const permissionManager = wrapper.____slothlet.handlers?.permissionManager;
	if (!permissionManager || !permissionManager.isEnabled()) return;

	const targetPath = wrapper.____slothletInternal.apiPath;
	// #455: resource-scoped gate metadata — the call's own args + the concrete target path — forwarded
	// to any function condition on a matching rule as its second argument.
	const callMeta = { args: callArgs, target: targetPath };
	// Fail closed on an absent/forged caller inside an active context; host-initiated calls stay
	// allowed via the trusted-root marker (see resolveEnforcedCaller). A call no rule can refuse any module does not ask
	// by its frames who made a call no flow names a caller for: whoever it was, it is allowed.
	const told = callerCouldBeRefused(wrapper, permissionManager, targetPath, callArgs, thisArg, kept, preResolved);
	let decision = resolveEnforcedCaller(wrapper, undefined, kept, preResolved, told);
	// The caller identity this gate resolved, for the call to enter with: re-reading it would walk the stack
	// again, and after a deferred gate the stack no longer holds the caller at all.
	if (resolved && decision.identity) {
		resolved.store = decision.ctx ?? null;
		resolved.identity = decision.identity;
	}
	decision = loadingCaller(wrapper.____slothlet, decision, preResolved, kept);
	if (decision.verdict === "allow") {
		// Host-initiated, normally exempt — but a module-private target still routes through
		// enforcement so the `permissions.private.host` policy applies and is audited (#260).
		if (
			permissionManager.isPrivateTarget?.(targetPath) &&
			!permissionManager.enforceAccess(null, targetPath, null, wrapper.____slothletInternal.filePath, null, callMeta)
		) {
			throw new wrapper.____SlothletError("PERMISSION_DENIED", { caller: null, target: segmentsOf(targetPath) });
		}
		return;
	}
	if (decision.verdict === "deny") {
		throw new wrapper.____SlothletError("PERMISSION_DENIED", {
			caller: null,
			target: segmentsOf(targetPath)
		});
	}
	const { callerWrapper, ceilings, ctx } = decision;
	// Code of a module that is gone is allowed no call: the rules naming its old path are another module's now (#625).
	refuseRemovedCaller(wrapper, callerWrapper, targetPath);
	const runtimeContext = ctx?.context ?? null;
	// A leaf's own function handed over as a value (imported raw from its file) is gated for the caller as though
	// it had called it through `self` (#597): the call it is handed to would otherwise run it with its own rights.
	// A function slothlet cannot name (#1606) is collected beside them: the unread getters of the module that handed
	// it out decide what the caller may do with it.
	const handedReaders = concatLists([callerWrapper], ceilings);
	const unresolvedHanded = permissionManager.unreadGettersPossible() ? [] : null;
	const handed = handedLeafFunctions(thisArg, callArgs, wrapper.____slothlet, unresolvedHanded);
	if (handed) {
		for (let h = 0; h < handed.length; h++) {
			const leaf = handed[h];
			const leafPath = leaf.____slothletInternal.apiPath;
			for (let ofIndex = 0, ofList = handedReaders; ofIndex < ofList.length; ofIndex++) {
				const caller = ofList[ofIndex];
				enforceCallAs(leaf, permissionManager, caller, leafPath, runtimeContext, { args: [], target: leafPath }, false);
			}
		}
	}
	if (unresolvedHanded !== null && unresolvedHanded.length > 0) {
		for (let u = 0; u < unresolvedHanded.length; u++) {
			const decided = unresolvedLeafOf(wrapper.____slothlet, unresolvedHanded[u], handedFrom(unresolvedHanded[u]), handedReaders);
			if (decided !== undefined && decided.refuse !== undefined) throw unreadGetterRefusal(wrapper.____slothlet, decided.refuse);
			// The answer recorded, the function is a leaf of the module that handed it out now: gated as one is, for
			// the caller and every ceiling of its (#597).
			const leaf = decided?.leaf;
			if (leaf === undefined || leaf.____slothletInternal?.moduleID === wrapper.____slothletInternal?.moduleID) continue;
			const leafPath = leaf.____slothletInternal.apiPath;
			for (let ofIndex = 0, ofList = handedReaders; ofIndex < ofList.length; ofIndex++)
				enforceCallAs(leaf, permissionManager, handedReaders[ofIndex], leafPath, runtimeContext, { args: [], target: leafPath }, false);
		}
	}
	let gate = enforceCallAs(wrapper, permissionManager, callerWrapper, targetPath, runtimeContext, callMeta, promote);
	// Code a caller supplied to another call runs as the supplier, and every call of its ceiling has to allow
	// the access as well (#597) — checked after the supplier, never instead of it. A ceiling member that is no leaf
	// of an export — a node standing for a module of the instance, as the every-module hold names them (#1726) — is
	// no code of the target's file: its co-sign is asked by its rules, where the self-call bypass answers for code
	// of a file calling its own and would exempt the module the call targets from the hold.
	for (let i = 0; i < ceilings.length; i++) {
		const ceiling = ceilings[i];
		const options = moduleNodeCaller(ceiling) ? RULES_ONLY_CALLER : null;
		gate = gate
			? PromiseMethods.then(gate, () =>
					enforceCallAs(wrapper, permissionManager, ceiling, targetPath, runtimeContext, callMeta, true, options)
				)
			: enforceCallAs(wrapper, permissionManager, ceiling, targetPath, runtimeContext, callMeta, promote, options);
	}
	return gate;
}

/**
 * Whether a caller wrapper is a node standing for a module of its instance rather than a leaf of an export's code:
 * it belongs to a module and records no export path — a folder's node, or a file's own when the file composes its
 * folder (Rule 8). A leaf whose module origin was never recorded (a leaf built at runtime) reads as a node's too,
 * and is asked by its rules the same way; a leaf of an export keeps the self-call bypass, for it is code.
 * @param {object} wrapper - The caller wrapper.
 * @returns {boolean} True for a node standing for a module.
 * @private
 */
function moduleNodeCaller(wrapper) {
	const internal = wrapper?.____slothletInternal;
	return Boolean(internal?.moduleID != null && internal?.exportPath == null && internal?.apiPath);
}

/**
 * Refuse a closing made on a node when it is a closing of api structure (#1464), for every way of closing a node or
 * fixing a member of it: on the node, through a run's view of it and through the stand-in of a node not loaded. The
 * permission refusal comes first, and only where the structure refusal would be given: a caller that may not call the
 * node, or any node it stands for, meets its own refusal, and a closing of data asks nothing. An instance that may close
 * its structure is asked nothing, and a write the framework makes is not a caller's closing.
 * @param {UnifiedWrapper} wrapper - The node the closing is made on.
 * @param {string} where - What was being closed, as the i18n key that names it (`STRUCTURE_CLOSE_WHERE_*`).
 * @param {string} path - The path the refusal names.
 * @param {boolean|null} [structure=null] - Whether it is a closing of structure, when the caller has judged that already.
 * @returns {void}
 * @throws {SlothletError} PERMISSION_DENIED or API_STRUCTURE_CLOSE_REFUSED.
 * @private
 */
function refuseNodeStructureClose(wrapper, where, path, structure = null) {
	if (!refusesStructureClose(wrapper.____slothlet) || MapMethods.has(FRAMEWORK_WRITES, wrapper)) return;
	if (!(structure ?? closeKindIsStructure(wrapper.____slothlet, wrapper))) return;
	const chain = aliasChain(wrapper);
	for (let index = 0; index < chain.length; index++) enforcePermission(chain[index], [], false);
	refuseStructureClose(wrapper.____slothlet, where, path);
}

/**
 * The readers of the load a file's top level is running in, found by the reader the load's first path has: the entry
 * answers it, so no second list is kept (#1716).
 * @param {object} slothlet - The instance.
 * @param {object} reader - The reader a kept node reads for, one the load's first path has.
 * @returns {object[]|null} The readers, or null when no load of the file holds them.
 * @private
 */
function loadingReadersOf(slothlet, reader) {
	const internal = reader?.____slothletInternal;
	if (internal === undefined || internal === null) return null;
	const loads = slothlet.processors.loader.loadsOfFile(internal.filePath, internal.moduleID);
	for (let index = 0; index < loads.length; index++)
		if (loads[index].readers !== undefined && loads[index].readers[0] === reader) return loads[index].readers;
	return null;
}

/**
 * The paths the file whose top level is running now can run as, each in the form a caller has, or null outside a load.
 * The readers are made once per load and kept on the load's own entry (see {@link Loader#loadingFile}), so the same
 * read twice answers the same reader (#1716).
 * @param {object} slothlet - The instance.
 * @returns {object[]|null} The callers.
 * @private
 */
function loadingCallers(slothlet) {
	const load = loadingTopLevel(slothlet);
	if (!load?.paths?.length) return null;
	if (load.readers === undefined)
		load.readers = mapList(load.paths, (apiPath) => ({ ____slothletInternal: { apiPath, filePath: load.path, moduleID: load.moduleID } }));
	return load.readers;
}

/**
 * The caller of an access a file's top level makes as the file loads (#1716): the file, under every path its top level can
 * run as, each of which has to be allowed, whatever the flow names (no one, or the host). Any other access keeps the
 * caller it was resolved to.
 * @param {object} slothlet - The instance.
 * @param {object} decision - The caller as {@link resolveEnforcedCaller} resolved it.
 * @param {object|null} [preResolved=null] - The identity a view handed on, when it read one.
 * @param {{wrapper: object, reader: object}|null} [kept=null] - The access a node a module kept is making.
 * @returns {object} The decision to enforce.
 * @private
 */
function loadingCaller(slothlet, decision, preResolved = null, kept = null) {
	// An access through a view the top level took comes with the identity the view read, which names no one in a load: the
	// view says which file it was made for.
	const callers =
		preResolved === null
			? loadingCallers(slothlet)
			: kept !== null && decision.verdict === "deny" && decision.identity?.unresolved && decision.ctx?.moduleLoad
				? loadingReadersOf(slothlet, kept.reader)
				: null;
	if (callers === null) return decision;
	return {
		verdict: "enforce",
		callerWrapper: callers[0],
		ceilings: filterList(callers, (caller) => caller !== callers[0]),
		ctx: decision.ctx ?? {}
	};
}

/**
 * A node a file's top level takes, as the file loads, off an api root that holds the member fixed (a root the host froze
 * or sealed): refused when a rule could refuse the file anything at the node or beneath it (#1716). The root answers such
 * a member with the value itself, so nothing else stands between the node and a call made through it later.
 * @param {object} wrapper - The root's gate.
 * @param {*} value - The value read.
 * @returns {void}
 * @throws {SlothletError} PERMISSION_DENIED naming the path refused.
 * @private
 */
function enforceLoadClosedRead(wrapper, value) {
	const slothlet = wrapper.____slothlet;
	const permissionManager = slothlet.handlers?.permissionManager;
	if (!permissionManager?.isEnabled?.()) return;
	const node = resolveWrapper(value);
	if (!node || node.____slothlet !== slothlet || node.___holdsValue()) return;
	// No leaf's call takes a node off a closed root past this check, so the file's functions count on a reload as well.
	const paths = loadingTopLevel(slothlet, true)?.paths ?? [];
	const nodePath = String(node.____slothletInternal.apiPath ?? "");
	for (let i = 0; i < paths.length; i++)
		if (permissionManager.readMayRefuseBeneath(paths[i], nodePath))
			throw new node.____SlothletError("PERMISSION_DENIED", { caller: paths[i], target: segmentsOf(nodePath) });
}

/**
 * Enforce one caller's access to a call or construct — the rule check behind {@link enforcePermission}.
 *
 * @param {object} wrapper - The target UnifiedWrapper being called or constructed.
 * @param {object} permissionManager - The instance's PermissionManager.
 * @param {object} callerWrapper - The caller to check.
 * @param {string} targetPath - The target's api path.
 * @param {object|null} runtimeContext - The caller's per-request context.
 * @param {PermissionCallMeta} callMeta - `{ args, target }` of the gated call.
 * @param {boolean} [promote=false] - Whether the gate may defer to an async principal resolve (#459).
 * @param {Readonly<{noSelfBypass: true}>|null} [options=null] - Set for a ceiling member standing for a module
 *   (#1726): the check asks the caller's rules alone — the self-call bypass answers for code of a file calling its
 *   own, and a module's co-sign is not that.
 * @returns {Promise<void>|undefined} `undefined` when decided synchronously; a Promise when deferred.
 * @throws {SlothletError} PERMISSION_DENIED when the caller is denied.
 * @private
 */
function enforceCallAs(wrapper, permissionManager, callerWrapper, targetPath, runtimeContext, callMeta, promote, options = null) {
	// The ?? fallbacks are defensive — .apiPath and .filePath are always set on live wrappers.
	/* v8 ignore start */
	const callerPath = callerWrapper.____slothletInternal?.apiPath ?? "";
	const callerFilePath = callerWrapper.____slothletInternal?.filePath ?? null;
	const targetFilePath = wrapper.____slothletInternal.filePath ?? null;
	/* v8 ignore stop */

	// #459: a promotable gate first scans for stale principals. When the scan finds none, the enforcement
	// right after it runs with principal grace, so a `ttl` that expires between the two clock reads
	// cannot flip the verdict (the epoch must still match; only the age check is waived).
	let enforceOptions = null;
	if (promote) {
		const pending = wrapper.___deferForPrincipals(
			permissionManager,
			callerPath,
			targetPath,
			callerFilePath,
			targetFilePath,
			runtimeContext,
			callMeta
		);
		if (pending) return pending;
		enforceOptions = PRINCIPAL_GRACE;
	}

	if (
		!permissionManager.enforceAccess(
			callerPath,
			targetPath,
			callerFilePath,
			targetFilePath,
			runtimeContext,
			callMeta,
			options ? { ...enforceOptions, ...options } : enforceOptions
		)
	) {
		throw new wrapper.____SlothletError("PERMISSION_DENIED", {
			caller: callerPath,
			target: segmentsOf(targetPath)
		});
	}
}

/**
 * Enforcement options for a gate that has just established its required principals are current (#459).
 * @type {Readonly<{ principalGrace: true }>}
 * @private
 */
const PRINCIPAL_GRACE = Objects.freeze({ principalGrace: true });

/**
 * Enforcement options for a ceiling member standing for a module (#1726): the check asks the caller's rules alone —
 * the self-call bypass answers for code of a file calling its own, and a module's co-sign is not that.
 * @type {Readonly<{ noSelfBypass: true }>}
 * @private
 */
const RULES_ONLY_CALLER = Objects.freeze({ noSelfBypass: true });

/**
 * A caller identity handed to the next call of one wrapper (see {@link applyWithEntry}).
 * @type {{wrapper: object, entry: {store: object|null, identity: object}}|null}
 * @private
 */

/**
 * The impl each wrapper last registered its leaf-function records under (#1041), so the records under the impl it
 * replaces go as it registers under another. Held weakly by the wrapper; the impl is a function Node's loader keeps,
 * so the entry dies with the wrapper.
 * @type {WeakMap<object, object|Function>}
 * @private
 */
const LAST_REGISTERED_IMPL = new WeakMap();

/**
 * Record a wrapper's function as its leaf function (#597; see {@link implWrappers}): the function itself (and the
 * module's function under it when it is a composition layer), or the
 * `default` export of a namespace, read from its descriptor so no getter runs.
 * @param {object} wrapper - The wrapper.
 * @param {*} impl - Its implementation.
 * @returns {void}
 * @private
 */
function registerLeafFunction(wrapper, impl) {
	// The records the wrapper holds under the impl it registered before go as it registers under another (#1041):
	// the impl it replaced is a function Node's ESM loader keeps for as long as the process runs, so an entry left
	// under it — the WeakRef and the table slot it takes — would stay for the instance's whole life. The wrapper
	// still answers: under the impl it takes now, which registers just below; entries another live node answers are
	// kept (see dropFunctionRecords, which this goes through).
	const previous = WeakMapMethods.get(LAST_REGISTERED_IMPL, wrapper);
	if (previous !== undefined && previous !== impl) releaseReplacedImplRecords(wrapper, previous);
	WeakMapMethods.set(LAST_REGISTERED_IMPL, wrapper, impl);
	if (typeof impl === "function") {
		trustedRootOwn.recordImplWrapper(impl, wrapper);
		// A composition layer stands over the module's own function, which is what the module's code holds and hands out.
		const underlying = layerUnderlying(impl);
		if (underlying !== impl && typeof underlying === "function") trustedRootOwn.recordImplWrapper(underlying, wrapper);
		return;
	}
	if (!isNode) return;
	const fallback = implDefault(impl);
	if (typeof fallback === "function") trustedRootOwn.recordImplWrapper(fallback, wrapper);
}

/**
 * An object implementation's own `default`, read from its descriptor so no getter or Proxy trap (module code) runs.
 * @param {*} impl - A wrapper's implementation.
 * @returns {*} Its `default` data value, or undefined for a function, a Proxy, an accessor or no `default`.
 * @private
 */
function implDefault(impl) {
	if (impl === null || typeof impl !== "object" || util.types.isProxy(impl)) return undefined;
	try {
		return Objects.getOwnPropertyDescriptor(impl, "default")?.value;
	} catch {
		// A module namespace whose `default` binding is not initialised yet holds none.
		return undefined;
	}
}

/**
 * Complete a read made by a function a module took from the api (an accessor's getter) under the identity of
 * the module that took it: the read gate for a terminal value, and a captured view of a child, as the same read
 * made by that module would have had.
 *
 * @param {object} wrapper - Wrapper the member belongs to.
 * @param {string|symbol} prop - The member read.
 * @param {*} value - What the read returned.
 * @param {{wrapper: object, ceiling: object|null}|null} reader - The module that took the function (see
 *   {@link capturedReader}).
 * @returns {*} The value, or a captured view of it.
 * @private
 */
function readAsReader(wrapper, prop, value, reader) {
	if (!reader || value === undefined) return value;
	if (isTerminalData(value)) {
		const context = wrapper.____slothlet.contextManager?.tryGetContext?.()?.context ?? null;
		enforceRead(wrapper, prop, value, { currentWrapper: reader.wrapper, ceiling: reader.ceiling, context });
		return value;
	}
	return resolveWrapper(value) === null ? value : capturedView(value, reader.wrapper, true, reader.ceiling);
}

/**
 * Attach the reading module's identity to a wrapper on its way out of the `get` trap.
 *
 * A reference read out of the api can be invoked long after the read, from a boundary that carries no
 * caller — a scheduler slothlet did not patch, or one in another realm. Nothing reads `self` at that
 * point, so the executing-module guard has nothing to refuse and the call would arrive unattributed,
 * which enforcement reads as host-initiated. The read itself is the last moment the reader's identity
 * is known, so it is recorded here.
 *
 * Costs nothing unless permissions are enabled and a module is doing the reading: a host read through
 * the bound `api` object has no executing module, so nothing is attached and host access is unchanged.
 *
 * @param {object} wrapper - Parent wrapper whose property was read.
 * @param {string|symbol} prop - The member read.
 * @param {*} value - Value the `get` trap resolved.
 * @param {object|null} [access=null] - The access the read is part of (see {@link beginAccess}).
 * @returns {*} The value, or a per-reader view of it.
 * @private
 */
function bindCapturedIdentity(wrapper, prop, value, access = null) {
	if (typeof prop !== "string" && typeof prop !== "symbol") return value;
	if (value === null || (typeof value !== "object" && typeof value !== "function")) return value;
	const permissionManager = wrapper.____slothlet.handlers?.permissionManager;
	if (!permissionManager || !permissionManager.isEnabled()) return value;
	// Checked before anything costlier. The escape hatch exists for compatibility rather than cost: code
	// written against earlier versions may stash an api reference inside a module and call it from host
	// context expecting the host's standing, which this deliberately no longer grants. Measured overhead
	// is a few percent on permission-enabled instances — a per-reader object per wrapper read, which is
	// irreducible, since telling holders apart is the whole point of having one.
	// Optional call: a partial permission manager (a stub, or one from an older build) may not implement
	// it, and absent means the secure default rather than off.
	if (permissionManager.isCaptureEnabled?.() === false) return value;

	const inner = resolveWrapper(value);
	if (inner === null) return value;

	// Under lazy composition a chained read hands back a waiting proxy, which resolves against the
	// *base* of the chain rather than the property just read — `self.db.write.insert` yields one whose
	// wrapper is `db`. Binding to that would enforce against `db` instead of the leaf. A genuine child
	// wrapper's path ends in the property it was read from, which tells the two apart. Waiting proxies
	// need nothing here: they already snapshot the reader during chain traversal and reinstate it via
	// `__authoritativeWrapper` when they resolve.
	const innerPath = inner.____slothletInternal?.apiPath;
	/* v8 ignore next -- apiPath is always set on a resolved wrapper; guarded so a partially-built one
	   cannot throw on the hot read path. */
	// A symbol member's path ends in the symbol's description, as the child's path is built from `String(symbol)`.
	if (
		!innerPath ||
		(typeof prop === "symbol"
			? !StringMethods.endsWith(innerPath, `.${String(prop)}`)
			: ArrayMethods.pop(splitText(innerPath, ".")) !== prop)
	)
		return value;

	const capturedIdentity = accessIdentity(access, wrapper.____slothlet.contextManager);
	const loading = loadingCallers(wrapper.____slothlet);
	// What a file's top level takes as it loads is the file's, as what a leaf takes is the leaf's (#1716).
	if (loading !== null) return capturedView(value, loading[0], true, Reflect.apply(combineCeilings, undefined, copyList(loading, 1)));
	const capturedCaller = capturedIdentity?.currentWrapper;
	if (!capturedCaller) return value;
	// A reader that is code supplied to another call keeps that call as its ceiling, so the reference cannot
	// carry the supplier past what the call it read inside may do (#597).
	return capturedView(value, capturedCaller, true, capturedIdentity.ceiling ?? null);
}

/**
 * Whether `Object.defineProperty(object, prop, descriptor)` would succeed, decided without defining it
 * (ValidateAndApplyPropertyDescriptor's checks). A definition that must land on two objects is checked
 * against both first, so one refusing it leaves the other unchanged. An array's `length` is also
 * refused when it would cut off a non-configurable element.
 *
 * @param {object} object - Object to define on.
 * @param {string|symbol} prop - Property key.
 * @param {PropertyDescriptor} descriptor - Descriptor to define.
 * @returns {boolean} True when the definition would be accepted.
 * @private
 *
 * @example
 * canDefine(Object.freeze([1]), "0", { value: 2 }); // false
 */
function canDefine(object, prop, descriptor) {
	const current = Reflect.getOwnPropertyDescriptor(object, prop);
	if (current === undefined) return Reflect.isExtensible(object);
	if (Arrays.isArray(object) && prop === "length" && "value" in descriptor) {
		// Only the indices the array holds are checked: a sparse array can have any length up to 2^32 - 1.
		for (let ofIndex = 0, ofList = Reflect.ownKeys(object); ofIndex < ofList.length; ofIndex++) {
			const key = ofList[ofIndex];
			if (
				isArrayIndex(key) &&
				// Keys from 2^32 - 1 up are ordinary properties, which a shorter length does not remove.
				Number(key) < 4294967295 &&
				Number(key) >= descriptor.value &&
				Reflect.getOwnPropertyDescriptor(object, key).configurable === false
			) {
				return false;
			}
		}
	}
	if (current.configurable) return true;
	if (descriptor.configurable === true) return false;
	if ("enumerable" in descriptor && descriptor.enumerable !== current.enumerable) return false;
	const isAccessor = "get" in descriptor || "set" in descriptor;
	const isData = "value" in descriptor || "writable" in descriptor;
	if (!isAccessor && !isData) return true;
	if (isAccessor !== !("value" in current)) return false;
	if (isAccessor) {
		return (!("get" in descriptor) || descriptor.get === current.get) && (!("set" in descriptor) || descriptor.set === current.set);
	}
	if (current.writable) return true;
	return descriptor.writable !== true && (!("value" in descriptor) || Objects.is(descriptor.value, current.value));
}

/**
 * The value a sealed node's shell holds for a data member: a terminal value as it is, and anything else as
 * the member's api node, never the module's own object, which a fixed descriptor would hand to every reader.
 *
 * @param {UnifiedWrapper} wrapper - The node's wrapper.
 * @param {string|symbol} prop - The member.
 * @returns {*} The value to hold.
 * @private
 */
function shellValue(wrapper, prop) {
	const { impl, proxy } = wrapper.____slothletInternal;
	const held = () => (hasOwn(wrapper, prop) ? Objects.getOwnPropertyDescriptor(wrapper, prop) : undefined);
	let raw;
	if (Arrays.isArray(impl)) raw = Reflect.get(impl, prop, impl);
	else if (held() && "value" in held()) {
		// A member's node is unwrapped only to the primitive it holds; a lazy node not loaded yet holds nothing
		// yet and is kept as the node it is.
		const node = resolveWrapper(held().value);
		raw = node && node.___holdsValue() ? node.___heldValue() : held().value;
	} else if (impl !== null && (typeof impl === "object" || typeof impl === "function")) raw = wrapper.___readImplMember(prop);
	if (isTerminalData(raw) || raw === undefined) return raw;
	// An array's element or member gets its node from a read, which leaves it cached on the wrapper; the cache is
	// the node itself, where the read hands a module a view bound to it. A member that is the node's own array
	// (a cycle read) answers with that node's proxy without a read caching it first (#2072): no route hands out a
	// raw module value because a lookup came back empty.
	if (Arrays.isArray(impl) && !held()) Reflect.get(proxy, prop);
	// A plain object member of a closed node gets its node from a read the same way an array's element does (#2391):
	// without it the fixed descriptor would hold the module's own object, and nothing beneath the member would be
	// read, listed or written under the rules.
	else if (!Arrays.isArray(impl) && !held() && isPlainData(raw)) Reflect.get(proxy, prop);
	const cycle = nodeInCycle(wrapper, raw);
	if (cycle !== null) return cycle.___createProxy();
	const cached = held();
	return cached && "value" in cached && resolveWrapper(cached.value) !== null ? cached.value : raw;
}

/**
 * Refuse, while the permission system is on, a definition that fixes a member (read-only and non-configurable) holding
 * an object or function in one step, on a node or the api root: the language requires the node to report and hand out
 * that very value, so nothing beneath it could be read, listed or written under the rules. Assigning the member
 * and then fixing it (`Object.defineProperty(node, key, { writable: false, configurable: false })`) keeps it a node.
 * A primitive, a built-in data object (read as one value under the rules), an api node, and every definition the
 * framework makes or makes during a build, are defined as asked; so is everything while the system is off or disabled.
 * @param {object} slothlet - The instance.
 * @param {string} apiPath - The path of the node defined on (`""` for the root).
 * @param {string|symbol} prop - The member.
 * @param {*} value - The value defined.
 * @returns {void}
 * @throws {SlothletTypeError} `PERMISSION_MEMBER_FIXED_OBJECT` (a `TypeError`) when the definition is refused.
 * @private
 *
 * @example
 * Object.defineProperty(self.box, "late", { value: { a: 1 }, writable: false, configurable: false }); // refused
 * self.box.late = { a: 1 };
 * Object.defineProperty(self.box, "late", { writable: false, configurable: false }); // fixed, still checked beneath
 */
function refuseFixedObjectDefinition(slothlet, apiPath, prop, value) {
	if (!slothlet.handlers?.permissionManager?.isEnabled()) return;
	if (slothlet.____buildDepth > 0 || MapMethods.has(FRAMEWORK_WRITES, slothlet.boundApi)) return;
	if (value === null || (typeof value !== "object" && typeof value !== "function")) return;
	if (resolveWrapper(value) !== null || UnifiedWrapper._staysValue(value)) return;
	// A definition the object cannot take: thrown as the language's `TypeError`, coded and translated.
	const refusal = new slothlet.SlothletError("PERMISSION_MEMBER_FIXED_OBJECT", {
		path: segmentsOf(apiPath ? `${apiPath}.${String(prop)}` : String(prop))
	});
	throw SlothletTypeError.from(refusal);
}

/**
 * Refuse, while the permission system is on, a definition that names a getter or a setter and fixes a root accessor
 * non-configurable (no `configurable` in the definition is `false` for a member that does not exist yet, and the held
 * one for one that does): the host may not fix an accessor in one step (#1793). The one decision for the root itself and
 * for a run's view of it closed to new members. Everything is defined as asked while the
 * system is off or disabled, during a build, and for the framework's own writes; so is a seal or a freeze (which names
 * no half), a definition that names `configurable: false` alone (what it leaves is answered where the description is),
 * and a member the invariants already bind, whose redefinition is the engine's to judge.
 * @param {object} slothlet - The instance.
 * @param {string|symbol} prop - The member defined at the root.
 * @param {PropertyDescriptor} descriptor - The definition.
 * @param {object|Function} holder - What the definition lands on, holding the member as it is now.
 * @returns {void}
 * @throws {SlothletTypeError} `PERMISSION_MEMBER_FIXED_ACCESSOR` (a `TypeError`) when the definition is refused.
 * @private
 *
 * @example
 * Object.defineProperty(api, "acc", { get, set, configurable: false }); // refused
 * Object.defineProperty(api, "acc", { get });                            // refused: configurable omitted is false
 * Object.defineProperty(api, "acc", { get, set, configurable: true });   // defined
 * Object.defineProperty(api, "acc", { configurable: false });            // an existing accessor: fixed
 */
function refuseFixedAccessorDefinition(slothlet, prop, descriptor, holder) {
	if (descriptor.get === undefined && descriptor.set === undefined) return;
	if (!slothlet.handlers?.permissionManager?.isEnabled()) return;
	if (slothlet.____buildDepth > 0 || MapMethods.has(FRAMEWORK_WRITES, slothlet.boundApi)) return;
	// A member the invariants already bind is the engine's to judge. Omitted `configurable` is `false` for a member that
	// does not exist yet, and the held one for one that does.
	const held = Reflect.getOwnPropertyDescriptor(holder, prop);
	if (held !== undefined && held.configurable !== true) return;
	if ("configurable" in descriptor ? descriptor.configurable : held !== undefined) return;
	// A definition the object cannot take: thrown as the language's `TypeError`, coded and translated.
	const refusal = new slothlet.SlothletError("PERMISSION_MEMBER_FIXED_ACCESSOR", { path: segmentsOf(String(prop)) });
	throw SlothletTypeError.from(refusal);
}

/**
 * The changes the host makes through `api` that reach the instance in a run that has a tree of its own (see
 * `hostChange` in the run layer): reads and calls stay on the run's tree.
 * @type {object}
 * @private
 */
const HOST_CHANGE_TRAPS = {
	__proto__: null,
	set: true,
	defineProperty: true,
	deleteProperty: true,
	setPrototypeOf: true,
	preventExtensions: true
};

/**
 * Whether the code running now is the host's changing a node through `api` in a run that has a tree of its own (see
 * `hostOnInstance` in the run layer), and which tree the node is of: the instance's, or the run's own.
 * @param {UnifiedWrapper} wrapper - The node's wrapper.
 * @returns {number} 1 for a node of the instance's tree, 2 for one of the run's tree, 0 when the change is not the host's
 *   (or the node is of neither tree, or is the framework's own namespace).
 * @private
 */
function hostChangeNode(wrapper) {
	const slothlet = wrapper.____slothlet;
	const internal = wrapper.____slothletInternal;
	if (internal.invalid === true || internal.removed === true) return 0;
	// A write the framework makes itself is not the host's, whichever tree the node belongs to. On the tree a copy build
	// is carrying (a build writing a runtime write of the tree it copies, a mount, a rebuild step) the copy takes it as
	// its own — without this, the build would mirror the write onto the instance's tree. On the instance's settled tree
	// while a build is in flight (a lazy node's integrity sync, a routine cascade install) it is not the host's either,
	// so the check answers 0 for it too.
	if (MapMethods.has(FRAMEWORK_WRITES, wrapper)) return 0;
	// The framework's own namespace (`api.slothlet`) is the run's, as the root reads it (see hostRootTraps).
	const apiPath = internal.apiPath;
	if (typeof apiPath !== "string" || apiPath === "" || apiPath === "slothlet" || StringMethods.startsWith(apiPath, "slothlet.")) return 0;
	const epoch = internal.epoch;
	// A node a reload re-pointed holds no change of the instance's tree: its writes land on the successor (#1302).
	if (internal.repointed === true) return 0;
	const instanceEpoch = slothlet[INSTANCE_FIELD]("_treeEpoch");
	if (epoch !== instanceEpoch && epoch !== slothlet._treeEpoch) return 0;
	if (!hostOnInstance(slothlet, wrapper)) return 0;
	return epoch === instanceEpoch ? 1 : 2;
}

/**
 * Hand a change made to a node of the instance's tree, while a run is open, to the run layer, which keeps it for a run
 * that has no tree of its own yet (see `noteInstanceChange` there): a tree the run gets later is copied as of the run's
 * start and gets the change written in (#1129).
 * @param {UnifiedWrapper} wrapper - The node's wrapper.
 * @param {string} trap - The trap that made the change.
 * @param {Array<string>} propChain - The path below the wrapper (waiting proxies).
 * @param {*} b - The trap's second argument (the member, or the prototype given).
 * @param {*} c - The trap's third argument (the value set, or the descriptor defined).
 * @returns {void}
 * @private
 */
function noteNodeChange(wrapper, trap, propChain, b, c) {
	const internal = wrapper.____slothletInternal;
	if (internal.invalid === true || internal.removed === true) return;
	// A node a reload re-pointed carries no change into the instance's tree (#1302).
	if (internal.repointed === true) return;
	const apiPath = internal.apiPath;
	if (typeof apiPath !== "string" || apiPath === "" || apiPath === "slothlet" || StringMethods.startsWith(apiPath, "slothlet.")) return;
	const slothlet = wrapper.____slothlet;
	if (internal.epoch !== slothlet[INSTANCE_FIELD]("_treeEpoch")) return;
	noteInstanceChange(slothlet, concatLists(splitText(apiPath, "."), propChain), trap, b, c);
}

/**
 * What a stale waiting stand-in answers through when the live tree does not hold its chain (#1308): a stand-in for
 * the same chain made on the live node at the stand-in's own path, so the read is the live tree's and answers as a
 * member read of a node that does not hold the member does. A chain the replaced tree held a node at is a reference
 * to that node, which a loaded stand-in is as much as eager's held node: its path is gone, and the read is refused
 * with RESTART_REFERENCE_UNRESOLVED, as eager's is. The replaced tree is read off the wrappers' own data members, as
 * `standInKind` reads it: no trap runs, so nothing of that tree answers.
 * @param {UnifiedWrapper} wrapper - The stale stand-in's wrapper.
 * @param {Array<string|symbol>} propChain - The chain below it.
 * @returns {object} The live stand-in.
 * @throws {SlothletError} RESTART_REFERENCE_UNRESOLVED when the chain ended on a node, or the stand-in's own path is gone.
 * @private
 */
function restartMissingChain(wrapper, propChain) {
	let current = wrapper;
	let heldNode = true;
	for (let index = 0; index < propChain.length; index++) {
		let descriptor;
		try {
			descriptor = Reflect.getOwnPropertyDescriptor(current, propChain[index]);
		} catch {
			descriptor = undefined;
		}
		const child = descriptor !== undefined && "value" in descriptor ? resolveWrapper(descriptor.value) : null;
		if (child === null) {
			heldNode = false;
			break;
		}
		current = child;
	}
	// The full walk fails with the chain's path, as the forwarding of a held node does.
	if (heldNode) wrapper.___resolveRestartTarget(propChain);
	const base = registeredWrapper(wrapper.___resolveRestartTarget());
	if (base === undefined || isRestartStale(base)) wrapper.___resolveRestartTarget(propChain);
	return base.___createWaitingProxy(propChain);
}

/**
 * Wrap a proxy handler so that, once restart() has replaced the wrapper's tree, every trap the
 * handler defines forwards to the live node at the wrapper's path instead (#504). Until then the
 * original traps run unchanged; the check is one epoch comparison per trap.
 *
 * @param {object} handler - The proxy handler (as passed to `new Proxy`).
 * @param {UnifiedWrapper} wrapper - The wrapper whose epoch decides staleness.
 * @param {string[]} [propChain=[]] - Property chain below the wrapper (waiting proxies).
 * @returns {object} The wrapped handler.
 * @private
 *
 * @example
 * new Proxy(target, withRestartForwarding({ get, apply }, wrapper));
 */

/**
 * Whether the wrapper belongs to a tree a copy built for a run that is gone (see `Slothlet#ownTree`): the copy was torn
 * down with its run or token, so nothing reads through the tree but what the host kept (#1141). A node of such a tree
 * stands for the instance's object at its path, and its sealed target is brought back in step with what it forwards to.
 * A tree a copy replaced by a newer one of its own — a restart, a reload, a copy of a start tree — keeps the shape it
 * was left with (#504), and one a copy still holds answers for itself (see `Slothlet#_treeTorn`).
 * @param {UnifiedWrapper} wrapper - The wrapper.
 * @returns {boolean} True when the tree is torn.
 * @private
 */
function tearingTree(wrapper) {
	return wrapper.____slothlet._treeTorn?.(wrapper.____slothletInternal.epoch) === true;
}

/**
 * Whether a write's receiver is one the language handed the write that is not the node itself: an object that
 * inherits from the node writing a member, or `Reflect.set` given a receiver (#1278). Such a write lands on the
 * receiver, never on the node, so the node's own accounting — its notes, its ownership, its run mirrors — sees
 * none of it.
 * @param {object} wrapper - The node's wrapper.
 * @param {object|function} receiver - The receiver the write was made on.
 * @returns {boolean} True when the receiver is not the node's own.
 * @private
 */
function receiverIsForeign(wrapper, receiver) {
	return (
		receiver !== undefined &&
		receiver !== null &&
		receiver !== wrapper &&
		receiver !== wrapper.____slothletInternal.proxy &&
		(typeof receiver === "object" || typeof receiver === "function")
	);
}

/**
 * The node standing in the reader's tree for the object a node holds of its own (see `ownObjectSite` in values): the node
 * above it as the reader's tree holds it — found as that node is found, by its own object when it stands for one too —
 * then the node standing at the member for the object. A run's view of a key it borrows reads through the instance's own
 * node, which is then the node above. No getter runs (#1469).
 * @param {{parent: object, prop: string, raw: object|Function}} site - Where the node stands.
 * @param {object} wrapper - The node's wrapper.
 * @returns {object|null} The node, or null when none stands for the object.
 * @private
 */
function ownObjectTarget(site, wrapper) {
	const parent = site.parent;
	const above = isRestartStale(parent) ? parent.___resolveRestartTarget() : parent.____slothletInternal.proxy;
	const reading = registeredWrapper(above) ?? parent;
	// The reader's tree holds the very node above it (a key a run borrows reads the instance's own node): the node standing
	// for the object there is this one.
	if (reading === parent) return wrapper.____slothletInternal.proxy;
	return ownObjectNode(reading, site.prop, site.raw);
}

/**
 * Wrap a proxy handler so that, once restart() has replaced the wrapper's tree, every trap the
 * handler defines forwards to the live node at the wrapper's path instead (#504). Until then the
 * original traps run unchanged; the check is one epoch comparison per trap.
 *
 * @param {object} handler - The proxy handler (as passed to `new Proxy`).
 * @param {UnifiedWrapper} wrapper - The wrapper whose epoch decides staleness.
 * @param {string[]} [propChain=[]] - Property chain below the wrapper (waiting proxies).
 * @returns {object} The wrapped handler.
 * @private
 *
 * @example
 * new Proxy(target, withRestartForwarding({ get, apply }, wrapper));
 */
function withRestartForwarding(handler, wrapper, propChain = []) {
	const wrapped = {};
	for (let ofIndex = 0, ofList = Objects.entries(handler); ofIndex < ofList.length; ofIndex++) {
		const ofEntry = ofList[ofIndex],
			trap = ofEntry[0],
			original = ofEntry[1];
		const forward = RESTART_FORWARD_TRAPS[trap];
		// Only these two answer the sealed target's own keys and descriptors, so only they bring it back in step with
		// what they forward to before answering: a node of a torn tree answers the instance's object at its path as far
		// as the proxy invariants allow (#1141); a node a restart replaced keeps the shape it was left with (#504).
		const resyncs = trap === "ownKeys" || trap === "getOwnPropertyDescriptor";
		// A call or a construction of a node that is not callable is answered with the node's name (#1303).
		const nameOf = trap === "apply" || trap === "construct" ? () => nodeExpression(wrapper, propChain) : null;
		// Fixed arity (no rest/spread): these traps sit on every property access and call, so the
		// common, non-stale path must not allocate. No trap takes more than four arguments.
		const answer = function slothlet_restartForwardingAnswer(a, b, c, d) {
			if (isRestartStale(wrapper)) {
				// An access or a caller identity handed to this node is not handed on to the node it forwards to.
				handedAccessKey = null;
				handedAccess = null;
				rulesShared.handedEntry = null;
				// A closing made through a node the reader's root borrows (#936: a captured reference, `this`) reaches the node
				// itself, as a stale node's closing does today. The node is saved first, so the run's view keeps reading it as of
				// the run's start; the definition a closing fixes a member with is made on the node's target (the proxy
				// invariant) and kept by the run's view.
				const lent =
					wrapper.____slothlet._borrowers !== 0 &&
					(trap === "preventExtensions" || trap === "defineProperty") &&
					treeBorrow.borrowedByReader(wrapper);
				if (lent) treeBorrow.barrier(wrapper);
				// A read or a call through a waiting stand-in whose chain the live node does not hold (#1308) answers as
				// the same stand-in made on the live node does: a member the node does not hold reads as undefined (and a
				// call on it is the loaded stand-in's engine TypeError, #1333). The stale stand-in's own traps are never run
				// for it: they read the tree the restart replaced. A chain that ended on a node of that tree is a held
				// node whose path is gone, refused as eager's held node is (see `restartMissingChain`). Writes stay
				// forwarded: the walk still fails for them, so a write through a reference whose path is gone is
				// refused as gone.
				const reads =
					propChain.length !== 0 &&
					(trap === "get" ||
						trap === "has" ||
						trap === "getOwnPropertyDescriptor" ||
						trap === "ownKeys" ||
						trap === "apply" ||
						trap === "construct");
				let live;
				try {
					live = wrapper.___resolveRestartTarget(propChain, reads);
				} catch (error) {
					// A node whose path the reader's tree no longer holds after a removal (no restart since) is a removed node: a
					// call on it throws the engine's TypeError and its data reads undefined (#1302). That is a node a reload
					// re-pointed, or one a run removed from its own tree. The answer is this reader's alone, taken from an empty
					// stand-in: nothing is stored on the node, which other readers may still find at its path. The stand-in is of the
					// node's kind, since an array's `length` is always a number.
					const internal = wrapper.____slothletInternal;
					const epoch = wrapper.____slothlet._liveEpoch ?? 0;
					if (
						error?.code !== "RESTART_REFERENCE_UNRESOLVED" ||
						!(internal.repointed === true
							? internal.repointedAt === epoch
							: internal.epoch === epoch && wrapper.____slothlet.handlers?.apiManager?.removedSince(internal.apiPath, 0) === true)
					)
						throw error;
					return forward(Arrays.isArray(a) ? [] : {}, a, b, c, nameOf ?? d);
				}
				if (reads && live === undefined) live = restartMissingChain(wrapper, propChain);
				// A re-pointed node the reader's tree holds at its own path is that tree's node: the walk landing back on
				// the wrapper is the tree's own answer, and the wrapper's own traps give it — forwarding would re-enter
				// them (a reload keeps a written node, #707, and re-attaches the written wrapper, #1302).
				if (resolveWrapper(live) === wrapper) return FunctionMethods.call(original, handler, a, b, c, d);
				if (lent && trap === "defineProperty" && c !== null && typeof c === "object" && c.configurable === false) {
					if (!Reflect.defineProperty(a, b, c)) return false;
					try {
						Reflect.defineProperty(live, b, c);
					} catch {
						// A member only the node's target holds (the framework's own) has no member on the view to fix.
					}
					return true;
				}
				if (resyncs) {
					setResyncStaleTargets(tearingTree(wrapper));
					try {
						return forward(live, a, b, c, nameOf ?? d);
					} finally {
						setResyncStaleTargets(false);
					}
				}
				return forward(live, a, b, c, nameOf ?? d);
			}
			return FunctionMethods.call(original, handler, a, b, c, d);
		};
		// Reads and calls answer for the tree of the code reading (the run's, in a run that has a tree of its own).
		if (HOST_CHANGE_TRAPS[trap] !== true) {
			wrapped[trap] = answer;
			continue;
		}
		// A change made in a run that has no tree of its own yet is kept for the tree it gets later (see noteNodeChange).
		const changed = (a, b, c, d) => {
			if (!anyRunOpen()) return answer(a, b, c, d);
			// The host's change, made on the instance: code it runs acts on the instance as the change does (#1271).
			const done = asHostInstanceChange(wrapper.____slothlet, wrapper, () => answer(a, b, c, d));
			if (done) noteNodeChange(wrapper, trap, propChain, b, c);
			return done;
		};
		wrapped[trap] = function slothlet_restartForwardingTrap(a, b, c, d) {
			// A write the language hands a receiver of its own (#1278) lands on that receiver, never on the node:
			// stale or live, mirrored or not, the node is not what is written, so no run keeps a note of it and the
			// original trap decides where the write lands. The node's own trap only (an empty chain): a waiting
			// stand-in's write is a change on the node queued for its load, whichever receiver the language names,
			// and keeps the mirror and the queue as they are.
			if (propChain.length === 0 && trap === "set" && receiverIsForeign(wrapper, d)) {
				// Where a run has a tree of its own, the node it holds at this path answers for this one, as it answers a read
				// through the same reference (see `answer`): it decides the write on the receiver, with what the run defined.
				if (isRestartStale(wrapper)) {
					handedAccessKey = null;
					handedAccess = null;
					rulesShared.handedEntry = null;
					// A reference the run's tree holds no node for (an object stored under a symbol key, or one the run removed) has nothing
					// there to decide the write: it lands on the receiver as before, as a write on any object does.
					let live;
					try {
						live = NativeObject(wrapper.___resolveRestartTarget(propChain, false));
					} catch (error) {
						if (error?.code !== "RESTART_REFERENCE_UNRESOLVED") throw error;
						return FunctionMethods.call(original, handler, a, b, c, d);
					}
					// A node that has not loaded in the run's tree answers by a stand-in, whose write is queued on the node whatever the
					// receiver: the node's own trap decides this write, as it does for a reference no node of the run's tree answers.
					const held = resolveWrapper(live);
					if (held !== null && held.____slothletInternal.proxy !== live) return FunctionMethods.call(original, handler, a, b, c, d);
					return Reflect.set(live, b, c, d);
				}
				return FunctionMethods.call(original, handler, a, b, c, d);
			}
			// The host's change through `api` in a run that has a tree of its own reaches the instance and is made in the
			// run's tree too, at the node's path (see hostChange): the host reads what it changed in the run as well.
			const slothlet = wrapper.____slothlet;
			if (slothlet._treeCopies === 0) return changed(a, b, c, d);
			const kind = hostChangeNode(wrapper);
			if (kind === 0) {
				// Code the host's change ran (a trap of a module's Proxy) wrote a node a run borrows: the run keeps it (#936).
				if (slothlet._borrowers !== 0 && propChain.length === 0)
					return treeBorrow.mirrorAround(wrapper, trap, b, c, () => changed(a, b, c, d));
				return changed(a, b, c, d);
			}
			const parts = concatLists(splitText(wrapper.____slothletInternal.apiPath, "."), propChain);
			// The node of the run's tree the change is mirrored to, and the member as it holds it before either
			// application — the first application reaches it through the value the two trees share — so the mirror is
			// noted as the tree's own change when the member's value or presence changed (#1136). A change the mirror
			// refused, and a change to the node itself (a prototype, a closing), is not noted.
			const mirrored = kind === 1 ? resolveWrapper(runNodeAtPath(slothlet, parts)) : wrapper;
			const noted =
				mirrored !== null &&
				mirrored !== undefined &&
				b !== null &&
				b !== undefined &&
				!isFrameworkReservedKey(b) &&
				mirrored.____slothletInternal.invalid !== true;
			// A member noted already needs only what it holds now, to see whether this put it back at its built state;
			// one not noted reads the state it was built with before, to note the change with it.
			const built = noted ? mirrored.____slothletInternal.runtimeBuilt : undefined;
			const wasNoted = built != null && MapMethods.has(built, b);
			const before = noted && !wasNoted ? heldMemberDescriptor(mirrored, b) : undefined;
			const done = hostChange(
				slothlet,
				kind === 1,
				() => answer(a, b, c, d),
				(node) => Reflect[trap](node, b, c),
				parts,
				trap,
				c,
				b
			);
			if (noted && done !== false) noteMemberChange(mirrored, b, before, wasNoted, trap === "deleteProperty");
			return done;
		};
	}
	return wrapped;
}

/**
 * Re-point every trap of a proxy's (live, already-installed) handler at another node, so the proxy
 * built on it forwards every operation there from now on (#533).
 *
 * @description
 * The same forwarding restart() gives a held reference (#504), reused for a wrapper whose proxy is
 * replaced in place: when a plain namespace becomes callable, its non-callable proxy is swapped for one
 * on a function target, and the old proxy forwards to the new one. A Proxy looks its traps up on the
 * handler object at each operation, so overwriting them here changes the old proxy's behaviour without
 * adding anything to the traps the new proxy runs. The `RESTART_FORWARD_TRAPS` keep the old target's
 * proxy invariants (a non-configurable property of the target, a non-extensible target). A loaded lazy
 * node rebuilt on eager's target (#811) re-points its lazy proxy the same way: that proxy is built on a
 * function target, so a reference taken before the load is still called and constructed, and `apply` and
 * `construct` answer what eager's node answers (#1303). On a proxy built on a non-callable target they
 * never fire: it has no [[Call]].
 *
 * @param {object} trapHandler - The handler object the old proxy was created with.
 * @param {Function} resolveLive - Returns the node to forward to (re-read on every operation).
 * @param {UnifiedWrapper} wrapper - The wrapper whose proxy was replaced: it names the node for a refused call.
 * @returns {void}
 * @private
 *
 * @example
 * forwardHandlerTo(internal.proxyTraps, () => internal.proxy, wrapper);
 */
function forwardHandlerTo(trapHandler, resolveLive, wrapper) {
	for (let ofIndex = 0, ofList = Objects.entries(RESTART_FORWARD_TRAPS); ofIndex < ofList.length; ofIndex++) {
		const ofEntry = ofList[ofIndex],
			trap = ofEntry[0],
			forward = ofEntry[1];
		// A call or a construction of a node that is not callable is answered with the node's name (#1303).
		const nameOf = trap === "apply" || trap === "construct" ? () => nodeExpression(wrapper, []) : null;
		trapHandler[trap] = function slothlet_replacedProxyForwardingTrap(a, b, c, d) {
			// An access or a caller identity handed to the replaced proxy is not handed on to the node it forwards to.
			handedAccessKey = null;
			handedAccess = null;
			rulesShared.handedEntry = null;
			const live = resolveLive();
			// A reference kept from before the node loaded reaches the node through here: closing it, or defining a member of it
			// non-configurable, is judged as it is on the node itself, so what the node refuses it refuses too. The write rules
			// go first, as the node's own traps run them: a caller that may not write the node is refused as one before the
			// structure is named, and a definition that leaves `configurable` out reads no descriptor of the member before its
			// caller is checked. They are read only when the structure answer stands behind them — an api whose option leaves
			// the structure open changes nothing here, as the node's own forwarding did not (a mount the add machinery makes
			// through a reference kept from before a settle runs as the caller the settle left, not the module mounting).
			const structureRefused = refusesStructureClose(wrapper.____slothlet);
			if (structureRefused && trap === "preventExtensions") assertOwnedWrite(wrapper, null);
			else if (structureRefused && trap === "defineProperty") assertOwnedWrite(wrapper, b);
			if (structureRefused && (trap === "preventExtensions" || (trap === "defineProperty" && isFixedDefinition(live, b, c))))
				refuseNodeStructureClose(
					wrapper,
					trap === "preventExtensions" ? "STRUCTURE_CLOSE_WHERE_CLOSING_NODE" : "STRUCTURE_CLOSE_WHERE_DEFINE_NODE",
					wrapper.____slothletInternal.apiPath
				);
			return forward(live, a, b, c, nameOf ?? d);
		};
	}
}

/** Whether {@link RulesLayer} has built its class: it builds one, for the wrapper's chain. @type {boolean} */
let built = false;

/**
 * Build this layer of the wrapper class over `Base`, once (see `unified-wrapper.mjs`).
 * @param {Function} Base - The class below this layer.
 * @returns {Function} The layer's class.
 * @internal
 */
export function RulesLayer(Base) {
	if (built) throw ownBindingsRefusal("lib/handlers/unified-wrapper/rules", import.meta.url);
	built = true;
	return Base.layer(
		class Rules extends Base {
			static {
				Base.define("rules", {
					extractChainRead,
					FRAMEWORK_WRITES,
					ROOT_PROXIES,
					refuseEndedAccess,
					registerRunView,
					refuseWriteWithoutStanding,
					assertReaderWrite,
					FRAMEWORK_MEMBER_NAMES,
					FRAMEWORK_VIEW_TARGETS,
					registerFrameworkMember,
					NO_STORED_VALUE,
					placingTrap,
					assertOwnedWrite,
					assertOwnedWriteAt,
					assertOwnedWriteRunning,
					enforceCallAtPath,
					enforceUnloadedCall,
					rulesShared,
					takeCapturedAccess,
					runningModuleReader,
					withKeptAccessorRead,
					beginAccess,
					endAccess,
					takeAccess,
					describeWithAccess,
					resolveEnforcedCaller,
					asBookRead,
					enforceNodeReportRead,
					enforceRead,
					enforceCodeMember,
					pinnedCodeMember,
					onImpl,
					noteInstanceSource,
					definesOnInstance,
					frontsLiveValue,
					hostRunDefiner,
					memberHoldsCode,
					gateLeafCopy,
					RUNTIME_CONTEXTS,
					contextRead,
					eventPayloadFor,
					readsNothingBeneath,
					assertRootChange,
					fixedDescriptor,
					arrayKeyHolder,
					enforcePermission,
					refuseNodeStructureClose,
					enforceLoadClosedRead,
					registerLeafFunction,
					bindCapturedIdentity,
					canDefine,
					shellValue,
					refuseFixedObjectDefinition,
					refuseFixedAccessorDefinition,
					withRestartForwarding,
					forwardHandlerTo,
					DATA_NODE_IMPLS,
					CONTEXT_HOST_VALUES,
					CONTEXT_WRITERS
				});
				Base.define("framework", { write: frameworkWrite, viewOf: frameworkViewOf, viewCaller: frameworkViewCaller });
				Base.define("access", { identity: accessIdentity, entry: accessEntry });
				Base.define("read", {
					withAccess: readWithAccess,
					gateDecision: readGateDecision,
					selfFormReadable,
					isModuleDataMember,
					codeReadAllowed,
					codeMemberAllowed,
					runNodeCode,
					moduleProxyCallOpen,
					moduleProxyMemberOpen,
					gateFor: readGateFor,
					onBehalf: readOnBehalf,
					asReader: readAsReader
				});
				Base.define("impl", { default: implDefault });
				Base.define("has", { ownMember: hasOwnMember });
				Base.linkLayer(this, (methods, registered) => {
					isPrivateFunctionMember = methods.is.privateFunctionMember;
					WALK_CODE = methods.views.WALK_CODE;
					EXTRACT_MEMBERS = methods.views.EXTRACT_MEMBERS;
					unwrapSelfView = methods.views.unwrapSelfView;
					moduleProxyMember = methods.membrane.isModuleProxyMember;
					inherits = methods.values.inherits;
					isClassInstance = methods.is.classInstance;
					realClass = registered;
					UnifiedWrapper = registered;
					INTRINSICS = methods.values.INTRINSICS;
					dataReadOptions = methods.values.dataReadOptions;
					holdsAssignedData = methods.holds.assignedData;
					holdsCode = methods.holds.code;
					isArrayIndex = methods.is.arrayIndex;
					isArrayMember = methods.is.arrayMember;
					isBuiltinFunction = methods.is.builtinFunction;
					isBuiltinFunctionMember = methods.is.builtinFunctionMember;
					isDataMemberNode = methods.is.dataMemberNode;
					isModuleProxy = methods.is.moduleProxy;
					moduleProxyRoute = methods.is.moduleProxyRoute;
					isRestartStale = methods.is.restartStale;
					ownObjectSite = methods.values.ownObjectSite;
					ownObjectNode = methods.values.ownObjectNode;
					isSharedValue = methods.is.sharedValue;
					isSlothletValue = methods.is.slothletValue;
					isTerminalData = methods.is.terminalData;
					ownHalf = methods.nodes.ownHalf;
					runHeldHalf = methods.materialize.runHeldHalf;
					makerOf = methods.nodes.makerOf;
					nodeAtPath = methods.node.atPath;
					nodeInCycle = methods.node.inCycle;
					prototypeGiven = methods.prototype.given;
					runAsMaker = methods.run.asMaker;
					hostOnInstance = methods.run.hostOnInstance;
					runShared = methods.run.shared;
					hostChange = methods.run.hostChange;
					asHostInstanceChange = methods.run.asHostInstanceChange;
					noteInstanceChange = methods.run.noteInstanceChange;
					runNodeAtPath = methods.run.nodeAtPath;
					runStoredViewFor = methods.run.runStoredViewFor;
					runSelfDelegated = methods.run.runSelfDelegated;
					heldMemberDescriptor = methods.traps.heldMemberDescriptor;
					noteMemberChange = methods.traps.noteMemberChange;
					madeOriginal = methods.membrane.madeOriginal;
					runtime_unwrapClassInstance = methods.uw.runtime_unwrapClassInstance;
					answerNode = methods.values.answerNode;
					answerNodesBelow = methods.values.answerNodesBelow;
					STAND_IN_RECORDS = methods.membrane.STAND_IN_RECORDS;
					moduleHandedOf = methods.membrane.moduleHandedOf;
					capturedViewShadows = methods.captured.viewShadows;
					FRAMEWORK_MEMBERS = methods.views.FRAMEWORK_MEMBERS;
					hasOwn = methods.has.own;
					HOST_READER = methods.views.HOST_READER;
					PINNED_CODE_MEMBERS = methods.views.PINNED_CODE_MEMBERS;
					PROTOTYPE_HANDLE_READER = methods.views.PROTOTYPE_HANDLE_READER;
					RUN_VIEWS = methods.views.RUN_VIEWS;
					capturedView = methods.captured.view;
					functionOf = methods.function.of;
					selfModuleCeilings = methods.self.moduleCeilings;
					selfWriteHasStanding = methods.self.writeHasStanding;
					SELF_FRAMEWORK_ROOTS = methods.views.SELF_FRAMEWORK_ROOTS;
					ANY_MEMBER_SEGMENT = methods.membrane.ANY_MEMBER_SEGMENT;
					CROSSINGS = methods.membrane.CROSSINGS;
					asOneModule = methods.membrane.asOneModule;
					carryTo = methods.membrane.carryTo;
					crossTo = methods.membrane.crossTo;
					memberPathOf = methods.membrane.memberPathOf;
					uncross = methods.membrane.uncross;
					searchBudget = methods.membrane.searchBudget;
					searchDepth = methods.membrane.searchDepth;
					behindPinnedCode = methods.root.behindPinnedCode;
					rootGate = methods.root.gate;
					RESTART_FORWARD_TRAPS = methods.waiting.RESTART_FORWARD_TRAPS;
					setResyncStaleTargets = methods.waiting.setResyncStaleTargets;
					checkedStandIn = methods.waiting.checkedStandIn;
					ACTING_FOR = methods.uw.ACTING_FOR;
					frameDefiner = methods.uw.frameDefiner;
					calledByHost = methods.uw.calledByHost;
					hostCodeStart = methods.uw.hostCodeStart;
					hostStartedByNames = methods.uw.hostStartedByNames;
					readNearStack = methods.uw.readNearStack;
					handedLeafFunctions = methods.uw.handedLeafFunctions;
					leafOfCopy = methods.uw.leafOfCopy;
					resolveWrapper = methods.uw.resolveWrapper;
					runtime_codeWritersOnStack = methods.uw.runtime_codeWritersOnStack;
					SlothletTypeError = methods.uw.SlothletTypeError;
					trustedRootOwn = methods.uw.trustedRootOwn;
					releaseReplacedImplRecords = methods.module.releaseReplacedImplRecords;
					registeredWrapper = methods.values.registeredWrapper;
					isWrapper = methods.brand.isWrapper;
				});
			}

			/**
			 * @param {object} slothlet - The instance the wrapper belongs to.
			 */
			constructor(slothlet) {
				if (new.target !== realClass) throw ownBindingsRefusal("lib/handlers/unified-wrapper/rules", import.meta.url);
				super(slothlet);
			}

			/**
			 * Make an access into `wrapper` for `reader`, a module that kept a node standing for it: where the stack cannot
			 * say who is accessing, the check of `wrapper` takes it as `reader`'s (#661).
			 * @param {object} wrapper - The node being accessed.
			 * @param {object} reader - The module the kept node reads for.
			 * @param {function(): *} access - The access.
			 * @returns {*} What the access gave.
			 * @private
			 *
			 * @example
			 * accessAsKept(inner, capturedCaller, => Reflect.get(child, "n"));
			 */
			___accessAsKept(reader, access, ceiling = null) {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/rules", import.meta.url);
				const wrapper = this;
				const previous = rulesShared.capturedAccess;
				rulesShared.capturedAccess = { wrapper, reader, ceiling };
				try {
					return access();
				} finally {
					rulesShared.capturedAccess = previous;
				}
			}

			/**
			 * Run a module's getter or setter as the module it belongs to, the way a call to one of its functions through `self`
			 * runs (#597): the reader has to be allowed to call the node holding it, and the node is who runs, with no ceiling
			 * from whoever reads or writes (see {@link runAsMaker}).
			 *
			 * @param {object} wrapper - The wrapper holding the accessor.
			 * @param {Function} accessor - The getter or setter.
			 * @param {*} thisArg - Its receiver.
			 * @param {Array<*>} args - Its arguments.
			 * @param {boolean} [attribute=true] - Hand what it returns back as the module's (see {@link attributeResult}).
			 * @returns {*} What it returned.
			 * @throws {SlothletError} PERMISSION_DENIED when who is reading cannot be told.
			 * @private
			 */
			___runAccessor(accessor, thisArg, args, attribute = true, proxyMember = undefined) {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/rules", import.meta.url);
				const wrapper = this;
				const contextManager = wrapper.____slothlet.contextManager;
				if (!contextManager?.runInContext || !wrapper.____slothlet.instanceID) {
					return wrapper.____slothlet._borrowers !== 0
						? treeBorrow.outside(Reflect.apply, accessor, thisArg, args)
						: Reflect.apply(accessor, thisArg, args);
				}
				const reader = accessorReader !== undefined ? accessorReader : contextManager.getCallerIdentity?.(wrapper.____slothlet.instanceID);
				// Code no call accounts for reads only through a node a module kept, as that module (#661).
				let kept = null;
				if (accessorReader === undefined && reader?.unresolved && reader.unaccounted) {
					if (keptAccessorRead?.wrapper === wrapper) {
						kept = keptAccessorRead;
						keptAccessorRead = null;
					} else kept = takeCapturedAccess(wrapper);
				}
				if (reader?.unresolved && !kept) {
					throw new wrapper.____SlothletError("PERMISSION_DENIED", {
						caller: null,
						target: segmentsOf(wrapper.____slothletInternal.apiPath)
					});
				}
				// Running it is calling the module's code, so the reader has to be allowed to call the node, as a call through
				// `self` is checked (a reader completed on behalf of is checked as that reader). A bookkeeping read of the
				// framework's own (see {@link asBookRead}) runs in no caller's context by design (#597): the walk that made it
				// is not a call by an unknown caller, so its own accessor run is not gated. A caller a suspended flow names
				// stays checked, as does the code the accessor itself runs (its own reads resolve it and are gated as its).
				// A node whose impl is the module's own Proxy keeps the call of the node out: an exact deny on its own path
				// covers the path alone (#1994), and the members under it are decided at their own paths, before the trap
				// and on its answer (see below).
				const bookRead = bookReadDepth > 0 && !reader?.unresolved && !reader?.currentWrapper;
				if (!bookRead) {
					if (accessorReader === undefined) {
						if (!moduleProxyMember(wrapper.____slothletInternal?.impl)) enforcePermission(wrapper, args, false, kept);
					} else if (accessorReader?.currentWrapper) wrapper.___enforceAccessorReader(accessorReader, args);
				}
				const permissionManager = wrapper.____slothlet.handlers?.permissionManager;
				const memberPath = proxyMember === undefined ? null : memberPathOf(wrapper, proxyMember);
				// The module's traps run only for a reader that may have them asked for this member: refused, nothing of
				// the module's runs, whatever the trap would have answered or thrown.
				if (memberPath !== null && !bookRead && permissionManager?.isEnabled()) {
					const open = moduleProxyTrapsOpen(wrapper, memberPath, kept);
					if (!open.allowed)
						throw new wrapper.____SlothletError("PERMISSION_DENIED", { caller: open.caller, target: segmentsOf(memberPath) });
				}
				const run = () => runNodeCode(wrapper, accessor, thisArg, args, attribute, !bookRead);
				// What the Proxy answers is then decided as the same member of a plain object is: a terminal value by the read
				// of its own path (an exact deny on the node's own path covers the path alone and reaches no member under
				// it); an object is handed on where something of it may be read, its members decided at their own paths; a
				// function is left to its call. What the plain instance does not answer reads `undefined`, as the plain
				// instance gives it, and the rules never decide a read of nothing. The host's own read is left as the Proxy
				// answers it (#260): the private-name policy is asked at the node's path, which a plain read of the node
				// hands its members out under, never at the member's own path.
				// A walk of the framework's own (`bookRead`) is nobody's read, so what it is answered is not decided either.
				if (memberPath === null || bookRead) return run();
				const answer = run();
				if (answer === undefined || !permissionManager?.isEnabled()) return answer;
				// A function is handed out whatever the rules say of it, and its call is decided at its own path: where the
				// call is refused it is handed out as the node at that path, which refuses it.
				if (typeof answer === "function") {
					if (readGateDecision(wrapper, memberPath, undefined, kept, null, null, "call", true, "none").allowed) return answer;
					return wrapper.___createChildWrapper(proxyMember, answer, null, true) ?? answer;
				}
				// An object is traversal, as a plain object member is: handed on where something of it may be read, with no
				// event of its own.
				if (!isTerminalData(answer)) {
					if (readGateDecision(wrapper, memberPath, undefined, kept, null, null, "read", true, "none").allowed) return answer;
				}
				// Handed on as the node at the member's path: what the Proxy answered is raw, so the node is what decides each
				// member of it, and a read of a refused one is refused as it is under a plain object. The object stays the
				// module's own, never a copy.
				if (!isTerminalData(answer)) return wrapper.___createChildWrapper(proxyMember, answer, null, true) ?? answer;
				// The one decision of the read, reported here.
				const decision = readGateDecision(wrapper, memberPath, undefined, kept, null, null, "read", true);
				if (decision.allowed) return answer;
				throw new wrapper.____SlothletError("PERMISSION_DENIED", {
					caller: decision.caller,
					target: segmentsOf(memberPath)
				});
			}

			/**
			 * Check a reader whose read is completed on its behalf (see {@link accessorReader}) may call the node whose accessor
			 * the read runs, and every call of the ceiling it read under (#597).
			 * @param {object} wrapper - The node's wrapper.
			 * @param {object} reader - The reader's identity snapshot.
			 * @param {Array<*>} args - The accessor's arguments.
			 * @returns {void}
			 * @throws {SlothletError} PERMISSION_DENIED when it may not.
			 * @private
			 */
			___enforceAccessorReader(reader, args) {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/rules", import.meta.url);
				const wrapper = this;
				const permissionManager = wrapper.____slothlet.handlers?.permissionManager;
				if (!permissionManager?.isEnabled()) return;
				const targetPath = wrapper.____slothletInternal.apiPath;
				const runtimeContext = reader.context ?? null;
				for (let ofIndex = 0, ofList = concatLists([reader.currentWrapper], identityCeilings(reader)); ofIndex < ofList.length; ofIndex++) {
					const caller = ofList[ofIndex];
					enforceCallAs(wrapper, permissionManager, caller, targetPath, runtimeContext, { args, target: targetPath }, false);
				}
			}

			/**
			 * The accessor a wrapper's impl holds or inherits for a key, found by descriptors alone so nothing of the impl's
			 * runs to find it (#597): `{ descriptor }` for an accessor adoption did not put there, `{ proxy: true }` when the
			 * walk reaches a module's own Proxy before any descriptor (its traps answer the key), and null otherwise —
			 * a data member, no member, or `Object.prototype`'s own accessors (`__proto__`), which are left as they are.
			 * @param {object} wrapper - The node's wrapper.
			 * @param {PropertyKey} prop - The member's key.
			 * @returns {{descriptor?: PropertyDescriptor, receiver?: object, proxy?: boolean}|null} What answers the key, with the
			 *   receiver an accessor runs on.
			 * @private
			 */
			___implAccessor(prop) {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/rules", import.meta.url);
				const wrapper = this;
				// What the accessor runs on: the impl, or the value under a composition layer that answers the key (see
				// layerForwards), as plain JS would read the key there.
				let receiver = wrapper.____slothletInternal.impl;
				try {
					for (
						let holder = wrapper.____slothletInternal.impl, depth = 0;
						holder !== null && holder !== undefined && holder !== Objects.prototype && depth < 64;
						depth++
					) {
						// A node the impl fronts answers with its own traps — its checks and its refusals included —
						// as a read or write of the node itself would (#1394): no route past it, and the
						// accessor's null answer leaves the read or write to the raw impl, which is that node. The
						// holder may be the node's proxy or the wrapper instance itself (a `self` view unwraps to it,
						// #625); resolveWrapper answers for both.
						if (resolveWrapper(holder) !== null) return null;
						// A module's own Proxy, or the stand-in slothlet hands it out as (#597), behind a composition layer or not, answers
						// with the module's traps: reading through it is a run of the module's code (#632).
						if (util.types.isProxy(holder)) {
							// A module's own Proxy behind the layer is the holder the reads and writes answer through: the
							// accessor names it, so a key the layer does not forward (one the module deleted) still goes to
							// the Proxy, never onto the layer's own store (#1394). A key a layer on the way holds itself (a
							// named export beside a Proxy default) is the node's own member: no Proxy route for it, and the
							// accessor's null answer leaves it to the raw impl read or write, as on any node (#1394).
							const proxy = moduleProxyRoute(holder, prop);
							if (proxy !== null) return { proxy: true, underlying: proxy };
							// A composition layer over a plain value (named exports put onto a module's instance) answers a key it
							// neither holds nor hides from that value, which its getters and setters then run on, as on the value
							// itself (#632).
							if (!layerForwards(holder, prop)) return null;
							holder = layerUnderlying(holder);
							receiver = holder;
							continue;
						}
						const descriptor = Reflect.getOwnPropertyDescriptor(holder, prop);
						if (descriptor) {
							// The accessor is the node's own only where each half that exists is the node's own: a mixed one — a
							// copied half beside a fresh one — has a half that is not the node's, and each half then decides how it
							// runs where the read or write runs it: a checking half as whoever runs it, the node's own as the
							// node's module (#1470).
							const adopted =
								(descriptor.get === undefined || ownHalf(descriptor.get)) && (descriptor.set === undefined || ownHalf(descriptor.set));
							return !adopted && (typeof descriptor.get === "function" || typeof descriptor.set === "function")
								? { descriptor, receiver }
								: null;
						}
						holder = Reflect.getPrototypeOf(holder);
					}
				} catch {
					// An exotic holder that refuses to be described is used as it is.
				}
				return null;
			}

			/**
			 * The node's data for a walk inside a run: the reconstruction its own serializer builds (see
			 * `UnifiedWrapper._extractFullImpl`), read with no gate and none of the module's code run — the private
			 * route beside `serialize` that hands the walk the data without the view over it. A member whose read would
			 * run the module's code (a getter, a Proxy's trap) is held in the data as the walk's WALK_CODE marker, which
			 * the walk reads through the gated read of the module making the walk; what the walk builds, a view decides
			 * for each reader.
			 * @returns {object|*} The node's data, with WALK_CODE where a member is code.
			 * @private
			 */
			___extractForWalk() {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/rules", import.meta.url);
				const wrapper = this;
				const readMember = (holder, key) => {
					const reader = WeakMapMethods.get(EXTRACT_MEMBERS, holder);
					const got =
						reader !== undefined
							? reader(key)
							: holder !== null && (typeof holder === "object" || typeof holder === "function")
								? extractChainRead(holder, key)
								: undefined;
					// A code member rides in the data as the walk's marker: the walk that takes the data reads it as its
					// module, and the key is marked code for the view over the shape.
					return { value: got === WALK_CODE ? WALK_CODE : got };
				};
				const data = UnifiedWrapper._extractFullImpl(wrapper, readMember);
				// _extractFullImpl re-adds reload-only metadata (____childFilePaths — absolute file paths — for lazy
				// folder leaves) that must never reach a walk's shape.
				if (data && typeof data === "object") {
					delete data.____childFilePaths;
					delete data.____childFilePathsPreMaterialize;
				}
				return data;
			}

			/**
			 * Read a member of a wrapper's impl, running an accessor it holds or inherits as the module the node belongs to (see
			 * {@link runAccessor}) rather than as whoever reads it (#597), and a module's Proxy among them likewise.
			 * @param {object} wrapper - The node's wrapper.
			 * @param {PropertyKey} prop - The member's key.
			 * @param {object|function} [receiver] - The receiver the read was made on, when the language handed one that is
			 *   not the node itself: an object that inherits from the node reading a member of it (#1278). The accessor and
			 *   the prototypes the read reaches run with it as `this`, as plain JS runs them. Undefined, or the node's own,
			 *   keeps the receiver the accessor's own holds.
			 * @returns {*} The member's value.
			 * @private
			 */
			___readImplMember(prop, receiver, extract = false) {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/rules", import.meta.url);
				const wrapper = this;
				const impl = wrapper.____slothletInternal.impl;
				const own = wrapper.____slothletInternal.proxy ?? wrapper;
				// A receiver that is not the node's own is the one the read was made on: it is what `this` is, as on a
				// plain object. The module's own Proxy among the holders is not threaded one: its traps are the module's
				// code, and running them with a stranger's receiver is not a read of the member.
				const outer = receiver === undefined || receiver === own || receiver === wrapper ? null : receiver;
				// A node whose impl fronts another node reads through the run's view of that node when a full-isolation run
				// is answering: the run's changes through the stored node landed in the run's record of it (see
				// runStoredSelfAt), so its reads answer from there too, as plain JS answers a write it just made (#1394). Inside the delegated walk the run's own views answer plainly (see runSelfDelegated), so a read
				// through them does not re-enter this route.
				if (outer === null) {
					const runView = runStoredViewFor(wrapper.____slothlet, impl);
					if (runView !== null) return extract ? WALK_CODE : runSelfDelegated(() => runView[prop]);
				}
				// A member the module's object inherits from a prototype set on it is read as the object reads it (#757).
				const inherited = wrapper.___moduleInheritance(prop);
				if (inherited !== null) return extract ? extractChainRead(inherited, prop) : Reflect.get(inherited, prop, outer ?? own);
				// A member the node inherits from a prototype given to it is read from there, on the node, as plain JS reads it.
				// While the node's prototype is its value's own, the value answers for what it inherits, below.
				const prototype = prototypeGiven(wrapper) ? wrapper.___nodeInherits(prop) : undefined;
				if (prototype !== undefined) {
					if (extract) return prototype === null ? undefined : extractChainRead(prototype, prop);
					return prototype === null ? undefined : Reflect.get(prototype, prop, outer ?? own);
				}
				const accessor = wrapper.___implAccessor(prop);
				// A member the module's own Proxy answers is read through it (#1394). A Proxy further down the
				// value's chain — one the module put on a class instance's prototype (#1445) — is not the node's
				// own route: the read answers from the impl, walking the chain as plain JavaScript does.
				// A walk taking the node's data runs no accessor and no trap of a module's own Proxy: both are the
				// module's code, which the walk leaves to the gated read it makes as its module.
				if (extract && accessor) return WALK_CODE;
				if (accessor?.proxy)
					return moduleProxyRoute(impl, prop) !== null
						? wrapper.___runAccessor(() => (accessor.underlying ?? impl)[prop], undefined, [], true, prop)
						: wrapper.___runAccessor(() => impl[prop], undefined, [], true, prop);
				if (accessor)
					return typeof accessor.descriptor.get === "function"
						? // What the getter answers is the member the node holds, as a data member is: handed out as the member
							// read hands one out, never attributed to the node as a call's result is (see runHeldHalf, #1470).
							runHeldHalf(wrapper, prop, accessor.descriptor.get, outer ?? accessor.receiver, [], false)
						: undefined;
				// A run's view of the object the node holds (a node of a run's own tree) is the framework's, not the module's:
				// the receiver rides through it as through the object itself.
				if (outer !== null && isRawRunView(impl)) return Reflect.get(impl, prop, outer);
				if (extract) return util.types.isProxy(impl) ? WALK_CODE : extractChainRead(impl, prop);
				return impl[prop];
			}

			/**
			 * Write a member of a wrapper's impl, running a setter it holds or inherits as the module the node belongs to (see
			 * {@link runAccessor}) rather than as whoever writes (#597), and a module's Proxy among them likewise. An
			 * accessor with no setter refuses the write, as on the object.
			 * @param {object} wrapper - The node's wrapper.
			 * @param {PropertyKey} prop - The member's key.
			 * @param {*} value - What to write.
			 * @returns {boolean} Whether the write succeeded.
			 * @private
			 */
			___writeImplMember(prop, value) {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/rules", import.meta.url);
				const wrapper = this;
				const impl = wrapper.____slothletInternal.impl;
				const accessor = wrapper.___implAccessor(prop);
				if (accessor?.proxy) {
					// A member the module's own Proxy answers is written through the Proxy: its set trap decides, as
					// the same write on the value the module holds does (#1394). Run as a call of the node, the set
					// would be refused to a writer that may not call the node — which the member writes beside the
					// set, a definition, a removal and a prototype set, never meet: they run through the Proxy's own
					// traps and are not checked as a call (#1394). A Proxy further down the value's chain — one the
					// module put on a class instance's prototype (#1445) — is not the node's own route: the write
					// goes to the impl and walks the chain as plain JavaScript does, the receiver the impl, and the
					// Proxy's set trap answers there.
					if (moduleProxyRoute(impl, prop) !== null) return Reflect.set(accessor.underlying ?? impl, prop, value);
					return Reflect.set(impl, prop, value);
				}
				if (!accessor) return Reflect.set(impl, prop, value);
				if (typeof accessor.descriptor.set !== "function") return false;
				runHeldHalf(wrapper, prop, accessor.descriptor.set, accessor.receiver, [value]);
				return true;
			}

			/**
			 * Gate a read of the value a node stands for as a read of the node's own path.
			 * @param {UnifiedWrapper} wrapper - The node's wrapper.
			 * @param {{wrapper: object, reader: object}|null} kept - The access a node a module kept is making.
			 * @param {object|null} access - The access the read is part of.
			 * @param {object|null} [pinned] - The reader resolved earlier (see {@link pinReader}).
			 * @returns {void}
			 * @throws {SlothletError} PERMISSION_DENIED when the rules deny the reader the node.
			 * @private
			 */
			___gateNodeValue(kept, access, pinned = null) {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/rules", import.meta.url);
				const wrapper = this;
				const targetPath = wrapper.____slothletInternal.apiPath;
				const decision = readGateDecision(wrapper, targetPath, undefined, kept, access, pinned);
				if (decision.allowed) return;
				throw new wrapper.____SlothletError("PERMISSION_DENIED", { caller: decision.caller, target: segmentsOf(targetPath) });
			}

			/**
			 * Refuse a member's value that the proxy must report as its target holds it — a non-configurable, read-only
			 * data property — to a caller the rules deny. The invariants fix what such a read returns, not whether it
			 * succeeds, so the read throws instead of handing the value over (#603 review).
			 *
			 * @param {object} wrapper - The node's wrapper.
			 * @param {string|symbol} prop - The key.
			 * @param {*} value - The value the target holds.
			 * @param {{wrapper: object, reader: object}|null} [kept] - The access a node a module kept is making (see
			 *   {@link resolveEnforcedCaller}).
			 * @returns {void}
			 * @throws {SlothletError} PERMISSION_DENIED when the caller may not read the member.
			 * @private
			 */
			___gateFixedValue(prop, value, kept = null) {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/rules", import.meta.url);
				const wrapper = this;
				const impl = wrapper.____slothletInternal.impl;
				const isMember = Arrays.isArray(impl) ? isArrayMember(impl, prop) : hasOwnMember(wrapper, prop);
				if (isMember) enforceRead(wrapper, prop, value, undefined, kept);
				// A frozen function node holds its function's own members on its shell — a static method, its `prototype` — and
				// hands them out from there: the module's code among them is checked as a call of the node, as when unfrozen (#632).
				if (functionOf(impl) !== null) enforceCodeMember(wrapper, behindPinnedCode(value), kept);
			}

			/**
			 * A node's descriptor of a member as the node holds it, for a view mirroring the member onto its shadow: a fixed
			 * member is described as it is fixed, whoever is reading. The view still gates every read it hands out; what its
			 * shadow holds only has to agree with what the node holds (#655).
			 * @param {object} wrapper - The node's wrapper.
			 * @param {object} node - The node.
			 * @param {string|symbol} prop - The member.
			 * @param {object|null} [access=null] - The access the description is part of (see {@link beginAccess}).
			 * @returns {PropertyDescriptor|undefined} The descriptor.
			 * @private
			 *
			 * @example
			 * describeAsHeld(inner, child, "secret"); // { value: "…", writable: false, configurable: false, … }
			 */
			___describeAsHeld(node, prop, access = null) {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/rules", import.meta.url);
				const wrapper = this;
				const previous = rulesShared.describingAsHeld;
				rulesShared.describingAsHeld = { wrapper, prop };
				try {
					return describeWithAccess(access, wrapper, node, prop);
				} finally {
					rulesShared.describingAsHeld = previous;
				}
			}

			/**
			 * Defer a call gate until the principals its rules require are current (#459).
			 *
			 * Every input to the gate — caller identity, context, call metadata — is captured here, before the
			 * resolve's first `await`. Enforcing against those captured values afterwards (rather than
			 * re-resolving the caller) keeps the decision attributed to the original caller in every runtime,
			 * including ones where an `await` loses the ambient caller.
			 *
			 * @param {object} wrapper - Target UnifiedWrapper (for its error type).
			 * @param {object} permissionManager - The instance's PermissionManager.
			 * @param {string} callerPath - Caller api path.
			 * @param {string} targetPath - Target api path.
			 * @param {string|null} callerFilePath - Caller source file.
			 * @param {string|null} targetFilePath - Target source file.
			 * @param {object|null} runtimeContext - Per-request context.
			 * @param {PermissionCallMeta} callMeta - `{ args, target }` of the gated call.
			 * @returns {Promise<void>|null} `null` when nothing is stale (enforce synchronously as usual);
			 *   otherwise a Promise that resolves when the call is allowed and rejects with PERMISSION_DENIED.
			 * @private
			 */
			___deferForPrincipals(permissionManager, callerPath, targetPath, callerFilePath, targetFilePath, runtimeContext, callMeta) {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/rules", import.meta.url);
				const wrapper = this;
				// Optional call: a partial permission manager (a stub, or one from an older build) has no principals.
				const stale = permissionManager.stalePrincipals?.(callerPath, targetPath, callerFilePath, targetFilePath, runtimeContext);
				if (!stale || stale.length === 0) return null;
				return permissionManager.resolvePrincipals(stale).then(() => {
					if (
						!permissionManager.enforceAccess(
							callerPath,
							targetPath,
							callerFilePath,
							targetFilePath,
							runtimeContext,
							callMeta,
							PRINCIPAL_GRACE
						)
					) {
						throw new wrapper.____SlothletError("PERMISSION_DENIED", { caller: callerPath, target: segmentsOf(targetPath) });
					}
				});
			}

			/**
			 * Call a wrapper with a caller identity resolved before an await, so its gate and its entry take that
			 * identity instead of reading one off a stack that no longer holds the caller. The identity is consumed by
			 * the wrapper's own apply trap as it starts, synchronously within `apply`.
			 * @param {object} wrapper - The wrapper `apply` calls.
			 * @param {{store: object|null, identity: object}|null} entry - The identity.
			 * @param {function(): *} apply - The call.
			 * @returns {*} The call's result.
			 * @private
			 */
			___applyWithEntry(entry, apply) {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/rules", import.meta.url);
				const wrapper = this;
				const previous = rulesShared.handedEntry;
				rulesShared.handedEntry = entry ? { wrapper, entry } : null;
				try {
					return apply();
				} finally {
					rulesShared.handedEntry = previous;
				}
			}

			/**
			 * Enforce a captured reader's access, and its ceiling's when it read as code supplied to another call (#597):
			 * both have to pass.
			 *
			 * @param {object} wrapper - Target UnifiedWrapper being invoked.
			 * @param {object} capturedCaller - Module that read the reference out of the api.
			 * @param {object|ReadonlyArray<object>|null} ceiling - The calls the reading code ran inside, when it was not the reader's own.
			 * @param {string|undefined} targetPathOverride - Resolved target path (see enforceCapturedCaller).
			 * @param {Array<*>} callArgs - Arguments of the invocation being gated.
			 * @param {boolean} [promote=false] - Whether the gate may defer to an async principal resolve (#459).
			 * @returns {Promise<void>|undefined} `undefined` when decided synchronously; a Promise when deferred.
			 * @throws {SlothletError} PERMISSION_DENIED when either may not reach the target.
			 * @private
			 */
			___enforceCapturedPair(capturedCaller, ceiling, targetPathOverride, callArgs, promote = false) {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/rules", import.meta.url);
				const wrapper = this;
				let gate = wrapper.___enforceCapturedCaller(capturedCaller, targetPathOverride, callArgs, promote);
				for (let i = 0, calls = identityCeilings({ currentWrapper: capturedCaller, ceiling }); i < calls.length; i++) {
					const call = calls[i];
					gate = gate
						? PromiseMethods.then(gate, () => wrapper.___enforceCapturedCaller(call, targetPathOverride, callArgs, true))
						: wrapper.___enforceCapturedCaller(call, targetPathOverride, callArgs, promote);
				}
				return gate;
			}

			/**
			 * Enforce a captured reader's access to a wrapper it is about to invoke.
			 *
			 * Runs in addition to the live-caller check in {@link enforcePermission}, never instead of it. If a
			 * captured identity replaced the live caller, a permitted module could take a reference and hand it to
			 * an unprivileged one, which would then call it with borrowed authority — a wider hole than the one
			 * captured identities exist to close. Both have to pass.
			 *
			 * @param {object} wrapper - Target UnifiedWrapper being invoked.
			 * @param {object} capturedCaller - Module that read the reference out of the api.
			 * @param {string} [targetPathOverride] - Resolved target path, for a lazy chain whose leaf is not known
			 *   until invocation. Defaults to the wrapper's own path.
			 * @param {Array<*>} callArgs - Arguments of the invocation being gated, threaded into function
			 *   conditions as `{ args, target }` (#455) so a captured reference gets the same resource-scoped
			 *   gating as a direct call.
			 * @param {boolean} [promote=false] - Whether the gate may defer to an async principal resolve (#459);
			 *   false where the invocation must be answered synchronously (construct).
			 * @returns {Promise<void>|undefined} `undefined` when decided synchronously; a Promise when `promote`
			 *   is set and a required principal is stale (resolves when allowed, rejects with PERMISSION_DENIED).
			 * @throws {SlothletError} PERMISSION_DENIED when the capturing module may not reach the target.
			 * @private
			 */
			___enforceCapturedCaller(capturedCaller, targetPathOverride, callArgs, promote = false) {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/rules", import.meta.url);
				const wrapper = this;
				const permissionManager = wrapper.____slothlet.handlers?.permissionManager;
				/* v8 ignore next -- a view is only ever built while permissions are enabled, so this cannot be hit
				   unless enforcement is torn down between the read and the call; harmless either way. */
				if (!permissionManager || !permissionManager.isEnabled()) return;

				// Lazy composition resolves a chained path only at invocation, so the caller supplies the resolved
				// target rather than it being readable off the wrapper the chain started from.
				const targetPath = targetPathOverride ?? wrapper.____slothletInternal.apiPath;
				refuseRemovedCaller(wrapper, capturedCaller, targetPath);
				// The ?? fallbacks mirror enforcePermission: apiPath/filePath are always set on live wrappers.
				/* v8 ignore start */
				const callerPath = capturedCaller.____slothletInternal?.apiPath ?? "";
				const callerFilePath = capturedCaller.____slothletInternal?.filePath ?? null;
				const targetFilePath = wrapper.____slothletInternal.filePath ?? null;
				/* v8 ignore stop */
				const runtimeContext = wrapper.____slothlet.contextManager?.tryGetContext?.()?.context ?? null;
				// #455: same resource-scoped gate metadata as the direct-call path.
				const callMeta = { args: callArgs, target: targetPath };

				// Same scan-then-enforce grace as enforcePermission (#459).
				let enforceOptions = null;
				if (promote) {
					const pending = wrapper.___deferForPrincipals(
						permissionManager,
						callerPath,
						targetPath,
						callerFilePath,
						targetFilePath,
						runtimeContext,
						callMeta
					);
					if (pending) return pending;
					enforceOptions = PRINCIPAL_GRACE;
				}

				if (
					!permissionManager.enforceAccess(callerPath, targetPath, callerFilePath, targetFilePath, runtimeContext, callMeta, enforceOptions)
				) {
					throw new wrapper.____SlothletError("PERMISSION_DENIED", { caller: callerPath, target: segmentsOf(targetPath) });
				}
			}

			/**
			 * Resolve the node at a stale wrapper's path (plus an optional property chain below it, for a
			 * waiting proxy) in the LIVE api tree after a restart() (#504).
			 *
			 * @description
			 * The walk is ordinary property access from the live root, so it behaves exactly as re-reading
			 * `api.<path>` would — the same lazy materialization and the same read-level permission gate for
			 * whoever holds the reference. The path is re-resolved on every use, so a held reference follows any
			 * number of restarts. A path that no longer exists throws `RESTART_REFERENCE_UNRESOLVED`.
			 *
			 * @param {UnifiedWrapper} wrapper - The stale wrapper.
			 * @param {string[]} [propChain=[]] - Property chain below the wrapper (waiting proxies).
			 * @param {boolean} [memberEnd=false] - Whether the chain's members are member reads, not nodes of the
			 *   path: a missing one below the wrapper's own path is then answered as undefined rather than gone (#1308).
			 * @returns {unknown} The live node, or undefined when `memberEnd` is set and a member of the chain is missing.
			 * @throws {SlothletError} RESTART_REFERENCE_UNRESOLVED when the path is gone after the restart.
			 * @private
			 *
			 * @example
			 * const live = resolveRestartTarget(wrapper, ["handlers"]);
			 */
			___resolveRestartTarget(propChain = [], memberEnd = false) {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/rules", import.meta.url);
				const wrapper = this;
				const apiPath = wrapper.____slothletInternal.apiPath;
				// A symbol key stays the symbol: it names a member as the string of it never does (#936).
				const segments = concatLists(
					apiPath ? symbolSegments(splitText(String(apiPath), ".")) : [],
					mapList(propChain, (key) => (typeof key === "symbol" ? key : String(key)))
				);
				const fail = () => {
					throw new wrapper.____SlothletError("RESTART_REFERENCE_UNRESOLVED", {
						path: segmentsOf(ArrayMethods.join(mapList(segments, String), "."))
					});
				};
				// A node a removal took stays removed, whatever stands at its path since (#625, #1528).
				if (wrapper.____slothlet.handlers?.apiManager?.tookPath(wrapper) === true) fail();
				// The tree of the code reading the node: the instance's, or the run's own (#876).
				const slothlet = wrapper.____slothlet;
				let node = slothlet.api;
				let from = 0;
				// A node standing for its own object — one made for what a getter answered, one below it, or a data member's node
				// whose object the module has since replaced in its export — is found in the reader's tree by that object, as
				// plain JavaScript reads the object a reference holds (#1469): its path there may hold another object, or reach
				// it only by running the getter again. The node above it is found as the reader's tree holds it, and the node
				// standing there for the object is looked up, never answered by the getter.
				const site = ownObjectSite(wrapper);
				const ownNode = site === null ? null : ownObjectTarget(site, wrapper);
				if (ownNode !== null) {
					node = ownNode;
					from = segments.length - propChain.length;
				} else if (slothlet._borrowers !== 0 && segments.length !== 0) {
					const started = treeBorrow.start(slothlet, segments[0]);
					if (started !== undefined) {
						node = started;
						from = 1;
					}
				}
				// A member missing along a waiting stand-in's chain is not a gone reference (#1308): the node at the
				// stand-in's own path resolved and only a member read below it came up empty, which a stand-in made on
				// the live node answers (see `restartMissingChain`). With `memberEnd` unset the chain's end IS the
				// reference's own node, and its absence is the gone path the error is reserved for.
				const own = segments.length - propChain.length;
				for (let ofIndex = from, ofList = segments; ofIndex < ofList.length; ofIndex++) {
					const segment = ofList[ofIndex];
					if (node === null || node === undefined) {
						if (memberEnd && ofIndex > own) return undefined;
						fail();
					}
					node = node[segment];
				}
				if (node === null || node === undefined) {
					if (memberEnd && propChain.length !== 0) return undefined;
					fail();
				}
				// What the reader's tree holds at the path is a node of yet another tree (an alias stored across trees): it has no
				// node of its own there to forward to. A re-pointed node the tree holds at its own path is that tree's node,
				// not an alias: a reload keeps what was written onto the tree (#707) and re-attaches the written node, so the
				// node answers itself there — its own traps answer its state — where forwarding would land back on it (#1302).
				const found = registeredWrapper(node);
				if (found !== undefined && found !== wrapper && found.____slothletInternal?.repointed !== true && isRestartStale(found)) fail();
				return node;
			}
		}
	);
}
