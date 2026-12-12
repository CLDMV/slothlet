/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_lifted_objects/layouts/overlap/friend/friend.mjs
 *	@Date: 2026-12-12T04:00:00-08:00 (1797076800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T04:00:00-08:00 (1797076800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module that runs the probe on a node it reaches through `self`.
 * @module api_test_lifted_objects/main/friend/friend
 */

import { self } from "@cldmv/slothlet/runtime";
import { probe, attempt } from "../../../lib/probe.mjs";
import { touch as touchLifted } from "../../../lib/overlap-lifted.mjs";
import { touch as touchOrdinary } from "../../../lib/overlap-ordinary.mjs";

/**
 * Probe a node of the api.
 * @param {string} folder - `ns` or `ctl`.
 * @param {string} key - The member.
 * @returns {Record<string, *>|string} The answers, or the code of what reaching the node threw.
 */
export async function look(folder, key) {
	let node;
	try {
		node = self[folder][key];
		await node;
	} catch (error) {
		return `ERR ${error?.code ?? error?.name ?? "threw"}`;
	}
	return probe(node);
}

/**
 * Assign `w` on a node of the api through `self`.
 * @param {string} folder - `ns` or `ctl`.
 * @param {string} key - The member.
 * @param {*} value - The value.
 * @returns {*} What `w` reads after, or the code of what threw.
 */
export async function write(folder, key, value) {
	try {
		const node = self[folder][key];
		await node;
		node.w = value;
		return node.w ?? "none";
	} catch (error) {
		return `ERR ${error?.code ?? error?.name ?? "threw"}`;
	}
}

/**
 * Read `w` of a node of the api through `self`.
 * @param {string} folder - `ns` or `ctl`.
 * @param {string} key - The member.
 * @returns {*} The value, or the code of what threw.
 */
export async function readW(folder, key) {
	try {
		const node = self[folder][key];
		await node;
		return node.w ?? "none";
	} catch (error) {
		return `ERR ${error?.code ?? error?.name ?? "threw"}`;
	}
}

/**
 * Make one allowed change to a node of the api through `self`.
 * @param {string} folder - `ns` or `ctl`.
 * @param {string} key - The member.
 * @param {string} op - `newMember`, `replace`, `nested`, `push`, `remove`, `define` or `freeze`.
 * @returns {*} What it answered, or the code of what it threw.
 */
export async function mutate(folder, key, op) {
	try {
		const node = self[folder][key];
		await node;
		switch (op) {
			case "newMember":
				node.added = "A";
				return node.added;
			case "replace":
				node.token = "R";
				return node.token;
			case "nested":
				node.nest.deep.leaf = "N";
				return node.nest.deep.leaf;
			case "push":
				node.push("c");
				return node.length;
			case "remove":
				delete node.token;
				return "token" in node;
			case "define":
				Object.defineProperty(node, "defined", { value: "D", configurable: true, enumerable: true });
				return node.defined;
			case "freeze":
				Object.freeze(node);
				return Object.isFrozen(node);
			default:
				return "unknown";
		}
	} catch (error) {
		return `ERR ${error?.code ?? error?.name ?? "threw"}`;
	}
}

/**
 * Call `who` and `reads` of a node of the api, as this module.
 * @param {string} folder - `ns` or `ctl`.
 * @param {string} key - The member.
 * @returns {Promise<{who: *, reads: string}>} The answers.
 */
export async function invokeAll(folder, key) {
	try {
		const node = self[folder][key];
		await node;
		const reads = await node.reads();
		return { who: await node.who(), reads: `a=${reads.a} b=${reads.b}` };
	} catch (error) {
		return { who: `ERR ${error?.code ?? error?.name ?? "threw"}`, reads: "n/a" };
	}
}

/** Uses the helper files the shapes are written in, as a module of a real project does. */
export const used = () => [touchLifted(), touchOrdinary()];

/**
 * Whether two reads of a node through `self` give the same node.
 * @param {string} folder - `ns` or `ctl`.
 * @param {string} key - The member.
 * @returns {Promise<boolean|string>} Whether they do, or the code of what threw.
 */
export async function same(folder, key) {
	try {
		const first = self[folder][key];
		await first;
		return first === self[folder][key];
	} catch (error) {
		return `ERR ${error?.code ?? error?.name ?? "threw"}`;
	}
}
