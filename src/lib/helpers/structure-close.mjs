/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/helpers/structure-close.mjs
 *	@Date: 2026-12-11T21:07:37-08:00 (1797052057)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-11T21:07:37-08:00 (1797052057)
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
import { ArrayMethods, Arrays, Objects, Reflect, String } from "#helpers/intrinsics";

/**
 * Throw API_STRUCTURE_CLOSE_REFUSED.
 * @param {string} where - What was being closed.
 * @param {string|string[]} path - Its api path.
 * @returns {never}
 */
export function refuseStructureClose(where, path) {
	const shown = Arrays.isArray(path) ? ArrayMethods.join(path, ".") : String(path ?? "");
	throw new SlothletError("API_STRUCTURE_CLOSE_REFUSED", { where, path: shown === "" ? "(root)" : shown });
}

/**
 * Throw SLOTHLET_NAMESPACE_READ_ONLY: `api.slothlet` and everything under it is read-only, for the host and for module
 * code, in every permission mode.
 * @param {"assign"|"define"|"delete"|"setPrototypeOf"|"change"} operation - The change refused.
 * @param {string|string[]} path - The namespace path changed (`slothlet.planted`).
 * @returns {never}
 */
export function refuseNamespaceChange(operation, path) {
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
 * Whether a node is api structure (a composed namespace, or a node not loaded yet) rather than data.
 * Functions (leaves, classes, functions with members) are data.
 * @param {object} wrapper - The node's wrapper.
 * @param {Function} moduleObjectOf - nodes.mjs moduleObjectOf.
 * @param {Function} [isDataMemberNode] - values.mjs isDataMemberNode.
 * @returns {boolean}
 */
export function isStructureWrapper(wrapper, moduleObjectOf, isDataMemberNode) {
	const internal = wrapper.____slothletInternal;
	const impl = internal.impl;
	if (internal.mode === "lazy" && !internal.state?.materialized) return true;
	if (typeof impl === "function") return false;
	if (impl === null || impl === undefined) return true;
	if (typeof impl !== "object") return false;
	if (typeof isDataMemberNode === "function" && isDataMemberNode(wrapper)) return false;
	if (moduleObjectOf(wrapper) !== null) return false;
	if (Arrays.isArray(impl) || util.types.isProxy(impl)) return false;
	const proto = Objects.getPrototypeOf(impl);
	if (proto !== Objects.getPrototypeOf({}) && proto !== null) return false;
	return true;
}
