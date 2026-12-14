/**
 * A module the rules never name: it reads nodes as the denied module does, so the two can be compared.
 * @module api_test_instance_member_nodes.api.ally.ally
 */
import { inspect } from "node:util";
import { self } from "@cldmv/slothlet/runtime";

/**
 * The node at `segments`, awaited.
 * @param {Array<string>} segments - The node's path.
 * @returns {Promise<*>} The node.
 */
async function at(segments) {
	let node = self;
	for (const segment of segments) node = await node[segment];
	return node;
}

/**
 * Serialize the node to JSON.
 * @param {Array<string>} segments - The node's path.
 * @returns {Promise<*>} The JSON text, or the error's name.
 */
export async function jsonAt(segments) {
	try {
		return JSON.stringify(await at(segments));
	} catch (error) {
		return error.constructor.name;
	}
}

/**
 * Inspect the node.
 * @param {Array<string>} segments - The node's path.
 * @returns {Promise<string>} The inspection, or the error's name.
 */
export async function inspectAt(segments) {
	try {
		return inspect(await at(segments));
	} catch (error) {
		return error.constructor.name;
	}
}

/**
 * The keys of the node, or of one of its members.
 * @param {Array<string>} segments - The node's path.
 * @param {string} [member] - The member to list instead.
 * @returns {Promise<Array<string>|string>} The keys, or the error's name.
 */
export async function keysAt(segments, member) {
	try {
		const node = await at(segments);
		return Object.keys(member === undefined ? node : node[member]);
	} catch (error) {
		return error.constructor.name;
	}
}
