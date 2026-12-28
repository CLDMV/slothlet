/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/handlers/unified-wrapper/values.mjs
 *	@Date: 2026-11-25T00:00:00-08:00 (1795593600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-28T09:25:31-08:00 (1798478731)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Values layer of the wrapper: value predicates (`is*`, `holds*`), data kinds and their readers, inherited and built-in lookups, the realm's intrinsics and inspect labels.
 *
 * Upward services (from layers above this one, reached through the method table): ANY_MEMBER_SEGMENT (membrane),
 *  CROSSINGS (membrane), CROSSING_ORIGINS (membrane), INBOUND_VIEWS (membrane), INSPECT_CUSTOM (membrane),
 *  NODE_MEMBER (views), PROTOTYPE_HANDLE_READER (views), SELF_MEMBER_VIEWS (views), SELF_VIEW_NODES (views),
 *  STAND_IN_RECORDS (membrane), WAITING_CHAINS (nodes), asOneModule (membrane), capturedViewChildren (views),
 *  enforceCodeMember (rules), enforceRead (rules), functionOf (views), hasOwn (views), hasOwnMember (rules), memberHoldsCode (rules),
 *  memberPathOf (membrane), moduleKey (nodes), moduleObjectOf (nodes), holdsMemberAt (nodes), nodeAtPath (nodes), nodeWrapperOf (nodes),
 *  prototypeChain (nodes), prototypeHandleOf (nodes), readGateDecision (rules), readsNothingBeneath (rules),
 *  recordedPrototype (run), resolveEnforcedCaller (rules), sameLookup (nodes), searchBudget (membrane), searchDepth
 *  (membrane), startPrototypes (run).
 * @module @cldmv/slothlet/handlers/unified-wrapper/values
 * @internal
 */

import { isNode, util, EventEmitter, inheritsFrom } from "#helpers/platform";
import { treeBorrow } from "#helpers/tree-borrow";
import { internals as builtinsJoinInternals } from "#helpers/builtins-join";
import {
	isCompositionLayer,
	isRevokedProxy,
	layerForwards,
	layerHeldKeys,
	layerMethodOriginal,
	layerUnderlying,
	copySourceOf,
	VALUE_REVOKED
} from "#helpers/composition";
import { SlothletError } from "#errors";
import { dataMemberOf, isFrameworkReservedKey } from "#helpers/reserved-keys";
import { runtime_isWrappedClassInstance } from "#helpers/class-instance-wrapper";
import { isFrameworkInternal, isSlothletProxy } from "#handlers/framework-internals";
import { isSharedExport } from "#handlers/shared-values";
import { isBoxedPrimitive } from "#helpers/clone-context";
import { isFunctionSourcePatch } from "#helpers/function-source-context";
import { isResourcePatch, isScopeEntryRunner } from "#helpers/async-resource-context";
import {
	AggregateError,
	ArrayBuffer,
	ArrayBuffers,
	ArrayMethods,
	Arrays,
	BigInt,
	BigInt64Array,
	BigUint64Array,
	Blob,
	Boolean,
	capturedDescriptor,
	concatLists,
	copyList,
	DataView,
	Date,
	Error,
	Errors,
	EvalError,
	EventTarget,
	filterList,
	Float16Array,
	Float32Array,
	Float64Array,
	Functions,
	functionSource,
	generatorSteps,
	Int16Array,
	Int32Array,
	Int8Array,
	Intl,
	Iterators,
	listPush,
	Map,
	mapEntriesToArray,
	mapFrom,
	mapList,
	MapMethods,
	MessageChannel,
	NativeObject,
	NativeProxy,
	Number,
	Objects,
	Processes,
	Promise,
	PrototypeFunctions,
	TypedArrayPrototype,
	RangeError,
	ReferenceError,
	Reflect,
	RegExp,
	RegExpMethods,
	Set,
	setFrom,
	SetMethods,
	setToArray,
	SharedArrayBuffer,
	splitText,
	String,
	StringMethods,
	structuredClone,
	Symbol,
	Symbols,
	SyntaxError,
	TextDecoder,
	TextEncoder,
	TypeError,
	Uint16Array,
	Uint32Array,
	Uint8Array,
	Uint8ClampedArray,
	URIError,
	URL,
	URLSearchParams,
	WeakMap,
	WeakMapMethods,
	WeakRef,
	WeakSet,
	WeakSetMethods
} from "#helpers/intrinsics";
import { anyRunOpen, isLanguagePrototype, rawContent } from "#helpers/run-snapshot";
import { isEngineStackAccessor, runUnformatted } from "#helpers/stack-read";

import { internals as sharedValuesInternals } from "#handlers/shared-values";
const { recordSharedExports } = sharedValuesInternals("lib/handlers/unified-wrapper/values");

import { ownBindingsRefusal } from "#helpers/instance-imports";
import { identityCeilings } from "#handlers/trusted-root";
import { codeLabel, dataName, isLanguageNameDescriptor } from "#helpers/builtin-forms";
import { checkFrameworkScript } from "#helpers/framework-hashes";
// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();

// This file's share of #helpers/builtins-join's internal bindings (taken once, as it loads).
const { engineOf } = builtinsJoinInternals("lib/handlers/unified-wrapper/values");

/**
 * Bindings of the other parts of the wrapper this file uses, taken from the wrapper's method table when the chain is
 * registered (see `WrapperBase.link`), before any wrapper exists.
 */
let trustedRootOwn,
	hasOwn,
	SELF_VIEW_NODES,
	INSPECT_CUSTOM,
	PROTOTYPE_HANDLE_READER,
	SELF_MEMBER_VIEWS,
	NODE_MEMBER,
	dataNodeHandout,
	nodeWrapperOf,
	sameLookup,
	resolveEnforcedCaller,
	readGateDecision,
	enforceCodeMember,
	enforceRead,
	hostRunDefiner,
	moduleObjectOf,
	STAND_IN_RECORDS,
	INBOUND_VIEWS,
	memberHoldsCode,
	searchDepth,
	searchBudget,
	nodeAtPath,
	holdsMemberAt,
	prototypeHandleOf,
	CROSSINGS,
	CROSSING_ORIGINS,
	moduleKey,
	asOneModule,
	functionOf,
	hasOwnMember,
	prototypeChain,
	ANY_MEMBER_SEGMENT,
	readsNothingBeneath,
	memberPathOf,
	capturedViewChildren,
	TYPE_STATES,
	WAITING_CHAINS,
	resolveWrapper,
	snapshotBarrier,
	definesOnInstance,
	liveReceiver,
	runStoredViewFor,
	runStoredAt,
	runSelfDelegated;
/** The proxy registry's accessors (see `Values.#proxyRegistry`), set when the class is defined. */
let registeredWrapper, isRegisteredProxy, registerProxy;
let isClassInstance;
/** The registered `UnifiedWrapper`: the only class this layer's constructor builds for. @type {Function|undefined} */
let realClass;

/** The fields a property descriptor can give. @type {ReadonlyArray<string>} @private */
const DESCRIPTOR_FIELDS = Objects.freeze(["value", "writable", "get", "set", "enumerable", "configurable"]);

/**
 * Whether defining `descriptor` on `holder`'s `prop` would change nothing (#667): the member is fixed (non-configurable)
 * and every attribute the descriptor gives is the one it has. Freezing an already frozen object defines each member
 * so, and on a plain object that is no change at all, so no write rule decides it.
 * @param {object} holder - What holds the member as it is reported: a proxy's target or shadow.
 * @param {PropertyKey} prop - The member's key.
 * @param {PropertyDescriptor} descriptor - The definition.
 * @returns {boolean} True when the definition changes nothing.
 * @private
 */
function isUnchangingDefinition(holder, prop, descriptor) {
	const current = Reflect.getOwnPropertyDescriptor(holder, prop);
	if (!current || current.configurable) return false;
	for (let ofIndex = 0, ofList = DESCRIPTOR_FIELDS; ofIndex < ofList.length; ofIndex++) {
		const field = ofList[ofIndex];
		if (field in descriptor && !(field in current && Objects.is(descriptor[field], current[field]))) return false;
	}
	return true;
}

/**
 * Whether a value is a prototype's handle ({@link prototypeHandle}).
 * @param {*} value - The value.
 * @returns {boolean} True for one.
 * @private
 */
function isPrototypeHandle(value) {
	return (
		value !== null &&
		(typeof value === "object" || typeof value === "function") &&
		WeakMapMethods.get(SELF_MEMBER_VIEWS, value)?.reader === PROTOTYPE_HANDLE_READER
	);
}

/**
 * The realm's intrinsics — `Object`, `Function.prototype`, `Map.prototype.get`, `Math`, … — gathered once from
 * the global object without running any getter. They belong to no module: a node reaches them only through the
 * prototype chain every object shares, so they are handed out as they are, and `x.constructor === Object` holds.
 *
 * Gathered when this file loads, before any module's code runs, so what a module puts on the global object later
 * never counts as one (#625). A Proxy found there is passed over, never asked for its members: its traps would
 * run, and it is nobody's intrinsic.
 * @type {WeakSet<object>}
 * @private
 */
const REALM_INTRINSICS = gatherIntrinsics();

/**
 * Gather the realm's intrinsics ({@link REALM_INTRINSICS}): what the global object holds, to a depth of three, by
 * property descriptor and prototype, leaving out every Proxy.
 * @returns {WeakSet<object>} The intrinsics.
 * @private
 */
function gatherIntrinsics() {
	const intrinsics = new WeakSet();
	// Breadth first, so each intrinsic is reached at its shallowest depth and its own members are gathered too.
	const pending = [[globalThis, 0]];
	for (let index = 0; index < pending.length; index++) {
		const unpacked1 = pending[index],
			current = unpacked1[0],
			depth = unpacked1[1];
		if (WeakSetMethods.has(intrinsics, current)) continue;
		WeakSetMethods.add(intrinsics, current);
		if (depth >= 3) continue;
		const next = (candidate) => {
			if (
				candidate !== null &&
				(typeof candidate === "object" || typeof candidate === "function") &&
				!WeakSetMethods.has(intrinsics, candidate) &&
				!util.types.isProxy(candidate)
			) {
				listPush(pending, [candidate, depth + 1]);
			}
		};
		next(Reflect.getPrototypeOf(current));
		for (let ofIndex = 0, ofList = Objects.values(Objects.getOwnPropertyDescriptors(current)); ofIndex < ofList.length; ofIndex++) {
			const descriptor = ofList[ofIndex];
			next(descriptor.value);
			next(descriptor.get);
			next(descriptor.set);
		}
	}
	return intrinsics;
}

/**
 * Whether `value` is one of the realm's intrinsics ({@link REALM_INTRINSICS}).
 * @param {object} value - An object or function.
 * @returns {boolean} Whether it is an intrinsic.
 * @private
 */
function isIntrinsic(value) {
	// A brand wrapper the registry installed in a built-in's place (a constructor, a prototype's method) is that built-in.
	return WeakSetMethods.has(REALM_INTRINSICS, value) || WeakSetMethods.has(REALM_INTRINSICS, engineOf(value));
}

/**
 * Whether `value` is a built-in object whose methods work only on the object itself (a `Map`, a `Date`, a
 * `Promise`, a typed array, …): such a value is handed out as it is, so those methods keep working on it.
 * @param {object} value - An object or function.
 * @returns {boolean} Whether it carries internal state only the object itself answers for.
 * @private
 */
function hasInternalSlots(value) {
	return dataKind(value) !== null;
}

/** @private */
const WEAKREF_DEREF = PrototypeFunctions.WeakRef.deref ?? null;

/** @private */
const ERROR_BRAND =
	typeof Errors.isError === "function"
		? Errors.isError
		: typeof util?.types?.isNativeError === "function"
			? util.types.isNativeError
			: null;

/** @private */
const IS_PROXY = typeof util?.types?.isProxy === "function" ? util.types.isProxy : null;

/**
 * `value instanceof ctor` as the language answers it, without any `Symbol.hasInstance` a module gave the class (see
 * {@link inheritsFrom}). Slothlet's own checks use it so no module's code runs from them.
 * @param {*} value - The value.
 * @param {Function|null|undefined} ctor - The class; anything not a function answers false.
 * @returns {boolean} Whether `ctor.prototype` is on the value's prototype chain.
 * @private
 */
function inherits(value, ctor) {
	return inheritsFrom(value, ctor);
}

/**
 * Whether a value is a promise of the engine's own whose prototype is `Promise.prototype`: one `await` reacts to with
 * the language's own `then`, never reading one off it. Told by the engine's brand check, so a Proxy is never one and
 * none of its traps run.
 * @param {*} value - The value.
 * @returns {boolean} True for such a promise.
 * @private
 */
function isEnginePromise(value) {
	return value !== null && typeof value === "object" && util.types.isPromise(value) && Reflect.getPrototypeOf(value) === Promise.prototype;
}

/**
 * Whether `value` is a `WeakRef`, by the engine's own brand check: `deref` throws for anything else, a Proxy included,
 * without running any code of the value's.
 * @param {*} value - The value.
 * @returns {boolean} True for a `WeakRef`.
 * @private
 */
function isWeakRef(value) {
	if (WEAKREF_DEREF === null || value === null || typeof value !== "object") return false;
	try {
		Reflect.apply(WEAKREF_DEREF, value, []);
		return true;
	} catch {
		return false;
	}
}

/**
 * Whether `value` is an error, as `instanceof Error` answers it, without running a module's `Symbol.hasInstance` or a
 * Proxy's traps: a Proxy is asked by the engine's brand check (which a Proxy never passes), anything else by its
 * prototype chain.
 * @param {object} value - An object or function.
 * @returns {boolean} True for an error.
 * @private
 */
function isErrorValue(value) {
	if (IS_PROXY !== null && IS_PROXY(value)) return ERROR_BRAND !== null && ERROR_BRAND(value);
	return inherits(value, Error);
}

/**
 * The checks {@link dataKind} tells the kinds apart by: the engine's own brand checks where the host has them
 * (so a `SharedArrayBuffer`, and an object made in another realm, are told apart as the engine knows them), the
 * realm's constructors otherwise. Each entry says whether its check asks the object's own slots: only an answer that
 * came from one is memoized (see {@link dataKind}) — the browser realm's checks for a promise, a regular expression
 * and an error read the prototype or the tag, which module code can set, so their answers are made again every time.
 * @type {Array<[string, function(*): boolean, boolean]>}
 * @private
 */
const DATA_KINDS = (() => {
	const types = util?.types ?? {};
	// The realm's own check when it has one, else the realm's constructor: only the former asks the object's own
	// slots, so only its answer is memoized (see {@link dataKind}).
	const of = (name, kind) => (typeof types[name] === "function" ? (value) => types[name](value) : (value) => inherits(value, kind));
	const ofSlots = (name) => typeof types[name] === "function";
	return [
		["map", of("isMap", Map), ofSlots("isMap")],
		["set", of("isSet", Set), ofSlots("isSet")],
		["weakmap", of("isWeakMap", WeakMap), ofSlots("isWeakMap")],
		["weakset", of("isWeakSet", WeakSet), ofSlots("isWeakSet")],
		["date", of("isDate", Date), ofSlots("isDate")],
		// The engine's own check is a brand check, and so is the browser realm's (`RegExp.prototype.source`); memoizing
		// nothing only costs the check again. Only `isPromise` reads the tag in a browser realm.
		["regexp", of("isRegExp", RegExp), false],
		// The browser realm's check reads the tag, which a module can set.
		["promise", of("isPromise", Promise), false],
		["dataview", of("isDataView", DataView), ofSlots("isDataView")],
		[
			"typedarray",
			typeof types.isTypedArray === "function"
				? (value) => types.isTypedArray(value)
				: (value) => ArrayBuffers.isView(value) && !inherits(value, DataView),
			typeof types.isTypedArray === "function"
		],
		[
			"sharedarraybuffer",
			of("isSharedArrayBuffer", typeof SharedArrayBuffer === "function" ? SharedArrayBuffer : null),
			ofSlots("isSharedArrayBuffer")
		],
		["arraybuffer", of("isArrayBuffer", ArrayBuffer), ofSlots("isArrayBuffer")],
		// No brand check exists for a WeakRef, and reading its tag would run a proxy's traps: this realm's only.
		["weakref", (value) => isWeakRef(value), true],
		// The engine's own check is a brand check, and so is the browser realm's (`Error.isError`); memoizing nothing
		// only costs the check again. Only `isPromise` reads the tag in a browser realm.
		["error", of("isNativeError", Error), false],
		// A `String`, `Number`, `Boolean`, `BigInt` or `Symbol` object. A realm without the brand check has no way to ask.
		[
			"boxed",
			typeof types.isBoxedPrimitive === "function" ? (value) => types.isBoxedPrimitive(value) : () => false,
			typeof types.isBoxedPrimitive === "function"
		]
	];
})();

/**
 * What {@link dataKind} keeps for an object none of the slot checks answers for: only the checks that read the
 * prototype or the tag are made again for it, since module code can set either (see {@link DATA_KINDS}).
 * @type {symbol}
 * @private
 */
const NO_BRANDED_KIND = Symbol("slothlet.noBrandedKind");

/**
 * The kind {@link dataKind} decided for an object by a check that asks its own slots — the checks ask an object's
 * slots one by one, a `WeakRef`'s by `deref` refusing everything else, so such an answer is made once and read after —
 * or {@link NO_BRANDED_KIND} for one none of them answers for, whose prototype- and tag-based checks are made again. A
 * kind such a check decided is not kept (see {@link DATA_KINDS}): the answer is made again every time.
 * @type {WeakMap<object, string|symbol>}
 * @private
 */
const DATA_KINDS_OF = new WeakMap();

/**
 * Which kind of data object `value` is (#625): `"map"`, `"set"`, `"weakmap"`, `"weakset"`, `"date"`, `"regexp"`,
 * `"promise"`, `"dataview"`, `"typedarray"`, `"sharedarraybuffer"`, `"arraybuffer"`, `"weakref"`, `"error"`, `"boxed"` (a
 * `String`, `Number`, `Boolean`, `BigInt` or `Symbol` object) — or null for none.
 * @param {*} value - A value.
 * @returns {string|null} Its kind.
 * @private
 */
function dataKind(value) {
	if (value === null || typeof value !== "object") return null;
	// Slothlet's own values (a node, a view, a stand-in) are no data object, and asking one would read through its traps:
	// its prototype, which a closed node reports only to a caller that may call it (#632).
	if (isSlothletValue(value)) return null;
	const known = WeakMapMethods.get(DATA_KINDS_OF, value);
	if (known !== undefined) {
		// A kind a slot check decided is kept: the slots never change. That none did is kept too, and only the checks
		// that read the prototype or the tag are made again for it, since module code can set either.
		if (typeof known === "string") return known;
		for (let ofIndex = 0, ofList = DATA_KINDS; ofIndex < ofList.length; ofIndex++) {
			const ofEntry = ofList[ofIndex];
			if (ofEntry[2]) continue;
			if (ofEntry[1](value)) return ofEntry[0];
		}
		return null;
	}
	for (let ofIndex = 0, ofList = DATA_KINDS; ofIndex < ofList.length; ofIndex++) {
		const ofEntry = ofList[ofIndex],
			is = ofEntry[1];
		if (is(value)) {
			// A kind a slot check decided is kept; one the prototype or the tag decided is made again every time.
			if (ofEntry[2]) WeakMapMethods.set(DATA_KINDS_OF, value, ofEntry[0]);
			return ofEntry[0];
		}
	}
	WeakMapMethods.set(DATA_KINDS_OF, value, NO_BRANDED_KIND);
	return null;
}

/**
 * The methods of each kind of data object that only read it (#625). Every other method the engine gives the kind,
 * one it adds later included, counts as a write when called through a view: a method changing the object
 * cannot slip past by being new. `RegExp#exec`, `#test` and the `Symbol` methods the language's string methods
 * hand to a regular expression move `lastIndex` as using a global or sticky one does, so through a view they
 * are writes on such an expression and reads on one with neither flag (see {@link isDataReader}).
 * @type {Array<[Function, ReadonlySet<string|symbol>]>}
 * @private
 */
const DATA_READERS = mapFrom([
	["map", setFrom(["get", "has", "keys", "values", "entries", "forEach", Symbol.iterator])],
	["weakmap", setFrom(["get", "has"])],
	[
		"set",
		setFrom([
			"has",
			"keys",
			"values",
			"entries",
			"forEach",
			Symbol.iterator,
			"union",
			"intersection",
			"difference",
			"symmetricDifference",
			"isSubsetOf",
			"isSupersetOf",
			"isDisjointFrom"
		])
	],
	["weakset", setFrom(["has"])],
	// `split`, `search` and `matchAll` are answered by `isDataReader` itself: they never change the expression, whatever
	// flags it has (a `split` and a `matchAll` run on a fresh matcher, a `search` puts `lastIndex` back).
	["regexp", setFrom(["exec", "test", Symbol.match, Symbol.replace])],
	["arraybuffer", setFrom(["slice"])],
	["sharedarraybuffer", setFrom(["slice"])],
	["promise", setFrom(["then", "catch", "finally"])],
	["weakref", setFrom(["deref"])]
]);

/** The methods of a typed array that only read it. @type {ReadonlySet<string|symbol>} @private */
const TYPED_ARRAY_READERS = setFrom([
	"at",
	"entries",
	"every",
	"filter",
	"find",
	"findIndex",
	"findLast",
	"findLastIndex",
	"forEach",
	"includes",
	"indexOf",
	"join",
	"keys",
	"lastIndexOf",
	"map",
	"reduce",
	"reduceRight",
	"slice",
	"some",
	"subarray",
	"toReversed",
	"toSorted",
	"with",
	"toHex",
	"toBase64",
	"values",
	Symbol.iterator
]);

/**
 * The engine's prototypes of the kinds of data object, and `Object.prototype`: a method found on one of them is the
 * engine's, held to {@link isDataReader}; any other is the module's own (#625).
 * @type {ReadonlySet<object>}
 * @private
 */
const ENGINE_DATA_PROTOTYPES = setFrom(
	filterList(
		concatLists(
			[
				Objects.prototype,
				Map.prototype,
				WeakMap.prototype,
				Set.prototype,
				WeakSet.prototype,
				Date.prototype,
				RegExp.prototype,
				ArrayBuffer.prototype,
				typeof SharedArrayBuffer === "function" ? SharedArrayBuffer.prototype : null,
				DataView.prototype,
				Promise.prototype,
				typeof WeakRef === "function" ? WeakRef.prototype : null,
				Error.prototype,
				EvalError.prototype,
				RangeError.prototype,
				ReferenceError.prototype,
				SyntaxError.prototype,
				TypeError.prototype,
				URIError.prototype,
				typeof AggregateError === "function" ? AggregateError.prototype : null,
				String.prototype,
				Number.prototype,
				Boolean.prototype,
				typeof BigInt === "function" ? BigInt.prototype : null,
				Symbol.prototype,
				TypedArrayPrototype
			],
			mapList(
				filterList(
					[
						Int8Array,
						Uint8Array,
						Uint8ClampedArray,
						Int16Array,
						Uint16Array,
						Int32Array,
						Uint32Array,
						Float32Array,
						Float64Array,
						typeof Float16Array === "function" ? Float16Array : null,
						BigInt64Array,
						BigUint64Array
					],
					Boolean
				),
				(kind) => kind.prototype
			)
		),
		Boolean
	)
);

/**
 * The members of each of {@link ENGINE_DATA_PROTOTYPES} as the language defines them, taken when this file loads, before
 * any module's code runs: a node answers an engine member of the object it fronts from these, so a module that changes
 * a built-in's method or getter on its prototype never has its function run on another module's object.
 * @type {WeakMap<object, Map<string|symbol, PropertyDescriptor>>}
 * @private
 */
const ENGINE_MEMBERS = new WeakMap();

/**
 * The iterator prototypes the language's data objects hand out, with their `next` as the language defines it, taken
 * when this file loads (see {@link ENGINE_MEMBERS}).
 * @type {WeakMap<object, Function>}
 * @private
 */
const ENGINE_ITERATOR_NEXT = new WeakMap();

/**
 * The language's own `Symbol.species` getters of its constructors, by constructor, taken when this file loads.
 * @type {WeakMap<Function, PropertyDescriptor>}
 * @private
 */
const ENGINE_SPECIES = new WeakMap();

/**
 * The language's own constructors of {@link ENGINE_DATA_PROTOTYPES}, and the typed arrays' shared one: a
 * `Symbol.species` one of them did not have when this file loaded is a module's addition.
 * @type {WeakSet<Function>}
 * @private
 */
const ENGINE_CONSTRUCTORS = new WeakSet();

{
	for (let index = 0, list = setToArray(ENGINE_DATA_PROTOTYPES); index < list.length; index++) {
		const proto = list[index];
		const members = new Map();
		for (let at = 0, keys = Reflect.ownKeys(proto); at < keys.length; at++)
			MapMethods.set(members, keys[at], capturedDescriptor(proto, keys[at]));
		WeakMapMethods.set(ENGINE_MEMBERS, proto, members);
		const ctor = MapMethods.get(members, "constructor")?.value;
		if (typeof ctor === "function") WeakSetMethods.add(ENGINE_CONSTRUCTORS, ctor);
		const species = typeof ctor === "function" ? capturedDescriptor(ctor, Symbol.species) : undefined;
		if (species !== undefined) WeakMapMethods.set(ENGINE_SPECIES, ctor, species);
	}
	const typedArray = Reflect.getPrototypeOf(Uint8Array);
	WeakSetMethods.add(ENGINE_CONSTRUCTORS, typedArray);
	const typedSpecies = capturedDescriptor(typedArray, Symbol.species);
	if (typedSpecies !== undefined) WeakMapMethods.set(ENGINE_SPECIES, typedArray, typedSpecies);
	const iterators = [
		Reflect.getPrototypeOf(new Map()[Symbol.iterator]()),
		Reflect.getPrototypeOf(new Set()[Symbol.iterator]()),
		Reflect.getPrototypeOf(new Uint8Array(0)[Symbol.iterator]())
	];
	for (let index = 0; index < iterators.length; index++) {
		const next = capturedDescriptor(iterators[index], "next")?.value;
		if (typeof next === "function") WeakMapMethods.set(ENGINE_ITERATOR_NEXT, iterators[index], next);
	}
}

/**
 * The language's own members that read the object they run on through its own members, by function — `Object.prototype`'s
 * `toString` and `toLocaleString`, a `Date`'s `toJSON` and `[Symbol.toPrimitive]`, a regular expression's `toString`,
 * `flags` getter and its `Symbol.split`, `Symbol.search`, `Symbol.matchAll`, `Symbol.match` and `Symbol.replace`, an
 * `Error`'s `toString`, and every generic method of `String.prototype` — from the captures (see {@link ENGINE_MEMBERS}).
 * A member of theirs the language looks up on the object it runs on answers what a view's `get` hands out: the
 * language's own members, captured. One a module replaced on a shared prototype never runs on the object behind a
 * view, and the read answers as a read.
 * @type {WeakSet<Function>}
 * @private
 */
const VIEW_RECEIVER_MEMBERS = new WeakSet();

/**
 * The keys of each of the language's prototypes that read their receiver through its own members, by prototype.
 * @type {ReadonlyMap<object, ReadonlySet<PropertyKey>>}
 * @private
 */
const VIEW_RECEIVER_KEYS = mapFrom([
	[Objects.prototype, setFrom(["toString", "toLocaleString"])],
	[Date.prototype, setFrom(["toJSON", Symbol.toPrimitive])],
	[RegExp.prototype, setFrom(["toString", "flags", Symbol.split, Symbol.search, Symbol.matchAll, Symbol.match, Symbol.replace])],
	[Error.prototype, setFrom(["toString"])],
	[
		String.prototype,
		setFrom(
			filterList(
				mapList(mapEntriesToArray(WeakMapMethods.get(ENGINE_MEMBERS, String.prototype)), (entry) => entry[0]),
				(key) => key !== "toString" && key !== "valueOf" && key !== "length" && key !== Symbol.toPrimitive
			)
		)
	]
]);

{
	for (
		let at = 0, protos = [Objects.prototype, Date.prototype, RegExp.prototype, Error.prototype, String.prototype];
		at < protos.length;
		at++
	) {
		const proto = protos[at];
		const members = WeakMapMethods.get(ENGINE_MEMBERS, proto);
		for (let ofIndex = 0, keys = setToArray(MapMethods.get(VIEW_RECEIVER_KEYS, proto)); ofIndex < keys.length; ofIndex++) {
			const descriptor = MapMethods.get(members, keys[ofIndex]);
			const fn = descriptor && ("value" in descriptor ? descriptor.value : descriptor.get);
			if (typeof fn === "function") WeakSetMethods.add(VIEW_RECEIVER_MEMBERS, fn);
		}
	}
}

/**
 * Where a member a data object answers comes from, along its chain: the descriptor the language gave it when the
 * prototype holding it is one of {@link ENGINE_DATA_PROTOTYPES}, `null` for a member that prototype did not have then (a
 * module's addition), and `undefined` when no such prototype holds it.
 * @param {object} value - The data object.
 * @param {PropertyKey} prop - The member's key.
 * @returns {PropertyDescriptor|null|undefined} The descriptor, null, or undefined.
 * @private
 */
function engineDescriptor(value, prop) {
	for (let proto = value; proto !== null; proto = Reflect.getPrototypeOf(proto)) {
		if (!hasOwn(proto, prop)) continue;
		const members = WeakMapMethods.get(ENGINE_MEMBERS, proto);
		if (members !== undefined) return liveConstructor(proto, prop, MapMethods.get(members, prop)) ?? null;
		// A member the object holds of its own, or one a prototype that is no built-in's holds: read as it is.
		if (proto === value) return undefined;
		const other = otherRealmMembers(proto);
		return other === null ? undefined : (MapMethods.get(other, prop) ?? null);
	}
	return undefined;
}

/**
 * A language prototype's `constructor` as it is now when it is the language's constructor behind a registry wrapper
 * (#981, S2): while the brand patches are installed `Uint8Array.prototype.constructor` holds the wrapper the global
 * binding holds too, so `node.constructor === Uint8Array` answers as `raw.constructor === Uint8Array` does. Any other
 * member, and a `constructor` a module replaced, answers from the capture.
 * @param {object} holder - The language's prototype holding the member.
 * @param {PropertyKey} prop - The member's key.
 * @param {PropertyDescriptor|undefined} captured - The member as captured.
 * @returns {PropertyDescriptor|undefined} The descriptor to answer with.
 * @private
 */
function liveConstructor(holder, prop, captured) {
	if (prop !== "constructor" || captured === undefined || !("value" in captured)) return captured;
	const live = Reflect.getOwnPropertyDescriptor(holder, prop);
	return live !== undefined && "value" in live && live.value !== captured.value && engineOf(live.value) === captured.value
		? live
		: captured;
}

/**
 * The descriptor of the member `prop` a holder along a value's chain has, read as the language defined it when the
 * holder is one of {@link ENGINE_DATA_PROTOTYPES} and the language defined `prop` there: a member a module put in its
 * place is answered as the language's own. Any other holder's member, and one the language's prototype no longer holds,
 * is its own descriptor.
 * @param {object} holder - The holder.
 * @param {PropertyKey} prop - The member's key.
 * @returns {PropertyDescriptor|undefined} The descriptor.
 * @internal
 */
function engineOwnDescriptor(holder, prop) {
	const descriptor = Reflect.getOwnPropertyDescriptor(holder, prop);
	if (descriptor === undefined) return undefined;
	const members = WeakMapMethods.get(ENGINE_MEMBERS, holder);
	return (members === undefined ? undefined : liveConstructor(holder, prop, MapMethods.get(members, prop))) ?? descriptor;
}

/**
 * The value of an engine member of a data object as the language defines it (see {@link ENGINE_MEMBERS}): its
 * method, or what its getter answers run on the object. A member another realm's prototype holds is read as it is.
 * @param {object} value - The data object.
 * @param {PropertyKey} prop - The member's key, one {@link isEngineMember} answers true for.
 * @returns {*} The member.
 * @internal
 */
function engineMemberValue(value, prop) {
	const descriptor = engineDescriptor(value, prop);
	if (descriptor === undefined || descriptor === null) return Reflect.get(value, prop, value);
	if ("value" in descriptor) return descriptor.value;
	return typeof descriptor.get === "function" ? Reflect.apply(descriptor.get, value, []) : undefined;
}

/**
 * The `next` of an iterator a data object's method handed out, as the language defines it for the language's own
 * iterators (see {@link ENGINE_ITERATOR_NEXT}); any other iterator's own.
 * @param {object} iterator - The iterator.
 * @param {boolean} [engineOnly=false] - Answer only the language's own `next`, undefined for any other iterator.
 * @returns {*} Its `next`.
 * @internal
 */
function engineIteratorNext(iterator, engineOnly = false) {
	for (let proto = iterator; proto !== null; proto = Reflect.getPrototypeOf(proto)) {
		const next = WeakMapMethods.get(ENGINE_ITERATOR_NEXT, proto);
		if (next !== undefined) return next;
		if (!hasOwn(proto, "next")) continue;
		return engineOnly ? undefined : Reflect.get(iterator, "next", iterator);
	}
	return undefined;
}

/**
 * The constructor a typed array's `subarray` builds its part with, as the language's own members decide it: the
 * array's `constructor` and that constructor's `Symbol.species`, each read from what the language defined when the
 * member is the language's, and as it is when the array's own class defines it.
 * @param {object} array - The typed array.
 * @returns {Function|undefined} The constructor, or undefined when it is not one.
 * @private
 */
function engineSpeciesOf(array) {
	const ctorDescriptor = engineDescriptor(array, "constructor");
	const ctor = ctorDescriptor === undefined || ctorDescriptor === null ? Reflect.get(array, "constructor", array) : ctorDescriptor.value;
	if (typeof ctor !== "function") return undefined;
	for (let holder = ctor; holder !== null; holder = Reflect.getPrototypeOf(holder)) {
		// The language's constructor answers with its own species, whatever a module put on it since.
		const engine = WeakSetMethods.has(ENGINE_CONSTRUCTORS, engineOf(holder));
		const species = engine
			? WeakMapMethods.get(ENGINE_SPECIES, engineOf(holder))
			: hasOwn(holder, Symbol.species)
				? Reflect.getOwnPropertyDescriptor(holder, Symbol.species)
				: undefined;
		if (species === undefined) continue;
		const answer =
			"value" in species ? species.value : typeof species.get === "function" ? Reflect.apply(species.get, ctor, []) : undefined;
		return answer === undefined || answer === null ? ctor : answer;
	}
	return ctor;
}

/**
 * A typed array's `subarray`, built with the constructor the language's own members decide (see
 * {@link engineSpeciesOf}), as the language's `subarray` builds it: a module that changed `Symbol.species` or a
 * `constructor` on the language's constructors is never handed another module's buffer.
 * @param {object} array - The typed array.
 * @param {Array<*>} args - `begin` and `end`.
 * @returns {object} The part, over the same buffer.
 * @internal
 */
function engineSubarray(array, args) {
	const Species = engineSpeciesOf(array);
	const length = engineMemberValue(array, "length");
	// An index as the language reads one: a whole number, counted from the end when negative, kept within the array.
	const relative = (value, fallback) => {
		if (value === undefined) return fallback;
		const number = Number(value);
		if (number !== number) return 0;
		if (number === Infinity) return length;
		if (number === -Infinity) return 0;
		const whole = number - (number % 1);
		if (whole < 0) return length + whole > 0 ? length + whole : 0;
		return whole < length ? whole : length;
	};
	const begin = relative(args[0], 0);
	const end = relative(args[1], length);
	const size = engineMemberValue(array, "BYTES_PER_ELEMENT");
	const offset = engineMemberValue(array, "byteOffset") + begin * size;
	return Reflect.construct(Species, [engineMemberValue(array, "buffer"), offset, end > begin ? end - begin : 0]);
}

/**
 * Whether `fn` is one of the engine's own functions: its source is not code and names the function, as a built-in's
 * does (`function Map() { [native code] }`, `function get size() { [native code] }`). A Proxy over a function and a
 * bound function report native code with no name, whatever `name` they answer, and are neither: a class whose
 * `prototype.constructor` is a Proxy over it is the module's, read as plain JS reads it. The test is on the text, so it
 * answers the same where a Proxy cannot be told apart by any other means (a browser).
 * @param {Function} fn - A function.
 * @returns {boolean} Whether it is native.
 * @private
 */
function isNativeFunction(fn) {
	fn = engineOf(fn);
	try {
		const source = functionSource(fn);
		return (
			RegExpMethods.exec(/^function\s+(?:get\s+|set\s+)?[^\s(][^(]*\(\)\s*\{\s*\[native code\]\s*\}\s*$/, source) !== null &&
			!StringMethods.startsWith(String(fn.name), "bound ")
		);
	} catch {
		return false;
	}
}

/**
 * The own members of another realm's built-in prototypes, by prototype, taken the first time a member is read off one
 * (see {@link isEngineMember}): what the realm's language defined there, so a member a module puts in its place
 * afterwards is no one's but theirs. A reader can change a realm's prototypes before it is first seen — a member it
 * put there before is captured as it is, and the engine check decides it (see {@link otherRealmMemberIsEngine}).
 * @type {WeakMap<object, Map<PropertyKey, PropertyDescriptor>>}
 * @private
 */
const OTHER_REALM_MEMBERS = new WeakMap();

/**
 * The members of another realm's prototypes that read the object they run on through its own members, by function
 * (see {@link OTHER_REALM_VIEW_RECEIVER_KEYS} and {@link otherRealmMembers}): they run with a view as their receiver,
 * never the object, as their counterparts of this realm do.
 * @type {WeakSet<Function>}
 * @private
 */
const OTHER_REALM_VIEW_RECEIVERS = new WeakSet();

/**
 * The keys of each realm's prototypes that read the object they run on through its own members, by the name of the
 * realm's constructor the prototype belongs to: the same members the views hold of this realm (see `views.mjs`'s
 * `VIEW_RECEIVER_MEMBERS`).
 * @type {ReadonlyMap<string, ReadonlySet<PropertyKey>>}
 * @private
 */
const OTHER_REALM_VIEW_RECEIVER_KEYS = mapFrom([
	["Object", setFrom(["toString", "toLocaleString"])],
	["Date", setFrom(["toJSON", Symbol.toPrimitive])],
	["Error", setFrom(["toString"])],
	["RegExp", setFrom(["toString", "flags", Symbol.split, Symbol.search, Symbol.matchAll, Symbol.match, Symbol.replace])],
	[
		"String",
		setFrom(
			filterList(
				mapList(mapEntriesToArray(WeakMapMethods.get(ENGINE_MEMBERS, String.prototype)), (entry) => entry[0]),
				(key) => key !== "toString" && key !== "valueOf" && key !== "length" && key !== Symbol.toPrimitive
			)
		)
	]
]);

/**
 * The own members of a realm's built-in prototype, taken the first time any of them is read (see
 * {@link OTHER_REALM_MEMBERS}), with the ones that read their receiver through its own members marked (see
 * {@link OTHER_REALM_VIEW_RECEIVERS}).
 * @param {object} proto - The prototype.
 * @returns {Map<PropertyKey, PropertyDescriptor>|null} The members, or null when `proto` is not one a realm's
 *   built-in holds (its constructor is not the realm's own native function).
 * @private
 */
function otherRealmMembers(proto) {
	const ctor = Reflect.getOwnPropertyDescriptor(proto, "constructor")?.value;
	if (typeof ctor !== "function" || ctor.prototype !== proto || !isNativeFunction(ctor)) return null;
	let members = WeakMapMethods.get(OTHER_REALM_MEMBERS, proto);
	if (members === undefined) {
		members = new Map();
		const receivers = MapMethods.get(OTHER_REALM_VIEW_RECEIVER_KEYS, String(ctor.name));
		for (let at = 0, keys = Reflect.ownKeys(proto); at < keys.length; at++) {
			const key = keys[at];
			const descriptor = Reflect.getOwnPropertyDescriptor(proto, key);
			MapMethods.set(members, key, descriptor);
			if (receivers !== undefined && SetMethods.has(receivers, key)) {
				const fn = "value" in descriptor ? descriptor.value : descriptor.get;
				if (typeof fn === "function") WeakSetMethods.add(OTHER_REALM_VIEW_RECEIVERS, fn);
			}
		}
		WeakMapMethods.set(OTHER_REALM_MEMBERS, proto, members);
	}
	return members;
}

/**
 * Whether the member another realm's prototype holds (see {@link otherRealmMembers}) is the realm's engine's own: a
 * native-code function, judged by the captured `Function.prototype.toString`, no Proxy and no bound function — the
 * same test the language's own statics are held to. Any other member is one a module put there, and runs with a view
 * as its receiver, never the object.
 * @param {PropertyDescriptor} descriptor - The member as the realm's prototype held it when it was first seen.
 * @returns {boolean} Whether it is the engine's.
 * @private
 */
function otherRealmMemberIsEngine(descriptor) {
	const fn = "value" in descriptor ? descriptor.value : descriptor.get;
	return typeof fn === "function" && isNativeFunction(fn);
}

/**
 * Whether the member `prop` a data object answers comes from the engine: the prototype in its chain that holds it is
 * one of {@link ENGINE_DATA_PROTOTYPES}, or another realm's built-in prototype holding it as the realm's language
 * defined it (see {@link otherRealmMembers}).
 * @param {object} value - The data object.
 * @param {PropertyKey} prop - The member's key.
 * @returns {boolean} Whether it is the engine's.
 * @private
 */
function isEngineMember(value, prop) {
	for (let proto = value; proto !== null; proto = Reflect.getPrototypeOf(proto)) {
		if (!hasOwn(proto, prop)) continue;
		// A member the language's prototype holds is the language's only if the language defined it there: one a module
		// added since is the module's code.
		if (SetMethods.has(ENGINE_DATA_PROTOTYPES, proto)) return MapMethods.has(WeakMapMethods.get(ENGINE_MEMBERS, proto), prop);
		// A member the object holds of its own is its own, as plain JS reads it.
		if (proto === value) return false;
		// Another realm's own prototype: its members are the engine's where the realm's language defined them, captured
		// when one is first read.
		const members = otherRealmMembers(proto);
		const descriptor = members === null ? undefined : MapMethods.get(members, prop);
		return descriptor !== undefined && otherRealmMemberIsEngine(descriptor);
	}
	return false;
}

/**
 * Whether the member `prop` a data object answers is one a module put on a prototype of the language's own after the
 * language defined its members there: the prototype in the object's chain that holds it is one of the language's, and
 * the member is not one it defined. A shared prototype belongs to every module, so a member any module puts there runs
 * for whoever calls it through a view — on the view, never on the object behind it — while the language's own members
 * (and one a module's own class defines on a prototype of its own) are the object's, as they are in plain JS.
 * @param {object} value - The data object.
 * @param {PropertyKey} prop - The member's key.
 * @returns {boolean} Whether the member was added to a shared prototype of the kind.
 * @internal
 *
 * @example
 * Map.prototype.extra = function {};
 * isEngineAddedMember(new Map(), "extra"); // true
 * isEngineAddedMember(new Map(), "get"); // false
 */
function isEngineAddedMember(value, prop) {
	for (let proto = value; proto !== null; proto = Reflect.getPrototypeOf(proto)) {
		if (!hasOwn(proto, prop)) continue;
		if (SetMethods.has(ENGINE_DATA_PROTOTYPES, proto)) return !MapMethods.has(WeakMapMethods.get(ENGINE_MEMBERS, proto), prop);
		// A member the object holds of its own is its own, as plain JS reads it.
		if (proto === value) return false;
		// One another realm's built-in prototype holds that is not the realm's engine's own (see isEngineMember): a
		// module's, before or after the realm was first seen — it runs on the view, as one on this realm's does.
		return otherRealmMembers(proto) !== null;
	}
	return false;
}

/**
 * The member `prop` an api node's value inherits from the engine (#630): `hasOwnProperty`, `__lookupGetter__`, `valueOf`
 * and the rest of `Object.prototype`, and `call`, `apply`, `bind` and the rest of `Function.prototype`. Such a member is
 * the value's own surface, not an api child, and runs on whatever it is called on, as it does on a plain value: a
 * composition layer's form of it, bound to the value under the layer, is unbound again, so a call through the node
 * reads, defines and calls through the node.
 * @param {object|Function} impl - The node's value.
 * @param {PropertyKey} prop - The member's key.
 * @param {*} value - What the value answered for `prop`.
 * @returns {{value: *}|null} The engine's member, or `null` when `prop` is the value's own or a member its own code
 *   defined (a class's method).
 * @private
 */
function inheritedEngineMember(impl, prop, value) {
	if (impl === null || (typeof impl !== "object" && typeof impl !== "function")) return null;
	if (hasOwn(impl, prop)) return null;
	const answered = layerMethodOriginal(value) ?? value;
	// A callable node's own answer for `valueOf` (see valueOfFor), read through a layer over that node.
	const original = WeakSetMethods.has(NODE_VALUE_OFS, answered) ? PrototypeFunctions.Object.valueOf : answered;
	// Recognised by identity rather than by walking the value's prototypes: a layer over another api node has none to
	// walk (a node reports none). Only `Object.prototype` and `Function.prototype` are meant: their methods work on any
	// receiver, where a `Map`'s or a `Date`'s need the value itself and stay bound to it.
	// An accessor (`__proto__`) is the engine's when its getter, run on the value, answers what the value did, and what
	// it answers is the engine's too: a prototype that is a class of the module's stays the module's code, behind the
	// node's checks like any other member holding it.
	const isEngines = ArrayMethods.some(INHERITED_HOLDERS, (holder) => {
		const descriptor = Reflect.getOwnPropertyDescriptor(holder, prop);
		if (!descriptor) return false;
		if ("value" in descriptor) return descriptor.value === original;
		return (
			typeof descriptor.get === "function" &&
			(original === null || ArrayMethods.includes(INHERITED_HOLDERS, original)) &&
			Reflect.apply(descriptor.get, impl, []) === original
		);
	});
	return isEngines ? { value: original } : null;
}

/** Every method {@link valueOfFor} made. @type {WeakSet<Function>} @private */
const NODE_VALUE_OFS = new WeakSet();

/** The engine's prototypes every api node's value inherits from. @type {ReadonlyArray<object>} @private */
const INHERITED_HOLDERS = Objects.freeze([Objects.prototype, Functions.prototype]);

/** Methods every object has that only read it. @type {ReadonlySet<string|symbol>} @private */
const COMMON_READERS = setFrom([
	"hasOwnProperty",
	"isPrototypeOf",
	"propertyIsEnumerable",
	"toString",
	"toLocaleString",
	"valueOf",
	"__lookupGetter__",
	"__lookupSetter__"
]);

/**
 * Whether `value` is a built-in data object, decided once per value: what a value is does not change, and every read
 * of a node holding one asks.
 * @param {*} value - The value a node holds.
 * @returns {boolean} Whether it is one.
 * @private
 */
function holdsDataKind(value) {
	if (value === null || typeof value !== "object") return false;
	let isData = WeakMapMethods.get(SELF_DATA_VALUES, value);
	if (isData === undefined) {
		isData = dataKind(value) !== null;
		WeakMapMethods.set(SELF_DATA_VALUES, value, isData);
	}
	return isData;
}

/**
 * The member a node of a built-in data object (a file's default export that is a `Map`, a `Set`, a `Date`, …) answers
 * from the object, as the object does: the node fronts the value as data, so a member its kind defines (`get`, `size`,
 * `entries`, `Symbol.iterator`, a date's `getTime`) is the object's, read on it and, for a method, run on it, never an
 * api child with a path of its own. What `Object.prototype` holds keeps the node's answers (see
 * inheritedEngineMember), and so do `constructor` and `then`. A reader through `self` that may not change the
 * object gets the view's member instead ({@link selfDataMember}).
 * @param {UnifiedWrapper} wrapper - The node's wrapper.
 * @param {PropertyKey} prop - The member read.
 * @returns {*} The member, or {@link NODE_MEMBER} when the node answers it another way.
 * @private
 *
 * @example
 * // single/dmap.mjs: export default new Map([["one", { n: 1 }]]);
 * [...api.single.dmap]; // [["one", { n: 1 }]]
 * api.single.dmap.get("one"); // { n: 1 }, run on the map: `single.dmap.get` is no api path
 */
function frontedDataMember(wrapper, prop, access = null) {
	if (prop === "then" || prop === "constructor") return NODE_MEMBER;
	const impl = wrapper.____slothletInternal.impl;
	if (!holdsDataKind(impl)) return NODE_MEMBER;
	let holder = impl;
	while (holder !== null && !hasOwn(holder, prop)) holder = Reflect.getPrototypeOf(holder);
	if (holder === null || holder === impl || holder === Objects.prototype || !isEngineMember(impl, prop)) return NODE_MEMBER;
	const member = engineMemberValue(impl, prop);
	if (typeof member !== "function") return member;
	// The reader held to a write decision at the node's path gets the view's member, which `self` gives the same node
	// (selfDataMember): it runs the object's own member through the view's gates, so what it changes is decided when it
	// is made. A reader that may write the path, and the host, get it as on next, on the object itself (#2367).
	const handed = dataNodeHandout(wrapper, null, access);
	if (handed !== impl) return Reflect.get(handed, prop, handed);
	let byObject = WeakMapMethods.get(SELF_DATA_METHODS, impl);
	if (!byObject) {
		byObject = new Map();
		WeakMapMethods.set(SELF_DATA_METHODS, impl, byObject);
	}
	let method = MapMethods.get(byObject, prop);
	if (method?.fn !== member || method.wrapper !== wrapper) {
		// A method running on the object can change it: while a run is open, the node and the object are saved first, as
		// before any other change to the node (see snapshotBarrier).
		const call = (...args) => {
			if (anyRunOpen()) snapshotBarrier(wrapper);
			return Reflect.apply(member, impl, args);
		};
		method = { fn: member, wrapper, call };
		MapMethods.set(byObject, prop, method);
	}
	return method.call;
}

/**
 * Whether each value a node holds is a built-in data object ({@link selfDataMember}), decided once per value.
 * @type {WeakMap<object, boolean>}
 * @private
 */
const SELF_DATA_VALUES = new WeakMap();

/**
 * The methods {@link frontedDataMember} made to run on a data object itself, per object and key.
 * @type {WeakMap<object, Map<string|symbol, {fn: Function, wrapper: object, call: Function}>>}
 * @private
 */
const SELF_DATA_METHODS = new WeakMap();

/**
 * The privacy of a member an instance of a module's class inherits (`instance._data`, `instance._method()`): a private
 * member a prototype holds is the module's whichever route reaches it, so an instance another module holds reads it as
 * the prototype's handle does, decided for the code reading ({@link selfMemberView}). Found by descriptors along
 * the value's own chain, so nothing of the module's runs. A member the value holds of its own is not decided here.
 * @param {object|null} slothlet - The instance.
 * @param {object|Function} value - The value read, as the module holds it.
 * @param {string|symbol} prop - The member.
 * @returns {object|null} The handle's record that decides it, or null when nothing does.
 * @private
 */
function inheritedPrivate(slothlet, value, prop) {
	if (typeof prop !== "string" || StringMethods.charCodeAt(prop, 0) !== 95 || !slothlet?.handlers?.permissionManager?.isEnabled?.())
		return null;
	if (value === null || (typeof value !== "object" && typeof value !== "function") || util.types.isProxy(value) || hasOwn(value, prop))
		return null;
	for (let holder = Reflect.getPrototypeOf(value), depth = 0; holder !== null && depth < 64; depth++) {
		if (util.types.isProxy(holder) || WeakSetMethods.has(INTRINSICS, engineOf(holder)) || isSharedValue(holder)) return null;
		if (hasOwn(holder, prop)) {
			const record = WeakMapMethods.get(SELF_MEMBER_VIEWS, prototypeHandleOf(slothlet, holder));
			return record?.reader === PROTOTYPE_HANDLE_READER && record.refusePrivate ? record : null;
		}
		holder = Reflect.getPrototypeOf(holder);
	}
	return null;
}

/**
 * Values {@link holdsMember} found holding a function, per function.
 * @type {WeakMap<Function, WeakSet<object>>}
 * @private
 */
const MEMBER_HOLDERS = new WeakMap();

/**
 * Whether a value read off the api is a node of it as a reader is handed one: a wrapper's proxy, a view `self` handed out
 * of one, or a lazy node's stand-in. A full-isolation run's `self` hands these out as its own views, so a change made
 * under them stays in the run; anything else (data, a built-in object, a function a node holds) is handed out as read.
 * @param {*} value - The value.
 * @returns {boolean} True for a node.
 * @internal
 */
function isApiNode(value) {
	if (value === null || (typeof value !== "object" && typeof value !== "function")) return false;
	if (WeakMapMethods.has(SELF_VIEW_NODES, value)) return true;
	if (WeakMapMethods.has(capturedViewChildren, value)) return true;
	return resolveWrapper(value) !== null;
}

/**
 * Where a run reads a member a node inherits (one its value does not hold itself), as of the run's start: along the
 * prototype the node held then, each prototype of a module's own read as it was then (a class's prototype, an object
 * made with `Object.create()`; see `helpers/run-snapshot`), to the language's own prototype the chain ends on. The
 * member is read from `from` (the version of the prototype holding it, or that end), with the run's view as the
 * receiver. `same` tells whether the node answers the same now (its value holds no member by that key, and its chain
 * answers as it did), `found` whether a prototype holds the member, and `ownNow` whether the node's value holds the
 * member itself now — the lookup the caller would otherwise ask again.
 * Undefined for a member the node's value holds itself, and for a chain the snapshot cannot follow.
 * @param {*} node - The node, as the run's view reads through it.
 * @param {{prototype?: (object|null|symbol)}|null} version - The node's saved version, if any.
 * @param {object} snap - The run's snapshot.
 * @param {PropertyKey} prop - The member.
 * @param {boolean} inherited - Whether the node is known not to have held the member itself at the start (its version
 *   holds none); otherwise its value is asked.
 * @returns {{from: (object|null), found: boolean, same: boolean, ownNow: boolean}|undefined} Where to read it.
 * @internal
 */
function inheritedAtStart(node, version, snap, prop, inherited) {
	if (snap === null || snap === undefined || snap.closed || isFrameworkReservedKey(prop)) return undefined;
	const wrapper = nodeWrapperOf(node);
	if (wrapper === null) return undefined;
	// A node fronting a module's own object holds what the object holds itself; what the node took on from its
	// prototype (a method read through it) is still the prototype's.
	const object = moduleObjectOf(wrapper);
	const ownNow = object !== null ? hasOwn(object, prop) : holdsOwnMember(node, prop);
	if (!inherited && ownNow) return undefined;
	const held = wrapper.___startPrototypes(version);
	if (held === undefined) return undefined;
	const atStart = inheritedLookup(held.start, prop, (proto) => rawContent(snap, proto));
	if (atStart === undefined) return undefined;
	return {
		from: atStart.from,
		found: atStart.described !== undefined,
		same: !ownNow && sameLookup(atStart, inheritedLookup(held.now, prop, null)),
		ownNow
	};
}

/**
 * Look a member up along a prototype chain of a module's own, to the language's own prototype it ends on: where it is
 * found (a node or Proxy in the chain answers for itself, and ends it).
 * @param {object|null} proto - The first prototype.
 * @param {PropertyKey} prop - The member.
 * @param {function(object): object|null} contentOf - The content each prototype is read as (null: as it is).
 * @returns {{from: (object|null), described: (object|undefined)}|undefined} Where it is read and its descriptor there,
 *   or undefined for a chain the lookup can't follow.
 * @private
 */
function inheritedLookup(proto, prop, contentOf) {
	for (let depth = 0; depth < 1000; depth++) {
		if (proto === null || isLanguagePrototype(proto) || resolveWrapper(proto) !== null) return { from: proto, described: undefined };
		const content = contentOf === null ? proto : contentOf(proto);
		const described = Reflect.getOwnPropertyDescriptor(content, prop);
		if (described !== undefined) return { from: content, described };
		proto = Reflect.getPrototypeOf(content);
	}
	return undefined;
}

/**
 * Whether a node holds `prop` as a member of its own now (as its own store or its value holds it), read by
 * descriptors only: a member a run's snapshot does not hold, which the node holds now, was added after the run started.
 * @param {*} node - The node, as the run's view reads through it.
 * @param {PropertyKey} prop - The member.
 * @returns {boolean} True when it does.
 * @internal
 */
function holdsOwnMember(node, prop) {
	const wrapper = nodeWrapperOf(node);
	if (wrapper === null || isFrameworkReservedKey(prop)) return false;
	if (hasOwn(wrapper, prop)) return true;
	const impl = wrapper.____slothletInternal.impl;
	if (impl === null || (typeof impl !== "object" && typeof impl !== "function") || (util.types.isProxy(impl) && !isCompositionLayer(impl)))
		return false;
	return hasOwn(layerUnderlying(impl), prop);
}

/**
 * The kind a value has once loaded (#D-4): `"namespace"` when it has members of its own, `"function"` for a callable
 * with none, `"data"` for anything else.
 * @param {*} value - The value.
 * @returns {"function"|"data"|"namespace"} Its kind.
 * @private
 * @example
 * valueKind(() => 1); // "function"
 */
function valueKind(value) {
	if (value !== null && typeof value === "object" && !Arrays.isArray(value) && !isTerminalData(value)) {
		return Objects.keys(value).length > 0 ? "namespace" : "data";
	}
	return typeof value === "function" ? "function" : "data";
}

/**
 * Classify a resolved property value as terminal data.
 *
 * A value is terminal data unless it is a plain object / array / function that getTrap
 * turns into a child namespace/callable wrapper. Primitives (and null) satisfy
 * `v !== Object(v)`; the named built-ins carry internal slots and are returned to callers
 * as-is. Child UnifiedWrapper proxies are objects that match none of these checks, so they
 * are correctly left ungated (traversal stays free).
 *
 * @param {*} value - Value to classify.
 * @returns {boolean} True when the value is a terminal data value.
 * @private
 */
function isTerminalData(value) {
	if (value !== NativeObject(value)) return true;
	if (isSlothletValue(value)) return false;
	return dataKind(value) !== null || isErrorValue(value);
}

/**
 * Whether a member is a module-private function (#260): a `_`/`__`-named member of a node whose value is a function, or
 * a node standing for one. Its read is decided by module privacy as a private value's is, so another module is refused
 * the node, and with it the function's source text and the members it carries, not only the call. A folder named that
 * way holding no function of its own is a public mount and stays traversable.
 * @param {object} wrapper - The node holding the member.
 * @param {string|symbol} prop - The member's key.
 * @param {*} value - The member's value, or the node standing for it.
 * @returns {boolean} True for a module-private function member.
 * @private
 *
 * @example
 * // tool.mjs: export function _secret() {}
 * isPrivateFunctionMember(toolWrapper, "_secret", toolWrapper._secret); // true
 * isPrivateFunctionMember(toolWrapper, "__proto__", Function.prototype); // false: the engine's, not the module's
 */
function isPrivateFunctionMember(wrapper, prop, value) {
	if (typeof prop !== "string" || typeof value !== "function") return false;
	if (!wrapper.____slothlet.handlers.permissionManager.isPrivateTarget?.(memberPathOf(wrapper, prop))) return false;
	// A name the engine gives every object or function (`__proto__`, `__lookupGetter__`, …) is the language's, not one the
	// module made private: it is private only where the node holds a member of that name of its own.
	if (!hasOwnMember(wrapper, prop) && ArrayMethods.some(INHERITED_HOLDERS, (holder) => hasOwn(holder, prop))) return false;
	return functionOf(unwrapLeafValue(value)) !== null;
}

/**
 * The nodes made for what the getters of a node answered (#1469), by the node, then the member, then the object or
 * function the getter answered: the same answer read at the same member is the same node every time.
 * @type {WeakMap<object, Map<string, WeakMap<object, object|null>>>}
 * @private
 */
const ANSWER_NODES = new WeakMap();

/**
 * The last node made for what each getter of a node answered (#1469), with the getter it was made for, by the node and
 * the member: what {@link isDataMemberAt} decides a path that holds an accessor by, while the node holds that getter.
 * @type {WeakMap<object, Map<string, {getter: Function, node: object}>>}
 * @private
 */
const ANSWER_RECORDS = new WeakMap();

/**
 * The getter a member of a node answers through: the one the wrapper adopted (its own descriptor holds it), or one its
 * impl holds or inherits that adoption did not put on the wrapper. Found by descriptors alone, so no code of the
 * module's runs to find it (#597). A member a module's own Proxy answers has none: the Proxy answers it.
 * @param {object} wrapper - The node's wrapper.
 * @param {string|symbol} prop - The member's key.
 * @returns {Function|null} The getter, or null when the member answers through none.
 * @private
 */
function accessorGetterOf(wrapper, prop) {
	const own = Reflect.getOwnPropertyDescriptor(wrapper, prop);
	if (own && typeof own.get === "function") return own.get;
	if (typeof wrapper.___implAccessor !== "function") return null;
	const accessor = wrapper.___implAccessor(prop);
	return typeof accessor?.descriptor?.get === "function" ? accessor.descriptor.get : null;
}

/**
 * The node standing for an object or function a getter of a node answered (#1469): what the same value stored at the
 * getter's path would be, a node at that path, so every read, call, write and listing through it is decided by the
 * machinery that decides a data member's, for the module that read it. It is made live over the value (a change made
 * through it is a change to the object the getter answers, which the getter's next read answers), emits no event and
 * registers no owner: the member is the getter's module's as the getter is.
 * @param {object} wrapper - The wrapper of the node the getter belongs to.
 * @param {string} prop - The member the getter answered.
 * @param {object|Function} raw - What the getter answered.
 * @returns {object|null} The node, or null for a value no node stands for (a built-in data object, an error).
 * @private
 *
 * @example
 * // ns.mjs: export default { d: { s: "value" }, get n() { return held; } }
 * answerNode(nsWrapper, "n", held); // a node at ns.n over held, as nsWrapper's child at ns.d is over its object
 */
function answerNode(wrapper, prop, raw) {
	const node = heldAnswerNode(wrapper, prop, raw);
	if (node !== null) noteAnswerNode(wrapper, prop, node);
	return node;
}

/**
 * The node standing for an object or function at a member of a node (see {@link answerNode}), made once per node, member
 * and object, without recording it as what the member answers now: a node kept from before the member moved on to
 * another object finds the node standing for its own object here (see {@link ownObjectNode}).
 * @param {object} wrapper - The wrapper of the node the member belongs to.
 * @param {string} prop - The member.
 * @param {object|Function} raw - The object or function.
 * @returns {object|null} The node, or null for a value no node stands for.
 * @private
 */
function heldAnswerNode(wrapper, prop, raw) {
	let byMember = WeakMapMethods.get(ANSWER_NODES, wrapper);
	if (byMember === undefined) {
		byMember = new Map();
		WeakMapMethods.set(ANSWER_NODES, wrapper, byMember);
	}
	let byValue = MapMethods.get(byMember, prop);
	if (byValue === undefined) {
		byValue = new WeakMap();
		MapMethods.set(byMember, prop, byValue);
	}
	let node = WeakMapMethods.get(byValue, raw);
	if (node === undefined) {
		const slothlet = wrapper.____slothlet;
		// A node standing for what a getter answered is no new member: it emits no event and registers no owner. It is not
		// indexed at its file, nor is any node made below it: a getter that answers a new object on each read makes a node on
		// each read, and the index's reference to each would hold every one of them until the code reading them returns.
		// Code running from the file is the module's, found through the nodes its build indexed.
		slothlet.____quietBuild = (slothlet.____quietBuild ?? 0) + 1;
		slothlet.____unindexedBuild = (slothlet.____unindexedBuild ?? 0) + 1;
		try {
			// A wrap-on-set subtree stays lazy below the answer as below any other member (#329).
			node = wrapper.___createChildWrapper(prop, raw, null, wrapper.____slothletInternal.deferChildAdopt);
		} finally {
			slothlet.____quietBuild -= 1;
			slothlet.____unindexedBuild -= 1;
		}
		if (node === undefined || node === null || resolveWrapper(node) === null) node = null;
		else {
			const held = resolveWrapper(node);
			// The member it stands at, for a read made through it once the member holds another object (see ownObjectSite).
			held.____slothletInternal.answerOf = prop;
			adoptAnswerMembers(held, raw);
		}
		WeakMapMethods.set(byValue, raw, node);
	}
	return node;
}

/**
 * Where a node stands for its own object, when a read made through it in a tree other than its own must find that object
 * rather than whatever the node's path holds there (#1469): a node made for what a getter answered, any node below one,
 * and a data member's node whose object the module has since replaced in its export. Plain JavaScript reads the object a
 * reference holds, whatever the property it was read from holds now. Decided from descriptions alone: no getter runs.
 * @param {object} wrapper - The node's wrapper.
 * @returns {{parent: object, prop: string, raw: object|Function}|null} The node above it, the member it stands at and
 *   its object, or null for a node that answers for its path (one a reload re-pointed, one removed, an element that
 *   follows its position, one whose object its path still holds).
 * @private
 */
function ownObjectSite(wrapper) {
	const internal = wrapper.____slothletInternal;
	if (internal.repointed === true || internal.invalid === true || internal.removed === true || internal.followsPosition === true)
		return null;
	const raw = internal.sourceValue !== undefined ? internal.sourceValue : internal.impl;
	if (raw === null || (typeof raw !== "object" && typeof raw !== "function")) return null;
	const path = internal.apiPath;
	if (typeof path !== "string" || !StringMethods.includes(path, ".")) return null;
	const segments = splitText(path, ".");
	const prop = segments[segments.length - 1];
	if (internal.unindexed === true) {
		const parent = internal.parentNode;
		return parent === undefined || parent === null ? null : { parent, prop, raw };
	}
	// A data member's node: its object is still what the module's object holds at the member, or it is no longer.
	const parent = nodeAtPath(wrapper.____slothlet, ArrayMethods.join(copyList(segments, 0, -1), "."));
	if (parent === null || parent === wrapper) return null;
	const impl = parent.____slothletInternal.impl;
	const holder =
		moduleObjectOf(parent) ??
		(impl !== null && typeof impl === "object" && !util.types.isProxy(impl) && !isTerminalData(impl) ? impl : null);
	if (holder === null) return null;
	const held = Reflect.getOwnPropertyDescriptor(holder, prop);
	if (held === undefined || !("value" in held) || held.value === raw) return null;
	return { parent, prop, raw };
}

/**
 * The node standing for an object at a member of a node, for a node kept from before the member moved on to another
 * object (see {@link ownObjectSite}): the node the member holds when it still holds that object, or the node made for the
 * object there (see {@link heldAnswerNode}), never recorded as what the member answers. No getter runs.
 * @param {object} parent - The wrapper of the node the member belongs to, in the tree reading it.
 * @param {string} prop - The member.
 * @param {object|Function} raw - The object.
 * @returns {object|null} The node, or null for a value no node stands for.
 * @private
 */
function ownObjectNode(parent, prop, raw) {
	const held = Reflect.getOwnPropertyDescriptor(parent, prop);
	if (held !== undefined && "value" in held) {
		const child = resolveWrapper(held.value);
		if (child !== null) {
			const childInternal = child.____slothletInternal;
			if ((childInternal.sourceValue !== undefined ? childInternal.sourceValue : childInternal.impl) === raw) return held.value;
		}
	}
	return heldAnswerNode(parent, prop, raw);
}

/**
 * Give the node made for a getter's answer a node for each object or function member the answer holds of its own, as a
 * data member's node holds them once it is built: an instance of a class has its members made when they are first read,
 * so the node made for a getter's answer would list and decide them as members no node stands for yet. Each is made as
 * its first read makes it, from the description alone, so no code of the module's runs.
 * @param {object} held - The node's wrapper.
 * @param {object|Function} raw - What the getter answered.
 * @returns {void}
 * @private
 */
function adoptAnswerMembers(held, raw) {
	if (util.types.isProxy(raw) || !isClassInstance(raw)) return;
	for (let index = 0, keys = Reflect.ownKeys(raw); index < keys.length; index++) {
		const key = keys[index];
		if (typeof key !== "string" || hasOwn(held, key)) continue;
		const described = Reflect.getOwnPropertyDescriptor(raw, key);
		if (described === undefined || !("value" in described) || !described.enumerable) continue;
		const value = described.value;
		if (value === null || (typeof value !== "object" && typeof value !== "function") || isTerminalData(value) || util.types.isProxy(value))
			continue;
		const child = held.___createChildWrapper(key, value, null, held.____slothletInternal.deferChildAdopt);
		if (child === null || child === undefined || resolveWrapper(child) === null) continue;
		Reflect.defineProperty(held, key, { __proto__: null, value: child, writable: false, enumerable: true, configurable: true });
	}
}

/**
 * Record the node made for what a getter of a node answered (see {@link ANSWER_RECORDS}), with the getter it answered
 * through: wherever the node was made, the path below the getter is then decided by it (see {@link isAnswerDataMemberAt}).
 * @param {object} wrapper - The wrapper of the node the getter belongs to.
 * @param {string|symbol} prop - The member the getter answered.
 * @param {object} node - The node made for the answer.
 * @returns {void}
 * @private
 */
function noteAnswerNode(wrapper, prop, node) {
	const getter = accessorGetterOf(wrapper, prop);
	const held = resolveWrapper(node);
	if (getter === null || held === null) return;
	// What the getter answered is recorded (#1606): decisions made about the unread getters of the module it belongs
	// to hold no more, and the next one is made again from the getters as they now stand. The node keeps the
	// module's ownership generation it was noted in: a reload keeps the node and replaces the code, and the answer
	// the getter holds now is another's (see recordWithoutStanding).
	const permissionManager = wrapper.____slothlet?.handlers?.permissionManager;
	if (permissionManager?.unreadModuleGeneration !== undefined && typeof wrapper.____slothletInternal?.moduleID === "string")
		held.____slothletInternal.unreadGeneration = permissionManager.unreadModuleGeneration(wrapper.____slothletInternal.moduleID);
	wrapper.____slothlet?.handlers?.permissionManager?.unreadGettersAnswered?.(wrapper.____slothletInternal?.moduleID);
	let records = WeakMapMethods.get(ANSWER_RECORDS, wrapper);
	if (records === undefined) {
		records = new Map();
		WeakMapMethods.set(ANSWER_RECORDS, wrapper, records);
	}
	MapMethods.set(records, prop, { getter, node: held });
}

/**
 * Forget the node recorded for what a getter of a node last answered (see {@link noteAnswerNode}): the getter answered
 * something no node stands for (a primitive, a built-in data object, an error), so the path below it holds no object of
 * the module's data any more, as the same value stored as data would hold none.
 * @param {object} wrapper - The wrapper of the node the getter belongs to.
 * @param {string|symbol} prop - The member the getter answered.
 * @returns {void}
 * @private
 */
function forgetAnswerNode(wrapper, prop) {
	const records = WeakMapMethods.get(ANSWER_RECORDS, wrapper);
	if (records !== undefined) MapMethods.delete(records, prop);
}

/**
 * Whether the member at a path is an object member of a module's data by what a getter on the way to it last answered
 * (#1469): the path is walked as {@link nodeAtPath} walks it, and a member held as an accessor is passed through the node
 * made for its getter's last answer (see {@link answerNode}), so the node found is the one standing at the path below
 * the getter, as a data member's node stands below its own. Decided from the live members: once a node on the way holds
 * another getter there, or none (a reload, a removal, a node standing at the path), the answer no longer decides it.
 * @param {object} slothlet - The instance.
 * @param {string[]} segments - The path's segments.
 * @returns {boolean} Whether it is.
 * @private
 */
function isAnswerDataMemberAt(slothlet, segments) {
	let current = nodeAtPath(slothlet, segments[0]);
	let passed = false;
	for (let index = 1; index < segments.length && current !== null; index++) {
		const prop = segments[index];
		const described = Reflect.getOwnPropertyDescriptor(current, prop);
		if (described !== undefined && "value" in described) {
			current = resolveWrapper(described.value);
			continue;
		}
		const record = MapMethods.get(WeakMapMethods.get(ANSWER_RECORDS, current) ?? NO_ANSWER_RECORDS, prop);
		if (record !== undefined && record.getter === accessorGetterOf(current, prop)) {
			current = record.node;
			passed = true;
			continue;
		}
		// The last member, below a getter's answer, that its node has made no node for yet (an instance's members are made
		// when read) is decided by what the object holds there, by its description: no code of the module's runs.
		if (!passed || described !== undefined || index !== segments.length - 1) return false;
		const impl = current.____slothletInternal.impl;
		if (impl === null || (typeof impl !== "object" && typeof impl !== "function") || util.types.isProxy(impl)) return false;
		const held = Reflect.getOwnPropertyDescriptor(impl, prop);
		return held !== undefined && "value" in held && held.value !== null && typeof held.value === "object" && !isTerminalData(held.value);
	}
	if (!passed || current === null) return false;
	// Below a getter's answer every object is a member of an object the module answered, as a data member's are of the
	// object it exports: what the node holds decides it, as it does for a data member's node.
	const internal = current.____slothletInternal;
	return !internal.isCallable && internal.impl !== null && typeof internal.impl === "object" && !isTerminalData(internal.impl);
}

/** The empty table {@link isAnswerDataMemberAt} reads for a node no getter of which answered a node. @type {Map<string, object>} @private */
const NO_ANSWER_RECORDS = new Map();

/**
 * The nodes standing for what the getters of a node last answered (see {@link noteAnswerNode}), with every node made
 * below them and for what their own getters last answered: the nodes no file index holds (see answerNode), for a run's
 * checkpoint of the node's file to save with the nodes the file's build made.
 * @param {object} wrapper - The node's wrapper.
 * @param {Set<object>} [found=new Set()] - The nodes found so far, added to: each is listed once, however many of the nodes
 *   asked about lead to it.
 * @returns {Set<object>} Their wrappers.
 * @private
 */
function answerNodesBelow(wrapper, found = new Set()) {
	// Walked with a list of the nodes still to visit, so a long chain of answers runs in a loop, not a call per node.
	const pending = [wrapper];
	while (pending.length !== 0) {
		const current = ArrayMethods.pop(pending);
		const records = WeakMapMethods.get(ANSWER_RECORDS, current);
		if (records !== undefined) {
			for (let index = 0, entries = mapEntriesToArray(records); index < entries.length; index++) {
				const node = entries[index][1].node;
				if (SetMethods.has(found, node)) continue;
				SetMethods.add(found, node);
				listPush(pending, node);
			}
		}
		if (current.____slothletInternal.unindexed !== true) continue;
		for (let index = 0, keys = Reflect.ownKeys(current); index < keys.length; index++) {
			const described = Reflect.getOwnPropertyDescriptor(current, keys[index]);
			const child = described !== undefined && "value" in described ? resolveWrapper(described.value) : null;
			if (child === null || child.____slothletInternal.unindexed !== true || SetMethods.has(found, child)) continue;
			SetMethods.add(found, child);
			listPush(pending, child);
		}
	}
	return found;
}

/**
 * Whether the path is an object member of a module's data: the node standing there is one (see {@link isDataMemberNode}),
 * or it lies beneath an object the host assigned to the api after it was built, whatever flags its own construction
 * left on it, or no node stands there yet (a member of assigned data is built when it is first read).
 * @param {object} slothlet - The instance.
 * @param {string} apiPath - The path.
 * @param {object|null} [readOn] - The node the read is made on, when the run stored it under the path.
 * @returns {boolean} Whether it is.
 * @private
 */
function isDataMemberAt(slothlet, apiPath, readOn = null) {
	// The node the read is made on only adds to what the instance's api answers: the instance holds no node for an object a
	// run stored (#1807), and where this node does not say the path is data the instance decides as it does for any read.
	// What the instance's api does hold a member for, it decides itself, as it does for any read without the node (#1807).
	if (readOn !== null && !holdsMemberAt(slothlet, apiPath)) {
		const at = String(readOn.____slothletInternal.apiPath ?? "");
		if (at !== "") {
			if (apiPath === at) {
				if (isDataMemberNode(readOn)) return true;
			} else if (StringMethods.startsWith(apiPath, `${at}.`)) {
				if (isDataMemberBelow(readOn, StringMethods.slice(apiPath, at.length + 1))) return true;
			} else if (StringMethods.startsWith(at, `${apiPath}.`) && nodeAtPath(slothlet, apiPath) === null && holdsAssignedData(readOn)) {
				// A path above the node is inside the object it holds, unless the run stored something else there (a function).
				const segments = splitText(apiPath, ".");
				const stored = runStoredAt(slothlet, segments);
				// Where the run holds nothing there either, only the data the node lies in says what was there: an exact path of
				// a folder or of a file never covers what is beneath it.
				if (stored === undefined) {
					if (splitText(at, ".").length - segments.length <= (readOn.____slothletInternal.dataDepth ?? 0)) return true;
				} else if (stored.value !== null && typeof stored.value === "object") return true;
			}
		}
	}
	const node = nodeAtPath(slothlet, apiPath);
	if (isDataMemberNode(node)) return true;
	// An object a getter answers at the path is the data a node there would hold (#1469).
	if (node === null && isAnswerDataMemberAt(slothlet, splitText(String(apiPath), "."))) return true;
	if (node !== null) {
		const held = node.____slothletInternal;
		if (held.isCallable || held.impl === null || typeof held.impl !== "object" || isTerminalData(held.impl)) return false;
	}
	const segments = splitText(String(apiPath), ".");
	for (let length = segments.length - 1; length >= 1; length--) {
		const above = nodeAtPath(slothlet, ArrayMethods.join(copyList(segments, 0, length), "."));
		if (above !== null && holdsAssignedData(above)) return true;
	}
	return false;
}

/**
 * Whether the member a node's value holds at `rest` is an object member of data: an object or array with no framework
 * wrapper of its own. Each member is looked up with `dataMemberOf`: an accessor of the object's own gives nothing without
 * running, but a member the object does not hold itself is read through it, so an accessor it inherits can run.
 * @param {object} readOn - The node whose value holds the member.
 * @param {string} rest - The dotted path below the node.
 * @returns {boolean} Whether it is.
 * @private
 */
function isDataMemberBelow(readOn, rest) {
	let value = readOn.____slothletInternal.impl;
	const names = splitText(rest, ".");
	for (let index = 0; index < names.length; index++) {
		if (value === null || (typeof value !== "object" && typeof value !== "function")) return false;
		value = dataMemberOf(value, names[index]);
	}
	return value !== null && typeof value === "object" && !isTerminalData(value);
}

/**
 * The enforcement options of a read of data, per instance: they ask the permission manager for the read (the rules
 * whose level covers it), and tell it which paths above the target are object members of a module's data, so a deny
 * naming one of them exactly covers what it holds.
 * @type {WeakMap<object, {operation: "read", dataMember: function(string): boolean}>}
 * @private
 */
const DATA_READ_OPTIONS = new WeakMap();

/**
 * The enforcement options of a read of data for an instance (see {@link DATA_READ_OPTIONS}). A read made on a node that
 * may answer for the paths around it gets options of its own, made for that read.
 * @param {object} slothlet - The instance.
 * @param {object|null} [readOn] - The node the read is made on.
 * @returns {{operation: "read", dataMember: function(string): boolean}} The options.
 * @private
 */
function dataReadOptions(slothlet, readOn = null, heldData = null) {
	if (readOn !== null)
		return {
			operation: "read",
			dataMember: (apiPath) => isDataMemberAt(slothlet, apiPath, readOn) || (heldData !== null && heldData(apiPath))
		};
	let options = WeakMapMethods.get(DATA_READ_OPTIONS, slothlet);
	if (options === undefined) {
		options = Objects.freeze({ operation: "read", dataMember: (apiPath) => isDataMemberAt(slothlet, apiPath) });
		WeakMapMethods.set(DATA_READ_OPTIONS, slothlet, options);
	}
	return options;
}

/**
 * Whether each node holds an object member of a module's data, by the value it held when asked.
 * @type {WeakMap<object, {impl: *, member: boolean}>}
 * @private
 */
const DATA_MEMBER_NODES = new WeakMap();

/**
 * Objects written to an api node after the api was built (an assignment or definition outside a build), which are data
 * whoever wrote them (#826): a node a module's file never exported holds them as it holds a module's data.
 * @type {WeakSet<object>}
 * @private
 */
const ASSIGNED_DATA = new WeakSet();

/**
 * Whether a node holds data written to the api after it was built, or data such a value holds (see
 * {@link ASSIGNED_DATA}).
 * @param {object} wrapper - The node's wrapper.
 * @returns {boolean} True when it does.
 * @private
 */
function holdsAssignedData(wrapper) {
	const internal = wrapper.____slothletInternal;
	return (
		internal.userAssigned === true ||
		internal.assignedData === true ||
		WeakSetMethods.has(ASSIGNED_DATA, internal.impl) ||
		(internal.sourceValue !== undefined && WeakSetMethods.has(ASSIGNED_DATA, internal.sourceValue))
	);
}

/**
 * How many objects of data stand one below another down to a node, itself included, so how far above its members a path
 * is still inside data: kept on each node of assigned data as it is made, for when those paths hold nothing any more.
 * @param {object} wrapper - The node's wrapper.
 * @returns {number} The count; 0 for a folder's, a file's or a function's own node — a function is no level of data,
 *   assigned or not, so the member of a function the host assigned lies under no level of data and an exact deny on the
 *   function's path covers it no more after the function is gone than while it stands (#1807).
 * @private
 */
function dataLevels(wrapper) {
	const internal = wrapper.____slothletInternal;
	if (!isDataMemberNode(wrapper)) return 0;
	if (holdsAssignedData(wrapper)) return (internal.dataDepth ?? 0) + 1;
	// An exported object carries the kept coverage for itself alone. The levels of its export chain above it are the
	// module's own data: while the file stands, an exact deny on one of their paths covers what is beneath it, and
	// once the file is gone the deny stops covering through them entirely — a file's or a folder's path covers nothing
	// beneath it after a delete, whatever the export chain held (#1807). So a member of an export counts one level —
	// its own — however deep the export's chain stands below the file, and the same one rule answers a default
	// export, a file whose export has the file's own name, and a file's module below the api root.
	return 1;
}

/**
 * Whether a node stands for an object member of a module's data: a plain object or array a file exports by name, or
 * one such a value holds, or one a file's default export holds, and an object assigned to a node after the api was
 * built, or one such an object holds (#826). A folder, a file's own node (its default export included), a function and
 * a built-in data value are not. A rule naming such a member's
 * path exactly is about the member, so it covers what the member holds, as reading the member itself is traversal.
 * Decided once per value the node holds.
 * @param {object|null} wrapper - The node's wrapper, or null when no node is there.
 * @returns {boolean} Whether it is one.
 * @private
 *
 * @example
 * // owner.mjs: export const config = { nested: { a: 1 } };
 * isDataMemberNode(nodeOf("owner.config.nested")); // true
 * isDataMemberNode(nodeOf("owner")); // false
 */
function isDataMemberNode(wrapper) {
	if (wrapper === null) return false;
	const internal = wrapper.____slothletInternal;
	const impl = internal.impl;
	const known = WeakMapMethods.get(DATA_MEMBER_NODES, wrapper);
	if (known !== undefined && known.impl === impl) return known.member;
	const exportPath = internal.exportPath;
	const member =
		!internal.isCallable &&
		impl !== null &&
		typeof impl === "object" &&
		!isTerminalData(impl) &&
		((Arrays.isArray(exportPath) && exportPath.length > (exportPath[0] === "default" ? 1 : 0)) || holdsAssignedData(wrapper));
	WeakMapMethods.set(DATA_MEMBER_NODES, wrapper, { impl, member });
	return member;
}

/**
 * Whether the value a node holds answers `name` or `length` itself, through its prototype chain, as an error answers
 * `name` from its class: the node then answers it as a member, as the value does (`api.m.failure.name` is
 * `"RangeError"`), instead of with its own answer (its last api-path segment, and `0`). Only a value that is not a
 * function: a function node keeps its own answers. `Object.prototype` holds neither name, so a plain object without such
 * a member keeps the node's answers. Read by descriptors, so no getter runs to decide it.
 * @param {UnifiedWrapper} wrapper - The node's wrapper.
 * @param {PropertyKey} prop - The member read.
 * @returns {boolean} Whether the value holds it.
 * @private
 *
 * @example
 * // m/failure.mjs: export default new RangeError("bad");
 * api.m.failure.name; // "RangeError"
 */
function valueHoldsName(wrapper, prop) {
	if (prop !== "name" && prop !== "length") return false;
	const impl = wrapper.____slothletInternal.impl;
	if (impl === null || typeof impl !== "object" || Arrays.isArray(impl) || util.types.isProxy(impl)) return false;
	if (typeof Reflect.getOwnPropertyDescriptor(impl, "default")?.value === "function") return false;
	for (let holder = impl, depth = 0; holder !== null && holder !== Objects.prototype && depth < 64; depth++) {
		if (hasOwn(holder, prop)) return true;
		holder = Reflect.getPrototypeOf(holder);
	}
	return false;
}

/**
 * Whether a read of `prop` off a node is of its function's own `name` or `length`, which every function has and
 * which consoles and formatters read of every function they show: such a read is answered without a permission check,
 * as plain JS answers it. A member the module provides by that name (an export, a folder entry, a value that holds
 * one) is the module's data, and stays held to the rules.
 * @param {object} wrapper - The node's wrapper.
 * @param {PropertyKey} prop - The member read.
 * @returns {boolean} True for the function's own `name` or `length`.
 * @private
 *
 * @example
 * // math.mjs: export function add(a, b) {}
 * isBuiltinFunctionMember(addWrapper, "length"); // true: read without a check
 */
function isBuiltinFunctionMember(wrapper, prop) {
	if (prop !== "name" && prop !== "length") return false;
	const internal = wrapper.____slothletInternal;
	if (hasOwnMember(wrapper, prop) || valueHoldsName(wrapper, prop)) return false;
	const fn = functionOf(internal.impl);
	// A module's own Proxy answers for itself, so what it holds there is not taken to be the language's. A composition
	// layer (a callable mount's function with the folder's members) is slothlet's, and answers as its function does.
	if (fn !== null) {
		if (util.types.isProxy(fn) && !isCompositionLayer(fn)) return false;
		return isLanguageNameDescriptor(prop, Reflect.getOwnPropertyDescriptor(fn, prop));
	}
	// A node holding no function that is still a function to the language (a lazy node's stand-in) answers the
	// stand-in's `name` and `length`: its path's last segment, and 0.
	return typeof internal.proxy === "function";
}

/**
 * Whether a member holding the module's code is withheld from whoever describes it (see
 * {@link enforceCodeMember}): a description is not a read that fails, so the member is left out, as the read
 * gate leaves out data it denies.
 * @param {object} wrapper - The node's wrapper.
 * @param {PropertyDescriptor|undefined} descriptor - The member's descriptor.
 * @param {{wrapper: object, reader: object}|null} [kept] - The access a node a module kept is making.
 * @returns {boolean} True when the description must be withheld.
 * @private
 */
function isCodeMemberWithheld(wrapper, descriptor, kept = null) {
	if (!descriptor || !("value" in descriptor)) return false;
	try {
		enforceCodeMember(wrapper, descriptor.value, kept);
		return false;
	} catch {
		// Denied, or the check could not be completed: either way the member is not described (fail closed).
		return true;
	}
}

/**
 * Whether a node's prototype is the one its record holds (see {@link fillPrototype}): a function node, whose
 * function is the module's and is never changed through the node, and a namespace slothlet composed, which is no value
 * of a module's. Any other node fronts a value a module holds as it is (its own object, an array, an emitter, a class
 * instance, built-in data), and that value's prototype is the node's.
 * @param {object} wrapper - The node's wrapper.
 * @returns {boolean} True when the record's prototype is the node's.
 * @private
 */
function ownsPrototype(wrapper) {
	const internal = wrapper.____slothletInternal;
	const impl = internal.impl;
	// Answered once for the value, and again when what the node knows of where its value came from has changed.
	const known = internal.prototypeOwner;
	if (
		known !== undefined &&
		known.impl === impl &&
		known.sourceValue === internal.sourceValue &&
		known.moduleObject === internal.moduleObject &&
		known.deferChildAdopt === internal.deferChildAdopt
	)
		return known.owns;
	let owns;
	if (typeof impl === "function") owns = !util.types.isProxy(impl) || isCompositionLayer(impl);
	else if (impl === null || typeof impl !== "object" || internal.deferChildAdopt) owns = false;
	else if (hasOwn(internal, "sourceValue") && internal.sourceValue === impl) owns = false;
	else if (Arrays.isArray(impl) || util.types.isProxy(impl) || moduleObjectOf(wrapper) !== null) owns = false;
	else owns = !holdsDataKind(impl) && !(EventEmitter && inherits(impl, EventEmitter));
	internal.prototypeOwner = {
		impl,
		sourceValue: internal.sourceValue,
		moduleObject: internal.moduleObject,
		deferChildAdopt: internal.deferChildAdopt,
		owns
	};
	return owns;
}

/**
 * The nodes a node made for members its value inherits, by key, each with the value it was made for (#913). Such a node
 * is never kept as a member of the node's own, which would list it and keep it after the prototype changed; it is kept
 * here so the same inherited member reads as the same node each time, as the same function does in plain JavaScript.
 * @type {WeakMap<object, Map<PropertyKey, {value: *, node: *}>>}
 * @private
 */
const INHERITED_MEMBER_NODES = new WeakMap();

/** An empty map, read when a node has made no node for an inherited member. @type {Map} @private */
const EMPTY_INHERITED_NODES = new Map();

/**
 * The language's own objects — every global constructor and its prototype, and the prototypes of functions,
 * generators and iterators — which hold none of a module's code and are handed through as they are.
 * @type {WeakSet<object>}
 * @private
 */
const INTRINSICS = (() => {
	const intrinsics = new WeakSet();
	const add = (value) => {
		if (value !== null && (typeof value === "object" || typeof value === "function")) WeakSetMethods.add(intrinsics, value);
	};
	// Descriptors only: a global accessor (Node's lazily created globals) is never run to find its value.
	for (let ofIndex = 0, ofList = Reflect.ownKeys(globalThis); ofIndex < ofList.length; ofIndex++) {
		const key = ofList[ofIndex];
		const value = Reflect.getOwnPropertyDescriptor(globalThis, key)?.value;
		if (typeof value !== "function") continue;
		add(value);
		add(Reflect.getOwnPropertyDescriptor(value, "prototype")?.value);
	}
	/** Add every prototype above a sample, up to `Object.prototype`. */
	const addChain = (sample) => {
		for (let link = Objects.getPrototypeOf(sample); link !== null; link = Objects.getPrototypeOf(link)) add(link);
	};
	const samples = [function* () {}, async function* () {}, async function () {}];
	for (let ofIndex = 0, ofList = samples; ofIndex < ofList.length; ofIndex++) {
		const sample = ofList[ofIndex];
		addChain(sample);
		addChain(sample.prototype ?? sample);
	}
	for (
		let ofIndex = 0, ofList = [[][Symbol.iterator](), new Map()[Symbol.iterator](), new Set()[Symbol.iterator](), ""[Symbol.iterator]()];
		ofIndex < ofList.length;
		ofIndex++
	) {
		const iterator = ofList[ofIndex];
		addChain(iterator);
	}
	addChain(Uint8Array);
	// Above `Uint8Array.prototype`: `%TypedArray%.prototype` and what it inherits, as they were when slothlet loaded.
	add(TypedArrayPrototype);
	addChain(TypedArrayPrototype);
	return intrinsics;
})();

/**
 * Whether a function read from `holder` is a method of a native binding (#708): the engine's native code, held by the
 * prototype of a native class that is none of the language's (a socket's `TCP` handle, a hash's handle, a native
 * addon's object), as its own class's `prototype`, and not that class itself. Such a method works on its receiver's internal state, so it works
 * only on the native object itself, and runs none of a module's code on it. The language's own methods are held by its
 * own prototypes, and its hidden ones (an iterator's `next`) by prototypes without a class of their own.
 * @param {Function} fn - A function that is not a Proxy.
 * @param {object|null} holder - The object holding it as an own member.
 * @returns {boolean} True for a binding's method.
 * @private
 */
function isBindingMethod(fn, holder) {
	if (holder === null || typeof holder !== "object" || WeakSetMethods.has(INTRINSICS, engineOf(holder)) || util.types.isProxy(holder))
		return false;
	if (!isBuiltinFunction(fn)) return false;
	const constructor = Reflect.getOwnPropertyDescriptor(holder, "constructor")?.value;
	return (
		typeof constructor === "function" &&
		constructor !== fn &&
		!util.types.isProxy(constructor) &&
		!WeakSetMethods.has(INTRINSICS, engineOf(constructor)) &&
		isBuiltinFunction(constructor) &&
		Reflect.getOwnPropertyDescriptor(constructor, "prototype")?.value === holder
	);
}

/**
 * The prototypes of Node's data classes (`URL`, `Blob`, `TextDecoder` …) and of what Node keeps inside the objects
 * {@link recordNodeObjectPrototypes} samples (a key's native `KeyObjectHandle` on Node 24): data of Node's whose
 * every behaviour is on its prototype. Only an object of
 * one of these is plain data for its prototype being Node's; another built-in's instance (a `vm.Script`) can hold a
 * module's code in a slot no member shows.
 * @type {WeakSet<object>}
 * @private
 */
const NODE_DATA_PROTOTYPES = new WeakSet();

/**
 * The prototypes of objects Node makes that its built-ins do not export (a secret key's `SecretKeyObject`, a
 * `CryptoKey`'s own class, a `MessagePort`'s event target), recorded as made by no module like the built-ins' exports
 * (#597), so such an object a module hands on is handed out as it is, and Node, which checks what kind of object it
 * is given, still takes it. Read from one sample of each, made before any module's code runs.
 * @returns {void}
 * @private
 */
function recordNodeObjectPrototypes() {
	const crypto = Processes.getBuiltinModule("node:crypto");
	const samples = [crypto.createSecretKey(new Uint8Array(16))];
	const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519");
	listPush(samples, publicKey, privateKey);
	if (typeof samples[0].toCryptoKey === "function")
		listPush(samples, samples[0].toCryptoKey({ name: "HMAC", hash: "SHA-256" }, false, ["sign"]));
	if (typeof MessageChannel === "function") {
		const channel = new MessageChannel();
		listPush(samples, channel.port1);
		channel.port1.close();
		channel.port2.close();
	}
	// Node's data classes: what they do is on their prototypes, what they hold is data, none holds code of its own.
	const util = Processes.getBuiltinModule("node:util");
	const net = Processes.getBuiltinModule("node:net");
	const data = [new URL("https://localhost/"), new URLSearchParams(), new TextDecoder(), new TextEncoder()];
	if (typeof Blob === "function") listPush(data, new Blob([]));
	if (typeof util.MIMEType === "function") listPush(data, new util.MIMEType("text/plain"));
	if (typeof net.SocketAddress === "function") listPush(data, new net.SocketAddress());
	// What a sample holds is Node's too: on older Node lines (22) a key keeps its native handle (`KeyObjectHandle`) in an own
	// symbol property, and a `CryptoKey` keeps its `KeyObject` there.
	const held = [];
	for (let ofIndex = 0, ofList = concatLists(samples, data); ofIndex < ofList.length; ofIndex++) {
		const sample = ofList[ofIndex];
		for (let ofIndex = 0, ofList = Reflect.ownKeys(sample); ofIndex < ofList.length; ofIndex++) {
			const key = ofList[ofIndex];
			const member = Reflect.getOwnPropertyDescriptor(sample, key)?.value;
			if (member !== null && typeof member === "object") listPush(held, member);
		}
	}
	const isData = setFrom(concatLists(data, held));
	for (let ofIndex = 0, ofList = concatLists(samples, data, held); ofIndex < ofList.length; ofIndex++) {
		const sample = ofList[ofIndex];
		for (
			let link = Objects.getPrototypeOf(sample);
			link !== null && !WeakSetMethods.has(INTRINSICS, engineOf(link));
			link = Objects.getPrototypeOf(link)
		) {
			recordSharedExports(link);
			if (SetMethods.has(isData, sample)) WeakSetMethods.add(NODE_DATA_PROTOTYPES, link);
		}
	}
}

if (isNode) recordNodeObjectPrototypes();

/**
 * The prototypes of the state Node keeps on the streams it makes (a stream's `ReadableState` and `WritableState`, a
 * socket's `TCP` handle and idle `Timeout`, a zlib stream's or a hash's native handle), read from streams made before any module's code runs (#708).
 * Like an emitter's listener table, that state holds Node's own closures and the callbacks handed to the stream (a
 * `write` callback, a pipe destination), so it is not read for code (see {@link slotHoldsCode}). With
 * `permissions.caller.provenance` on (the default) such a callback, or a module's function planted there, still runs as the
 * module whose file it is in; with it off, it runs with the permissions of whichever call runs it.
 * @type {WeakSet<object>}
 * @private
 */
const NODE_STREAM_STATE_PROTOTYPES = new WeakSet();

/**
 * Record {@link NODE_STREAM_STATE_PROTOTYPES} from one sample of each of Node's stream kinds, crypto's among them. The socket gets its
 * handle from `connect()`, which makes it at once and connects on a later tick; destroyed straight away, it never
 * connects.
 * @returns {void}
 * @private
 */
function recordNodeStreamState() {
	const stream = Processes.getBuiltinModule("node:stream");
	const zlib = Processes.getBuiltinModule("node:zlib");
	const net = Processes.getBuiltinModule("node:net");
	const crypto = Processes.getBuiltinModule("node:crypto");
	const gzip = zlib.createGzip();
	const socket = new net.Socket();
	socket.on("error", () => {});
	socket.connect({ port: 9, host: "127.0.0.1" });
	// Its idle timer: the `Timeout` a socket keeps once `setTimeout()` is called on it.
	socket.setTimeout(60000);
	const secret = new Uint8Array(16);
	const samples = [
		new stream.Readable(),
		new stream.Writable(),
		new stream.Duplex(),
		new stream.PassThrough(),
		gzip,
		socket,
		crypto.createHash("sha256"),
		crypto.createHmac("sha256", secret),
		crypto.createCipheriv("aes-128-cbc", secret, secret),
		crypto.createDecipheriv("aes-128-cbc", secret, secret),
		crypto.createSign("sha256"),
		crypto.createVerify("sha256")
	];
	for (let ofIndex = 0, ofList = samples; ofIndex < ofList.length; ofIndex++) {
		const sample = ofList[ofIndex];
		for (let ofIndex = 0, ofList = Reflect.ownKeys(sample); ofIndex < ofList.length; ofIndex++) {
			const key = ofList[ofIndex];
			if (key === "_events") continue;
			const member = Reflect.getOwnPropertyDescriptor(sample, key)?.value;
			if (member === null || typeof member !== "object" || util.types.isProxy(member)) continue;
			const prototype = Objects.getPrototypeOf(member);
			if (prototype !== null && !WeakSetMethods.has(INTRINSICS, engineOf(prototype)))
				WeakSetMethods.add(NODE_STREAM_STATE_PROTOTYPES, prototype);
		}
	}
	socket.destroy();
	gzip.close();
}

if (isNode) recordNodeStreamState();

/**
 * Whether every function a value reaches — through own members, accessors and prototypes, everything up to
 * {@link SHARED_SEARCH_PROPERTIES} properties — is made by no module, the engine's own, or slothlet's: so handing the
 * value out as it is hands out none of a module's code, however deep a module put one. Read by descriptor; nothing of
 * the value runs. The realm's intrinsics end the walk. A Proxy, or what is too large to read, counts as holding code.
 * @param {*} value - The value.
 * @param {{remaining: number}} budget - Properties still allowed.
 * @param {Set<object>} seen - Values already read.
 * @returns {boolean} True when it holds only such code.
 * @private
 */
function holdsOnlySharedCode(value, budget, seen) {
	const pending = [value];
	try {
		while (pending.length) {
			const member = ArrayMethods.pop(pending);
			if (member === null || (typeof member !== "object" && typeof member !== "function") || SetMethods.has(seen, member)) continue;
			SetMethods.add(seen, member);
			if (WeakSetMethods.has(INTRINSICS, engineOf(member)) || isSlothletValue(member)) continue;
			if (util.types.isProxy(member)) return false;
			if (typeof member === "function" && !isBuiltinFunction(member) && !isSharedExport(member)) return false;
			const keys = Reflect.ownKeys(member);
			budget.remaining -= keys.length;
			if (budget.remaining < 0) return false;
			for (let ofIndex = 0, ofList = keys; ofIndex < ofList.length; ofIndex++) {
				const key = ofList[ofIndex];
				const descriptor = Reflect.getOwnPropertyDescriptor(member, key);
				if (!descriptor) continue;
				if ("value" in descriptor) listPush(pending, descriptor.value);
				else listPush(pending, descriptor.get, descriptor.set);
			}
			listPush(pending, Reflect.getPrototypeOf(member));
		}
		return true;
	} catch {
		// A value that refuses to be described is taken to hold code.
		return false;
	}
}

/**
 * Whether a value is made by no module (#597) and can be handed out as it is: a built-in's export or slothlet's
 * runtime. A package's export is not: anyone can put code under `node_modules`, a plugin shipping its own dependency
 * among them, so it is handed out as the module's like the module's own code. Everything callable the value reaches,
 * as {@link holdsOnlySharedCode} reads it, has to be made by no module too: a function a module put on it
 * after it loaded (`EventEmitter.helper = …`) keeps it a stand-in.
 * @param {*} value - The value.
 * @returns {boolean} True when it is made by no module and holds no module's code.
 * @private
 */
function isSharedValue(value) {
	// The live runtime's `AsyncResource` class and its prototype stand in for Node's own (see isBuiltinFunction).
	if (!isSharedExport(value) && !isResourcePatch(value)) return false;
	return holdsOnlySharedCode(value, { remaining: SHARED_SEARCH_PROPERTIES }, new Set());
}

/**
 * How many own properties, across everything a value made by no module reaches, are read before it is taken to hold a
 * module's code (see {@link holdsOnlySharedCode}).
 * @type {number}
 * @private
 */
const SHARED_SEARCH_PROPERTIES = 20000;

/**
 * Whether a value is one slothlet hands out on its own account, already attributed: an api node, a per-reader view,
 * a stand-in, an inbound view, a class-instance wrapper, or another Proxy of slothlet's own (a context view).
 * @param {object|Function} value - The value.
 * @returns {boolean} True for slothlet's own value.
 * @private
 */
function isSlothletValue(value) {
	return (
		isRegisteredProxy(value) ||
		WeakSetMethods.has(capturedViewSet, value) ||
		WeakMapMethods.has(STAND_IN_RECORDS, value) ||
		WeakMapMethods.has(INBOUND_VIEWS, value) ||
		WeakSetMethods.has(trustedRootOwn.genuineWrappers, value) ||
		isSlothletProxy(value) ||
		runtime_isWrappedClassInstance(value) ||
		WeakMapMethods.has(CROSSINGS, value)
	);
}

/**
 * Whether a value is the stand-in slothlet hands a module's Proxy or object holding code out as (see
 * {@link membrane}), directly or behind a composition layer: its traps run the module's code.
 * @param {object} value - A Proxy.
 * @returns {boolean} True for such a stand-in.
 * @private
 */
function isModuleStandIn(value) {
	const underlying = isCompositionLayer(value) ? layerUnderlying(value) : value;
	return util.types.isProxy(underlying) && (WeakMapMethods.has(STAND_IN_RECORDS, underlying) || runtime_isWrappedClassInstance(underlying));
}

/**
 * Whether a value is a Proxy of a module's own, whose traps are that module's code: not one of slothlet's (an api
 * node, a per-reader view, a stand-in, a version dispatcher, a class-instance wrapper), and for a composition layer,
 * one whose underlying value is such a Proxy. Nothing of the value runs.
 * @param {*} value - The value.
 * @returns {boolean} True for a module's own Proxy.
 * @private
 */
function isModuleProxy(value) {
	if (value === null || (typeof value !== "object" && typeof value !== "function") || !util.types.isProxy(value)) return false;
	if (isSlothletValue(value) || isFrameworkInternal(value)) return false;
	if (isCompositionLayer(value)) return isModuleProxy(layerUnderlying(value));
	return true;
}

/**
 * The module's own Proxy a node's impl fronts, past every composition layer the build put over it, when a change to
 * `prop` through the node is the Proxy's to answer (#1394): the Proxy, or the stand-in the module's Proxy is handed
 * out as, when the impl fronts one and no layer on the way holds `prop` itself — a named export beside a Proxy
 * default is the node's own member, which the layer answers as on any node — and null for any other impl. `prop`
 * null asks for a change to the node itself (its prototype, its seal), which the Proxy answers whenever the node
 * fronts one. A change routed here goes through the Proxy's traps, so a key the module deleted still reaches it and
 * a trap's answer is honoured; a key a layer holds never does, so sealing or freezing the node takes the layer's
 * members as its own, as on the node (#1445's accessors included).
 * @param {*} impl - The node's impl.
 * @param {string|symbol|null} prop - The member a change is about, or null for a change to the node itself.
 * @returns {object|Function|null} The Proxy the change goes to, or null.
 * @private
 *
 * @example
 * moduleProxyRoute(moduleProxyOver({ n: 0 }), "n"); // the Proxy
 * moduleProxyRoute(layerOver(moduleProxyOver({ n: 0 }), { own: 1 }), "own"); // null: the layer's own member
 */
function moduleProxyRoute(impl, prop, depth = 0) {
	let at = impl;
	for (;;) {
		while (isCompositionLayer(at)) {
			if (prop !== null && prop !== undefined && !layerForwards(at, prop)) return null;
			at = layerUnderlying(at);
		}
		// A node the impl fronts is what its reads and writes reach (see the delegation in the wrapper's
		// traps), so the route looks through it too: a node holding a node holding the module's Proxy
		// routes to the Proxy, and a member the fronted node holds itself stays off it (#1394).
		// The node may be its proxy (the registry holds it) or the wrapper instance itself (a view `self`
		// unwrapped to, #625). The depth bound keeps a cycle of nodes holding one another from walking
		// forever.
		if (depth <= 64 && at !== null && at !== undefined) {
			const fronted = util.types.isProxy(at) ? registeredWrapper(at) : isSlothletValue(at) ? at : null;
			if (fronted !== null && fronted !== undefined && fronted.____slothletInternal) {
				at = fronted.____slothletInternal.impl;
				depth++;
				continue;
			}
		}
		return isModuleProxy(at) || isModuleStandIn(at) ? at : null;
	}
}

/**
 * The language's `%ThrowTypeError%`: the getter and setter of a strict arguments object's `callee`, taken at load.
 * @type {Function}
 * @private
 */
const THROW_TYPE_ERROR = Reflect.getOwnPropertyDescriptor(
	(function () {
		"use strict";
		return arguments;
	})(),
	"callee"
).get;

/**
 * Whether a function is one of the engine's own (a builtin), which runs none of a module's code. Decided from
 * `Function.prototype.toString` alone, so nothing of the function runs: a builtin reports itself as native code
 * under its own non-empty name (`function push() { [native code] }`), while a bound function — a module's function
 * behind it — reports native code with no name, whatever its `name` property was set to.
 * @param {Function} fn - A function that is not a Proxy.
 * @returns {boolean} True for a builtin.
 * @private
 */
function isBuiltinFunction(fn) {
	// A registry wrapper over one of the language's members is that member (#981).
	fn = engineOf(fn);
	// The language's own thrower behind a strict arguments object's `callee` reports native code with no name, as a bound
	// function does; it is told by identity.
	if (fn === THROW_TYPE_ERROR) return true;
	// This copy's wrapper of `Function.prototype.toString` (see helpers/function-source-context) stands in for the
	// engine's own while an instance is up, and runs none of a module's code. It is told by identity, never by its text.
	if (isFunctionSourcePatch(fn)) return true;
	// The async runtime's wrapper over Node's own `runInAsyncScope()` (see helpers/async-resource-context) stands in for
	// that method while an instance on the async runtime is up, and runs none of a module's code. Told by identity.
	if (isScopeEntryRunner(fn)) return true;
	// The live runtime's `AsyncResource` class and the methods and wrappers its patches put in place of Node's (see
	// helpers/async-resource-context) stand in for Node's own, and run none of a module's code. Told by identity.
	if (isResourcePatch(fn)) return true;
	return RegExpMethods.exec(/^function\s+(?:get\s+|set\s+)?[^\s(][^(]*\(\)\s*\{\s*\[native code\]\s*\}\s*$/, functionSource(fn)) !== null;
}

/**
 * What a serialization leaves out: a member whose value JSON writes nothing for, or one the reader is refused.
 * @type {symbol}
 * @private
 */
const SNAPSHOT_OMIT = Symbol("slothlet.snapshotOmit");

/**
 * Whether an error is a refusal by the permission system.
 * @param {*} error - What was thrown.
 * @returns {boolean} True for `PERMISSION_DENIED`.
 * @private
 */
function isRefusal(error) {
	return error instanceof SlothletError && error.code === "PERMISSION_DENIED";
}

/**
 * Objects whose behaviour lives in internal slots a Proxy cannot carry (a `Map`, a `Date`, a `Buffer`, a
 * `Promise`, a key …), or that keep their context on their own (an `EventEmitter`, an `EventTarget`): handed through
 * as they are while they carry none of a module's code (see {@link slotHoldsCode}).
 * @param {object} value - An object that is not a Proxy.
 * @returns {boolean} True for such an object.
 * @private
 */
function isSlotObject(value) {
	const types = util.types;
	return (
		types.isMap(value) ||
		types.isSet(value) ||
		types.isWeakMap(value) ||
		types.isWeakSet(value) ||
		types.isDate(value) ||
		types.isRegExp(value) ||
		types.isPromise(value) ||
		types.isAnyArrayBuffer(value) ||
		types.isArrayBufferView(value) ||
		types.isBoxedPrimitive(value) ||
		types.isNativeError(value) ||
		types.isMapIterator(value) ||
		types.isSetIterator(value) ||
		types.isKeyObject(value) ||
		types.isCryptoKey(value) ||
		isWeakRef(value) ||
		(typeof EventTarget === "function" && inherits(value, EventTarget)) ||
		Boolean(EventEmitter && inherits(value, EventEmitter))
	);
}

/**
 * The language's own symbols (`Symbol.iterator`, `Symbol.toPrimitive` …), which the language itself calls.
 * @type {Set<symbol>}
 * @private
 */
const WELL_KNOWN_SYMBOLS = setFrom(
	filterList(
		mapList(Reflect.ownKeys(Symbol), (key) => Symbol[key]),
		(value) => typeof value === "symbol"
	)
);

/**
 * The prototypes of the language's own iterators whose `next` steps through state held in an internal slot of the
 * iterator, taken before any module's code runs: an array's iterator (`values()`, `keys()`, `entries()`, and an
 * array's `Symbol.iterator`), the one `matchAll` returns, an iterator helper, the wrapper `Iterator.from` returns, and
 * an `Intl.Segmenter`'s. A `Map`'s and a `Set`'s iterators are told by `util.types` (see isSlotObject).
 * @type {Set<object>}
 * @private
 */
const NATIVE_ITERATOR_PROTOTYPES = (() => {
	const prototypes = new Set();
	const samples = [
		() => [][Symbol.iterator](),
		() => /a/g[Symbol.matchAll](""),
		() => Reflect.apply(PrototypeFunctions.Iterator.map, ArrayMethods.values([]), [(value) => value]),
		() => Iterators.from({ next: () => ({ done: true, value: undefined }) }),
		() => new Intl.Segmenter().segment("")[Symbol.iterator]()
	];
	for (let ofIndex = 0, ofList = samples; ofIndex < ofList.length; ofIndex++) {
		const sample = ofList[ofIndex];
		try {
			const prototype = Reflect.getPrototypeOf(sample());
			if (prototype !== null) SetMethods.add(prototypes, prototype);
		} catch {
			// An engine without the iterator (no iterator helpers, no `Intl`) has no such prototype.
		}
	}
	return prototypes;
})();

/**
 * Whether an object is one of the language's own iterators listed in {@link NATIVE_ITERATOR_PROTOTYPES}: its methods
 * work only on the iterator itself, and what it has left cannot be read without stepping it.
 * @param {object} value - An object that is not a Proxy.
 * @returns {boolean} True for such an iterator.
 * @private
 */
function isNativeIterator(value) {
	return SetMethods.has(NATIVE_ITERATOR_PROTOTYPES, Reflect.getPrototypeOf(value));
}

/**
 * Node's `vm.Script`, taken before any module's code runs: a script's code is held in a slot of its own, so a module's
 * script runs as that module (see membrane).
 * @type {Function|null}
 * @private
 */
const VM_SCRIPT = isNode ? Processes.getBuiltinModule("node:vm").Script : null;

/**
 * The native class `vm.Script` extends, whose instances hold compiled code the same way (#708): one made directly is a
 * script too, its native `runInContext` the module's code, never a binding's method run on the object as it is.
 * @type {Function|null}
 * @private
 */
const VM_NATIVE_SCRIPT = (() => {
	const parent = VM_SCRIPT === null ? null : Objects.getPrototypeOf(VM_SCRIPT);
	return typeof parent === "function" && parent !== Functions.prototype ? parent : null;
})();

/**
 * Whether a member of an emitter of Node's own class is state Node keeps for it (see
 * {@link NODE_STREAM_STATE_PROTOTYPES}), which is not read for code (#708).
 * @param {*} member - The member's value.
 * @returns {boolean} True for Node's state of a stream.
 * @private
 */
function isNodeStreamState(member) {
	if (member === null || typeof member !== "object" || util.types.isProxy(member)) return false;
	return WeakSetMethods.has(NODE_STREAM_STATE_PROTOTYPES, Reflect.getPrototypeOf(member));
}

/**
 * Whether an object with internal slots (see {@link isSlotObject}) carries a module's code (#597): a class of
 * a module's anywhere in its prototype chain (a `Map` subclass, an `Error` subclass, a key given another prototype) —
 * every prototype below the language's own has to be one made by no module, holding none of a module's code — or a
 * function, accessor or object holding code among its own members, or among the entries of a `Map` or `Set`. What
 * cannot be read without running it — what a promise settles to, the target of a `WeakRef`, the values of a `WeakMap`,
 * what an iterator has left — is taken to hold code. An emitter's listener table, and the internals an event target keeps under symbols of its
 * own, hold the listeners registered on it, which run as whoever registered them, and are not read.
 * @param {object} value - An object with internal slots, not a Proxy.
 * @param {number} depth - Levels still allowed, this one included.
 * @param {{remaining: number}} budget - Properties still allowed.
 * @returns {boolean} True when it carries a module's code.
 * @private
 */
function slotHoldsCode(value, depth, budget) {
	for (
		let link = Reflect.getPrototypeOf(value);
		link !== null && !WeakSetMethods.has(INTRINSICS, engineOf(link));
		link = Reflect.getPrototypeOf(link)
	) {
		if (util.types.isProxy(link) || !isSharedValue(link)) return true;
	}
	const types = util.types;
	if (types.isPromise(value) || types.isWeakMap(value) || types.isMapIterator(value) || types.isSetIterator(value)) return true;
	if (isWeakRef(value)) return true;
	if (types.isMap(value) || types.isSet(value)) {
		// Read with the forEach taken at load: the map or set itself, not its iterator.
		const entries = types.isMap(value) ? mapEntriesToArray(value) : setToArray(value);
		for (let i = 0; i < entries.length; i++) {
			budget.remaining -= 1;
			if (budget.remaining < 0) return true;
			const members = types.isMap(value) ? entries[i] : [entries[i]];
			for (let m = 0; m < members.length; m++) if (memberHoldsCode(members[m], depth, budget)) return true;
		}
	}
	const isEmitter = Boolean(EventEmitter && inherits(value, EventEmitter));
	const isTarget = typeof EventTarget === "function" && inherits(value, EventTarget);
	const keys = Reflect.ownKeys(value);
	budget.remaining -= keys.length;
	if (budget.remaining < 0) return true;
	for (let ofIndex = 0, ofList = keys; ofIndex < ofList.length; ofIndex++) {
		const key = ofList[ofIndex];
		if (isEmitter && key === "_events") continue;
		if (isTarget && typeof key === "symbol" && Symbols.keyFor(key) === undefined && !SetMethods.has(WELL_KNOWN_SYMBOLS, key)) continue;
		const descriptor = Reflect.getOwnPropertyDescriptor(value, key);
		if (!descriptor) continue;
		if (!("value" in descriptor)) {
			// An error's `stack` accessor is the engine's, which names no function.
			for (let ofIndex = 0, ofList = [descriptor.get, descriptor.set]; ofIndex < ofList.length; ofIndex++) {
				const half = ofList[ofIndex];
				if (typeof half === "function" && !isBuiltinFunction(half) && !(key === "stack" && isEngineStackAccessor(half))) return true;
			}
			continue;
		}
		if (isEmitter && isNodeStreamState(descriptor.value)) continue;
		if (memberHoldsCode(descriptor.value, depth, budget)) return true;
	}
	return false;
}

/**
 * Whether copying an error of the language's own with `structuredClone` runs none of a module's code: the copy reads
 * its own `message` (a string), its `name` (a data property on it or up its chain), its `stack` (the engine's getter,
 * whose formatting {@link keepsHiddenState} holds, or a data property) and its own `cause` (a value whose copy
 * runs no code either). Other members of its own, `errors` of an `AggregateError` among them, are not copied.
 * @param {Error} error - The error ({@link isEngineError}).
 * @param {number} depth - Levels still allowed, this one included.
 * @returns {boolean} True when it does.
 * @private
 */
function errorCopyRunsNoCode(error, depth) {
	const message = Reflect.getOwnPropertyDescriptor(error, "message");
	if (message !== undefined && (!("value" in message) || typeof message.value !== "string")) return false;
	const cause = Reflect.getOwnPropertyDescriptor(error, "cause");
	if (cause !== undefined && (!("value" in cause) || !copyRunsNoCode(cause.value, depth - 1))) return false;
	let name = null;
	let stack = null;
	for (let link = error; link !== null && (name === null || stack === null); link = Reflect.getPrototypeOf(link)) {
		name ??= Reflect.getOwnPropertyDescriptor(link, "name") ?? null;
		stack ??= Reflect.getOwnPropertyDescriptor(link, "stack") ?? null;
	}
	if (name !== null && !("value" in name)) return false;
	return stack === null || "value" in stack || isEngineStackAccessor(stack.get);
}

/**
 * Whether a value is an error of the language's own, told by the engine's brand check ({@link isBrandedError};
 * where the engine has none, nothing is), with one of the language's own error
 * prototypes. A look-alike (an object of another kind given an error's prototype, or posing as one by its members)
 * is not, and neither is an error whose prototype was replaced.
 * @param {object} value - An object that is not a Proxy.
 * @returns {boolean} True for such an error.
 * @private
 */
function isEngineError(value) {
	if (!isNode && typeof Errors.isError !== "function") return false;
	return isBrandedError(value) && SetMethods.has(ERROR_PROTOTYPES, Reflect.getPrototypeOf(value));
}

/**
 * Whether a boxed primitive is a boxed symbol, which `structuredClone` refuses.
 * @param {object} value - A boxed primitive.
 * @returns {boolean} True for a boxed symbol.
 * @private
 */
function isBoxedSymbol(value) {
	try {
		Reflect.apply(SYMBOL_VALUE_OF, value, []);
		return true;
	} catch {
		return false;
	}
}

/**
 * Whether copying a value with `structuredClone` runs none of a module's code and can be refused only for what kind of
 * object something in it is: every member the copy reads (each enumerable own string-keyed member, at every depth) is a
 * data property holding a primitive other than a symbol, an array or an object with the prototype of plain data (or
 * none), a date, a regular expression, a buffer, a typed array, a boxed primitive other than a symbol, or a `Map` or
 * `Set` whose entries are such values. Read from descriptors alone; members the copy skips (symbol keys, members that
 * are not enumerable) are not looked at.
 * @param {*} value - The value.
 * @param {number} depth - Levels still allowed, this one included.
 * @returns {boolean} True when it is.
 * @private
 */
function copyRunsNoCode(value, depth) {
	if (value === null || typeof value !== "object") return typeof value !== "symbol" && typeof value !== "function";
	if (depth <= 0 || util.types.isProxy(value)) return false;
	const types = util.types;
	if (types.isDate(value) || types.isRegExp(value) || types.isAnyArrayBuffer(value) || types.isArrayBufferView(value)) return true;
	if (types.isBoxedPrimitive(value)) return !isBoxedSymbol(value);
	// An error is copied from its `message`, `name`, `stack` and `cause`, whatever its prototype: one whose prototype is
	// not the language's own may hand the copy a getter of a module's to run.
	if (isEngineError(value)) return errorCopyRunsNoCode(value, depth);
	if (isBrandedError(value)) return false;
	if (types.isMap(value) || types.isSet(value)) {
		// Read with the forEach taken at load: the map or set itself, not its iterator.
		const entries = types.isMap(value) ? mapEntriesToArray(value) : setToArray(value);
		for (let i = 0; i < entries.length; i++) {
			const members = types.isMap(value) ? entries[i] : [entries[i]];
			for (let m = 0; m < members.length; m++) if (!copyRunsNoCode(members[m], depth - 1)) return false;
		}
		return true;
	}
	const prototype = Reflect.getPrototypeOf(value);
	if (!Arrays.isArray(value) && prototype !== null && prototype !== Objects.prototype) return false;
	for (let ofIndex = 0, ofList = Reflect.ownKeys(value); ofIndex < ofList.length; ofIndex++) {
		const key = ofList[ofIndex];
		if (typeof key === "symbol") continue;
		const descriptor = Reflect.getOwnPropertyDescriptor(value, key);
		if (!descriptor || !descriptor.enumerable) continue;
		if (!("value" in descriptor) || !copyRunsNoCode(descriptor.value, depth - 1)) return false;
	}
	return true;
}

/**
 * Whether an object with the prototype of plain data (or none, or another of the language's own), not an array, may
 * keep internal state of the engine's that holds a module's code where no member shows it: one of the language's
 * iterators (an array's, a string's, an iterator helper, the wrapper `Iterator.from` makes) given such a prototype
 * yields what it holds only when stepped, and no check of what kind of object it is runs without stepping it. A copy
 * with `structuredClone` tells it, refusing such an object before it reads any member; the copy is made only where it
 * runs none of a module's code and can be refused for nothing else ({@link copyRunsNoCode}). An object it
 * cannot be made for, or that the copy refuses, cannot be told from such an iterator and is taken to keep such state.
 * Objects found ordinary are remembered ({@link ORDINARY_OBJECTS}).
 * @param {object} value - The object, not a Proxy and not an array.
 * @param {number} depth - Levels still allowed, this one included.
 * @returns {boolean} True when it may keep such state.
 * @private
 */
function keepsHiddenState(value, depth) {
	if (WeakSetMethods.has(ORDINARY_OBJECTS, value)) return false;
	const types = util.types;
	if (types.isModuleNamespaceObject?.(value) || types.isArgumentsObject?.(value)) return false;
	if (typeof structuredClone !== "function") return true;
	// The copy reads the object's members as they are now; whatever it finds, it is the object's own kind that decides.
	const prototype = Reflect.getPrototypeOf(value);
	if (prototype !== null && prototype !== Objects.prototype) return true;
	for (let ofIndex = 0, ofList = Reflect.ownKeys(value); ofIndex < ofList.length; ofIndex++) {
		const key = ofList[ofIndex];
		if (typeof key === "symbol") continue;
		const descriptor = Reflect.getOwnPropertyDescriptor(value, key);
		if (!descriptor || !descriptor.enumerable) continue;
		if (!("value" in descriptor) || !copyRunsNoCode(descriptor.value, depth - 1)) return true;
	}
	// An error's stack not read yet is not formatted for the copy: the copy stops there, past the check of the
	// object's own kind, and the stack is left to be formatted when it is first read.
	const copy = runUnformatted(() => structuredClone(value));
	if (!copy.held || (Objects.hasOwn(copy, "error") && !copy.unformatted)) return true;
	WeakSetMethods.add(ORDINARY_OBJECTS, value);
	return false;
}

/**
 * Whether an object can hold code of the module that made it — a function, an accessor, a Proxy, a generator, a
 * prototype of its own (a class instance, `Object.create(proto)`) — anywhere within the code search ({@link searchDepth}). Plain data
 * (primitives, the language's own objects, slothlet's own values, values made by no module) holds none. Decided from
 * descriptors, so nothing of the object runs.
 * @param {object} value - An object that is not a Proxy.
 * @param {number} depth - Levels still allowed, this one included.
 * @param {{remaining: number}} budget - Properties still allowed.
 * @returns {boolean} True when it can hold code.
 * @private
 */
function holdsCode(value, depth, budget) {
	if (depth <= 0) return true;
	try {
		if (util.types.isGeneratorObject(value)) return true;
		if (isSlotObject(value)) return slotHoldsCode(value, depth, budget);
		// What one of the language's own iterators has left cannot be read without stepping it.
		if (isNativeIterator(value)) return true;
		const prototype = Reflect.getPrototypeOf(value);
		// Node's own data (the `KeyObjectHandle` a key holds on Node 24) runs none of a module's code; its own members are
		// still read below.
		if (
			prototype !== null &&
			!WeakSetMethods.has(INTRINSICS, engineOf(prototype)) &&
			!(WeakSetMethods.has(NODE_DATA_PROTOTYPES, prototype) && isSharedValue(prototype))
		)
			return true;
		if (Arrays.isArray(value) && value.length > budget.remaining) return true;
		const keys = Reflect.ownKeys(value);
		budget.remaining -= keys.length;
		if (budget.remaining < 0) return true;
		for (let ofIndex = 0, ofList = keys; ofIndex < ofList.length; ofIndex++) {
			const key = ofList[ofIndex];
			const descriptor = Reflect.getOwnPropertyDescriptor(value, key);
			if (!descriptor) continue;
			if (!("value" in descriptor)) {
				for (let ofIndex = 0, ofList = [descriptor.get, descriptor.set]; ofIndex < ofList.length; ofIndex++) {
					const half = ofList[ofIndex];
					if (typeof half === "function" && !isBuiltinFunction(half)) return true;
				}
				continue;
			}
			const member = descriptor.value;
			if (member === null || (typeof member !== "object" && typeof member !== "function")) continue;
			if (isSlothletValue(member) || WeakSetMethods.has(INTRINSICS, engineOf(member)) || isSharedValue(member)) continue;
			if (util.types.isProxy(member)) return true;
			if (typeof member === "function") {
				if (!isBuiltinFunction(member)) return true;
				continue;
			}
			if (holdsCode(member, depth - 1, budget)) return true;
		}
		// One of the language's own objects given the prototype of plain data (an array's iterator, an iterator helper)
		// keeps what it holds where no member shows it.
		if (
			!Arrays.isArray(value) &&
			(prototype === null || WeakSetMethods.has(INTRINSICS, engineOf(prototype))) &&
			keepsHiddenState(value, depth)
		)
			return true;
		return false;
	} catch {
		// An exotic object that refuses to be described is taken to hold code.
		return true;
	}
}

/**
 * Objects with the prototype of plain data (or none) that a copy showed to be ordinary objects: no internal state of the
 * engine's behind them. An object never gains such state, so the answer holds for as long as the object lives.
 * @type {WeakSet<object>}
 * @private
 */
const ORDINARY_OBJECTS = new WeakSet();

/**
 * The engine's own `PrototypeFunctions.Symbol.valueOf`, taken when slothlet loaded: it reads a boxed symbol's internal data and
 * throws for any other object.
 * @type {Function}
 * @private
 */
const SYMBOL_VALUE_OF = PrototypeFunctions.Symbol.valueOf;

/**
 * The prototypes of the language's own errors, taken when slothlet loaded.
 * @type {Set<object>}
 * @private
 */
const ERROR_PROTOTYPES = setFrom(
	mapList(
		filterList(
			[Error, EvalError, RangeError, ReferenceError, SyntaxError, TypeError, URIError, AggregateError],
			(constructor) => typeof constructor === "function"
		),
		(constructor) => constructor.prototype
	)
);

/**
 * Whether the engine's brand check tells a value to be an error, whatever its prototype: Node's `util.types`, or
 * `Error.isError` where the engine has it. Where it has neither, an object is taken to be one.
 * @param {object} value - An object that is not a Proxy.
 * @returns {boolean} True when it is, or cannot be told.
 * @private
 */
function isBrandedError(value) {
	if (isNode) return util.types.isNativeError(value);
	return typeof Errors.isError === "function" ? Errors.isError(value) : true;
}

/**
 * Whether an object, not a Proxy and not a function, is itself code a module made (#726): an object with a prototype
 * some module wrote — a class instance, `Object.create(proto)`, a subclass of `Map` — a class's own prototype, or a
 * compiled `vm.Script`, which holds code no member shows. Plain objects and arrays, and the language's and Node's own objects, are data, whatever
 * they hold: nothing in them is read. Only the prototype chain is, which runs none of the object's code.
 * @param {object} value - The object.
 * @returns {boolean} True when it is code.
 * @private
 */
function isCodeObject(value) {
	try {
		for (
			let link = Reflect.getPrototypeOf(value);
			link !== null && !WeakSetMethods.has(INTRINSICS, engineOf(link));
			link = Reflect.getPrototypeOf(link)
		) {
			if (util.types.isProxy(link) || !isSharedValue(link)) return true;
		}
		// A class's own prototype (`C.prototype`, whose `constructor` is the class) holds the class's methods: it is the
		// class's code, read from its descriptors only.
		const constructor = Reflect.getOwnPropertyDescriptor(value, "constructor");
		if (
			constructor &&
			typeof constructor.value === "function" &&
			Reflect.getOwnPropertyDescriptor(constructor.value, "prototype")?.value === value
		)
			return !isSharedValue(value);
		return (VM_SCRIPT !== null && inherits(value, VM_SCRIPT)) || (VM_NATIVE_SCRIPT !== null && inherits(value, VM_NATIVE_SCRIPT));
	} catch {
		// A prototype chain that refuses to be read is taken to be code.
		return true;
	}
}

/**
 * Whether a value is one no module made (the language's own, a built-in's export, a node or a view of slothlet's): what
 * the host is handed of these comes from no module.
 * @param {object|Function} value - The value.
 * @returns {boolean} True for one.
 * @private
 */
function isShared(value) {
	if (WeakSetMethods.has(INTRINSICS, engineOf(value)) || isSharedValue(value)) return true;
	return !WeakMapMethods.has(STAND_IN_RECORDS, value) && isSlothletValue(value);
}

/**
 * Whether a value can carry a prototype of a module's to whoever it reaches, as plain data does (#667): a plain object,
 * an array, an object of no prototype, or an error. Never a Proxy (slothlet's own views are Proxies), whose traps would
 * run.
 * @param {object} value - An object.
 * @returns {boolean} True for such a value.
 * @private
 */
function isCarrier(value) {
	if (util.types.isProxy(value)) return false;
	if (Arrays.isArray(value)) return true;
	const prototype = Reflect.getPrototypeOf(value);
	return prototype === Objects.prototype || prototype === null || isErrorValue(value);
}

/**
 * Whether a value keeps its data where only the engine reads it: a built-in data object, an error, or a boxed primitive.
 * @param {object} value - An object.
 * @returns {boolean} True for one.
 * @private
 */
function holdsSlottedData(value) {
	return dataKind(value) !== null || isErrorValue(value) || isBoxedPrimitive(value);
}

/**
 * Whether `reader`'s module is the one a value was recorded as held as itself by.
 * @param {*} value - The value.
 * @param {object} reader - Who reads it.
 * @returns {boolean} True when it is.
 * @private
 */
function isOwnOrigin(value, reader) {
	const origin = WeakMapMethods.get(CROSSING_ORIGINS, value);
	if (origin === undefined || origin.slothlet !== reader?.____slothlet || origin.module !== moduleKey(reader)) return false;
	// Modules of one id with a deny rule between them are not each other's.
	return asOneModule(origin.slothlet, origin.wrapper, reader);
}

/**
 * The engine's own `byteLength` and `length` of a typed array, taken when slothlet loaded.
 * @type {Function}
 * @private
 */
const TYPED_ARRAY_BYTE_LENGTH = PrototypeFunctions.TypedArray.byteLength;

const TYPED_ARRAY_LENGTH = PrototypeFunctions.TypedArray.length;

/**
 * Whether a value is the result the engine makes for one step of an iterator: a plain object holding `value` and
 * `done` as data and nothing else. Told from its descriptors, so nothing of anyone's runs.
 * @param {*} result - What a step returned.
 * @returns {boolean} True for such a result.
 * @private
 */
function isStepResult(result) {
	if (result === null || typeof result !== "object" || util.types.isProxy(result)) return false;
	if (Reflect.getPrototypeOf(result) !== Objects.prototype) return false;
	const keys = Reflect.ownKeys(result);
	if (keys.length !== 2 || keys[0] !== "value" || keys[1] !== "done") return false;
	const value = Reflect.getOwnPropertyDescriptor(result, "value");
	const done = Reflect.getOwnPropertyDescriptor(result, "done");
	return "value" in value && "value" in done && typeof done.value === "boolean";
}

/**
 * Whether a key of an array member is one of its members, read through a child wrapper: an index, or a key the
 * module put on the array itself. `length` and what the array inherits (its methods, `Symbol.iterator`) are the
 * array's own and are read from it directly.
 *
 * @param {Array<*>} array - The array member's impl.
 * @param {string|symbol} prop - The key.
 * @returns {boolean} True for an index, or a key the array or a prototype of its own holds, except `length`.
 * @private
 */
function isArrayMember(array, prop) {
	if (isArrayIndex(prop)) return true;
	// A composed node's layer may hold a named export that won the `length` slot, which the node then reads
	// and describes; otherwise `length` is the array's own.
	if (prop === "length") return isCompositionLayer(array) && ArrayMethods.includes(layerHeldKeys(array), "length");
	// A key the module put on the array, or on a prototype it gave the array: a member like an element. Only
	// `Array.prototype` and `Object.prototype` hold the intrinsics, and a prototype's own `constructor` is the
	// array's class, which the array reports as plain JS does.
	for (const holder of generatorSteps(prototypeChain(array))) {
		if (holder === Arrays.prototype || holder === Objects.prototype) break;
		if (hasOwn(holder, prop)) return holder === array || prop !== "constructor";
	}
	return false;
}

/**
 * Whether `value` is a lazy node that has not loaded yet: a folder whose files are not read, so nothing is known of
 * what it holds until it loads. A stand-in for a chain below one is not the node.
 * @param {*} value - A member's value.
 * @returns {boolean} True for such a node.
 * @private
 */
function isUnloadedLazyNode(value) {
	if (value === null || (typeof value !== "object" && typeof value !== "function") || WeakMapMethods.has(WAITING_CHAINS, value))
		return false;
	const internal = resolveWrapper(value)?.____slothletInternal;
	return !!internal && internal.mode === "lazy" && !internal.state.materialized && (internal.impl === null || internal.impl === undefined);
}

/**
 * Whether a member value is a module's own Proxy, or the stand-in slothlet hands one out as (#597), directly or as the
 * value behind its node: reading through it runs the module's traps (#632).
 * @param {*} value - The member's value.
 * @returns {boolean} Whether it answers with the module's code.
 * @private
 */
function answersWithModuleCode(value) {
	const inner = resolveWrapper(value);
	const held = inner ? inner.____slothletInternal.impl : value;
	return util.types.isProxy(held) && (isModuleProxy(held) || isModuleStandIn(held));
}

/**
 * True when reading `prop` off `wrapper` would be denied, so the key must be redacted from
 * enumeration and serialization rather than disclosed.
 *
 * Read gating exists so a terminal data value cannot be obtained past a deny rule. A gate on
 * `getTrap` alone is not sufficient: `Object.keys()` reaches keys through `ownKeys` /
 * `getOwnPropertyDescriptor` and `JSON.stringify()` reaches values through `toJSON`, none of
 * which perform a `[[Get]]`. Denied leaves are therefore filtered out of those paths — the
 * caller sees exactly what it is permitted to see, and a partially-permitted namespace stays
 * enumerable. Each redaction still emits `permission:denied`, so a denial is never silent.
 *
 * The value is read from a descriptor rather than by property access: only own *data*
 * properties are classified, so enumerating an object never invokes an accessor. The impl is
 * consulted first, then the wrapper itself — a materialized wrapper carries its leaves as own
 * properties and leaves the impl empty, so checking only one of the two misses every key on
 * whichever shape the wrapper happens to be in.
 *
 * @param {object} wrapper - Parent UnifiedWrapper being enumerated.
 * @param {string|symbol} prop - Property key being considered for disclosure.
 * @param {{wrapper: object, reader: object}|null} [kept] - The access a node a module kept is making (see
 *   {@link resolveEnforcedCaller}).
 * @param {object|null} [access=null] - The access the read is part of (see {@link beginAccess}).
 * @param {boolean} [listing=false] - Whether the key is being listed (`ownKeys`): a getter is withheld from a listing
 *   too, while its description is still given.
 * @returns {boolean} True when the key must be withheld.
 * @private
 */
function isReadRedacted(wrapper, prop, kept = null, access = null, listing = false) {
	const pm = wrapper.____slothlet.handlers?.permissionManager;
	if (!pm || !pm.isEnabled() || !pm.isReadGatingEnabled()) return false;
	// A function's own `name` and `length` are never withheld (see isBuiltinFunctionMember).
	if (isBuiltinFunctionMember(wrapper, prop)) return false;
	const impl = wrapper.____slothletInternal?.impl;
	// The non-object/function arm guards a wrapper whose impl is a primitive. Every wrapper the read
	// gate is consulted for is built over an object or a function — a primitive becomes a terminal value
	// and is gated at its parent instead — so the arm exists for a shape this path is not handed.
	/* v8 ignore next 2 */
	const desc =
		(impl && (typeof impl === "object" || typeof impl === "function") ? Objects.getOwnPropertyDescriptor(impl, prop) : undefined) ??
		Objects.getOwnPropertyDescriptor(wrapper, prop);
	if (!desc) return false;
	// A getter is listed only to a caller that may read its path (#747): what it answers is not known without running
	// it, and a read of it is refused to a caller the rules deny, so `Object.keys` and a spread leave it out as
	// `JSON.stringify` and `toJSON` do. Its description is still given, and running the getter it holds is refused.
	const isAccessor = listing && !("value" in desc) && typeof desc.get === "function";
	// A lazy folder that has not loaded holds nothing yet, and is no data: it is listed and described as the folder it
	// is once loaded, whatever the rules on its path say. What it holds is gated when it is read.
	if ("value" in desc && isUnloadedLazyNode(desc.value)) return false;
	const targetPath = memberPathOf(wrapper, prop);
	// An object member the rules leave the reader nothing of is listed no more than a value it may not read is.
	if (listing && "value" in desc && typeof prop === "string") {
		const member = unwrapLeafValue(desc.value);
		if (member !== null && typeof member === "object" && !isTerminalData(member)) {
			if (readsNothingBeneath(wrapper, targetPath, undefined, kept, access, member)) return true;
			// A module's own Proxy answers with the module's traps, so reading through it is a call of its node (#632): it
			// is listed only to a caller that may call its path, as a getter is (a rule level with the read and not the
			// call, such as `:write`, lists neither).
			return answersWithModuleCode(member) && !readGateDecision(wrapper, targetPath, undefined, kept, access, null, "call").allowed;
		}
	}
	if (
		!isAccessor &&
		(!("value" in desc) || (!isTerminalData(unwrapLeafValue(desc.value)) && !isPrivateFunctionMember(wrapper, prop, desc.value)))
	)
		return false;
	if (!readGateDecision(wrapper, targetPath, undefined, kept, access).allowed) return true;
	// Reading a getter runs it, which is a call of the module's code: it is listed only to a caller that may also call
	// its path, as running it is refused otherwise (a rule level with the read and not the call, such as `:write`).
	return isAccessor && !readGateDecision(wrapper, targetPath, undefined, kept, access, null, "call").allowed;
}

/**
 * Whether a node's impl is a primitive a node holding it answers in its place, as a file's primitive default export
 * is: a number, a string, a boolean, a bigint or a symbol.
 * @param {*} impl - The node's impl.
 * @returns {boolean} True for such a primitive.
 * @private
 */
function isHeldPrimitive(impl) {
	const kind = typeof impl;
	return kind === "string" || kind === "number" || kind === "boolean" || kind === "bigint" || kind === "symbol";
}

/**
 * The members a function node answers from its function rather than as api members (see the node's get trap), which
 * the api root answers the same way when its file's default export is a function.
 * @type {ReadonlySet<string>}
 * @private
 */
const ROOT_FUNCTION_ANSWERS = setFrom(["prototype", "toString", "name", "length"]);

/**
 * Whether a key of the api root is one its function answers itself (see {@link ROOT_FUNCTION_ANSWERS}): the root is a
 * function, and holds no api member by that name (a member the root's file exports under it is an ordinary member).
 * @param {object} slothlet - The instance.
 * @param {string|symbol} prop - The key.
 * @returns {boolean} True when it is.
 * @private
 */
function isRootFunctionAnswer(slothlet, prop) {
	if (typeof slothlet.api !== "function" || !SetMethods.has(ROOT_FUNCTION_ANSWERS, prop)) return false;
	return !Objects.getOwnPropertyDescriptor(slothlet.api, prop)?.enumerable;
}

/**
 * Whether the read being made is the host's own: a read the gate allows whatever the rules say, but for a
 * module-private member (see {@link readGateDecision}). The gate's answer for each member is then that one, and
 * the root's listing and descriptions take it without deciding the member by its rules.
 * @param {object} gate - The api root's stand-in for the gate (see {@link rootGate}).
 * @returns {boolean} True for the host.
 * @private
 */
function isHostRead(gate) {
	return resolveEnforcedCaller(gate, undefined).verdict === "allow";
}

/**
 * Unwrap a stored child value down to what a reader would ultimately receive.
 *
 * A materialized leaf may hold its terminal value behind a child UnifiedWrapper rather than
 * storing it raw — which of the two happens depends on mode and materialization state. The
 * gate must classify the underlying value either way, or the same export reads as terminal in
 * one mode and as a traversable namespace in another. A child *namespace* wrapper unwraps to
 * its object impl, which is correctly not terminal, so traversal stays ungated.
 *
 * @param {*} value - Stored child value.
 * @returns {*} The underlying value, with any wrapper layers removed.
 * @private
 */
function unwrapLeafValue(value) {
	let current = value;
	// Bounded: wrapper nesting is shallow, and the bound stops a cyclic impl from spinning.
	for (let depth = 0; depth < 8; depth++) {
		if (!current || (typeof current !== "object" && typeof current !== "function")) return current;
		// A wrapper is identified through the proxy registry, not `instanceof`: the proxy's
		// getPrototypeOf trap reports `null` for every non-array wrapper, so an instanceof check
		// silently misses them. `____slothletInternal` is likewise filtered on the proxy.
		// The hasOwn arm accepts a RAW (unproxied) wrapper. Everything reaching this walk came from the
		// registry, since wrappers are handed out only as proxies; the arm is a backstop for an internal
		// construction that has not been proxied yet.
		/* v8 ignore next */
		const inner = registeredWrapper(current) ?? (holdsWrapperRecord(current) ? current : null);
		if (!inner) return current;
		current = inner.____slothletInternal?.impl;
	}
	/* v8 ignore next — depth bound is a backstop; real wrapper chains never nest this deep. */
	return current;
}

/**
 * Whether a value holds the framework's internal record as its own, asked as `hasOwn` asks it — a Proxy's traps
 * included, as any ask of it is — except a proxy revoked after it was held: it refuses every ask, so the ask is
 * followed by the one ask of it a live Proxy's traps can neither answer nor refuse, and a proxy that refuses
 * that too is revoked, which is no wrapper (#2001). A live Proxy whose own trap threw is rethrown, as the ask
 * was before.
 * @param {*} value - The value.
 * @returns {boolean} Whether it holds the record.
 * @private
 *
 * @example
 * holdsWrapperRecord(layerOver(revokedProxy)); // false, where `hasOwn` threw
 */
function holdsWrapperRecord(value) {
	try {
		return Objects.hasOwn(value, "____slothletInternal");
	} catch (error) {
		if (isRevokedProxy(value)) return false;
		throw error;
	}
}

/**
 * Whether a value of a module's data serializes through a `toJSON` of its own (own or inherited), which
 * `JSON.stringify` calls in place of reading its members. Slothlet's own nodes and the language's own data (a `Date`)
 * are not: a node serializes through its own `toJSON`, and data is read as a value.
 * @param {*} value - A member's value.
 * @returns {boolean} True when the value's own code gives its serialized form.
 * @private
 */
function serializesItself(value) {
	if (value === null || typeof value !== "object" || isTerminalData(value) || resolveWrapper(value) !== null) return false;
	return typeof value.toJSON === "function";
}

/**
 * Every per-reader view, so a view handed to a leaf is recognised as slothlet's own (#597).
 * @type {WeakSet<object>}
 * @private
 */
const capturedViewSet = new WeakSet();

/**
 * Whether a function can be called with `new`. Asked by constructing a proxy whose construct trap answers in its
 * place: the proxy is constructible exactly when `fn` is, and nothing of `fn` is read or run to find out — not even
 * a node's `prototype`, which a class holds fixed, so a proxy cannot answer for it.
 * @param {Function} fn - The function.
 * @returns {boolean} True when `fn` is a constructor.
 * @private
 *
 * @example
 * isConstructor(class {}); // true
 * isConstructor(() => {}); // false
 */
function isConstructor(fn) {
	try {
		Reflect.construct(new NativeProxy(fn, { construct: () => ({}) }), []);
		return true;
	} catch {
		return false;
	}
}

/**
 * Inspect hooks the wrapper put on its proxy targets, so the proxy can leave them out of what it describes.
 * @type {WeakSet<Function>}
 * @private
 */
const INSPECT_HOOKS = new WeakSet();

/**
 * Record a function as one of the wrapper's inspect hooks.
 * @param {Function} hook - The hook.
 * @returns {Function} The hook.
 * @private
 */
function registerInspectHook(hook) {
	WeakSetMethods.add(INSPECT_HOOKS, hook);
	return hook;
}

/** The engine's own print, taken as this file loads: no caller's `inspect` is ever handed what a node fronts. */
const ENGINE_INSPECT = util.inspect;

/** The nodes being written out as text right now, each with whether the print met the node again. */
const textRendering = new WeakMap();

/** The print options of Node's `util.inspect` a module's ask may set, each as a primitive. */
const PRINT_OPTIONS = [
	"showHidden",
	"depth",
	"colors",
	"maxArrayLength",
	"maxStringLength",
	"breakLength",
	"compact",
	"sorted",
	"getters",
	"numericSeparator"
];

/**
 * Rewrite what a caller passed a display hook into what the print of a module's answer may be given, in place, so that
 * nothing the caller passed is handed an object of the print. Node calls `stylize` as a method of its print context,
 * which holds the objects being printed, so a caller's `stylize` and `sorted` are called with no `this`, with strings
 * only, and their answers are turned into what the print expects. Every other option is taken only as a primitive, and
 * the `inspect` is slothlet's own. `showProxy` and `customInspect` are fixed: otherwise the print would skip a node's
 * hook and read what stands behind the node.
 * @param {Array<*>} args - The hook's arguments (`depth`, `options`, `inspect`).
 * @returns {void}
 * @private
 */
function keepSafeArguments(args) {
	const depth = args[0];
	const given = args[1];
	const options = { showProxy: false, customInspect: true };
	if (given !== null && typeof given === "object") {
		for (let ofIndex = 0; ofIndex < PRINT_OPTIONS.length; ofIndex++) {
			const key = PRINT_OPTIONS[ofIndex];
			const value = given[key];
			if (value !== undefined && (value === null || (typeof value !== "object" && typeof value !== "function"))) options[key] = value;
		}
		const sorted = given.sorted,
			stylize = given.stylize;
		if (typeof sorted === "function")
			options.sorted = (first, second) => Number(Reflect.apply(sorted, undefined, [String(first), String(second)]));
		if (typeof stylize === "function")
			options.stylize = (value, style) => String(Reflect.apply(stylize, undefined, [String(value), String(style)]));
	}
	args[0] = depth === null || typeof depth === "number" ? depth : undefined;
	args[1] = options;
	args[2] = ENGINE_INSPECT;
}

/**
 * Refuse a direct call of a display hook for an array node where reading the hook off the node is refused: the same
 * member, the same decision (see enforceRead). A plain array holds no such member; one that does is read as any member it holds.
 * @param {object} wrapper - The node's wrapper, or the instance for the root.
 * @returns {void}
 * @throws {SlothletError} PERMISSION_DENIED when the rules refuse the reader that read.
 * @private
 */
function enforceArrayHookRead(wrapper) {
	const impl = wrapper.____slothletInternal?.impl;
	if (!Arrays.isArray(impl) || !wrapper.____slothlet.handlers?.permissionManager?.isEnabled?.()) return;
	if (!isArrayMember(impl, util.inspect.custom)) enforceRead(wrapper, util.inspect.custom, undefined);
}

/**
 * What a display hook's answer reads as in text, at the depth and with the options the ask passed.
 * @param {object} wrapper - The node's wrapper, or the instance for the root.
 * @param {Array<*>} args - The hook's arguments.
 * @param {function(): *} produce - Gives what is shown.
 * @returns {string} The text; `[Object]` when the reader is refused what the print reads.
 * @throws {SlothletError} PERMISSION_DENIED for a direct call on an array node the reader is refused (see
 * enforceArrayHookRead).
 * @private
 */
function asText(wrapper, args, produce) {
	keepSafeArguments(args);
	// A call with a `stylize` is a print (the engine passes one): it shows what the reader may read, as an object's does.
	if (typeof args[1].stylize !== "function") enforceArrayHookRead(wrapper);
	try {
		const shown = produce();
		if (typeof shown === "string") return shown;
		// A host with no print of its own (a browser) has a stand-in for `util.inspect`, which answers what it is
		// given: the answer is slothlet's own text there.
		if (!isNode) return typeof shown === "function" ? codeLabel(shown) : "[Object]";
		const options = { ...args[1] };
		let depth = args[0] === undefined ? args[1]?.depth : args[0];
		// The engine's print passes `stylize`, and past its depth limit the answer prints as the limit does. A hook
		// called directly is answered as plain JavaScript answers it: the value, printed at the default depth.
		if (depth < 0 && typeof args[1]?.stylize !== "function") {
			depth = undefined;
			delete options.depth;
		}
		if (depth !== undefined) options.depth = depth;
		return ENGINE_INSPECT(shown, options);
	} catch (error) {
		if (error?.code !== "PERMISSION_DENIED") throw error;
		return "[Object]";
	}
}

/**
 * A node's display for a module, or a reader that cannot be told: the one exit it leaves by, always as text, so no
 * such reader is handed the node's value or a copy of it. The engine's print of what is shown starts over in a print of
 * its own, so a repeat of the node inside it is marked here.
 * @param {object} wrapper - The node's wrapper.
 * @param {Array<*>} args - The hook's arguments.
 * @param {function(): *} produce - Gives what is shown.
 * @returns {string} The text.
 * @private
 */
function textAnswer(wrapper, args, produce) {
	const rendering = WeakMapMethods.get(textRendering, wrapper);
	if (rendering !== undefined) {
		rendering.repeated = true;
		return "[Circular *1]";
	}
	const state = { repeated: false };
	WeakMapMethods.set(textRendering, wrapper, state);
	try {
		const text = asText(wrapper, args, () => {
			const shown = produce();
			// A value's own hook can answer the node itself, which prints as the node's members.
			return shown !== null && (typeof shown === "object" || typeof shown === "function") && resolveWrapper(shown) === wrapper
				? wrapper.___inspectMembers()
				: shown;
		});
		return state.repeated ? `<ref *1> ${text}` : text;
	} finally {
		WeakMapMethods.delete(textRendering, wrapper);
	}
}

/**
 * Whether a wrapper belongs to an api tree that a restart() has since replaced (#504).
 *
 * @param {UnifiedWrapper} wrapper - Wrapper to test.
 * @returns {boolean} True when a newer tree is live and this wrapper's traps must forward to it.
 * @private
 *
 * @example
 * if (isRestartStale(wrapper)) return forwardToLiveTree();
 */
function isRestartStale(wrapper) {
	const slothlet = wrapper.____slothlet;
	const internal = wrapper.____slothletInternal;
	// A node a reload re-pointed forwards to the node at its path in whatever tree reads it (#1302): its epoch reads
	// below every live one, and no tree copy answers for it — the flag is what the copy-epoch checks read, since a
	// run's first tree copy is epoch -1 as well.
	if (internal.repointed === true) return true;
	// While copies hold trees of their own (#876), a node answers for the tree of the code reading it: the reading
	// code's tree is the one whose epoch it reads, so a node of any other tree forwards to the node at its path there.
	if (slothlet._treeCopies !== 0) {
		const epoch = internal.epoch;
		// The tree being built for the reader's set (a restart's, while it builds) answers as itself too.
		if (epoch === slothlet._treeEpoch || epoch === slothlet._buildEpoch) return false;
		// A node a borrowing run's root holds (#936) answers the run's own view reading through it as itself, and no other
		// reader: the rest forward to the view. A removed or invalidated one never answers as itself.
		if (
			slothlet._borrowers !== 0 &&
			internal.invalid !== true &&
			internal.removed !== true &&
			treeBorrow.answers(slothlet, wrapper, internal)
		)
			return false;
		// A copy kept for runs when the instance changed their start tree in place: that tree's nodes answer the runs as
		// themselves while they stand, and a removed one from the copy.
		return epoch !== slothlet._startTreeEpoch || internal.invalid === true || internal.removed === true;
	}
	return wrapper.____slothletInternal.epoch < slothlet._liveEpoch;
}

/**
 * Whether `prop` is a non-configurable own property of a proxy target. Proxy invariants tie the
 * answers for such a property to the target itself, so the forwarding traps report it from there.
 *
 * @param {object} target - Proxy target.
 * @param {string|symbol} prop - Property key.
 * @returns {boolean} True when the target owns `prop` non-configurably.
 * @private
 *
 * @example
 * isFixedOnTarget(function {}, "prototype"); // true
 */
function isFixedOnTarget(target, prop) {
	const descriptor = Reflect.getOwnPropertyDescriptor(target, prop);
	return descriptor !== undefined && descriptor.configurable === false;
}

/**
 * Whether `prop` is a canonical non-negative integer key (`"0"`, `"12"`), the keys an array-backed
 * wrapper answers from its current array rather than from the element wrappers it caches (#602).
 * Keys from `"4294967295"` up are not array indices, but the array holds them as ordinary own
 * properties, so answering them from the array reports them as the array itself does; the
 * target-based path would answer from the array the wrapper was built over, stale after a reload.
 * @param {string|symbol} prop - Property key.
 * @returns {boolean} True for an array index.
 * @private
 *
 * @example
 * isArrayIndex("3"); // true
 */
function isArrayIndex(prop) {
	return typeof prop === "string" && RegExpMethods.exec(/^(?:0|[1-9]\d*)$/, prop) !== null;
}

/**
 * Whether a key is a position of an array: a canonical index below 2^32 - 1. "4294967295" and above are
 * ordinary properties of the array, and a held member under one does not move.
 *
 * @param {string|symbol} key - Property key.
 * @returns {boolean} True for an array position.
 * @private
 *
 * @example
 * isPosition("2"); // true
 * isPosition("4294967295"); // false
 */
function isPosition(key) {
	return isArrayIndex(key) && Number(key) < 4294967295;
}

/**
 * Keys in the order an ordinary object lists its own (#971): array positions ascending, then the other string keys,
 * then symbols, each of those two kept in the order given, which is the order they were made.
 *
 * @param {Array<string|symbol>} keys - The keys, in the order they were made.
 * @returns {Array<string|symbol>} The same keys, ordered.
 * @private
 *
 * @example
 * ordinaryKeyOrder(["b", "2", Symbol.for("s"), "a", "0"]); // ["0", "2", "b", "a", Symbol(s)]
 */
function ordinaryKeyOrder(keys) {
	const positions = [];
	const strings = [];
	const symbols = [];
	for (let ofIndex = 0; ofIndex < keys.length; ofIndex++) {
		const key = keys[ofIndex];
		if (typeof key === "symbol") listPush(symbols, key);
		else if (isPosition(key)) listPush(positions, key);
		else listPush(strings, key);
	}
	ArrayMethods.sort(positions, (a, b) => Number(a) - Number(b));
	return concatLists(positions, strings, symbols);
}

/**
 * Whether a key is a position at or past an array shell's read-only `length`, which takes no write or definition.
 *
 * @param {object} target - The proxy target.
 * @param {string|symbol} prop - Property key.
 * @returns {boolean} True when the shell is an array whose `length` is read-only and `prop` is a position at or past it.
 * @private
 *
 * @example
 * isPastFixedLength(Object.defineProperty([1], "length", { writable: false }), "1"); // true
 */
function isPastFixedLength(target, prop) {
	if (!Arrays.isArray(target) || !isPosition(prop)) return false;
	return Reflect.getOwnPropertyDescriptor(target, "length")?.writable === false && Number(prop) >= target.length;
}

/**
 * Whether a definition must land on a proxy target as well as on the object that holds the member: the
 * target is sealed, holds the key non-configurably, or the definition leaves the key non-configurable.
 * An attribute the descriptor leaves out keeps the holder's current one, and is `false` for a new key,
 * as `Object.defineProperty` applies it; a non-configurable result must be reported from the target too.
 *
 * @param {object} target - Proxy target.
 * @param {object} holder - The object the member is defined on.
 * @param {string|symbol} prop - Property key.
 * @param {PropertyDescriptor} descriptor - Descriptor to define.
 * @returns {boolean} True when the target takes the definition as well.
 * @private
 *
 * @example
 * bindsTarget(shell, wrapper, "x", { value: 1 }); // true: a new key defined this way is non-configurable
 */
function definitionBindsTarget(target, holder, prop, descriptor) {
	if (!Reflect.isExtensible(target) || isFixedOnTarget(target, prop)) return true;
	if ("configurable" in descriptor) return descriptor.configurable === false;
	const current = Reflect.getOwnPropertyDescriptor(holder, prop);
	return current ? current.configurable === false : true;
}

/**
 * Whether `prop` is a non-configurable own property of a proxy target that takes no write: a data
 * property that is not writable, or an accessor without a setter (a frozen array's index or `length`).
 *
 * @param {object} target - Proxy target.
 * @param {string|symbol} prop - Property key.
 * @returns {boolean} True when the target owns `prop` non-configurably and refuses a write to it.
 * @private
 *
 * @example
 * isFixedReadOnly(Object.freeze([1]), "0"); // true
 */
function isFixedReadOnly(target, prop) {
	const descriptor = Reflect.getOwnPropertyDescriptor(target, prop);
	if (descriptor === undefined || descriptor.configurable) return false;
	return "value" in descriptor ? !descriptor.writable : descriptor.set === undefined;
}

/**
 * A value `util.inspect` shows as `text` itself, unquoted, as it shows a form such as `[Function: name]` inside an object.
 * @param {string} text - The text.
 * @returns {object} The label.
 * @private
 */
function inspectLabel(text) {
	return Objects.freeze(Objects.create(null, { [INSPECT_CUSTOM]: { value: () => text } }));
}

/**
 * What `this` is in the hook a node's value holds under `util.inspect.custom` (#1395). A node fronting a value a
 * module keeps whole (a class instance, a built-in, an emitter, a value grafted at runtime) runs it on the value
 * itself, whose state a proxy cannot read; any other node (a plain object, a function or a class) runs it on the
 * node, which holds the object's members, as a method called on it does. It is the one decision a method call makes
 * (see `liveReceiver` in `traps`), with the steps that go with it: a node of a run's own tree that holds members the
 * run gave it stays the receiver, and the runs open save the node before the hook runs on the value.
 * @param {object} wrapper - The node's wrapper.
 * @param {*} [thisArg] - What the hook was read through: the node, or a view of it.
 * @returns {*} The receiver.
 * @private
 */
function inspectReceiver(wrapper, thisArg = wrapper.____slothletInternal.proxy) {
	const receiver = liveReceiver(thisArg, wrapper);
	const impl = wrapper.____slothletInternal.impl;
	return receiver === impl ? layerUnderlying(impl) : receiver;
}

/**
 * Whether the node fronts the file's whole value — its `default` export — rather than a member of the file's
 * namespace (#1400): the export the node's value was loaded as is the file's `default` one.
 * @param {object} internal - The node's internal state.
 * @returns {boolean} True for a file's whole value.
 * @private
 *
 * @example
 * frontsWholeValue(node.____slothletInternal); // true for `export default {…}` of a file of its own
 */
function frontsWholeValue(internal) {
	const path = internal.exportPath;
	return Arrays.isArray(path) && path.length === 1 && path[0] === "default";
}

/**
 * What `this` is in a node's value's own inspect hook for a module's ask (#1400 #1401). A hook a realm-intrinsic
 * prototype supplies is the engine's own (URL, Headers and the rest): it reads the brand the value carries, which no
 * node does, so it runs on the value, as the value's own print does. The file's whole value runs it once on the node,
 * what the module is handed, whose members it holds. A member of a file's namespace runs it with the receiver plain
 * JS gives it: the node for a plain object, whose members the node holds, the value itself for a class instance,
 * whose own state no node carries (#1401).
 * @param {object} wrapper - The node's wrapper.
 * @param {Function} hook - The value's own hook.
 * @returns {*} The receiver.
 * @private
 *
 * @example
 * const receiver = inspectHookReceiver(wrapper, hook);
 * return Reflect.apply(hook, receiver, args);
 */
function inspectHookReceiver(wrapper, hook) {
	const internal = wrapper.____slothletInternal;
	const impl = internal.impl;
	if (impl !== null && typeof impl === "object" && !util.types.isProxy(impl)) {
		const implProto = Reflect.getPrototypeOf(impl);
		if (implProto !== null && implProto !== Objects.prototype && isIntrinsic(implProto) && impl[util.inspect.custom] === hook) return impl;
	}
	if (frontsWholeValue(internal)) return internal.proxy;
	return inspectReceiver(wrapper);
}

/**
 * A function named as `hook` is, which returns the receiver it is called on.
 * @param {Function} hook - The hook the function stands in for.
 * @returns {Function} The function.
 * @private
 */
function returningThis(hook) {
	const stand = function () {
		return this;
	};
	Objects.defineProperty(stand, "name", { __proto__: null, value: hook.name, configurable: true });
	return stand;
}

/**
 * A prototype for a members object to stand on, that answers the engine's own display hook with none, so the engine
 * names the object by its constructor and runs no hook of the value's on a receiver that is not the value (#1400).
 * @param {object} proto - The value's prototype.
 * @returns {object} The prototype to stand on.
 * @private
 */
function labelProto(proto) {
	const shownProto = Objects.create(proto);
	Reflect.defineProperty(shownProto, INSPECT_CUSTOM, {
		__proto__: null,
		value: undefined,
		writable: true,
		enumerable: false,
		configurable: true
	});
	return shownProto;
}

/**
 * The enumerable accessors an engine value holds on the engine's own prototypes (`URL`'s `href`, `origin`, ...), in
 * the order plain JS prints them, up the chain from the value's prototype.
 * @param {object} impl - The value.
 * @returns {Array<string>} The keys.
 * @private
 */
function engineAccessorKeys(impl) {
	const keys = [];
	for (let link = Reflect.getPrototypeOf(impl); link !== null && link !== Objects.prototype; link = Reflect.getPrototypeOf(link)) {
		if (!isIntrinsic(link)) continue;
		const own = Reflect.ownKeys(link);
		for (let ofIndex = 0; ofIndex < own.length; ofIndex++) {
			const key = own[ofIndex];
			if (typeof key === "symbol" || ArrayMethods.includes(keys, key)) continue;
			const descriptor = Objects.getOwnPropertyDescriptor(link, key);
			if (descriptor?.enumerable && ("get" in descriptor || "set" in descriptor)) listPush(keys, key);
		}
	}
	return keys;
}

/**
 * Whether a value is one of the engine's own: a kind the engine brands, or one with the realm's prototype anywhere in
 * its chain (a subclass of `URL` is one).
 * @param {object} value - The value.
 * @returns {boolean} Whether it is.
 * @private
 */
function isEngineValue(value) {
	if (dataKind(value) !== null) return true;
	for (let link = Reflect.getPrototypeOf(value); link !== null && link !== Objects.prototype; link = Reflect.getPrototypeOf(link))
		if (isIntrinsic(link)) return true;
	return false;
}

/**
 * What the reader may read of an engine value, shown as the value's class holds it: the accessors the engine prints,
 * read through the node so the reader's rules gate each, on a prototype that carries the class's name. A member the
 * reader is refused is left out, and `refused` says one was.
 * @param {object} wrapper - The node's wrapper.
 * @param {object} impl - The value.
 * @returns {{shown: object, refused: boolean}} The members object and whether a member was refused.
 * @private
 */
function engineMembersShown(wrapper, impl) {
	const apiPath = String(wrapper.____slothletInternal.apiPath ?? "");
	const layer = labelProto(Reflect.getPrototypeOf(impl));
	const shown = Objects.create(layer);
	let refused = false;
	const keys = engineAccessorKeys(impl);
	// The members object is no instance of the engine's class, so an accessor of the class's the reader is refused
	// would throw when read through it, and the engine's print reads `href`, `protocol`, `auth` and `path` to tell a
	// URL from other objects, with no brand check on some Node versions (24.15). Each accessor answers nothing on
	// the layer under the members, off the members shown; `auth` and `path` answer something so no URL print is
	// taken for them.
	for (let ofIndex = 0; ofIndex < keys.length; ofIndex++)
		Reflect.defineProperty(layer, keys[ofIndex], {
			__proto__: null,
			value: undefined,
			writable: true,
			enumerable: false,
			configurable: true
		});
	if (ArrayMethods.includes(keys, "href")) {
		Reflect.defineProperty(layer, "auth", { __proto__: null, value: null, writable: true, enumerable: false, configurable: true });
		Reflect.defineProperty(layer, "path", { __proto__: null, value: null, writable: true, enumerable: false, configurable: true });
	}
	for (let ofIndex = 0; ofIndex < keys.length; ofIndex++) {
		// The member's read is the reader's, held to the rules at the member's own path.
		if (!readGateDecision(wrapper, `${apiPath}.${keys[ofIndex]}`).allowed) {
			refused = true;
			continue;
		}
		try {
			Reflect.defineProperty(shown, keys[ofIndex], {
				__proto__: null,
				value: impl[keys[ofIndex]],
				writable: true,
				enumerable: true,
				configurable: true
			});
		} catch {
			// A value that carries the engine's prototype without its brand answers none of it; that is no refusal.
		}
	}
	return { shown, refused };
}

/**
 * Run a node's value's own inspect hook and give what `util.inspect` is to format. A hook that answers the node
 * itself would have the engine format the node's empty target, so the node's members are shown instead, as the object
 * shows its own: a hook held as an enumerable member is listed as one that returns its receiver, so it does not run
 * again on the members, and a function node shows them on its function's form.
 * @param {object} wrapper - The node's wrapper.
 * @param {Function} hook - The hook.
 * @param {*} receiver - What `this` is in it.
 * @param {Array<*>} args - The hook's arguments.
 * @returns {*} What is shown.
 * @private
 */
function ownHookShown(wrapper, hook, receiver, args) {
	const internal = wrapper.____slothletInternal;
	// A reader refused a member of one of the engine's own values is shown the members its rules let it read, whatever
	// the value's own hook would print: the built-in's hook prints the state it holds, the refused member among it.
	if (wrapper.___inspectReaderIsModule()) {
		const held = isCompositionLayer(internal.impl) ? layerUnderlying(internal.impl) : internal.impl;
		if (held !== null && typeof held === "object" && !util.types.isProxy(held) && isEngineValue(held)) {
			const engineShown = engineMembersShown(wrapper, held);
			if (engineShown.refused) return engineShown.shown;
		}
	}
	let result = Reflect.apply(hook, receiver, args);
	// A hook that answers the value it ran on hands a module the node instead: the receiver, the value under the node
	// and a view of the node are all the node to the reader, whose own hold of the value is the node (#1400 #1401). What
	// is printed is what plain JS prints for that value, with no hook run again.
	if (result !== null && wrapper.___inspectReaderIsModule()) {
		const underlying = isCompositionLayer(internal.impl) ? layerUnderlying(internal.impl) : internal.impl;
		if (
			result === receiver ||
			result === internal.impl ||
			result === underlying ||
			((typeof result === "object" || typeof result === "function") && resolveWrapper(result) === wrapper)
		) {
			if (underlying !== null && typeof underlying === "object" && !util.types.isProxy(underlying)) {
				if (isEngineValue(underlying)) {
					// A reader refused a member of the value is shown the members its rules let it read, as the engine's print
					// would show the member it was refused.
					const engineShown = engineMembersShown(wrapper, underlying);
					if (engineShown.refused) return engineShown.shown;
					// A value that carries the engine's prototype without its brand cannot be printed by the engine; it is shown as members.
					try {
						return (typeof args[2] === "function" ? args[2] : util.inspect)(underlying, args[1]);
					} catch {
						// Falls through to the node below.
					}
				} else if (isClassInstance(underlying)) {
					const instanceMembers = wrapper.___inspectMembers();
					// Printed here, as text: an object on the class's prototype handed back would be taken for a value
					// to hand out, and shown as the node it fronts, where plain JS names the class.
					return (typeof args[2] === "function" ? args[2] : util.inspect)(
						stableShown(underlying, instanceMembers, () => membersOnInstance(instanceMembers, underlying)),
						args[1]
					);
				}
			}
			result = internal.proxy;
		}
	}
	if (result === null || result !== internal.proxy) return result;
	const members = wrapper.___inspectMembers();
	// Held as the other displays are, while the members stand: a node that reads as itself through a member is shown as
	// the very object the render is walking, which marks the repeat (see stableShown).
	const listed = () => {
		const shown = {};
		for (let ofIndex = 0, ofList = Reflect.ownKeys(members); ofIndex < ofList.length; ofIndex++)
			shown[ofList[ofIndex]] = members[ofList[ofIndex]];
		if (hasOwn(shown, INSPECT_CUSTOM)) shown[INSPECT_CUSTOM] = returningThis(hook);
		return shown;
	};
	if (typeof internal.impl !== "function") return stableShown(internal.impl ?? wrapper, members, listed);
	const shownImpl = isCompositionLayer(internal.impl) ? layerUnderlying(internal.impl) : internal.impl;
	if (Reflect.ownKeys(members).length === 0) return codeLabel(shownImpl);
	return stableShown(internal.impl ?? wrapper, members, () => membersOnForm(shownImpl, listed()));
}

/**
 * What a node shows to `util.inspect`: its members for a namespace, its function form for a lazy node not loaded yet,
 * and otherwise its value — which, to a module, is never the module's runnable code (#632). A function or an object
 * holding code is shown to a module as its form instead (see {@link inspectSafe}), so a hook a module reads
 * and calls does not hand it the function behind the node, nor a class's inherited statics.
 * @param {object} wrapper - The node's wrapper.
 * @param {Array<*>} args - The hook's arguments (`depth`, `options`, `inspect`).
 * @param {boolean} [forModule] - Show it as to a module, whoever is reading.
 * @param {boolean} [asText] - Write it out as text, as a module asking is answered.
 * @returns {*} What is shown.
 * @private
 */
/**
 * The members of a node shown on a form of the value's own: an instance of a class shows as the class it is, as
 * plain JS prints one and as the members object a view's walk builds does, so a print through the node's own
 * showing keeps the class's name (#1400). Any other value's members show as they are.
 * @param {object} members - The node's members, as the ask read them.
 * @param {*} impl - The value the node fronts.
 * @returns {object} What is shown.
 * @private
 */
function membersOnInstance(members, impl) {
	// An object with no prototype shows as one, as plain JS labels it: the members show on a form of their own that has none either.
	if (impl !== null && typeof impl === "object" && !util.types.isProxy(impl) && Reflect.getPrototypeOf(impl) === null) {
		const bare = Objects.create(null);
		for (let ofIndex = 0, ofList = Reflect.ownKeys(members); ofIndex < ofList.length; ofIndex++) {
			const key = ofList[ofIndex];
			Reflect.defineProperty(bare, key, { __proto__: null, ...Reflect.getOwnPropertyDescriptor(members, key), configurable: true });
		}
		return bare;
	}
	if (impl === null || typeof impl !== "object" || util.types.isProxy(impl) || !isClassInstance(impl)) return members;
	const proto = Reflect.getPrototypeOf(impl);
	if (proto === null || proto === Objects.prototype) return members;
	// The prototype is carried only when nothing of its own would reach the reader through it: every member the
	// chain holds beside the class's tag is already one of the members the walk read for this reader, so the
	// inheritance adds the class's name and nothing more. Where the chain holds more, the members show as they
	// are — carrying the prototype would put members under the showing that no read of the node was gated for
	// (#632), a method of the class's among them.
	for (let link = proto; link !== null && link !== Objects.prototype; link = Reflect.getPrototypeOf(link)) {
		const keys = Reflect.ownKeys(link);
		for (let ofIndex = 0; ofIndex < keys.length; ofIndex++) {
			const key = keys[ofIndex];
			if (key === Symbol.toStringTag || key === INSPECT_CUSTOM) continue;
			if (hasOwn(members, key)) continue;
			const descriptor = Objects.getOwnPropertyDescriptor(link, key);
			if (descriptor !== undefined && (descriptor.enumerable || typeof key === "symbol")) return members;
		}
	}
	// A class whose tag is a getter never has it run for the members' label (#1400): the members show on a
	// prototype of their own that answers the tag with none, so the class shows by its constructor's name,
	// which reads the same, and the getter stays unrun for whoever is printed to. A tag the class holds as a
	// value is read as it is, which runs no code of anyone's.
	// The value's own display hook is answered with none as well: the members are not the value, so the hook never
	// runs on them, and the engine names them by the class from the constructor.
	const shownProto = labelProto(proto);
	{
		let link = proto;
		while (link !== null && link !== Objects.prototype) {
			const tag = Objects.getOwnPropertyDescriptor(link, Symbol.toStringTag);
			if (tag !== undefined) {
				if ("get" in tag || "set" in tag) {
					Reflect.defineProperty(shownProto, Symbol.toStringTag, {
						__proto__: null,
						value: undefined,
						writable: true,
						enumerable: false,
						configurable: true
					});
				}
				break;
			}
			link = Reflect.getPrototypeOf(link);
		}
	}
	const shown = Objects.create(shownProto);
	for (let ofIndex = 0, ofList = Reflect.ownKeys(members); ofIndex < ofList.length; ofIndex++) {
		const key = ofList[ofIndex];
		Reflect.defineProperty(shown, key, { __proto__: null, ...Reflect.getOwnPropertyDescriptor(members, key), configurable: true });
	}
	return shown;
}

function inspectShown(wrapper, args, forModule = wrapper.___inspectReaderIsModule(), asText = forModule) {
	if (asText) return textAnswer(wrapper, args, () => shownValue(wrapper, args, forModule, asText));
	return shownValue(wrapper, args, forModule, asText);
}

/**
 * What {@link inspectShown} shows, before a module's answer is written out as text.
 * @param {object} wrapper - The node's wrapper.
 * @param {Array<*>} args - The hook's arguments.
 * @param {boolean} forModule - Whether a module, or a reader that cannot be told, is shown it.
 * @param {boolean} asText - Whether it is written out as text afterwards.
 * @returns {*} What is shown.
 * @private
 */
function shownValue(wrapper, args, forModule, asText) {
	const internal = wrapper.____slothletInternal;
	// A reference kept from before the node's folder loaded stands for the node at its path, which its reads
	// answer once that node has loaded: so does its print (#1400). One still waiting shows the waiting form.
	if (internal.mode === "lazy" && !internal.state.materialized && (internal.impl === null || internal.impl === undefined)) {
		const at = nodeAtPath(wrapper.____slothlet, String(internal.apiPath ?? ""));
		const atWrapper = at === null ? null : resolveWrapper(at);
		const atInternal = atWrapper?.____slothletInternal;
		if (
			atWrapper !== null &&
			atWrapper !== wrapper &&
			atInternal !== null &&
			atInternal !== undefined &&
			atInternal.impl !== null &&
			atInternal.impl !== undefined &&
			atInternal.state?.materialized
		) {
			return inspectShown(atWrapper, args, forModule, asText);
		}
	}
	// A hook the node's value holds under the symbol is the value's own (#1285): the ask of the value runs it,
	// as plain JS answers it — Node reads the hook off a proxy's target, so the target's display hook hands the
	// ask to it. A module's ask runs it the same way the view's does (#1400): a reader that may read and call
	// the node is shown what the value answers, the hook run once on the node, whoever the value belongs to,
	// as plain JS runs it on the value it prints; one that may not is shown the members, the hook unrun, as
	// before (#632), and a reader that cannot be told counts as one. The hook never runs on the value itself
	// for a module's ask: what the module is handed is the node, and a class instance's own state is no
	// module's to read (#1395).
	{
		const own = wrapper.___valueInspectHook();
		// A proxy revoked after it was held answers nothing — the ask above is what proved it, and the one ask of
		// it a live proxy's traps cannot answer or refuse decided it (#2001) — so the node shows the text plain
		// JavaScript shows: `util.inspect` prints a revoked proxy `<Revoked Proxy>`, as it prints the value a
		// plain object holds. Every later ask of the value — the members, the prototype — would throw, so the
		// label is what is shown, for a module's ask as for the host's, and it runs nothing.
		if (own === VALUE_REVOKED) return inspectLabel("<Revoked Proxy>");
		// A value revoked after it was held (#2001) that the hook ask did not reach — one a layer of the
		// build's now stands over, whose traps answer for it — shows the text plain JavaScript shows: the
		// ask is the one of the value itself a live proxy's traps cannot answer or refuse, and it runs none.
		{
			const revokedImpl = internal.impl;
			if (
				revokedImpl !== null &&
				revokedImpl !== undefined &&
				(typeof revokedImpl === "object" || typeof revokedImpl === "function") &&
				util.types.isProxy(revokedImpl) &&
				isRevokedProxy(revokedImpl)
			)
				return inspectLabel("<Revoked Proxy>");
		}
		if (own !== null) {
			if (!forModule) return ownHookShown(wrapper, own, inspectReceiver(wrapper), args);
			try {
				enforceCodeMember(wrapper, own, null);
				// A module's ask runs the hook once, with the receiver the reader's hold of the value answers it
				// with (#1400 #1401): the node for the file's whole value and for a plain object's members, the
				// value itself for a class instance's own state and for the engine's own print (see
				// inspectHookReceiver).
				return ownHookShown(wrapper, own, inspectHookReceiver(wrapper, own), args);
			} catch (error) {
				if (error?.code !== "PERMISSION_DENIED") throw error;
			}
		}
	}
	// A built-in of the engine's own prints as Node formats the value (#1400): a kind the engine brands, or one whose
	// prototype is the realm's (URL, Headers, Map...), as plain JS prints it, for a reader that may read the node. A
	// reader refused the node is shown the members its rules let it read, as below (#1400).
	{
		const impl = internal.impl;
		if (forModule && impl !== null && typeof impl === "object" && !util.types.isProxy(impl)) {
			const proto = Reflect.getPrototypeOf(impl);
			if (dataKind(impl) !== null || (proto !== null && proto !== Objects.prototype && isIntrinsic(proto))) {
				if (readGateDecision(wrapper, String(internal.apiPath ?? "")).allowed) {
					// A reader refused a member of the built-in is shown the members its rules let it read.
					const engineShown = engineMembersShown(wrapper, impl);
					if (engineShown.refused) return engineShown.shown;
					return (typeof args[2] === "function" ? args[2] : util.inspect)(impl, args[1]);
				}
			}
		}
	}
	const childKeys = filterList(Objects.keys(wrapper), (k) => !isFrameworkReservedKey(k));
	// A class instance the node holds as it is holds every member written or defined through the node (see
	// definesOnInstance): it is shown as the instance, below, as it was before anything was written (#971).
	if (childKeys.length > 0 && !internal.isCallable && !definesOnInstance(wrapper)) {
		const members = wrapper.___inspectMembers();
		return stableShown(internal.impl ?? wrapper, members, () => membersOnInstance(members, internal.impl));
	}
	// A lazy node not loaded yet shows as the function stand-in it is, `[Function: name]` — the form a module's view of
	// it shows (#824) — not as the Proxy around it, which `util.inspect` prints as `Proxy([Function: name])`. Its members
	// are not read: reading them would load it. A node on an object shell that holds nothing (a loaded node removed, #811) shows what it holds, as eager's
	// does: one that showed itself would be asked again by an inspector that inspects what a hook returns, without end.
	// impl is always null (not undefined) at this point; the || undefined branch is never evaluated.
	/* v8 ignore next */
	const unloaded = internal.mode === "lazy" && !internal.state.materialized && (internal.impl === null || internal.impl === undefined);
	if (unloaded && typeof internal.proxy === "function") {
		const name = ArrayMethods.pop(splitText(String(internal.apiPath ?? ""), "."));
		return inspectLabel(name ? `[Function: ${name}]` : "[Function (anonymous)]");
	}
	// A function the node composed its members onto is a layer, which `util.inspect` would show as its bare shell: it is
	// shown by its form and members, as to a module.
	const layered = isCompositionLayer(internal.impl) && typeof internal.impl === "function";
	// A function node holding members of its own, beside its function's, shows them with its form, as a function shows
	// the members written onto it (#971): its function alone would leave them out.
	const holdsOwnMembers = typeof internal.impl === "function" && childKeys.length > 0;
	if (
		!layered &&
		!holdsOwnMembers &&
		(!forModule || !memberHoldsCode(internal.impl, searchDepth(wrapper.____slothlet) + 1, searchBudget(wrapper.____slothlet)))
	)
		// The value as it is: to a module, only when its rules let it read the node.
		return forModule && !readGateDecision(wrapper, String(internal.apiPath ?? "")).allowed ? "[Object]" : internal.impl;
	// The node's own members, read through it as the module reading them may.
	if (typeof internal.impl !== "function") {
		const members = wrapper.___inspectMembers();
		return stableShown(internal.impl ?? wrapper, members, () => membersOnInstance(members, internal.impl));
	}
	const shownImpl = layered ? layerUnderlying(internal.impl) : internal.impl;
	const members = wrapper.___inspectMembers();
	if (Objects.keys(members).length === 0) return codeLabel(shownImpl);
	// A function or class shows its members on a form of its own kind: `util.inspect` renders the form the way it
	// renders the same function with the same members in plain JS — the members' expansion at the caller's depth,
	// its line breaking, its colors and its cycle markers all carried (#971, #1286). A member named as one of the
	// function's own keys cannot go onto the form at all (#1275): there the label and members are composed as base
	// did. A member reaching the node again while that composition runs answers with the very members object the
	// composition is walking: the ask is in the render's seen-set already, so the engine marks the repeat, where a
	// form built again would print the whole node a second time and rename the label with the member (#1306).
	const collides = formCollides(members);
	const composing = WeakMapMethods.get(inspectComposing, wrapper);
	if (composing !== undefined) return composing;
	if (!collides) return stableShown(internal.impl ?? wrapper, members, () => membersOnForm(shownImpl, members));
	WeakMapMethods.set(inspectComposing, wrapper, members);
	try {
		const options = args[1],
			inspect = args[2];
		return `${codeLabel(shownImpl)} ${(typeof inspect === "function" ? inspect : util.inspect)(members, options)}`;
	} finally {
		WeakMapMethods.delete(inspectComposing, wrapper);
	}
}

// What each node last showed to `util.inspect`, keyed by the node's impl: the object shown, with the keys and the
// values it was built from. An ask hands back the object it built before only while the node's members are exactly
// what that object was built from — the same keys, in the same order, each holding the same value — and builds it
// again from the members as they are now when anything differs (#1275). The hook used to hand `util.inspect` a
// fresh object for every ask, so a node that reads as itself through a member (a folder whose only file composes as
// the folder) was never seen twice and the render ran on until the stack ran out, where plain JS prints `[Circular *N]`.
// Within one render nothing changes, so a node asked for twice hands back the very object the render is walking,
// which Node's own cycle detection marks, with the depth, the line breaking and the `[Circular *N]` / `<ref *N>`
// markers plain JS gets. Across renders any change rebuilds, so a render always shows the node as it is now, and
// one unchanged shows the same object again, which costs nothing and marks nothing. Nothing here lives by the
// clock: there is no state to clear, so a nested `util.inspect` a user's own `[inspect.custom]` makes needs
// nothing special, and prints what it was asked for in full, as its own traversal has seen nothing yet.
const inspectShownCache = new WeakMap();

// The members object each composed label-and-members text is being built over right now, keyed by the node: a
// nested ask of one answers with that very object, which the render walking it has in its seen-set, so Node's own
// cycle detection marks the repeat, where the composition would compose without end (#1275) and a form built again
// would print the whole node a second time (#1306). The entry is taken while a composition runs and given back when
// it returns; nothing lives across asks, so there is nothing to clear between renders.
const inspectComposing = new WeakMap();

/**
 * What a node shows to `util.inspect`, the object of its members it built last, reused while the members are what
 * it was built from (see {@link inspectShown}).
 * @param {object} key - What the showing belongs to: the node's impl, or the node when it has none yet.
 * @param {object} members - The node's members, as this ask read them.
 * @param {Function} make - Builds what is shown from the members.
 * @returns {object} What the node shows.
 * @private
 *
 * @example
 * stableShown(internal.impl ?? wrapper, members, () => members); // the members themselves, held while they stand
 */
function stableShown(key, members, make) {
	const cached = WeakMapMethods.get(inspectShownCache, key);
	if (cached !== undefined && shownMembersUnchanged(cached, members)) return cached.shown;
	const shown = make(members);
	WeakMapMethods.set(inspectShownCache, key, { shown, keys: Reflect.ownKeys(members), values: members });
	return shown;
}

/**
 * Whether `members` are exactly what a cached showing was built from: the same own keys, in the same order, each
 * holding the same value (see {@link stableShown}).
 * @param {{keys: Array<string|symbol>, values: object}} cached - The showing's keys and the members it came from.
 * @param {object} members - The members as this ask read them.
 * @returns {boolean} True when nothing differs.
 * @private
 */
function shownMembersUnchanged(cached, members) {
	const keys = Reflect.ownKeys(members);
	if (keys.length !== cached.keys.length) return false;
	for (let ofIndex = 0; ofIndex < keys.length; ofIndex++) {
		const key = keys[ofIndex];
		// `Objects.is`, so a member holding NaN compares equal to itself, as the render shows it (#1275).
		if (key !== cached.keys[ofIndex] || !Objects.is(members[key], cached.values[key])) return false;
	}
	return true;
}

/**
 * What an inspection's members hold for a member whose value is the node's own value or an ancestor node's own value
 * (#1420): that node itself, so the render walking the node meets an object it has shown already and its own cycle
 * detection marks the repeat, the way `stableShown` hands a node asked for twice the very object it is walking
 * (#1275). A member handed as a node collapses when the node's own value, or an ancestor node's, is what it holds; a
 * plain (non-instance, non-proxy) value handed unwrapped collapses the same way when it is that same object. A
 * self-referring object assigned at the api root therefore prints its cycle once, and a deep render finishes, where
 * plain JS prints the cycle and an exported one already prints it. Reached through a plain value or an array, the
 * same holds for an array's elements, which the array's own listing collapses the way a member is. A plain value
 * a node holds, a Map, a Set or a typed array shows as the read hands it, and nothing but what the inspection shows
 * changes.
 * @param {object} wrapper - The node being inspected.
 * @param {*} value - What the member read handed.
 * @param {object|null} [context=null] - The ask's collapse context (see {@link memberShownContext}), when the
 *   caller built it already for a listing that asks per member; one is built for the ask when it is not given.
 * @returns {*} The value to show.
 * @private
 *
 * @example
 * const s = { v: 1 }; s.self = s; api.s = s;
 * util.inspect(api.s, { depth: null }); // `<ref *1> { v: 1, self: [Circular *1] }`, as the plain value prints
 * const o = { a: 1, kids: [] }; o.kids.push({ i, up: o }); api.r = o;
 * util.inspect(api.r, { depth: 10 }); // `[Circular *1]` where `up` leads back, as the plain value prints
 */
function inspectMemberShown(wrapper, value, context = null) {
	const childWrapper = resolveWrapper(value);
	let source;
	if (childWrapper) {
		const internal = childWrapper.____slothletInternal;
		source = internal.sourceValue ?? internal.impl;
	} else {
		// The read handed the member's value itself — the original object, where the node holds a copy of it
		// (#1891). The identity the collapse matches by is the value as it was handed, compared by value identity
		// against the node's own value and an ancestor node's below, never by key or path names.
		source = value;
	}
	// A plain data value only: a class instance's member read is the node it reads as already (#1375), and a Proxy's
	// display is its own (#1285).
	if (source === null || typeof source !== "object" || util.types.isProxy(source)) return value;
	if (!Arrays.isArray(source)) {
		const proto = Objects.getPrototypeOf(source);
		if (proto !== null && proto !== Objects.prototype) return value;
	}
	const path = String(wrapper.____slothletInternal.apiPath ?? "");
	if (path === "") return value;
	if (context === null) context = memberShownContext(wrapper);
	// The node itself: a member whose value is the node's own value (`o.self = o`) shows as the node itself, where
	// the read's fresh view below the node prints the node a second time (#1420). When the node is the value passed
	// to util.inspect, the proxy returned is the object the render has in its seen-set already, so Node's own cycle
	// detection marks the repeat.
	const node = shownNodeFor(context, source);
	if (node === null) {
		// The member is a node handed whole, shown as itself: the render descends into it, and its own ask walks the
		// path above it from the root — the one walk per ask (#1845).
		return value;
	}
	return node;
}

/**
 * The collapse one ask of {@link inspectMemberShown} matches by: the node's own value, as the read hands it, as the
 * node's impl is, and as the value the impl is a copy of (#1891), each against the node's proxy; and the same three
 * for every node above it on the api path, nearest first, each against that node's proxy. Built once per ask and
 * carried through the collapse's recursion, so a deep display does not walk the node's path again for every member
 * or every entry (#1845).
 * @param {object} wrapper - The node being inspected.
 * @returns {{wrapper: object, proxy: object, own: Array<*>, ancestors: Array<{proxy: object, own: Array<*>}>}} The context.
 * @private
 *
 * @example
 * const context = memberShownContext(wrapper); // built once, then per member: inspectMemberShown(wrapper, value, context)
 */
function memberShownContext(wrapper) {
	const internal = wrapper.____slothletInternal;
	const impl = internal.impl;
	const original = copySourceOf(impl) ?? impl;
	const own = [internal.sourceValue, original, impl === null || impl === undefined ? null : layerUnderlying(impl)];
	// The path is walked once, from the root: the tree is the one record, and nothing above the node is held across
	// asks (#1845). One pass down the segments — each node on the way is an ancestor of the node asked for.
	const ancestors = [];
	const segments = splitText(String(internal.apiPath ?? ""), ".");
	if (segments.length > 1) {
		const slothlet = wrapper.____slothlet;
		let current = slothlet?.api;
		let throughRoot = false;
		// The api path of the member the pass is at, built as it goes down.
		let prefix = "";
		const chain = [];
		try {
			for (let at = 0; at < segments.length - 1; at++) {
				prefix = at === 0 ? segments[0] : `${prefix}.${segments[at]}`;
				const holder = resolveWrapper(current) ?? current;
				if (holder === null || (typeof holder !== "object" && typeof holder !== "function")) break;
				if (util.types.isProxy(holder)) {
					if (current !== slothlet.api) break;
					throughRoot = true;
				}
				const descriptor = Reflect.getOwnPropertyDescriptor(holder, segments[at]);
				if (!descriptor || !("value" in descriptor)) break;
				current = descriptor.value;
				const node = resolveWrapper(current);
				if (node === null) continue;
				// A root read through the api's own Proxy has to land on the node whose path is the prefix asked for.
				if (throughRoot && String(node.____slothletInternal.apiPath ?? "") !== prefix) continue;
				listPush(chain, node);
			}
		} catch {
			// A tree that refuses to be read has no ancestors to offer.
		}
		// Nearest first, the order the collapse matches by.
		for (let at = chain.length - 1; at >= 0; at--) {
			const ancestorInternal = chain[at].____slothletInternal;
			const ancestorImpl = ancestorInternal?.impl;
			// The original the ancestor's node was built from: a cloned node's impl is a copy, whose origin (#484) is the
			// value the member's node was built from.
			const ancestorOriginal = copySourceOf(ancestorImpl) ?? ancestorImpl;
			listPush(ancestors, {
				proxy: ancestorInternal?.proxy,
				own: [
					ancestorInternal?.sourceValue,
					ancestorOriginal,
					ancestorImpl === null || ancestorImpl === undefined ? null : layerUnderlying(ancestorImpl)
				]
			});
		}
	}
	return { wrapper, proxy: internal.proxy, own, ancestors };
}

/**
 * The node whose value `source` is: the node the ask is for when one of its three values is it, else the nearest
 * node above it that holds it (see {@link memberShownContext}). Its proxy is what the render shows, the object it
 * has in its seen-set already, so its own cycle detection marks the repeat (#1420 #1275).
 * @param {{proxy: object, own: Array<*>, ancestors: Array<{proxy: object, own: Array<*>}>}} context - The ask's collapse context.
 * @param {*} source - The value as the read handed it.
 * @returns {object|null} The node's proxy, or null when no node holds it.
 * @private
 *
 * @example
 * shownNodeFor(context, wrapper.____slothletInternal.impl); // the node's own proxy
 */
function shownNodeFor(context, source) {
	const own = context.own;
	for (let ofIndex = 0; ofIndex < own.length; ofIndex++) if (own[ofIndex] === source) return context.proxy;
	for (let ofIndex = 0, ofList = context.ancestors; ofIndex < ofList.length; ofIndex++) {
		const ancestor = ofList[ofIndex];
		const ancestorOwn = ancestor.own;
		for (let at = 0; at < ancestorOwn.length; at++) if (ancestorOwn[at] === source) return ancestor.proxy;
	}
	return null;
}

/**
 * Whether a member of `members` shares a name with a key a function carries of its own (`prototype`, `name`,
 * `length`, `arguments`, `caller`), where the form cannot take the member without losing the function's own, and
 * the label and members are composed as base did instead (#1275).
 * @param {object} members - The node's members, as `___inspectMembers` built them.
 * @returns {boolean} True when a member collides.
 * @private
 */
function formCollides(members) {
	const keys = Reflect.ownKeys(members);
	for (let ofIndex = 0; ofIndex < keys.length; ofIndex++)
		for (let at = 0; at < INSPECT_FORM_KEYS.length; at++) if (keys[ofIndex] === INSPECT_FORM_KEYS[at]) return true;
	return false;
}

/** The keys a function carries of its own, which a form carrying members cannot take (see {@link formCollides}). @type {Array<string>} */
const INSPECT_FORM_KEYS = ["prototype", "name", "length", "arguments", "caller"];

/**
 * A function of `impl`'s own kind — plain, async, generator, async generator or class, named as it is —
 * carrying `members` as its own enumerable properties, for `util.inspect` to render the form and the members
 * in the context it already has (see {@link inspectShown}).
 * @param {Function} impl - The impl the form comes from.
 * @param {object} members - The members to carry, as `___inspectMembers` built them.
 * @returns {Function} The form to render.
 * @private
 *
 * @example
 * membersOnForm(impl, { helper: node }); // a function named as impl is, with helper on it
 */
function membersOnForm(impl, members) {
	const isClass = !util.types.isProxy(impl) && RegExpMethods.exec(/^class[\s{]/, functionSource(impl)) !== null;
	const form = isClass
		? memberBearingClass(impl)
		: util.types.isGeneratorFunction(impl)
			? util.types.isAsyncFunction(impl)
				? async function* () {}
				: function* () {}
			: util.types.isAsyncFunction(impl)
				? async function () {}
				: function () {};
	const name = util.types.isProxy(impl) ? "" : dataName(impl);
	if (name !== "") {
		Objects.defineProperty(form, "name", { __proto__: null, value: name, writable: false, enumerable: false, configurable: true });
	}
	// Every member the members object carries, a symbol-keyed one included, as `util.inspect` shows an object's own
	// (#971): `Objects.entries` sees string keys only, and a symbol member left off the form is one the render leaves
	// out, where the same members on an object node print. A member named as the form's own `prototype` is left off:
	// a function's prototype is its own, non-configurable, and defining over it throws (#1275).
	for (let ofIndex = 0, ofList = Reflect.ownKeys(members); ofIndex < ofList.length; ofIndex++) {
		const key = ofList[ofIndex];
		if (key === "prototype") continue;
		Objects.defineProperty(form, key, { __proto__: null, value: members[key], writable: true, enumerable: true, configurable: true });
	}
	return form;
}

/**
 * A class of `impl`'s own heritage, for {@link membersOnForm} to carry members on: one extending the impl's
 * prototype when that is a named constructor, as `util.inspect` shows the extension, and a plain one when it
 * is not, as `codeLabel` shows none.
 * @param {Function} impl - The class the form comes from.
 * @returns {Function} The class to render.
 * @private
 */
function memberBearingClass(impl) {
	const parent = Reflect.getPrototypeOf(impl);
	if (typeof parent !== "function" || dataName(parent) === "") return class {};
	return class extends parent {};
}

/**
 * A value as an inspect hook shows it to `forModule`'s reader: the module's code — a function, or an object holding code —
 * as its form, a label that runs nothing, and anything else as it is.
 * @param {*} value - The value.
 * @param {Array<*>} args - The hook's arguments.
 * @param {boolean} forModule - Whether a module is reading.
 * @param {object|null} slothlet - The instance, whose `permissions.search` bounds the search for code.
 * @returns {*} What is shown.
 * @private
 */
function inspectSafe(value, args, forModule, slothlet) {
	if (!forModule || !memberHoldsCode(value, searchDepth(slothlet) + 1, searchBudget(slothlet))) return value;
	return typeof value === "function" ? codeLabel(value) : "[Object]";
}

/**
 * What an array node's display hook shows: the value's own hook's answer, or the node's elements as they are read.
 * @param {object} wrapper - The node's wrapper.
 * @param {Array<*>} args - The hook's arguments.
 * @returns {*} What is shown.
 * @private
 */
function arrayShown(wrapper, args) {
	const own = wrapper.___valueInspectHook();
	if (own !== null && own !== VALUE_REVOKED) {
		try {
			enforceCodeMember(wrapper, own, null);
			// A module's ask runs the hook once, with the receiver the reader's hold of the value answers
			// it with (#1400 #1401); the host's ask runs it on the receiver plain JS gives it (#1395).
			return ownHookShown(
				wrapper,
				own,
				wrapper.___inspectReaderIsModule() ? inspectHookReceiver(wrapper, own) : inspectReceiver(wrapper),
				args
			);
		} catch (error) {
			if (error?.code !== "PERMISSION_DENIED") throw error;
		}
	}
	const node = wrapper.____slothletInternal.proxy;
	const shown = [];
	// The ask's collapse context, built once: the elements' collapse matches by the node's own value and
	// its ancestors, which the walk does not read again per element (#1845).
	const context = memberShownContext(wrapper);
	for (let ofIndex = 0, ofList = Objects.keys(node); ofIndex < ofList.length; ofIndex++) {
		const key = ofList[ofIndex];
		// An element read as the caller reading it may, collapsed the way a member's display is (#1845): an
		// element whose value is the node's own value or an ancestor node's reads as a plain copy of it, and
		// shown as the copy it prints the node a second time where plain JS prints `[Circular *N]`.
		shown[key] = inspectMemberShown(wrapper, node[key], context);
	}
	shown.length = node.length;
	// Held as the members are (#1275): an element the collapse hands back to the node itself is asked again
	// by the render, and one ask of the node must answer with the very display the render is walking, or
	// the element's copy is printed a second time at every level without end.
	return stableShown(wrapper.____slothletInternal.impl ?? wrapper, shown, () => shown);
}

/**
 * Give a wrapper's proxy target the custom `util.inspect` hook that shows the wrapper's children
 * (or its impl), unless the target already has one.
 *
 * @description
 * An array member's target is an empty array shell the wrapper owns (#603, #609), and Node inspects a
 * Proxy's target directly, so the shell's hook shows the module's current array. Every target is
 * created extensible by the wrapper, so no extensibility guard is needed. Shared by ___createProxy() and
 * the callable-proxy upgrade (#533).
 *
 * @param {UnifiedWrapper} wrapper - The wrapper the target belongs to.
 * @param {object|Function|Array} target - The proxy target.
 * @returns {void}
 * @private
 *
 * @example
 * defineProxyInspect(wrapper, createNamedProxyTarget(apiPath, "callableProxy"));
 */
function defineProxyInspect(wrapper, target) {
	if (Arrays.isArray(target)) {
		Objects.defineProperty(target, util.inspect.custom, {
			__proto__: null,
			// A module's ask, and one no one can be told for, is answered as text (see textAnswer); the host is answered
			// with what arrayShown shows. Shown through the node, so each element is read as the caller reading it may: the
			// caller's `inspect` is not trusted with the backing array, which a callback that returns its argument would take.
			value: registerInspectHook(function (...args) {
				if (wrapper.___inspectReaderIsModule()) return textAnswer(wrapper, args, () => arrayShown(wrapper, args));
				return arrayShown(wrapper, args);
			}),
			writable: false,
			enumerable: false,
			configurable: true
		});
		return;
	}
	if (!(util.inspect.custom in target)) {
		Objects.defineProperty(target, util.inspect.custom, {
			__proto__: null,
			value: registerInspectHook(function (...args) {
				return inspectShown(wrapper, args);
			}),
			writable: false,
			enumerable: false,
			configurable: true
		});
	}
}

/** How many objects met again a snapshot walk that has met a ring finishes before it leaves the next for later. */
const RING_BUDGET = 1000;

/**
 * What a member past the cut answers where finishing it would run a module's code for whoever reads it.
 * @returns {never} Nothing: it throws.
 * @throws {TypeError} Always, as JSON does for the ring.
 * @private
 */
const circular = () => {
	throw new TypeError("Converting circular structure to JSON");
};

/**
 * One question asked of every reader of a walk: whether any of them is refused.
 * @param {Array<object|null>} told - The readers.
 * @returns {function(function((object|null)): boolean): boolean} Asks them.
 * @private
 */
const refusedAny = (told) => (refuses) => ArrayMethods.some(told, refuses);

/**
 * Count one more object member against the cut. Only a node's snapshot is cut, and only an object met again by another
 * path counts, never a first visit: a long list whose rows point back to it is finished whole. What a module's own
 * `toJSON` gives is walked in full.
 * @param {{snapshot: boolean, ringed: boolean, past: number, free: (boolean|undefined), walked: Set<object>,
 *   building: Map<object, object>}} walk - The walk.
 * @param {object} value - The member's value.
 * @returns {boolean} Whether the member is left for later: the walk has met a ring, has walked the object before and is
 *   past its budget.
 * @private
 */
function pastRing(walk, value) {
	if (!walk.snapshot || !walk.ringed || walk.free || !SetMethods.has(walk.walked, value) || MapMethods.has(walk.building, value))
		return false;
	return ++walk.past > RING_BUDGET;
}

/**
 * Put a member on a copy as an accessor that finishes it when it is read, and is a plain member from then on.
 * @param {object} out - The copy.
 * @param {PropertyKey} key - The member.
 * @param {function(): *} finish - Gives the member's value.
 * @returns {void}
 * @private
 */
function deferMember(out, key, finish) {
	const plain = (given) => ({ __proto__: null, value: given, writable: true, enumerable: true, configurable: true });
	let held = null;
	Objects.defineProperty(out, key, {
		__proto__: null,
		get() {
			if (held !== null) return held.value;
			held = { value: finish() };
			Reflect.defineProperty(out, key, plain(held.value));
			return held.value;
		},
		set(given) {
			Objects.defineProperty(this, key, plain(given));
		},
		enumerable: true,
		configurable: true
	});
}

/**
 * The readers of members left for later: they also say which paths held data when the walk was made, so a deny naming
 * one of those objects still covers it after the module is gone.
 * @param {object} wrapper - The node being serialized.
 * @param {{told: Array<object|null>, path: string}} walk - The walk, of a node's snapshot.
 * @returns {Array<object|null>} The readers.
 * @private
 */
function laterReaders(wrapper, { told, path }) {
	const segments = splitText(path, ".");
	const data = new Set();
	for (let length = 1; length <= segments.length; length++) {
		const at = ArrayMethods.join(copyList(segments, 0, length), ".");
		if (isDataMemberAt(wrapper.____slothlet, at, wrapper)) SetMethods.add(data, at);
	}
	return mapList(told, (reader) => {
		if (reader === null) return null;
		const heldData = (at) => SetMethods.has(data, at) || StringMethods.startsWith(at, `${path}.`) || reader.heldData?.(at) === true;
		return { ...reader, heldData };
	});
}

/**
 * The function an object serializes itself with, or true when finding that out would run a module's code.
 * @param {object} value - The object.
 * @returns {Function|boolean} The function, true, or false when it has none.
 * @private
 */
function serializerOf(value) {
	for (let on = value; on !== null; on = Objects.getPrototypeOf(on)) {
		if (util.types.isProxy(on)) return true;
		const described = Objects.getOwnPropertyDescriptor(on, "toJSON");
		if (described !== undefined) return "value" in described ? typeof described.value === "function" && described.value : true;
	}
	return false;
}

/**
 * One look at each object of the data, running none of its code.
 * @param {object} data - The data.
 * @param {boolean} snapshot - Whether it is a node's snapshot, whose arrays are read through the node.
 * @returns {{names: Set<string>|null, asks: boolean, decided: boolean}} The names of its keys (null when some can't be
 *   known), whether reading it runs a module's code, and whether the walk has to decide it whatever the rules say.
 * @private
 */
function lookOver(data, snapshot) {
	const names = new Set();
	const found = { names, asks: false, decided: false };
	const seen = new Set();
	const pending = [data];
	while (pending.length !== 0) {
		const at = ArrayMethods.pop(pending);
		if (SetMethods.has(seen, at)) continue;
		SetMethods.add(seen, at);
		const serializer = at === data && !util.types.isProxy(at) ? false : serializerOf(at);
		if (serializer !== false) {
			if (serializer === true) found.asks = true;
			found.names = null;
			continue;
		}
		if (snapshot && Arrays.isArray(at)) {
			found.decided = true;
			continue;
		}
		for (let index = 0, keys = Objects.keys(at); index < keys.length; index++) {
			const key = keys[index];
			const parts = StringMethods.includes(key, ".") ? splitText(key, ".") : [key];
			for (let part = 0; part < parts.length; part++) SetMethods.add(names, parts[part]);
			if (StringMethods.charCodeAt(parts[parts.length - 1], 0) === 95) found.decided = true;
			const { value, get } = Objects.getOwnPropertyDescriptor(at, key);
			if (get !== undefined) {
				found.asks = true;
				found.names = null;
			} else if (value !== null && typeof value === "object" && !isTerminalData(value) && resolveWrapper(value) === null)
				listPush(pending, value);
		}
	}
	return found;
}

/**
 * Whether no rule can refuse one of the walk's readers anything beneath the path, whatever the data leads back to. It
 * also tells the walk whether it may leave members for later.
 * @param {object} wrapper - The node being serialized.
 * @param {object} data - What is about to be walked.
 * @param {object} walk - The walk (see {@link ___redactWalk}).
 * @returns {boolean} Whether the data can be handed over as it is.
 * @private
 */
function nothingRefusedBeneath(wrapper, data, walk) {
	const pm = wrapper.____slothlet.handlers.permissionManager;
	const { names, asks, decided } = lookOver(data, walk.snapshot);
	if (asks) walk.asks = true;
	const reached = (reader) =>
		reader !== null &&
		(reader.unresolved === true ||
			ArrayMethods.some(concatLists([reader.currentWrapper], identityCeilings(reader)), (caller) =>
				pm.readMayRefuseBeneath(String(caller.____slothletInternal.apiPath ?? ""), walk.path, names)
			));
	if (walk.refused(reached)) return false;
	if (asks) walk.free = true;
	if (names === null || decided) return false;
	// A deny on an object above covers what it holds, and a removed caller is refused everything.
	const probe = `${walk.path}.${ANY_MEMBER_SEGMENT}`;
	return !walk.refused((reader) => !readGateDecision(wrapper, probe, reader, walk.kept).allowed);
}

/** Whether {@link ValuesLayer} has built its class: it builds one, for the wrapper's chain. @type {boolean} */
let built = false;

/**
 * Whether the rules leave the reader nothing at a path that names no node (a member of what a module's `toJSON`
 * gave): the path is denied and nothing beneath it is allowed, as {@link readsNothingBeneath} answers for a
 * member of a node's data.
 * @param {object} wrapper - The node being serialized.
 * @param {string} targetPath - The member's api path.
 * @param {{currentWrapper: object, context: object}|undefined} callerOverride - The reader, when it is not the one
 *   reading now.
 * @param {{wrapper: object, reader: object}|null} kept - The access a node a module kept is making.
 * @returns {boolean} Whether the reader may read nothing there.
 * @private
 */
function deniedWithNothingBeneath(wrapper, targetPath, callerOverride, kept) {
	if (readGateDecision(wrapper, targetPath, callerOverride, kept).allowed) return false;
	const probePath = `${targetPath}.${ANY_MEMBER_SEGMENT}`;
	const beneath = readGateDecision(wrapper, probePath, callerOverride, kept);
	if (beneath.allowed) return false;
	return !wrapper.____slothlet.handlers.permissionManager.allowsBeneath(beneath.caller, targetPath, probePath);
}

// What `util.inspect` shows for an accessor, as it shows one of a plain object: `[Getter]`, `[Setter]` or
// `[Getter/Setter]`, without running it. Shared constants, one per form, built on the first ask — the inspect
// symbol they carry is wired when the layers link, after this module loads — so a member shown by one compares
// equal across asks, and a node holding it is shown the same object again while its members stand (#1275).
const ACCESSOR_LABELS = { getterSetter: null, getter: null, setter: null };

/**
 * What `util.inspect` shows for an accessor, as it shows one of a plain object: `[Getter]`, `[Setter]` or
 * `[Getter/Setter]`, without running it.
 * @param {PropertyDescriptor} descriptor - The accessor's descriptor.
 * @returns {object} A value `util.inspect` shows as that text.
 * @private
 */
function accessorLabel(descriptor) {
	if (ACCESSOR_LABELS.getter === null) {
		ACCESSOR_LABELS.getterSetter = inspectLabel("[Getter/Setter]");
		ACCESSOR_LABELS.getter = inspectLabel("[Getter]");
		ACCESSOR_LABELS.setter = inspectLabel("[Setter]");
	}
	return descriptor.get && descriptor.set ? ACCESSOR_LABELS.getterSetter : descriptor.get ? ACCESSOR_LABELS.getter : ACCESSOR_LABELS.setter;
}

/**
 * Build this layer of the wrapper class over `Base`, once (see `unified-wrapper.mjs`).
 * @param {Function} Base - The class below this layer.
 * @returns {Function} The layer's class.
 * @internal
 */
export function ValuesLayer(Base) {
	if (built) throw ownBindingsRefusal("lib/handlers/unified-wrapper/values", import.meta.url);
	built = true;
	return Base.layer(
		class Values extends Base {
			/**
			 * Proxy -> wrapper registry used by resolveWrapper() and by every layer that finds the wrapper behind a node's
			 * proxy. Held here, as a static private of the bottom layer, so only the table entries this class defines over it
			 * (`registeredWrapper`, `isRegisteredProxy`, `registerProxy`) read or write it.
			 * @type {WeakMap<object, object>}
			 */
			static #proxyRegistry = new WeakMap();

			static {
				registeredWrapper = (value) => WeakMapMethods.get(Values.#proxyRegistry, value);
				isRegisteredProxy = (value) => WeakMapMethods.has(Values.#proxyRegistry, value);
				registerProxy = (proxy, wrapper) => WeakMapMethods.set(Values.#proxyRegistry, proxy, wrapper);
				Base.define("brand", { isWrapper: (value) => value !== null && typeof value === "object" && #brand in value });
				Base.define("values", {
					registeredWrapper,
					registerProxy,
					inherits,
					dataKind,
					NODE_VALUE_OFS,
					frontedDataMember,
					dataReadOptions,
					nothingRefusedBeneath,
					circular,
					answerNode,
					ownObjectSite,
					ownObjectNode,
					noteAnswerNode,
					forgetAnswerNode,
					answerNodesBelow,
					accessorGetterOf,
					ASSIGNED_DATA,
					valueHoldsName,
					ownsPrototype,
					INTRINSICS,
					SNAPSHOT_OMIT,
					VM_SCRIPT,
					VM_NATIVE_SCRIPT,
					INSPECT_HOOKS,
					definitionBindsTarget,
					defineProxyInspect,
					COMMON_READERS,
					TYPED_ARRAY_READERS,
					DATA_READERS,
					MEMBER_HOLDERS,
					INHERITED_MEMBER_NODES,
					EMPTY_INHERITED_NODES,
					WELL_KNOWN_SYMBOLS,
					TYPED_ARRAY_BYTE_LENGTH,
					TYPED_ARRAY_LENGTH,
					serializesItself,
					registerInspectHook,
					asText,
					textAnswer
				});
				Base.define("is", {
					registeredProxy: isRegisteredProxy,
					unchangingDefinition: isUnchangingDefinition,
					prototypeHandle: isPrototypeHandle,
					intrinsic: isIntrinsic,
					enginePromise: isEnginePromise,
					errorValue: isErrorValue,
					engineMember: isEngineMember,
					engineMemberValue,
					engineDescriptor,
					otherRealmViewReceivers: OTHER_REALM_VIEW_RECEIVERS,
					viewReceiverMembers: VIEW_RECEIVER_MEMBERS,
					engineOwnDescriptor,
					engineAddedMember: isEngineAddedMember,
					enginePrototypes: ENGINE_DATA_PROTOTYPES,
					engineIteratorNext,
					engineSubarray,
					apiNode: isApiNode,
					terminalData: isTerminalData,
					privateFunctionMember: isPrivateFunctionMember,
					dataMemberNode: isDataMemberNode,
					builtinFunctionMember: isBuiltinFunctionMember,
					codeMemberWithheld: isCodeMemberWithheld,
					bindingMethod: isBindingMethod,
					sharedValue: isSharedValue,
					slothletValue: isSlothletValue,
					moduleStandIn: isModuleStandIn,
					moduleProxy: isModuleProxy,
					moduleProxyRoute,
					builtinFunction: isBuiltinFunction,
					slotObject: isSlotObject,
					nativeIterator: isNativeIterator,
					codeObject: isCodeObject,
					shared: isShared,
					carrier: isCarrier,
					ownOrigin: isOwnOrigin,
					stepResult: isStepResult,
					arrayMember: isArrayMember,
					readRedacted: isReadRedacted,
					heldPrimitive: isHeldPrimitive,
					rootFunctionAnswer: isRootFunctionAnswer,
					hostRead: isHostRead,
					constructor: isConstructor,
					restartStale: isRestartStale,
					fixedOnTarget: isFixedOnTarget,
					arrayIndex: isArrayIndex,
					position: isPosition,
					pastFixedLength: isPastFixedLength,
					fixedReadOnly: isFixedReadOnly,
					refusal: isRefusal
				});
				Base.define("has", { internalSlots: hasInternalSlots });
				Base.define("ordinary", { keyOrder: ordinaryKeyOrder });
				Base.define("inherited", { engineMember: inheritedEngineMember, private: inheritedPrivate, atStart: inheritedAtStart });
				Base.define("holds", {
					dataKind: holdsDataKind,
					ownMember: holdsOwnMember,
					assignedData: holdsAssignedData,
					dataLevels,
					code: holdsCode,
					slottedData: holdsSlottedData
				});
				Base.define("captured", { viewSet: capturedViewSet });
				Base.define("inspect", {
					label: inspectLabel,
					shown: inspectShown,
					receiver: inspectReceiver,
					hookReceiver: inspectHookReceiver,
					ownHook: ownHookShown,
					safe: inspectSafe,
					stable: stableShown,
					form: membersOnForm,
					collides: formCollides,
					composing: inspectComposing,
					asText,
					textAnswer
				});
				Base.define("is", { wrapper: (value) => value !== null && typeof value === "object" && #brand in value });
				Base.linkLayer(this, (methods, registered) => {
					definesOnInstance = methods.rules.definesOnInstance;
					liveReceiver = methods.traps.liveReceiver;
					isClassInstance = methods.is.classInstance;
					snapshotBarrier = methods.run.snapshotBarrier;
					runStoredViewFor = methods.run.runStoredViewFor;
					runStoredAt = methods.run.runStoredAt;
					runSelfDelegated = methods.run.runSelfDelegated;
					realClass = registered;
					moduleKey = methods.module.key;
					moduleObjectOf = methods.module.objectOf;
					nodeAtPath = methods.node.atPath;
					holdsMemberAt = methods.node.holdsAt;
					nodeWrapperOf = methods.node.wrapperOf;
					prototypeChain = methods.prototype.chain;
					prototypeHandleOf = methods.prototype.handleOf;
					sameLookup = methods.nodes.sameLookup;
					WAITING_CHAINS = methods.nodes.WAITING_CHAINS;
					resolveEnforcedCaller = methods.rules.resolveEnforcedCaller;
					enforceCodeMember = methods.rules.enforceCodeMember;
					enforceRead = methods.rules.enforceRead;
					hostRunDefiner = methods.rules.hostRunDefiner;
					hasOwnMember = methods.has.ownMember;
					memberHoldsCode = methods.rules.memberHoldsCode;
					readGateDecision = methods.read.gateDecision;
					readsNothingBeneath = methods.rules.readsNothingBeneath;
					capturedViewChildren = methods.captured.viewChildren;
					hasOwn = methods.has.own;
					NODE_MEMBER = methods.views.NODE_MEMBER;
					dataNodeHandout = methods.views.dataNodeHandout;
					PROTOTYPE_HANDLE_READER = methods.views.PROTOTYPE_HANDLE_READER;
					functionOf = methods.function.of;
					SELF_MEMBER_VIEWS = methods.views.SELF_MEMBER_VIEWS;
					SELF_VIEW_NODES = methods.views.SELF_VIEW_NODES;
					ANY_MEMBER_SEGMENT = methods.membrane.ANY_MEMBER_SEGMENT;
					CROSSING_ORIGINS = methods.membrane.CROSSING_ORIGINS;
					CROSSINGS = methods.membrane.CROSSINGS;
					INBOUND_VIEWS = methods.membrane.INBOUND_VIEWS;
					INSPECT_CUSTOM = methods.membrane.INSPECT_CUSTOM;
					asOneModule = methods.membrane.asOneModule;
					memberPathOf = methods.membrane.memberPathOf;
					searchBudget = methods.membrane.searchBudget;
					searchDepth = methods.membrane.searchDepth;
					STAND_IN_RECORDS = methods.membrane.STAND_IN_RECORDS;
					resolveWrapper = methods.uw.resolveWrapper;
					trustedRootOwn = methods.uw.trustedRootOwn;
					TYPE_STATES = methods.uw.TYPE_STATES;
				});
			}

			/** The wrapper brand: only instances of the registered chain carry it. */
			#brand = true;

			/**
			 * @param {object} slothlet - The instance the wrapper belongs to.
			 */
			constructor(slothlet) {
				if (new.target !== realClass) throw ownBindingsRefusal("lib/handlers/unified-wrapper/values", import.meta.url);
				super(slothlet);
			}

			/**
			 * What `slothlet.node(target)` reports about a wrapper it reached.
			 * @param {UnifiedWrapper} wrapper - The node's wrapper.
			 * @param {string[]|null} [path=null] - The path to report, when it is not the wrapper's own (a stand-in's chain).
			 * @param {{value: *}|null} [held=null] - What a stand-in's chain read as once its node loaded, when that is no node.
			 * @returns {object} The frozen report.
			 * @private
			 * @example
			 * wrapperReport(wrapper);
			 */
			___wrapperReport(path = null, held = null) {
				if (!(#brand in this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/values", import.meta.url);
				const wrapper = this;
				const internal = wrapper.____slothletInternal;
				const slothlet = wrapper.____slothlet;
				const handlers = slothlet.handlers;
				const system = handlers?.metadata?.getSystemMetadata?.(wrapper) ?? null;
				const lazy = internal.mode === "lazy";
				const materialized = internal.state.materialized === true;
				const loading = internal.state.inFlight === true;

				// A report is a read of what slothlet knows: it never starts loading a lazy node.
				let type;
				let callable;
				if (held) {
					type = valueKind(held.value);
					callable = typeof held.value === "function";
				} else if (lazy && loading) {
					type = TYPE_STATES.IN_FLIGHT;
					callable = false;
				} else if (lazy && !materialized) {
					type = TYPE_STATES.UNMATERIALIZED;
					callable = false;
				} else if (path !== null) {
					// A stand-in whose chain reaches nothing yet.
					type = TYPE_STATES.IN_FLIGHT;
					callable = false;
				} else {
					const impl = internal.impl;
					if (impl === null || (typeof impl !== "object" && typeof impl !== "function") || Arrays.isArray(impl) || isTerminalData(impl)) {
						// A node holding a plain value (a primitive, an array, built-in data such as a Map) is that value: data.
						callable = false;
						type = "data";
					} else {
						callable = internal.isCallable === true || typeof impl === "function";
						const members = filterList(Objects.keys(wrapper), (key) => !isFrameworkReservedKey(key));
						// A callable with members of its own is a callable namespace (a callable folder); one with none is a function.
						if (members.length > 0) type = "namespace";
						else if (callable) type = "function";
						else type = valueKind(impl);
					}
				}

				const rawModule = system?.baseModuleID ?? internal.moduleID ?? null;
				const separatorAt = typeof rawModule === "string" ? StringMethods.indexOf(rawModule, "__slothlet_sep__") : -1;
				const module = separatorAt === -1 ? rawModule : StringMethods.slice(rawModule, 0, separatorAt);
				const versionManager = handlers?.versionManager;
				const segments =
					path ??
					(versionManager?.pathSegments
						? versionManager.pathSegments(String(internal.apiPath ?? ""))
						: internal.apiPath
							? splitText(String(internal.apiPath), ".")
							: []);

				const report = {
					callable,
					file: internal.filePath ?? system?.filePath ?? null,
					folder: internal.sourceFolder ?? system?.sourceFolder ?? null,
					loading: held ? false : loading,
					materialized: held ? true : materialized,
					mode: internal.mode,
					module,
					path: Objects.freeze(copyList(segments)),
					type
				};
				const manifest = handlers?.metadata?.getModuleManifest?.(module);
				if (manifest) report.manifest = manifest;
				return report;
			}

			/**
			 * Record an object written to a node outside a build as data (see {@link ASSIGNED_DATA}): a plain object or array, never
			 * a node, a Proxy or a function.
			 * @param {object} wrapper - The node written to.
			 * @param {*} value - The value written.
			 * @returns {void}
			 * @private
			 */
			___markAssignedData(value) {
				if (!(#brand in this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/values", import.meta.url);
				const wrapper = this;
				if (value === null || typeof value !== "object" || wrapper.____slothlet?.____buildDepth > 0) return;
				if (util.types.isProxy(value) || resolveWrapper(value) !== null || isTerminalData(value)) return;
				WeakSetMethods.add(ASSIGNED_DATA, value);
			}

			/**
			 * The prototype a member a node's value does not hold itself is read from, when the node's prototype is its record's
			 * (see {@link ownsPrototype}): `undefined` for a member the value holds and for any other node, whose value
			 * answers for what it inherits.
			 * @param {object} wrapper - The node's wrapper.
			 * @param {PropertyKey} prop - The member's key.
			 * @returns {object|Function|null|undefined} The prototype, `null` when the node has none, or `undefined`.
			 * @private
			 */
			___nodeInherits(prop) {
				if (!(#brand in this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/values", import.meta.url);
				const wrapper = this;
				if (!ownsPrototype(wrapper) || hasOwn(wrapper.____slothletInternal.impl, prop)) return undefined;
				return wrapper.___recordedPrototype();
			}

			/**
			 * Whether a node's value holds or inherits a member, as `in` asks it: from the prototype on the node's record when that
			 * is the node's (see {@link ownsPrototype}).
			 * @param {object} wrapper - The node's wrapper.
			 * @param {object|Function} impl - The node's value.
			 * @param {PropertyKey} prop - The member's key.
			 * @returns {boolean} Whether it does.
			 * @private
			 */
			___implHas(impl, prop) {
				if (!(#brand in this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/values", import.meta.url);
				const wrapper = this;
				const prototype = wrapper.___nodeInherits(prop);
				if (prototype === undefined) {
					// An unloaded node (a lazy folder's) holds no value yet and a primitive holds no members: neither
					// answers `in` (a primitive's read throws), so both answer no, as the has trap's guard does (#1377).
					if (impl === null || (typeof impl !== "object" && typeof impl !== "function")) return false;
					// A node whose impl fronts another node answers `in` through the run's view of that node when a
					// full-isolation run is answering: the run's additions and removals through the stored node landed
					// in the run's record of it (see runStoredSelfAt), so its checks answer from there too (#1394). Inside the delegated walk the run's own views answer plainly (see runSelfDelegated).
					const runView = runStoredViewFor(wrapper.____slothlet, impl);
					if (runView !== null) return runSelfDelegated(() => prop in runView);
					return prop in impl;
				}
				return prototype !== null && Reflect.has(prototype, prop);
			}

			/**
			 * Whether a symbol read on the node would be answered by the value itself, decided from descriptors along
			 * the value's prototype chain without running any of the value's code: a plain read runs no `has` trap, so
			 * the decision before it must not either (#1377 review). A Proxy anywhere on the chain decides nothing
			 * here — a plain read of it takes the ordinary get path, which runs only its get trap, and the read below
			 * takes that path.
			 * @param {symbol} prop - The key.
			 * @returns {boolean} Whether the read reaches the value's own answer.
			 * @private
			 */
			___symbolOnImpl(prop) {
				if (!(#brand in this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/values", import.meta.url);
				let link = this.____slothletInternal.impl;
				if (link === null || (typeof link !== "object" && typeof link !== "function")) return false;
				while (link !== null) {
					if (util.types.isProxy(link)) return true;
					if (Objects.getOwnPropertyDescriptor(link, prop) !== undefined) return true;
					link = Reflect.getPrototypeOf(link);
				}
				return false;
			}

			/**
			 * Whether a node stands for a file whose module value is `null` or `undefined` (#792): it was built or loaded from such
			 * a file, still holds nothing, and has no members of its own, so a read answers the value as the plain module's
			 * `default` does. A node a later contribution gave members stays the node it is.
			 * @param {object} wrapper - The node's wrapper.
			 * @returns {boolean} True for such a node.
			 * @private
			 */
			___holdsNullish() {
				if (!(#brand in this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/values", import.meta.url);
				const wrapper = this;
				const internal = wrapper.____slothletInternal;
				if (!internal.nullish || internal.invalid || (internal.impl !== null && internal.impl !== undefined)) return false;
				for (let ofIndex = 0, ofList = Objects.keys(wrapper); ofIndex < ofList.length; ofIndex++) {
					const key = ofList[ofIndex];
					if (!isFrameworkReservedKey(key)) return false;
				}
				return true;
			}

			/**
			 * Whether a node answers a value in its place: a primitive it holds (see {@link isHeldPrimitive}), or a file's
			 * `null` or `undefined` (see {@link holdsNullish}).
			 * @param {object} wrapper - The node's wrapper.
			 * @returns {boolean} True when a read of the node answers {@link heldValue}.
			 * @private
			 */
			___holdsValue() {
				if (!(#brand in this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/values", import.meta.url);
				const wrapper = this;
				return isHeldPrimitive(wrapper.____slothletInternal.impl) || wrapper.___holdsNullish();
			}

			/**
			 * Stand-in for a value that serializes through its own `toJSON`, in a snapshot handed to `JSON.stringify`: its
			 * `toJSON` runs the value's own, as `JSON.stringify` would, and leaves out of what that gives each member the reader
			 * may not read at the value's path and the member's name (see {@link redactSerializedResult}).
			 * @param {object} wrapper - Wrapper the snapshot was extracted from.
			 * @param {object} value - The value.
			 * @param {string} path - Api path the value is at.
			 * @param {{currentWrapper: object, context: object}|undefined} callerOverride - The reader, when it is not the one
			 *   reading now.
			 * @param {{wrapper: object, reader: object}|null} kept - The access a node a module kept is making.
			 * @returns {object} The stand-in.
			 * @private
			 */
			___serializedHolder(value, path, walk) {
				if (!(#brand in this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/values", import.meta.url);
				const wrapper = this;
				const holder = Objects.create(null);
				holder.toJSON = (key) => wrapper.___redactToJSONResult(Reflect.apply(value.toJSON, value, [key]), path, walk.readers, walk.kept);
				return holder;
			}

			/**
			 * What a module's own `toJSON` gave, with the members the reader may not read left out at `basePath` and each
			 * member's name, as a node's own members are left out of its serialization (see {@link redactSerialized}):
			 * an object member the rules leave the reader nothing of goes, arrays are read element by element at `<path>.<i>`,
			 * and a value inside that serializes through a `toJSON` of its own is held to the same at its path. What the result
			 * holds is never changed: an object or array that loses a member is copied (see {@link ___redactCopy}).
			 * @param {object} wrapper - The node whose `toJSON` gave the result.
			 * @param {*} data - What the `toJSON` gave.
			 * @param {string} basePath - Api path the result stands for.
			 * @param {object} walk - The walk this member is part of (see {@link ___redactWalk}).
			 * @returns {*} `data`, or a copy of it with what the reader may not read left out.
			 * @private
			 *
			 * @example
			 * // rule: deny reader.** → owner.cfg.hidden; owner.cfg.toJSON() gives { pub: 1, hidden: "H" }
			 * JSON.stringify(self.owner.cfg); // '{"pub":1}'
			 */
			___redactSerializedResult(data, basePath, walk) {
				if (!(#brand in this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/values", import.meta.url);
				const wrapper = this;

				if (!data || typeof data !== "object" || isTerminalData(data) || resolveWrapper(data) !== null) return data;
				return wrapper.___redactCopy(data, walk, (key, value, own) => {
					const targetPath = `${basePath}.${key}`;
					if (isTerminalData(value)) {
						if (!walk.refused((reader) => !readGateDecision(wrapper, targetPath, reader, walk.kept).allowed)) return;
						delete own()[key];
					} else if (value === null || typeof value !== "object" || resolveWrapper(value) !== null) {
						// A function is left out by JSON.stringify, and a node serializes for its reader through its own toJSON.
						return;
					} else if (walk.refused((reader) => deniedWithNothingBeneath(wrapper, targetPath, reader, walk.kept))) {
						delete own()[key];
					} else if (serializesItself(value)) {
						own()[key] = wrapper.___serializedHolder(value, targetPath, walk);
					} else {
						return wrapper.___redactMember(own, key, value, walk, (on) => wrapper.___redactSerializedResult(value, targetPath, on));
					}
					walk.redactions++;
				});
			}

			/**
			 * One object of a redaction walk, for a node's snapshot and a `toJSON` result alike: the object itself, or the copy
			 * of it with what the reader may not read left out. The objects held are those on the current path only, so an
			 * object held at two keys is decided at each, by that path's rules. An object is copied only when something beneath
			 * it is redacted, or when it refers back to an object above it that is copied; otherwise it is handed over as it is,
			 * private fields and identity with it. A member that refers back to an object on the path is that object's copy,
			 * never the original, which still holds what the rules deny (#2050).
			 * @param {object} data - The object or array.
			 * @param {{building: Map<object, {depth: number, own: function(): object}>, redactions: number, low: number,
			 *   walked: Set<object>}} walk - The objects on the current path, how many members the walk has redacted, the
			 *   shallowest depth referred back to beneath the object being walked, and every object walked so far.
			 * @param {function(string, *, function(): object): void} visit - Decides one member: it writes what changes to the
			 *   copy (`own()`), and counts a redaction in `walk.redactions`.
			 * @returns {object} `data`, or its copy.
			 * @private
			 */
			___redactCopy(data, walk, visit) {
				if (!(#brand in this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/values", import.meta.url);

				const onPath = MapMethods.get(walk.building, data);
				if (onPath !== undefined) {
					walk.ringed = true;
					if (onPath.depth < walk.low) walk.low = onPath.depth;
					return onPath.own();
				}
				SetMethods.add(walk.walked, data);
				let copy = null;
				// The copy keeps an array an array and an object's prototype, so a `toJSON` it inherits still serializes it.
				const own = () =>
					(copy ??= Arrays.isArray(data) ? Objects.assign([], data) : Objects.assign(Objects.create(Objects.getPrototypeOf(data)), data));
				const depth = walk.building.size;
				const redactions = walk.redactions;
				const lowAbove = walk.low;
				walk.low = Infinity;
				MapMethods.set(walk.building, data, { depth, own });
				for (let ofIndex = 0, ofList = Objects.keys(data); ofIndex < ofList.length; ofIndex++) {
					visit(ofList[ofIndex], data[ofList[ofIndex]], own);
				}
				MapMethods.delete(walk.building, data);
				// Nothing redacted beneath and no reference to an object above: a copy made for a member that referred back to
				// this object, or to one beneath it, is dropped with it.
				const unchanged = walk.redactions === redactions && walk.low >= depth;
				if (lowAbove < walk.low) walk.low = lowAbove;
				return unchanged ? data : (copy ?? data);
			}

			/**
			 * What a `toJSON` of a node's own gave, held for each reader in turn (see {@link redactSerializedResult}),
			 * when the permission system gates reads.
			 * @param {object} wrapper - The node's wrapper.
			 * @param {*} result - What the `toJSON` gave.
			 * @param {string} path - The node's api path.
			 * @param {Array<{currentWrapper: object, context: object}|undefined>} readers - The readers (`undefined` for whoever is
			 *   reading now).
			 * @param {{wrapper: object, reader: object}|null} kept - The access a node a module kept is making.
			 * @returns {*} The result with what the readers may not read left out.
			 * @private
			 */
			___redactToJSONResult(result, path, readers, kept) {
				if (!(#brand in this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/values", import.meta.url);
				const wrapper = this;
				const pm = wrapper.____slothlet.handlers?.permissionManager;
				if (!pm || !pm.isEnabled() || !pm.isReadGatingEnabled()) return result;
				if (!result || typeof result !== "object" || isTerminalData(result) || resolveWrapper(result) !== null) return result;
				const walk = wrapper.___redactWalk(readers, kept, path, false);
				return nothingRefusedBeneath(wrapper, result, walk) ? result : wrapper.___redactSerializedResult(result, path, walk);
			}

			/**
			 * Start a redaction walk, with who is reading resolved once for all of it.
			 * @param {Array<object|undefined>} readers - The readers (`undefined` for whoever is reading now).
			 * @param {{wrapper: object, reader: object}|null} kept - The access a node a module kept is making.
			 * @param {string} path - Api path of what is walked.
			 * @param {boolean} snapshot - Whether it is a node's snapshot.
			 * @param {boolean} [asks=false] - Whether building what is walked already ran a module's code.
			 * @returns {object} The walk.
			 * @private
			 */
			___redactWalk(readers, kept, path, snapshot, asks = false) {
				if (!(#brand in this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/values", import.meta.url);
				const wrapper = this;
				const told = mapList(readers, (reader) => {
					if (reader !== undefined) return reader;
					const { verdict, callerWrapper, identity, ctx } = resolveEnforcedCaller(wrapper, undefined, kept);
					if (verdict === "enforce") return { currentWrapper: callerWrapper, ceiling: identity.ceiling, context: ctx.context ?? null };
					return verdict === "deny" ? { unresolved: true } : null;
				});
				return {
					building: new Map(),
					redactions: 0,
					low: Infinity,
					ringed: false,
					past: 0,
					walked: new Set(),
					readers,
					told,
					refused: refusedAny(told),
					kept,
					path,
					snapshot,
					asks
				};
			}

			/**
			 * Walk one object member of a redaction walk, or, in a snapshot far enough past a ring, leave an object walked
			 * before for when it is read.
			 * @param {function(): object} own - Gives the copy of the object holding it.
			 * @param {string} key - The member.
			 * @param {object} value - Its value.
			 * @param {object} walk - The walk (see {@link ___redactWalk}).
			 * @param {function(object): *} redact - Gives the member's value, redacted, for a walk.
			 * @returns {void}
			 * @private
			 */
			___redactMember(own, key, value, walk, redact) {
				if (!(#brand in this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/values", import.meta.url);
				if (!pastRing(walk, value)) {
					const redacted = redact(walk);
					if (redacted !== value) own()[key] = redacted;
					return;
				}
				walk.redactions++;
				if (walk.asks) return deferMember(own(), key, circular);
				const told = (walk.later ??= laterReaders(this, walk));
				const above = mapEntriesToArray(walk.building);
				const later = { ...walk, readers: told, told, refused: refusedAny(told), redactions: 0, low: Infinity, ringed: false, past: 0 };
				deferMember(own(), key, () => redact({ ...later, building: mapFrom(above) }));
			}

			/**
			 * What `util.inspect` shows for a namespace node: its members as the caller inspecting it may read them, through
			 * the node, so a member listed is read-gated and a primitive shows as the value it is, as in plain JS (#603 review).
			 * A member the caller may not read is left out, as `Object.keys()` leaves it out.
			 *
			 * @param {object} wrapper - The node's wrapper.
			 * @returns {object} The members to show.
			 * @private
			 *
			 * @example
			 * util.inspect(api.config); // { host: 'db', port: 5432 }
			 */
			___inspectMembers() {
				if (!(#brand in this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/values", import.meta.url);
				const wrapper = this;

				const node = wrapper.____slothletInternal.proxy;
				const shown = {};
				// The ask's collapse context, built once: the members' collapse matches by the node's own value and
				// its ancestors, which the walk does not read again per member (#1845).
				const context = memberShownContext(wrapper);
				// Every enumerable member, a symbol-keyed one included, as `util.inspect` shows an object's own (#971).
				for (let ofIndex = 0, ofList = Reflect.ownKeys(node); ofIndex < ofList.length; ofIndex++) {
					const key = ofList[ofIndex];
					// A member listed that the caller may not read after all (one the module's Proxy among the value's prototypes
					// answers, which reading runs as a call of the node) is left out as well.
					try {
						// An accessor is shown by its form, as `util.inspect` shows one, and not run: it is the module's code.
						const descriptor = Reflect.getOwnPropertyDescriptor(node, key);
						if (!descriptor?.enumerable) continue;
						shown[key] = !("value" in descriptor) ? accessorLabel(descriptor) : inspectMemberShown(wrapper, node[key], context);
					} catch (error) {
						if (error?.code !== "PERMISSION_DENIED") throw error;
					}
				}
				return shown;
			}

			/**
			 * Whether a module's code is what reads a node's inspect hook now (not the host's).
			 * @param {object} wrapper - The node's wrapper.
			 * @returns {boolean} True for a module, or a reader that cannot be told.
			 * @private
			 */
			___inspectReaderIsModule() {
				if (!(#brand in this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/values", import.meta.url);
				const wrapper = this;
				const identity = wrapper.____slothlet?.contextManager?.getCallerIdentity?.(wrapper.____slothlet.instanceID);
				if (identity?.currentWrapper || identity?.unresolved) return true;
				// Module code no flow names a caller for (a display hook or a handed-out function the host runs) is told
				// by its frames, as the member read gate tells it (see resolveEnforcedCaller): one answer to who is asking.
				try {
					return hostRunDefiner(wrapper.____slothlet, false, null, {}, identity, true) !== null;
				} catch (error) {
					if (error?.code !== "PERMISSION_DENIED") throw error;
					return true;
				}
			}
		}
	);
}
