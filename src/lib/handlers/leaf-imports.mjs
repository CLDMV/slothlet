/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: /src/lib/handlers/leaf-imports.mjs
 *	@Date: 2026-10-17T21:31:41-07:00 (1792297901)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-10-17T23:18:11-07:00 (1792304291)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Gate the functions a raw import of a leaf's file hands out (#626).
 * @module @cldmv/slothlet/handlers/leaf-imports
 * @internal
 *
 * @description
 * A leaf is reached through `self`, where the permission gate sees who is calling. Under Node a file of the
 * instance that imports a leaf's file is served a shim of it instead of the file itself (see
 * `helpers/instance-imports.mjs`), and the shim passes each exported function — and each exported object
 * holding functions — through the gate built here. A gated function is the leaf's function called through the
 * api: hooks, context and the permission gate apply as they do for `self.<path>(…)`.
 *
 * Who calls. The importing file is the caller the gated function answers to, wherever it is handed:
 *
 * - Called by the importer's own code — the module running the call is one of the importer's leaves — it is a
 *   `self` call by that module, gated against that module.
 * - Called by anything else — a leaf of the callee the function was handed to, a timer, the host — the call is
 *   gated against whoever is calling AND against the importer, so handing the function on never lends the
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
import { inheritedMethodNames, instanceImporters, isGatedLeafExport, isLeafFile } from "@cldmv/slothlet/helpers/instance-imports";

/**
 * Root members of the api that are framework surface, never a module's leaves.
 * @type {Set<string>}
 * @private
 */
const FRAMEWORK_ROOTS = new Set(["slothlet", "shutdown", "destroy"]);

/**
 * A file path with forward slashes, as the import graph and the leaf registry key them.
 * @param {string|null|undefined} file - A path.
 * @returns {string|null} The path, or null.
 * @private
 */
