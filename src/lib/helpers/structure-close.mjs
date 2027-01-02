/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/helpers/structure-close.mjs
 *	@Date: 2026-12-11T21:07:37-08:00 (1797052057)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T11:00:24-08:00 (1797102024)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Refusals of changes to api structure and to the framework namespace: closing api structure is refused;
 * data and functions stay closable, and api.slothlet is read-only.
 * @module @cldmv/slothlet/helpers/structure-close
 * @internal
 */
import { SlothletError } from "#errors";
import { util } from "#helpers/platform";
import { isCompositionLayer, layerHeldKeys } from "#helpers/composition";
import { ArrayMethods, Arrays, Objects, Reflect, String, WeakSet, WeakSetMethods } from "#helpers/intrinsics";

/**
 * The instances that may close api structure (the creation option `api.mutations.freeze`). One writer, {@link allowStructureClose},
 * and one reader, {@link refuseStructureClose}: the decision is not read from `slothlet.config` when a closing happens, because
 * that object is replaced on every reload, and nothing a module can reach holds it.
 * @type {WeakSet<object>}
 * @private
 */
const MAY_CLOSE = new WeakSet();

/**
 * Record that an instance may close api structure. Called once, when the instance is created with the option on.
 * @param {object} slothlet - The instance.
 * @returns {void}
 * @package
 */
export function allowStructureClose(slothlet) {
	WeakSetMethods.add(MAY_CLOSE, slothlet);
}

/**
 * Whether an instance refuses closing its structure.
 * @param {object} slothlet - The instance.
 * @returns {boolean} False only for an instance created with the option on.
 * @package
 */
export function refusesStructureClose(slothlet) {
	return !WeakSetMethods.has(MAY_CLOSE, slothlet);
}

/**
 * Throw API_STRUCTURE_CLOSE_REFUSED for the instance's structure, unless the instance may close it (the creation option):
 * then it returns, and the caller goes on with the code the closing met before the refusal existed.
 * @param {object} slothlet - The instance the node belongs to.
 * @param {string} where - What was being closed.
 * @param {string|string[]} path - Its api path.
 * @returns {void}
 * @throws {SlothletError} API_STRUCTURE_CLOSE_REFUSED
 */
export function refuseStructureClose(slothlet, where, path) {
	if (WeakSetMethods.has(MAY_CLOSE, slothlet)) return;
	refuseNamespaceClose(where, path);
}

/**
 * Throw API_STRUCTURE_CLOSE_REFUSED for `api.slothlet` or anything below it: closing the namespace is refused whatever the
 * option says.
 * @param {string} where - What was being closed.
 * @param {string|string[]} path - Its api path.
 * @returns {never}
 * @throws {SlothletError} API_STRUCTURE_CLOSE_REFUSED
 */
export function refuseNamespaceClose(where, path) {
	const shown = Arrays.isArray(path) ? ArrayMethods.join(path, ".") : String(path ?? "");
	throw new SlothletError("API_STRUCTURE_CLOSE_REFUSED", { where, path: shown === "" ? "(root)" : shown });
}

/**
 * Throw SLOTHLET_NAMESPACE_READ_ONLY: `api.slothlet` and everything under it is read-only, for the host and for module
 * code, with the permission system on or off. Only `mode: "disabled"` leaves it open: then nothing is thrown and the change
 * goes on to the checks it met before.
 * @param {object} slothlet - The instance the namespace belongs to.
 * @param {"assign"|"define"|"delete"|"setPrototypeOf"|"change"} operation - The change refused.
 * @param {string|string[]} path - The namespace path changed (`slothlet.planted`).
 * @returns {void}
 * @throws {SlothletError} SLOTHLET_NAMESPACE_READ_ONLY
 * @example
 * refuseNamespaceChange(slothlet, "assign", "slothlet.planted"); // throws unless permissions are disabled
 */
