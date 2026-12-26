/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/helpers/builtins-registry.mjs
 *	@Date: 2026-11-30T21:20:57-08:00 (1796102457)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-30T14:44:15-08:00 (1798670655)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The process-wide registry of brand patches: one set of wrappers over the language's brand-checked
 * members, shared by every copy of slothlet in the realm, installed while any instance of any copy is alive.
 *
 * @description
 * A built-in member that checks its receiver's internal slots (`Map.prototype.get`, the Date getters, typed-array
 * methods, `ArrayBuffer.isView`) refuses a Proxy, and slothlet hands data out through Proxies (fronts). The registry
 * owns the only wrappers over those members in the process. A wrapper looks its receiver up in a closure `WeakMap`
 * first: when the receiver is a front some copy made through `registry.front`, the front's record answers; otherwise
 * the language's member runs untouched. Nothing is read off the receiver or its prototype chain, no trap of the front
 * runs inside a brand call, and the original never runs on a front.
 *
 * This file imports nothing and reads every built-in it uses from the global once, when it is evaluated. It exports
 * `joinBuiltinsRegistry(families)`, which the first copy to load uses to create the registry at
 * `globalThis[Symbol.for("cldmv.slothlet.builtins")]` and every later copy uses to take it.
 *
 * ## The family table (`src/lib/patches/builtins/*.mjs`), as read here
 *
 * `families` is an array of the family files' default exports, each an array of entries (one level of nesting is
 * flattened). The registry copies what it reads and keeps no reference to the table.
 *
 * - **Host entry** `{ host, wrap?, getters?, generic?, others?, enabled? }`. `host` is a dotted path from the global
 *   (`"Map.prototype"`, `"Atomics"`, `"ArrayBuffer"`, `"Object.prototype"`); the typed-array intrinsic is
 *   `"%TypedArray%.prototype"` (`"TypedArray.prototype"` is read the same). `wrap` maps method keys and `getters`
 *   accessor keys to an access class: `"read"`, `"write"`, `"classifier"`, `"arg0-read"` or `"arg0-write"`. Keys are
 *   strings or well-known symbols (a computed `[Symbol.iterator]`, or the strings `"Symbol.iterator"` /
 *   `"@@iterator"`). `generic` lists keys left alone. `others` (`"wrap"` or `"leave"`) says what happens to an own
 *   function or getter of the host no list names: by default `"wrap"` for a host whose path ends in `.prototype`
 *   other than `Object.prototype`, `"leave"` otherwise. `constructor` is never wrapped by a host entry. `enabled: false`
 *   keeps the entry in the table (its originals are taken and its wrappers made) but leaves its members as they are when
 *   the registry installs; tests turn such a host on through `helpers/builtins-join`, which takes the switch from this
 *   file's {@link internals}.
 * - **Constructor entry**: `{ constructor: "Uint8Array" }`, the global binding's name (also a bare string, or
 *   `{ name | binding | global }` with no `host`). The binding and the native's `prototype.constructor` are one
 *   install unit, and come off as one. Only `Date`, `DataView` and the twelve typed arrays are accepted.
 *
 * ## Canonical keys
 *
 * A record's `call(key, args)` receives `"<host>.<key>"` (`"Map.prototype.get"`, `"Map.prototype.size"`,
 * `"Atomics.load"`) or `"<host>[Symbol.<name>]"` for a symbol key. One function under several keys of a host
 * (`Map.prototype.entries` and `[Symbol.iterator]`) gets one wrapper, whose canonical key is the first key holding it in
 * `Reflect.ownKeys(host)` order. `canonicalKey(host, key)` and `accessClasses(families)` give records the same names.
 *
 * ## Records
 *
 * `registry.front(target, handler, record)` makes `new Proxy(target, handler)` and enrolls it with `record`, whose
 * `call(key, args)`, `construct(name, args, newTarget)` and `kind()` are read once, there, and must be functions or
 * absent. They are called with the record as `this`; `registry.UNHANDLED` declines. `kind()` answers one of
 * `registry.kinds` or `undefined`; classifier answers come from the registry's own table.
 *
 * ## The registry object (shape 1)
 *
 * `{ shape, file, UNHANDLED, kinds, original(host, key), isOriginal(host, key, fn), engineOf(fn), isWrapper(fn),
 * front(target, handler, record), acquire(holder?), release(token), status() }`, frozen, null-prototype, every member a
 * frozen arrow. `original` answers only brand-family keys (tier 1); Part A entry points (tier 2, `TIER2_KEYS`) are
 * answered only by the `isOriginal` predicate. `status()` is `{ installed, unavailable, cycle, tier2 }`.
 *
 * @module @cldmv/slothlet/helpers/builtins-registry
 * @internal
 */

import { checkFrameworkScript } from "#helpers/framework-hashes";

// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();
// Every built-in this file uses, read from the global once, now. The file imports nothing, so these are what the global
// holds when the first copy of slothlet evaluates it.
const NativeReflect = globalThis.Reflect;
const reflectApply = NativeReflect.apply;
const reflectConstruct = NativeReflect.construct;
const reflectDefine = NativeReflect.defineProperty;
const reflectDescriptor = NativeReflect.getOwnPropertyDescriptor;
const reflectGetPrototypeOf = NativeReflect.getPrototypeOf;
const reflectSetPrototypeOf = NativeReflect.setPrototypeOf;
const reflectOwnKeys = NativeReflect.ownKeys;
const reflectGet = NativeReflect.get;
const reflectSet = NativeReflect.set;
const reflectDeleteProperty = NativeReflect.deleteProperty;
const reflectPreventExtensions = NativeReflect.preventExtensions;
const reflectIsExtensible = NativeReflect.isExtensible;
const objectFreeze = globalThis.Object.freeze;
const objectIsFrozen = globalThis.Object.isFrozen;
const objectSeal = globalThis.Object.seal;
const objectIsSealed = globalThis.Object.isSealed;
const objectHasOwn = globalThis.Object.hasOwn;
const objectIs = globalThis.Object.is;
const NativeProxy = globalThis.Proxy;
const NativeWeakMap = globalThis.WeakMap;
const NativeWeakSet = globalThis.WeakSet;
const NativeFinalizationRegistry = globalThis.FinalizationRegistry;
const NativeTypeError = globalThis.TypeError;
const NativeString = globalThis.String;
const NativeSymbol = globalThis.Symbol;
const symbolFor = globalThis.Symbol.for;
const isInteger = globalThis.Number.isInteger;
const nativeProcess = globalThis.process;
const getBuiltinModule = typeof nativeProcess?.getBuiltinModule === "function" ? nativeProcess.getBuiltinModule : null;
const nativeSetTimeout = globalThis.setTimeout;
const nativeClearTimeout = globalThis.clearTimeout;
const nativeSetImmediate = globalThis.setImmediate;
const nativeClearImmediate = globalThis.clearImmediate;

// Prototype methods, taken off an instance's prototype so no member of a constructor is read by name.
const FunctionPrototype = reflectGetPrototypeOf(function () {});
const functionCall = reflectDescriptor(FunctionPrototype, "call").value;
const functionBind = reflectDescriptor(FunctionPrototype, "bind").value;
const functionToString = reflectDescriptor(FunctionPrototype, "toString").value;

/**
 * `fn` called with its receiver first: `uncurry(Map.prototype.get)(map, key)`.
 * @param {Function} fn - The function.
 * @returns {Function} The uncurried form.
 * @private
 */
const uncurry = (fn) => reflectApply(functionBind, functionCall, [fn]);

const WeakMapPrototype = reflectGetPrototypeOf(new NativeWeakMap());
const weakMapGet = uncurry(reflectDescriptor(WeakMapPrototype, "get").value);
const weakMapSet = uncurry(reflectDescriptor(WeakMapPrototype, "set").value);
const WeakSetPrototype = reflectGetPrototypeOf(new NativeWeakSet());
const weakSetHas = uncurry(reflectDescriptor(WeakSetPrototype, "has").value);
const weakSetAdd = uncurry(reflectDescriptor(WeakSetPrototype, "add").value);
const weakSetDelete = uncurry(reflectDescriptor(WeakSetPrototype, "delete").value);
const FinalizationPrototype = reflectGetPrototypeOf(new NativeFinalizationRegistry(() => {}));
const finalizationRegister = uncurry(reflectDescriptor(FinalizationPrototype, "register").value);
const finalizationUnregister = uncurry(reflectDescriptor(FinalizationPrototype, "unregister").value);
const StringPrototype = reflectGetPrototypeOf(new NativeString(""));
const stringSplit = uncurry(reflectDescriptor(StringPrototype, "split").value);
const stringSlice = uncurry(reflectDescriptor(StringPrototype, "slice").value);
const stringStartsWith = uncurry(reflectDescriptor(StringPrototype, "startsWith").value);
const stringEndsWith = uncurry(reflectDescriptor(StringPrototype, "endsWith").value);

/**
 * The key the registry is published under on the global.
 * @type {symbol}
 * @internal
 */
export const REGISTRY_KEY = symbolFor("cldmv.slothlet.builtins");

/**
 * Hosts a family table ships off (`enabled: false`) that tests have turned on, by path. Read at each install cycle.
 * @type {object}
 * @private
 */
let hostsOnForTests = { __proto__: null };

/**
 * Turn on, for tests only, hosts the family table ships off (`enabled: false`), such as `"Object.prototype"`. Takes
 * effect at the next install cycle of a registry this file made, so call it before the first instance of the process
 * (or of the cycle) is created; the host is then installed and restored with the other families as the token count
 * leaves and returns to 0. An empty list turns them all back off from the next cycle. Not exported: it reaches the host
 * through `helpers/builtins-join` (see {@link internals}), guarded like slothlet's other internal exports, so module
 * code that imports this file by URL can't turn a shipped-off host on for the process.
 * @param {Array<string>} paths - Host paths, as the family table writes them.
 * @returns {void}
 * @private
 */
function enableOffByDefaultHostsForTests(paths) {
	const next = { __proto__: null };
	for (let index = 0; index < paths.length; index++) next[hostPath(paths[index])] = true;
	hostsOnForTests = next;
}

/**
 * Whether `helpers/builtins-join` took this file's bindings. A `var` with no initializer, as in slothlet's other files
 * with internals, so a take before this file's top level ran is not reset by that run.
 * @type {boolean|undefined}
 * @private
 */
var internalsTaken;

