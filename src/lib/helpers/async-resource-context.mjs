/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/helpers/async-resource-context.mjs
 *	@Date: 2026-11-11T23:21:05-08:00 (1794468065)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T10:16:30-08:00 (1797790590)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Carries the creating module's caller identity into what `AsyncLocalStorage.snapshot()`,
 * `AsyncLocalStorage.bind()` and an `AsyncResource` run later, in the live runtime.
 * @module @cldmv/slothlet/helpers/async-resource-context
 * @internal
 *
 * @description
 * These three capture Node's async context when they are made and restore it when they run code. Under the async
 * runtime that context holds slothlet's store, so code they run is the module that made them. The live runtime keeps
 * identity outside Node's async context, so there the code they run was held only to the call that happened to run
 * them: a snapshot or resource a file made while it loaded did not carry the file's module.
 *
 * The patches capture the caller when the snapshot, binding or resource is made and re-enter it when it runs code,
 * the way the scheduler patches do for a timer. They are transparent otherwise: Node's own function still restores
 * the async context, arguments and results pass through, and with no pinning strategy registered (the async
 * runtime) or no module caller to pin (the host) nothing is wrapped.
 *
 * `AsyncResource` is replaced by a subclass of itself on the `node:async_hooks` module, since only its constructor
 * knows when a resource is made; `instanceof` against it answers for every resource, whichever class made it.
 * Installed once per process through the shared layer registry, removed when the last instance that asked for it
 * shuts down. A browser has neither class, and nothing is patched there.
 */

import { pinScopeToCurrentCaller } from "#helpers/caller-pinning";
import { openLayer, closeLayer, holdsValue, isOwnActiveLayer, markLayer } from "#helpers/boundary-patch-layers";
import {
	concatLists,
	functionSource,
	FunctionMethods,
	listPush,
	Objects,
	Processes,
	PrototypeFunctions,
	Reflect,
	Set,
	SetMethods,
	Symbol,
	WeakMap,
	WeakMapMethods,
	WeakSet,
	WeakSetMethods
} from "#helpers/intrinsics";
import { guardInternal, isOwnTopLevelOf, ownBindingsRefusal } from "#helpers/instance-imports";
import { util } from "#helpers/platform";
import { checkFrameworkScript } from "#helpers/framework-hashes";
// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();

/**
 * What is patched: the host object, the key, the wrapper installed and its layer.
 * @type {Array<{host: object, name: string, layer: {active: boolean, below: *}, wrapper: Function}>}
 * @private
 */
const patched = [];

/**
 * Whether the patches are installed.
 * @type {boolean}
 * @private
 */
let isPatchingEnabled = false;

/**
 * Each patched resource's entry into the caller that made it; none for one the host made.
 * @type {WeakMap<object, Function>}
 * @private
 */
const RESOURCE_PINS = new WeakMap();

/**
 * What a value stands for once slothlet's own layers around it are taken off (see `underlyingValue` in
 * `handlers/unified-wrapper/views`, which sets it through {@link internals}): a resource a module's call returned
 * reaches its holders behind such a layer, and its methods run with the layer as their receiver, so the pin is read off
 * the resource it stands for. Only slothlet's own records are read: a Proxy of anyone else's stands for itself. Null
 * until set.
 * @type {?function(*): *}
 * @private
 */
let underlyingOf = null;

/**
 * Record how to take slothlet's own layers off a value (see {@link underlyingOf}).
 * @param {function(*): *} fn - The function.
 * @returns {void}
 * @private
 */
function setUnderlying(fn) {
	if (typeof fn === "function" && underlyingOf === null) underlyingOf = fn;
}

/**
 * The resource a value stands for once slothlet's own layers around it are taken off (see {@link underlyingOf}): a
 * resource a module's call returned reaches its holders behind such a layer. Anything else stands for itself.
 * @param {*} value - The value.
 * @returns {*} The resource it stands for.
 * @private
 */
function runtime_resourceBehind(value) {
	if (underlyingOf === null || value === null || typeof value !== "object" || util?.types?.isProxy?.(value) !== true) return value;
	return underlyingOf(value);
}

/**
 * The pin of a resource, read off the resource a layer of slothlet's own stands for when the receiver is one.
 * @param {*} resource - The receiver.
 * @returns {Function|undefined} The pin.
 * @private
 */
