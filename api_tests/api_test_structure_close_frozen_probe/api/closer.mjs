/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_structure_close_frozen_probe/api/closer.mjs
 *	@Date: 2026-12-14T07:42:40-08:00 (1797262960)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-14T07:42:40-08:00 (1797262960)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The module that closes nodes of the api through its own `self`, so the rows can pin the same
 * closes on the module's route as on the host's (#1259). A node held from before its load is kept under `"held"`,
 * and the same helpers answer for it under that name.
 */
import { self } from "@cldmv/slothlet/runtime";

/** The node the module holds across calls, set by `keep`. */
let held;

/**
 * The node at a path of the module's `self`, `"held"` for the kept one.
 * @param {string} path - The api path, `""` for the root.
 * @returns {*} The node.
 */
const at = (path) => {
	if (path === "held") return held;
	return path === "" ? self : path.split(".").reduce((node, key) => node[key], self);
};

/**
 * Close a node of the api through the module's view of it: `ok`, or the code of what it threw.
 * @param {string} path - The api path, `""` for the root, `"held"` for the kept node.
 * @param {"freeze"|"seal"|"preventExtensions"} way - The closing.
 * @returns {string} The answer.
 * @example
 * close("top", "freeze"); // "ok"
 */
export function close(path, way) {
	try {
		Object[way](at(path));
		return "ok";
	} catch (error) {
		return error.code ?? `${error.constructor.name}: ${error.message}`;
	}
}

/**
 * Load the node at a path of the module's `self`, then close it — the module materializes it itself, where `close`
 * closes what the path reads without a load (a stand-in kept in the run, #1259).
 * @param {string} path - The api path, `""` for the root, `"held"` for the kept node.
 * @param {"freeze"|"seal"|"preventExtensions"} way - The closing.
 * @returns {Promise<string>} The answer.
 * @example
 * closeLoaded("top.mid.deep", "freeze"); // "ok"
 */
export async function closeLoaded(path, way) {
	const node = await at(path);
	try {
		Object[way](node);
		return "ok";
	} catch (error) {
		return error.code ?? `${error.constructor.name}: ${error.message}`;
	}
}

/**
 * Load the node at a path of the module's `self`, close it, and answer how it stands after — in the same module
 * call, so the close and the reading of it share the run (#1259).
 * @param {string} path - The api path, `""` for the root, `"held"` for the kept node.
 * @param {"freeze"|"seal"|"preventExtensions"} way - The closing.
 * @returns {Promise<{answer: string, state: {frozen: boolean, sealed: boolean, extensible: boolean}}>} The answer.
 * @example
 * closeState("top.mid.deep", "freeze"); // { answer: "ok", state: { frozen: true, ... } }
 */
export async function closeState(path, way) {
	const answer = await closeLoaded(path, way);
	return { answer, state: state(path) };
}

/**
 * How the node at a path stands: frozen, sealed, extensible.
 * @param {string} path - The api path, `""` for the root, `"held"` for the kept node.
 * @returns {{frozen: boolean, sealed: boolean, extensible: boolean}} The node's state.
 * @example
 * state("top"); // { frozen: true, sealed: true, extensible: false }
 */
export function state(path) {
	const node = at(path);
	return { frozen: Object.isFrozen(node), sealed: Object.isSealed(node), extensible: Object.isExtensible(node) };
}

/**
 * List the node at a path: `ok` and the names, or the code of what it threw.
 * @param {string} path - The api path, `""` for the root, `"held"` for the kept node.
 * @returns {{answer: string, names: string[]}} The listing.
 * @example
 * list("held"); // { answer: "ok", names: ["close"] }
 */
export function list(path) {
	try {
		return { answer: "ok", names: Object.keys(at(path)) };
	} catch (error) {
		return { answer: error.code ?? `${error.constructor.name}: ${error.message}`, names: [] };
	}
}

/**
 * Remove a member of the node at a path through the module's view of it: `ok`, or the code of what it threw.
 * @param {string} path - The api path, `""` for the root, `"held"` for the kept node.
 * @param {string} key - The member's name.
 * @returns {string} The answer.
 * @example
 * remove("held", "close"); // "TypeError: ..."
 */
export function remove(path, key) {
	try {
		delete at(path)[key];
		return "ok";
	} catch (error) {
		return error.code ?? `${error.constructor.name}: ${error.message}`;
	}
}

/**
 * Hold the node at a path from this call on, so a close made after its load lands on the stand-in kept from
 * before it (#1259).
 * @param {string} path - The api path.
 * @returns {string} `"ok"`.
 * @example
 * keep("closer"); // "ok"
 */
export function keep(path) {
	held = at(path);
	return "ok";
}