export function refuseNamespaceChange(slothlet, operation, path) {
	if (!slothlet.handlers.apiManager.frameworkProtected()) return;
	const shown = Arrays.isArray(path) ? ArrayMethods.join(path, ".") : String(path ?? "");
	throw new SlothletError("SLOTHLET_NAMESPACE_READ_ONLY", { operation, path: shown });
}

/**
 * Whether a definition fixes the member it makes: `configurable: false`, or a new member whose descriptor leaves
 * `configurable` out (the language then makes it non-configurable).
 * @param {object} holder - What holds the member now (to tell a new member from an existing one).
 * @param {string|symbol} prop - The member.
 * @param {object} descriptor - The descriptor as the trap receives it.
 * @returns {boolean}
 */
export function isFixedDefinition(holder, prop, descriptor) {
	if (descriptor.configurable === false) return true;
	if ("configurable" in descriptor) return false;
	return Reflect.getOwnPropertyDescriptor(holder, prop) === undefined;
}

/**
 * Whether a function node holds a member that is not one of the function's own: a node composed from another file or
 * folder. A member of the function's own value (a static member) has an export path under `default`.
 * @param {object} wrapper - The node's wrapper.
 * @param {Function} [resolveWrapper] - Turns a node into its wrapper.
 * @returns {boolean}
 */
function holdsOtherValues(wrapper, resolveWrapper) {
	if (typeof resolveWrapper !== "function") return false;
	let keys;
	try {
		keys = Reflect.ownKeys(wrapper);
	} catch {
		return false;
	}
	for (let index = 0; index < keys.length; index++) {
		if (typeof keys[index] !== "string") continue;
		let descriptor;
		try {
			descriptor = Reflect.getOwnPropertyDescriptor(wrapper, keys[index]);
		} catch {
			continue;
		}
		if (descriptor === undefined || !("value" in descriptor)) continue;
		const child = resolveWrapper(descriptor.value);
		if (child === null || child === undefined) continue;
		const path = child.____slothletInternal?.exportPath;
		if (!(Arrays.isArray(path) && path[0] === "default" && path.length > 1)) return true;
	}
	return false;
}

/**
 * Whether a node is api structure (a composed namespace, or a node not loaded yet) rather than data.
 * A function or class that is the node's only value is data; a callable folder (something composed onto the function) is structure.
 * @param {object} wrapper - The node's wrapper.
 * @param {Function} moduleObjectOf - nodes.mjs moduleObjectOf.
 * @param {Function} [isDataMemberNode] - values.mjs isDataMemberNode.
 * @param {Function} [resolveWrapper] - Turns a node reached through the wrapper into its wrapper (null when it is none).
 * @returns {boolean}
 */
export function isStructureWrapper(wrapper, moduleObjectOf, isDataMemberNode, resolveWrapper) {
	const internal = wrapper.____slothletInternal;
	const impl = internal.impl;
	if (internal.mode === "lazy" && !internal.state?.materialized) return true;
	// A function is data when the node is that function alone; a folder that can also be called (a function default
	// with named exports, other files or folders composed onto it) is composed of more than one value: structure.
	if (typeof impl === "function")
		return (isCompositionLayer(impl) && layerHeldKeys(impl).length > 0) || holdsOtherValues(wrapper, resolveWrapper);
	if (impl === null || impl === undefined) return true;
	if (typeof impl !== "object") return false;
	// A value assigned to the api (`api.o = { … }`) is not built from a file: it is data.
	if (internal.filePath === null || internal.filePath === undefined) return false;
	if (typeof isDataMemberNode === "function" && isDataMemberNode(wrapper)) return false;
	if (moduleObjectOf(wrapper) !== null) return false;
	if (Arrays.isArray(impl) || util.types.isProxy(impl)) return false;
	const proto = Objects.getPrototypeOf(impl);
	if (proto !== Objects.getPrototypeOf({}) && proto !== null) return false;
	return true;
}
