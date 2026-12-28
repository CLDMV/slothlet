/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/runtime/runtime.mjs
 *	@Date: 2025-09-09T08:06:19-07:00 (1757430379)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-24T13:07:00-08:00 (1798146420)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Runtime dispatcher - proxies to async or live runtime based on configuration
 * @module @cldmv/slothlet/runtime
 * @public
 *
 * @description
 * Provides live bindings for use inside API module functions. Import the exports you need:
 *
 * ```js
 * import { self, context, instance } from "@cldmv/slothlet/runtime";
 * ```
 *
 * | Export | Type | Description |
 * | --- | --- | --- |
 * | `self` | `SlothletSelf` | Live reference to the full Slothlet API proxy. Use to call sibling modules without import cycles. Typed by extending `SlothletSelf` (see `slothlet typegen`). |
 * | `context` | `object` | The current ambient context object. Seeded at startup via `config.context` and persists across calls. `api.slothlet.context.run()` / `.scope()` can override it for the duration of a single call. Readable and writable. |
 * | `instance` | `{ id: string }` | Facts about the running instance: `instance.id` is its id (a string inside a call, undefined outside one). |
 *
 * All three are read at access — they resolve to the correct runtime value at call time,
 * whether the instance uses `"async"` (AsyncLocalStorage) or `"live"` runtime mode.
 */

// Import context managers
import { internals as contextInternals } from "#factories/context";
import { internals as frameworkInternalsInternals } from "#handlers/framework-internals";
import { internals as sharedValuesInternals } from "#handlers/shared-values";
// This module's own namespace, recorded below as made by no module.
import * as runtimeNamespace from "./runtime.mjs";
import {
	Reflect,
	NativeProxy,
	Objects,
	Symbols,
	ArrayMethods,
	listPush,
	WeakMap,
	WeakMapMethods,
	Map,
	MapMethods,
	FunctionMethods
} from "#helpers/intrinsics";
import { internals as brandRecordInternals } from "#handlers/unified-wrapper/brand-record";
import { internals as instanceImportsInternals } from "#helpers/instance-imports";
// Both runtime modules, imported statically: nothing in slothlet's graph awaits at its top level (#1034). Each is read
// only inside the functions below, so the import order between them and this file does not matter.
import * as asyncRuntimeModule from "#runtime/async";
import * as liveRuntimeModule from "#runtime/live";
import { checkFrameworkScript } from "#helpers/framework-hashes";
import { selfToJSONProxy } from "#helpers/self-tojson";
// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();

// This file's share of #handlers/unified-wrapper/brand-record's internal bindings (taken once, as it loads).
const { delegateFront } = brandRecordInternals("lib/runtime/runtime");
const { markSlothletProxy } = frameworkInternalsInternals("lib/runtime/runtime");
const { recordSharedExports } = sharedValuesInternals("lib/runtime/runtime");
const { registerOwnModule, registerSelfForms, callableSelfOf, makeCallableSelfOf, bindInstanceSelf, SELF_BIND_KEY } =
	instanceImportsInternals("lib/runtime/runtime");
const { asyncRuntime, liveRuntime } = contextInternals("lib/runtime/runtime");

/**
 * Determine which runtime to use by checking which context manager has an active context
 * @returns {Object} Runtime module (async or live)
 * @private
 */
function getCurrentRuntime() {
	// Try async runtime first (ALS-based - only set when actively inside an async scope)
	// This must be checked before live so that async functions aren't misidentified as
	// live when a live instance has a stale currentInstanceID from a previous call.
	const asyncCtx = asyncRuntime.tryGetContext();
	if (asyncCtx) {
		// A file's load runs in a store of its own. An instance on the live runtime which that file built and called is
		// not that load: while one of its modules is executing, its own runtime answers.
		if (asyncCtx.moduleLoad && liveRuntime.runningInstanceID() !== null && liveRuntime.getCallerIdentity()?.currentWrapper) {
			return liveRuntimeModule;
		}
		return asyncRuntimeModule;
	}

	// Try live runtime (synchronous global binding)
	const liveCtx = liveRuntime.tryGetContext();
	if (liveCtx) {
		return liveRuntimeModule;
	}

	// Default to async if no active context (will throw proper error)
	return asyncRuntimeModule;
}

