/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-nested-accessor.test.vitest.mjs
 *	@Date: 2026-12-14T00:00:00-08:00 (1797235200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-14T00:00:00-08:00 (1797235200)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A getter and a setter a module reaches through `self` act on the run that reaches them, nested or not.
 * @description
 * Plain JS is the reference: code working on its own copy of an object has its getters and setters work on that copy. A
 * run opened inside another run is a run of its own, so a setter it calls writes what it holds, a getter it calls reads
 * what it wrote, and nothing it writes reaches the outer run or the app, as in a single run.
 *
 * Fixture (written at run time): `data/data.mjs` exports `obj` (a plain object with `_v`, a getter `v` and a setter `v`),
 * and `inst`, an instance of a class holding an object `sub` and an array `arr`, each with an accessor of its own;
 * `user/user.mjs` sets and gets each through `self`.
 * @module tests/vitests/suites/run/run-nested-accessor
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "run-nested-accessor");

let loads = 0;

/**
 * Write the fixture into a folder of its own: each load gets files of its own, so no row sees what another changed.
 * @returns {string} The folder.
 */
function writeFixture() {
	const base = path.join(ROOT, `api-${loads++}`);
	mkdirSync(path.join(base, "data"), { recursive: true });
	mkdirSync(path.join(base, "user"), { recursive: true });
	writeFileSync(
		path.join(base, "data", "data.mjs"),
		[
			"export const obj = {",
			"\t_v: 0,",
			"\tget v() {",
			"\t\treturn this._v;",
			"\t},",
			"\tset v(x) {",
			"\t\tthis._v = x;",
			"\t}",
			"};",
			"class Box {",
			"\tconstructor() {",
			"\t\tthis.sub = {",
			"\t\t\t_w: 0,",
			"\t\t\tget w() {",
			"\t\t\t\treturn this._w;",
			"\t\t\t},",
			"\t\t\tset w(x) {",
			"\t\t\t\tthis._w = x;",
			"\t\t\t}",
			"\t\t};",
			"\t\tthis.arr = [",
			"\t\t\t{",
			"\t\t\t\t_z: 0,",
			"\t\t\t\tget z() {",
			"\t\t\t\t\treturn this._z;",
			"\t\t\t\t},",
			"\t\t\t\tset z(x) {",
			"\t\t\t\t\tthis._z = x;",
			"\t\t\t\t}",
			"\t\t\t}",
			"\t\t];",
			"\t}",
			"}",
			"export const inst = new Box();",
			"export function app() {",
			"\treturn { v: obj._v, w: inst.sub._w, z: inst.arr[0]._z };",
			"}"
		].join("\n") + "\n"
	);
	writeFileSync(
		path.join(base, "user", "user.mjs"),
		[
			'import { self } from "@cldmv/slothlet/runtime";',
			"export function set(x) {",
			"\tself.data.obj.v = x;",
			"\tself.data.inst.sub.w = x + 1;",
			"\tself.data.inst.arr[0].z = x + 2;",
			"}",
			"export function get() {",
			"\treturn { v: self.data.obj.v, w: self.data.inst.sub.w, z: self.data.inst.arr[0].z };",
			"}"
		].join("\n") + "\n"
	);
	return base;
}

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const ZERO = { v: 0, w: 0, z: 0 };
const FIVE = { v: 5, w: 6, z: 7 };

const CONFIGS = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) =>
		["off", "allow"].flatMap((permissions) => ["full", "partial"].map((isolation) => ({ mode, runtime, permissions, isolation })))
	)
);

describe.each(CONFIGS)("a getter and a setter in a run ($mode, $runtime, permissions $permissions, $isolation isolation)", (config) => {
	const { mode, runtime, permissions, isolation } = config;

	/**
	 * Load the fixture under this row's settings.
	 * @returns {Promise<object>} The api.
	 */
	const load = async () => {
		const api = await slothlet({
			base: writeFixture(),
			silent: true,
			mode,
			runtime,
			...(permissions === "allow" ? { permissions: { policy: "allow", rules: [] } } : {})
		});
		await api.user;
		await api.data;
		return api;
	};

	it("a single run writes what it holds and reads it back", async () => {
		const api = await load();
		try {
			const seen = await api.slothlet.context.run({ isolation }, async () => {
				await api.user.set(4);
				return api.user.get();
			});
			expect(seen).toEqual({ v: 4, w: 5, z: 6 });
			expect(api.data.app()).toEqual(ZERO);
		} finally {
			await api.shutdown();
		}
	});

	it("a run opened inside a run reads what it wrote and writes nothing the app holds", async () => {
		const api = await load();
		try {
			const seen = await api.slothlet.context.run({ isolation }, async () =>
				api.slothlet.context.run({ isolation }, async () => {
					await api.user.set(4);
					return api.user.get();
				})
			);
			expect(seen).toEqual({ v: 4, w: 5, z: 6 });
			expect(api.data.app()).toEqual(ZERO);
		} finally {
			await api.shutdown();
		}
	});

	it("what the inner run wrote is not there for the outer run once it ends", async () => {
		const api = await load();
		try {
			const seen = await api.slothlet.context.run({ isolation }, async () => {
				await api.slothlet.context.run({ isolation }, async () => api.user.set(4));
				return api.user.get();
			});
			expect(seen).toEqual(ZERO);
			expect(api.data.app()).toEqual(ZERO);
		} finally {
			await api.shutdown();
		}
	});

	it("an outer run's write is read by the run inside it, which writes over it in its own copy", async () => {
		const api = await load();
		try {
			const seen = await api.slothlet.context.run({ isolation }, async () => {
				await api.user.set(1);
				const inner = await api.slothlet.context.run({ isolation }, async () => {
					const first = await api.user.get();
					await api.user.set(5);
					return [first, await api.user.get()];
				});
				return [inner, await api.user.get()];
			});
			expect(seen[0]).toEqual([{ v: 1, w: 2, z: 3 }, FIVE]);
			expect(seen[1]).toEqual({ v: 1, w: 2, z: 3 });
			expect(api.data.app()).toEqual(ZERO);
		} finally {
			await api.shutdown();
		}
	});

	it("a run three deep acts on itself", async () => {
		const api = await load();
		try {
			const seen = await api.slothlet.context.run({ isolation }, async () =>
				api.slothlet.context.run({ isolation }, async () =>
					api.slothlet.context.run({ isolation }, async () => {
						await api.user.set(4);
						return api.user.get();
					})
				)
			);
			expect(seen).toEqual({ v: 4, w: 5, z: 6 });
			expect(api.data.app()).toEqual(ZERO);
		} finally {
			await api.shutdown();
		}
	});
});
