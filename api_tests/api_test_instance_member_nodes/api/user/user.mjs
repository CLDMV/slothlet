/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_instance_member_nodes/api/user/user.mjs
 *	@Date: 2026-12-12T22:35:16-08:00 (1797143716)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-24T05:10:25-08:00 (1798117825)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The module that reads, describes, lists, calls and writes through a layout's node, so the rules' caller
 * (`user.**`) matches it. Every function takes the node as the segments of its path and reaches it through
 * `self` member by member.
 * @module api_test_instance_member_nodes.api.user.user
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
 * Read one member of the node, or index it.
 * @param {Array<string>} segments - The node's path.
 * @param {string} member - The member.
 * @param {string} [key] - A key of the member (an index or a `Map` key).
 * @returns {Promise<*>} What the read answers, or the error's name.
 */
export async function readAt(segments, member, key) {
	try {
		const node = await at(segments);
		if (key === undefined) return await node[member];
		return await node[member][key];
	} catch (error) {
		return error.constructor.name;
	}
}

/**
 * Call a function the caller already holds, with the node as its receiver, as a held call does, and say what the
 * call answers or was refused with.
 * @param {Function} f - The function the caller holds.
 * @param {*} node - The node the call runs with.
 * @returns {Promise<{answer: *} | {refused: string}>} What the call answers, or the code it was refused with.
 */
export async function heldCall(f, node) {
	try {
		return { answer: await f.call(node) };
	} catch (error) {
		return { refused: error.code ?? error.constructor.name };
	}
}

/**
 * Call a member of the node, or a function it holds.
 * @param {Array<string>} segments - The node's path.
 * @param {string} member - The member.
 * @param {string} [inner] - A function held on the member to call instead.
 * @returns {Promise<*>} What the call answers, or the error's name.
 */
export async function callAt(segments, member, inner) {
	try {
		const node = await at(segments);
		const target = node[member];
		return inner === undefined ? (typeof target === "function" ? await target.call(node) : target) : await target[inner]();
	} catch (error) {
		return error.constructor.name;
	}
}

/**
 * Describe a member of the node.
 * @param {Array<string>} segments - The node's path.
 * @param {string} member - The member.
 * @returns {Promise<*>} The descriptor's shape, or the error's name.
 */
export async function describeAt(segments, member) {
	try {
		const node = await at(segments);
		const described = Object.getOwnPropertyDescriptor(node, member);
		return described === undefined
			? "none"
			: [
					"value" in described ? typeof described.value : "accessor",
					described.writable === true,
					described.enumerable === true,
					described.configurable === true
				];
	} catch (error) {
		return error.constructor.name;
	}
}

/**
 * The value a description of a member carries, by each route that gives a description: a data descriptor's value is
 * what a read of the member answers.
 * @param {Array<string>} segments - The node's path.
 * @param {string} member - The member.
 * @returns {Promise<object>} What each route answered: the value the description holds, "none" for no description, or
 *   the error's name.
 */
export async function describedValueAt(segments, member) {
	const held = (descriptor) => (descriptor === undefined ? "none" : "value" in descriptor ? descriptor.value : "accessor");
	const route = async (describe) => {
		try {
			return held(await describe(await at(segments)));
		} catch (error) {
			return error.constructor.name;
		}
	};
	return {
		object: await route((node) => Object.getOwnPropertyDescriptor(node, member)),
		reflect: await route((node) => Reflect.getOwnPropertyDescriptor(node, member)),
		all: await route((node) => Object.getOwnPropertyDescriptors(node)[member])
	};
}

const SYMBOL = Symbol.for("slothlet.test.instance-member-nodes.key");

/**
 * Read the symbol-keyed member of the node, and describe it by each route that gives a description.
 * @param {Array<string>} segments - The node's path.
 * @returns {Promise<object>} The value a read answers and the value each description holds, or the error's name.
 */
