/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/handlers/unified-wrapper/brand-record.mjs
 *	@Date: 2026-11-30T22:14:43-08:00 (1796105683)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T22:29:55-08:00 (1796106595)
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
 * - `method(prop, fn, access)`: the function the front's own read of the language's method `prop` would hand back,
 *   made to run `fn` (the snapshot's method), or undefined when the front's own read would not answer it as the
 *   language's member (the call then gets the language's refusal). It is called with the front as `this` and the
 *   caller's arguments.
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

import { BUILTINS, ACCESS, UNHANDLED } from "#helpers/builtins-join";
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
	const types = util?.types;
	if (types === undefined || types.isProxy(value)) return undefined;
	if (types.isTypedArray(value)) return typedArrayTag === undefined ? undefined : Reflect.apply(typedArrayTag, value, []);
	if (types.isMap(value)) return "Map";
	if (types.isSet(value)) return "Set";
	if (types.isDate(value)) return "Date";
	if (types.isArrayBuffer(value)) return "ArrayBuffer";
	if (types.isSharedArrayBuffer(value)) return "SharedArrayBuffer";
	if (types.isDataView(value)) return "DataView";
	if (types.isRegExp(value)) return "RegExp";
	if (types.isWeakMap(value)) return "WeakMap";
	if (types.isWeakSet(value)) return "WeakSet";
	if (types.isNativeError(value)) return "Error";
	if (types.isBoxedPrimitive(value)) {
		if (types.isNumberObject(value)) return "Number";
		if (types.isStringObject(value)) return "String";
		if (types.isBooleanObject(value)) return "Boolean";
		if (types.isSymbolObject(value)) return "Symbol";
		if (types.isBigIntObject(value)) return "BigInt";
		return undefined;
	}
	if (weakRefDeref !== undefined) {
		try {
			Reflect.apply(weakRefDeref, value, []);
			return "WeakRef";
		} catch {
			// Not a WeakRef: deref refuses anything else.
		}
	}
	return undefined;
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
 * Make the record kit over a registry and an access table: this copy's is made over the registry it joined and its
 * own family files ({@link enrollFront} and the rest of this file's exports); a test makes one over a registry of its
 * own (`createBuiltinsRegistry`).
 * @param {object|null} registry - The registry, or null for none (fronts are plain Proxies).
 * @param {Readonly<Record<string, string>>} access - Canonical key → access class.
 * @returns {{enrollFront: Function, delegateFront: Function, recordOf: Function, frontOf: Function}} The kit.
 * @internal
 */
export function recordKit(registry, access) {
	const declined = registry === null ? UNHANDLED : registry.UNHANDLED;
	/** Front → record, and record → front, for this kit's fronts. */
	const records = new WeakMap();
	const fronts = new WeakMap();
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
					arg0: StringMethods.startsWith(accessClass, "arg0-")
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

	const makeRecord = (routeOf) => {
		let self = null;
		let resolved = null;
		const route = () => (resolved ??= typeof routeOf === "function" ? routeOf() : routeOf);
		const record = {
			call(key, args) {
				const to = forwardOf(route(), self);
				if (to === undefined) return declined;
				if (to !== null) {
					const accessClass = typeof key === "string" ? access[key] : undefined;
					const passed =
						accessClass !== undefined && StringMethods.startsWith(accessClass, "arg0-") && args[0] === self ? withFirst(args, to) : args;
					return callRecord(recordOf(to), key, passed);
				}
				const current = route();
				if (typeof current.answer === "function") return current.answer(key, args, self);
				const entry = memberFor(key);
				if (entry === null || typeof current.kind !== "function" || !kindFits(entry.family, current.kind(true))) return declined;
				if (entry.arg0) return typeof current.static === "function" ? current.static(entry, args) : declined;
				if (entry.getter) return typeof current.getter === "function" ? current.getter(entry.prop, entry.fn, entry.access) : declined;
				const method = typeof current.method === "function" ? current.method(entry.prop, entry.fn, entry.access) : undefined;
				return method === undefined ? declined : Reflect.apply(method, self, args);
			},
			construct(name, args, newTarget) {
				const to = forwardOf(route(), self);
				if (to === undefined) return declined;
				if (to !== null) return forwardConstruct(to, self, name, args, newTarget);
				const current = route();
				return typeof current.construct === "function" ? current.construct(name, args, newTarget) : declined;
			},
			kind() {
				const to = forwardOf(route(), self);
				if (to === undefined) return undefined;
				if (to !== null) return Reflect.apply(recordOf(to).kind, recordOf(to), []);
				const current = route();
				return typeof current.kind === "function" ? current.kind(false) : undefined;
			}
		};
		return { record, bind: (proxy) => (self = proxy) };
	};

	/**
	 * Make `new Proxy(target, handler)` as a front: enrolled with a record over `route` when there is a registry, a
	 * plain Proxy otherwise. `route` may be a function returning the route, made at the first brand call.
	 */
	const enrollFront = (target, handler, route) => {
		if (registry === null) return new NativeProxy(target, handler);
		const { record, bind } = makeRecord(route);
		const proxy = registry.front(target, handler, record);
		bind(proxy);
		WeakMapMethods.set(records, proxy, record);
		WeakMapMethods.set(fronts, record, proxy);
		return proxy;
	};

	/** A front that stands for the front `resolve()` answers at call time: every brand call goes to that front's record. */
	const delegateFront = (target, handler, resolve) => enrollFront(target, handler, { forward: resolve });

	return { enrollFront, delegateFront, recordOf, frontOf: (record) => WeakMapMethods.get(fronts, record) };
}

/**
 * This copy's kit, over the registry it joined and its own family files.
 * @type {{enrollFront: Function, delegateFront: Function, recordOf: Function, frontOf: Function}}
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
export const enrollFront = KIT.enrollFront;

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
export const delegateFront = KIT.delegateFront;

/**
 * The record this copy enrolled a front with, or undefined.
 * @type {function(*): (object|undefined)}
 * @internal
 */
export const recordOf = KIT.recordOf;

/**
 * Hand a brand call to the record of `front` (this copy's front), with `front` in place of `self` when `self` is the
 * receiver passed as argument 0: what a view that stands for another front does. Declined when `front` has no record.
 * @param {*} front - The front whose record answers.
 * @param {object} self - The view the call was made on.
 * @param {string} key - The canonical key.
 * @param {ArrayLike<*>} args - The arguments.
 * @returns {*} The answer, or {@link UNHANDLED}.
 * @internal
 */
export function forwardCall(front, self, key, args) {
	const record = recordOf(front);
	if (record === undefined) return UNHANDLED;
	return callRecord(record, key, args[0] === self ? withFirst(args, front) : args);
}

/**
 * Hand a constructor's brand call to the record of `front` (see {@link forwardCall}).
 * @param {*} front - The front whose record answers.
 * @param {object} self - The view the call was made on.
 * @param {string} name - The constructor's binding name.
 * @param {ArrayLike<*>} args - The arguments.
 * @param {Function} newTarget - The new target.
 * @returns {*} The answer, or {@link UNHANDLED}.
 * @internal
 */
export function forwardConstruct(front, self, name, args, newTarget) {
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
 * @param {function(*): *} [parts.held] - What a value the object holds is handed out as: when given, results, iterator
 *   steps and the values a callback is handed go through it (see {@link heldResult}, {@link heldArguments}), and `hold`
 *   is not used.
 * @param {function(Array<*>): Array<*>} [parts.crossIn] - The arguments as the object gets them (as passed when absent).
 * @returns {object} The route.
 * @internal
 */
export function objectRoute({ raw, gate, barrier, hold, held, crossIn }) {
	const run = (prop, fn, access, args, getter, front) => {
		const object = raw(true);
		if (registryKind(object) === undefined) return UNHANDLED;
		if (gate !== undefined) gate(prop, access);
		if (barrier !== undefined && !getter) barrier(prop, access);
		let passed = crossIn === undefined ? args : crossIn(args);
		if (held !== undefined) passed = heldArguments(passed, object, front, held);
		const result = Reflect.apply(fn, object, passed);
		if (held !== undefined) return heldResult(result, object, front, held);
		return hold === undefined ? result : hold(result);
	};
	return {
		kind: (load) => registryKind(raw(load)),
		method(prop, fn, access) {
			const object = raw(true);
			if (registryKind(object) === undefined) return undefined;
			return function (...args) {
				return run(prop, fn, access, args, false, this);
			};
		},
		getter: (prop, get, access) => run(prop, get, access, [], true, undefined)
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
 * What a brand call on a front hands back, held as the front hands out what its object holds (#981, S5): the object
 * itself as the front, one of the language's own iterators as an iterator that yields each value held, anything else
 * as `held` makes it; a primitive as it is.
 * @param {*} result - What the language's member returned.
 * @param {object} raw - The object the front stands for.
 * @param {object|undefined} front - The front the call was made on.
 * @param {function(*): *} held - What a value the object holds is handed out as.
 * @returns {*} The result as the caller gets it.
 * @internal
 */
export function heldResult(result, raw, front, held) {
	if (result === raw && front !== undefined) return front;
	if (result === null || (typeof result !== "object" && typeof result !== "function")) return result;
	const proto = Reflect.getPrototypeOf(result);
	for (let index = 0; index < ENGINE_ITERATORS.length; index++) {
		if (ENGINE_ITERATORS[index].proto !== proto) continue;
		const next = ENGINE_ITERATORS[index].next;
		const value = (entry) => (entry === raw && front !== undefined ? front : held(entry));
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
	return held(result);
}

/**
 * The arguments of a brand call on a front, as the object gets them: the first function among them (a callback) is
 * run with what the object hands it held (the object itself as the front); what follows it (its `this`) is passed as
 * given.
 * @param {ArrayLike<*>} args - The arguments.
 * @param {object} raw - The object the front stands for.
 * @param {object|undefined} front - The front the call was made on.
 * @param {function(*): *} held - What a value the object holds is handed out as.
 * @returns {ArrayLike<*>} The arguments to pass.
 * @internal
 */
export function heldArguments(args, raw, front, held) {
	let at = -1;
	for (let index = 0; index < args.length && at < 0; index++) if (typeof args[index] === "function") at = index;
	if (at < 0) return args;
	const callback = args[at];
	const value = (entry) => (entry === raw && front !== undefined ? front : held(entry));
	const passed = copyList(args);
	passed[at] = function (...values) {
		const shown = copyList(values);
		for (let index = 0; index < shown.length; index++) shown[index] = value(shown[index]);
		return Reflect.apply(callback, this, shown);
	};
	return passed;
}

export { UNHANDLED };
