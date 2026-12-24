/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/own-setter-write-array-1516.test.vitest.mjs
 *	@Date: 2026-12-23T11:48:44-08:00 (1798055324)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T11:48:52-08:00 (1798055332)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The host writes an array's own setter on the plain api and its inherited setter at every depth of runs (#1516).
 *
 * @description
 * Fixture `tmp/own-setter-write-array-1516`: `a/a.mjs` exports four arrays whose setter `own` (or `inh`, held by the array's
 * prototype) writes `this[key]` with a string key (`store`) or an index (`0`), and a function `writeArr` that writes
 * `own` of the first array from the module. A rule denies every write under `a.**`.
 *
 * The host writes each setter on the plain api, and an inherited setter also in a run and in a run nested in a run, on
 * every runtime, mode and `caller.attribution` value. The write is accepted, and in a run it lands in the innermost run and
 * nowhere else: the run it was made in shows the value, the runs around it and the instance keep theirs. The module's own
 * write of an own setter, from `writeArr`, is refused at every depth, and the array is as it was.
 *
 * @module tests/vitests/suites/permissions/own-setter-write-array-1516
 */
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "own-setter-write-array-1516");
const BASE = path.join(ROOT, "api");
const A = path.join(ROOT, "a");

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	for (const dir of [BASE, A]) mkdirSync(dir, { recursive: true });
	writeFileSync(path.join(BASE, "math.mjs"), "export function add(a, b) {\n\treturn a + b;\n}\n");
	writeFileSync(
		path.join(A, "a.mjs"),
		`import { self } from "@cldmv/slothlet/runtime";
const own = (key) => {
	const list = Object.defineProperty([1], "own", { set(v) { this[key] = v; }, enumerable: true, configurable: true });
	list[key] = 1;
	return list;
};
const inherited = (key) => {
	const proto = Object.create(Array.prototype, { inh: { set(v) { this[key] = v; }, enumerable: true, configurable: true } });
	const list = Object.setPrototypeOf([1], proto);
	list[key] = 1;
	return list;
};
export const ownString = own("store");
export const ownIndex = own(0);
export const inhString = inherited("store");
export const inhIndex = inherited(0);
export function writeArr(v) {
	self.a.ownString.own = v;
}
export function ping() {
	return 1;
}
`
	);
});
afterAll(() => rmSync(ROOT, { recursive: true, force: true }));

/**
 * What a check gave, or the code of what it threw.
 * @param {function(): *} fn - The check.
 * @returns {string} `"ok"`, or the code of what it threw.
 */
function codeOf(fn) {
	try {
		fn();
		return "ok";
	} catch (error) {
		return error?.code ?? error?.message;
	}
}

const SHAPES = [
	["an own setter, a string key", "ownString", "own", "store"],
	["an own setter, an index", "ownIndex", "own", 0],
	["an inherited setter, a string key", "inhString", "inh", "store"],
	["an inherited setter, an index", "inhIndex", "inh", 0]
];
const INHERITED = SHAPES.slice(2);

describe.each([
	["async", "eager", "precise"],
	["async", "lazy", "precise"],
	["live", "eager", "precise"],
	["live", "lazy", "precise"],
	["async", "eager", "fast"],
	["async", "lazy", "fast"],
	["live", "eager", "fast"],
	["live", "lazy", "fast"]
])("an array's setter %s/%s/%s", (runtime, mode, attribution) => {
	let api;
	afterEach(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	/**
	 * Build the instance under the deny and load the arrays.
	 * @returns {Promise<object>} The instance.
	 */
	async function make() {
		api = await slothlet({
			base: BASE,
			runtime,
			mode,
			silent: true,
			permissions: { mode: "on", policy: "allow", rules: [{ caller: "**", target: "a.**:write", effect: "deny" }], caller: { attribution } }
		});
		await api.slothlet.api.add("a", A);
		await api.a.ping();
		return api;
	}

	it.each(SHAPES)("the host writes %s on the plain api", async (_name, array, setter, key) => {
		await make();
		const code = codeOf(() => (api.a[array][setter] = 5));
		expect({ code, instance: api.a[array][key] }).toEqual({ code: "ok", instance: 5 });
	});

	it.each(INHERITED)("the host writes %s in a run, and the write stays in it", async (_name, array, setter, key) => {
		await make();
		const inner = await api.slothlet.context.run.self({}, (view) => ({
			code: codeOf(() => (view.a[array][setter] = 5)),
			run: view.a[array][key]
		}));
		expect({ ...inner, instance: api.a[array][key] }).toEqual({ code: "ok", run: 5, instance: 1 });
	});

	it.each(INHERITED)(
		"the host writes %s in a run nested in a run, and the write stays in the inner one",
		async (_name, array, setter, key) => {
			await make();
			const seen = await api.slothlet.context.run.self({}, async (outer) => {
				const inner = await api.slothlet.context.run.self({}, (view) => ({
					code: codeOf(() => (view.a[array][setter] = 5)),
					inner: view.a[array][key]
				}));
				return { ...inner, outer: outer.a[array][key] };
			});
			expect({ ...seen, instance: api.a[array][key] }).toEqual({ code: "ok", inner: 5, outer: 1, instance: 1 });
		}
	);

	it("the module's own write of the setter is refused at every depth, and the array is as it was", async () => {
		await make();
		const plain = codeOf(() => api.a.writeArr(7));
		const run = await api.slothlet.context.run.self({}, (view) => codeOf(() => view.a.writeArr(7)));
		const nested = await api.slothlet.context.run.self({}, () =>
			api.slothlet.context.run.self({}, (view) => codeOf(() => view.a.writeArr(7)))
		);
		expect({ plain, run, nested, store: api.a.ownString.store }).toEqual({
			plain: "PERMISSION_DENIED",
			run: "PERMISSION_DENIED",
			nested: "PERMISSION_DENIED",
			store: 1
		});
	});
});