export async function symbolAt(segments) {
	const held = (descriptor) => (descriptor === undefined ? "none" : "value" in descriptor ? descriptor.value : "accessor");
	const route = async (answer) => {
		try {
			return await answer(await at(segments));
		} catch (error) {
			return error.constructor.name;
		}
	};
	return {
		str: await route((node) => node.str),
		read: await route((node) => node[SYMBOL]),
		object: await route((node) => held(Object.getOwnPropertyDescriptor(node, SYMBOL))),
		reflect: await route((node) => held(Reflect.getOwnPropertyDescriptor(node, SYMBOL))),
		all: await route((node) => held(Object.getOwnPropertyDescriptors(node)[SYMBOL]))
	};
}

/**
 * The names a node answers by the routes that run a module's own Proxy `has` and `ownKeys` traps.
 * @param {Array<string>} segments - The node's path.
 * @param {string} member - The member to test with `in`.
 * @returns {Promise<object>} What each route answered, or the error's name.
 */
export async function trapsAt(segments, member) {
	const route = async (answer) => {
		try {
			return await answer(await at(segments));
		} catch (error) {
			return error.constructor.name;
		}
	};
	return {
		has: await route((node) => member in node),
		names: await route((node) => Object.getOwnPropertyNames(node)),
		reflect: await route((node) => Reflect.ownKeys(node).map(String))
	};
}

/**
 * Serialize and inspect the node, as a module that prints it does.
 * @param {Array<string>} segments - The node's path.
 * @returns {Promise<object>} The JSON text and the inspection, or the error's name.
 */
export async function serializedAt(segments) {
	const route = async (answer) => {
		try {
			return await answer(await at(segments));
		} catch (error) {
			return error.constructor.name;
		}
	};
	return {
		json: await route((node) => JSON.stringify(node)),
		inspect: await route((node) => inspect(node))
	};
}

/**
 * Convert and iterate the node as plain code does.
 * @param {Array<string>} segments - The node's path.
 * @returns {Promise<object>} The string, the number and the spread, or the error's name.
 */
export async function primitiveAt(segments) {
	const route = async (answer) => {
		try {
			return await answer(await at(segments));
		} catch (error) {
			return error.constructor.name;
		}
	};
	return {
		string: await route((node) => String(node)),
		number: await route((node) => +node),
		spread: await route((node) => [...node])
	};
}

/**
 * Serialize the node to JSON as a module that prints it does.
 * @param {Array<string>} segments - The node's path.
 * @returns {Promise<*>} The JSON text, `undefined` for a value with none, or the error's name.
 */
export async function jsonAt(segments) {
	try {
		return JSON.stringify(await at(segments));
	} catch (error) {
		return error.constructor.name;
	}
}

/**
 * Call the node's own `toJSON` by hand, as a module that prints a node does, and serialize what it answers.
 * @param {Array<string>} segments - The node's path.
 * @returns {Promise<*>} The JSON text the serializer answers, or the error's name.
 */
export async function handToJSONAt(segments) {
	try {
		const node = await at(segments);
		return JSON.stringify(node.toJSON());
	} catch (error) {
		return error.constructor.name;
	}
}

/**
 * Inspect the node as a module that prints it does.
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
 * Read a getter through an object that inherits from the node and shadows a field the getter reads.
 * @param {Array<string>} segments - The node's path.
 * @returns {Promise<*>} What the getter answers, or the error's name.
 */
export async function receiverAt(segments) {
	try {
		const child = Object.create(await at(segments));
		child.x = 2;
		return child.g;
	} catch (error) {
		return error.constructor.name;
	}
}

/**
 * List the node the plain routes do.
 * @param {Array<string>} segments - The node's path.
 * @returns {Promise<*>} The names the spread lists, sorted, or the error's name — the listing is answered
 *   only when the JSON walk of it completes, since a refusal there is a refusal of the listing.
 */
export async function listAt(segments) {
	try {
		const node = await at(segments);
		const listed = Object.keys({ ...node })
			.sort()
			.join(",");
		JSON.stringify(node);
		return { listed };
	} catch (error) {
		return error.constructor.name;
	}
}

