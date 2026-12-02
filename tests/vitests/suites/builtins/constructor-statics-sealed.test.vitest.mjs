/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/builtins/constructor-statics-sealed.test.vitest.mjs
 *	@Date: 2026-12-01T14:00:00-08:00 (1796162400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T14:00:00-08:00 (1796162400)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A swapped constructor sealed while an instance is up is sealed, not frozen: while up, after the last
 * shutdown and in the next cycle, as in plain JS.
 *
 * @description
 * A seal can't be undone, so this file seals `Date` and `Uint8Array` once and runs alone. The plain twin is the same
 * constructor of a fresh `vm` realm, sealed the same way with no slothlet: `Object.isSealed(C)` is true and
 * `Object.isFrozen(C)` false, a strict assignment to a writable static works, `Reflect.set` answers `true`, an addition
 * and a delete are refused. The probe puts each static back after assigning it.
 * @module tests/vitests/suites/builtins/constructor-statics-sealed
 */

import path from "node:path";
import vm from "node:vm";
import { describe, it, expect } from "vitest";
import slothlet from "@cldmv/slothlet";
import { TEST_DIRS } from "../../setup/vitest-helper.mjs";

const FIXTURE = path.join(TEST_DIRS.API_TEST, "..", "api_test_builtin_brand_enroll");
const REGISTRY = Symbol.for("cldmv.slothlet.builtins");

/** Each constructor, with a writable static of its own the probe writes. */
const CASES = [
	{ name: "Date", key: "now" },
	{ name: "Uint8Array", key: typeof globalThis.Uint8Array.fromHex === "function" ? "fromHex" : "BYTES_PER_ELEMENT" }
];
const NATIVES = Object.fromEntries(CASES.map(({ name }) => [name, globalThis[name]]));

/**
 * What a sealed constructor answers.
 * @param {Function} C - The constructor.
 * @param {string} key - A static of its own.
 * @returns {object} The answers.
 */
function probe(C, key) {
	const before = C[key];
	const replacement = () => null;
	let assign;
	try {
		C[key] = replacement;
		assign = C[key] === replacement ? "assigned" : "ignored";
	} catch (error) {
		assign = error.name;
	}
	const set = Reflect.set(C, key, before);
	return {
		sealed: Object.isSealed(C),
		frozen: Object.isFrozen(C),
		extensible: Object.isExtensible(C),
		assign,
		set,
		kept: C[key] === before,
		descriptor: (({ writable, enumerable, configurable }) => ({ writable, enumerable, configurable }))(
			Object.getOwnPropertyDescriptor(C, key)
		),
		added: Reflect.set(C, "added", 1),
		deleted: Reflect.deleteProperty(C, key)
	};
}

/** The plain answers: another realm's constructors, sealed with no slothlet. */
const PLAIN = (() => {
	const realm = vm.createContext({});
	return Object.fromEntries(
		CASES.map(({ name, key }) => {
			const C = vm.runInContext(name, realm);
			Object.seal(C);
			return [name, probe(C, key)];
		})
	);
})();

describe("builtins > a swapped constructor sealed while an instance is up", () => {
	it("is sealed, not frozen, while up, after the last shutdown and in the next cycle, as in plain JS", async () => {
		const api = await slothlet({ base: path.join(FIXTURE, "base"), silent: true });
		try {
			for (const { name, key } of CASES) {
				expect(globalThis[REGISTRY].isWrapper(globalThis[name]), name).toBe(true);
				Object.seal(globalThis[name]);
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
