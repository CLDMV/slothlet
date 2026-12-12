/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/helpers/async-resource-context.mjs
 *	@Date: 2026-11-11T23:21:05-08:00 (1794468065)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-11T19:28:45-08:00 (1797046125)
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
import { openLayer, closeLayer, holdsValue, markLayer } from "#helpers/boundary-patch-layers";
import {
	concatLists,
	FunctionMethods,
	listPush,
	Processes,
	PrototypeFunctions,
	Reflect,
	Symbol,
	WeakMap,
	WeakMapMethods,
	WeakSet,
	WeakSetMethods
} from "#helpers/intrinsics";
import { guardInternal, isOwnTopLevelOf, ownBindingsRefusal } from "#helpers/instance-imports";
import { util } from "#helpers/platform";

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
 * The resources the patched constructor made. A resource's own scope and binding methods are the patched ones only for
 * these (see {@link isGenuineResourceMethod}); an object that merely has `AsyncResource.prototype` in its chain is not
 * one.
 * @type {WeakSet<object>}
 * @private
 */
const BRANDED = new WeakSet();

/**
 * The methods a branded resource has of the patch's own: the patched class's `runInAsyncScope` and `bind`, and Node's
 * own `emitDestroy`, `asyncId` and `triggerAsyncId`, each as it was when the class was made or slothlet loaded.
 * @type {WeakSet<Function>}
 * @private
 */
const GENUINE_METHODS = new WeakSet();

/**
 * The symbol-keyed slots Node's own `AsyncResource` constructor puts on a resource (its async ids, the async context
 * frame, the object that says whether it was destroyed), found by making one resource as the patch is turned on. Node's
 * methods read these with plain property reads.
 * @type {Array<symbol>}
 * @private
 */
let SLOT_KEYS = [];

/**
 * For each branded resource, the slots Node put on it as own data properties.
 * @type {WeakMap<object, Array<symbol>>}
 * @private
 */
const SLOTS_OF = new WeakMap();

/**
 * Brand a resource the patched constructor just made, only when every slot Node's own methods read is an own data
 * property of it, and none is an accessor an author put on the class's prototype ahead of construction. The slots are
 * then made non-configurable and non-writable, and the object that says whether the resource was destroyed (the only
 * slot's value Node writes to) is shut to new members and its flag made non-configurable, so they stay as they are.
 * @param {object} resource - The resource, just built.
 * @returns {boolean} Whether it was branded.
 * @private
 */
function runtime_brand(resource) {
	const keys = SLOT_KEYS;
	const present = [];
	for (let i = 0; i < keys.length; i++) {
		const descriptor = Reflect.getOwnPropertyDescriptor(resource, keys[i]);
		if (descriptor === undefined) {
			if (runtime_slotInChain(resource, keys[i])) return false;
			continue;
		}
		if (!("value" in descriptor)) return false;
		listPush(present, keys[i]);
	}
	if (present.length === 0) return false;
	for (let i = 0; i < present.length; i++) {
		const key = present[i];
		const value = Reflect.getOwnPropertyDescriptor(resource, key).value;
		Reflect.defineProperty(resource, key, { __proto__: null, configurable: false, writable: false });
		if (value !== null && typeof value === "object" && Reflect.getOwnPropertyDescriptor(value, "destroyed") !== undefined) {
			Reflect.defineProperty(value, "destroyed", { __proto__: null, configurable: false });
			Reflect.preventExtensions(value);
		}
	}
	WeakSetMethods.add(BRANDED, resource);
	WeakMapMethods.set(SLOTS_OF, resource, present);
	return true;
}

/**
 * Whether anything in the object's chain holds a property under a key (a proxy in the chain is taken to).
 * @param {object} object - The object.
 * @param {symbol} key - The key.
 * @returns {boolean} True when something does.
 * @private
 */
function runtime_slotInChain(object, key) {
	for (let holder = object, depth = 0; holder !== null && holder !== undefined && depth < 64; depth++) {
		if (util.types.isProxy(holder)) return true;
		if (Reflect.getOwnPropertyDescriptor(holder, key) !== undefined) return true;
		holder = Reflect.getPrototypeOf(holder);
	}
	return false;
}

/**
 * Whether a branded resource still has every slot Node's methods read as it had when it was made: each slot is still an
 * own data property, and no slot it was made without has come to exist anywhere in its chain.
 * @param {*} resource - The resource.
 * @returns {boolean} True when Node's methods read only plain values from it.
 * @internal
 * @example
 * resourceSlotsIntact(new AsyncResource("job")); // true
 */
