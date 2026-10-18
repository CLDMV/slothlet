/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: /src/lib/handlers/leaf-imports.mjs
 *	@Date: 2026-10-17T21:31:41-07:00 (1792297901)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-10-18T09:03:16-07:00 (1792339396)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Gate everything a raw import of a leaf's file hands out (#626).
 * @module @cldmv/slothlet/handlers/leaf-imports
 * @internal
 *
 * @description
 * A leaf is reached through `self`, where the permission gate sees who is calling. A file of the instance that
 * imports a leaf's file is served a shim of it instead (see `helpers/instance-imports.mjs`), and the shim passes
 * each exported value through the gate built here. Only primitives pass as they are; every function and object
 * is handed out as a view the gate controls:
 *
 * - **A function** is called through the api's copy of that very function (a function exported under several
 *   names is one function), so hooks, context and the permission gate apply as they do for `self.<path>(…)`. A
 *   member the api reaches through a wrapper above it (an array element, a static method) is called through the
 *   wrapper the api built for it; a function the api holds no copy of — one the importer set on a view, say — is
 *   refused with permissions on, never run with the leaf's own values. Its own members (statics, `prototype`,
 *   anything set on it) are read through the same view, and `instanceof` answers as for the function itself.
 * - **An object or array** is read through to the real one, so its data stays live and writes reach it; every
 *   member read — data, accessor, symbol-keyed, non-enumerable, through `Object.getOwnPropertyDescriptor`, at any
 *   depth — comes back gated. A method the engine supplies (a `Map`'s `get`, an array's `map`, a promise's
 *   `then`) runs on the real object, and what it returns or passes to a callback comes back gated.
 *
 * What a gated call returns is what the api's call returns, as through `self`.
 *
 * Gated views differ per importer — two importers of one leaf hold different objects. The gate calls built-ins
 * captured when slothlet loaded (see `helpers/primordials.mjs`), so a module replacing `Reflect.get` or
 * `Function.prototype.call` is never handed a real value.
 *
 * Who calls. The importing file is the caller the gated function answers to, wherever it is handed:
 *
 * - Called by the importer's own code — the module running the call is one of the importer's leaves — it is a
 *   `self` call by that module, checked against that module.
 * - Called by anything else — a leaf of the callee the function was handed to, a timer, the host — the call is
 *   checked against whoever is calling AND against the importer, so handing the function on never lends the
 *   holder's rights to it, bound, behind a getter or a Proxy included.
 *
 * A helper outside the api tree is not a module of its own: it runs as whichever leaf calls into it. Its
 * importer is therefore every leaf above it in the instance's import graph, and a call made from outside them
 * must be allowed for each; a helper no leaf of the instance imports is refused.
 */

import { SlothletError } from "@cldmv/slothlet/errors";
import { ComponentBase } from "#factories/component-base";
import { resolveWrapper } from "#handlers/unified-wrapper";
import { genuineWrappers } from "#handlers/trusted-root";
import { isFrameworkReservedKey } from "@cldmv/slothlet/helpers/reserved-keys";
import { instanceImporters, isGatedLeafExport, isLeafFile, realSlashPath } from "@cldmv/slothlet/helpers/instance-imports";
import {
	ArrayIsArray,
	ArrayPrototypeIndexOf,
	ArrayPrototypeJoin,
	ArrayPrototypePush,
	ArrayPrototypeSlice,
	FunctionPrototypeBind,
	FunctionPrototypeSymbolHasInstance,
	MapPrototypeForEach,
	MapPrototypeGet,
	MapPrototypeGetSize,
	MapPrototypeHas,
	MapPrototypeSet,
	ObjectHasOwn,
	ObjectKeys,
	PromisePrototypeThen,
	ProxyConstructor,
	ReflectApply,
	ReflectConstruct,
	ReflectDefineProperty,
	ReflectDeleteProperty,
	ReflectGet,
	ReflectGetOwnPropertyDescriptor,
	ReflectGetPrototypeOf,
	ReflectHas,
	ReflectIsExtensible,
	ReflectOwnKeys,
	ReflectSet,
	SafeMap,
	SafeSet,
	SafeWeakMap,
	SafeWeakSet,
	SetPrototypeAdd,
	SetPrototypeDelete,
	SetPrototypeForEach,
	SetPrototypeHas,
	StringConstructor,
	StringPrototypeEndsWith,
	StringPrototypeStartsWith,
	SymbolPrototypeToString,
	WeakMapPrototypeGet,
	WeakMapPrototypeHas,
	WeakMapPrototypeSet,
	WeakSetPrototypeAdd,
	WeakSetPrototypeHas,
	isIntrinsicFunction,
	isIntrinsicObject,
	isPromise
} from "@cldmv/slothlet/helpers/primordials";

/**
 * The engine's own `Function.prototype[Symbol.hasInstance]`.
 * @type {Function}
 * @private
 */
const FUNCTION_HAS_INSTANCE = Function.prototype[Symbol.hasInstance];

/**
 * Root members of the api that are framework surface, never a module's leaves.
 * @type {Set<string>}
 * @private
 */
const FRAMEWORK_ROOTS = new SafeSet(["slothlet", "shutdown", "destroy"]);

/**
 * Whether a file sits inside a folder (or is the folder's own path).
 * @param {string} file - Forward-slash file path.
 * @param {string|null} folder - Forward-slash folder (or file) path.
 * @returns {boolean} True when `file` is `folder` or below it.
 * @private
 */