/**
 * This file's internal bindings, for `helpers/builtins-join` only, which takes them once as it loads and hands the host a
 * guarded copy. Anyone else, and a second take, is refused. This file imports nothing, so the refusal is a plain
 * `TypeError` rather than slothlet's own error.
 * @param {string} consumer - The file asking: its path in slothlet's code folder, without its extension.
 * @returns {{enableOffByDefaultHostsForTests: function(Array<string>): void}} The bindings.
 * @internal
 */
export function internals(consumer) {
	if (consumer !== "lib/helpers/builtins-join" || internalsTaken === true)
		throw new NativeTypeError("builtins registry: these bindings are slothlet's own");
	internalsTaken = true;
	return { enableOffByDefaultHostsForTests };
}

/**
 * Whether tests turned a shipped-off host on.
 * @param {string} path - The host's path.
 * @returns {boolean} True when it is on.
 * @private
 */
function onForTests(path) {
	return objectHasOwn(hostsOnForTests, path);
}

/**
 * This file's URL: frames from it are framework frames in every copy (S6).
 * @type {string}
 * @private
 */
const FILE = import.meta.url;

/**
 * A frozen object with no prototype.
 * @param {object} fields - Its own members.
 * @returns {object} The object.
 * @private
 */
function frozen(fields) {
	const out = { __proto__: null };
	const keys = reflectOwnKeys(fields);
	for (let index = 0; index < keys.length; index++) out[keys[index]] = fields[keys[index]];
	return objectFreeze(out);
}

/**
 * A frozen array of the items given.
 * @param {ArrayLike<*>} items - The items.
 * @returns {Array<*>} The array.
 * @private
 */
function frozenList(items) {
	const out = [];
	for (let index = 0; index < items.length; index++) out[index] = items[index];
	return objectFreeze(out);
}

/**
 * Append to a list without reading its `push`.
 * @param {Array<*>} list - The list.
 * @param {*} value - The value.
 * @returns {void}
 * @private
 */
function append(list, value) {
	list[list.length] = value;
}

/**
 * The well-known symbols, by the name after `Symbol.`.
 * @type {object}
 * @private
 */
const WELL_KNOWN = (() => {
	const out = { __proto__: null };
	const names = [
		"asyncDispose",
		"asyncIterator",
		"dispose",
		"hasInstance",
		"isConcatSpreadable",
		"iterator",
		"match",
		"matchAll",
		"replace",
		"search",
		"species",
		"split",
		"toPrimitive",
		"toStringTag",
		"unscopables"
	];
	for (let index = 0; index < names.length; index++) {
		const symbol = reflectGet(NativeSymbol, names[index]);
		if (typeof symbol === "symbol") out[names[index]] = symbol;
	}
	return objectFreeze(out);
})();

/**
 * What a record's `kind()` may answer, and what each classifier answers for it.
 * @type {Array<string>}
 * @internal
 */
export const KINDS = frozenList([
	"Map",
	"Set",
	"WeakMap",
	"WeakSet",
	"WeakRef",
	"Date",
	"ArrayBuffer",
	"SharedArrayBuffer",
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
	"BigUint64Array",
	"DataView",
	"RegExp",
	"Error",
	"Boolean",
	"Number",
	"String",
	"Symbol",
	"BigInt"
]);

/**
 * The twelve typed-array constructors.
 * @type {Array<string>}
 * @private
 */
