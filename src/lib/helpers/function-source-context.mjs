/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/helpers/function-source-context.mjs
 *	@Date: 2026-11-11T23:40:00-08:00 (1794469200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T23:49:07-08:00 (1796111347)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Lets `Function.prototype.toString` answer the source of the function an api node stands for.
 * @module @cldmv/slothlet/helpers/function-source-context
 * @internal
 *
 * @description
 * An api node of a function is a Proxy, and the language answers `Function.prototype.toString.call(proxy)` with
 * `function () { [native code] }` whatever the Proxy fronts. `node.toString()` already answers the function's source,
 * since the node answers that read itself; code that applies the language's own `toString` to a value (a test for
 * native functions, a serializer, a framework reading parameter names) got the native-code text instead (#750).
 *
 * This patch wraps `Function.prototype.toString` the way the other boundary patches wrap theirs (see
 * {@link module:@cldmv/slothlet/helpers/boundary-patch-layers}). The wrapper asks slothlet whether its receiver is one
 * of slothlet's own stand-ins for a function. For one, it answers the source of the function behind it, read with the
 * language's `toString` as it was when slothlet loaded; the function itself is never handed out. For every other
 * receiver it calls what it wraps with exactly what it was given, so nothing changes for any other value, an error
 * for a receiver that is no function included. Asked about itself, it answers as the function it wraps does.
 *
 * Slothlet's own reads of a function's text never go through the wrapper: they use the `toString` taken when slothlet
 * loaded (see {@link module:@cldmv/slothlet/helpers/intrinsics}), so what the handlers decide from a function's text
 * (whether it is one of the engine's own) is decided as before. The handlers recognise this copy's wrapper by identity
 * ({@link isFunctionSourcePatch}), and take it for the language's `toString` only when what it wrapped at birth is the
 * language's own (the builtins registry's `isOriginal`); one born over anything else, another copy's wrapper included,
 * is judged as code. The wrapper carries no marker.
 *
 * While installed, the wrapper also answers a wrapper of the builtins registry (a brand-family member or constructor,
 * see helpers/builtins-registry) with the text of the function it wraps, so `String(Uint8Array)` reads as the language's.
 */
import { openLayer, closeLayer, holdsValue, markLayer } from "#helpers/boundary-patch-layers";
import { builtinsRegistry, Functions, functionToString, Reflect, WeakSet, WeakSetMethods } from "#helpers/intrinsics";
import { guardInternal, isOwnTopLevelOf, ownBindingsRefusal } from "#helpers/instance-imports";
import { checkFrameworkScript } from "#helpers/framework-hashes";
// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();

const { apply, getOwnPropertyDescriptor, defineProperty } = Reflect;
const FunctionPrototype = Functions.prototype;

/**
 * Tells the function one of slothlet's stand-ins stands for, set by the handlers that make them.
 * @type {function(*): (Function|undefined)}
 * @private
 */
let standsFor = () => undefined;

/** Whether {@link setFunctionSourceReader} has run. @type {boolean} */
let functionSourceReaderSet = false;

/**
 * Set how the function behind one of slothlet's stand-ins is told.
 * @param {function(*): (Function|undefined)} behind - Answers the function a value stands for, or `undefined` for a
 *   value that is no stand-in of slothlet's for a function.
 * @returns {void}
 * @internal
 * @example
 * setFunctionSourceReader((value) => (isNode(value) ? functionBehind(value) : undefined));
 */
function setFunctionSourceReader(behind) {
	// Set once, by the wrapper as it loads: a second set is refused, so code that sets it first makes slothlet's load fail.
	if (functionSourceReaderSet) throw ownBindingsRefusal("lib/helpers/function-source-context", import.meta.url);
	functionSourceReaderSet = true;
	standsFor = behind;
}

/**
 * This copy's installed wrapper, or null while the patch is off.
 * @type {{layer: object, wrapper: Function}|null}
 * @private
 */
let installed = null;

/**
 * Every wrapper this copy has installed, so one left in place under another copy's is still known as this copy's.
 * @type {WeakSet<Function>}
 * @private
 */
const OWN_WRAPPERS = new WeakSet();

/**
 * This copy's wrappers that were born over the language's own `toString`: the only ones taken for it.
 * @type {WeakSet<Function>}
 * @private
 */
const TRUSTED_WRAPPERS = new WeakSet();

/**
 * Whether a function is a wrapper of the builtins registry, which answers with the text of what it wraps.
 * @param {*} fn - The receiver.
 * @returns {boolean} True for a registry wrapper.
 * @private
 */
const runtime_isRegistryWrapper = (fn) => builtinsRegistry !== null && builtinsRegistry.isWrapper(fn);

const runtime_descriptorValue = (descriptor) => descriptor?.value;

/**
 * Wrap `Function.prototype.toString` so it answers the source of the function an api node stands for. Idempotent.
 * @returns {void}
 * @internal
 * @example
 * enableFunctionSourcePatching();
 */
function enableFunctionSourcePatching() {
	if (installed) return;
	let descriptor;
	try {
		descriptor = getOwnPropertyDescriptor(FunctionPrototype, "toString");
		// Function.prototype is an ordinary object, so describing a member of it runs no code and cannot throw; the catch
		// guards an engine whose prototype is exotic.
		/* v8 ignore start */
	} catch {
		return;
	}
	/* v8 ignore stop */
	// A host that froze or replaced the function with something exotic keeps it as it is.
	if (!descriptor || typeof descriptor.value !== "function" || (!descriptor.configurable && !descriptor.writable)) return;
	const layer = openLayer(descriptor, runtime_descriptorValue);
	const below = layer.below.value;
	const wrapper = {
		toString() {
			if (layer.active) {
				// Asked about itself, the wrapper answers as the function it wraps does.
				if (this === wrapper) return apply(below, below, []);
				// A registry wrapper reads as the function it wraps.
				if (runtime_isRegistryWrapper(this)) return apply(below, builtinsRegistry.engineOf(this), []);
				let behind;
				try {
					behind = standsFor(this);
				} catch {
					// Whatever telling the receiver threw is not the caller's to see: it is answered as before.
					behind = undefined;
				}
				// The language's own `toString`, as it was when slothlet loaded: the function is handed to nothing else.
				if (typeof behind === "function") return apply(functionToString, behind, []);
			}
			return apply(below, this, arguments);
		}
	}.toString;
	try {
		// The member is a data property that is configurable or writable (checked above), so changing its value is allowed and
		// the definition succeeds; the refusal and the catch guard an exotic prototype.
		/* v8 ignore if */
		if (!defineProperty(FunctionPrototype, "toString", { __proto__: null, ...descriptor, value: wrapper })) return;
		/* v8 ignore start */
	} catch {
		return;
	}
	/* v8 ignore stop */
	markLayer(wrapper, layer);
	WeakSetMethods.add(OWN_WRAPPERS, wrapper);
	if (builtinsRegistry !== null && builtinsRegistry.isOriginal(FunctionPrototype, "toString", below))
		WeakSetMethods.add(TRUSTED_WRAPPERS, wrapper);
	installed = { layer, wrapper };
}

/**
 * Remove this copy's wrapper, putting back what it wrapped where it is still the one installed. Idempotent.
 * @returns {void}
 * @internal
 * @example
 * disableFunctionSourcePatching();
 */
function disableFunctionSourcePatching() {
	if (!installed) return;
	const { layer, wrapper } = installed;
	const restore = closeLayer(layer, runtime_descriptorValue);
	try {
		if (holdsValue(FunctionPrototype, "toString", wrapper)) defineProperty(FunctionPrototype, "toString", restore);
	} catch {
		// A host that no longer lets the member be defined keeps the wrapper, which now passes straight through.
	}
	installed = null;
}

/**
 * Whether a function is a `toString` wrapper this copy of slothlet installed over the language's own `toString`: told
 * by identity. It runs none of a module's code, and the handlers treat it as the engine's own `toString`, which it
 * stands in for. A wrapper of this copy's born over anything else (another copy's wrapper, a host's replacement) is
 * not one: it is judged as code.
 * @param {*} fn - A function.
 * @returns {boolean} True for this copy's wrapper over the language's `toString`.
 * @internal
 * @example
 * isFunctionSourcePatch(Function.prototype.toString); // true while an instance is up
 */
export function isFunctionSourcePatch(fn) {
	return typeof fn === "function" && WeakSetMethods.has(TRUSTED_WRAPPERS, fn);
}

/**
 * Whether a function is a `toString` wrapper this copy of slothlet installed, wherever it was born. For diagnostics
 * and tests: nothing is decided from it.
 * @param {*} fn - A function.
 * @returns {boolean} True for this copy's wrapper.
 * @internal
 * @example
 * isFunctionSourcePatched(Function.prototype.toString); // true while an instance with the patch is up
 */
export function isFunctionSourcePatched(fn) {
	return typeof fn === "function" && WeakSetMethods.has(OWN_WRAPPERS, fn);
}

/**
 * This file's internal bindings, for the files of slothlet's own that use them: each of those files takes them once, as
 * it loads, and anyone else is refused (see `ownBindingsRefusal` in `helpers/instance-imports`).
 * @param {string} consumer - The file asking: its path in slothlet's code folder, without its extension.
 * @returns {object} The bindings.
 * @internal
 */
export function internals(consumer) {
	if (!mayTakeInternals(consumer, ["lib/handlers/unified-wrapper", "slothlet", "lib/patches/function-source"]))
		throw ownBindingsRefusal("lib/helpers/function-source-context", import.meta.url);
	return { disableFunctionSourcePatching, enableFunctionSourcePatching, setFunctionSourceReader };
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
/** @type {typeof setFunctionSourceReader} */
const guarded_setFunctionSourceReader = guardInternal(setFunctionSourceReader, "setFunctionSourceReader", import.meta.url);
/** @type {typeof enableFunctionSourcePatching} */
const guarded_enableFunctionSourcePatching = guardInternal(enableFunctionSourcePatching, "enableFunctionSourcePatching", import.meta.url);
/** @type {typeof disableFunctionSourcePatching} */
const guarded_disableFunctionSourcePatching = guardInternal(
	disableFunctionSourcePatching,
	"disableFunctionSourcePatching",
	import.meta.url
);
export {
	guarded_setFunctionSourceReader as setFunctionSourceReader,
	guarded_enableFunctionSourcePatching as enableFunctionSourcePatching,
	guarded_disableFunctionSourcePatching as disableFunctionSourcePatching
};
