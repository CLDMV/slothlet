/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/unified-wrapper/array-self-reference-builtins.test.vitest.mjs
 *	@Date: 2026-12-22T00:00:00-08:00 (1797926400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T16:59:15-08:00 (1798073955)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An array export that contains itself answers its element as itself, as the plain array does (#2072),
 * and a print of an ordinary array is rebuilt after only its `length` changes, by the host and by the module. The
 * rows run eager/lazy × async/live (4 configurations).
 *
 * @description
 * Plain JS answers a self-referencing array's element as the array itself (`arr[2] === arr`), so a member cycling back
 * to it from inside answers it too, and `util.inspect` prints the cycle once. The element that is the array is the
 * node, as a class instance cycling back and a function's own member are (#913, #1375), and the node shows its cycle
 * to `util.inspect` the way plain JS prints it. An array pushed into itself through the api answers the same.
 *
 * The prints of an ordinary array whose length changed (#1982) don't depend on the cycle; they guard that such an array
 * still prints in full.
 *
 * @module tests/vitests/suites/unified-wrapper/array-self-reference-builtins
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import { describe, it, expect, afterEach } from "vitest";
import util from "node:util";
import slothlet from "@cldmv/slothlet";
import { resolve } from "node:path";

const matrix = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

let api;

afterEach(async () => {
	if (api?.shutdown) await api.shutdown();
	api = null;
});

describe.each(matrix)("an array export that contains itself answers as the plain array does — $mode, $runtime", ({ mode, runtime }) => {
	it("its element that is itself is the node, as plain JS answers", async () => {
		api = await slothlet({ base: resolve("api_tests/api_test_2072_arr"), mode, runtime, silent: true });
		await api.arr;
		const twin = [1, 2];
		twin.push(twin);
		expect(twin[2]).toBe(twin);
		expect(api.arr[2]).toBe(api.arr);
	});

	it("a member that cycles back to it from inside answers the node", async () => {
		api = await slothlet({ base: resolve("api_tests/api_test_2072_arr"), mode, runtime, silent: true });
		await api.outer;
		const twinOuter = [1, 2];
		const twinInner = { a: 1 };
		twinInner.up = twinOuter;
		twinOuter.push(twinInner);
		expect(twinOuter[2].up).toBe(twinOuter);
		expect(api.outer[2].up).toBe(api.outer);
	});

	it("an element pushed through the api lands the raw value and reads back as the node", async () => {
		api = await slothlet({ base: resolve("api_tests/api_test_2072_arr"), mode, runtime, silent: true });
		await api.pushed;
		api.pushed.list.push(api.pushed.list);
		expect(api.pushed.list[2]).toBe(api.pushed.list);
		expect(await api.pushed.lastIsOwn()).toBe(true);
	});

	it("util.inspect prints the cycle once, as plain JS prints it", async () => {
		api = await slothlet({ base: resolve("api_tests/api_test_2072_arr"), mode, runtime, silent: true });
		await api.arr;
		const twin = [1, 2];
		twin.push(twin);
		expect(util.inspect(api.arr, { depth: null })).toBe(util.inspect(twin, { depth: null }));
	});

	it("a print after the host grows the length shows the empty items, as plain JS prints", async () => {
		api = await slothlet({ base: resolve("api_tests/api_test_2072_arr"), mode, runtime, silent: true });
		await api.length;
		const twin = [1, 2, 3];
		expect(util.inspect(api.length.list, { depth: null })).toBe(util.inspect(twin, { depth: null }));
		api.length.list.length = 5;
		twin.length = 5;
		expect(util.inspect(api.length.list, { depth: null })).toBe(util.inspect(twin, { depth: null }));
	});

	it("a print after the module grows the length shows the empty items, as plain JS prints", async () => {
		api = await slothlet({ base: resolve("api_tests/api_test_2072_arr"), mode, runtime, silent: true });
		await api.length;
		const twin = [1, 2, 3];
		api.length.setLength(5);
		twin.length = 5;
		expect(util.inspect(api.length.list, { depth: null })).toBe(util.inspect(twin, { depth: null }));
	});

	it("a print after the host shrinks the length and after one set to 0 shows the shorter array", async () => {
		api = await slothlet({ base: resolve("api_tests/api_test_2072_arr"), mode, runtime, silent: true });
		await api.length;
		const twin = [1, 2, 3];
		api.length.list.length = 2;
		twin.length = 2;
		expect(util.inspect(api.length.list, { depth: null })).toBe(util.inspect(twin, { depth: null }));
		api.length.list.length = 0;
		twin.length = 0;
		expect(util.inspect(api.length.list, { depth: null })).toBe(util.inspect(twin, { depth: null }));
	});

	it("a print after the module shrinks the length shows the shorter array", async () => {
		api = await slothlet({ base: resolve("api_tests/api_test_2072_arr"), mode, runtime, silent: true });
		await api.length;
		const twin = [1, 2, 3];
		api.length.setLength(2);
		twin.length = 2;
		expect(util.inspect(api.length.list, { depth: null })).toBe(util.inspect(twin, { depth: null }));
	});

	it("an array with holes and extra keys prints before and after a length change as plain JS prints", async () => {
		api = await slothlet({ base: resolve("api_tests/api_test_2072_arr"), mode, runtime, silent: true });
		await api.length;
		const holes = [1];
		holes[3] = 1;
		holes.extra = 5;
		api.holes = holes;
		const twin = [1];
		twin[3] = 1;
		twin.extra = 5;
		expect(util.inspect(api.holes, { depth: null })).toBe(util.inspect(twin, { depth: null }));
		api.holes.length = 2;
		twin.length = 2;
		expect(util.inspect(api.holes, { depth: null })).toBe(util.inspect(twin, { depth: null }));
	});

	it("the identity holds with permissions on, and the print matches the plain twin", async () => {
		api = await slothlet({
			base: resolve("api_tests/api_test_2072_arr"),
			mode,
			runtime,
			silent: true,
			permissions: { mode: "on", policy: "allow" }
		});
		await api.arr;
		const twin = [1, 2];
		twin.push(twin);
		expect(api.arr[2]).toBe(api.arr);
		expect(util.inspect(api.arr, { depth: null })).toBe(util.inspect(twin, { depth: null }));
	});

	it("the identity holds in a partial run and in one nested in it", async () => {
		api = await slothlet({ base: resolve("api_tests/api_test_2072_arr"), mode, runtime, silent: true });
		await api.arr;
		await api.slothlet.context.run({ isolation: "partial" }, async () => {
			expect(api.arr[2]).toBe(api.arr);
			await api.slothlet.context.run({ isolation: "partial" }, () => {
				expect(api.arr[2]).toBe(api.arr);
			});
		});
	});

	it("two paths to one array answer the same node, as plain JS answers the same array", async () => {
		api = await slothlet({ base: resolve("api_tests/api_test_2072_arr"), mode, runtime, silent: true });
		await api.arr;
		api.alias = api.arr;
		expect(api.alias[2]).toBe(api.arr);
	});

	it("one file exporting the array under two names: each name's element that is the array is that name's node", async () => {
		api = await slothlet({ base: resolve("api_tests/api_test_2072_arr"), mode, runtime, silent: true });
		await api.twice;
		const twin = { list: [{ s: 1 }, 2] };
		twin.list.push(twin.list);
		twin.same = twin.list;
		expect(twin.same[2]).toBe(twin.list);
		expect(api.twice.list[2]).toBe(api.twice.list);
		expect(api.twice.same[2]).toBe(api.twice.same);
		expect(api.twice.list[2][0].s).toBe(twin.list[2][0].s);
		expect(api.twice.same[2][0].s).toBe(twin.same[2][0].s);
	});

	it("two arrays that hold each other answer the nodes around the loop, as plain JS answers", async () => {
		api = await slothlet({ base: resolve("api_tests/api_test_2072_arr"), mode, runtime, silent: true });
		await api.mutual;
		// One step is a member read of the array the node fronts, held at the path it was read at; around the
		// loop the array is the node's own again, and that node answers.
		expect(api.mutual.a[1][1]).toBe(api.mutual.a);
		expect(api.mutual.b[1][1]).toBe(api.mutual.b);
	});

	it("an array the host writes at the api root answers its element as itself", async () => {
		api = await slothlet({ base: resolve("api_tests/api_test_2072_arr"), mode, runtime, silent: true });
		await api.arr;
		const mine = [1, 2];
		mine.push(mine);
		api.mine = mine;
		expect(api.mine[2]).toBe(api.mine);
	});
});
