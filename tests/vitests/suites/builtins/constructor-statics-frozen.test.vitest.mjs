/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/builtins/constructor-statics-frozen.test.vitest.mjs
 *	@Date: 2026-12-01T08:16:01-08:00 (1796141761)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T08:35:42-08:00 (1796142942)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A swapped constructor frozen while an instance is up stays frozen after the last shutdown, as in plain
 * JS, and refuses writes to its statics while frozen.
 *
 * @description
 * A freeze can't be undone, so this file freezes `Date` and `Float64Array` once and runs alone. The plain twin is the
 * same constructor of a fresh `vm` realm, frozen the same way with no slothlet: `Object.isFrozen(C)` is true, a strict
 * assignment to a static throws a `TypeError` and the static keeps its value, an addition and a delete are refused.
 * `Reflect.set` on a frozen wrapper's forwarding static is not compared: an accessor's setter can only throw, where the
 * language returns `false` (BUILTINS.md, "A constructor's statics are accessors").
 * @module tests/vitests/suites/builtins/constructor-statics-frozen
 */

import path from "node:path";
import vm from "node:vm";
import { describe, it, expect } from "vitest";
import slothlet from "@cldmv/slothlet";
import { TEST_DIRS } from "../../setup/vitest-helper.mjs";

const FIXTURE = path.join(TEST_DIRS.API_TEST, "..", "api_test_builtin_brand_enroll");
const REGISTRY = Symbol.for("cldmv.slothlet.builtins");

/** Each constructor, with a static of its own the probe writes. */
const CASES = [
	{ name: "Date", key: "now" },
	{ name: "Float64Array", key: "BYTES_PER_ELEMENT" }
];
const NATIVES = Object.fromEntries(CASES.map(({ name }) => [name, globalThis[name]]));

/**
 * What a frozen constructor answers.
 * @param {Function} C - The constructor.
 * @param {string} key - A static of its own.
 * @returns {object} The answers.
 */
function probe(C, key) {
	const before = C[key];
	let assign;
	try {
		C[key] = () => null;
		assign = "assigned";
	} catch (error) {
		assign = error.name;
	}
	return {
		frozen: Object.isFrozen(C),
		extensible: Object.isExtensible(C),
		assign,
		kept: C[key] === before,
		added: Reflect.set(C, "added", 1),
		deleted: Reflect.deleteProperty(C, key),
		defined: Reflect.defineProperty(C, key, { value: 1 })
	};
}

/** The plain answers: another realm's constructors, frozen with no slothlet. */
const PLAIN = (() => {
	const realm = vm.createContext({});
	return Object.fromEntries(
		CASES.map(({ name, key }) => {
			const C = vm.runInContext(name, realm);
			Object.freeze(C);
			return [name, probe(C, key)];
		})
	);
})();

describe("builtins > a swapped constructor frozen while an instance is up", () => {
	it("is frozen while up, after the last shutdown and in the next cycle, as in plain JS", async () => {
		const api = await slothlet({ base: path.join(FIXTURE, "base"), silent: true });
		try {
			for (const { name, key } of CASES) {
				expect(globalThis[REGISTRY].isWrapper(globalThis[name]), name).toBe(true);
				Object.freeze(globalThis[name]);
				expect(probe(globalThis[name], key), name).toEqual(PLAIN[name]);
			}
		} finally {
			await api.shutdown();
		}
		for (const { name, key } of CASES) {
			expect(globalThis[name], name).toBe(NATIVES[name]);
			expect(probe(NATIVES[name], key), `${name} after the shutdown`).toEqual(PLAIN[name]);
		}

		const second = await slothlet({ base: path.join(FIXTURE, "base"), silent: true });
		try {
			for (const { name, key } of CASES) expect(probe(globalThis[name], key), `${name} next cycle`).toEqual(PLAIN[name]);
		} finally {
			await second.shutdown();
		}
	});
});
