/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/unified-wrapper/array-self-reference-serialization.test.vitest.mjs
 *	@Date: 2026-12-22T00:00:00-08:00 (1797926400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T07:44:38-08:00 (1798040678)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A self-referencing array export serializes as the plain array does to `JSON.stringify` and
 * `structuredClone` (#2072), and #1943's exported array throws the converting-circular `TypeError` from
 * `JSON.stringify`, with permissions off and on, alone and beside another export.
 *
 * @description
 * Plain JS throws the converting-circular `TypeError` from `JSON.stringify` straight away, and `structuredClone` copies
 * the cycle. A node of such an array hung both: `JSON.stringify` reached the node's `toJSON`, whose reconstruction of
 * the data walked the element that is the array again as a new node at each level, and the clone walk met a new view of
 * the array at each level too. The element that is the array answers the node (#2072), so the reconstruction hands back
 * the module's own array, whose cycle `JSON.stringify` refuses as it refuses the plain one's, and the clone walk meets
 * the node it is copying and hands the copy its own cycle back.
 *
 * @module tests/vitests/suites/unified-wrapper/array-self-reference-serialization
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { resolve } from "node:path";

const matrix = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

let api;

afterEach(async () => {
	if (api?.shutdown) await api.shutdown();
	api = null;
});

describe.each(matrix)("a self-referencing array export serializes as the plain array does — $mode, $runtime", ({ mode, runtime }) => {
	it("JSON.stringify throws the TypeError plain JS throws", async () => {
		api = await slothlet({ base: resolve("api_tests/api_test_2072_arr"), mode, runtime, silent: true });
		await api.arr;
		const twin = [1, 2];
		twin.push(twin);
		let twinError = null;
		try {
			JSON.stringify(twin);
		} catch (error) {
			twinError = error;
		}
		expect(twinError).toBeInstanceOf(TypeError);
		let error = null;
		try {
			JSON.stringify(api.arr);
		} catch (caught) {
			error = caught;
		}
		expect(error).toBeInstanceOf(TypeError);
		// The TypeError is the plain one: the same class, and the circle closes at the same index. The
		// constructor line differs by one word, and can not match: the node's print is a Proxy's, and
		// JSON.stringify reads the constructor of the cycle's start behind the Proxy's traps, where the plain
		// array's is its own — so the plain array's line names Array and the node's names Object.
		expect(error?.message.split("\n").at(-1)).toBe(twinError?.message.split("\n").at(-1));
		expect(error?.message.split("\n")[0]).toBe(twinError?.message.split("\n")[0]);
	});

	it("structuredClone copies the cycle, as the plain array clones", async () => {
		api = await slothlet({ base: resolve("api_tests/api_test_2072_arr"), mode, runtime, silent: true });
		await api.arr;
		const twin = [1, 2];
		twin.push(twin);
		const twinCopy = structuredClone(twin);
		expect(twinCopy[2]).toBe(twinCopy);
		const copy = structuredClone(api.arr);
		expect(copy[2]).toBe(copy);
		expect(copy[0]).toBe(1);
	});

	it("#1943: JSON.stringify of the exported array throws the TypeError, with permissions off and on", async () => {
		for (const permissions of [undefined, { mode: "on", policy: "allow" }]) {
			api = await slothlet({ base: resolve("api_tests/api_test_2072_arr"), mode, runtime, silent: true, permissions });
			await api.data;
			const twin = [1, 2];
			twin.push(twin);
			let twinError = null;
			try {
				JSON.stringify(twin);
			} catch (error) {
				twinError = error;
			}
			expect(twinError).toBeInstanceOf(TypeError);
			let error = null;
			try {
				JSON.stringify(api.data.a);
			} catch (caught) {
				error = caught;
			}
			expect(error).toBeInstanceOf(TypeError);
			expect(error?.message.split("\n").at(-1)).toBe(twinError?.message.split("\n").at(-1));
			await api.shutdown();
		}
		api = null;
	});

	it("#1943: JSON.stringify beside another export throws the TypeError too, with permissions off and on", async () => {
		for (const permissions of [undefined, { mode: "on", policy: "allow" }]) {
			api = await slothlet({ base: resolve("api_tests/api_test_2072_arr"), mode, runtime, silent: true, permissions });
			await api.dataMore;
			let error = null;
			try {
				JSON.stringify(api.dataMore.a);
			} catch (caught) {
				error = caught;
			}
			expect(error).toBeInstanceOf(TypeError);
			expect(api.dataMore.other.v).toBe(1);
			await api.shutdown();
		}
		api = null;
	});
});

/** The plain twin of the outer fixture: an array whose last element holds the array. */
const twinOuter = () => {
	const twin = [1, 2];
	const inner = { a: 1 };
	inner.up = twin;
	twin.push(inner);
	return twin;
};

describe.each(matrix)(
	"the walk of the outer array node closes at one level before and after its elements are read — $mode, $runtime",
	({ mode, runtime }) => {
		it("the cycle read is the api's node and the walk closes the same after the elements are read, with permissions off and on", async () => {
			for (const permissions of [undefined, { mode: "on", policy: "allow" }]) {
				api = await slothlet({ base: resolve("api_tests/api_test_2072_outer"), mode, runtime, silent: true, permissions });
				await api.outer;
				const twin = twinOuter();
				let twinLast = null;
				try {
					JSON.stringify(twin);
				} catch (error) {
					twinLast = error.message.split("\n").at(-1);
				}
				// Before any element read, the walk closes at one level.
				let before = null;
				try {
					JSON.stringify(api.outer);
				} catch (caught) {
					before = caught;
				}
				expect(before).toBeInstanceOf(TypeError);
				expect(before?.message.split("\n").at(-1)).toBe(twinLast);
				// The read of the cycle member hands the api's own node back.
				expect(api.outer[2].up).toBe(api.outer);
				// Reading the api's elements fills the element cache; the walk still closes at one level, at the
				// same member: the snapshot answers the module's own array, whose cycle the walk refuses as it
				// refuses the plain one's (#2296).
				expect([api.outer[0], api.outer[1]]).toEqual([1, 2]);
				expect(api.outer[2].a).toBe(1);
				let after = null;
				try {
					JSON.stringify(api.outer);
				} catch (caught) {
					after = caught;
				}
				expect(after).toBeInstanceOf(TypeError);
				expect(after?.message.split("\n").at(-1)).toBe(twinLast);
				await api.shutdown();
			}
			api = null;
		});

		it("a member the host added beside the elements is in the snapshot and does not change the close", async () => {
			api = await slothlet({ base: resolve("api_tests/api_test_2072_outer"), mode, runtime, silent: true });
			await api.outer;
			const twin = twinOuter();
			let twinLast = null;
			try {
				JSON.stringify(twin);
			} catch (error) {
				twinLast = error.message.split("\n").at(-1);
			}
			api.outer.note = "x";
			expect(api.outer.note).toBe("x");
			let topKeys = null;
			let error = null;
			try {
				JSON.stringify(api.outer, (key, value) => {
					if (key === "") topKeys = Object.keys(value);
					return value;
				});
			} catch (caught) {
				error = caught;
			}
			expect(error).toBeInstanceOf(TypeError);
			expect(error?.message.split("\n").at(-1)).toBe(twinLast);
			// The snapshot carries the member the host added beside the array's elements.
			expect(topKeys).toContain("note");
			await api.shutdown();
		});

		it("a held reference still closes after a reload", async () => {
			api = await slothlet({ base: resolve("api_tests/api_test_2072_outer"), mode, runtime, silent: true });
			await api.outer;
			const twin = twinOuter();
			let twinLast = null;
			try {
				JSON.stringify(twin);
			} catch (error) {
				twinLast = error.message.split("\n").at(-1);
			}
			const held = api.outer;
			await api.slothlet.api.reload();
			expect(held[0]).toBe(1);
			let error = null;
			try {
				JSON.stringify(held);
			} catch (caught) {
				error = caught;
			}
			expect(error).toBeInstanceOf(TypeError);
			expect(error?.message.split("\n").at(-1)).toBe(twinLast);
			await api.shutdown();
		});
	}
);

describe.each(matrix)("a module stringifies the outer array node — $mode, $runtime", ({ mode, runtime }) => {
	it("permissions off: the module reads the cycle member as the same node and the walk closes at one level", async () => {
		api = await slothlet({ base: resolve("api_tests/api_test_2072_outer"), mode, runtime, silent: true });
		await api.outer;
		await api.reader;
		const twin = twinOuter();
		let twinLast = null;
		try {
			JSON.stringify(twin);
		} catch (error) {
			twinLast = error.message.split("\n").at(-1);
		}
		expect(api.reader.readUp()).toBe("node");
		const walked = api.reader.stringifyOuter();
		expect(walked.ok).toBe(false);
		// The reader answers the closing line trimmed; the twin's keeps the walk's indentation.
		expect(walked.last).toBe(twinLast.trim());
		await api.shutdown();
	});

	it("a denied member is withheld and the module's walk closes without it, permissions on", async () => {
		api = await slothlet({
			base: resolve("api_tests/api_test_2072_outer"),
			mode,
			runtime,
			silent: true,
			permissions: { mode: "on", policy: "allow", rules: [{ caller: "reader.**", target: "outer.2.up", effect: "deny" }] }
		});
		await api.outer;
		await api.reader;
		// The walk the module runs withholds the member it may not read, so the cycle never opens and the
		// stringify answers what the plain twin answers without its cycle member. What a read of the member
		// itself and of what lies under it answers is the cycle-own-path-decides suite's (#2072).
		const walked = api.reader.stringifyOuter();
		expect(walked).toEqual({ ok: true, json: '[1,2,{"a":1}]' });
		await api.shutdown();
	});
});