function runtime_pinOf(resource) {
	const pinned = WeakMapMethods.get(RESOURCE_PINS, resource);
	// Only a Proxy can be a layer over a resource: a resource the host made, with no pin, is answered at once.
	if (
		pinned !== undefined ||
		underlyingOf === null ||
		resource === null ||
		typeof resource !== "object" ||
		util?.types?.isProxy?.(resource) !== true
	)
		return pinned;
	const behind = underlyingOf(resource);
	return behind === resource ? undefined : WeakMapMethods.get(RESOURCE_PINS, behind);
}

/**
 * Whether a snapshot is being taken: Node builds one from `AsyncLocalStorage.bind()`, and the snapshot's own pin is
 * the one to keep.
 * @type {boolean}
 * @private
 */
let isTakingSnapshot = false;

/**
 * The functions a patched runner is about to run in a scope it pinned, each with how many runs of it are in progress.
 * A pinned runner is handed to Node's own code (Node's `runInAsyncScope`, which module code can replace on the class's
 * prototype), so it runs only a function slothlet's runner put there; anything else runs as it is, pinned to no one.
 * @type {WeakMap<Function, number>}
 * @private
 */
const ARMED = new WeakMap();

/**
 * Run a function through a pinned runner, marked as the one the runner may run.
 * @param {Function} fn - The function.
 * @param {function(): *} run - Hands it to the pinned runner.
 * @returns {*} What the runner returned.
 * @private
 */
function runtime_armed(fn, run) {
	WeakMapMethods.set(ARMED, fn, (WeakMapMethods.get(ARMED, fn) ?? 0) + 1);
	try {
		return run();
	} finally {
		const left = WeakMapMethods.get(ARMED, fn) - 1;
		if (left > 0) WeakMapMethods.set(ARMED, fn, left);
		else WeakMapMethods.delete(ARMED, fn);
	}
}

/**
 * Calls a function with a receiver and arguments. Pinned to a caller, it runs the function as that caller.
 * @param {Function} fn - The function.
 * @param {*} thisArg - Its receiver.
 * @param {Array<*>} args - Its arguments.
 * @returns {*} What it returns.
 * @private
 */
function runtime_runGiven(fn, thisArg, args) {
	return Reflect.apply(fn, thisArg, args);
}

/**
 * An entry into the caller active right now: a function that runs what it is given as that caller. Null when there
 * is no caller to pin (the host, or a runtime that registered no pinning strategy).
 * @returns {Function|null} The entry.
 * @private
 */
function runtime_pinNow() {
	// A fresh function each time: a pin belongs to the callback it was made for.
	const given = (fn, thisArg, args) => runtime_runGiven(fn, thisArg, args);
	const pinned = pinScopeToCurrentCaller(given);
	if (pinned === given) return null;
	// Handed to Node's code, so module code can come to hold it: it runs only what slothlet's runner armed.
	return function slothlet_resourceRunner(fn, thisArg, args) {
		if (typeof fn !== "function" || !WeakMapMethods.has(ARMED, fn)) return Reflect.apply(fn, thisArg, args);
		return pinned(fn, thisArg, args);
	};
}

/**
 * A Node builtin, when the platform has it.
 * @param {string} id - The builtin's id.
 * @returns {object|null} Its exports, or null.
 * @private
 */
function runtime_builtin(id) {
	try {
		return Processes.getBuiltinModule?.(id) ?? null;
	} catch {
		// A platform that refuses the lookup has no such builtin to patch.
		/* v8 ignore next */
		return null;
	}
}

/**
 * `node:async_hooks`, as slothlet loaded: the module whose `AsyncResource` and `AsyncLocalStorage` the patch layers
 * onto. Those two are read when the patch is turned on, as they are then (the patch covers what is in place), and the
 * module object itself is taken now. Null where the platform has no such builtin.
 * @type {object|null}
 * @private
 */
const ASYNC_HOOKS = runtime_builtin("node:async_hooks");

/**
 * `module.syncBuiltinESMExports`, taken as slothlet loads, so code that replaces it later does not run inside the patch.
 * Undefined where the platform has no such builtin.
 * @type {Function|undefined}
 * @private
 */
const SYNC_BUILTIN_ESM_EXPORTS = runtime_builtin("node:module")?.syncBuiltinESMExports;

/**
 * Node's own `AsyncResource.prototype.runInAsyncScope`, taken as slothlet loads (see `belowRun` in
 * {@link enableAsyncResourcePatching}). Undefined where the platform has no `node:async_hooks`.
 * @type {Function|undefined}
 * @private
 */
