/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_result_members/reader/reader.mjs
 *	@Date: 2026-12-25T23:27:51-08:00 (1798270071)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:39:21-08:00 (1798825161)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";
import util from "node:util";

const at = (path) => (path === "" ? self : path.split(".").reduce((value, key) => value[key], self));
const outcome = (read) => {
	try {
		return read();
	} catch (error) {
		return error?.code ?? error?.name;
	}
};
const INTERNALS = ["____slothlet", "____slothletInternal"];

/**
 * Every value reachable from what a node serializes to that is one of the framework's own: own keys, prototypes,
 * descriptors, `Map` and `Set` entries, and what a nested `toJSON` answers.
 * @param {string} path - The node.
 * @returns {{seen: number, own: string[]}} How many values were looked at, and where a framework value was met.
 */
export function reach(path) {
	const node = at(path);
	const queue = [[typeof node.toJSON === "function" ? node.toJSON() : node, "$"]];
	const met = new Set();
	const own = [];
	const push = (read, name) => {
		try {
			queue.push([read(), name]);
		} catch {
			// a member the reader is refused leads nowhere
		}
	};
	while (queue.length !== 0 && met.size < 250) {
		const [value, name] = queue.shift();
		if (value === null || typeof value !== "object" || met.has(value)) continue;
		met.add(value);
		if (INTERNALS.some((key) => outcome(() => value[key]) !== undefined)) {
			own.push(name);
			continue;
		}
		push(() => Object.getPrototypeOf(value), `${name}<prototype>`);
		for (const key of outcome(() => Reflect.ownKeys(value)) ?? []) {
			push(() => value[key], `${name}.${String(key)}`);
			push(() => Object.getOwnPropertyDescriptor(value, key)?.value, `${name}.${String(key)}<described>`);
		}
		if (typeof value.entries === "function") push(() => [...value.entries()], `${name}<entries>`);
		if (typeof value.get === "function") push(() => value.get("m"), `${name}<get>`);
		if (typeof value.toJSON === "function") push(() => value.toJSON(""), `${name}<toJSON>`);
	}
	return { seen: met.size, own };
}
export const json = (path) => outcome(() => JSON.stringify(at(path)));
export const pick = (key) => outcome(() => JSON.stringify(JSON.parse(JSON.stringify(self)).owner[key]));
export const write = (path, key, value) => outcome(() => ((at(path)[key] = value), "written"));
export const isList = (path, key) => outcome(() => Array.isArray(at(path).toJSON()[key]));
export const print = (path) => util.inspect(at(path).toJSON());
export const printed = (value) => util.inspect(value);
export const keys = (path) => outcome(() => Object.keys(at(path)));
export const cloned = (path) => outcome(() => structuredClone(at(path).toJSON()).list.length);
export const frozen = (path) =>
	outcome(() => {
		const value = Object.freeze(at(path).toJSON());
		return [Object.isFrozen(value), JSON.stringify(value), outcome(() => (value.a = 9))];
	});
export const sealed = (path) => outcome(() => Object.isSealed(Object.seal(at(path).toJSON())));
export const redefined = (path) => outcome(() => Object.defineProperty(at(path).toJSON(), "a", { value: 2 }).a);
export const through = () => [
	outcome(() => self.circle.loop[2].up[0]),
	outcome(() => self.circle.loop[2].toJSON().up[0]),
	outcome(() => self.circle.loop[2].toJSON().up[1])
];
export const settled = async (path) => await at(path).toJSON().prom;
export const viewed = (path) => {
	const view = () => at(path).toJSON();
	return { read: outcome(() => view().g), keys: outcome(() => Object.keys(view())), json: outcome(() => JSON.stringify(view())) };
};
