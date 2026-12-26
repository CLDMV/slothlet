/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_root_nonenumerable_read/reader.mjs
 *	@Date: 2026-12-17T21:49:45-08:00 (1797572985)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T14:00:24-08:00 (1797631224)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * Read a member of the api root by name.
 * @param {string} name - The member's key.
 * @returns {*} What the read answered, or `"threw:<code>"` when it was refused.
 * @example
 * api.reader.read("plain"); // "PLAIN"
 */
export function read(name) {
	try {
		return self[name];
	} catch (error) {
		return `threw:${error?.code ?? error?.name}`;
	}
}

/**
 * List the api root's keys.
 * @returns {string[]|string} The keys sorted, or `"threw:<code>"` when the listing was refused.
 * @example
 * api.reader.keys(); // ["plain"]
 */
export function keys() {
	try {
		return Object.keys(self).sort();
	} catch (error) {
		return `threw:${error?.code ?? error?.name}`;
	}
}

/**
 * Read a member of a node below the api root by path and name.
 * @param {string} node - The node's key on the api root.
 * @param {string} name - The member's key on the node.
 * @returns {*} What the read answered, or `"threw:<code>"` when it was refused.
 * @example
 * api.reader.readPath("nested", "leaf"); // the leaf function
 */
export function readPath(node, name) {
	try {
		return self[node][name];
	} catch (error) {
		return `threw:${error?.code ?? error?.name}`;
	}
}

/**
 * Read the symbol-keyed data member of the api root (`Symbol.for("hs")`).
 * @returns {*} What the read answered, or `"threw:<code>"` when it was refused.
 * @example
 * api.reader.readSymbol(); // "S"
 */
export function readSymbol() {
	try {
		return self[Symbol.for("hs")];
	} catch (error) {
		return `threw:${error?.code ?? error?.name}`;
	}
}

/**
 * Read the symbol-keyed accessor member of the api root (`Symbol.for("ha")`).
 * @returns {*} What the read answered, or `"threw:<code>"` when it was refused.
 * @example
 * api.reader.readSymbolAccessor(); // "S"
 */
export function readSymbolAccessor() {
	try {
		return self[Symbol.for("ha")];
	} catch (error) {
		return `threw:${error?.code ?? error?.name}`;
	}
}

/**
 * Describe a member of the api root by name, without handing its halves out of the module.
 * @param {string} name - The member's key.
 * @returns {object|"none"|"threw:<code>"} Whether the description holds a `get` and a `set`, and its enumerability;
 *   `"none"` when the root describes no member by that name.
 * @example
 * api.reader.descriptorOf("hiddenAcc"); // { hasGet: true, hasSet: false, enumerable: false }
 */
export function descriptorOf(name) {
	try {
		const described = Object.getOwnPropertyDescriptor(self, name);
		return described === undefined
			? "none"
			: {
					hasGet: typeof described.get === "function",
					hasSet: typeof described.set === "function",
					enumerable: Boolean(described.enumerable)
				};
	} catch (error) {
		return `threw:${error?.code ?? error?.name}`;
	}
}

/**
 * Describe the symbol-keyed accessor member of the api root (`Symbol.for("ha")`).
 * @returns {object|"none"|"threw:<code>"} Whether the description holds a `get`.
 * @example
 * api.reader.symbolAccessorDescriptor(); // { hasGet: true }
 */
export function symbolAccessorDescriptor() {
	try {
		const described = Object.getOwnPropertyDescriptor(self, Symbol.for("ha"));
		return described === undefined ? "none" : { hasGet: typeof described.get === "function" };
	} catch (error) {
		return `threw:${error?.code ?? error?.name}`;
	}
}

/**
 * Run the getter a member's description holds, as a reader that kept it would.
 * @param {string} name - The member's key.
 * @returns {*} What the getter answered, or `"threw:<code>"` when running it was refused.
 * @example
 * api.reader.callGetter("hiddenAcc"); // "threw:PERMISSION_DENIED"
 */