function isWithin(file, folder) {
	return (
		folder !== null && (file === folder || StringPrototypeStartsWith(file, StringPrototypeEndsWith(folder, "/") ? folder : `${folder}/`))
	);
}

/**
 * A wrapper's file as a real path, or null.
 * @param {object} wrapper - The wrapper.
 * @returns {string|null} The real path.
 * @private
 */
function wrapperFile(wrapper) {
	const file = wrapper.____slothletInternal?.filePath;
	return typeof file === "string" ? realSlashPath(file) : null;
}

/**
 * The keys of the conversions the language makes synchronously (`${view}`, `+view`, `JSON.stringify(view)`): a
 * call of one that cannot be made at once is refused rather than answered with a promise.
 * @type {Set<string>}
 * @private
 */
const PROTOCOL_KEYS = new SafeSet(["toString", "valueOf", "toJSON", "Symbol(Symbol.toPrimitive)"]);

/**
 * A key as an export-path segment.
 * @param {string|symbol} key - The key.
 * @returns {string} The segment.
 * @private
 */
function segment(key) {
	return typeof key === "symbol" ? SymbolPrototypeToString(key) : StringConstructor(key);
}

/**
 * An array with one more item, built without the array's own (replaceable) iteration.
 * @param {Array<*>} items - The array.
 * @param {*} item - The item to add.
 * @returns {Array<*>} A new array.
 * @private
 */
function appended(items, item) {
	const out = ArrayPrototypeSlice(items, 0);
	ArrayPrototypePush(out, item);
	return out;
}

/**
 * Builds and runs the gate behind a leaf's shim.
 * @class LeafImportGate
 * @extends ComponentBase
 * @package
 */
export class LeafImportGate extends ComponentBase {
	static slothletProperty = "leafImports";

	/**
	 * Gates by `leaf\0importer`, so every shim of one pair shares one set of gated values.
	 * @type {Map<string, Function>}
	 * @private
	 */
	#gates = new SafeMap();

	/**
	 * The shims' refill functions by leaf: run after every call into the leaf — through a view or through the
	 * api — so the bindings a shim exports follow what the leaf now holds.
	 * @type {Map<string, Set<Function>>}
	 * @private
	 */
	#fills = new SafeMap();

	/**
	 * Every gated view, mapped back to the real value it stands for.
	 * @type {WeakMap<object, *>}
	 * @private
	 */
	#reals = new SafeWeakMap();

	/**
	 * Functions and objects an importer put into the leaf's values through a view: the importer's own, never the
	 * leaf's — even once the api, materializing later, has adopted one as a member.
	 * @type {WeakSet<object>}
	 * @private
	 */
	#foreign = new SafeWeakSet();

	/**
	 * The api's wrappers by real file path, and by the value they were built from; rebuilt when a lookup misses.
	 * @type {{byFile: Map<string, Array<object>>, byImpl: WeakMap<object, Array<object>>}|null}
	 * @private
	 */
	#index = null;

	/**
	 * The leaves a helper file acts for, with the graph edge count they were read at.
	 * @type {Map<string, {edges: number, files: Set<string>}>}
	 * @private
	 */
	#importerLeafCache = new SafeMap();

	/**
	 * Create the gate for one instance.
	 * @param {object} slothlet - Slothlet class instance.
	 * @package
	 */
	constructor(slothlet) {
		super(slothlet);
	}