const NODE_RUN_IN_ASYNC_SCOPE = ASYNC_HOOKS?.AsyncResource?.prototype?.runInAsyncScope;

/**
 * The async runtime's wrapper over Node's `runInAsyncScope()` while it is in place, with the method it covers (see
 * `wrapScopeEntry` in `handlers/context-async`, which sets both through {@link internals}). Kept here, not read off
 * the class's prototype, so a method someone puts over the wrapper later changes nothing for a resource of the patched
 * class. Null while no async instance runs.
 * @type {{wrapper: Function, below: Function}|null}
 * @private
 */
let scopeEntryRunner = null;

/**
 * Record the async runtime's wrapper over Node's `runInAsyncScope()`, or that it is gone (see {@link scopeEntryRunner}).
 * @param {?Function} wrapper - The wrapper; null once it is taken off.
 * @param {?Function} below - The method it covers; null once it is taken off.
 * @returns {void}
 * @private
 */
function setScopeEntryRunner(wrapper, below) {
	scopeEntryRunner = typeof wrapper === "function" && typeof below === "function" ? { wrapper, below } : null;
}

/**
 * Whether a function is the async runtime's wrapper over Node's own `runInAsyncScope()` while it is in place (see
 * {@link scopeEntryRunner}): told by identity. It runs none of a module's code, and the handlers treat it as the method
 * it stands in for, so `AsyncResource.prototype` still holds only Node's code and a resource is handed out as it is. A
 * wrapper over any other method is not one: it is judged as code.
 * @param {*} fn - A function.
 * @returns {boolean} True for the wrapper over Node's own method.
 * @internal
 */
export function isScopeEntryRunner(fn) {
	const runner = scopeEntryRunner;
	return typeof fn === "function" && runner !== null && runner.wrapper === fn && runner.below === NODE_RUN_IN_ASYNC_SCOPE;
}

/**
 * The `runInAsyncScope()` a resource of the patched class calls through: the async runtime's wrapper while one is in
 * place over the method taken before (see {@link scopeEntryRunner}), so a process that runs instances of both runtimes
 * tells an entry of such a resource on the async runtime as it tells one of Node's class, whatever method was put on
 * the class's prototype since; otherwise the method taken before (see `belowRun` in
 * {@link enableAsyncResourcePatching}). A wrapper over any other method is never called: what it covers would be handed
 * a pinned runner.
 * @param {Function} taken - The method taken before.
 * @returns {Function} The method to call.
 * @private
 */
function runtime_scopeRunner(taken) {
	const runner = scopeEntryRunner;
	return runner !== null && runner.below === taken && isOwnActiveLayer(runner.wrapper) ? runner.wrapper : taken;
}

/**
 * What the live runtime's patches put in place of Node's (see {@link enableAsyncResourcePatching}): the
 * `AsyncLocalStorage.snapshot()` and `bind()` wrappers, and the `AsyncResource` class with its prototype and methods.
 * They run none of a module's code, so a resource made from the class is handed out as it is, as one of Node's own
 * class is.
 * @type {WeakSet<object>}
 * @private
 */
const PATCH_FUNCTIONS = new WeakSet();

/**
 * Whether a value is one the live runtime's patches put in place of Node's (see {@link PATCH_FUNCTIONS}): told by
 * identity. The handlers treat it as the built-in it stands in for, so a resource of the patched class reaches its
 * holders as the resource itself, as a resource of Node's class does.
 * @param {*} value - A function, or the patched class's prototype.
 * @returns {boolean} True for one of the patches.
 * @internal
 */
export function isResourcePatch(value) {
	return value !== null && (typeof value === "function" || typeof value === "object") && WeakSetMethods.has(PATCH_FUNCTIONS, value);
}

/**
 * The source text of each override of `runInAsyncScope()` or `bind()` found on the prototype chain of an
 * `AsyncResource` below Node's own `AsyncResource.prototype` (a subclass's, see {@link noteScopeOverrides}), by name.
 * The frame walk tells a frame of such an override by its place in its source (see `runtime_isScopeOverride` in
 * `handlers/frame-placement`): a function of the same name with a different source is not one (an identical copy cannot be told apart). Capped: a process that makes
 * unboundedly many classes with distinct overrides starts over.
 * @type {{runInAsyncScope: Set<string>, bind: Set<string>}}
 * @private
 */
