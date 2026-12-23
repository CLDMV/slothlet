/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_permissions/callers/internal-proxy-helper.mjs
 *	@Date: 2026-05-06T00:00:00-07:00 (1778050800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-28T04:29:08-08:00 (1795868948)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * Read a symbol-keyed property from the slothlet permissions namespace.
 * Exercises internal route proxy `get` trap for non-string properties.
 *
 * @returns {string|null} Symbol-tag value when present.
 * @example
 * const tag = api.internalProxyHelper.readPermissionsSymbolValue();
 */
export const readPermissionsSymbolValue = () => {
	return self.slothlet.permissions[Symbol.toStringTag] ?? null;
};

/**
 * Read a symbol-keyed property descriptor from the slothlet permissions namespace.
 * Exercises internal route proxy `getOwnPropertyDescriptor` trap for non-string properties.
 *
 * @returns {boolean} True when descriptor lookup completed.
 * @example
 * const ok = api.internalProxyHelper.readPermissionsSymbolDescriptor();
 */
export const readPermissionsSymbolDescriptor = () => {
	const descriptor = Object.getOwnPropertyDescriptor(self.slothlet.permissions, Symbol.toStringTag);
	return descriptor === undefined || typeof descriptor === "object";
};

/**
 * Read a symbol-keyed descriptor the host set on the permissions namespace.
 * Ensures descriptor lookup path handles non-string keys with an existing descriptor; a module only reads
 * the namespace, it never writes to it (#625).
 *
 * @returns {boolean} True when symbol descriptor is resolved with expected value.
 * @example
 * const ok = api.internalProxyHelper.readPermissionsSymbolProbeDescriptor();
 */
export const readPermissionsSymbolProbeDescriptor = () => {
	const probe = Symbol.for("slothlet.internalProxyHelper.probe");
	const descriptor = Object.getOwnPropertyDescriptor(self.slothlet.permissions, probe);
	return descriptor?.value === 123;
};

/**
 * Call a slothlet namespace method with `new`.
 * Exercises internal route proxy `construct` trap.
 *
 * @returns {boolean} True when construction returned what the method returns (`bind` hands back a function).
 * @example
 * const built = api.internalProxyHelper.constructThroughNamespace();
 */
export const constructThroughNamespace = () => {
	const bound = new self.slothlet.bind(() => "bound");
	return typeof bound === "function" && bound() === "bound";
};

/**
 * Trigger METADATA_KEY_INVALID by passing an empty metadata key.
 * Exercises global metadata key validation.
 *
 * @returns {void}
 * @example
 * api.internalProxyHelper.callSetGlobalWithEmptyKey();
 */
export const callSetGlobalWithEmptyKey = () => {
	self.slothlet.metadata.global("", "x");
};

/**
 * Trigger INVALID_ARGUMENT by passing a non-string/non-object keyOrObj.
 * Exercises setGlobal argument validation.
 *
 * @returns {void}
 * @example
 * api.internalProxyHelper.callSetGlobalWithInvalidType();
 */
export const callSetGlobalWithInvalidType = () => {
	self.slothlet.metadata.global(7, "x");
};

/**
 * Read the permissions namespace object from inside an API module.
 * Used for denied namespace traversal tests.
 *
 * @returns {object} Permissions namespace proxy.
 * @example
 * const ns = api.internalProxyHelper.readPermissionsNamespace();
 */
export const readPermissionsNamespace = () => {
	return self.slothlet.permissions;
};

/**
 * Read the materialize-complete accessor through descriptor invocation.
 * Exercises configurable accessor getter wrapping on internal route descriptors.
 *
 * @returns {boolean} Whether materialization is complete.
 * @example
 * const complete = api.internalProxyHelper.readMaterializeCompleteViaDescriptorGetter();
 */
export const readMaterializeCompleteViaDescriptorGetter = () => {
	const descriptor = Object.getOwnPropertyDescriptor(self.slothlet.materialize, "complete");
	return descriptor.get();
};

/**
 * Read the slothlet version string via the internal route proxy.
 * The version property is a primitive string; exercises line-409 else branch
 * (canTraverseInternalNamespace returns true but result is not object/function).
 *
 * @returns {string} The slothlet version string.
 * @example
 * const v = api.internalProxyHelper.readSlothletVersion();
 */
export const readSlothletVersion = () => {
	return self.slothlet.version;
};

/**
 * Invoke a setter-only accessor the host planted on the permissions namespace, through the descriptor read
 * back via reflection. Read-only on the module's side: the host defines the accessor, the module only reads
 * its descriptor and calls the setter it hands back, which exercises the setter-wrapping branch of the
 * internal route proxy's descriptor handling.
 *
 * @param {unknown} nextValue - Value passed to the setter.
 * @returns {Function|undefined} The descriptor's `set` as the module received it.
 * @example
 * const set = api.internalProxyHelper.invokeSyntheticSetterViaDescriptor(42);
 */
export const invokeSyntheticSetterViaDescriptor = (nextValue) => {
	const descriptor = Object.getOwnPropertyDescriptor(self.slothlet.permissions, "__syntheticSetter");
	descriptor.set(nextValue);
	return descriptor.set;
};

/**
 * Write a string-keyed value on the permissions namespace.
 * Exercises internal route proxy `set` trap for string properties.
 *
 * @param {string} key - Property name to write.
 * @param {unknown} value - Value to assign.
 * @returns {unknown} Assigned value read back from the namespace.
 * @example
 * const value = api.internalProxyHelper.writePermissionsStringKey("__probeSet", 1);
 */
export const writePermissionsStringKey = (key, value) => {
	self.slothlet.permissions[key] = value;
	return self.slothlet.permissions[key];
};

/**
 * Define a string-keyed property on the permissions namespace.
 * Exercises internal route proxy `defineProperty` trap for string properties.
 *
 * @param {string} key - Property name to define.
 * @param {unknown} value - Value stored on the new descriptor.
 * @returns {unknown} Descriptor value read back from the namespace.
 * @example
 * const value = api.internalProxyHelper.definePermissionsStringKey("__probeDefine", 2);
 */
export const definePermissionsStringKey = (key, value) => {
	Object.defineProperty(self.slothlet.permissions, key, {
		configurable: true,
		enumerable: true,
		writable: true,
		value
	});
	return Object.getOwnPropertyDescriptor(self.slothlet.permissions, key)?.value;
};

/**
 * Delete a string-keyed property from the permissions namespace.
 * Exercises internal route proxy `deleteProperty` trap for string properties.
 *
 * @param {string} key - Property name to remove.
 * @returns {boolean} True if deletion succeeded.
 * @example
 * const removed = api.internalProxyHelper.deletePermissionsStringKey("__probeDelete");
 */
export const deletePermissionsStringKey = (key) => {
	return delete self.slothlet.permissions[key];
};

/**
 * Try symbol-keyed mutations on the permissions namespace. A symbol key is held to the write rules a string key
 * is (#625), so each is refused.
 *
 * @returns {{set: string, define: string, remove: string}} The outcome of each mutation: `"done"`, or the error code.
 * @example
 * const report = api.internalProxyHelper.mutatePermissionsSymbolKey();
 */
export const mutatePermissionsSymbolKey = () => {
	const probe = Symbol.for("slothlet.internalProxyHelper.mutationSymbol");
	const attempt = (change) => {
		try {
			change();
			return "done";
		} catch (error) {
			return error?.code ?? String(error);
		}
	};
	return {
		set: attempt(() => {
			self.slothlet.permissions[probe] = 1;
		}),
		define: attempt(() => {
			Object.defineProperty(self.slothlet.permissions, probe, { configurable: true, value: 2 });
		}),
		remove: attempt(() => {
			delete self.slothlet.permissions[probe];
		})
	};
};

/**
 * Assign a string-keyed member on a namespace object the host handed in, rather than through `self`. The change then
 * meets the internal route proxy's `set` trap with this module as the caller.
 *
 * @param {object} namespace - A namespace object held by the host (for example `api.slothlet.permissions`).
 * @param {string} key - Member name to assign.
 * @param {unknown} value - Value to assign.
 * @returns {unknown} Value read back from the namespace.
 * @example
 * api.internalProxyHelper.writeOnHandedNamespace(api.slothlet.permissions, "rules", 1);
 */
export const writeOnHandedNamespace = (namespace, key, value) => {
	namespace[key] = value;
	return namespace[key];
};

/**
 * Define a string-keyed member on a namespace object the host handed in. Meets the `defineProperty` trap.
 *
 * @param {object} namespace - A namespace object held by the host.
 * @param {string} key - Member name to define.
 * @param {unknown} value - Value of the new descriptor.
 * @returns {boolean} Whether the definition succeeded.
 * @example
 * api.internalProxyHelper.defineOnHandedNamespace(api.slothlet.permissions, "rules", 2);
 */
export const defineOnHandedNamespace = (namespace, key, value) => {
	return Reflect.defineProperty(namespace, key, { configurable: true, enumerable: true, writable: true, value });
};

/**
 * Delete a string-keyed member from a namespace object the host handed in. Meets the `deleteProperty` trap.
 *
 * @param {object} namespace - A namespace object held by the host.
 * @param {string} key - Member name to delete.
 * @returns {boolean} Whether the deletion succeeded.
 * @example
 * api.internalProxyHelper.deleteOnHandedNamespace(api.slothlet.permissions, "rules");
 */
export const deleteOnHandedNamespace = (namespace, key) => {
	return delete namespace[key];
};