/**
 * Type anchor for {@link self}. It has no runtime behavior and is never instantiated.
 *
 * `self` is typed as `SlothletSelf`, and TypeScript merges an interface of the same name into a
 * class, so a project types `self` for its whole api by extending this class from a module
 * augmentation. `slothlet typegen` emits exactly that:
 * ```ts
 * declare module "@cldmv/slothlet/runtime" {
 * 	interface SlothletSelf extends MyApi {}
 * }
 * ```
 *
 * @memberof module:@cldmv/slothlet/runtime
 * @example
 * // api.d.ts (generated by `slothlet typegen -n MyApi`) extends SlothletSelf, so in any leaf:
 * import { self } from "@cldmv/slothlet/runtime";
 * await self.math.add(1, 2); // typed from MyApi
 */
export class SlothletSelf {}

/**
 * The target behind `self`: an empty object, or an empty function for a callable `self`, holding only the hook Node's `util.inspect` reads, which shows a Proxy's
 * target rather than what its traps report. The hook hands `util.inspect` the api `self` stands for in the running
 * code's context, which shows what that code may read of it, as the api root shows (a member it may not read left
 * out). Outside any context it shows an empty object.
 * @param {object|Function} [shell={}] - The target to give the hook: an object, or a function for a callable `self`.
 * @returns {object|Function} The target.
 * @private
 */
function runtime_selfShell(shell = {}) {
	Objects.defineProperty(shell, Symbols.for("nodejs.util.inspect.custom"), {
		__proto__: null,
		value: function inspectSelf() {
			const ctx = getCurrentRuntime() === liveRuntimeModule ? liveRuntime.tryGetContext() : asyncRuntime.tryGetContext();
			return ctx?.self ?? {};
		},
		writable: false,
		enumerable: false,
		configurable: true
	});
	return shell;
}

/**
 * Bind an instance's file's `self` to the instance's form, for this runtime file (#803, see `bindInstanceSelf` in
 * `helpers/instance-imports`).
 * @param {string} instanceID - The instance.
 * @param {function(object): void} assign - Sets the binding.
 * @returns {void}
 * @private
 */
const bindHere = (instanceID, assign) => bindInstanceSelf(import.meta.url, instanceID, assign);

/**
 * The traps both forms of `self` share: each forwards to the active runtime's `self`.
 * @type {ProxyHandler<object>}
 * @private
 */
const selfTraps = {
	get(target, prop) {
		// The binder an instance's file is given its own `self` through (#803), answered whoever reads it.
		if (prop === SELF_BIND_KEY) return bindHere;
		const runtime = getCurrentRuntime();
		return selfFor(target, runtime)[prop];
	},
	ownKeys(target) {
		const runtime = getCurrentRuntime();
		const keys = Reflect.ownKeys(selfFor(target, runtime));
		// A `prototype` the target holds fixed is listed whatever the root is now (proxy invariant).
		if (Reflect.getOwnPropertyDescriptor(target, "prototype")?.configurable === false && !ArrayMethods.includes(keys, "prototype"))
			listPush(keys, "prototype");
		return keys;
	},
	has(target, prop) {
		const runtime = getCurrentRuntime();
		return prop in selfFor(target, runtime);
	},
	getOwnPropertyDescriptor(target, prop) {
		const runtime = getCurrentRuntime();
		const desc = Reflect.getOwnPropertyDescriptor(selfFor(target, runtime), prop);
		// A function root's `prototype` (writable, not configurable) is held fixed by the target of a form made for one
		// instance, from the first description, and is described so (#1656). Its value is never read from the target. The
		// form the host's code shares is never given one, and a class root's `prototype` is described as a class node's is.
		if (prop === "prototype") {
			const held = Reflect.getOwnPropertyDescriptor(target, prop);
			if (
				desc &&
				"value" in desc &&
				desc.configurable === false &&
				desc.writable === true &&
				WeakMapMethods.has(OWN_RUNTIME_SELVES, target)
			) {
				if (!held && Reflect.isExtensible(target)) {
					Reflect.defineProperty(target, prop, {
						__proto__: null,
						value: undefined,
						writable: true,
						enumerable: false,
						configurable: false
					});
				}
				if (Reflect.getOwnPropertyDescriptor(target, prop)?.configurable === false) return desc;
			} else if (!desc && held && held.configurable === false) return held;
		}
		// If the property exists, return a descriptor that's always configurable
		// to avoid proxy invariant violations (since the proxy target is an empty object)
		if (desc) {
			return { __proto__: null, ...desc, configurable: true };
		}
		return undefined;
	},
	// A change to `self` itself is the active runtime's `self`'s to make: it applies the rule a top-level
	// `self.X = …` follows and never changes the object behind `self`, which every instance shares (#625).
	deleteProperty(target, prop) {
		return Reflect.deleteProperty(selfFor(target, getCurrentRuntime()), prop);
	},
	defineProperty(target, prop, descriptor) {
		return Reflect.defineProperty(selfFor(target, getCurrentRuntime()), prop, descriptor);
	},
	setPrototypeOf(target, proto) {
		return Reflect.setPrototypeOf(selfFor(target, getCurrentRuntime()), proto);
	},
	preventExtensions(target) {
		return Reflect.preventExtensions(selfFor(target, getCurrentRuntime()));
	},
	set(target, prop, value) {
		// Forward to the active per-runtime self proxy. Without this trap, JS
		// defaults to setting on the empty `{}` target — silently lost since
		// `get` reads from the live runtime self, not the target.
		// Its answer is the runtime's: false when the api root refuses the write, so `Reflect.set` answers false and a
		// strict assignment throws, as on a plain object (#960).
		const runtime = getCurrentRuntime();
		return Reflect.set(selfFor(target, runtime), prop, value);
	}
};