const SCOPE_OVERRIDES = Objects.freeze({ __proto__: null, runInAsyncScope: new Set(), bind: new Set() });

/**
 * The names {@link SCOPE_OVERRIDES} keeps.
 * @type {ReadonlyArray<string>}
 * @private
 */
const SCOPE_OVERRIDE_NAMES = Objects.freeze(["runInAsyncScope", "bind"]);

/**
 * The prototypes {@link noteScopeOverrides} has read already.
 * @type {WeakSet<object>}
 * @private
 */
const SCOPE_OVERRIDES_READ = new WeakSet();

/**
 * Node's own `AsyncResource.prototype`, where a subclass's overrides are looked for below. Undefined where the platform
 * has no `node:async_hooks`.
 * @type {object|undefined}
 * @private
 */
const NODE_RESOURCE_PROTOTYPE = ASYNC_HOOKS?.AsyncResource?.prototype;

/**
 * Note the overrides of `runInAsyncScope()` and `bind()` an `AsyncResource` resolves those names to, as it is made:
 * the functions found for them on its prototype chain below Node's own `AsyncResource.prototype` (the live runtime's
 * class and its methods are slothlet's, not a subclass's). Only the prototype chain is read: a function the resource
 * holds as its own property is no override. A chain that never reaches Node's prototype, or holds a Proxy, notes
 * nothing.
 * @param {*} resource - The resource.
 * @returns {void}
 * @internal
 */
export function noteScopeOverrides(resource) {
	if (NODE_RESOURCE_PROTOTYPE === undefined || resource === null || typeof resource !== "object") return;
	try {
		const chain = [];
		let proto = Reflect.getPrototypeOf(resource);
		for (let depth = 0; proto !== NODE_RESOURCE_PROTOTYPE; depth++) {
			if (proto === null || depth > 64 || util?.types?.isProxy?.(proto) === true) return;
			listPush(chain, proto);
			proto = Reflect.getPrototypeOf(proto);
		}
		// What each name resolves to: the first prototype holding it, below Node's.
		const found = { __proto__: null, runInAsyncScope: false, bind: false };
		for (let index = 0; index < chain.length; index++) {
			const holder = chain[index];
			const read = WeakSetMethods.has(SCOPE_OVERRIDES_READ, holder);
			WeakSetMethods.add(SCOPE_OVERRIDES_READ, holder);
			for (let at = 0; at < SCOPE_OVERRIDE_NAMES.length; at++) {
				const name = SCOPE_OVERRIDE_NAMES[at];
				if (found[name]) continue;
				const own = Objects.getOwnPropertyDescriptor(holder, name);
				if (own === undefined) continue;
				found[name] = true;
				if (read || typeof own.value !== "function" || WeakSetMethods.has(PATCH_FUNCTIONS, own.value)) continue;
				const texts = SCOPE_OVERRIDES[name];
				if (SetMethods.size(texts) >= 1024) SetMethods.clear(texts);
				SetMethods.add(texts, functionSource(own.value));
			}
		}
	} catch {
		// Nothing noted: a frame of the override is told as any module's code.
	}
}

/**
 * The source texts of the overrides {@link noteScopeOverrides} has noted under a name.
 * @param {string} name - `runInAsyncScope` or `bind`.
 * @returns {Set<string>|null} The texts; null for any other name.
 * @internal
 */
export function scopeOverrideTexts(name) {
	return name === "runInAsyncScope" || name === "bind" ? SCOPE_OVERRIDES[name] : null;
}

/**
 * Whether any override of `runInAsyncScope()` or `bind()` has been noted (see {@link noteScopeOverrides}).
 * @returns {boolean} True once one has.
 * @internal
 */
export function overridesNoted() {
	return SetMethods.size(SCOPE_OVERRIDES.runInAsyncScope) !== 0 || SetMethods.size(SCOPE_OVERRIDES.bind) !== 0;
}

/**
 * Install a wrapper over `host[name]` and remember it for removal.
 * @param {object} host - The object carrying the function.
 * @param {string} name - Its key.
 * @param {function({active: boolean, below: Function}): Function} make - Builds the wrapper for a layer.
 * @returns {boolean} Whether it was installed.
 * @private
 */
