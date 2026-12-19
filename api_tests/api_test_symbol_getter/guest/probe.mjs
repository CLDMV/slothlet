/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_symbol_getter/guest/probe.mjs
 *	@Date: 2026-12-12T15:57:55-08:00 (1797119875)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T18:02:33-08:00 (1797127353)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module that reads the symbol getter of a node it names through `self`, reporting each answer (#1377).
 * The reads stay raw: the caller classifies what came back, and a refusal carries its own code and message.
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * The symbol-getter reads on one node, through `self`: the symbol comes from the node's own named export.
 * @param {string} nodeName - The node `self` holds.
 * @returns {object} Each step's raw answer.
 */
export function steps(...parts) {
	let node = self;
	for (const part of parts) node = node[part];
	const sym = node.SIZE;
	return {
		read: node[sym],
		symIn: sym in node,
		heir: Object.create(node)[sym],
		reflect: Reflect.get(node, sym),
		reflectReceiver: Reflect.get(node, sym, { mark: "other" })
	};
}

/**
 * The symbol getter and the string getter of one node, read through the same leaf so a refusal's message names the
 * same caller on both sides and the two answers compare whole (#1377).
 * @param {string} nodeName - The node `self` holds.
 * @returns {object} Each side's answer, or the throw's code and message.
 */
export function parity(...parts) {
	let node = self;
	for (const part of parts) node = node[part];
	const outcome = (step) => {
		try {
			return { ok: step() };
		} catch (error) {
			return { code: error?.code ?? error?.constructor?.name ?? "Error", message: String(error?.message ?? error) };
		}
	};
	let sym;
	try {
		sym = node.SIZE;
	} catch (error) {
		return {
			sym: outcome(() => {
				throw error;
			}),
			size: outcome(() => node.size)
		};
	}
	return { sym: outcome(() => node[sym]), size: outcome(() => node.size) };
}

/**
 * The string-getter steps on one node, through `self`, for the reference comparison.
 * @param {string} nodeName - The node `self` holds.
 * @returns {object} Each step's raw answer.
 */
export function stepsString(...parts) {
	let node = self;
	for (const part of parts) node = node[part];
	return {
		read: node.size,
		symIn: "size" in node,
		heir: Object.create(node).size,
		reflect: Reflect.get(node, "size"),
		reflectReceiver: Reflect.get(node, "size", { mark: "other" })
	};
}
