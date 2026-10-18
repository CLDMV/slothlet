/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: /src/lib/handlers/leaf-imports.mjs
 *	@Date: 2026-10-17T21:31:41-07:00 (1792297901)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-10-18T01:00:40-07:00 (1792310440)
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
 * - **A function** is called through the api — the api's copy of the export, found by identity first (a function
 *   exported under several names is one function), then by where it sits in the module — so hooks, context and the
 *   permission gate apply as they do for `self.<path>(…)`. Its own members (statics, `prototype`, anything set on
 *   it) are read through the same view.
 * - **An object or array** is read through to the real one, so its data stays live and writes reach it; every
 *   member read — data, accessor, symbol-keyed, non-enumerable, through `Object.getOwnPropertyDescriptor`, at any
 *   depth — comes back gated. A method the engine supplies (a `Map`'s `get`, an array's `map`, a promise's
 *   `then`) runs on the real object, and what it returns or passes to a callback comes back gated.
 *
 * With permissions on, a function the api holds no copy of is refused: a call that cannot be gated is never made
 * raw. Gated views differ per importer — two importers of one leaf hold different objects.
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
 * must be allowed for each.
 */

import { SlothletError } from "@cldmv/slothlet/errors";
import { ComponentBase } from "#factories/component-base";
import { resolveWrapper } from "#handlers/unified-wrapper";
import { genuineWrappers } from "#handlers/trusted-root";
import { isFrameworkReservedKey } from "@cldmv/slothlet/helpers/reserved-keys";
import {
	instanceImporters,
	isEngineFunction,
	isGatedLeafExport,
	isLeafFile,
	realSlashPath
} from "@cldmv/slothlet/helpers/instance-imports";

/**
 * Root members of the api that are framework surface, never a module's leaves.
 * @type {Set<string>}
 * @private
 */
const FRAMEWORK_ROOTS = new Set(["slothlet", "shutdown", "destroy"]);

/**
 * Whether a file sits inside a folder (or is the folder's own path).
 * @param {string} file - Forward-slash file path.
 * @param {string|null} folder - Forward-slash folder (or file) path.
 * @returns {boolean} True when `file` is `folder` or below it.
 * @private
 */
