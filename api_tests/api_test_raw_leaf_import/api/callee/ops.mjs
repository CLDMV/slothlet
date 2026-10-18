/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: /api_tests/api_test_raw_leaf_import/api/callee/ops.mjs
 *	@Date: 2026-10-17T21:14:46-07:00 (1792296886)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-10-18T00:59:30-07:00 (1792310370)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Leaf whose functions other files of the instance import raw (#626).
 * @module api_test_raw_leaf_import.callee.ops
 */
import { self } from "@cldmv/slothlet/runtime";
import { value } from "../../lib/shared.mjs";

/**
 * How many times {@link useSecret} has run in this copy of the module. A live binding: an importer reading it
 * sees every update.
 * @type {number}
 */
export let count = 0;

/**
 * A ceiling no caller may raise; plain data, re-exported unchanged.
 * @type {number}
 */
export const LIMIT = 3;

/**
 * How many times {@link useSecret} has run, read where the api runs it.
 * @returns {number} The count.
 */
export function currentCount() {
	return count;
}

/**
 * The guarded operation.
 * @returns {string} The secret, numbered by the call.
 */
export function useSecret() {
	count++;
	return `secret:${count}`;
}

/**
 * Run code a caller hands in, with this leaf's own rights.
 * @param {Function} fn - The code.
 * @returns {*} What it returns.
 */
export async function run(fn) {
	return await fn();
}

/**
 * Run the function a holder hands out through a getter.
 * @param {{fn: Function}} holder - The holder.
 * @returns {*} What the function returns.
 */
export async function runGetter(holder) {
	return await holder.fn();
}

/**
 * The value of the helper shared with every other file of the instance.
 * @returns {number} The value.
 */
export function sharedValue() {
	return value();
}

/**
 * A class export: constructing it raw is a call too.
 */
export class Vault {
	/**
	 * @param {string} label - The vault's label.
	 */
	constructor(label) {
		this.label = label;
	}
}

/**
 * A client whose methods come from its class.
 */
class Client {
	/**
	 * The guarded query.
	 * @returns {string} The result.
	 */
	query() {
		return "queried";
	}
}

/**
 * A class instance: its methods are reached through its prototype.
 * @type {Client}
 */
export const client = new Client();

/**
 * Functions held in an array.
 * @type {Array<Function>}
 */
export const steps = [
	/**
	 * The guarded step.
	 * @returns {string} "stepped".
	 */
	function step() {
		return "stepped";
	}
];

/**
 * A function held in a `let`: gated, at the cost of its live binding.
 * @returns {string} "handled".
 */
export let handler = function handler() {
	return "handled";
};

/**
 * Who this leaf runs as, through `self` (its graph includes slothlet's runtime, which awaits at top level).
 * @returns {boolean} Whether `self` is reachable.
 */
export function hasSelf() {
	return typeof self === "object" || typeof self === "function";
}