function runtime_install(host, name, make) {
	const installed = host?.[name];
	if (typeof installed !== "function") return false;
	const layer = openLayer(installed);
	const wrapper = make(layer);
	markLayer(wrapper, layer);
	WeakSetMethods.add(PATCH_FUNCTIONS, wrapper);
	try {
		host[name] = wrapper;
	} catch {
		// A host that refuses the write keeps its own function.
		/* v8 ignore next 2 */
		layer.active = false;
		return false;
	}
	// A read-only property ignores the write without throwing outside strict mode's reach of a frozen builtin.
	/* v8 ignore if */
	if (!holdsValue(host, name, wrapper)) {
		layer.active = false;
		return false;
	}
	listPush(patched, { host, name, layer, wrapper });
	return true;
}

/**
 * Carry the creating module's identity into what async snapshots, bindings and resources run later.
 *
 * Called when an instance on the live runtime is created; later calls are ignored. Does nothing where
 * `node:async_hooks` is absent (a browser).
 *
 * @returns {void}
 * @public
 * @example
 * enableAsyncResourcePatching();
 */
function enableAsyncResourcePatching() {
	if (isPatchingEnabled) return;
	isPatchingEnabled = true;
	const hooks = ASYNC_HOOKS;
	if (!hooks) return;

	const Storage = hooks.AsyncLocalStorage;
	// `AsyncLocalStorage.snapshot()`: the returned function runs what it is given in the captured async context, and
	// as the caller that took the snapshot.
	runtime_install(Storage, "snapshot", (layer) => {
		const original = layer.below;
		return function snapshot() {
			let run;
			isTakingSnapshot = true;
			try {
				run = Reflect.apply(original, this, []);
			} finally {
				isTakingSnapshot = false;
			}
			const pinned = layer.active ? runtime_pinNow() : null;
			if (!pinned) return run;
			return function runInAsyncScope(fn, ...args) {
				if (typeof fn !== "function") return Reflect.apply(run, undefined, concatLists([fn], args));
				return runtime_armed(fn, () => run(pinned, fn, this, args));
			};
		};
	});
	// `AsyncLocalStorage.bind(fn)`: the bound function runs in the captured async context, and as the caller that
	// bound it.
	runtime_install(Storage, "bind", (layer) => {
		const original = layer.below;
		return function bind(fn, ...rest) {
			return Reflect.apply(original, this, concatLists([layer.active && !isTakingSnapshot ? pinScopeToCurrentCaller(fn) : fn], rest));
		};
	});

	const Original = hooks.AsyncResource;
	runtime_install(hooks, "AsyncResource", (layer) => {
		const Below = layer.below;
		// Node's `runInAsyncScope` as slothlet loaded, or the one of the class patched over (another copy of slothlet's) as
		// it is now: called through this reference, so code that replaces the method on the class's prototype later is
		// never handed a pinned runner.
		const belowRun = Below === Original && NODE_RUN_IN_ASYNC_SCOPE ? NODE_RUN_IN_ASYNC_SCOPE : Below.prototype.runInAsyncScope;
		// Node's own class: the async runtime's wrapper over its method, while one is in place, is called through (see
		// runtime_scopeRunner).
		const overNode = Below === Original;
		/**
		 * `AsyncResource`, remembering the caller that made each resource.
		 */
		class AsyncResource extends Below {
			/**
			 * @param {...*} args - As for Node's `AsyncResource`.
			 */
			constructor(...args) {
				// Node's AsyncResource takes (type, options); read by index so the rest array is not iterated.
				super(args[0], args[1]);
				noteScopeOverrides(this);
				const pinned = layer.active ? runtime_pinNow() : null;
				if (pinned) WeakMapMethods.set(RESOURCE_PINS, this, pinned);
			}

			/**
			 * Run a function in the resource's async context, as the caller that made the resource.
			 * @param {Function} fn - The function.
			 * @param {*} [thisArg] - Its receiver.
			 * @param {...*} args - Its arguments.
			 * @returns {*} What it returns.
			 */
			runInAsyncScope(fn, thisArg, ...args) {
				// While the patches are on, whichever layer of them is in place: a restart takes them off and puts a new layer
				// on, and a resource made before it keeps the caller that made it, as a snapshot made then does.
				const pinned = isPatchingEnabled ? runtime_pinOf(this) : undefined;
				const run = overNode ? runtime_scopeRunner(belowRun) : belowRun;
				if (!pinned || typeof fn !== "function") return Reflect.apply(run, this, concatLists([fn, thisArg], args));
				return runtime_armed(fn, () => Reflect.apply(run, this, [pinned, undefined, fn, thisArg, args]));
			}

			/**
			 * Bind a function to a resource made now: it runs in the current async context, as the current caller.
			 * @param {Function} fn - The function.
			 * @param {string} [type] - The resource's type.
			 * @param {*} [thisArg] - The receiver to bind.
			 * @returns {Function} The bound function.
			 */
			static bind(fn, type, thisArg) {
				// Node's own static makes the resource from its internal class, which would skip the constructor above.
				return new this(type || fn?.name || "bound-anonymous-fn").bind(fn, thisArg);
			}

			/**
			 * A resource is one whichever of the two classes made it.
			 * @param {*} value - The value tested.
			 * @returns {boolean} Whether it is an `AsyncResource`.
			 */
			static [Symbol.hasInstance](value) {
				return FunctionMethods.call(PrototypeFunctions.Function.hasInstance, Below, value);
			}
		}
		// The class's own methods run none of a module's code either (see PATCH_FUNCTIONS).
		WeakSetMethods.add(PATCH_FUNCTIONS, AsyncResource.prototype);
		WeakSetMethods.add(PATCH_FUNCTIONS, AsyncResource.prototype.runInAsyncScope);
		WeakSetMethods.add(PATCH_FUNCTIONS, AsyncResource.bind);
		WeakSetMethods.add(PATCH_FUNCTIONS, AsyncResource[Symbol.hasInstance]);
		return AsyncResource;
	});
	// ES modules read a builtin's exports through bindings Node refreshes on request.
	if (hooks.AsyncResource !== Original) SYNC_BUILTIN_ESM_EXPORTS?.();
}