	/**
	 * The function a shim passes each export of `leaf` through, for one importer. It carries `track(fill)`, which
	 * registers the shim's refill function.
	 * @param {string} leaf - Real path of the leaf's file.
	 * @param {string} importer - Real path of the importing file.
	 * @returns {((exportPath: string[], value: *) => *) & {track: (fill: Function) => void}} The gate.
	 * @public
	 *
	 * @example
	 * const g = gate.gateFor("/app/api/db/query.mjs", "/app/api/report/build.mjs");
	 * const query = g(["query"], realQuery);
	 */
	gateFor(leaf, importer) {
		const key = `${leaf}\0${importer}`;
		let gate = MapPrototypeGet(this.#gates, key);
		if (!gate) {
			const memo = new SafeWeakMap();
			gate = (exportPath, value) => this.#gate(leaf, importer, exportPath, value, memo);
			gate.track = (fill) => {
				let fills = MapPrototypeGet(this.#fills, leaf);
				if (!fills) MapPrototypeSet(this.#fills, leaf, (fills = new SafeSet()));
				SetPrototypeAdd(fills, fill);
			};
			MapPrototypeSet(this.#gates, key, gate);
			// Under lazy composition a leaf another file imports is materialized now, so the api holds its copy by
			// the time the importer calls it — a `new`, which cannot wait, included.
			if (this.slothlet.config?.mode === "lazy") PromisePrototypeThen(this.#walk(leaf), undefined, () => {});
		}
		return gate;
	}

	/**
	 * Refill the shims of the leaf a completed api call ran in (#626): the unified wrapper reports each call it
	 * completes, so an `export let` the leaf assigns during a call the host made through the api is seen by its
	 * importers too. Free when no shim of any leaf exists.
	 * @param {string|null} filePath - The file of the wrapper that was called.
	 * @param {*} result - What the call returned.
	 * @returns {*} The result, unchanged.
	 * @public
	 *
	 * @example
	 * return gate.afterCall(wrapper.____slothletInternal.filePath, result);
	 */
	afterCall(filePath, result) {
		if (MapPrototypeGetSize(this.#fills) === 0 || typeof filePath !== "string") return result;
		const fills = MapPrototypeGet(this.#fills, realSlashPath(filePath));
		if (!fills) return result;
		const refill = () => SetPrototypeForEach(fills, (fill) => fill());
		if (isPromise(result)) PromisePrototypeThen(result, refill, refill);
		else refill();
		return result;
	}

	/**
	 * The real path of the file of the module whose call of this instance is running now, or null: decides which
	 * instance — and which file — an import with no instance tag of its own answers as (code with no module of its
	 * own, a `require()` that names none).
	 * @returns {string|null} The file, or null when no module call of the instance runs.
	 * @public
	 *
	 * @example
	 * gate.callerFile(); // null from the host
	 */
	callerFile() {
		const identity = this.slothlet.contextManager?.getCallerIdentity?.(this.slothlet.instanceID);
		const live = identity?.unresolved ? null : (identity?.currentWrapper ?? null);
		return live !== null && genuineWrappers.has(live) ? wrapperFile(live) : null;
	}

	/**
	 * Refuse an import of a leaf whose shim could not be built.
	 * @param {string} leaf - The leaf's file.
	 * @param {string} importer - The importing file.
	 * @param {*} error - Why building it failed.
	 * @returns {never}
	 * @throws {SlothletError} LEAF_IMPORT_UNLOADABLE.
	 * @public
	 *
	 * @example
	 * gate.refuse("/app/api/a.mjs", "/app/api/b.mjs", error);
	 */
	refuse(leaf, importer, error) {
		throw new SlothletError("LEAF_IMPORT_UNLOADABLE", { leaf, importer }, error);
	}

	/**
	 * Gate one value: a primitive as it is, a function or object as the view this importer holds of it (one view
	 * per value, so identity holds within the importer).
	 * @param {string} leaf - The leaf's file.
	 * @param {string} importer - The importing file.
	 * @param {string[]} exportPath - Where the value was reached in the leaf's module namespace.
	 * @param {*} value - The value.
	 * @param {WeakMap<object, object>} memo - This importer's views, by value.
	 * @returns {*} The gated value.
	 * @private
	 */
	#gate(leaf, importer, exportPath, value, memo) {
		if (!isGatedLeafExport(value)) return value;
		// A view handed back in stays the view; it is not wrapped again.
		if (WeakMapPrototypeHas(this.#reals, value)) return value;
		let gated = WeakMapPrototypeGet(memo, value);
		if (!gated) {
			gated = this.#view(leaf, importer, exportPath, value, memo);
			WeakMapPrototypeSet(memo, value, gated);
			WeakMapPrototypeSet(this.#reals, gated, value);
		}
		return gated;
	}

	/**
	 * The real value behind a view, or the value itself.
	 * @param {*} value - A value.
	 * @returns {*} The real value.
	 * @private
	 */
	#real(value) {
		return (typeof value === "object" || typeof value === "function") && value !== null && WeakMapPrototypeHas(this.#reals, value)
			? WeakMapPrototypeGet(this.#reals, value)
			: value;
	}

	/**
	 * Record a value an importer writes into the leaf's values: its own, unless it is a view of the leaf's.
	 * @param {*} value - The value written.
	 * @returns {void}
	 * @private
	 */
	#markForeign(value, depth = 0) {
		if (typeof value !== "function" && (typeof value !== "object" || value === null)) return;
		if (WeakMapPrototypeHas(this.#reals, value) || WeakSetPrototypeHas(this.#foreign, value) || depth > 32) return;
		WeakSetPrototypeAdd(this.#foreign, value);
		// What it holds is the importer's too: an object of its own nesting a function of its own.
		let keys;
		try {
			keys = ReflectOwnKeys(value);
		} catch {
			return;
		}
		for (let i = 0; i < keys.length; i++) {
			let descriptor;
			try {
				descriptor = ReflectGetOwnPropertyDescriptor(value, keys[i]);
			} catch {
				continue;
			}
			if (descriptor && ObjectHasOwn(descriptor, "value")) this.#markForeign(descriptor.value, depth + 1);
		}
	}

	/**
	 * Arguments with every view replaced by its real value — for a call into the leaf's own function, whose
	 * values they are.
	 * @param {Array<*>} args - The arguments.
	 * @returns {Array<*>} The unwrapped arguments.
	 * @private
	 */
	#realArgs(args) {
		const out = [];
		for (let i = 0; i < args.length; i++) ArrayPrototypePush(out, this.#real(args[i]));
		return out;
	}

	/**
	 * Build the view of a function or object. The Proxy's target is an empty stand-in (a bound function for a
	 * function, an empty array or object otherwise), never the real value, so no invariant ties what the view
	 * reports to the real value's non-configurable members: every trap reads the real value and gates what it
	 * finds. The stand-in stays extensible, so a view cannot be frozen, sealed or made non-extensible.
	 * @param {string} leaf - The leaf's file.
	 * @param {string} importer - The importing file.
	 * @param {string[]} exportPath - Where the value sits.
	 * @param {Function|object} value - The real value.
	 * @param {WeakMap<object, object>} memo - This importer's views.
	 * @returns {Function|object} The view.
	 * @private
	 */
	#view(leaf, importer, exportPath, value, memo) {
		const gate = this;
		const isFunction = typeof value === "function";
		const member = (key, found) => gate.#gate(leaf, importer, appended(exportPath, segment(key)), found, memo);
		let shadow;
		if (isFunction) {
			try {
				shadow = FunctionPrototypeBind(value, null);
			} catch {
				// Not bindable (a revoked Proxy): a plain stand-in; calls still route through the gate.
				shadow = function () {};
			}
		} else {
			shadow = ArrayIsArray(value) ? [] : {};
		}
		/**
		 * `instanceof` for the function and every class extending it: checked against the receiver — the view
		 * itself or a subclass — on the object's prototype chain as the importer sees it, where the function's
		 * prototype appears either as itself or as this importer's view of it.
		 * @param {*} candidate - The value tested.
		 * @returns {boolean} Whether it is an instance.
		 */
		const hasInstance = function (candidate) {
			// A class answering instanceof itself — its own static or one it inherits — answers through the api.
			const custom = ReflectGet(value, Symbol.hasInstance, value);
			if (custom !== FUNCTION_HAS_INSTANCE)
				return gate.#customHasInstance(leaf, importer, exportPath, value, custom, this === proxy ? null : this, candidate);
			if (this !== proxy) return FunctionPrototypeSymbolHasInstance(this, candidate);
			const prototype = ReflectGet(value, "prototype", value);
			if (prototype === null || (typeof prototype !== "object" && typeof prototype !== "function")) return false;
			const seen = WeakMapPrototypeGet(memo, prototype);
			const onChain = (start) => {
				if (start === null || (typeof start !== "object" && typeof start !== "function")) return false;
				for (let link = ReflectGetPrototypeOf(start); link !== null; link = ReflectGetPrototypeOf(link)) {
					if (link === prototype || (seen !== undefined && link === seen)) return true;
				}
				return false;
			};
			return onChain(candidate) || onChain(gate.#real(candidate));
		};
		/** @type {ProxyHandler<object>} */
		const handler = {
			get(_target, key) {
				if (isFunction && key === Symbol.hasInstance) return hasInstance;
				return gate.#read(value, key, member, proxy);
			},
			getOwnPropertyDescriptor(target, key) {
				const descriptor = ReflectGetOwnPropertyDescriptor(value, key);
				const own = ReflectGetOwnPropertyDescriptor(target, key);
				if (!descriptor) return own && !own.configurable ? own : undefined;
				const reported = { enumerable: descriptor.enumerable, configurable: true };
				if (ObjectHasOwn(descriptor, "value")) {
					reported.value = member(key, descriptor.value);
					reported.writable = descriptor.writable;
				} else {
					const getter = descriptor.get;
					const setter = descriptor.set;
					reported.get = getter && (() => member(key, ReflectApply(getter, value, [])));
					reported.set =
						setter &&
						((next) => {
							gate.#markForeign(next);
							return ReflectApply(setter, value, [gate.#real(next)]);
						});
				}
				// The stand-in's own non-configurable members (an array's length) must be reported as such.
				if (own && !own.configurable) {
					reported.configurable = false;
					if (ObjectHasOwn(reported, "value")) reported.writable = true;
				}
				return reported;
			},
			ownKeys(target) {
				const keys = ReflectOwnKeys(value);
				const extra = ReflectOwnKeys(target);
				for (let i = 0; i < extra.length; i++) {
					if (ArrayPrototypeIndexOf(keys, extra[i]) === -1 && !ReflectGetOwnPropertyDescriptor(target, extra[i]).configurable) {
						ArrayPrototypePush(keys, extra[i]);
					}
				}
				return keys;
			},
			has(_target, key) {
				return ReflectHas(value, key);
			},
			set(_target, key, next) {
				gate.#markForeign(next);
				return ReflectSet(value, key, gate.#real(next), value);
			},
			defineProperty(_target, key, descriptor) {
				// A non-configurable member cannot be reported for a key the stand-in lacks: refused.
				if (descriptor.configurable === false) return false;
				gate.#markForeign(descriptor.value);
				gate.#markForeign(descriptor.get);
				gate.#markForeign(descriptor.set);
				return ReflectDefineProperty(value, key, descriptor);
			},
			deleteProperty(_target, key) {
				return ReflectDeleteProperty(value, key);
			},
			getPrototypeOf() {
				const proto = ReflectGetPrototypeOf(value);
				// An engine-provided prototype (Object.prototype, Error.prototype, …) is no module's code, and is kept
				// itself so `instanceof Error` and the like answer as in plain JS.
				if (proto === null || isIntrinsicObject(proto)) return proto;
				return member("[[Prototype]]", proto);
			},
			setPrototypeOf() {
				return false;
			},
			isExtensible(target) {
				return ReflectIsExtensible(target);
			},
			preventExtensions() {
				return false;
			}
		};
		if (isFunction) {
			handler.apply = (_target, thisArg, args) => gate.#invoke(leaf, importer, exportPath, value, null, thisArg, args);
			handler.construct = (_target, args, newTarget) =>
				gate.#invoke(leaf, importer, exportPath, value, newTarget === proxy ? true : newTarget, undefined, args);
		}
		const proxy = new ProxyConstructor(shadow, handler);
		return proxy;
	}

	/**
	 * Read one member of a real value and gate it. A method the engine supplies, inherited from a built-in's
	 * prototype (a `Map`'s `get`, an array's `map`, a promise's `then`), is no module's code: it runs on the real
	 * value, and what it returns — and what it passes to a callback — comes back gated. One a function inherits
	 * (`call`, `apply`, `bind`) runs on the view, so it calls through the gate.
	 * @param {Function|object} value - The real value.
	 * @param {string|symbol} key - The member.
	 * @param {(key: string|symbol, found: *) => *} member - Gates a member value.
	 * @param {Function|object} view - The view being read.
	 * @returns {*} The gated member.
	 * @private
	 */
	#read(value, key, member, view) {
		const found = ReflectGet(value, key, value);
		if (typeof found !== "function" || ObjectHasOwn(value, key) || !isIntrinsicFunction(found)) return member(key, found);
		if (typeof value === "function") {
			return function (...args) {
				return ReflectApply(found, view, args);
			};
		}
		const gate = this;
		return function (...args) {
			const passed = [];
			for (let i = 0; i < args.length; i++) {
				const arg = args[i];
				if (typeof arg === "function" && !WeakMapPrototypeHas(gate.#reals, arg)) {
					ArrayPrototypePush(passed, function (...inner) {
						const gated = [];
						for (let j = 0; j < inner.length; j++) ArrayPrototypePush(gated, member("*", inner[j]));
						// The this an engine method hands its callback (a thisArg it was given) comes back gated too.
						return ReflectApply(arg, member("*", this), gated);
					});
				} else ArrayPrototypePush(passed, gate.#real(arg));
			}
			return member("*", ReflectApply(found, value, passed));
		};
	}

	/**
	 * Call (or construct) the api's copy of a leaf export as the importer.
	 *
	 * - The api's copy of the very function (its own wrapper): called as the leaf's function, with the views among
	 *   `this` and the arguments replaced by the leaf's real values, which are the leaf's own.
	 * - A member the api reaches through a wrapper above it (an array element, a static method): called through the
	 *   wrapper the api built for it, with `this` and the arguments as given. A member the api built no wrapper for
	 *   is refused with permissions on.
	 * - A function the api holds no copy of (one the importer itself set on a view): refused with permissions on;
	 *   otherwise called as the importer called it.
	 *
	 * With permissions on, the call is checked here as well as by the api: against the module running it when that
	 * is the importer's own code, otherwise against the importer. Everything that decides who calls is read before
	 * anything is awaited: under lazy composition the leaf may still have to be materialized, and the call then
	 * runs once it is, re-entered as the module that made it. After the call the importers' shims refill.
	 * @param {string} leaf - The leaf's file.
	 * @param {string} importer - The importing file.
	 * @param {string[]} exportPath - Where the function was reached.
	 * @param {Function} real - The real function.
	 * @param {null|true|Function} construct - Null for a call; for `new`, true when constructing the view itself,
	 *   else the subclass constructing it.
	 * @param {*} thisArg - The call's `this`.
	 * @param {Array<*>} args - The call's arguments.
	 * @returns {*} What the call returns (a Promise when the leaf had to be materialized first).
	 * @private
	 */
	#invoke(leaf, importer, exportPath, real, construct, thisArg, args) {
		const instanceID = this.slothlet.instanceID;
		const contextManager = this.slothlet.contextManager;
		const identity = contextManager?.getCallerIdentity?.(instanceID);
		const live = identity?.unresolved ? null : (identity?.currentWrapper ?? null);
		const genuine = live !== null && genuineWrappers.has(live);
		const liveFile = genuine ? wrapperFile(live) : null;
		// The importer's own code calling: a `self` call by that module. Anyone else answers to the importer too.
		const ownCall = liveFile !== null && SetPrototypeHas(this.#importerLeaves(importer), liveFile);
		const context = contextManager?.tryGetContext?.(instanceID)?.context ?? null;
		const enforced = this.slothlet.handlers?.permissionManager?.isEnabled() === true;
		const run = (target, self, passed) => {
			if (construct === null) return ReflectApply(target, self, passed);
			return ReflectConstruct(target, passed, construct === true ? target : this.#real(construct));
		};
		const refused = () =>
			new SlothletError("PERMISSION_DENIED", { caller: importer, target: `${leaf}#${ArrayPrototypeJoin(exportPath, ".")}` });

		/**
		 * Check and run the call against what the lookup found.
		 * @param {{wrapper: object, rest: string[], own: boolean}|{none: true}} found - The api's copy.
		 * @returns {*} The call's result.
		 */
		const call = (found) => {
			if (found.none) {
				if (enforced) throw refused();
				return this.#after(leaf, () => run(real, thisArg, args));
			}
			const internal = found.wrapper.____slothletInternal;
			let targetPath = internal.apiPath;
			for (let i = 0; i < found.rest.length; i++) targetPath = `${targetPath}.${found.rest[i]}`;
			const targetFile = internal.filePath ?? null;
			if (enforced) {
				if (ownCall) this.#enforce(live, targetPath, targetFile, context, args);
				else this.#enforceImporter(importer, targetPath, targetFile, context, args);
			}
			if (found.rest.length === 0) {
				// The leaf's own function: the views it is handed back are its own values.
				return this.#after(leaf, () => run(internal.proxy, this.#real(thisArg), this.#realArgs(args)));
			}
			let target = internal.proxy;
			for (let i = 0; i < found.rest.length; i++) target = ReflectGet(target, found.rest[i], target);
			if (resolveWrapper(target) === null) {
				// Not a member the api built: nothing on the api stands for it.
				if (enforced) throw refused();
				return this.#after(leaf, () => run(real, thisArg, args));
			}
			return this.#after(leaf, () => run(target, thisArg, args));
		};
		// A function the importer itself put into the leaf's values is the importer's, whatever the api adopted.
		if (WeakSetPrototypeHas(this.#foreign, real)) return call({ none: true });
		const found = this.#findTarget(leaf, exportPath, real);
		if (found) return call(found);
		// While an eager build runs, a leaf it has not built yet cannot be called — as `self` cannot reach it
		// either. Refused outright: there is no gate to run the call through. A lazy api materializes the leaf, which a
		// call can wait for — but not a `new`, nor a conversion the language makes synchronously.
		const synchronous = construct !== null || SetPrototypeHas(PROTOCOL_KEYS, exportPath[exportPath.length - 1]);
		if (synchronous || (this.slothlet.____buildDepth > 0 && this.slothlet.config?.mode !== "lazy")) {
			throw new SlothletError("LEAF_IMPORT_UNRESOLVED", { leaf, importer, exportPath: ArrayPrototypeJoin(exportPath, ".") }, null);
		}
		return (async () => {
			const later = await this.#findTarget(leaf, exportPath, real, true);
			if (!later)
				throw new SlothletError("LEAF_IMPORT_UNRESOLVED", { leaf, importer, exportPath: ArrayPrototypeJoin(exportPath, ".") }, null);
			// Re-enter as the module that made the call: the await may have left its context.
			if (genuine && contextManager?.runInContext) return contextManager.runInContext(instanceID, () => call(later), null, [], live, true);
			return call(later);
		})();
	}

	/**
	 * `instanceof` against a class that answers it itself (a `static [Symbol.hasInstance]`, own or inherited): its
	 * answer, asked synchronously through the api's wrapper of the class — checked like a call — with the real
	 * candidate. Never a promise: a class the api has not built yet is refused.
	 * @param {string} leaf - The leaf's file.
	 * @param {string} importer - The importing file.
	 * @param {string[]} exportPath - Where the class was reached.
	 * @param {Function} cls - The real class.
	 * @param {Function} custom - Its `Symbol.hasInstance`.
	 * @param {*} receiver - A subclass the test is made against, or null for the class itself.
	 * @param {*} candidate - The value tested.
	 * @returns {boolean} The answer.
	 * @private
	 */
	#customHasInstance(leaf, importer, exportPath, cls, custom, receiver, candidate) {
		if (typeof custom !== "function")
			throw new SlothletError("PERMISSION_DENIED", { caller: importer, target: `${leaf}#${ArrayPrototypeJoin(exportPath, ".")}` });
		const found = this.#findTarget(leaf, exportPath, cls);
		if (!found)
			throw new SlothletError("LEAF_IMPORT_UNRESOLVED", { leaf, importer, exportPath: ArrayPrototypeJoin(exportPath, ".") }, null);
		const enforced = this.slothlet.handlers?.permissionManager?.isEnabled() === true;
		if (found.none || found.rest.length !== 0) {
			if (enforced)
				throw new SlothletError("PERMISSION_DENIED", { caller: importer, target: `${leaf}#${ArrayPrototypeJoin(exportPath, ".")}` });
			return Boolean(ReflectApply(custom, receiver ?? cls, [this.#real(candidate)]));
		}
		const internal = found.wrapper.____slothletInternal;
		if (enforced) this.#check(importer, internal.apiPath, internal.filePath ?? null, [candidate]);
		const viaApi = ReflectGet(internal.proxy, Symbol.hasInstance, internal.proxy);
		const target = typeof viaApi === "function" && viaApi !== FUNCTION_HAS_INSTANCE ? viaApi : custom;
		return Boolean(ReflectApply(target, receiver ?? internal.proxy, [this.#real(candidate)]));
	}

	/**
	 * Check a call into the leaf as it is being made: against the module running it when that is the importer's own
	 * code, otherwise against the importer.
	 * @param {string} importer - The importing file.
	 * @param {string} targetPath - The target's api path.
	 * @param {string|null} targetFile - The target's file.
	 * @param {Array<*>} args - The call's arguments.
	 * @returns {void}
	 * @private
	 */
	#check(importer, targetPath, targetFile, args) {
		const instanceID = this.slothlet.instanceID;
		const identity = this.slothlet.contextManager?.getCallerIdentity?.(instanceID);
		const live = identity?.unresolved ? null : (identity?.currentWrapper ?? null);
		const liveFile = live !== null && genuineWrappers.has(live) ? wrapperFile(live) : null;
		const context = this.slothlet.contextManager?.tryGetContext?.(instanceID)?.context ?? null;
		if (liveFile !== null && SetPrototypeHas(this.#importerLeaves(importer), liveFile))
			this.#enforce(live, targetPath, targetFile, context, args);
		else this.#enforceImporter(importer, targetPath, targetFile, context, args);
	}

	/**
	 * Run a call, then refill the bindings every shim of the leaf exports — once it settles, for a promise.
	 * @param {string} leaf - The leaf's file.
	 * @param {() => *} run - The call.
	 * @returns {*} Its result.
	 * @private
	 */
	#after(leaf, run) {
		const refill = () => {
			const fills = MapPrototypeGet(this.#fills, leaf);
			if (fills) SetPrototypeForEach(fills, (fill) => fill());
		};
		let result;
		try {
			result = run();
		} catch (error) {
			refill();
			throw error;
		}
		// Only a real promise is waited on: reading `then` off any other result could run the result's own code.
		if (isPromise(result)) PromisePrototypeThen(result, refill, refill);
		else refill();
		return result;
	}

	/**
	 * Check one caller against the target.
	 * @param {object} caller - The caller's wrapper.
	 * @param {string} targetPath - The target's api path.
	 * @param {string|null} targetFile - The target's file.
	 * @param {object|null} context - The call's runtime context.
	 * @param {Array<*>} args - The call's arguments.
	 * @returns {void}
	 * @throws {SlothletError} PERMISSION_DENIED when the caller is not allowed the target.
	 * @private
	 */
	#enforce(caller, targetPath, targetFile, context, args) {
		const permissionManager = this.slothlet.handlers.permissionManager;
		const callerPath = caller.____slothletInternal.apiPath;
		const allowed = permissionManager.enforceAccess(
			callerPath,
			targetPath,
			caller.____slothletInternal.filePath ?? null,
			targetFile,
			context,
			{
				args,
				target: targetPath
			}
		);
		if (!allowed) throw new SlothletError("PERMISSION_DENIED", { caller: callerPath, target: targetPath });
	}

	/**
	 * Hold a call made from outside the importer to what the importer may do: each module the importer acts for
	 * must be allowed the target. Called in addition to the target's own gate, which judges whoever is calling. An
	 * importer that acts for no leaf of the instance — a helper no leaf imports — cannot be judged, and is refused.
	 * @param {string} importer - The importing file.
	 * @param {string} targetPath - The target's api path.
	 * @param {string|null} targetFile - The target's file.
	 * @param {object|null} context - The call's runtime context, for rule conditions.
	 * @param {Array<*>} args - The call's arguments.
	 * @returns {void}
	 * @throws {SlothletError} PERMISSION_DENIED when a module the importer acts for is not allowed the target.
	 * @private
	 */
	#enforceImporter(importer, targetPath, targetFile, context, args) {
		const files = this.#importerLeaves(importer);
		let judged = false;
		SetPrototypeForEach(files, (file) => {
			const wrappers = this.#wrappersOf(file);
			const callers = [];
			for (let i = 0; i < wrappers.length; i++) {
				if (typeof wrappers[i].____slothletInternal.impl === "function") ArrayPrototypePush(callers, wrappers[i]);
			}
			// A leaf whose functions are not on the api (still loading, or removed) cannot be judged: fail closed.
			if (callers.length === 0) throw new SlothletError("PERMISSION_DENIED", { caller: file, target: targetPath });
			for (let i = 0; i < callers.length; i++) this.#enforce(callers[i], targetPath, targetFile, context, args);
			judged = true;
		});
		if (!judged) throw new SlothletError("PERMISSION_DENIED", { caller: importer, target: targetPath });
	}

	/**
	 * The leaf files an importing file acts for: the file itself when it is a leaf, otherwise — a helper — every
	 * leaf above it in the instance's import graph.
	 * @param {string} importer - Real path of the importing file.
	 * @returns {Set<string>} Real paths of leaf files.
	 * @private
	 */
	#importerLeaves(importer) {
		const instanceID = this.slothlet.instanceID;
		if (isLeafFile(instanceID, importer)) return new SafeSet([importer]);
		const graph = instanceImporters(instanceID);
		const edges = graph?.edges ?? 0;
		const cached = MapPrototypeGet(this.#importerLeafCache, importer);
		if (cached && cached.edges === edges) return cached.files;
		// The graph is keyed by the paths modules were loaded under; compare real paths.
		const parentsOf = new SafeMap();
		if (graph) {
			MapPrototypeForEach(graph, (parents, child) => {
				const key = realSlashPath(child);
				if (!MapPrototypeHas(parentsOf, key)) MapPrototypeSet(parentsOf, key, new SafeSet());
				const into = MapPrototypeGet(parentsOf, key);
				SetPrototypeForEach(parents, (parent) => SetPrototypeAdd(into, realSlashPath(parent)));
			});
		}
		const files = new SafeSet();
		const seen = new SafeSet([importer]);
		const queue = [importer];
		for (let head = 0; head < queue.length; head++) {
			const parents = MapPrototypeGet(parentsOf, queue[head]);
			if (!parents) continue;
			SetPrototypeForEach(parents, (parent) => {
				if (SetPrototypeHas(seen, parent)) return;
				SetPrototypeAdd(seen, parent);
				if (isLeafFile(instanceID, parent)) SetPrototypeAdd(files, parent);
				else ArrayPrototypePush(queue, parent);
			});
		}
		MapPrototypeSet(this.#importerLeafCache, importer, { edges, files });
		return files;
	}

	/**
	 * The api's copy of one export of a leaf: the wrapper built from the very value, else the wrapper of the leaf's
	 * file whose export path is the longest prefix of `exportPath`, with the keys left to read below it.
	 * @param {string} leaf - The leaf's file.
	 * @param {string[]} exportPath - Where the value was reached.
	 * @param {*} value - The value.
	 * @param {boolean} [materialize=false] - Materialize lazy folders on the way to the file (async).
	 * @returns {{wrapper: object, rest: string[]}|{none: true}|null|Promise<{wrapper: object, rest: string[]}|{none: true}|null>}
	 *   The wrapper and the rest of the path; `{none: true}` when the api holds the file but no copy of the value;
	 *   null when the api holds nothing of the file.
	 * @private
	 */
	#findTarget(leaf, exportPath, value, materialize = false) {
		const pick = () => {
			const byImpl = WeakMapPrototypeGet(this.#index.byImpl, value) ?? [];
			let first = null;
			for (let i = 0; i < byImpl.length; i++) {
				if (byImpl[i].____slothletInternal.invalid) continue;
				if (wrapperFile(byImpl[i]) === leaf) return { wrapper: byImpl[i], rest: [] };
				first ??= byImpl[i];
			}
			if (first) return { wrapper: first, rest: [] };
			const wrappers = MapPrototypeGet(this.#index.byFile, leaf) ?? [];
			if (wrappers.length === 0) return null;
			let best = null;
			let bestLength = 0;
			for (let i = 0; i < wrappers.length; i++) {
				const own = wrappers[i].____slothletInternal.exportPath;
				if (!ArrayIsArray(own) || own.length === 0 || own.length > exportPath.length || own.length <= bestLength) continue;
				let prefix = true;
				for (let j = 0; j < own.length; j++) if (own[j] !== exportPath[j]) prefix = false;
				if (prefix) {
					best = wrappers[i];
					bestLength = own.length;
				}
			}
			return best ? { wrapper: best, rest: ArrayPrototypeSlice(exportPath, bestLength) } : { none: true };
		};
		if (materialize) return PromisePrototypeThen(this.#walk(leaf), pick);
		// The cached index answers until it misses or names a wrapper since invalidated; then the api is walked again.
		if (this.#index) {
			const cached = pick();
			if (cached && !cached.none && !cached.wrapper.____slothletInternal.invalid) return cached;
		}
		this.#walk();
		return pick();
	}

	/**
	 * The live wrappers built from a file.
	 * @param {string} file - Real path of the file.
	 * @returns {Array<object>} The wrappers.
	 * @private
	 */
	#wrappersOf(file) {
		const cached = this.#index ? MapPrototypeGet(this.#index.byFile, file) : undefined;
		if (cached && cached.length) {
			let live = true;
			for (let i = 0; i < cached.length; i++) if (cached[i].____slothletInternal.invalid) live = false;
			if (live) return cached;
		}
		this.#walk();
		return MapPrototypeGet(this.#index.byFile, file) ?? [];
	}

	/**
	 * Walk the api once, indexing every built wrapper by its file and by the value it was built from. Lazy folders
	 * are entered only once materialized; given a file, a lazy folder that holds it is materialized first.
	 * @param {string|null} [materializeFor=null] - Real path of a file whose lazy folders to materialize (async).
	 * @returns {void|Promise<void>} A Promise when materializing.
	 * @private
	 */
	#walk(materializeFor = null) {
		const byFile = new SafeMap();
		const byImpl = new SafeWeakMap();
		const seen = new SafeSet();
		const pending = [];
		const ownership = this.slothlet.handlers?.ownership;
		const add = (map, key, wrapper, weak) => {
			const has = weak ? WeakMapPrototypeHas(map, key) : MapPrototypeHas(map, key);
			if (!has) (weak ? WeakMapPrototypeSet : MapPrototypeSet)(map, key, []);
			ArrayPrototypePush((weak ? WeakMapPrototypeGet : MapPrototypeGet)(map, key), wrapper);
		};
		const indexImpl = (impl, wrapper) => {
			if (impl === null || (typeof impl !== "object" && typeof impl !== "function")) return;
			add(byImpl, impl, wrapper, true);
			const source = ownership?.cloneSources ? WeakMapPrototypeGet(ownership.cloneSources, impl) : undefined;
			if (source) add(byImpl, source, wrapper, true);
		};
		const visit = (node, depth) => {
			if (!node || (typeof node !== "object" && typeof node !== "function") || SetPrototypeHas(seen, node) || depth > 64) return;
			SetPrototypeAdd(seen, node);
			const wrapper = resolveWrapper(node);
			if (!wrapper) return;
			const internal = wrapper.____slothletInternal;
			const own = wrapperFile(wrapper);
			if (internal.mode === "lazy" && !internal.state?.materialized) {
				// An unmaterialized folder has built nothing yet; descend only into the one that holds the file.
				if (materializeFor !== null && own !== null && isWithin(materializeFor, own)) {
					ArrayPrototypePush(
						pending,
						PromisePrototypeThen(
							wrapper._materialize(),
							() => {
								SetPrototypeDelete(seen, node);
								visit(node, depth);
							},
							() => {}
						)
					);
				}
				return;
			}
			if (own !== null && !internal.invalid) {
				add(byFile, own, wrapper, false);
				indexImpl(internal.impl, wrapper);
			}
			visitMembers(wrapper, depth);
		};
		/**
		 * Visit a node's members by descriptor: a getter (a module's own, adopted onto a wrapper) is never run by
		 * the walk, and a member that fails to visit only leaves itself out.
		 * @param {object} node - The node.
		 * @param {number} depth - Its depth.
		 */
		const visitMembers = (node, depth) => {
			let keys;
			try {
				keys = ObjectKeys(node);
			} catch {
				return;
			}
			for (let i = 0; i < keys.length; i++) {
				if (isFrameworkReservedKey(keys[i]) || (depth === 0 && SetPrototypeHas(FRAMEWORK_ROOTS, keys[i]))) continue;
				try {
					const descriptor = ReflectGetOwnPropertyDescriptor(node, keys[i]);
					if (descriptor && ObjectHasOwn(descriptor, "value")) visit(descriptor.value, depth + 1);
				} catch {
					// One member that cannot be read leaves the rest of the walk as it is.
				}
			}
		};
		const root = this.slothlet.api;
		if (root && (typeof root === "object" || typeof root === "function")) {
			if (resolveWrapper(root)) visit(root, 0);
			else visitMembers(root, 0);
		}
		const settle = () => {
			this.#index = { byFile, byImpl };
		};
		if (materializeFor === null) return settle();
		const drain = async () => {
			for (let i = 0; i < pending.length; i++) await pending[i];
			settle();
		};
		return drain();
	}

	/**
	 * Drop what the gate cached for the instance (on shutdown and full reload).
	 * @returns {void}
	 * @public
	 *
	 * @example
	 * slothlet.handlers.leafImports.reset();
	 */
	reset() {
		this.#gates.clear();
		this.#fills.clear();
		this.#index = null;
		this.#importerLeafCache.clear();
	}
}
