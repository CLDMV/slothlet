/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_write_checks/guest/act.mjs
 *	@Date: 2026-12-12T15:46:05-08:00 (1797119165)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T15:46:05-08:00 (1797119165)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Writes a member of an object, or replaces the object, as this module, in the flow it is called in.
 * @module api_tests/api_test_write_checks/guest/act
 */

import { self } from "@cldmv/slothlet/runtime";

const FULL = { writable: true, enumerable: true, configurable: true };

const ROUTES = {
	assign: (holder, key) => {
		holder[key] = 5;
	},
	reflect: (holder, key) => {
		if (!Reflect.set(holder, key, 5)) throw new Error("refused");
	},
	define: (holder, key) => {
		Object.defineProperty(holder, key, { value: 5, ...FULL });
	},
	delete: (holder, key) => {
		if (!delete holder[key]) throw new Error("refused");
	},
	reflectDelete: (holder, key) => {
		if (!Reflect.deleteProperty(holder, key)) throw new Error("refused");
	}
};

const at = (path) => path.reduce((holder, key) => holder[key], self);

/**
 * What the object at `path` holds now, read back as this module.
 * @param {string[]} path - Path of the object below `self`.
 * @returns {object|string} The members watched (each one "unreadable" when reading it is refused), "gone" when the object is no longer there.
 */
function look(path) {
	let object;
	try {
		object = at(path);
	} catch (error) {
		return error?.code === "PERMISSION_DENIED" ? "unreadable" : "gone";
	}
	if (object === undefined || object === null) return "gone";
	const read = (key) => {
		try {
			return object[key];
		} catch {
			return "unreadable";
		}
	};
	return { replaced: "z" in object, hasD: "d" in object, hasFresh: "fresh" in object, d: read("d"), store: read("store"), sx: "sx" in object, so: "so" in object };
}

/**
 * Write one thing through `self` as this module, and say what came of it.
 *
 * The route names the write: `assign`, `reflect`, `define`, `delete` or `reflectDelete` of the member `key` of the object at
 * `path`; `replace`, `defineParent` or `deleteParent` of the object at `path` itself; `replaceGrand`, `defineGrand` or
 * `deleteGrand` of what holds that object.
 * @param {string[]} path - Path of the holder (member routes) or of the object (the others) below `self`.
 * @param {string} key - The member, for the member routes.
 * @param {string} route - The route.
 * @returns {string} JSON of the error code (or "ok") and what the object at `path` holds afterwards.
 */
export function act(path, key, route) {
	let code = "ok";
	try {
		if (ROUTES[route]) ROUTES[route](at(path), key);
		else {
			const grand = route.endsWith("Grand");
			const holder = at(path.slice(0, grand ? -2 : -1));
			const name = path.at(grand ? -2 : -1);
			if (route.startsWith("replace")) holder[name] = { z: 1 };
			else if (route.startsWith("define")) Object.defineProperty(holder, name, { value: { z: 1 }, ...FULL });
			else delete holder[name];
		}
	} catch (error) {
		code = error?.code ?? error?.message;
	}
	return JSON.stringify({ code, after: look(path) });
}

/**
 * The same, in a run this module opens itself.
 * @param {string[]} path - Path of the holder or of the object.
 * @param {string} key - The member.
 * @param {string} route - The route.
 * @returns {Promise<string>} What `act` answers inside the run.
 */
export async function inRun(path, key, route) {
	return self.slothlet.context.run.self({}, () => act(path, key, route));
}