/**
 * Write the members a full run writes, through the node.
 * @param {Array<string>} segments - The node's path.
 * @returns {Promise<*>} What each write answered, or the error's name.
 */
export async function writeAt(segments) {
	const answers = {};
	const make = async (run) => {
		try {
			return await run;
		} catch (error) {
			return error.constructor.name;
		}
	};
	answers.field = await make(
		(async () => {
			const node = await at(segments);
			(node.box = {}).s = "run";
			return node.box.s;
		})()
	);
	answers.nested = await make(
		(async () => {
			const node = await at(segments);
			node.nested.in.x = 2;
			return node.nested.in.x;
		})()
	);
	answers.element = await make(
		(async () => {
			const node = await at(segments);
			node.list[0] = 9;
			return node.list[0];
		})()
	);
	answers.push = await make(
		(async () => {
			const node = await at(segments);
			node.list.push(4);
			return node.list.length;
		})()
	);
	answers.replace = await make(
		(async () => {
			const node = await at(segments);
			node.box = { s: "replaced" };
			return node.box.s;
		})()
	);
	return answers;
}

/**
 * Call a member of the node with a foreign receiver, the three ways a call hands one over, and tell whether what the
 * member answered is the receiver itself. The receiver is made here, so only a call that ran on it can hand it back.
 * @param {Array<string>} segments - The node's path.
 * @param {string} member - The member.
 * @param {"call"|"apply"|"bind"} how - How the receiver is handed over.
 * @returns {Promise<*>} Whether the member answered with the receiver, or the error's name.
 */
export async function thisAt(segments, member, how) {
	try {
		const node = await at(segments);
		const raw = { mark: "raw" };
		const target = node[member];
		const answer = how === "call" ? target.call(raw) : how === "apply" ? target.apply(raw, []) : target.bind(raw)();
		return answer === raw;
	} catch (error) {
		return error.constructor.name;
	}
}

/**
 * Read a member of a node inside a run this module opens.
 * @param {"full"|"partial"} isolation - The run's isolation.
 * @param {Array<string>} segments - The node's path.
 * @param {string} member - The member to read.
 * @returns {Promise<*>} What the read answered, or the error's name.
 */
export async function readInRun(isolation, segments, member) {
	return self.slothlet.context.scope({ context: {}, isolation, fn: () => readAt(segments, member) });
}

/**
 * The answers of a method's built-in surface, taken as a caller the rules name reads them: the method read, its
 * `name`, a call of it bound to the node, and a call bound by `Function.prototype.bind`.
 * @param {Array<string>} segments - The node's path.
 * @returns {Promise<object>} What each answered, or the error's name.
 */
export async function methodSurfaceAt(segments) {
	const out = {};
	try {
		const node = await at(segments);
		out.bindCall = await node.m.bind(node)();
	} catch (error) {
		out.bindCall = error.constructor.name;
	}
	try {
		const node = await at(segments);
		out.name = await node.m.name;
	} catch (error) {
		out.name = error.constructor.name;
	}
	try {
		const node = await at(segments);
		out.bindCallFn = await Function.prototype.bind.call(node.m, node)();
	} catch (error) {
		out.bindCallFn = error.constructor.name;
	}
	return out;
}

/**
 * What the node's `g` getter answers beneath it, read under the rules: the getter runs and the read of what it
 * answers follows.
 * @param {Array<string>} segments - The node's path.
 * @returns {Promise<*>} What the read answered, or the error's name.
 */
export async function getterAnswerAt(segments) {
	try {
		const node = await at(segments);
		return await node.g.s;
	} catch (error) {
		return error.constructor.name;
	}
}

/**
 * The node's own listing, and what serializing it answers, taken by the caller the rules name.
 * @param {Array<string>} segments - The node's path.
 * @returns {Promise<object>} The listed names and the JSON, or the error's name.
 */
export async function listedAndJsonAt(segments) {
	try {
		const node = await at(segments);
		return {
			listed: Object.keys({ ...node })
				.sort()
				.join(","),
			json: JSON.stringify(node)
		};
	} catch (error) {
		return error.constructor.name;
	}
}