export function resourceSlotsIntact(resource) {
	const present = WeakMapMethods.get(SLOTS_OF, resource);
	if (present === undefined) return false;
	const keys = SLOT_KEYS;
	for (let i = 0; i < keys.length; i++) {
		const key = keys[i];
		let own = false;
		for (let j = 0; j < present.length; j++) if (present[j] === key) own = true;
		if (own) {
			const descriptor = Reflect.getOwnPropertyDescriptor(resource, key);
			if (descriptor === undefined || !("value" in descriptor)) return false;
		} else if (runtime_slotInChain(resource, key)) return false;
	}
	return true;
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
 * Node's own `AsyncResource`, taken as slothlet loads: every resource, whichever copy of the patch made it, is an
 * instance of it. Undefined where the platform has no `node:async_hooks`.
 * @type {Function|undefined}
 * @private
 */
const NODE_ASYNC_RESOURCE = ASYNC_HOOKS?.AsyncResource;

const NODE_RESOURCE_METHODS = ["emitDestroy", "asyncId", "triggerAsyncId"];
for (let i = 0; i < NODE_RESOURCE_METHODS.length; i++) {
	const method = NODE_ASYNC_RESOURCE?.prototype?.[NODE_RESOURCE_METHODS[i]];
	if (typeof method === "function") WeakSetMethods.add(GENUINE_METHODS, method);
}

/**
 * Whether a value is a resource the patched constructor made.
 * @param {*} value - The value.
 * @returns {boolean} True for a branded resource.
 * @internal
 * @example
 * isBrandedResource(new AsyncResource("job")); // true once the patches are on
 */
export function isBrandedResource(value) {
	return value !== null && typeof value === "object" && WeakSetMethods.has(BRANDED, value);
}

/**
 * Whether a function is one of the methods a branded resource has of the patch's own, and the resource is one the
 * patched constructor made: its scope and binding methods, and Node's `emitDestroy`, `asyncId` and `triggerAsyncId`.
 * Code a module's call hands back as a member of such a resource runs as the caller that uses it, not as the module
 * that made the resource, and the patched `runInAsyncScope` decides whose code it is. Anything else a resource holds
 * (a subclass's method, an override of one of these names, an own property, a member added later) is the module's code.
 * @param {*} resource - The object the member was read from.
 * @param {*} method - The member's value.
 * @returns {boolean} True for one of the patch's own methods of a branded resource.
 * @internal
 * @example
 * isGenuineResourceMethod(resource, resource.runInAsyncScope); // true
 */
export function isGenuineResourceMethod(resource, method) {
	return typeof method === "function" && isBrandedResource(resource) && WeakSetMethods.has(GENUINE_METHODS, method);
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
		// The slots Node's methods read, from a resource made now, before any code of a module's can touch the class.
		try {
			// Made through the innermost class of the chain that carries the scope runner (Node's own, when something has
			// extended it), so that a subclass's constructor, which may count or log its resources, is not run for it.
			let innermost = Below;
			for (let depth = 0; depth < 64; depth++) {
				const parent = Reflect.getPrototypeOf(innermost);
				if (typeof parent !== "function" || typeof parent.prototype?.runInAsyncScope !== "function") break;
				innermost = parent;
			}
			const probe = new innermost("slothlet-slots");
			const keys = [];
			const own = Reflect.ownKeys(probe);
			for (let i = 0; i < own.length; i++) if (typeof own[i] === "symbol") listPush(keys, own[i]);
			SLOT_KEYS = keys;
		} catch {
			// A platform whose resource cannot be made here brands none.
			/* v8 ignore next */
			SLOT_KEYS = [];
		}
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
				runtime_brand(this);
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
				const pinned = isPatchingEnabled ? WeakMapMethods.get(RESOURCE_PINS, this) : undefined;
				if (!pinned || typeof fn !== "function") return Reflect.apply(belowRun, this, concatLists([fn, thisArg], args));
				return runtime_armed(fn, () => Reflect.apply(belowRun, this, [pinned, undefined, fn, thisArg, args]));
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
		// This class's own scope runner, whatever the prototype holds later.
		const runScope = AsyncResource.prototype.runInAsyncScope;
		if (typeof runScope === "function") WeakSetMethods.add(GENUINE_METHODS, runScope);
		// `bind` is Node's own (read from the prototype chain): it reads `runInAsyncScope` from the resource, as Node's does.
		if (typeof AsyncResource.prototype.bind === "function") WeakSetMethods.add(GENUINE_METHODS, AsyncResource.prototype.bind);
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
	if (!mayTakeInternals(consumer, ["slothlet", "lib/patches/async-resource"]))
		throw ownBindingsRefusal("lib/helpers/async-resource-context", import.meta.url);
	return { disableAsyncResourcePatching, enableAsyncResourcePatching };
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