function slashPath(file) {
	return typeof file === "string" ? file.replace(/\\/g, "/") : null;
}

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
	 * The wrappers built from each file, by forward-slash path; re-walked when one goes stale or a lookup misses.
	 * @type {Map<string, Array<object>>}
	 * @private
	 */
	#byFile = new Map();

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
	 * The function a shim passes each export of `leaf` through, for one importer.
	 * @param {string} leaf - Forward-slash path of the leaf's file.
	 * @param {string} importer - Forward-slash path of the importing file.
	 * @returns {(exportPath: string[], value: *) => *} Returns the gated value (the value itself when it is data).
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
			const memo = new Map();
			gate = (exportPath, value) => this.#gateValue(leaf, importer, exportPath, value, memo);
			this.#gates.set(key, gate);
		}
		return gate;
	}

	/**
	 * Refuse an import of a leaf whose shim could not be built.
	 * @param {string} leaf - The leaf's file.
	 * @param {string} importer - The importing file.
	 * @param {*} error - Why evaluating the leaf failed.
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
	 * Gate one exported value, reusing the gated copy of a value already seen at the same path.
	 * @param {string} leaf - The leaf's file.
	 * @param {string} importer - The importing file.
	 * @param {string[]} exportPath - Where the value sits in the leaf's module namespace.
	 * @param {*} value - The value.
	 * @param {Map<string, WeakMap<object, object>>} memo - Gated copies by export path, then by value.
	 * @returns {*} The gated value, or the value itself when it is data.
	 * @private
	 */
	#gateValue(leaf, importer, exportPath, value, memo) {
		if (!isGatedLeafExport(value)) return value;
		const pathKey = JSON.stringify(exportPath);
		let byValue = memo.get(pathKey);
		if (!byValue) memo.set(pathKey, (byValue = new WeakMap()));
		let gated = byValue.get(value);
		if (!gated) {
			gated =
				typeof value === "function"
					? this.#gatedFunction(leaf, importer, exportPath, value)
					: this.#gatedObject(leaf, importer, exportPath, value, memo);
			byValue.set(value, gated);
		}
		return gated;
	}

	/**
	 * A function that calls the leaf's function through the api as the importer.
	 *
	 * A Proxy over the real function, so its name, length, own members and prototype read through unchanged;
	 * only calling and constructing it are routed through the api.
	 * @param {string} leaf - The leaf's file.
	 * @param {string} importer - The importing file.
	 * @param {string[]} exportPath - Where the function sits in the leaf's module namespace.
	 * @param {Function} fn - The real function.
	 * @returns {Function} The gated function.
	 * @private
	 */
	#gatedFunction(leaf, importer, exportPath, fn) {
		const gate = this;
		const proxy = new Proxy(fn, {
			apply(_target, thisArg, args) {
				return gate.#invoke(leaf, importer, exportPath, fn, (target) => Reflect.apply(target, thisArg, args), args);
			},
			construct(_target, args, newTarget) {
				return gate.#invoke(
					leaf,
					importer,
					exportPath,
					fn,
					(target) => Reflect.construct(target, args, newTarget === proxy ? target : newTarget),
					args
				);
			}
		});
		return proxy;
	}

	/**
	 * An object (or array) whose functions are gated — its own and those it inherits from its class — read through
	 * to the real object so its data stays live and writes reach it. A member the real object holds
	 * non-configurable and read-only cannot be answered with another value through a Proxy, so such an object is
	 * served as a copy (frozen again if it was).
	 * @param {string} leaf - The leaf's file.
	 * @param {string} importer - The importing file.
	 * @param {string[]} exportPath - Where the object sits in the leaf's module namespace.
	 * @param {object} obj - The real object.
	 * @param {Map<string, WeakMap<object, object>>} memo - See {@link LeafImportGate#gateValue}.
	 * @returns {object} The gated object.
	 * @private
	 */
	#gatedObject(leaf, importer, exportPath, obj, memo) {
		const member = (key, value) => this.#gateValue(leaf, importer, [...exportPath, key], value, memo);
		const pinned = Object.keys(obj).some((key) => {
			const descriptor = Object.getOwnPropertyDescriptor(obj, key);
			return descriptor && "value" in descriptor && !descriptor.configurable && !descriptor.writable && isGatedLeafExport(descriptor.value);
		});
		if (pinned) {
			const copy = Object.create(Object.getPrototypeOf(obj));
			for (const key of Object.keys(obj)) {
				const descriptor = Object.getOwnPropertyDescriptor(obj, key);
				if ("value" in descriptor) descriptor.value = member(key, descriptor.value);
				Object.defineProperty(copy, key, descriptor);
			}
			return Object.isFrozen(obj) ? Object.freeze(copy) : Object.isSealed(obj) ? Object.seal(copy) : copy;
		}
		return new Proxy(obj, {
			get(target, key, receiver) {
				const value = Reflect.get(target, key, receiver);
				if (typeof key !== "string" || !isGatedLeafExport(value)) return value;
				const descriptor = Object.getOwnPropertyDescriptor(target, key);
				if (descriptor) return "value" in descriptor ? member(key, value) : value;
				// A method the object inherits from its class, read off the prototype as it is.
				return typeof value === "function" && inheritedMethodNames(target).includes(key) ? member(key, value) : value;
			}
		});
	}

	/**
	 * Call (or construct) the api's copy of a leaf export as the importer.
	 *
	 * The api's copy is the wrapper built from the export, or — for a member the api reaches through a wrapper
	 * rather than wrapping on its own (an array element, a method a class instance inherits) — that member read
	 * through the nearest wrapper above it, as `self` reads it. A function of a built file that the api does not
	 * reach at all is not a member of the api, so nothing names it in a rule; it is called as it is.
	 *
	 * Everything that decides who calls is read before anything is awaited: under lazy composition the leaf
	 * may still have to be materialized, and the call then runs once it is, re-entered as the module that made
	 * it.
	 * @param {string} leaf - The leaf's file.
	 * @param {string} importer - The importing file.
	 * @param {string[]} exportPath - The export.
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
		const liveFile = live && genuineWrappers.has(live) ? slashPath(live.____slothletInternal?.filePath) : null;
		// The importer's own code calling: a `self` call by that module. Anyone else answers to the importer too.
		const ownCall = liveFile !== null && this.#importerLeaves(importer).has(liveFile);
		const context = contextManager?.tryGetContext?.(instanceID)?.context ?? null;

		/**
		 * Gate and run the call against what the lookup found.
		 * @param {{wrapper: object, rest: string[]}|{raw: true}} found - The api's copy.
		 * @returns {*} The call's result.
		 */
		const call = (found) => {
			if (found.raw) return run(real);
			const internal = found.wrapper.____slothletInternal;
			const targetPath = [internal.apiPath, ...found.rest].join(".");
			if (!ownCall) this.#enforceImporter(importer, targetPath, internal.filePath ?? null, context, args);
			let target = internal.proxy;
			for (const key of found.rest) target = target[key];
			return run(target);
		};
		const found = this.#findTarget(leaf, exportPath);
		if (found) return call(found);
		// While an eager build runs, a leaf it has not built yet cannot be called — as `self` cannot reach it
		// either. Refused outright: there is no gate to run the call through. (A lazy api materializes the leaf.)
		if (this.slothlet.____buildDepth > 0 && this.slothlet.config?.mode !== "lazy") {
			throw new SlothletError("LEAF_IMPORT_UNRESOLVED", { leaf, importer, exportPath: exportPath.join(".") }, null);
		}
		return (async () => {
			const later = await this.#findTarget(leaf, exportPath, true);
			if (!later) throw new SlothletError("LEAF_IMPORT_UNRESOLVED", { leaf, importer, exportPath: exportPath.join(".") }, null);
			// Re-enter as the module that made the call: the await may have left its context.
			if (live && contextManager?.runInContext) return contextManager.runInContext(instanceID, () => call(later), null, [], live, true);
			return call(later);
		})();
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
		const permissionManager = this.slothlet.handlers?.permissionManager;
		if (!permissionManager?.isEnabled()) return;
		const callMeta = { args, target: targetPath };
		const files = this.#importerLeaves(importer);
		for (const file of files) {
			const callers = this.#wrappersOf(file).filter((wrapper) => typeof wrapper.____slothletInternal.impl === "function");
			// A leaf whose functions are not on the api (still loading, or removed) cannot be judged: fail closed.
			if (callers.length === 0) throw new SlothletError("PERMISSION_DENIED", { caller: file, target: targetPath });
			for (const caller of callers) {
				const callerPath = caller.____slothletInternal.apiPath;
				if (
					!permissionManager.enforceAccess(
						callerPath,
						targetPath,
						caller.____slothletInternal.filePath ?? null,
						targetFile,
						context,
						callMeta
					)
				) {
					throw new SlothletError("PERMISSION_DENIED", { caller: callerPath, target: targetPath });
				}
			}
		}
	}

	/**
	 * The leaf files an importing file acts for: the file itself when it is a leaf, otherwise — a helper — every
	 * leaf above it in the instance's import graph.
	 * @param {string} importer - The importing file.
	 * @returns {Set<string>} Forward-slash paths of leaf files.
	 * @private
	 */
	#importerLeaves(importer) {
		const instanceID = this.slothlet.instanceID;
		if (isLeafFile(instanceID, importer)) return new Set([importer]);
		const graph = instanceImporters(instanceID);
		const edges = graph?.edges ?? 0;
		const cached = this.#importerLeafCache.get(importer);
		if (cached && cached.edges === edges) return cached.files;
		const files = new Set();
		const seen = new Set([importer]);
		const queue = [importer];
		while (queue.length) {
			for (const parent of graph?.get(queue.shift()) ?? []) {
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
	 * The api's copy of one export of a leaf file: the wrapper whose export path is the longest prefix of
	 * `exportPath`, and the keys left to read below it.
	 * @param {string} leaf - The leaf's file.
	 * @param {string[]} exportPath - The export.
	 * @param {boolean} [materialize=false] - Materialize lazy folders on the way to the file (async).
	 * @returns {{wrapper: object, rest: string[]}|{raw: true}|null|Promise<{wrapper: object, rest: string[]}|{raw: true}|null>}
	 *   The wrapper and the rest of the path; `{raw: true}` when the api holds the file but nothing above the
	 *   export; null when the api holds nothing of the file.
	 * @private
	 */
	#findTarget(leaf, exportPath, materialize = false) {
		const pick = (wrappers) => {
			if (wrappers.length === 0) return null;
			let best = null;
			let bestLength = 0;
			for (const wrapper of wrappers) {
				const own = wrapper.____slothletInternal.exportPath;
				if (!Array.isArray(own) || own.length === 0 || own.length > exportPath.length) continue;
				if (!own.every((key, index) => key === exportPath[index])) continue;
				const better =
					own.length > bestLength ||
					(own.length === bestLength &&
						typeof wrapper.____slothletInternal.impl === "function" &&
						typeof best.____slothletInternal.impl !== "function");
				if (better) {
					best = wrapper;
					bestLength = own.length;
				}
			}
			return best ? { wrapper: best, rest: exportPath.slice(bestLength) } : { raw: true };
		};
		if (!materialize) return pick(this.#wrappersOf(leaf));
		return this.#walk(leaf, true).then(() => pick(this.#wrappersOf(leaf)));
	}

	/**
	 * The live wrappers built from a file, walking the api again when the cached list went stale.
	 * @param {string} file - Forward-slash file path.
	 * @returns {Array<object>} The wrappers.
	 * @private
	 */
	#wrappersOf(file) {
		const cached = this.#byFile.get(file);
		if (cached && cached.length && cached.every((wrapper) => this.#isLive(wrapper, file))) return cached;
		this.#walk(file, false);
		return this.#byFile.get(file) ?? [];
	}

	/**
	 * Whether a cached wrapper still stands for a file.
	 * @param {object} wrapper - The wrapper.
	 * @param {string} file - The file.
	 * @returns {boolean} True when it is still valid and built from the file.
	 * @private
	 */
	#isLive(wrapper, file) {
		const internal = wrapper.____slothletInternal;
		return !internal.invalid && slashPath(internal.filePath) === file;
	}

	/**
	 * Walk the api for the wrappers built from `file`, recording them. Lazy folders are entered only once
	 * materialized; with `materialize` set, a lazy folder that holds the file is materialized first.
	 * @param {string} file - Forward-slash file path.
	 * @param {boolean} materialize - Whether to materialize lazy folders holding the file.
	 * @returns {void|Promise<void>} A Promise when materializing.
	 * @private
	 */
	#walk(file, materialize) {
		const found = [];
		const seen = new Set();
		const pending = [];
		const visit = (node, depth) => {
			if (!node || (typeof node !== "object" && typeof node !== "function") || seen.has(node) || depth > 64) return;
			seen.add(node);
			const wrapper = resolveWrapper(node);
			if (!wrapper) return;
			const internal = wrapper.____slothletInternal;
			const own = slashPath(internal.filePath);
			if (internal.mode === "lazy" && !internal.state?.materialized) {
				// An unmaterialized folder has built nothing yet; descend only into the one that holds the file.
				if (materialize && own !== null && isWithin(file, own)) {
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
			if (own === file && !internal.invalid) found.push(wrapper);
			for (const key of Object.keys(wrapper)) {
				if (!isFrameworkReservedKey(key)) visit(wrapper[key], depth + 1);
			}
		};
		const root = this.slothlet.api;
		if (root && (typeof root === "object" || typeof root === "function")) {
			const rootWrapper = resolveWrapper(root);
			if (rootWrapper) visit(root, 0);
			else {
				for (const key of Object.keys(root)) {
					if (!FRAMEWORK_ROOTS.has(key)) visit(root[key], 1);
				}
			}
		}
		const settle = () => this.#byFile.set(file, [...new Set(found)]);
		if (!materialize) return settle();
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
		this.#byFile.clear();
		this.#importerLeafCache.clear();
	}
}
