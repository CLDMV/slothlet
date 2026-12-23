/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/handlers/unified-wrapper/brand-record.mjs
 *	@Date: 2026-11-30T22:14:43-08:00 (1796105683)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T08:49:54-08:00 (1798044594)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Records for fronts: what a brand call on one of slothlet's Proxies runs (#981, design B4).
 *
 * @description
 * A built-in member that checks its receiver's internal slots (`Map.prototype.get`, a Date getter, a typed-array
 * method) refuses a Proxy. The process-wide registry (`#helpers/builtins-registry`) wraps those members; a wrapper
 * called on a front some copy made through `registry.front(target, handler, record)` hands the call to that front's
 * record. This file makes the records slothlet's fronts are enrolled with, from one factory, {@link brandRecord}, and
 * one route per kind of front. A record call does what the front's own member call does: the same gate, the same
 * barrier before a change, the same holding of what comes back. It runs the language's member as the registry's
 * snapshot holds it (never what a module put on the prototype since), on the object the front stands for.
 *
 * A route is an object the construction site builds over its own closures:
 *
 * - `kind(load)`: the registry kind (`"Map"`, `"Uint8Array"`, …, see {@link registryKind}) of what the front stands for
 *   now, or undefined. `load` is true for a receiver-checked member (which may load an unloaded lazy node, D8) and
 *   false for a classifier (which never does).
 * - `method(prop, fn, access, callback)`: the function the front's own read of the language's method `prop` would hand
 *   back, made to run `fn` (the snapshot's method), or undefined when the front's own read would not answer it as the
 *   language's member (the call then gets the language's refusal). It is called with the front as `this` and the
 *   caller's arguments. `callback` is the index of the argument the member calls back, -1 for none.
 * - `getter(prop, get, access)`: what the front's own read of the language's accessor `prop` answers, running `get`
 *   (the snapshot's getter); {@link UNHANDLED} to decline.
 * - `static(entry, args)` (optional): a static whose receiver is argument 0 (`Atomics.*`); declined when absent.
 * - `construct(name, args, newTarget)` (optional): a typed-array or DataView constructor over a buffer-kind front;
 *   declined when absent.
 * - `answer(key, args, front)` (optional): takes the whole call by canonical key instead of `method`/`getter`/`static`
 *   (a view that runs another front's record inside its own reader's access).
 * - `forward()` (optional): the front this one stands for now, whose record answers every call instead; null to answer
 *   itself; anything that is no front of this copy declines. A front that only stands for another (the root through
 *   `self`, a version dispatcher, the runtime's `self`) has a route with nothing but `forward` ({@link delegateFront}).
 *   A route with both `forward` and `kind` answers `kind()` (classifiers) from its own `kind`, without resolving the
 *   front it forwards to (the lazy stand-in, whose resolution reads through gates).
 *
 * `access` is the key's access class from the family files (`"read"`, `"write"`, `"arg0-read"`, `"arg0-write"`); a
 * route that has a rule of its own for which members change the object (a data view's `isDataReader`) keeps it.
 *
 * Forwarding reads this copy's own front → record map, so a front only ever forwards to a front this copy made.
 *
 * With no registry (no family table yet, and no other copy's registry), {@link enrollFront} makes a plain Proxy and no
 * record: nothing a user can observe changes. `route` may be a function that makes the route, so a front that never
 * meets a brand call pays for one closure.
 *
 * @module @cldmv/slothlet/handlers/unified-wrapper/brand-record
 * @internal
 */

import { internals as builtinsJoinInternals, UNHANDLED } from "#helpers/builtins-join";
import { guardInternal, isOwnTopLevelOf, ownBindingsRefusal } from "#helpers/instance-imports";
import { util } from "#helpers/platform";
import {
	Reflect,
	Objects,
	NativeObject,
	NativeProxy,
	PrototypeFunctions,
	copyList,
	Map,
	MapMethods,
	Set,
	SetMethods,
	WeakSet,
	WeakMap,
	WeakMapMethods,
	StringMethods,
	Symbol,
	Date,
	RegExp,
	Error,
	ArrayBuffer,
	SharedArrayBuffer,
	DataView,
	Boolean,
	Number,
	String,
	BigInt,
	Uint8Array,
	Int8Array,
	Uint8ClampedArray,
	Int16Array,
	Uint16Array,
	Int32Array,
	Uint32Array,
	Float16Array,
	Float32Array,
	Float64Array,
	BigInt64Array,
	BigUint64Array,
	WeakRef,
	Iterator,
	IteratorMethods,
	capturedDescriptor
} from "#helpers/intrinsics";
import { checkFrameworkScript } from "#helpers/framework-hashes";
// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();

// This file's share of builtins-join's internal bindings (taken once, as it loads).
const { BUILTINS, ACCESS, CALLBACKS } = builtinsJoinInternals("lib/handlers/unified-wrapper/brand-record");

/**
 * The index of the argument a member calls back (see `CALLBACKS` in `helpers/builtins-join`), or -1 for a member that
 * calls nothing back.
 * @param {string} key - The canonical key.
 * @returns {number} The index.
 * @private
 */
const callbackAt = (key) => (typeof key === "string" && typeof CALLBACKS[key] === "number" ? CALLBACKS[key] : -1);

/**
 * The index of the argument the language's member `prop` of an object of `object`'s kind calls back (see
 * {@link callbackAt}): -1 for a member that calls nothing back (every function passed to it is a key, a member or a
 * value), undefined for an object of no kind the family files list (a `Promise`), whose caller decides.
 * @param {*} object - The object the member runs on.
 * @param {string|symbol} prop - The member's key.
 * @returns {number|undefined} The index.
 * @internal
 *
 * @example
 * callbackOfMember(new Map(), "forEach"); // 0
 * callbackOfMember(new Map(), "has"); // -1
 */
function callbackOfMember(object, prop) {
	const kind = registryKind(object);
	if (kind === undefined) return undefined;
	// No member under a symbol calls back.
	if (typeof prop !== "string") return -1;
	const own = callbackAt(kind + ".prototype." + prop);
	if (own >= 0 || !StringMethods.endsWith(kind, "Array")) return own;
	// A typed array's members are its constructor's prototype's and the shared `%TypedArray%.prototype`'s.
	return callbackAt("%TypedArray%.prototype." + prop);
}

/**
 * A record's `call`, run with the record as `this`.
 * @param {object} record - The record.
 * @param {string} key - The canonical key.
 * @param {ArrayLike<*>} args - The arguments.
 * @returns {*} Its answer.
 * @private
 */
const callRecord = (record, key, args) => Reflect.apply(record.call, record, [key, args]);

/**
 * The typed-array intrinsic (`%TypedArray%`).
 * @type {Function}
 * @private
 */
const TypedArray = Reflect.getPrototypeOf(Uint8Array);

/**
 * The language's typed-array tag getter, which answers a typed array's constructor name from its slots, and undefined
 * for anything else.
 * @type {Function|undefined}
 * @private
 */
const typedArrayTag = Reflect.getOwnPropertyDescriptor(TypedArray.prototype, Symbol.toStringTag)?.get;

/**
 * The language's `WeakRef.prototype.deref`, the only brand check a WeakRef has.
 * @type {Function|undefined}
 * @private
 */
const weakRefDeref = PrototypeFunctions.WeakRef?.deref;

/**
 * What {@link registryKind} keeps for an object none of the slot checks answers for: only the checks that read the
 * prototype or the tag are made again for it, since module code can set either (a promise's tag in the browser realm;
 * a regular expression's and an error's are brand checks there too).
 * @type {symbol}
 * @private
 */
const NO_BRANDED_KIND = Symbol("slothlet.noBrandedKind");

/**
 * The kind {@link registryKind} decided for an object by a check that asks its own slots — the checks ask an object's
 * slots one by one, a `WeakRef`'s by `deref` refusing everything else, so such an answer is made once and read after —
 * or {@link NO_BRANDED_KIND} for one none of them answers for, whose prototype- and tag-based checks are made again
 * (only the promise's tag check, in a browser realm). A kind such a check decided is not kept: the answer is made
 * again every time.
 * @type {WeakMap<object, string|symbol>}
 * @private
 */
const REGISTRY_KINDS_OF = new WeakMap();

/**
 * The hosts a canonical key's first segment names, as slothlet captured them: a module's later `globalThis.Map = …`
 * never decides which host a record reads the snapshot of.
 * @type {Map<string, object>}
 * @private
 */
const HOST_ROOTS = new Map();
{
	const roots = {
		Map,
		Set,
		WeakMap,
		WeakSet,
		WeakRef,
		Date,
		RegExp,
		Error,
		ArrayBuffer,
		SharedArrayBuffer,
		DataView,
		Boolean,
		Number,
		String,
		Symbol,
		BigInt,
		Object: NativeObject,
		// The namespace object itself: the registry wraps its keys, never the binding.
		Atomics: capturedDescriptor(globalThis, "Atomics")?.value,
		"%TypedArray%": TypedArray,
		TypedArray,
		Int8Array,
		Uint8Array,
		Uint8ClampedArray,
		Int16Array,
		Uint16Array,
		Int32Array,
		Uint32Array,
		Float16Array,
		Float32Array,
		Float64Array,
		BigInt64Array,
		BigUint64Array
	};
	for (let index = 0, names = Reflect.ownKeys(roots); index < names.length; index++) {
		const root = roots[names[index]];
		if (root !== undefined && root !== null) MapMethods.set(HOST_ROOTS, names[index], root);
	}
}

/**
 * The typed-array kinds.
 * @type {ReadonlySet<string>}
 * @private
 */
const TYPED_ARRAY_KINDS = new Set([
	"Int8Array",
	"Uint8Array",
	"Uint8ClampedArray",
	"Int16Array",
	"Uint16Array",
	"Int32Array",
	"Uint32Array",
	"Float16Array",
	"Float32Array",
	"Float64Array",
	"BigInt64Array",
	"BigUint64Array"
]);

/**
 * The registry kind of a value the language made, decided from its internal slots (never its tag or prototype, which
 * a module can set): `"Map"`, `"Set"`, `"WeakMap"`, `"WeakSet"`, `"WeakRef"`, `"Date"`, `"RegExp"`, `"Error"`,
 * `"ArrayBuffer"`, `"SharedArrayBuffer"`, `"DataView"`, a typed array's constructor name, or a boxed primitive's
 * (`"Boolean"`, `"Number"`, `"String"`, `"Symbol"`, `"BigInt"`); undefined for anything else, a Proxy included.
 * @param {*} value - The value.
 * @returns {string|undefined} Its kind.
 * @internal
 *
 * @example
 * registryKind(new Map()); // "Map"
 * registryKind(new Uint8Array(1)); // "Uint8Array"
 * registryKind(new Proxy(new Map(), {})); // undefined
 */
export function registryKind(value) {
	if (value === null || typeof value !== "object") return undefined;
	// The kind of an object never changes, and the checks ask its slots one by one (a WeakRef's by `deref`, which
	// refuses everything else): decided once, read after — for an answer a slot check made.
	const known = WeakMapMethods.get(REGISTRY_KINDS_OF, value);
	if (known !== undefined) {
		// A kind a slot check decided is kept: the slots never change. That none did is kept too, and only the checks
		// that read the prototype or the tag are made again for it, since module code can set either.
		if (typeof known === "string") return known;
		const types = util?.types;
		if (types !== undefined && !types.isProxy(value)) {
			if (types.isRegExp(value)) return "RegExp";
			if (types.isNativeError(value)) return "Error";
		}
		return undefined;
	}
	const types = util?.types;
	let kind = undefined;
	if (types !== undefined && !types.isProxy(value)) {
		if (types.isTypedArray(value)) kind = typedArrayTag === undefined ? undefined : Reflect.apply(typedArrayTag, value, []);
		else if (types.isMap(value)) kind = "Map";
		else if (types.isSet(value)) kind = "Set";
		else if (types.isDate(value)) kind = "Date";
		else if (types.isArrayBuffer(value)) kind = "ArrayBuffer";
		else if (types.isSharedArrayBuffer(value)) kind = "SharedArrayBuffer";
		else if (types.isDataView(value)) kind = "DataView";
		else if (types.isRegExp(value)) kind = "RegExp";
		else if (types.isWeakMap(value)) kind = "WeakMap";
		else if (types.isWeakSet(value)) kind = "WeakSet";
		else if (types.isNativeError(value)) kind = "Error";
		else if (types.isBoxedPrimitive(value)) {
			if (types.isNumberObject(value)) kind = "Number";
			else if (types.isStringObject(value)) kind = "String";
			else if (types.isBooleanObject(value)) kind = "Boolean";
			else if (types.isSymbolObject(value)) kind = "Symbol";
			else if (types.isBigIntObject(value)) kind = "BigInt";
		} else if (weakRefDeref !== undefined) {
			try {
				Reflect.apply(weakRefDeref, value, []);
				kind = "WeakRef";
			} catch {
				// Not a WeakRef: deref refuses anything else.
			}
		}
	}
	// A regular expression's and an error's checks read the prototype or the tag in the browser realm, which module
	// code can set, so their answers are made again every time; that no slot check answered is kept all the same, and
	// only those two are made again for it.
	if (kind !== undefined && kind !== "RegExp" && kind !== "Error") WeakMapMethods.set(REGISTRY_KINDS_OF, value, kind);
	else if (kind === undefined) WeakMapMethods.set(REGISTRY_KINDS_OF, value, NO_BRANDED_KIND);
	return kind;
}

/**
 * Whether a view over `value` can stand for built-in data, decided when the view is made: `value` is a built-in data
 * object (see {@link registryKind}), or a front of this copy (a node, a view, a stand-in), which may stand for data now
 * or once it has loaded, and answers brand calls through its own record.
 * @param {*} value - The value a view is made over.
 * @returns {boolean} True when the view is enrolled.
 * @private
 */
function standsForData(value) {
	return registryKind(value) !== undefined || recordOf(value) !== undefined;
}

/**
 * Split a canonical key into its host path and member key.
 * @param {string} key - `"<host>.<key>"` or `"<host>[Symbol.<name>]"`.
 * @returns {{host: string, prop: string|symbol}|null} The parts.
 * @private
 */
function splitKey(key) {
	if (StringMethods.endsWith(key, "]")) {
		const at = StringMethods.lastIndexOf(key, "[Symbol.");
		if (at <= 0) return null;
		const symbol = Reflect.get(Symbol, StringMethods.slice(key, at + 8, -1));
		return typeof symbol === "symbol" ? { host: StringMethods.slice(key, 0, at), prop: symbol } : null;
	}
	const at = StringMethods.lastIndexOf(key, ".");
	if (at <= 0) return null;
	return { host: StringMethods.slice(key, 0, at), prop: StringMethods.slice(key, at + 1) };
}

/**
 * The host object a host path names, walked from {@link HOST_ROOTS} through own data properties only.
 * @param {string} path - `"Map.prototype"`, `"%TypedArray%.prototype"`, `"Atomics"`.
 * @returns {object|undefined} The host.
 * @private
 */
function hostAt(path) {
	const parts = StringMethods.split(path, ".");
	let host = MapMethods.get(HOST_ROOTS, parts[0]);
	for (let index = 1; host !== undefined && index < parts.length; index++) {
		const descriptor = Reflect.getOwnPropertyDescriptor(host, parts[index]);
		host = descriptor !== undefined && "value" in descriptor ? descriptor.value : undefined;
	}
	return host !== null && (typeof host === "object" || typeof host === "function") ? host : undefined;
}

/**
 * Whether a receiver of kind `kind` is one a member of `family`'s prototype runs on.
 * @param {string|null} family - The family (`"Map"`, `"%TypedArray%"`), or null for none to check.
 * @param {string|undefined} kind - The receiver's kind.
 * @returns {boolean} Whether it fits.
 * @private
 */
function kindFits(family, kind) {
	if (family === null) return true;
	if (kind === undefined) return false;
	if (family === "%TypedArray%") return SetMethods.has(TYPED_ARRAY_KINDS, kind);
	return family === kind;
}

/**
 * The constructors a brand construct over a buffer-kind front builds with (B4.4), by binding name, as slothlet captured
 * them: the language's own, never a registry wrapper.
 * @type {Readonly<Record<string, Function>>}
 * @private
 */
const VIEW_CONSTRUCTORS = Objects.freeze({
	__proto__: null,
	Int8Array,
	Uint8Array,
	Uint8ClampedArray,
	Int16Array,
	Uint16Array,
	Int32Array,
	Uint32Array,
	...(Float16Array === undefined ? {} : { Float16Array }),
	Float32Array,
	Float64Array,
	BigInt64Array,
	BigUint64Array,
	DataView
});

/**
 * The language's constructor a brand construct names (a typed array's or `DataView`), or undefined for any other name.
 * @param {string} name - The constructor's binding name.
 * @returns {Function|undefined} The constructor.
 * @internal
 */
function viewConstructor(name) {
	return typeof name === "string" ? VIEW_CONSTRUCTORS[name] : undefined;
}

/**
 * Whether a registry kind is a buffer's (`ArrayBuffer`, `SharedArrayBuffer`): the only kinds a brand construct builds
 * over (B4.4).
 * @param {string|undefined} kind - The kind.
 * @returns {boolean} True for a buffer.
 * @internal
 */
function isBufferKind(kind) {
	return kind === "ArrayBuffer" || kind === "SharedArrayBuffer";
}

/**
 * A copy of `args` with argument 0 replaced.
 * @param {ArrayLike<*>} args - The arguments.
 * @param {*} first - The new argument 0.
 * @returns {Array<*>} The copy.
 * @private
 */
function withFirst(args, first) {
	const passed = copyList(args);
	passed[0] = first;
	return passed;
}

/**
 * What a route's `answer` returns to leave the call to its `method`/`getter`/`static` (an {@link objectRoute} whose
 * object is no front of this copy).
 * @type {object}
 * @private
 */
const NOT_ANSWERED = Objects.freeze({ __proto__: null });

/**
 * Make the record kit over a registry and an access table: this copy's is made over the registry it joined and its
 * own family files ({@link enrollFront} and the rest of this file's exports); a test makes one over a registry of its
 * own (`createBuiltinsRegistry`).
 * @param {object|null} registry - The registry, or null for none (fronts are plain Proxies).
 * @param {Readonly<Record<string, string>>} access - Canonical key → access class.
 * @returns {{enrollFront: Function, delegateFront: Function, recordOf: Function, memberFor: Function}} The kit.
 * @internal
 */
function recordKit(registry, access) {
	const declined = registry === null ? UNHANDLED : registry.UNHANDLED;
	/** Front → record, for this kit's fronts. */
	const records = new WeakMap();
	/** Canonical key → entry (the snapshot's member, getter or not, receiver family, access class), or null. */
	const members = new Map();

	const memberFor = (key) => {
		let entry = MapMethods.get(members, key);
		if (entry !== undefined) return entry;
		entry = null;
		const accessClass = typeof key === "string" ? access[key] : undefined;
		const parts = accessClass === undefined || accessClass === "classifier" ? null : splitKey(key);
		const host = parts === null ? undefined : hostAt(parts.host);
		const described = host === undefined ? undefined : registry.original(host, parts.prop);
		if (described !== undefined) {
			const getter = !("value" in described);
			const fn = getter ? described.get : described.value;
			if (typeof fn === "function") {
				// A prototype member's receiver must be its kind: anything else gets the language's refusal on the front.
				let family = null;
				if (StringMethods.endsWith(parts.host, ".prototype") && parts.host !== "Object.prototype") {
					family = StringMethods.slice(parts.host, 0, -10);
					if (family === "TypedArray") family = "%TypedArray%";
				}
				entry = Objects.freeze({
					__proto__: null,
					key,
					prop: parts.prop,
					fn,
					getter,
					family,
					access: accessClass,
					arg0: StringMethods.startsWith(accessClass, "arg0-"),
					callback: callbackAt(key)
				});
			}
		}
		MapMethods.set(members, key, entry);
		return entry;
	};

	const recordOf = (value) =>
		value !== null && (typeof value === "object" || typeof value === "function") ? WeakMapMethods.get(records, value) : undefined;

	/**
	 * The front a route forwards to now: null for none (answer itself), undefined to decline, or another front of this
	 * kit (never itself).
	 */
	const forwardOf = (route, self) => {
		if (typeof route.forward !== "function") return null;
		const to = route.forward();
		if (to === null) return null;
		return to === self || recordOf(to) === undefined ? undefined : to;
	};

	/**
	 * One front's record: the route it answers through (made at its first brand call when `routeOf` is a function) and
	 * the front itself. The methods live on the prototype, so a front's record is one small object (#981, SF-8).
	 */
	class FrontRecord {
		constructor(routeOf) {
			this.routeOf = routeOf;
			this.resolved = null;
			this.self = null;
		}

		route() {
			if (this.resolved === null) this.resolved = typeof this.routeOf === "function" ? this.routeOf() : this.routeOf;
			return this.resolved;
		}

		call(key, args) {
			const self = this.self;
			const current = this.route();
			const to = forwardOf(current, self);
			if (to === undefined) return declined;
			if (to !== null) {
				const accessClass = typeof key === "string" ? access[key] : undefined;
				const passed =
					accessClass !== undefined && StringMethods.startsWith(accessClass, "arg0-") && args[0] === self ? withFirst(args, to) : args;
				return callRecord(recordOf(to), key, passed);
			}
			if (typeof current.answer === "function") {
				const answered = current.answer(key, args, self);
				if (answered !== NOT_ANSWERED) return answered;
			}
			const entry = memberFor(key);
			if (entry === null || typeof current.kind !== "function" || !kindFits(entry.family, current.kind(true))) return declined;
			if (entry.arg0) return typeof current.static === "function" ? current.static(entry, args) : declined;
			if (entry.getter) return typeof current.getter === "function" ? current.getter(entry.prop, entry.fn, entry.access) : declined;
			const method = typeof current.method === "function" ? current.method(entry.prop, entry.fn, entry.access, entry.callback) : undefined;
			return method === undefined ? declined : Reflect.apply(method, self, args);
		}

		construct(name, args, newTarget) {
			const current = this.route();
			const to = forwardOf(current, this.self);
			if (to === undefined) return declined;
			if (to !== null) return forwardConstruct(to, this.self, name, args, newTarget);
			return typeof current.construct === "function" ? current.construct(name, args, newTarget) : declined;
		}

		kind() {
			// A delegate with a kind of its own answers classifiers from it, never by resolving what it forwards to
			// (which may read through gates, run code or start a load).
			const current = this.route();
			if (typeof current.forward === "function" && typeof current.kind === "function") return current.kind(false);
			const to = forwardOf(current, this.self);
			if (to === undefined) return undefined;
			if (to !== null) {
				const record = recordOf(to);
				return Reflect.apply(record.kind, record, []);
			}
			return typeof current.kind === "function" ? current.kind(false) : undefined;
		}
	}

	/**
	 * Make `new Proxy(target, handler)` as a front: enrolled with a record over `route` when there is a registry, a
	 * plain Proxy otherwise. `route` may be a function returning the route, made at the first brand call.
	 */
	const enrollFront = (target, handler, route) => {
		if (registry === null) return new NativeProxy(target, handler);
		const record = new FrontRecord(route);
		const proxy = registry.front(target, handler, record);
		record.self = proxy;
		WeakMapMethods.set(records, proxy, record);
		return proxy;
	};

	/** A front that stands for the front `resolve()` answers at call time: every brand call goes to that front's record. */
	const delegateFront = (target, handler, resolve) => enrollFront(target, handler, { forward: resolve });

	return { enrollFront, delegateFront, recordOf, memberFor };
}

/**
 * This copy's kit, over the registry it joined and its own family files.
 * @type {{enrollFront: Function, delegateFront: Function, recordOf: Function, memberFor: Function}}
 * @private
 */
const KIT = recordKit(BUILTINS, ACCESS);

/**
 * Make `new Proxy(target, handler)` as a front, enrolled with a record over `route` (an object, or a function making
 * it at the first brand call) when this copy has a registry; a plain Proxy otherwise.
 * @type {function(object, object, (object|function(): object)): object}
 * @internal
 *
 * @example
 * const proxy = enrollFront(shadow, handler, () => wrapper.___brandRoute());
 */
const enrollFront = KIT.enrollFront;

/**
 * Make a front that stands for another front: each brand call (kind, construct) goes to the record of the front
 * `resolve()` answers at call time (a receiver passed as argument 0 is replaced by it), and is declined when that front
 * has none.
 * @type {function(object, object, function(): *): object}
 * @internal
 *
 * @example
 * const view = delegateFront(target, handler, () => rootProxy);
 */
const delegateFront = KIT.delegateFront;

/**
 * The record this copy enrolled a front with, or undefined.
 * @type {function(*): (object|undefined)}
 * @internal
 */
const recordOf = KIT.recordOf;

/**
 * The language's member a canonical key names, as the registry's snapshot holds it, or null when this copy's family
 * table doesn't list it (or there is no registry): `{ key, prop, fn, getter, family, access, arg0, callback }`.
 * @type {function(string): (object|null)}
 * @internal
 *
 * @example
 * brandMember("Map.prototype.set").fn; // the language's Map.prototype.set
 */
const brandMember = BUILTINS === null ? () => null : KIT.memberFor;

/**
 * Hand a brand call to the record of `front` (this copy's front), with `front` in place of `self` when `self` is the
 * receiver passed as argument 0 of a static that takes its receiver there (an `arg0-*` key): what a view that stands
 * for another front does. Declined when `front` has no record.
 * @param {*} front - The front whose record answers.
 * @param {object} self - The view the call was made on.
 * @param {string} key - The canonical key.
 * @param {ArrayLike<*>} args - The arguments.
 * @returns {*} The answer, or {@link UNHANDLED}.
 * @internal
 */
function forwardCall(front, self, key, args) {
	const record = recordOf(front);
	if (record === undefined) return UNHANDLED;
	// Only a static whose receiver is argument 0 (`Atomics.*`) takes the view there; any other key's argument 0 is a
	// value the caller passes (a Map key, a Set member), handed on as given.
	const accessClass = typeof key === "string" ? ACCESS[key] : undefined;
	const receiverFirst = accessClass !== undefined && StringMethods.startsWith(accessClass, "arg0-") && args[0] === self;
	return callRecord(record, key, receiverFirst ? withFirst(args, front) : args);
}

/**
 * Hand a constructor's brand call to the record of `front` (see {@link forwardCall}). Argument 0 of a construct is the
 * buffer the constructor is built over, so `self` there is always replaced.
 * @param {*} front - The front whose record answers.
 * @param {object} self - The view the call was made on.
 * @param {string} name - The constructor's binding name.
 * @param {ArrayLike<*>} args - The arguments.
 * @param {Function} newTarget - The new target.
 * @returns {*} The answer, or {@link UNHANDLED}.
 * @internal
 */
function forwardConstruct(front, self, name, args, newTarget) {
	const record = recordOf(front);
	if (record === undefined) return UNHANDLED;
	return Reflect.apply(record.construct, record, [name, args[0] === self ? withFirst(args, front) : args, newTarget]);
}

/**
 * A route over one object the front stands for, called as the language calls it, with nothing between: the host's
 * route over a node (`frontedDataMember`), the run of a class instance's own object, a namespace member slothlet holds.
 *
 * @param {object} parts - The route's parts.
 * @param {function(boolean): *} parts.raw - The object now (`load` true may load a lazy node, D8); undefined when
 *   there is none yet.
 * @param {function(string|symbol, string): void} [parts.gate] - The front's own gate for a read of the member (throws
 *   its own error).
 * @param {function(string|symbol, string): void} [parts.barrier] - Run before every method (a run's barrier: a method
 *   can change the object), never before a getter.
 * @param {function(*): *} [parts.hold] - What the caller gets for a result (as it is when absent).
 * @param {function(*): *} [parts.held] - What a value the object holds is handed out as: when given, results the object
 *   holds, iterator steps and the values a callback is handed go through it (see {@link heldResult},
 *   {@link heldArguments}), and `hold` is not used.
 * @param {function(Array<*>): Array<*>} [parts.crossIn] - The arguments as the object gets them (as passed when absent).
 * @param {function(function(): *): *} [parts.around] - Runs the member (or the inner front's record) and returns what
 *   it answered: the identity the front's own uses run under (as it is when absent).
 * @returns {object} The route.
 * @internal
 */
function objectRoute({ raw, gate, barrier, hold, held, crossIn, around }) {
	const run = (prop, fn, access, args, getter, front, callback) => {
		const object = raw(true);
		if (registryKind(object) === undefined) return UNHANDLED;
		if (gate !== undefined) gate(prop, access);
		if (barrier !== undefined && !getter) barrier(prop, access);
		let passed = crossIn === undefined ? args : crossIn(args);
		if (held !== undefined) passed = heldArguments(passed, object, front, held, callback);
		const result = around === undefined ? Reflect.apply(fn, object, passed) : around(() => Reflect.apply(fn, object, passed));
		if (held !== undefined) return heldResult(result, object, front, held);
		return hold === undefined ? result : hold(result);
	};
	return {
		kind: (load) => {
			const object = raw(load);
			const record = recordOf(object);
			return record === undefined ? registryKind(object) : Reflect.apply(record.kind, record, []);
		},
		// An object that is itself a front of this copy (a Proxy that stands for data: a node, a view, a stand-in) answers
		// through its own record, inside this route's gate and barrier, with what comes back held as this route holds it.
		answer(key, args, front) {
			const object = raw(true);
			if (recordOf(object) === undefined) return NOT_ANSWERED;
			const accessClass = typeof key === "string" ? ACCESS[key] : undefined;
			if (accessClass === undefined || accessClass === "classifier") return UNHANDLED;
			const parts = splitKey(key);
			const prop = parts === null ? key : parts.prop;
			if (gate !== undefined) gate(prop, accessClass);
			if (barrier !== undefined) barrier(prop, accessClass);
			let passed = crossIn === undefined ? copyList(args) : crossIn(args);
			if (held !== undefined) passed = heldArguments(passed, object, front, held, callbackAt(key));
			const result = around === undefined ? forwardCall(object, front, key, passed) : around(() => forwardCall(object, front, key, passed));
			if (result === UNHANDLED) return result;
			if (held !== undefined) return heldResult(result, object, front, held);
			return hold === undefined ? result : hold(result);
		},
		method(prop, fn, access, callback = -1) {
			const object = raw(true);
			if (registryKind(object) === undefined) return undefined;
			return function (...args) {
				return run(prop, fn, access, args, false, this, callback);
			};
		},
		getter: (prop, get, access) => run(prop, get, access, [], true, undefined, -1),
		// A typed array or `DataView` built over a buffer the route stands for is built over the buffer itself: memory the
		// caller then shares, so the construct is gated as a write of the buffer is. An object that is itself a front of
		// this copy (a module's buffer handed over) builds through its own record, inside this route's gate.
		construct(name, args, newTarget) {
			const object = raw(true);
			const native = viewConstructor(name);
			if (native === undefined) return UNHANDLED;
			const record = recordOf(object);
			const fronted = record !== undefined;
			if (!isBufferKind(fronted ? Reflect.apply(record.kind, record, []) : registryKind(object))) return UNHANDLED;
			if (gate !== undefined) gate(name, "write");
			if (fronted) return forwardConstruct(object, args[0], name, args, newTarget);
			return Reflect.construct(native, withFirst(args, object), newTarget);
		},
		// A static whose receiver is argument 0 (`Atomics.*`) runs with the object there, gated and barred as a method of
		// the object is; the rest of the arguments as a method's are.
		static(entry, args) {
			const object = raw(true);
			if (registryKind(object) === undefined) return UNHANDLED;
			if (gate !== undefined) gate(entry.prop, entry.access);
			if (barrier !== undefined && entry.access !== "arg0-read") barrier(entry.prop, entry.access);
			const rest = copyList(args);
			rest[0] = object;
			const result =
				around === undefined ? Reflect.apply(entry.fn, undefined, rest) : around(() => Reflect.apply(entry.fn, undefined, rest));
			if (held !== undefined) return heldResult(result, object, args[0], held);
			return hold === undefined ? result : hold(result);
		}
	};
}

/**
 * The prototypes of the language's own iterators a brand call can hand back (a map's, a set's, an array's, the last
 * from a typed array's `entries`/`keys`/`values`), with their `next` as slothlet captured it.
 * @type {ReadonlyArray<{proto: object, next: function(object): object}>}
 * @private
 */
const ENGINE_ITERATORS = [
	{ proto: Reflect.getPrototypeOf(new Map()[Symbol.iterator]()), next: IteratorMethods.mapNext },
	{ proto: Reflect.getPrototypeOf(new Set()[Symbol.iterator]()), next: IteratorMethods.setNext },
	{ proto: Reflect.getPrototypeOf([][Symbol.iterator]()), next: IteratorMethods.arrayNext }
];

/**
 * The kinds whose members hand back what the object holds (a `Map`'s value, a `WeakRef`'s target): every object such a
 * member returns is held, except the new `Set` a set comparison makes (see {@link heldResult}).
 * @type {ReadonlySet<string>}
 * @private
 */
const HOLDING_KINDS = new Set(["Map", "Set", "WeakMap", "WeakSet", "WeakRef"]);

/**
 * The language's `buffer` getters of a typed array and a `DataView`, as slothlet captured them.
 * @type {{typedArray: (Function|undefined), dataView: (Function|undefined)}}
 * @private
 */
const BUFFER_GETTERS = {
	typedArray: capturedDescriptor(TypedArray.prototype, "buffer")?.get,
	dataView: capturedDescriptor(DataView.prototype, "buffer")?.get
};

/**
 * The memory a value of the language's own works on: a buffer itself, the buffer a typed array or `DataView` is over;
 * undefined for anything else, a Proxy included. Read from internal slots only, so none of the value's code runs.
 * @param {*} value - The value.
 * @returns {ArrayBuffer|SharedArrayBuffer|undefined} Its memory.
 * @private
 */
function memoryOf(value) {
	const types = util?.types;
	if (types === undefined || value === null || typeof value !== "object" || types.isProxy(value)) return undefined;
	if (types.isArrayBuffer(value) || types.isSharedArrayBuffer(value)) return value;
	if (types.isTypedArray(value)) return Reflect.apply(BUFFER_GETTERS.typedArray, value, []);
	if (types.isDataView(value)) return Reflect.apply(BUFFER_GETTERS.dataView, value, []);
	return undefined;
}

/**
 * What a brand call on a front hands back, held as the front hands out what its object holds (#981, S5): the object
 * itself as the front, one of the language's own iterators as an iterator that yields each value held, anything else
 * the object holds as `held` makes it; a primitive as it is. A copy the call made is the caller's own, as in plain
 * JavaScript: a typed array, buffer or array that shares no memory with the object (`slice`, `map`, `exec`'s match) is
 * handed back as it is, and the `Set` a set comparison makes (`union`) is the caller's, holding what came from the
 * object held. What shares the object's memory (`subarray`, `buffer`) is held.
 * @param {*} result - What the language's member returned.
 * @param {object} raw - The object the front stands for.
 * @param {object|undefined} front - The front the call was made on.
 * @param {function(*): *} held - What a value the object holds is handed out as.
 * @returns {*} The result as the caller gets it.
 * @internal
 */
function heldResult(result, raw, front, held) {
	if (result === raw && front !== undefined) return front;
	if (result === null || (typeof result !== "object" && typeof result !== "function")) return result;
	const value = (entry) => (entry === raw && front !== undefined ? front : held(entry));
	const proto = Reflect.getPrototypeOf(result);
	for (let index = 0; index < ENGINE_ITERATORS.length; index++) {
		if (ENGINE_ITERATORS[index].proto !== proto) continue;
		const next = ENGINE_ITERATORS[index].next;
		const iterator = Objects.create(Iterator === undefined ? NativeObject.prototype : Iterator.prototype);
		Objects.defineProperties(iterator, {
			next: {
				value() {
					const step = next(result);
					return step.done ? step : { value: value(step.value), done: false };
				}
			},
			[Symbol.iterator]: {
				value() {
					return this;
				}
			},
			[Symbol.toStringTag]: { value: Reflect.get(proto, Symbol.toStringTag) }
		});
		return iterator;
	}
	const kind = registryKind(raw);
	if (!SetMethods.has(HOLDING_KINDS, kind)) {
		const memory = memoryOf(result);
		return memory !== undefined && memory === memoryOf(raw) ? held(result) : result;
	}
	if (kind === "Set" && registryKind(result) === "Set") {
		const copy = new Set();
		const values = SetMethods.values(result);
		for (let step = IteratorMethods.setNext(values); !step.done; step = IteratorMethods.setNext(values)) {
			SetMethods.add(copy, SetMethods.has(raw, step.value) ? value(step.value) : step.value);
		}
		return copy;
	}
	return held(result);
}

/**
 * The arguments of a brand call on a front, as the object gets them: the argument the member calls back (`callback`,
 * from the family files: `forEach`'s callback, a typed array's mapper or comparator) is run with what the object hands
 * it held (the object itself as the front). Every other argument is passed as given: a function passed to `set`,
 * `has`, `get`, `delete` or `add` is a key, a member or a value, stored and looked up as the caller passed it.
 * @param {ArrayLike<*>} args - The arguments.
 * @param {object} raw - The object the front stands for.
 * @param {object|undefined} front - The front the call was made on.
 * @param {function(*): *} held - What a value the object holds is handed out as.
 * @param {number} callback - The index of the argument the member calls back, -1 for none.
 * @returns {ArrayLike<*>} The arguments to pass.
 * @internal
 */
function heldArguments(args, raw, front, held, callback) {
	if (callback < 0 || callback >= args.length || typeof args[callback] !== "function") return args;
	const fn = args[callback];
	const value = (entry) => (entry === raw && front !== undefined ? front : held(entry));
	const passed = copyList(args);
	passed[callback] = function (...values) {
		const shown = copyList(values);
		for (let index = 0; index < shown.length; index++) shown[index] = value(shown[index]);
		return Reflect.apply(fn, this, shown);
	};
	return passed;
}

/**
 * What reading a member of a module's own Proxy hands out, by the stand-in its description holds for the same value: the
 * node's descriptor trap decides on the stand-in and hands out what the read does. Reached through {@link internals}
 * only, so a module cannot enter a stand-in of its own. A `var` made on first use, like `internalsTaken`, so a file can
 * take it before this file's top level has run.
 * @type {WeakMap<object, *>|undefined}
 * @private
 */
var describedAsRead;

/**
 * This file's internal bindings, for the files of slothlet's own that use them: each of those files takes them once, as
 * it loads, and anyone else is refused (see `ownBindingsRefusal` in `helpers/instance-imports`). A module that could
 * call {@link enrollFront} could add fronts of its own to this copy's front → record map, which slothlet's delegates
 * accept as forward targets.
 * @param {string} consumer - The file asking: its path in slothlet's code folder, without its extension.
 * @returns {object} The bindings.
 * @internal
 */
export function internals(consumer) {
	if (
		!mayTakeInternals(consumer, [
			"lib/builders/api_builder",
			"lib/handlers/unified-wrapper/materialize",
			"lib/handlers/unified-wrapper/membrane",
			"lib/handlers/unified-wrapper/root",
			"lib/handlers/unified-wrapper/rules",
			"lib/handlers/unified-wrapper/run",
			"lib/handlers/unified-wrapper/runtime-bridge",
			"lib/handlers/unified-wrapper/traps",
			"lib/handlers/unified-wrapper/views",
			"lib/handlers/unified-wrapper/waiting",
			"lib/handlers/version-manager",
			"lib/helpers/class-instance-wrapper",
			"lib/helpers/composition",
			"lib/helpers/defaults",
			"lib/runtime/runtime"
		])
	)
		throw ownBindingsRefusal("lib/handlers/unified-wrapper/brand-record", import.meta.url);
	return {
		brandMember,
		callbackOfMember,
		delegateFront,
		enrollFront,
		forwardCall,
		forwardConstruct,
		heldArguments,
		heldResult,
		isBufferKind,
		objectRoute,
		recordKit,
		recordOf,
		registryKind,
		standsForData,
		viewConstructor,
		DESCRIBED_AS_READ: (describedAsRead ??= new WeakMap()),
		NOT_ANSWERED,
		UNHANDLED
	};
}

/**
 * The files of slothlet's own that took this file's bindings (see {@link internals}). A `var` with no initializer, so a
 * file can take them before this file's top level has run, and that run does not reset what was taken.
 * @type {object|undefined}
 * @private
 */
var internalsTaken;

/**
 * Whether a file may take this file's bindings: it is one of those listed, and has not taken them yet.
 * @param {string} consumer - The file asking.
 * @param {string[]} consumers - The files that take them.
 * @returns {boolean} True, once, for each file listed.
 * @private
 */
function mayTakeInternals(consumer, consumers) {
	if (internalsTaken === undefined) internalsTaken = { __proto__: null };
	let listed = false;
	for (let i = 0; i < consumers.length; i++) if (consumers[i] === consumer) listed = true;
	if (!listed || typeof consumer !== "string") return false;
	// Taken already: only a second evaluation of that very file, at its own top level, takes them again.
	if (internalsTaken[consumer] === true) return isOwnTopLevelOf(consumer);
	internalsTaken[consumer] = true;
	return true;
}

// The exports below answer slothlet's own files and the host only (see `guardInternal` in `helpers/instance-imports`).
/** @type {typeof recordKit} */
const guarded_recordKit = guardInternal(recordKit, "recordKit", import.meta.url);
/** @type {typeof enrollFront} */
const guarded_enrollFront = guardInternal(enrollFront, "enrollFront", import.meta.url);
/** @type {typeof delegateFront} */
const guarded_delegateFront = guardInternal(delegateFront, "delegateFront", import.meta.url);
/** @type {typeof recordOf} */
const guarded_recordOf = guardInternal(recordOf, "recordOf", import.meta.url);
/** @type {typeof forwardCall} */
const guarded_forwardCall = guardInternal(forwardCall, "forwardCall", import.meta.url);
/** @type {typeof forwardConstruct} */
const guarded_forwardConstruct = guardInternal(forwardConstruct, "forwardConstruct", import.meta.url);
/** @type {typeof objectRoute} */
const guarded_objectRoute = guardInternal(objectRoute, "objectRoute", import.meta.url);
/** @type {typeof heldResult} */
const guarded_heldResult = guardInternal(heldResult, "heldResult", import.meta.url);
/** @type {typeof heldArguments} */
const guarded_heldArguments = guardInternal(heldArguments, "heldArguments", import.meta.url);
export {
	UNHANDLED,
	guarded_recordKit as recordKit,
	guarded_enrollFront as enrollFront,
	guarded_delegateFront as delegateFront,
	guarded_recordOf as recordOf,
	guarded_forwardCall as forwardCall,
	guarded_forwardConstruct as forwardConstruct,
	guarded_objectRoute as objectRoute,
	guarded_heldResult as heldResult,
	guarded_heldArguments as heldArguments
};
