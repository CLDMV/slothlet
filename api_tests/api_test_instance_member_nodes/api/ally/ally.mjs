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

/**
 * Assign a member onto the node, as the module that owns it does.
 * @param {Array<string>} segments - The node's path.
 * @param {string} name - The member's name.
 * @param {*} value - The value.
 * @returns {Promise<string>} `ok`, or the error's name.
 */
export async function assignAt(segments, name, value) {
	try {
		(await at(segments))[name] = value;
		return "ok";
	} catch (error) {
		return error.constructor.name;
	}
}

/**
 * Define a property on the node with `Object.defineProperty`.
 * @param {Array<string>} segments - The node's path.
 * @param {string} name - The property's name.
 * @param {PropertyDescriptor} descriptor - The descriptor.
 * @returns {Promise<string>} `ok`, or the error's name.
 */
export async function defineAt(segments, name, descriptor) {
	try {
		Object.defineProperty(await at(segments), name, descriptor);
		return "ok";
	} catch (error) {
		return error.constructor.name;
	}
}

/**
 * Mount a folder at an api path, as the module that owns the tree does.
 * @param {string} path - The api path.
 * @param {string} folder - The folder.
 * @returns {Promise<string>} `ok`, or the error's name.
 */
export async function mountAt(path, folder) {
	try {
		await self.slothlet.api.add(path, folder);
		return "ok";
	} catch (error) {
		return error.constructor.name;
	}
}