const TYPED_ARRAYS = frozenList([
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
 * Per kind: the `Object.prototype.toString` answer (used while that member is installed; slothlet's own table ships it
 * off), `ArrayBuffer.isView`, `Error.isError`, and the typed-array tag.
 * @type {object}
 * @private
 */
const KIND_TABLE = (() => {
	const out = { __proto__: null };
	for (let index = 0; index < KINDS.length; index++) {
		const kind = KINDS[index];
		let typed = false;
		for (let at = 0; at < TYPED_ARRAYS.length; at++) if (TYPED_ARRAYS[at] === kind) typed = true;
		out[kind] = frozen({
			tag: "[object " + kind + "]",
			isView: typed || kind === "DataView",
			isError: kind === "Error",
			typed: typed ? kind : undefined
		});
	}
	return objectFreeze(out);
})();

/**
 * The classifiers the registry answers from its kind table: on which argument they classify and which field of the
 * table they answer. A family key marked `"classifier"` that is not here is wrapped as a plain receiver member.
 * @type {object}
 * @private
 */
const CLASSIFIERS = frozen({
	"Object.prototype.toString": frozen({ arg0: false, field: "tag" }),
	"ArrayBuffer.isView": frozen({ arg0: true, field: "isView" }),
	"Error.isError": frozen({ arg0: true, field: "isError" }),
	"%TypedArray%.prototype[Symbol.toStringTag]": frozen({ arg0: false, field: "typed" })
});

/**
 * Every Part A entry point (tier 2), as `[host, key]` in the declarations' spelling: `"globalThis"`, a dotted path
 * from the global, a Node builtin by specifier then a dotted path, `"process"`, the timer-handle prototypes, and the
 * function-constructor prototypes as `"%AsyncFunction.prototype%"` and the like. A well-known symbol is
 * `"Symbol.<name>"`. The registry answers these only through `isOriginal`, never with the function.
 * @type {Array<Array<string>>}
 * @internal
 */
export const TIER2_KEYS = (() => {
	const out = [];
	const add = (host, keys) => {
		for (let index = 0; index < keys.length; index++) append(out, frozenList([host, keys[index]]));
	};
	// code-capabilities
	add("Function.prototype", ["constructor"]);
	add("%AsyncFunction.prototype%", ["constructor"]);
	add("%GeneratorFunction.prototype%", ["constructor"]);
	add("%AsyncGeneratorFunction.prototype%", ["constructor"]);
	add("globalThis", ["Function"]);
	add("node:vm", ["runInThisContext", "runInNewContext", "runInContext", "compileFunction", "createScript", "Script", "SourceTextModule"]);
	add("node:module.Module.prototype", ["_compile"]);
	add("process", ["binding"]);
	add("node:module", ["register", "registerHooks"]);
	add("node:inspector.Session.prototype", ["connect"]);
	add("node:inspector.Session.prototype", ["connectToMainThread"]);
	add("node:inspector.Session.prototype", ["post"]);
	add("node:inspector", ["open"]);
	add("node:inspector", ["url"]);
	add("node:inspector/promises.Session.prototype", ["post"]);
	add("process", ["_debugProcess"]);
	add("process", ["kill"]);
	add("process", ["_kill"]);
	// promise, function-source, clone
	add("Promise.prototype", ["then"]);
	add("Function.prototype", ["toString"]);
	add("globalThis", ["structuredClone", "postMessage"]);
	add("MessagePort.prototype", ["postMessage"]);
	add("BroadcastChannel.prototype", ["postMessage"]);
	add("Worker.prototype", ["postMessage"]);
	add("node:v8", ["serialize"]);
	add("node:worker_threads.Worker.prototype", ["postMessage"]);
	// scheduler
	add("globalThis", [
		"setTimeout",
		"setInterval",
		"setImmediate",
		"queueMicrotask",
		"requestAnimationFrame",
		"requestIdleCallback",
		"clearTimeout",
		"clearInterval",
		"clearImmediate",
		"cancelAnimationFrame",
		"cancelIdleCallback"
	]);
	add("process", ["nextTick"]);
	add("scheduler", ["postTask"]);
	add("node:timers", ["setTimeout", "setInterval", "setImmediate", "clearTimeout", "clearInterval", "clearImmediate"]);
	add("%Timeout.prototype%", ["close", "refresh", "Symbol.dispose", "Symbol.toPrimitive"]);
	add("%Immediate.prototype%", ["Symbol.dispose"]);
	// event-emitter, event-target, observers
	add("node:events.EventEmitter.prototype", [
		"on",
		"addListener",
		"once",
		"prependListener",
		"prependOnceListener",
		"removeListener",
		"off",
		"rawListeners",
		"removeAllListeners"
	]);
	add("EventTarget.prototype", ["addEventListener", "removeEventListener"]);
	add("globalThis", ["MutationObserver", "ResizeObserver", "IntersectionObserver", "PerformanceObserver", "ReportingObserver"]);
	// async-resource
	add("node:async_hooks.AsyncLocalStorage", ["snapshot", "bind"]);
	add("node:async_hooks", ["AsyncResource", "createHook"]);
	// promise-hooks
	add("node:v8.promiseHooks", ["onInit", "onBefore", "onAfter", "onSettled", "createHook"]);
	// node-callbacks, async-callback-serving
	add("node:fs", [
		"access",
		"appendFile",
		"chmod",
		"chown",
		"close",
		"copyFile",
		"exists",
		"fchmod",
		"fchown",
		"fdatasync",
		"fstat",
		"fsync",
		"ftruncate",
		"futimes",
		"lchmod",
		"lchown",
		"link",
		"lstat",
		"lutimes",
		"mkdir",
		"mkdtemp",
		"mkstemp",
		"open",
		"opendir",
		"read",
		"readdir",
		"readFile",
		"readlink",
		"readv",
		"realpath",
		"rename",
		"rm",
		"rmdir",
		"stat",
		"statfs",
		"symlink",
		"truncate",
		"unlink",
		"utimes",
		"write",
		"writeFile",
		"writev"
	]);
	add("node:fs.realpath", ["native"]);
	add("node:fs.Dir.prototype", ["read", "close"]);
	const resolves = [
		"resolve",
		"resolve4",
		"resolve6",
		"resolveAny",
		"resolveCaa",
		"resolveCname",
		"resolveMx",
		"resolveNaptr",
		"resolveNs",
		"resolvePtr",
		"resolveSoa",
		"resolveSrv",
		"resolveTlsa",
		"resolveTxt",
		"reverse"
	];
	add("node:dns", ["lookup", "lookupService"]);
	add("node:dns", resolves);
	add("node:dns.Resolver.prototype", resolves);
	add("node:crypto", [
		"argon2",
		"checkPrime",
		"decapsulate",
		"diffieHellman",
		"encapsulate",
		"generateKey",
		"generateKeyPair",
		"generatePrime",
		"hkdf",
		"pbkdf2",
		"randomBytes",
		"randomFill",
		"randomInt",
		"scrypt",
		"sign",
		"verify"
	]);
	return objectFreeze(out);
})();

/**
 * The markers a pre-registry (3.x) copy's wrappers carry, naming what they wrap.
 * @type {Array<symbol>}
 * @private
 */
const OLDER_MARKERS = frozenList([
	symbolFor("slothlet.functionSource.original"),
	symbolFor("slothlet.clone.original"),
	symbolFor("slothlet.promise.originalThen")
]);

/**
 * A function with a 3.x copy's wrappers taken off: each marker followed down to what it wraps.
 * @param {*} value - The function found.
 * @returns {*} What the bottom wrapper wraps, or the value.
 * @private
 */
function belowOlderCopies(value) {
	for (let depth = 0; depth < 16 && typeof value === "function"; depth++) {
		let below;
		for (let index = 0; index < OLDER_MARKERS.length && below === undefined; index++) {
			let descriptor;
			try {
				descriptor = reflectDescriptor(value, OLDER_MARKERS[index]);
			} catch {
				descriptor = undefined;
			}
			if (descriptor !== undefined && typeof descriptor.value === "function") below = descriptor.value;
		}
		if (below === undefined) return value;
		value = below;
	}
	return value;
}

/**
 * A key as a family file or a declaration writes it, as a property key: `"Symbol.iterator"` and `"@@iterator"` are the
 * well-known symbol.
 * @param {string|symbol} key - The key.
 * @returns {string|symbol} The property key.
 * @private
 */
function propertyKey(key) {
	if (typeof key !== "string") return key;
	let name = null;
	if (stringStartsWith(key, "Symbol.")) name = stringSlice(key, 7);
	else if (stringStartsWith(key, "@@")) name = stringSlice(key, 2);
	if (name !== null && objectHasOwn(WELL_KNOWN, name)) return WELL_KNOWN[name];
	return key;
}

/**
 * A host path as the registry spells it.
 * @param {string} path - The path.
 * @returns {string} The path, `TypedArray.prototype` read as `%TypedArray%.prototype`.
 * @private
 */
function hostPath(path) {
	if (path === "TypedArray" || stringStartsWith(path, "TypedArray.")) return "%TypedArray%" + stringSlice(path, 10);
	return path;
}

/**
 * The name a record receives for a member: `"Map.prototype.get"`, `"Map.prototype[Symbol.iterator]"`.
 * @param {string} host - The host path.
 * @param {string|symbol} key - The key (a symbol, or its `"Symbol.<name>"` spelling).
 * @returns {string} The canonical key.
 * @internal
 */
export function canonicalKey(host, key) {
	const path = hostPath(host);
	const resolved = propertyKey(key);
	if (typeof resolved === "symbol") {
		const text = NativeString(resolved);
		return path + "[" + stringSlice(text, 7, text.length - 1) + "]";
	}
	return path + "." + resolved;
}

const ACCESS = frozen({ read: true, write: true, classifier: true, "arg0-read": true, "arg0-write": true });
const BINDINGS = (() => {
	const out = { __proto__: null, Date: true, DataView: true };
	for (let index = 0; index < TYPED_ARRAYS.length; index++) out[TYPED_ARRAYS[index]] = true;
	return objectFreeze(out);
})();

/**
 * The family table, read and checked: host entries and constructor names, copied.
 * @param {Array<*>} families - The table.
 * @returns {{hosts: Array<object>, constructors: Array<string>}} What it declares.
 * @private
 */
function readFamilies(families) {
	const hosts = [];
	const constructors = [];
	const entries = [];
	const list = families ?? [];
	for (let index = 0; index < list.length; index++) {
		const item = list[index];
		if (item !== null && typeof item === "object" && reflectGet(item, "length") !== undefined && typeof item !== "string") {
			for (let at = 0; at < item.length; at++) append(entries, item[at]);
		} else append(entries, item);
	}
	for (let index = 0; index < entries.length; index++) {
		const entry = entries[index];
		if (typeof entry === "string") {
			readConstructor(entry, constructors);
			continue;
		}
		if (entry === null || typeof entry !== "object")
			throw new NativeTypeError("builtins registry: a family entry must be an object or a string");
		const host = reflectGet(entry, "host");
		if (host === undefined) {
			const name = objectHasOwn(entry, "constructor")
				? entry.constructor
				: (reflectGet(entry, "name") ?? reflectGet(entry, "binding") ?? reflectGet(entry, "global"));
			readConstructor(name, constructors);
			continue;
		}
		if (typeof host !== "string") throw new NativeTypeError("builtins registry: a family entry's host must be a string");
		const path = hostPath(host);
		const read = (field) => {
			const out = { __proto__: null };
			const source = reflectGet(entry, field);
			if (source === undefined) return out;
			const keys = reflectOwnKeys(source);
			for (let at = 0; at < keys.length; at++) {
				const access = source[keys[at]];
				if (typeof access !== "string" || !objectHasOwn(ACCESS, access))
					throw new NativeTypeError("builtins registry: " + canonicalKey(path, keys[at]) + " has no known access class");
				out[propertyKey(keys[at])] = access;
			}
			return out;
		};
		const generic = { __proto__: null };
		const genericList = reflectGet(entry, "generic") ?? [];
		for (let at = 0; at < genericList.length; at++) generic[propertyKey(genericList[at])] = true;
		const others = reflectGet(entry, "others");
		const defaultOthers = stringEndsWith(path, ".prototype") && path !== "Object.prototype" ? "wrap" : "leave";
		append(hosts, {
			path,
			wrap: read("wrap"),
			getters: read("getters"),
			generic,
			others: others === "wrap" || others === "leave" ? others : defaultOthers,
			enabled: reflectGet(entry, "enabled") !== false
		});
	}
	return { hosts, constructors };
}

/**
 * Add one constructor name from the table, checked.
 * @param {*} name - The global binding's name.
 * @param {Array<string>} constructors - The names so far.
 * @returns {void}
 * @private
 */
function readConstructor(name, constructors) {
	if (typeof name !== "string" || !objectHasOwn(BINDINGS, name))
		throw new NativeTypeError("builtins registry: " + NativeString(name) + " is not a constructor the registry swaps");
	for (let index = 0; index < constructors.length; index++) if (constructors[index] === name) return;
	append(constructors, name);
}

/**
 * The hosts a family table must declare before the registry is made from it: every host the design wraps (B3.2). With
 * the fourteen constructor units in {@link BINDINGS}, this is the full set; the creator's table is final for the
 * process (a family a later copy adds is never covered), so a table missing any of them never creates the registry.
 * @type {Array<string>}
 * @private
 */
const REQUIRED_HOSTS = frozenList([
	"Map.prototype",
	"Set.prototype",
	"WeakMap.prototype",
	"WeakSet.prototype",
	"WeakRef.prototype",
	"Date.prototype",
	"ArrayBuffer.prototype",
	"SharedArrayBuffer.prototype",
	"%TypedArray%.prototype",
	"Uint8Array.prototype",
	"DataView.prototype",
	"RegExp.prototype",
	"Boolean.prototype",
	"Number.prototype",
	"String.prototype",
	"Symbol.prototype",
	"BigInt.prototype",
	"Atomics",
	"ArrayBuffer",
	"Error"
]);

/**
 * Whether a family table, as {@link readFamilies} read it, declares every required host and constructor unit.
 * @param {{hosts: Array<object>, constructors: Array<string>}} table - The table.
 * @returns {string|null} The first host or constructor it misses, or null when it has them all.
 * @private
 */
function missingFamily(table) {
	for (let index = 0; index < REQUIRED_HOSTS.length; index++) {
		let found = false;
		for (let at = 0; at < table.hosts.length && !found; at++) found = table.hosts[at].path === REQUIRED_HOSTS[index];
		if (!found) return REQUIRED_HOSTS[index];
	}
	const names = reflectOwnKeys(BINDINGS);
	for (let index = 0; index < names.length; index++) {
		let found = false;
		for (let at = 0; at < table.constructors.length && !found; at++) found = table.constructors[at] === names[index];
		if (!found) return names[index];
	}
	return null;
}

/**
 * Every member a family table wraps, by canonical key, with its access class.
 * @param {Array<*>} families - The table.
 * @returns {object} `{ [canonical]: class }`, frozen, no prototype.
 * @internal
 */
export function accessClasses(families) {
	const { hosts } = readFamilies(families);
	const out = { __proto__: null };
	for (let index = 0; index < hosts.length; index++) {
		const { path, wrap, getters } = hosts[index];
		const add = (map) => {
			const keys = reflectOwnKeys(map);
			for (let at = 0; at < keys.length; at++) out[canonicalKey(path, keys[at])] = map[keys[at]];
		};
		add(wrap);
		add(getters);
	}
	return objectFreeze(out);
}

/**
 * The own data value at `object[key]`, without running a getter.
 * @param {*} object - The object.
 * @param {string|symbol} key - The key.
 * @returns {*} The value, or undefined.
 * @private
 */
function dataOf(object, key) {
	if (object === null || (typeof object !== "object" && typeof object !== "function")) return undefined;
	let descriptor;
	try {
		descriptor = reflectDescriptor(object, key);
	} catch {
		return undefined;
	}
	return descriptor !== undefined && objectHasOwn(descriptor, "value") ? descriptor.value : undefined;
}

/**
 * A frozen copy of a descriptor with no prototype.
 * @param {PropertyDescriptor} descriptor - The descriptor.
 * @returns {object} The copy.
 * @private
 */
function descriptorCopy(descriptor) {
	if (objectHasOwn(descriptor, "value"))
		return frozen({
			__proto__: null,
			value: descriptor.value,
			writable: descriptor.writable,
			enumerable: descriptor.enumerable,
			configurable: descriptor.configurable
		});
	return frozen({
		__proto__: null,
		get: descriptor.get,
		set: descriptor.set,
		enumerable: descriptor.enumerable,
		configurable: descriptor.configurable
	});
}

/**
 * Create a registry over `root` (the global by default) from a family table, without publishing it.
 * @param {Array<*>} families - The family table (see the file's description).
 * @param {{root?: object, debug?: function(string): void}} [options] - The object host paths start from, and where
 *   one-line notes go (a host left alone, a key left alone).
 * @returns {object} The registry.
 * @internal
 */
export function createBuiltinsRegistry(families, options) {
	const root = options?.root ?? globalThis;
	const debugSink = typeof options?.debug === "function" ? options.debug : null;
	const table = readFamilies(families);

	const UNHANDLED = objectFreeze({ __proto__: null });
	const EMPTY = objectFreeze([]);
	/** Enrolled fronts → their record and its members, read once at `front()`. */
	const FRONTS = new NativeWeakMap();
	/** Registry wrappers → the original each wraps. */
	const ENGINE = new NativeWeakMap();
	/** Registry wrappers. */
	const WRAPPERS = new NativeWeakSet();
	/** Tier 1: host → { key: descriptor }. */
	const TIER1 = new NativeWeakMap();
	/** Tier 2: host → { key: descriptor }. */
	const TIER2 = new NativeWeakMap();
	/** Live tokens. */
	const LIVE = new NativeWeakSet();
	let tier2Count = 0;

	const debug = (message) => {
		if (debugSink === null) return;
		try {
			debugSink("builtins: " + message);
		} catch {
			// A sink that throws loses its line; the registry carries on.
		}
	};

	// ---- resolving paths ---------------------------------------------------------------------------------------

	const handlePrototype = (make, clear) => {
		if (root !== globalThis || typeof make !== "function") return null;
		try {
			const handle = make(() => {}, 0);
			const proto = handle !== null && typeof handle === "object" ? reflectGetPrototypeOf(handle) : null;
			if (typeof handle?.unref === "function") handle.unref();
			clear(handle);
			return proto;
		} catch {
			return null;
		}
	};
	const iteratorPrototype = (ctorName, make) => {
		try {
			const value = make(dataOf(root, ctorName));
			const proto = value === undefined ? null : reflectGetPrototypeOf(value);
			return proto ?? null;
		} catch {
			return null;
		}
	};
	const SPECIAL = {
		__proto__: null,
		"%TypedArray%": () => {
			const u8 = dataOf(root, "Uint8Array");
			return typeof u8 === "function" ? reflectGetPrototypeOf(u8) : null;
		},
		"%MapIteratorPrototype%": () =>
			iteratorPrototype("Map", (Ctor) =>
				typeof Ctor === "function" ? reflectApply(dataOf(Ctor.prototype, "entries"), new Ctor(), []) : undefined
			),
		"%SetIteratorPrototype%": () =>
			iteratorPrototype("Set", (Ctor) =>
				typeof Ctor === "function" ? reflectApply(dataOf(Ctor.prototype, "values"), new Ctor(), []) : undefined
			),
		"%ArrayIteratorPrototype%": () =>
			iteratorPrototype("Array", (Ctor) =>
				typeof Ctor === "function" ? reflectApply(dataOf(Ctor.prototype, "values"), [], []) : undefined
			),
		"%StringIteratorPrototype%": () =>
			iteratorPrototype("String", (Ctor) =>
				typeof Ctor === "function" ? reflectApply(dataOf(Ctor.prototype, WELL_KNOWN.iterator), "", []) : undefined
			),
		"%RegExpStringIteratorPrototype%": () =>
			iteratorPrototype("RegExp", (Ctor) =>
				typeof Ctor === "function" ? reflectApply(dataOf(Ctor.prototype, WELL_KNOWN.matchAll), new Ctor("x", "g"), [""]) : undefined
			),
		"%Timeout.prototype%": () => handlePrototype(nativeSetTimeout, nativeClearTimeout),
		"%Immediate.prototype%": () => handlePrototype(nativeSetImmediate, nativeClearImmediate),
		"%AsyncFunction.prototype%": () => (root === globalThis ? reflectGetPrototypeOf(async function () {}) : null),
		"%GeneratorFunction.prototype%": () => (root === globalThis ? reflectGetPrototypeOf(function* () {}) : null),
		"%AsyncGeneratorFunction.prototype%": () => (root === globalThis ? reflectGetPrototypeOf(async function* () {}) : null)
	};

	/**
	 * The object a host path names, reading data properties only; null when it isn't there.
	 * @param {string} path - The path.
	 * @returns {object|null} The host.
	 */
	const resolve = (path) => {
		const segments = stringSplit(path, ".");
		let at = 0;
		let value;
		const first = segments[0];
		if (first === "globalThis") {
			value = root;
			at = 1;
		} else if (first === "process") {
			value = dataOf(root, "process");
			at = 1;
		} else if (stringStartsWith(first, "node:")) {
			if (root !== globalThis || getBuiltinModule === null) return null;
			try {
				value = reflectApply(getBuiltinModule, nativeProcess, [first]);
			} catch {
				return null;
			}
			at = 1;
		} else if (objectHasOwn(SPECIAL, first)) {
			value = SPECIAL[first]();
			at = 1;
		} else if (objectHasOwn(SPECIAL, first + "." + (segments[1] ?? "")) && segments.length >= 2) {
			value = SPECIAL[first + "." + segments[1]]();
			at = 2;
		} else value = root;
		for (; at < segments.length; at++) {
			value = dataOf(value, segments[at]);
			if (value === undefined) return null;
		}
		return value !== null && (typeof value === "object" || typeof value === "function") ? value : null;
	};

	// ---- the snapshot -------------------------------------------------------------------------------------------

	const record = (store, host, key, descriptor) => {
		let keys = weakMapGet(store, host);
		if (keys === undefined) {
			keys = { __proto__: null };
			weakMapSet(store, host, keys);
		}
		if (!objectHasOwn(keys, key)) keys[key] = descriptorCopy(descriptor);
	};
	const recordKey = (store, host, key) => {
		let descriptor;
		try {
			descriptor = reflectDescriptor(host, key);
		} catch {
			return false;
		}
		if (descriptor === undefined) return false;
		if (store === TIER2 && objectHasOwn(descriptor, "value")) {
			const below = belowOlderCopies(descriptor.value);
			if (below !== descriptor.value)
				descriptor = {
					__proto__: null,
					value: below,
					writable: descriptor.writable,
					enumerable: descriptor.enumerable,
					configurable: descriptor.configurable
				};
		}
		record(store, host, key, descriptor);
		return true;
	};
	const recordAll = (host) => {
		let keys;
		try {
			keys = reflectOwnKeys(host);
		} catch {
			return;
		}
		for (let index = 0; index < keys.length; index++) recordKey(TIER1, host, keys[index]);
	};

	const hostUnits = [];
	for (let index = 0; index < table.hosts.length; index++) {
		const entry = table.hosts[index];
		const host = resolve(entry.path);
		if (host === null) continue;
		if (entry.others === "wrap") recordAll(host);
		else {
			const lists = [entry.wrap, entry.getters, entry.generic];
			for (let at = 0; at < lists.length; at++) {
				const keys = reflectOwnKeys(lists[at]);
				for (let k = 0; k < keys.length; k++) recordKey(TIER1, host, keys[k]);
			}
		}
		append(hostUnits, { name: entry.path, entry, host });
	}
	const constructorUnits = [];
	for (let index = 0; index < table.constructors.length; index++) {
		const name = table.constructors[index];
		const native = dataOf(root, name);
		if (typeof native !== "function") continue;
		recordKey(TIER1, root, name);
		recordAll(native);
		const prototype = dataOf(native, "prototype");
		if (prototype !== undefined && prototype !== null) recordAll(prototype);
		append(constructorUnits, { name: "globalThis." + name, binding: name, native, prototype });
	}
	// Read by slothlet's captures, never patched.
	const extras = [
		"Map",
		"Set",
		"WeakMap",
		"WeakSet",
		"%TypedArray%",
		"%MapIteratorPrototype%",
		"%SetIteratorPrototype%",
		"%ArrayIteratorPrototype%",
		"%StringIteratorPrototype%",
		"%RegExpStringIteratorPrototype%"
	];
	for (let index = 0; index < TYPED_ARRAYS.length; index++) append(extras, TYPED_ARRAYS[index]);
	for (let index = 0; index < extras.length; index++) {
		const host = resolve(extras[index]);
		if (host !== null) recordAll(host);
		if (index >= 10 && host !== null) {
			const prototype = dataOf(host, "prototype");
			if (prototype !== undefined && prototype !== null) recordAll(prototype);
		}
	}
	for (let index = 0; index < TIER2_KEYS.length; index++) {
		const host = resolve(TIER2_KEYS[index][0]);
		if (host === null) continue;
		const key = propertyKey(TIER2_KEYS[index][1]);
		const tier1 = weakMapGet(TIER1, host);
		if (tier1 !== undefined && objectHasOwn(tier1, key)) continue;
		if (recordKey(TIER2, host, key)) tier2Count++;
	}

	// ---- recognition ------------------------------------------------------------------------------------------------

	const engineOf = (fn) => {
		const original = weakMapGet(ENGINE, fn);
		return original === undefined ? fn : original;
	};
	const isWrapper = (fn) => weakSetHas(WRAPPERS, fn);
	const isPropertyKey = (key) => typeof key === "string" || typeof key === "symbol";
	const original = (host, key) => {
		if (!isPropertyKey(key)) return undefined;
		const keys = weakMapGet(TIER1, engineOf(host));
		return keys !== undefined && objectHasOwn(keys, key) ? keys[key] : undefined;
	};
	const isOriginal = (host, key, fn) => {
		if (!isPropertyKey(key) || (typeof fn !== "function" && (fn === null || typeof fn !== "object"))) return false;
		const native = engineOf(host);
		let keys = weakMapGet(TIER1, native);
		let descriptor = keys !== undefined && objectHasOwn(keys, key) ? keys[key] : undefined;
		if (descriptor === undefined) {
			keys = weakMapGet(TIER2, native);
			descriptor = keys !== undefined && objectHasOwn(keys, key) ? keys[key] : undefined;
		}
		if (descriptor === undefined) return false;
		return objectHasOwn(descriptor, "value") ? descriptor.value === fn : descriptor.get === fn;
	};

	// ---- wrappers -----------------------------------------------------------------------------------------------

	const matchShape = (wrapper, native) => {
		reflectDefine(wrapper, "length", { __proto__: null, value: native.length, writable: false, enumerable: false, configurable: true });
		reflectDefine(wrapper, "name", { __proto__: null, value: native.name, writable: false, enumerable: false, configurable: true });
		weakMapSet(ENGINE, wrapper, native);
		weakSetAdd(WRAPPERS, wrapper);
		return wrapper;
	};

	/**
	 * A wrapper that dispatches on its receiver.
	 * @param {Function} native - The original.
	 * @param {string} canonical - Its canonical key.
	 * @returns {Function} The wrapper.
	 */
	const methodWrapper = (native, canonical) => {
		const call = uncurry(native);
		let wrapper;
		switch (native.length) {
			case 0:
				wrapper = {
					m() {
						const front = weakMapGet(FRONTS, this);
						if (front !== undefined && front.invoke !== null) {
							const result = reflectApply(front.invoke, front.record, [canonical, arguments]);
							if (result !== UNHANDLED) return result;
						}
						return arguments.length === 0 ? call(this) : reflectApply(native, this, arguments);
					}
				}.m;
				break;
			case 1:
				wrapper = {
					m(a) {
						const front = weakMapGet(FRONTS, this);
						if (front !== undefined && front.invoke !== null) {
							const result = reflectApply(front.invoke, front.record, [canonical, arguments]);
							if (result !== UNHANDLED) return result;
						}
						return arguments.length === 1 ? call(this, a) : reflectApply(native, this, arguments);
					}
				}.m;
				break;
			case 2:
				wrapper = {
					m(a, b) {
						const front = weakMapGet(FRONTS, this);
						if (front !== undefined && front.invoke !== null) {
							const result = reflectApply(front.invoke, front.record, [canonical, arguments]);
							if (result !== UNHANDLED) return result;
						}
						return arguments.length === 2 ? call(this, a, b) : reflectApply(native, this, arguments);
					}
				}.m;
				break;
			case 3:
				wrapper = {
					m(a, b, c) {
						const front = weakMapGet(FRONTS, this);
						if (front !== undefined && front.invoke !== null) {
							const result = reflectApply(front.invoke, front.record, [canonical, arguments]);
							if (result !== UNHANDLED) return result;
						}
						return arguments.length === 3 ? call(this, a, b, c) : reflectApply(native, this, arguments);
					}
				}.m;
				break;
			default:
				wrapper = {
					m() {
						const front = weakMapGet(FRONTS, this);
						if (front !== undefined && front.invoke !== null) {
							const result = reflectApply(front.invoke, front.record, [canonical, arguments]);
							if (result !== UNHANDLED) return result;
						}
						return reflectApply(native, this, arguments);
					}
				}.m;
		}
		return matchShape(wrapper, native);
	};

	/**
	 * A wrapper that dispatches on its first argument (`Atomics.*`).
	 * @param {Function} native - The original.
	 * @param {string} canonical - Its canonical key.
	 * @returns {Function} The wrapper.
	 */
	const argumentWrapper = (native, canonical) =>
		matchShape(
			{
				m(a) {
					const front = weakMapGet(FRONTS, a);
					if (front !== undefined && front.invoke !== null) {
						const result = reflectApply(front.invoke, front.record, [canonical, arguments]);
						if (result !== UNHANDLED) return result;
					}
					return reflectApply(native, this, arguments);
				}
			}.m,
			native
		);

	/**
	 * A getter that dispatches on its receiver.
	 * @param {Function} native - The original getter.
	 * @param {string} canonical - Its canonical key.
	 * @returns {Function} The wrapper.
	 */
	const getterWrapper = (native, canonical) => {
		const call = uncurry(native);
		return matchShape(
			reflectDescriptor(
				{
					get g() {
						const front = weakMapGet(FRONTS, this);
						if (front !== undefined && front.invoke !== null) {
							const result = reflectApply(front.invoke, front.record, [canonical, EMPTY]);
							if (result !== UNHANDLED) return result;
						}
						return call(this);
					}
				},
				"g"
			).get,
			native
		);
	};

	/**
	 * The kind a front's record reports, when it is one of {@link KINDS}.
	 * @param {object} front - The front's bound record members.
	 * @returns {object|undefined} The kind's table row.
	 */
	const kindRow = (front) => {
		if (front.kind === null) return undefined;
		const kind = reflectApply(front.kind, front.record, EMPTY);
		return typeof kind === "string" && objectHasOwn(KIND_TABLE, kind) ? KIND_TABLE[kind] : undefined;
	};

	/**
	 * A classifier: answers from the kind table for an enrolled front, the native otherwise.
	 * @param {Function} native - The original.
	 * @param {{arg0: boolean, field: string}} spec - What it classifies and answers.
	 * @param {boolean} getter - Whether it is an accessor's getter.
	 * @returns {Function} The wrapper.
	 */
	const classifierWrapper = (native, spec, getter) => {
		const field = spec.field;
		if (getter)
			return matchShape(
				reflectDescriptor(
					{
						get g() {
							const front = weakMapGet(FRONTS, this);
							if (front !== undefined) {
								const row = kindRow(front);
								if (row !== undefined) return row[field];
							}
							return reflectApply(native, this, EMPTY);
						}
					},
					"g"
				).get,
				native
			);
		if (spec.arg0)
			return matchShape(
				{
					m(a) {
						const front = weakMapGet(FRONTS, a);
						if (front !== undefined) {
							const row = kindRow(front);
							if (row !== undefined) return row[field];
						}
						return reflectApply(native, this, arguments);
					}
				}.m,
				native
			);
		return matchShape(
			{
				m() {
					const front = weakMapGet(FRONTS, this);
					if (front !== undefined) {
						const row = kindRow(front);
						if (row !== undefined) return row[field];
					}
					return reflectApply(native, this, arguments);
				}
			}.m,
			native
		);
	};

	// ---- constructor statics ---------------------------------------------------------------------------------------
	//
	// A constructor wrapper W stands in for the native as the global binding while installed, so code reads and changes
	// the statics on W. Each time W goes on, every one of its statics is copied afresh from the native's property, with
	// the same descriptor: a data property stays a data property with the same value, `writable`, `enumerable` and
	// `configurable`. Stubbing libraries read a static's descriptor and expect a `value` (sinon's `stub`, `spy` and
	// `replace`, `node:test`'s `mock.method`), and only a data property can tell a seal from a freeze.
	//
	// - What code changes on W while it is the binding (a static assigned, defined over, added or deleted) stays on W, is
	//   never carried to the native, and lasts until W next goes on, which copies the native's statics again. A library
	//   that made the change undoes it on the object it read, W or, once W is off, the native; neither undo can be
	//   outlived by a carried change, and none is left on W for a later cycle to show.
	// - A static the native holds mocked as W goes on (not the language's own, `isLanguageOwn`: a spy, stub or assignment
	//   made before the instance came up) is the one exception: W gets an accessor that reads the native's, and writes an
	//   assignment to it, so the library's restore, on the native or through the binding, shows at once. An assignment
	//   of the language's own value is a restore: the key is a plain copy again from then on. A descriptor defined over
	//   the accessor on W answers on W, and is carried to the native when W comes off (`carryRestores`), as plain JS
	//   would have made it there, unless the native changed since slothlet last saw it.
	// - Any other change code makes on the native through a reference it took before W went on is not seen through W
	//   until W next goes on.
	// - A closing of W (non-extensible, sealed, frozen, or one static made non-configurable or read-only while W is
	//   non-extensible) can't be undone, so it is carried to the native when W comes off (`closeNative`).

	/** Own keys of a constructor that are not statics. */
	const NOT_STATICS = frozen({ length: true, name: true, prototype: true });
	const isStatic = (key) => !objectHasOwn(NOT_STATICS, key);

	/**
	 * Whether two descriptors describe the same property.
	 * @param {PropertyDescriptor|undefined} a - One.
	 * @param {PropertyDescriptor|undefined} b - The other.
	 * @returns {boolean} True when they match.
	 */
	const sameDescriptor = (a, b) => {
		if (a === undefined || b === undefined) return a === b;
		if (a.enumerable !== b.enumerable || a.configurable !== b.configurable) return false;
		const data = objectHasOwn(a, "value");
		if (data !== objectHasOwn(b, "value")) return false;
		return data ? a.writable === b.writable && objectIs(a.value, b.value) : a.get === b.get && a.set === b.set;
	};

	/**
	 * A plain copy of a descriptor, for a definition.
	 * @param {PropertyDescriptor} descriptor - The descriptor.
	 * @returns {PropertyDescriptor} The copy.
	 */
	const plainDescriptor = (descriptor) =>
		objectHasOwn(descriptor, "value")
			? {
					__proto__: null,
					value: descriptor.value,
					writable: descriptor.writable,
					enumerable: descriptor.enumerable,
					configurable: descriptor.configurable
				}
			: {
					__proto__: null,
					get: descriptor.get,
					set: descriptor.set,
					enumerable: descriptor.enumerable,
					configurable: descriptor.configurable
				};

	const tryDefine = (host, key, descriptor) => {
		try {
			return reflectDefine(host, key, descriptor);
		} catch {
			return false;
		}
	};
	const tryDelete = (host, key) => {
		try {
			return reflectDeleteProperty(host, key);
		} catch {
			return false;
		}
	};

	/**
	 * The error the language throws for a strict assignment to a read-only static of the native.
	 * @param {object} statics - The constructor's statics state.
	 * @param {PropertyKey} key - The static.
	 * @returns {TypeError} The error.
	 */
	const readOnly = (statics, key) =>
		new NativeTypeError(
			"Cannot assign to read only property '" +
				NativeString(key) +
				"' of function '" +
				reflectApply(functionToString, statics.native, EMPTY) +
				"'"
		);

	/**
	 * Whether a function is one of the language's own, under a given name: its source text, read with the
	 * `Function.prototype.toString` this file captured, is `function <name>() { [native code] }`. A mock written in
	 * JavaScript, a bound function, a Proxy and a native function stored under another key all answer otherwise.
	 * @param {*} fn - The value.
	 * @param {string} name - The name the language gives it (`now`, `[Symbol.iterator]`).
	 * @returns {boolean} True when it is.
	 */
	const isNativeCode = (fn, name) => {
		if (typeof fn !== "function") return false;
		let source;
		try {
			source = reflectApply(functionToString, fn, EMPTY);
		} catch {
			return false;
		}
		return source === "function " + name + "() { [native code] }";
	};

	/**
	 * Whether a static is a data property holding the language's own value, as opposed to a mock or anything else put
	 * there. A function is the language's own when its source text is the language's for that key. A value that is not
	 * a function is one only when it can never change (non-writable and non-configurable, as `BYTES_PER_ELEMENT`): the
	 * language gives these constructors no other. The language's constructors have no accessor statics of their own
	 * (`Symbol.species` is on `%TypedArray%`, which is never swapped), so an accessor, or no property, answers false.
	 * @param {PropertyKey} key - The static.
	 * @param {PropertyDescriptor|undefined} descriptor - Its descriptor.
	 * @returns {boolean} True when it is the language's own.
	 */
	const isLanguageOwn = (key, descriptor) => {
		if (descriptor === undefined || !objectHasOwn(descriptor, "value")) return false;
		const { value } = descriptor;
		if (typeof value !== "function") return descriptor.writable === false && descriptor.configurable === false;
		return isNativeCode(value, typeof key === "symbol" ? "[" + stringSlice(NativeString(key), 7, -1) + "]" : key);
	};

	/**
	 * Note what the native holds for a forwarded static, as slothlet sees it: as W goes on, at each read or assignment
	 * through the forwarder, and as W comes off. `statics.seen` keeps the descriptor as it is (absent included), for the
	 * carry to tell whether the native changed since; `statics.recorded` keeps the last data property, which a copy of
	 * the forwarder found on the native answers.
	 * @param {object} statics - The constructor's statics state.
	 * @param {PropertyKey} key - The static.
	 * @param {PropertyDescriptor|undefined} descriptor - The native's descriptor of it.
	 * @returns {void}
	 */
	const noteForwarded = (statics, key, descriptor) => {
		statics.seen[key] = descriptor === undefined ? undefined : plainDescriptor(descriptor);
		if (descriptor !== undefined && objectHasOwn(descriptor, "value")) statics.recorded[key] = plainDescriptor(descriptor);
	};

	/**
	 * The accessor pair through which W reads and writes a static the native held mocked as W went on: made once per key.
	 * An assignment that puts the language's own value back on the native is the mock's restore: W's key becomes a plain
	 * copy of it again, so a later stub meets a data property.
	 *
	 * Code can read the pair off W as a descriptor and define it, or a half of it, on the native (a saved descriptor
	 * defined back through the global binding after the last shutdown, or the half a spy's accessor leaves behind). A
	 * half of the pair on the native writes or reads through itself without end: an assignment there calls the
	 * forwarder's setter, which writes to the native again. So each half first puts the native's property back as the
	 * plain data property last recorded for it (`noteForwarded`), and a descriptor on the native that holds either half
	 * of the pair is taken for a copy of it. When the native's property can't be redefined (the native was sealed or
	 * frozen over the copy), the pair stays and answers as that data property would: a read gives the recorded value,
	 * and an assignment changes it, or throws as on a read-only property when the native is frozen.
	 * @param {object} statics - The constructor's statics state.
	 * @param {PropertyKey} key - The static.
	 * @returns {{get: Function, set: Function}} The pair.
	 */
	const forwarderOf = (statics, key) => {
		let pair = statics.forwarders[key];
		if (pair !== undefined) return pair;
		const { native, W } = statics;
		/**
		 * The native's descriptor, with a copy of the pair — or of either of its halves — found there turned back into
		 * the recorded data property.
		 * @returns {PropertyDescriptor|undefined|null} The descriptor, or null when a copy is there and stays.
		 */
		const nativeDescriptor = () => {
			const descriptor = reflectDescriptor(native, key);
			if (descriptor?.get !== pair.get && descriptor?.set !== pair.set) return descriptor;
			return tryDefine(native, key, statics.recorded[key]) ? reflectDescriptor(native, key) : null;
		};
		pair = {
			__proto__: null,
			get: () => {
				const descriptor = nativeDescriptor();
				if (descriptor === null) return statics.recorded[key].value;
				noteForwarded(statics, key, descriptor);
				return reflectGet(native, key);
			},
			set: (value) => {
				if (nativeDescriptor() === null) {
					if (objectIsFrozen(native)) throw readOnly(statics, key);
					statics.recorded[key].value = value;
					return;
				}
				// A frozen W's statics are read-only, as on a frozen constructor. An accessor can't tell sloppy code from
				// strict, so the assignment throws in both (BUILTINS.md).
				if (objectIsFrozen(W) || !reflectSet(native, key, value)) throw readOnly(statics, key);
				const now = reflectDescriptor(native, key);
				noteForwarded(statics, key, now);
				// The setter can be taken off W and called after W's key was defined over: that definition stays.
				if (!isLanguageOwn(key, now) || reflectDescriptor(W, key)?.get !== pair.get) return;
				statics.forwarded[key] = false;
				tryDefine(W, key, plainDescriptor(now));
			}
		};
		statics.forwarders[key] = pair;
		return pair;
	};

	/**
	 * Copy the native's statics onto W, as W is about to become the global binding: every static of W is made the
	 * native's again, and a static W has that the native hasn't is removed. Nothing W held from an earlier cycle is kept.
	 * A static the native holds mocked (`isLanguageOwn` false, a writable, configurable data property) gets a forwarding
	 * accessor instead of a copy; `statics.forwarded` names those keys for this cycle. A copy of an earlier cycle's
	 * forwarder — or of a half of it — found on the native (a saved descriptor, or a spy's accessor, defined there
	 * through the global binding) is taken back to the data property it stands for first, as a read or assignment
	 * through the forwarder would, so the copies taken now answer it and an assignment made while W is up shows.
	 * @param {object} statics - The constructor's statics state.
	 * @returns {void}
	 */
	const syncStatics = (statics) => {
		const { native, W } = statics;
		const forwarded = { __proto__: null };
		const keys = reflectOwnKeys(native);
		for (let index = 0; index < keys.length; index++) {
			const key = keys[index];
			if (!isStatic(key)) continue;
			let nativeDescriptor = reflectDescriptor(native, key);
			const pair = statics.forwarders[key];
			if (pair !== undefined && (nativeDescriptor?.get === pair.get || nativeDescriptor?.set === pair.set)) {
				if (tryDefine(native, key, statics.recorded[key])) nativeDescriptor = reflectDescriptor(native, key);
			}
			let next;
			if (nativeDescriptor.configurable && nativeDescriptor.writable === true && !isLanguageOwn(key, nativeDescriptor)) {
				// Mocked on the native as W goes on: forwarded, so the restore shows at once.
				noteForwarded(statics, key, nativeDescriptor);
				const pair = forwarderOf(statics, key);
				next = { __proto__: null, get: pair.get, set: pair.set, enumerable: nativeDescriptor.enumerable, configurable: true };
				forwarded[key] = true;
			} else next = plainDescriptor(nativeDescriptor);
			if (!sameDescriptor(reflectDescriptor(W, key), next)) tryDefine(W, key, next);
		}
		const own = reflectOwnKeys(W);
		for (let index = 0; index < own.length; index++) {
			const key = own[index];
			if (isStatic(key) && !objectHasOwn(native, key)) tryDelete(W, key);
		}
		statics.forwarded = forwarded;
		if (!reflectIsExtensible(native) && reflectIsExtensible(W)) {
			try {
				reflectPreventExtensions(W);
			} catch {
				// Nothing more can be done.
			}
		}
	};

	/**
	 * Carry to the native, as W comes off, what was defined on W over a forwarding accessor while W was up (a saved
	 * descriptor defined back through the global binding, the language's own or another mock): plain JS would have made
	 * that definition on the native. A data definition is carried, and so is an accessor that holds neither the
	 * forwarder's getter nor its setter: it reads and writes nothing through the forwarder, so putting it on the native
	 * cannot make the forwarder write through itself. An accessor that holds a half of the pair stays where it is — a
	 * spy's does (its accessor carries the forwarder's setter) — since carrying it would put that half on the native,
	 * where the forwarder would then write through itself, and a restore made on W after the shutdown could never undo
	 * it. After the last shutdown the native answers with the mock it held under it, until that mock's own restore
	 * replaces it. The carry happens only when the native still holds what slothlet last saw there (`statics.seen`):
	 * the definition replaced the forwarder, so nothing was read through it since, and a native that changed after that
	 * was changed by code holding a reference to it (a later stub), whose change stays. The value a copy of the
	 * forwarder answers is recorded before the carry, so it is what the native held under the definition. Besides this,
	 * and an assignment to a forwarded static, which the forwarder writes to the native, nothing else is written to it.
	 * @param {object} statics - The constructor's statics state.
	 * @returns {void}
	 */
	const carryRestores = (statics) => {
		const { native, W, forwarded } = statics;
		const keys = reflectOwnKeys(forwarded);
		for (let index = 0; index < keys.length; index++) {
			const key = keys[index];
			if (!forwarded[key]) continue;
			const own = reflectDescriptor(W, key);
			const current = reflectDescriptor(native, key);
			const unchanged = sameDescriptor(current, statics.seen[key]);
			noteForwarded(statics, key, current);
			if (own !== undefined && unchanged) {
				const pair = statics.forwarders[key];
				const holdsHalf = pair !== undefined && !objectHasOwn(own, "value") && (own.get === pair.get || own.set === pair.set);
				if (!holdsHalf) tryDefine(native, key, plainDescriptor(own));
			}
		}
		statics.forwarded = { __proto__: null };
	};

	/**
	 * Carry a closing of W to the native as W comes off: none of it can be undone, so the native must answer as closed
	 * for the rest of the process, as a closed constructor would. A frozen W freezes the native and a sealed W seals it.
	 * Otherwise each property W made non-configurable (and, for a data property, read-only) is made so on the native,
	 * and the native is made non-extensible. Values are never carried: a value changed on W stays on W.
	 * @param {object} statics - The constructor's statics state.
	 * @returns {void}
	 */
	const closeNative = (statics) => {
		const { native, W } = statics;
		if (reflectIsExtensible(W) || !reflectIsExtensible(native)) return;
		try {
			if (objectIsFrozen(W)) {
				objectFreeze(native);
				return;
			}
			if (objectIsSealed(W)) objectSeal(native);
			const keys = reflectOwnKeys(W);
			for (let index = 0; index < keys.length; index++) {
				const key = keys[index];
				const own = reflectDescriptor(W, key);
				if (own.configurable) continue;
				const current = reflectDescriptor(native, key);
				if (current === undefined) continue;
				const locked = { __proto__: null, configurable: false };
				if (objectHasOwn(own, "value") && !own.writable && objectHasOwn(current, "value")) locked.writable = false;
				tryDefine(native, key, locked);
			}
			reflectPreventExtensions(native);
		} catch {
			debug("uninstall could not carry a closing to the native");
		}
	};

	/**
	 * A constructor wrapper: a plain function whose statics answer as the native's (see "constructor statics" above).
	 * @param {string} name - The binding's name.
	 * @param {Function} native - The native constructor.
	 * @returns {{W: Function, statics: object}} The wrapper and its statics state.
	 */
	const constructorWrapper = (name, native) => {
		const isDate = name === "Date";
		const W = function (a, b, c) {
			if (new.target === undefined) return reflectApply(native, this, arguments);
			const target = new.target === W ? native : new.target;
			if (arguments.length !== 0) {
				const front = weakMapGet(FRONTS, a);
				if (front !== undefined) {
					const row = kindRow(front);
					if (row !== undefined) {
						if (isDate) {
							if (row === KIND_TABLE.Date && arguments.length === 1 && front.invoke !== null) {
								const time = reflectApply(front.invoke, front.record, ["Date.prototype.getTime", EMPTY]);
								if (time !== UNHANDLED) return reflectConstruct(native, [time], target);
							}
						} else if ((row === KIND_TABLE.ArrayBuffer || row === KIND_TABLE.SharedArrayBuffer) && front.construct !== null) {
							const built = reflectApply(front.construct, front.record, [name, arguments, target]);
							if (built !== UNHANDLED) return built;
						}
					}
				}
			}
			if (target === native) {
				switch (arguments.length) {
					case 0:
						return new native();
					case 1:
						return new native(a);
					case 2:
						return new native(a, b);
					case 3:
						return new native(a, b, c);
				}
			}
			return reflectConstruct(native, arguments, target);
		};
		reflectDefine(W, "length", { __proto__: null, value: native.length, writable: false, enumerable: false, configurable: true });
		reflectDefine(W, "name", { __proto__: null, value: native.name, writable: false, enumerable: false, configurable: true });
		const prototype = reflectDescriptor(native, "prototype");
		reflectDefine(W, "prototype", {
			__proto__: null,
			value: prototype.value,
			writable: prototype.writable,
			enumerable: prototype.enumerable,
			configurable: prototype.configurable
		});
		reflectSetPrototypeOf(W, reflectGetPrototypeOf(native));
		const statics = {
			__proto__: null,
			native,
			W,
			forwarders: { __proto__: null },
			forwarded: { __proto__: null },
			recorded: { __proto__: null },
			seen: { __proto__: null }
		};
		syncStatics(statics);
		weakMapSet(ENGINE, W, native);
		weakSetAdd(WRAPPERS, W);
		return { W, statics };
	};

	// ---- fronts ---------------------------------------------------------------------------------------------------

	/**
	 * The bound members a record answers through, read once from the record object: a wrapper calls them with the
	 * record as `this`, so a front costs one small object rather than three bound functions.
	 * @param {object} recordObject - The record whose members are read.
	 * @returns {object} `{ record, invoke, construct, kind }`, frozen, absent members null.
	 * @private
	 */
	const membersOf = (recordObject) => {
		const take = (name) => {
			const fn = reflectGet(recordObject, name);
			if (fn === undefined) return null;
			if (typeof fn !== "function") throw new NativeTypeError("builtins registry: a record's " + name + " must be a function");
			return fn;
		};
		return objectFreeze({
			__proto__: null,
			record: recordObject,
			invoke: take("call"),
			construct: take("construct"),
			kind: take("kind")
		});
	};

	const front = (target, handler, recordObject) => {
		if (target === null || (typeof target !== "object" && typeof target !== "function"))
			throw new NativeTypeError("builtins registry: front() needs an object target");
		if (recordObject === null || (typeof recordObject !== "object" && typeof recordObject !== "function"))
			throw new NativeTypeError("builtins registry: front() needs a record object");
		const proxy = new NativeProxy(target, handler);
		weakMapSet(FRONTS, proxy, membersOf(recordObject));
		return proxy;
	};

	/**
	 * Register a raw value with a record, so the wrappers dispatch on it as a receiver or as argument 0 exactly as
	 * they do on a front, while the value itself stays what consumers hold: slothlet hands built-in data members of
	 * the api out raw (#330, #2367), and their brand calls reach this record's `call`, which decides them — a write
	 * the way the plain write of the member's path is decided, a read let through as the language's own.
	 * @param {object} value - The raw object to register.
	 * @param {object} recordObject - The record: `call`, and optionally `construct` and `kind`.
	 * @returns {void}
	 * @internal
	 */
	const rawFront = (value, recordObject) => {
		if (value === null || (typeof value !== "object" && typeof value !== "function"))
			throw new NativeTypeError("builtins registry: rawFront() needs an object");
		if (recordObject === null || (typeof recordObject !== "object" && typeof recordObject !== "function"))
			throw new NativeTypeError("builtins registry: rawFront() needs a record object");
		weakMapSet(FRONTS, value, membersOf(recordObject));
	};

	// ---- units: what one install writes --------------------------------------------------------------------------

	let units = null;

	/**
	 * The wrapper plan of one host unit, made from the snapshot.
	 * @param {{entry: object, host: object, name: string}} unit - The unit.
	 * @returns {Array<object>} `{ key, slot, original, wrapper }` per key the unit writes.
	 */
	const planHost = (unit) => {
		const { entry, host } = unit;
		const snapshot = weakMapGet(TIER1, host);
		if (snapshot === undefined) return [];
		const plan = [];
		const made = [];
		const keys = reflectOwnKeys(snapshot);
		for (let index = 0; index < keys.length; index++) {
			const key = keys[index];
			if (key === "constructor" || objectHasOwn(entry.generic, key)) continue;
			const descriptor = snapshot[key];
			const slot = objectHasOwn(descriptor, "value") ? "value" : "get";
			const fn = descriptor[slot];
			if (typeof fn !== "function") continue;
			const access = objectHasOwn(entry.wrap, key) ? entry.wrap[key] : objectHasOwn(entry.getters, key) ? entry.getters[key] : null;
			if (access === null && entry.others !== "wrap") continue;
			let wrapper;
			for (let at = 0; at < made.length; at++) if (made[at].original === fn && made[at].slot === slot) wrapper = made[at].wrapper;
			if (wrapper === undefined) {
				const canonical = canonicalKey(entry.path, key);
				if (access === "classifier" && objectHasOwn(CLASSIFIERS, canonical))
					wrapper = classifierWrapper(fn, CLASSIFIERS[canonical], slot === "get");
				else if (slot === "get") wrapper = getterWrapper(fn, canonical);
				else if (access === "arg0-read" || access === "arg0-write") wrapper = argumentWrapper(fn, canonical);
				else wrapper = methodWrapper(fn, canonical);
				append(made, { original: fn, slot, wrapper });
			}
			append(plan, { host, key, label: canonicalKey(entry.path, key), slot, original: fn, wrapper });
		}
		return plan;
	};

	const ensureUnits = () => {
		if (units !== null) return units;
		units = [];
		for (let index = 0; index < hostUnits.length; index++) {
			const unit = hostUnits[index];
			append(units, {
				name: unit.name,
				host: unit.host,
				prototype: true,
				enabled: unit.entry.enabled,
				plan: planHost(unit),
				journal: []
			});
		}
		for (let index = 0; index < constructorUnits.length; index++) {
			const unit = constructorUnits[index];
			const { W, statics } = constructorWrapper(unit.binding, unit.native);
			const plan = [{ host: root, key: unit.binding, label: unit.name, slot: "value", original: unit.native, wrapper: W }];
			if (unit.prototype !== undefined && unit.prototype !== null)
				append(plan, {
					host: unit.prototype,
					key: "constructor",
					label: unit.binding + ".prototype.constructor",
					slot: "value",
					original: unit.native,
					wrapper: W
				});
			append(units, { name: unit.name, host: null, prototype: false, whole: true, enabled: true, plan, journal: [], statics });
		}
		return units;
	};

	/**
	 * The hosts the toFastProperties construct takes from fast mode to dictionary mode: the primitive-wrapper
	 * prototypes. On Node 24 and Node 26 (V8 13.6 and 14) any use of an already-fast `String.prototype`,
	 * `Number.prototype` or `Boolean.prototype` as a new map's prototype — this construct, and an ordinary
	 * `Object.create` or `setPrototypeOf` call alike — takes it to dictionary mode, and no plain-JS construct takes
	 * one back out (only the natives-only `%ToFastProperties` does; a dictionary `Date.prototype` is the opposite
	 * case: the construct is what takes it back out). The wrapper writes alone leave a fast prototype fast, so the
	 * construct has nothing to do for these hosts and must not run on them. (Issue #1161.)
	 * @type {object}
	 * @private
	 */
	const CONSTRUCT_DICTIONARIES = objectFreeze({
		__proto__: null,
		"String.prototype": true,
		"Number.prototype": true,
		"Boolean.prototype": true
	});

	/**
	 * Make V8 take a prototype whose members were redefined as a prototype again (the toFastProperties idiom), unless
	 * it is a host the construct itself takes to dictionary mode ({@link CONSTRUCT_DICTIONARIES}).
	 * @param {object} unit - The unit whose host is taken as a prototype again.
	 * @returns {void}
	 */
	const reoptimize = (unit) => {
		if (CONSTRUCT_DICTIONARIES[unit.name]) return;
		const host = unit.host;
		try {
			const Shape = function () {};
			Shape.prototype = host;
			new Shape();
		} catch {
			// An engine without the effect, or a host that can't be a prototype: nothing to do.
		}
	};

	let unavailable = [];

	const undo = (journal) => {
		for (let index = journal.length - 1; index >= 0; index--) {
			const { host, key, previous } = journal[index];
			try {
				reflectDefine(host, key, previous);
			} catch {
				// Nothing more can be done for this key.
			}
		}
		journal.length = 0;
	};

	const installUnit = (unit) => {
		const { plan, journal } = unit;
		// Preflight: read every key, write nothing.
		const actions = [];
		let leaveAll = false;
		for (let index = 0; index < plan.length; index++) {
			const step = plan[index];
			let current;
			try {
				current = reflectDescriptor(step.host, step.key);
			} catch {
				current = undefined;
			}
			let action = "leave";
			if (current !== undefined && objectHasOwn(current, step.slot)) {
				const found = current[step.slot];
				if (found === step.wrapper) action = "adopt";
				else if (found === step.original) {
					action = "write";
					if (!current.configurable && (step.slot === "get" || !current.writable)) {
						append(unavailable, unit.name);
						debug(unit.name + " is locked; left alone this cycle");
						return;
					}
				}
			}
			if (action === "leave") {
				if (unit.whole) leaveAll = true;
				else {
					append(unavailable, step.label);
					debug(step.label + " holds something else; left alone this cycle");
				}
			}
			append(actions, { step, action, current });
		}
		if (leaveAll) {
			append(unavailable, unit.name);
			debug(unit.name + " holds something else; left alone this cycle");
			return;
		}
		// The binding is a constructor unit's first step. Holding the native, W is brought up to it before it goes on;
		// holding W already (put back by a third party), W is what code has been using, and is taken as it is.
		if (unit.whole && actions[0].action === "write") syncStatics(unit.statics);
		for (let index = 0; index < actions.length; index++) {
			const { step, action, current } = actions[index];
			if (action === "leave") continue;
			const previous =
				step.slot === "value"
					? {
							__proto__: null,
							value: step.original,
							writable: current.writable,
							enumerable: current.enumerable,
							configurable: current.configurable
						}
					: { __proto__: null, get: step.original, set: current.set, enumerable: current.enumerable, configurable: current.configurable };
			if (action === "write") {
				const next =
					step.slot === "value"
						? {
								__proto__: null,
								value: step.wrapper,
								writable: current.writable,
								enumerable: current.enumerable,
								configurable: current.configurable
							}
						: { __proto__: null, get: step.wrapper, set: current.set, enumerable: current.enumerable, configurable: current.configurable };
				let written;
				try {
					written = reflectDefine(step.host, step.key, next);
				} catch {
					written = false;
				}
				if (!written) {
					undo(journal);
					append(unavailable, unit.name);
					debug(unit.name + " refused a definition; undone and left alone this cycle");
					return;
				}
			}
			append(journal, { host: step.host, key: step.key, label: step.label, slot: step.slot, previous, installed: step.wrapper });
		}
		if (unit.prototype && journal.length !== 0) reoptimize(unit);
	};

	/**
	 * Whether a journal entry's key still holds the wrapper that was installed there.
	 * @param {object} entry - The journal entry.
	 * @returns {boolean} True when it does.
	 */
	const stillHolds = (entry) => {
		let current;
		try {
			current = reflectDescriptor(entry.host, entry.key);
		} catch {
			current = undefined;
		}
		return current !== undefined && objectHasOwn(current, entry.slot) && current[entry.slot] === entry.installed;
	};
	const restore = (entry) => {
		if (!stillHolds(entry)) {
			debug("uninstall left " + entry.label + ": it no longer holds the wrapper");
			return;
		}
		try {
			reflectDefine(entry.host, entry.key, entry.previous);
		} catch {
			debug("uninstall could not restore " + entry.label);
		}
	};

	/**
	 * Whether a journal entry's key holds again what it held before the install.
	 * @param {object} entry - The journal entry.
	 * @returns {boolean} True when it does.
	 */
	const holdsPrevious = (entry) => {
		let current;
		try {
			current = reflectDescriptor(entry.host, entry.key);
		} catch {
			current = undefined;
		}
		return current !== undefined && objectHasOwn(current, entry.slot) && current[entry.slot] === entry.previous[entry.slot];
	};

	/**
	 * Take a constructor unit down as one: its global binding and `prototype.constructor` come back to the native together,
	 * or both stay.
	 *
	 * - The binding holds W: both come back.
	 * - The binding holds the native again (a library put back the `Date` it captured before W went on, as `mockdate`
	 *   does): `prototype.constructor` comes back too, so `new Date().constructor === Date`.
	 * - The binding holds something else (a fake-timers `Date` that captured W): that party may put W back after this
	 *   cycle, and restoring `prototype.constructor` alone would then leave `new Date().constructor !== Date`. So the pair
	 *   stays, the next cycle adopts W where it finds it, and takes both down at its end.
	 * @param {object} unit - The unit.
	 * @returns {void}
	 */
	const uninstallConstructor = (unit) => {
		const { journal } = unit;
		if (journal.length === 0) return;
		carryRestores(unit.statics);
		closeNative(unit.statics);
		if (stillHolds(journal[0])) for (let index = journal.length - 1; index >= 0; index--) restore(journal[index]);
		else if (holdsPrevious(journal[0])) for (let index = journal.length - 1; index >= 1; index--) restore(journal[index]);
		else debug("uninstall left " + unit.name + ": its binding holds something else, so the unit stays as a pair");
		journal.length = 0;
	};

	const uninstallUnit = (unit) => {
		if (unit.whole) {
			uninstallConstructor(unit);
			return;
		}
		const { journal } = unit;
		for (let index = journal.length - 1; index >= 0; index--) restore(journal[index]);
		journal.length = 0;
		if (unit.prototype) reoptimize(unit);
	};

	// ---- count, tokens, state ---------------------------------------------------------------------------------

	let count = 0;
	let installed = false;
	let busy = false;
	let cycle = 0;

	const installAll = () => {
		installed = true;
		cycle++;
		unavailable = [];
		const list = ensureUnits();
		for (let index = 0; index < list.length; index++) {
			// A host the table ships off stays as it is, unless a test turned it on before this cycle.
			if (!list[index].enabled && !onForTests(list[index].name)) continue;
			try {
				installUnit(list[index]);
			} catch {
				undo(list[index].journal);
				append(unavailable, list[index].name);
			}
		}
	};
	const uninstallAll = () => {
		const list = ensureUnits();
		for (let index = list.length - 1; index >= 0; index--) {
			try {
				uninstallUnit(list[index]);
			} catch {
				list[index].journal.length = 0;
			}
		}
		installed = false;
	};
	const settle = () => {
		if (busy) return;
		busy = true;
		try {
			for (let guard = 0; guard < 64; guard++) {
				if (count > 0 && !installed) installAll();
				else if (count === 0 && installed) uninstallAll();
				else break;
			}
		} catch {
			// Failure never escapes acquire or release.
		} finally {
			busy = false;
		}
	};

	const releaseToken = (token) => {
		if (!weakSetHas(LIVE, token)) return false;
		weakSetDelete(LIVE, token);
		count--;
		try {
			finalizationUnregister(holders, token);
		} catch {
			// Not registered.
		}
		settle();
		return true;
	};
	const holders = new NativeFinalizationRegistry((token) => {
		releaseToken(token);
	});
	const acquire = (holder) => {
		const token = objectFreeze({ __proto__: null });
		weakSetAdd(LIVE, token);
		count++;
		if (holder !== null && (typeof holder === "object" || typeof holder === "function")) {
			try {
				finalizationRegister(holders, holder, token, token);
			} catch {
				// A holder that can't be registered (a registered symbol, the token itself) pins until released.
			}
		}
		settle();
		return token;
	};
	const release = (token) => {
		if (token === null || typeof token !== "object") return false;
		return releaseToken(token);
	};
	const status = () => frozen({ installed, unavailable: frozenList(unavailable), cycle, tier2: tier2Count });

	return frozen({
		shape: 1,
		file: FILE,
		UNHANDLED,
		kinds: KINDS,
		original: objectFreeze((host, key) => original(host, key)),
		isOriginal: objectFreeze((host, key, fn) => isOriginal(host, key, fn)),
		engineOf: objectFreeze((fn) => engineOf(fn)),
		isWrapper: objectFreeze((fn) => isWrapper(fn)),
		front: objectFreeze((target, handler, recordObject) => front(target, handler, recordObject)),
		rawFront: objectFreeze((value, recordObject) => rawFront(value, recordObject)),
		acquire: objectFreeze((holder) => acquire(holder)),
		release: objectFreeze((token) => release(token)),
		status: objectFreeze(() => status())
	});
}

const MEMBERS = frozenList(["original", "isOriginal", "engineOf", "isWrapper", "front", "rawFront", "acquire", "release", "status"]);

/**
 * Whether a registry found on the global has shape 1 or later, published as the creator publishes it.
 * @param {PropertyDescriptor|undefined} descriptor - The global property's descriptor.
 * @returns {boolean} True for a registry this copy can use.
 * @private
 */
function validRegistry(descriptor) {
	if (descriptor === undefined || !objectHasOwn(descriptor, "value") || descriptor.writable || descriptor.configurable) return false;
	const value = descriptor.value;
	if (value === null || typeof value !== "object" || !objectIsFrozen(value)) return false;
	const shape = dataOf(value, "shape");
	if (!isInteger(shape) || shape < 1) return false;
	for (let index = 0; index < MEMBERS.length; index++) if (typeof dataOf(value, MEMBERS[index]) !== "function") return false;
	const unhandled = dataOf(value, "UNHANDLED");
	return unhandled !== null && typeof unhandled === "object" && typeof dataOf(value, "file") === "string";
}

/**
 * Take the realm's registry, creating and publishing it from this copy's family table when there is none and the table
 * declares every family the registry wraps (an empty or partial table creates nothing and returns null).
 * @param {Array<*>} families - This copy's family table (used only when this copy creates the registry).
 * @param {{debug?: function(string): void}} [options] - Where one-line notes go.
 * @returns {object|null} The registry, or null when the one found is not a registry this copy can use, or there is
 *   none and this copy's table is incomplete (it then runs with no brand coverage and captures the built-ins live).
 * @internal
 */
export function joinBuiltinsRegistry(families, options) {
	let descriptor;
	try {
		descriptor = reflectDescriptor(globalThis, REGISTRY_KEY);
	} catch {
		descriptor = { value: null };
	}
	if (descriptor !== undefined) {
		if (validRegistry(descriptor)) return descriptor.value;
		if (typeof options?.debug === "function") {
			try {
				options.debug("builtins: the registry on the global is not one this copy can use; running without brand patches");
			} catch {
				// A sink that throws loses its line.
			}
		}
		return null;
	}
	// The creator's table is final for the process (B7): a copy whose table misses a family never creates the registry,
	// so it can't fix the process at partial coverage. It runs uncovered (plain Proxies, live captures) and publishes
	// nothing; a later copy with the full table creates it.
	const missing = missingFamily(readFamilies(families));
	if (missing !== null) {
		if (typeof options?.debug === "function") {
			try {
				options.debug("builtins: this copy's family table has no " + missing + "; running without brand patches");
			} catch {
				// A sink that throws loses its line.
			}
		}
		return null;
	}
	const registry = createBuiltinsRegistry(families, { debug: options?.debug });
	let published;
	try {
		published = reflectDefine(globalThis, REGISTRY_KEY, {
			__proto__: null,
			value: registry,
			writable: false,
			enumerable: false,
			configurable: false
		});
	} catch {
		published = false;
	}
	if (!published && typeof options?.debug === "function") {
		try {
			options.debug("builtins: the registry could not be published on the global; this copy keeps its own");
		} catch {
			// A sink that throws loses its line.
		}
	}
	return registry;
}
