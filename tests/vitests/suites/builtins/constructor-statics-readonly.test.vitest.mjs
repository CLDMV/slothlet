/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/builtins/constructor-statics-readonly.test.vitest.mjs
 *	@Date: 2026-12-01T08:15:39-08:00 (1796141739)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T15:20:49-08:00 (1796167249)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A swapped constructor's read-only statics keep the language's attributes: `BYTES_PER_ELEMENT` stays a
 * non-writable, non-configurable data property, a strict assignment throws, a delete is refused, in every cycle.
 *
 * @description
 * The plain answers are taken from the natives before any instance loads: each typed array's `BYTES_PER_ELEMENT`
 * descriptor, the error a strict assignment throws (this file is a module, so it runs strict), and what
 * `Reflect.deleteProperty` and `Reflect.set` return. A writable static the native made read-only before an instance
 * loads must refuse a strict assignment through the wrapper the way it does on the native.
 * @module tests/vitests/suites/builtins/constructor-statics-readonly
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { TEST_DIRS } from "../../setup/vitest-helper.mjs";

const FIXTURE = path.join(TEST_DIRS.API_TEST, "..", "api_test_builtin_brand_enroll");
const REGISTRY = Symbol.for("cldmv.slothlet.builtins");

const TYPED = [
	"Int8Array",
	"Uint8Array",
	"Uint8ClampedArray",
	"Int16Array",
	"Uint16Array",
	"Int32Array",
	"Uint32Array",
	"Float32Array",
	"Float64Array",
	"BigInt64Array",
	"BigUint64Array",
	...(typeof globalThis.Float16Array === "function" ? ["Float16Array"] : [])
];

/**
 * What a constructor answers about its `BYTES_PER_ELEMENT`.
 * @param {Function} C - The constructor.
 * @returns {object} The answers.
 */
function probe(C) {
	let assign;
	try {
		C.BYTES_PER_ELEMENT = 9;
		assign = "assigned";
	} catch (error) {
		assign = error.constructor.name;
	}
	return {
		descriptor: Object.getOwnPropertyDescriptor(C, "BYTES_PER_ELEMENT"),
		assign,
		set: Reflect.set(C, "BYTES_PER_ELEMENT", 9),
		deleted: Reflect.deleteProperty(C, "BYTES_PER_ELEMENT"),
		value: C.BYTES_PER_ELEMENT
	};
}

/** The plain answers, before any instance. */
const PLAIN = Object.fromEntries(TYPED.map((name) => [name, probe(globalThis[name])]));
const NATIVE_DATE = globalThis.Date;
const UTC = Object.getOwnPropertyDescriptor(NATIVE_DATE, "UTC");

describe("builtins > read-only statics of a swapped constructor", () => {
	afterEach(() => {
		Object.defineProperty(NATIVE_DATE, "UTC", UTC);
	});

	it("BYTES_PER_ELEMENT answers as on the native, in this cycle and the next", async () => {
		for (let cycle = 0; cycle < 2; cycle++) {
			const api = await slothlet({ base: path.join(FIXTURE, "base"), silent: true });
			try {
				for (const name of TYPED) {
					expect(globalThis[REGISTRY].isWrapper(globalThis[name]), name).toBe(true);
					expect(probe(globalThis[name]), `${name}, cycle ${cycle}`).toEqual(PLAIN[name]);
				}
			} finally {
				await api.shutdown();
			}
			for (const name of TYPED) expect(probe(globalThis[name]), `${name} after cycle ${cycle}`).toEqual(PLAIN[name]);
		}
	});

	it("a static the native made read-only before load refuses a strict assignment through the wrapper", async () => {
		Object.defineProperty(NATIVE_DATE, "UTC", { writable: false });
		let plain;
		try {
			Date.UTC = () => 0;
			plain = "assigned";
		} catch (error) {
			plain = error.constructor.name;
		}
		const plainDescriptor = Object.getOwnPropertyDescriptor(Date, "UTC");

		const api = await slothlet({ base: path.join(FIXTURE, "base"), silent: true });
		try {
			expect(globalThis[REGISTRY].isWrapper(globalThis.Date)).toBe(true);
			let actual;
			try {
				Date.UTC = () => 0;
				actual = "assigned";
			} catch (error) {
				actual = error.constructor.name;
			}
			expect(actual).toBe(plain);
			expect(Date.UTC).toBe(UTC.value);
			expect(Object.getOwnPropertyDescriptor(Date, "UTC")).toEqual(plainDescriptor);
			expect(Reflect.set(Date, "UTC", () => 0)).toBe(false);
		} finally {
			await api.shutdown();
		}
	});
});