function isWithin(file, folder) {
	return folder !== null && (file === folder || file.startsWith(folder.endsWith("/") ? folder : `${folder}/`));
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
	#gates = new Map();

	/**
	 * The shims' refill functions by leaf: run after every call the gate makes into the leaf, so the bindings a
	 * shim exports follow what the leaf now holds.
	 * @type {Map<string, Set<Function>>}
	 * @private
	 */
	#fills = new Map();

	/**
	 * Every gated view, mapped back to the real value it stands for.
	 * @type {WeakMap<object, *>}
	 * @private
	 */
	#reals = new WeakMap();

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
	#importerLeafCache = new Map();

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
		let gate = this.#gates.get(key);
		if (!gate) {
			const memo = new WeakMap();
			gate = (exportPath, value) => this.#gate(leaf, importer, exportPath, value, memo);
			gate.track = (fill) => {
				let fills = this.#fills.get(leaf);
				if (!fills) this.#fills.set(leaf, (fills = new Set()));
				fills.add(fill);
			};
			this.#gates.set(key, gate);
		}
		return gate;
	}

	/**
	 * Whether a call of this instance is running now: decides which instance a `require()` that names none
	 * belongs to, when several instances share the requiring file.
	 * @returns {boolean} True while a module call of the instance runs.
	 * @public
	 *
	 * @example
	 * gate.running(); // false from the host
	 */
	running() {
		const identity = this.slothlet.contextManager?.getCallerIdentity?.(this.slothlet.instanceID);
		return Boolean(identity?.currentWrapper);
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
		if (this.#reals.has(value)) return value;
		let gated = memo.get(value);
		if (!gated) {
			gated = this.#view(leaf, importer, exportPath, value, memo);
			memo.set(value, gated);
			this.#reals.set(gated, value);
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
		return this.#reals.has(value) ? this.#reals.get(value) : value;
	}

	/**
	 * Build the view of a function or object. The Proxy's target is an empty stand-in (a bound function for a
	 * function, an empty array or object otherwise), never the real value, so no invariant ties what the view
	 * reports to the real value's non-configurable members: every trap reads the real value and gates what it
	 * finds. The stand-in stays extensible, so a frozen real value reads as extensible through its view.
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
		const member = (key, found) => gate.#gate(leaf, importer, [...exportPath, typeof key === "symbol" ? String(key) : key], found, memo);
		let shadow;
		if (isFunction) {
			try {
				shadow = Function.prototype.bind.call(value, null);
			} catch {
				// Not bindable (a revoked Proxy): a plain stand-in; calls still route through the gate.
				shadow = function () {};
			}
		} else {
			shadow = Array.isArray(value) ? [] : {};
		}
		const unwrapArgs = (args) => args.map((arg) => gate.#real(arg));
		/** @type {ProxyHandler<object>} */
		const handler = {
			get(_target, key) {
				if (isFunction && key === Symbol.hasInstance && !Object.hasOwn(value, Symbol.hasInstance)) {
					return (candidate) => Function.prototype[Symbol.hasInstance].call(value, gate.#real(candidate));
				}
				return gate.#read(value, key, member, proxy);
			},
			getOwnPropertyDescriptor(target, key) {
				const descriptor = Reflect.getOwnPropertyDescriptor(value, key);
				const own = Reflect.getOwnPropertyDescriptor(target, key);
				if (!descriptor) return own && !own.configurable ? own : undefined;
				const reported = { enumerable: descriptor.enumerable, configurable: true };
				if ("value" in descriptor) {
					reported.value = member(key, descriptor.value);
					reported.writable = descriptor.writable;
				} else {
					reported.get = descriptor.get && (() => member(key, Reflect.apply(descriptor.get, value, [])));
					reported.set = descriptor.set && ((next) => Reflect.apply(descriptor.set, value, [gate.#real(next)]));
				}
				// The stand-in's own non-configurable members (an array's length) must be reported as such.
				if (own && !own.configurable) {
					reported.configurable = false;
					if ("value" in reported) reported.writable = true;
				}
				return reported;
			},
			ownKeys(target) {
				const keys = Reflect.ownKeys(value);
				for (const key of Reflect.ownKeys(target)) {
					if (!keys.includes(key) && !Reflect.getOwnPropertyDescriptor(target, key).configurable) keys.push(key);
				}
				return keys;
			},
			has(_target, key) {
				return Reflect.has(value, key);
			},
			set(_target, key, next) {
				return Reflect.set(value, key, gate.#real(next), value);
			},
			defineProperty(_target, key, descriptor) {
				// A non-configurable member cannot be reported for a key the stand-in lacks: refused.
				if (descriptor.configurable === false) return false;
				return Reflect.defineProperty(value, key, descriptor);
			},
			deleteProperty(_target, key) {
				return Reflect.deleteProperty(value, key);
			},
			getPrototypeOf() {
				const proto = Reflect.getPrototypeOf(value);
				return proto === null ? null : member("[[Prototype]]", proto);
			},
			setPrototypeOf() {
				return false;
			},
			isExtensible(target) {
				return Reflect.isExtensible(target);
			},
			preventExtensions() {
				return false;
			}
		};
		if (isFunction) {
			handler.apply = (_target, thisArg, args) =>
				gate.#invoke(leaf, importer, exportPath, value, (target) => Reflect.apply(target, gate.#real(thisArg), unwrapArgs(args)), args);
			handler.construct = (_target, args, newTarget) =>
				gate.#invoke(
					leaf,
					importer,
					exportPath,
					value,
					(target) => Reflect.construct(target, unwrapArgs(args), newTarget === proxy ? target : gate.#real(newTarget)),
					args
				);
		}
		const proxy = new Proxy(shadow, handler);
		return proxy;
	}

	/**
	 * Read one member of a real value and gate it. A method the engine supplies, inherited from a built-in's
	 * prototype (a `Map`'s `get`, an array's `map`, a promise's `then`), is no module's code: it runs on the real
	 * value, and what it returns — and what it passes to a callback — comes back gated.
	 * @param {Function|object} value - The real value.
	 * @param {string|symbol} key - The member.
	 * @param {(key: string|symbol, found: *) => *} member - Gates a member value.
	 * @param {Function|object} view - The view being read: an engine method of a function (`call`, `apply`,
	 *   `bind`, …) runs on the view, so it calls through the gate rather than the real function.
	 * @returns {*} The gated member.
	 * @private
	 */
	#read(value, key, member, view) {
		const found = Reflect.get(value, key, value);
		if (typeof found !== "function" || Object.hasOwn(value, key) || !isEngineFunction(found)) return member(key, found);
		if (typeof value === "function") {
			return function (...args) {
				return Reflect.apply(found, view, args);
			};
		}
		const gate = this;
		return function (...args) {
			const callbacks = args.map((arg) =>
				typeof arg === "function" && !gate.#reals.has(arg)
					? function (...inner) {
							return Reflect.apply(
								arg,
								this,
								inner.map((item) => member("*", item))
							);
						}
					: gate.#real(arg)
			);
			return member("*", Reflect.apply(found, value, callbacks));
		};
	}

	/**
	 * Call (or construct) the api's copy of a leaf export as the importer.
	 *
	 * The api's copy is the wrapper built from the very function (a function exported under several names is one
	 * function), else the wrapper built from where the export sits — or, for a member the api reaches through a
	 * wrapper above it (an array element, a static method, a method a class instance inherits), that member read
	 * through the wrapper, as `self` reads it. With permissions on, the call is checked here as well as by the
	 * api: against the module running it when that is the importer's own code, otherwise against the importer —
	 * and a function the api holds no copy of is refused rather than called raw.
	 *
	 * Everything that decides who calls is read before anything is awaited: under lazy composition the leaf may
	 * still have to be materialized, and the call then runs once it is, re-entered as the module that made it.
	 * After the call the importers' shims refill their bindings from the leaf.
	 * @param {string} leaf - The leaf's file.
	 * @param {string} importer - The importing file.
	 * @param {string[]} exportPath - Where the function was reached.
	 * @param {Function} real - The leaf's own function.
	 * @param {(target: Function) => *} run - Performs the call on the function it is given.
	 * @param {Array<*>} args - The call's arguments, for the permission gate's conditions.
	 * @returns {*} What the call returns (a Promise when the leaf had to be materialized first).
	 * @private
	 */
	#invoke(leaf, importer, exportPath, real, run, args) {
		const instanceID = this.slothlet.instanceID;
		const contextManager = this.slothlet.contextManager;
		const identity = contextManager?.getCallerIdentity?.(instanceID);
		const live = identity?.unresolved ? null : (identity?.currentWrapper ?? null);
		const genuine = live !== null && genuineWrappers.has(live);
		const liveFile = genuine ? wrapperFile(live) : null;
		// The importer's own code calling: a `self` call by that module. Anyone else answers to the importer too.
		const ownCall = liveFile !== null && this.#importerLeaves(importer).has(liveFile);
		const context = contextManager?.tryGetContext?.(instanceID)?.context ?? null;
		const enforced = this.slothlet.handlers?.permissionManager?.isEnabled() === true;

		/**
		 * Check and run the call against what the lookup found.
		 * @param {{wrapper: object, rest: string[]}|{none: true}} found - The api's copy.
		 * @returns {*} The call's result.
		 */
		const call = (found) => {
			if (found.none) {
				if (enforced) throw new SlothletError("PERMISSION_DENIED", { caller: importer, target: `${leaf}#${exportPath.join(".")}` });
				return this.#after(leaf, () => run(real));
			}
			const internal = found.wrapper.____slothletInternal;
			const targetPath = [internal.apiPath, ...found.rest].join(".");
			const targetFile = internal.filePath ?? null;
			if (enforced) {
				if (ownCall) this.#enforce(live, targetPath, targetFile, context, args);
				else this.#enforceImporter(importer, targetPath, targetFile, context, args);
			}
			let target = internal.proxy;
			for (const key of found.rest) target = target[key];
			return this.#after(leaf, () => run(target));
		};
		const found = this.#findTarget(leaf, exportPath, real);
		if (found) return call(found);
		// While an eager build runs, a leaf it has not built yet cannot be called — as `self` cannot reach it
		// either. Refused outright: there is no gate to run the call through. (A lazy api materializes the leaf.)
		if (this.slothlet.____buildDepth > 0 && this.slothlet.config?.mode !== "lazy") {
			throw new SlothletError("LEAF_IMPORT_UNRESOLVED", { leaf, importer, exportPath: exportPath.join(".") }, null);
		}
		return (async () => {
			const later = await this.#findTarget(leaf, exportPath, real, true);
			if (!later) throw new SlothletError("LEAF_IMPORT_UNRESOLVED", { leaf, importer, exportPath: exportPath.join(".") }, null);
			// Re-enter as the module that made the call: the await may have left its context.
			if (genuine && contextManager?.runInContext) return contextManager.runInContext(instanceID, () => call(later), null, [], live, true);
			return call(later);
		})();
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
			for (const fill of this.#fills.get(leaf) ?? []) fill();
		};
		let result;
		try {
			result = run();
		} catch (error) {
			refill();
			throw error;
		}
		// Only a real promise is waited on: reading `then` off any other result could run the result's own code.
		if (result instanceof Promise) result.then(refill, refill);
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
	 * must be allowed the target. Called in addition to the target's own gate, which judges whoever is calling.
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
		for (const file of this.#importerLeaves(importer)) {
			const callers = this.#wrappersOf(file).filter((wrapper) => typeof wrapper.____slothletInternal.impl === "function");
			// A leaf whose functions are not on the api (still loading, or removed) cannot be judged: fail closed.
			if (callers.length === 0) throw new SlothletError("PERMISSION_DENIED", { caller: file, target: targetPath });
			for (const caller of callers) this.#enforce(caller, targetPath, targetFile, context, args);
		}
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
		if (isLeafFile(instanceID, importer)) return new Set([importer]);
		const graph = instanceImporters(instanceID);
		const edges = graph?.edges ?? 0;
		const cached = this.#importerLeafCache.get(importer);
		if (cached && cached.edges === edges) return cached.files;
		// The graph is keyed by the paths modules were loaded under; compare real paths.
		const parentsOf = new Map();
		for (const [child, parents] of graph ?? []) {
			const key = realSlashPath(child);
			if (!parentsOf.has(key)) parentsOf.set(key, new Set());
			for (const parent of parents) parentsOf.get(key).add(realSlashPath(parent));
		}
		const files = new Set();
		const seen = new Set([importer]);
		const queue = [importer];
		while (queue.length) {
			for (const parent of parentsOf.get(queue.shift()) ?? []) {
				if (seen.has(parent)) continue;
				seen.add(parent);
				if (isLeafFile(instanceID, parent)) files.add(parent);
				else queue.push(parent);
			}
		}
		this.#importerLeafCache.set(importer, { edges, files });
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
			const byImpl = (this.#index.byImpl.get(value) ?? []).filter((wrapper) => !wrapper.____slothletInternal.invalid);
			if (byImpl.length) return { wrapper: byImpl.find((wrapper) => wrapperFile(wrapper) === leaf) ?? byImpl[0], rest: [] };
			const wrappers = this.#index.byFile.get(leaf) ?? [];
			if (wrappers.length === 0) return null;
			let best = null;
			let bestLength = 0;
			for (const wrapper of wrappers) {
				const own = wrapper.____slothletInternal.exportPath;
				if (!Array.isArray(own) || own.length === 0 || own.length > exportPath.length) continue;
				if (!own.every((key, index) => key === exportPath[index])) continue;
				if (own.length > bestLength) {
					best = wrapper;
					bestLength = own.length;
				}
			}
			return best ? { wrapper: best, rest: exportPath.slice(bestLength) } : { none: true };
		};
		if (materialize) return this.#walk(leaf).then(pick);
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
		const cached = this.#index?.byFile.get(file);
		if (cached && cached.length && cached.every((wrapper) => !wrapper.____slothletInternal.invalid)) return cached;
		this.#walk();
		return this.#index.byFile.get(file) ?? [];
	}

	/**
	 * Walk the api once, indexing every built wrapper by its file and by the value it was built from. Lazy folders
	 * are entered only once materialized; given a file, a lazy folder that holds it is materialized first.
	 * @param {string|null} [materializeFor=null] - Real path of a file whose lazy folders to materialize (async).
	 * @returns {void|Promise<void>} A Promise when materializing.
	 * @private
	 */
	#walk(materializeFor = null) {
		const byFile = new Map();
		const byImpl = new WeakMap();
		const seen = new Set();
		const pending = [];
		const ownership = this.slothlet.handlers?.ownership;
		const indexImpl = (impl, wrapper) => {
			if (impl === null || (typeof impl !== "object" && typeof impl !== "function")) return;
			for (const key of [impl, ownership?.cloneSources?.get(impl)]) {
				if (!key) continue;
				if (!byImpl.has(key)) byImpl.set(key, []);
				byImpl.get(key).push(wrapper);
			}
		};
		const visit = (node, depth) => {
			if (!node || (typeof node !== "object" && typeof node !== "function") || seen.has(node) || depth > 64) return;
			seen.add(node);
			const wrapper = resolveWrapper(node);
			if (!wrapper) return;
			const internal = wrapper.____slothletInternal;
			const own = wrapperFile(wrapper);
			if (internal.mode === "lazy" && !internal.state?.materialized) {
				// An unmaterialized folder has built nothing yet; descend only into the one that holds the file.
				if (materializeFor !== null && own !== null && isWithin(materializeFor, own)) {
					pending.push(
						wrapper._materialize().then(
							() => {
								seen.delete(node);
								visit(node, depth);
							},
							() => {}
						)
					);
				}
				return;
			}
			if (own !== null && !internal.invalid) {
				if (!byFile.has(own)) byFile.set(own, []);
				byFile.get(own).push(wrapper);
				indexImpl(internal.impl, wrapper);
			}
			for (const key of Object.keys(wrapper)) {
				if (!isFrameworkReservedKey(key)) visit(wrapper[key], depth + 1);
			}
		};
		const root = this.slothlet.api;
		if (root && (typeof root === "object" || typeof root === "function")) {
			if (resolveWrapper(root)) visit(root, 0);
			else {
				for (const key of Object.keys(root)) {
					if (!FRAMEWORK_ROOTS.has(key)) visit(root[key], 1);
				}
			}
		}
		const settle = () => {
			this.#index = { byFile, byImpl };
		};
		if (materializeFor === null) return settle();
		const drain = async () => {
			while (pending.length) await pending.shift();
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