/**
 * The active runtime's `self`, which a brand call on this file's `self` goes to (#981): it stands for the running call's
 * api root. Undefined with no runtime active.
 * @returns {object|undefined} The runtime's `self`.
 * @private
 */
function activeSelf() {
	try {
		return getCurrentRuntime().self;
	} catch {
		return undefined;
	}
}

/**
 * `self` for an api whose root is an object: an object target, as the api root's own is.
 * @type {Proxy}
 * @private
 */
const objectSelf = delegateFront(
	runtime_selfShell(),
	{
		...selfTraps,
		// The prototype the api root reports now, as `api` reports it to the host (#914).
		getPrototypeOf() {
			return Reflect.getPrototypeOf(getCurrentRuntime().self);
		}
	},
	activeSelf
);

/**
 * The callable forms the runtime files made for each callable `self` of this file, by that form's target: what a
 * `prototype` is pinned on is the form's own, so it reaches no other form's.
 * @type {WeakMap<object, Map<object, Function>>}
 * @private
 */
const OWN_RUNTIME_SELVES = new WeakMap();

/**
 * The `self` of a runtime that a trap of the form with this target lists and describes through: the form's own callable
 * `self` of that runtime for a callable form, the runtime's `self` otherwise.
 * @param {object|Function} target - The form's target.
 * @param {object} runtime - The runtime file answering now.
 * @returns {object|Function} The `self` to read.
 * @private
 */
function selfFor(target, runtime) {
	const own = WeakMapMethods.get(OWN_RUNTIME_SELVES, target);
	if (own === undefined) return runtime.self;
	let made = MapMethods.get(own, runtime);
	if (made === undefined) MapMethods.set(own, runtime, (made = makeCallableSelfOf(runtime) ?? runtime.self));
	return made;
}

// The traps of the callable `self`. The target they answer for is each form's own (see `makeCallableSelf`), so a
// `prototype` one form pins on its target is pinned for that form alone.
const callableSelfTraps = {
	...selfTraps,
	apply(_, thisArg, args) {
		return Reflect.apply(callableSelfOf(getCurrentRuntime()), thisArg, args);
	},
	construct(_, args) {
		return Reflect.construct(callableSelfOf(getCurrentRuntime()), args);
	},
	getPrototypeOf() {
		return Reflect.getPrototypeOf(callableSelfOf(getCurrentRuntime()));
	}
};

/**
 * Make a callable `self`. The bound target only makes the proxy callable and constructible; its traps answer every call,
 * so it never runs. Each instance's files are given a form of their own, so what one pins on its target never reaches
 * another instance's.
 * @param {boolean} [own] - Whether it is made for one instance's files: only such a form holds a function root's `prototype` fixed.
 * @returns {Proxy} The callable `self`.
 * @private
 */
