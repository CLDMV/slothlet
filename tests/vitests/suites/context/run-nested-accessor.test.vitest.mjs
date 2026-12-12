/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-nested-accessor.test.vitest.mjs
 *	@Date: 2026-12-12T00:20:00-08:00 (1797063600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T01:10:00-08:00 (1797066600)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A run nested in another run reads and writes an accessor as a plain object would: the getter and the
 * setter run with the nested run's own state as `this`, so what the nested run wrote is what its getter reads and what
 * its setter changes. The outer run keeps its own value and the instance is untouched.
 *
 * @description
 * Fixture `api_test_nested_run_setter`: `data.obj` holds `x`, a getter `gx` and a setter `sx` over it, and the same pair
 * under a symbol key; the host defines a third pair `hosted` on it. `cap` keeps a node of it and acts on it.
 *
 * Every scenario is run twice: on the api, and on a plain-object model of it (a run's tree is a copy of its parent's; with
 * partial isolation it is the instance's own object). The model's answers are the expected ones, and the model rows
 * (`plain-JS model`) check the model itself without slothlet. Each field of a scenario is its own row, so a failing row
 * names the one answer that is wrong. Shapes: `data` (the nested run writes and reads `x` only, no accessor), `quiet`
 * (the nested run uses an accessor with no outer write), `nested` (outer writes `x`, the nested run uses an accessor),
 * `three` (a run nested two deep). Eager and lazy; async and live; permissions off, with no rules and with an allow rule;
 * the run's view, `self` and a captured node.
 * @module tests/vitests/suites/context/run-nested-accessor
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";
import * as O from "../../../../api_tests/api_test_nested_run_setter/lib/ops.mjs";

const BASE = resolve("api_tests/api_test_nested_run_setter/api");
const S = Symbol.for("receiver.x");

/**
 * A plain object holding the same members as `data.obj`, with the host's accessor.
 * @param {number} x - Its value.
 * @returns {object} The object.
 */
const plainObj = (x) =>
	O.hosted({
		x,
		get gx() {
			return this.x;
		},
		set sx(v) {
			this.x = v;
		},
		get [S]() {
			return this.x;
		},
		set [S](v) {
			this.x = v;
		}
	});

/**
 * A copy of an object holding its members, accessors included.
 * @param {object} object - The object.
 * @returns {object} The copy.
 */
const copyOf = (object) => Object.defineProperties(Object.create(Object.getPrototypeOf(object)), Object.getOwnPropertyDescriptors(object));

/**
 * The scenario, run through a driver: `scope(fn)` opens a run (nested when called inside one), `go(view, op, ...args)`
 * acts on the object the run sees, and `instance()` is what the instance's object reads afterwards.
 * @param {object} driver - The driver.
 * @param {string} shape - `data`, `quiet`, `nested` or `three`.
 * @param {string} member - `mod`, `host` or `sym`.
 * @returns {Promise<Record<string, *>>} The answers, one field per answer.
 */
async function scenario(driver, shape, member) {
	const got = {};
	const record = (key, values) => values.forEach((value, index) => (got[`${key}.${index}`] = value));
	await driver.scope(async (outer) => {
		if (shape !== "quiet") await driver.go(outer, "set", 20);
		const inner = async (nested) => {
			if (shape === "data") record("nested", [await driver.go(nested, "set", 11), await driver.go(nested, "getx")]);
			else record("nested", await driver.go(nested, "ops", member, shape === "quiet" ? null : 11));
		};
		if (shape === "three") {
			await driver.scope(async (middle) => {
				await driver.go(middle, "set", 30);
				await driver.scope(inner);
				record("middle", await driver.go(middle, "st"));
			});
		} else await driver.scope(inner);
		record("outer", shape === "data" ? [await driver.go(outer, "getx")] : await driver.go(outer, "st"));
	});
	record("instance", shape === "data" ? [driver.instance("getx")] : driver.instance("st"));
	return got;
}

/**
 * The model's driver: runs are copies of their parent's object (the instance's own object with partial isolation).
 * @param {string} isolation - `full` or `partial`.
 * @returns {object} The driver.
 */
function modelDriver(isolation) {
	const root = plainObj(7);
	const stack = [];
	return {
		async scope(fn) {
			const parent = stack.length ? stack[stack.length - 1] : root;
			const view = { data: { obj: isolation === "full" ? copyOf(parent) : root } };
			stack.push(view.data.obj);
			try {
				return await fn(view);
			} finally {
				stack.pop();
			}
		},
		go: (view, op, ...args) => O[op](view.data.obj, ...args),
		instance: (op) => O[op](root)
	};
}

const KINDS = ["view", "self", "kept"];
const MEMBERS = ["mod", "host", "sym"];
const SHAPES = ["data", "quiet", "nested", "three"];
const PERMISSIONS = {
	off: undefined,
	none: { mode: "on", policy: "allow", rules: [] },
	allow: { mode: "on", policy: "allow", rules: [{ caller: "cap.**", target: "data.obj.**", effect: "allow" }] }
};

describe("plain-JS model", () => {
	it.each(["full", "partial"])("%s isolation: the nested run's setter acts on the nested run's own object", async (isolation) => {
		const got = await scenario(modelDriver(isolation), "nested", "mod");
		if (isolation === "full") {
			expect([got["nested.0"], got["nested.1"], got["nested.3"], got["nested.4"]]).toEqual([11, 11, 12, 12]);
			expect([got["outer.0"], got["instance.0"]]).toEqual([20, 7]);
		} else {
			expect([got["nested.0"], got["nested.1"], got["nested.3"], got["nested.4"]]).toEqual([11, 11, 12, 12]);
			expect([got["outer.0"], got["instance.0"]]).toEqual([12, 12]);
		}
	});
});

const combos = Object.keys(PERMISSIONS).flatMap((perm) =>
	["eager", "lazy"].flatMap((mode) =>
		["async", "live"].flatMap((runtime) =>
			["full", "partial"].flatMap((isolation) =>
				KINDS.flatMap((kind) =>
					SHAPES.flatMap((shape) =>
						(shape === "data" ? ["mod"] : MEMBERS).map((member) => ({ perm, mode, runtime, isolation, kind, shape, member }))
					)
				)
			)
		)
	)
);

// One scenario per api, grouped so each api is built once; each field of the answer is its own row.
describe.each(combos)(
	"$isolation / $perm / $mode / $runtime / $kind / $shape / $member",
	({ perm, mode, runtime, isolation, kind, shape, member }) => {
		let got;
		let want;
		let failure = null;
		let api;

		beforeAll(async () => {
			try {
				api = await slothlet({
					base: BASE,
					mode,
					runtime,
					silent: true,
					...(PERMISSIONS[perm] ? { permissions: PERMISSIONS[perm] } : {})
				});
				await api.data.obj.x;
				O.hosted(api.data.obj);
				await api.cap.keep();
				const driver = {
					scope: (fn) => api.slothlet.context.scope({ context: {}, isolation, self: true, fn }),
					go: (view, op, ...args) => (kind === "view" ? O[op](view.data.obj, ...args) : api.cap.via(kind, op, ...args)),
					instance: (op) => O[op](api.data.obj)
				};
				got = await scenario(driver, shape, member);
				want = await scenario(modelDriver(isolation), shape, member);
			} catch (error) {
				failure = error;
			}
		});

		afterAll(async () => {
			await api?.shutdown?.();
			// What each wrong answer was, so a failing row can be told from the log alone.
			const wrong = Object.keys(want ?? {}).filter((key) => JSON.stringify(got?.[key]) !== JSON.stringify(want[key]));
			if (wrong.length || failure) {
				const detail = failure
					? `threw ${failure?.code ?? failure?.message}`
					: wrong.map((key) => `${key}: got ${JSON.stringify(got?.[key])} want ${JSON.stringify(want[key])}`).join("; ");
				console.log("MISMATCH", `${isolation}/${perm}/${mode}/${runtime}/${kind}/${shape}/${member}`, detail);
			}
		});

		const fields = (() => {
			const names = [];
			if (shape === "data") names.push("nested.0", "nested.1", "outer.0", "instance.0");
			else {
				const count = shape === "quiet" ? 4 : 5;
				for (let i = 0; i < count; i++) names.push(`nested.${i}`);
				if (shape === "three") names.push("middle.0", "middle.1");
				names.push("outer.0", "outer.1", "instance.0", "instance.1");
			}
			return names;
		})();

		// #1356: with a `permissions` config, the host assigns to an accessor it defined on a node and gets LOOSE_SET_UNATTRIBUTED,
		// outside a run and through a partial run's view. The rows of that shape (partial isolation, the run's view, the host's own
		// accessor, permissions on) that depend on the setter running are tagged and stay out of the nested-run fix's pass criteria;
		// their expected values are the plain-JS ones. The getter reads of the same rows (PERMISSION_DENIED when the host reads its own
		// accessor) are not part of #1356 and count as failing and unexplained.
		const underIssue1356 = isolation === "partial" && kind === "view" && member === "host" && perm !== "off";
		const setterDependent = (field) => {
			const [group, index] = field.split(".");
			if (group === "outer" || group === "instance" || group === "middle") return true;
			const position = Number(index);
			return shape === "quiet" ? position === 1 || position === 2 : position === 2 || position === 3;
		};
		const tagged = (field) => (underIssue1356 && setterDependent(field) ? `${field} [#1356]` : field);

		it.each(fields.map((field) => [tagged(field), field]))("%s", (_title, field) => {
			if (failure) throw failure;
			expect(got[field]).toEqual(want[field]);
		});
	}
);

describe.each(["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime }))))(
	"the isolation of a run is the one asked for > $mode / $runtime",
	({ mode, runtime }) => {
		let api;

		afterAll(async () => {
			await api?.shutdown?.();
		});

		it.each([
			{ isolation: "partial", reaches: true },
			{ isolation: "full", reaches: false }
		])("$isolation: a plain write in a run reaches the instance: $reaches", async ({ isolation, reaches }) => {
			api = await slothlet({ base: BASE, mode, runtime, silent: true });
			await api.data.obj.x;
			await api.slothlet.context.scope({
				context: {},
				isolation,
				self: true,
				fn: async (view) => {
					view.data.obj.x = 33;
				}
			});
			expect(api.data.obj.x).toBe(reaches ? 33 : 7);
			await api.shutdown();
			api = null;
		});
	}
);

describe.each([{ mode: "eager" }, { mode: "lazy" }])("a nested run's setter under a deny rule > $mode", ({ mode }) => {
	let api;

	afterAll(async () => {
		await api?.shutdown?.();
	});

	// What the instance's value is afterwards for each rule on the calling module: printed, so the table before and after
	// a change can be compared; a refusal on the whole object leaves the instance as it was.
	const TARGETS = ["data.obj.**", "data.obj", "data.obj.gx", "data.obj.sx", "data.obj.x"];

	it.each(TARGETS)("a deny on %s: the instance's value afterwards", async (target) => {
		api = await slothlet({
			base: BASE,
			mode,
			runtime: "async",
			silent: true,
			permissions: { mode: "on", policy: "allow", rules: [{ caller: "cap.**", target, effect: "deny" }] }
		});
		await api.data.obj.x;
		await api.cap.keep();
		const scope = (fn) => api.slothlet.context.scope({ context: {}, isolation: "full", self: true, fn });
		const answers = {};
		await scope(async () => {
			await api.cap.via("self", "set", 20);
			await scope(async () => {
				answers.nested = await api.cap.via("self", "ops", "mod", 11);
			});
		});
		answers.instance = O.st(api.data.obj);
		console.log("DENYTABLE", mode, target, JSON.stringify(answers));
		expect(answers.instance.length).toBe(2);
		await api.shutdown();
		api = null;
	});
});
