/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lifecycle/reload-path-lone-value.test.vitest.mjs
 *	@Date: 2026-12-27T20:04:54-08:00 (1798430694)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T20:04:54-08:00 (1798430694)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A reload by path of a mount whose file default-exports `null`, `undefined` or a value gives what the file
 * exports now (#2531).
 * @module tests/vitests/suites/lifecycle/reload-path-lone-value
 */

import path from "node:path";
import { rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
/** The value a mount starts with, as source. */
const FIRST = ["null", "undefined", "{ k: 1 }"];
/** The value the file has at the reload, as source and as plain JavaScript reads it. */
const NEXT = [
	["null", null],
	["undefined", undefined],
	["1", 1],
	['"x"', "x"],
	["{ k: 1 }", { k: 1 }]
];
const CASES = FIRST.flatMap((first) => NEXT.map(([next, value]) => [first, next, value]));

describe.each(CONFIGS)("a reload by path of a lone default export ($mode, $runtime)", (config) => {
	let api = null;
	let dirs = [];

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
		for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
		dirs = [];
	});

	it.each(CASES)("goes from %s to %s", async (first, next, value) => {
		const base = makeTestTmpDirSync("reload-path-lone-value-base");
		const mod = makeTestTmpDirSync("reload-path-lone-value-mod");
		dirs = [base, mod];
		writeFileSync(path.join(base, "z.mjs"), "export const z = 1;\n");
		writeFileSync(path.join(mod, "t.mjs"), `export default ${first};\n`);
		api = await slothlet({ base, ...config, silent: true });
		await api.slothlet.api.add("q.t", mod, { id: "B" });
		await api.q.t;
		writeFileSync(path.join(mod, "t.mjs"), `export default ${next};\n`);
		await api.slothlet.api.reload("q.t");
		if (value !== null && typeof value === "object") {
			await api.q.t;
			expect(api.q.t.k).toBe(value.k);
			expect(Object.keys(api.q.t)).toEqual(Object.keys(value));
		} else {
			expect(api.q.t).toBe(value);
		}
		expect(Object.keys(api.q)).toEqual(["t"]);
	});
});

/** The two orders the object's module and the lone export's module are added in. */
const ORDERS = [
	["object", "lone"],
	["lone", "object"]
];
const SHARED = ORDERS.flatMap((order) =>
	["null", "undefined", "1"].flatMap((next) => ["q.t", "lone"].map((target) => [order.join(" then "), next, target, order]))
);

describe.each(CONFIGS)("a reload of a lone default export beside another module's object ($mode, $runtime)", (config) => {
	let api = null;
	let dirs = [];

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
		for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
		dirs = [];
	});

	it.each(SHARED)("keeps the object's members, added %s, to %s, reloading %s", async (_label, next, target, order) => {
		const base = makeTestTmpDirSync("reload-path-lone-value-base");
		const sources = { object: "export default { k: 1 };\n", lone: "export default null;\n" };
		const mods = { object: makeTestTmpDirSync("reload-path-lone-value-object"), lone: makeTestTmpDirSync("reload-path-lone-value-lone") };
		dirs = [base, mods.object, mods.lone];
		writeFileSync(path.join(base, "z.mjs"), "export const z = 1;\n");
		for (const name of order) writeFileSync(path.join(mods[name], "t.mjs"), sources[name]);
		api = await slothlet({ base, ...config, silent: true });
		for (const name of order) await api.slothlet.api.add("q.t", mods[name], { id: name });
		await api.q.t;
		expect(api.q.t.k).toBe(1);
		writeFileSync(path.join(mods.lone, "t.mjs"), `export default ${next};\n`);
		await api.slothlet.api.reload(target);
		await api.q.t;
		expect(api.q.t?.k).toBe(1);
		expect(Object.keys(api.q.t)).toEqual(["k"]);
	});

	// A lone value takes no member, so a module is mounted below it only when the object's module came first.
	it.each(SHARED.filter(([, , , order]) => order[0] === "object"))(
		"keeps a module mounted below, added %s, to %s, reloading %s",
		async (_label, next, target, order) => {
			const base = makeTestTmpDirSync("reload-path-lone-value-base");
			const mods = { object: makeTestTmpDirSync("reload-path-lone-value-object"), lone: makeTestTmpDirSync("reload-path-lone-value-lone") };
			dirs = [base, mods.object, mods.lone];
			writeFileSync(path.join(base, "z.mjs"), "export const z = 1;\n");
			writeFileSync(path.join(mods.object, "u.mjs"), "export default { k: 1 };\n");
			writeFileSync(path.join(mods.lone, "t.mjs"), "export default null;\n");
			api = await slothlet({ base, ...config, silent: true });
			for (const name of order) await api.slothlet.api.add(name === "lone" ? "q.t" : "q.t.x", mods[name], { id: name });
			await api.q.t;
			await api.q.t.x.u;
			expect(api.q.t.x.u.k).toBe(1);
			writeFileSync(path.join(mods.lone, "t.mjs"), `export default ${next};\n`);
			await api.slothlet.api.reload(target);
			await api.q.t?.x?.u;
			expect(api.q.t?.x?.u?.k).toBe(1);
		}
	);
});
