/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/setup/members-reader/reader/reader.mjs
 *	@Date: 2026-12-12T05:00:00-08:00 (1797080400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T05:00:00-08:00 (1797080400)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module the walk of every fixture hands nodes to: it makes one operation on a node it was given, as a module,
 * and answers "ok" with what it got, or the code of what it threw.
 * @module tests/vitests/setup/members-reader/reader
 */

const attempt = (action) => {
	try {
		return { ok: action() };
	} catch (error) {
		return { error: String(error?.code ?? error?.name ?? "threw") };
	}
};

/**
 * Make one operation on a node.
 * @param {object|Function} node - The node.
 * @param {string} key - A member of it (read from its listing by the host).
 * @param {string} op - `read`, `call`, `write`, `define`, `delete`, `descriptor`, `descriptorAccessors`, `in` or `keys`.
 * @returns {{ok: *}|{error: string}} The answer.
 */
export function run(node, key, op) {
	switch (op) {
		case "read":
			return attempt(() =>
				typeof node[key] === "function" || (typeof node[key] === "object" && node[key] !== null) ? "member" : node[key]
			);
		case "call":
			return attempt(() => {
				const fn = node[key];
				if (typeof fn !== "function") return "notfn";
				const out = fn.call(node);
				if (out && typeof out.then === "function") out.then(undefined, () => {});
				return "called";
			});
		case "write":
			return attempt(() => ((node.__walkWrite = 1), "wrote"));
		case "define":
			return attempt(() => (Object.defineProperty(node, "__walkDefine", { value: 1, configurable: true, enumerable: true }), "defined"));
		case "delete":
			return attempt(() => (delete node[key], "deleted"));
		case "descriptor":
			return attempt(() => {
				const d = Object.getOwnPropertyDescriptor(node, key);
				return d === undefined ? "none" : "value" in d ? "data" : "accessor";
			});
		case "descriptorAccessors":
			return attempt(() => {
				const d = Object.getOwnPropertyDescriptor(node, key);
				if (d === undefined || "value" in d) return "none";
				const out = [];
				if (typeof d.get === "function") out.push(attempt(() => (d.get.call(node), "get")).error ?? "get");
				if (typeof d.set === "function") out.push(attempt(() => (d.set.call(node, 1), "set")).error ?? "set");
				return out.join(",");
			});
		case "in":
			return attempt(() => key in node);
		case "keys":
			return attempt(() => Object.keys(node).includes(key));
		default:
			return { error: "unknown op" };
	}
}
