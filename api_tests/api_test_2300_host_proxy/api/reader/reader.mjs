/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2300_host_proxy/api/reader/reader.mjs
 *	@Date: 2026-12-27T05:40:46+00:00 (1798350046)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-26T22:20:14-08:00 (1798352414)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The module the rules name as the caller: it reads, calls, writes, describes, lists and serializes the nodes the
 * rows hold, and reads them again inside a run it opens. Every answer is the value or the refusal's code, so the
 * rows hold answers as data.
 * @module api_test_2300_host_proxy.api.reader.reader
 */
import { inspect } from "node:util";
import { self } from "@cldmv/slothlet/runtime";

/**
 * The node at `segments`, awaited member by member.
 * @param {Array<string>} segments - The node's path.
 * @returns {Promise<*>} The node.
 */
async function at(segments) {
	let node = self;
	for (const segment of segments) node = await node[segment];
	return node;
}

/**
 * What a refusal answers: its code, or its constructor's name when it carries none.
 * @param {Error} error - The error caught.
 * @returns {string} The code.
 */
const refused = (error) => error?.code ?? error?.constructor?.name ?? "unknown";

/**
 * Walk `path` beneath the node at `segments` and read it.
 * @param {Array<string>} segments - The node's path.
 * @param {Array<string>} path - The members beneath it.
 * @returns {Promise<*>} The value, or the refusal's code.
 */
export async function readAt(segments, ...path) {
	try {
		let node = await at(segments);
		for (const key of path) node = await node[key];
		return node;
	} catch (error) {
		return refused(error);
	}
}

/**
 * The type of what stands at `path` beneath the node at `segments`.
 * @param {Array<string>} segments - The node's path.
 * @param {Array<string>} path - The members beneath it.
 * @returns {Promise<string>} The type, or the refusal's code.
 */
export async function typeAt(segments, ...path) {
	try {
		let node = await at(segments);
		for (const key of path) node = await node[key];
		return typeof node;
	} catch (error) {
		return refused(error);
	}
}

/**
 * Call the function at `path` beneath the node at `segments`, with the node at the previous segment as receiver.
 * @param {Array<string>} segments - The node's path.
 * @param {Array<string>} path - The members beneath it, ending at the function.
 * @returns {Promise<*>} What the call answers, or the refusal's code.
 */
export async function callAt(segments, ...path) {
	try {
		let node = await at(segments);
		for (let i = 0; i < path.length - 1; i++) node = await node[path[i]];
		return await node[path[path.length - 1]]();
	} catch (error) {
		return refused(error);
	}
}

/**
 * Write `value` at `path` beneath the node at `segments`.
 * @param {Array<string>} segments - The node's path.
 * @param {*} value - The value to write.
 * @param {Array<string>} path - The members beneath it, ending at the member written.
 * @returns {Promise<string>} "written", or the refusal's code.
 */
export async function writeAt(segments, value, ...path) {
	try {
		let node = await at(segments);
		for (let i = 0; i < path.length - 1; i++) node = await node[path[i]];
		node[path[path.length - 1]] = value;
		return "written";
	} catch (error) {
		return refused(error);
	}
}

/**
 * List the keys of the node at `segments`, or of one at `path` beneath it.
 * @param {Array<string>} segments - The node's path.
 * @param {Array<string>} path - The members beneath it, ending at the node listed.
 * @returns {Promise<Array<string>|string>} The keys, or the refusal's code.
 */
export async function keysAt(segments, ...path) {
	try {
		let node = await at(segments);
		for (const key of path) node = await node[key];
		return Object.keys(node);
	} catch (error) {
		return refused(error);
	}
}

/**
 * Describe the member `member` of the node at `segments`, and walk into its value one member deep.
 * @param {Array<string>} segments - The node's path.
 * @param {string} member - The member described.
 * @param {string} [into] - The member of the value to read.
 * @returns {Promise<*>} "none" for no descriptor, the value held into, "described" when none asked, or the refusal's code.
 */
export async function describeAt(segments, member, into) {
	try {
		const node = await at(segments);
		const described = Object.getOwnPropertyDescriptor(node, member);
		if (described === undefined) return "none";
		return into === undefined ? "described" : described.value[into];
	} catch (error) {
		return refused(error);
	}
}

/**
 * Serialize and inspect the node at `segments`, as a module that prints it does.
 * @param {Array<string>} segments - The node's path.
 * @returns {Promise<object>} The JSON text and the inspection, or the refusal's code for either.
 */
export async function serializedAt(segments) {
	const route = async (answer) => {
		try {
			return await answer();
		} catch (error) {
			return refused(error);
		}
	};
	return {
		json: await route(async () => JSON.stringify(await at(segments))),
		inspect: await route(async () => inspect(await at(segments)))
	};
}

/**
 * Read the member at `path` beneath the node at `segments` inside a run this module opens.
 * @param {"full"|"partial"} isolation - The run's isolation.
 * @param {Array<string>} segments - The node's path.
 * @param {Array<string>} path - The members beneath it.
 * @returns {Promise<*>} What the read answered inside the run, or the refusal's code.
 */
export async function readInRun(isolation, segments, ...path) {
	return self.slothlet.context.scope({ context: {}, isolation, fn: () => readAt(segments, ...path) });
}