export function callGetter(name) {
	try {
		const described = Object.getOwnPropertyDescriptor(self, name);
		return typeof described?.get === "function" ? described.get.call(self) : "no-get";
	} catch (error) {
		return `threw:${error?.code ?? error?.name}`;
	}
}

/**
 * Run the setter a member's description holds, as a reader that kept it would.
 * @param {string} name - The member's key.
 * @param {*} value - The value to write.
 * @returns {string} `"set"` when the setter ran, or `"threw:<code>"` when running it was refused.
 * @example
 * api.reader.callSetter("gatedAcc", "V"); // "threw:PERMISSION_DENIED"
 */
export function callSetter(name, value) {
	try {
		const described = Object.getOwnPropertyDescriptor(self, name);
		if (typeof described?.set !== "function") return "no-set";
		described.set.call(self, value);
		return "set";
	} catch (error) {
		return `threw:${error?.code ?? error?.name}`;
	}
}

/**
 * Run the getter the symbol-keyed accessor's description holds (`Symbol.for("ha")`).
 * @returns {*} What the getter answered, or `"threw:<code>"` when running it was refused.
 * @example
 * api.reader.callSymbolGetter(); // "threw:PERMISSION_DENIED"
 */
export function callSymbolGetter() {
	try {
		const described = Object.getOwnPropertyDescriptor(self, Symbol.for("ha"));
		return typeof described?.get === "function" ? described.get.call(self) : "no-get";
	} catch (error) {
		return `threw:${error?.code ?? error?.name}`;
	}
}

/**
 * List the api root's own keys, as `Reflect.ownKeys` does: the non-enumerable ones included, the symbol ones as
 * their `String` form.
 * @returns {string[]|string} The keys sorted, or `"threw:<code>"` when the listing was refused.
 * @example
 * api.reader.ownKeysOf(); // ["Symbol(hs)", "reader", …]
 */
export function ownKeysOf() {
	try {
		return Reflect.ownKeys(self)
			.map((key) => String(key))
			.sort();
	} catch (error) {
		return `threw:${error?.code ?? error?.name}`;
	}
}

/**
 * Read a protocol symbol of the api root (`Symbol[name]`), which the language itself calls.
 * @param {string} name - The symbol's name on `Symbol`.
 * @returns {*} What the read answered, or `"threw:<code>"` when it was refused.
 * @example
 * api.reader.protocolRead("toPrimitive"); // "none" when the root holds none
 */
export function protocolRead(name) {
	try {
		return self[Symbol[name]] ?? "none";
	} catch (error) {
		return `threw:${error?.code ?? error?.name}`;
	}
}

/**
 * Read a member of the api root inside a run this module opens.
 * @param {string} name - The member's key.
 * @returns {Promise<*>} What the read answered, or `"threw:<code>"` when it was refused.
 * @example
 * await api.reader.runRead("hidden"); // "S"
 */
export async function runRead(name) {
	try {
		return await self.slothlet.context.run({}, () => self[name]);
	} catch (error) {
		return `threw:${error?.code ?? error?.name}`;
	}
}

/**
 * Read a member of the api root through the view of a run this module opens (`run.self`).
 * @param {string} name - The member's key.
 * @returns {Promise<*>} What the read answered, or `"threw:<code>"` when it was refused.
 * @example
 * await api.reader.runSelfRead("hidden"); // "S"
 */
export async function runSelfRead(name) {
	try {
		return await self.slothlet.context.run.self({}, (view) => view[name]);
	} catch (error) {
		return `threw:${error?.code ?? error?.name}`;
	}
}

/**
 * Read a member of the api root and describe what came back by its kind.
 * @param {string} name - The member's key.
 * @returns {string} `"object"`, `"function"` or the primitive's `typeof`, or `"threw:<code>"` when refused.
 * @example
 * api.reader.readKind("nodeAcc"); // "object"
 */
export function readKind(name) {
	try {
		return typeof self[name];
	} catch (error) {
		return `threw:${error?.code ?? error?.name}`;
	}
}