function makeCallableSelf(own = true) {
	const target = runtime_selfShell(FunctionMethods.bind(function () {}));
	if (own) WeakMapMethods.set(OWN_RUNTIME_SELVES, target, new Map());
	const callable = markSlothletProxy(delegateFront(target, callableSelfTraps, activeSelf));
	selfToJSONProxy(callable);
	return callable;
}

/**
 * `self` for an api whose root is a function (#803): a call or construction goes to the active runtime's callable
 * `self`, which holds it to the root's call rule.
 * @type {Proxy}
 * @private
 */
const callableSelf = makeCallableSelf(false);

/**
 * Live binding to the current API instance. Resolves to the running Slothlet proxy,
 * giving API modules access to all other API methods without import cycles.
 * Typed as {@link SlothletSelf}, which generated api types extend.
 *
 * Each instance's files get the form its api root takes, as the host's `api` does: an object for an object root, a
 * function for a function root, which `self(...)` and `new self(...)` call under the root's call rule (#803).
 *
 * @memberof module:@cldmv/slothlet/runtime
 * @type {SlothletSelf}
 * @example
 * import { self } from "@cldmv/slothlet/runtime";
 * // Inside an API function:
 * const result = await self.math.add(1, 2);
 */
export let self = objectSelf;

/**
 * The current ambient context object. Seeded at instance startup via `config.context` and
 * persists for the lifetime of the instance. `api.slothlet.context.run()` and `.scope()` can
 * temporarily override it for the duration of a single call, after which the previous context
 * is restored. Readable and writable.
 *
 * @memberof module:@cldmv/slothlet/runtime
 * @type {object}
 * @example
 * import { context } from "@cldmv/slothlet/runtime";
 * // Read the ambient context set via config.context or written by a previous call:
 * const userId = context.userId;
 * // context.run() overrides it only for the duration of that one call:
 * await api.slothlet.context.run({ userId: 42 }, myFn);
 */
export const context = new NativeProxy(
	{},
	{
		get(_, prop) {
			const runtime = getCurrentRuntime();
			return runtime.context[prop];
		},
		ownKeys() {
			const runtime = getCurrentRuntime();
			return Reflect.ownKeys(runtime.context);
		},
		has(_, prop) {
			const runtime = getCurrentRuntime();
			return prop in runtime.context;
		},
		getOwnPropertyDescriptor(_, prop) {
			const runtime = getCurrentRuntime();
			return Reflect.getOwnPropertyDescriptor(runtime.context, prop);
		},
		set(_, prop, value) {
			const runtime = getCurrentRuntime();
			runtime.context[prop] = value;
			return true;
		}
	}
);

/**
 * Read-only facts about the running slothlet instance.
 *
 * @memberof module:@cldmv/slothlet/runtime
 * @type {Readonly<{id: (string|undefined)}>}
 * @description
 * `instance.id` is the id of the instance whose call is running, read at access: a real string inside a call (unique per
 * `slothlet()` call, so it tells instances apart when several coexist), undefined outside one. Both runtimes answer it
 * alike (#764).
 * @example
 * import { instance } from "@cldmv/slothlet/runtime";
 * console.log(instance.id); // e.g. "slothlet_1794877110644_b1nk0g540"
 */
export const instance = Objects.freeze({
	/**
	 * The running instance's id, or undefined outside a call.
	 * @returns {string|undefined} The id.
	 */
	get id() {
		return getCurrentRuntime().instance.id;
	}
});

// The runtime's own Proxies are slothlet's, never a module's (#597).
for (const proxy of [objectSelf, callableSelf, context]) markSlothletProxy(proxy);
// A `toJSON` of these forms may be grabbed, so the view route knows them (see self-tojson).
selfToJSONProxy(objectSelf);
selfToJSONProxy(callableSelf);

// Each instance's files get the form of `self` its api root takes (#803).
registerSelfForms(
	import.meta.url,
	runtimeNamespace,
	{ object: objectSelf, callable: callableSelf, makeCallable: () => makeCallableSelf() },
	(form) => {
		self = form;
	}
);

// The runtime is made by no module and shared by every instance: a module handing it out hands out the runtime itself
// (#597).
recordSharedExports(runtimeNamespace);

// One runtime per process: a second loader asked for this file is given this module (#760).
registerOwnModule(import.meta.url, runtimeNamespace);