/**
 * Put back what {@link enableAsyncResourcePatching} replaced, where its wrapper is still the one in place. A wrapper
 * something else has since covered passes through from then on.
 * @returns {void}
 * @public
 * @example
 * disableAsyncResourcePatching();
 */
function disableAsyncResourcePatching() {
	if (!isPatchingEnabled) return;
	let restored = false;
	for (let ofIndex = 0, ofList = patched; ofIndex < ofList.length; ofIndex++) {
		const { host, name, layer, wrapper } = ofList[ofIndex];
		const below = closeLayer(layer);
		if (holdsValue(host, name, wrapper)) {
			host[name] = below;
			restored = true;
		}
	}
	patched.length = 0;
	isPatchingEnabled = false;
	if (restored) SYNC_BUILTIN_ESM_EXPORTS?.();
}

/**
 * This file's internal bindings, for the files of slothlet's own that use them: each of those files takes them once, as
 * it loads, and anyone else is refused (see `ownBindingsRefusal` in `helpers/instance-imports`).
 * @param {string} consumer - The file asking: its path in slothlet's code folder, without its extension.
 * @returns {object} The bindings.
 * @internal
 */
export function internals(consumer) {
	if (
		!mayTakeInternals(consumer, [
			"slothlet",
			"lib/patches/async-resource",
			"lib/handlers/context-async",
			"lib/handlers/unified-wrapper/views"
		])
	)
		throw ownBindingsRefusal("lib/helpers/async-resource-context", import.meta.url);
	return {
		disableAsyncResourcePatching,
		enableAsyncResourcePatching,
		resourceBehind: runtime_resourceBehind,
		setScopeEntryRunner,
		setUnderlying
	};
}

/**
 * The files of slothlet's own that took this file's bindings (see {@link internals}). A `var` with no initializer, so a
 * file can take them before this file's top level has run (a cycle of slothlet's own files), and that run does not reset
 * what was taken.
 * @type {object|undefined}
 * @private
 */
var internalsTaken;

/**
 * Whether a file may take this file's bindings: it is one of those listed, and has not taken them yet. Reads no import
 * and no built-in a module can replace, so it answers the same before this file's imports are ready and after.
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
/** @type {typeof enableAsyncResourcePatching} */
const guarded_enableAsyncResourcePatching = guardInternal(enableAsyncResourcePatching, "enableAsyncResourcePatching", import.meta.url);
/** @type {typeof disableAsyncResourcePatching} */
const guarded_disableAsyncResourcePatching = guardInternal(disableAsyncResourcePatching, "disableAsyncResourcePatching", import.meta.url);
export {
	guarded_enableAsyncResourcePatching as enableAsyncResourcePatching,
	guarded_disableAsyncResourcePatching as disableAsyncResourcePatching
};
