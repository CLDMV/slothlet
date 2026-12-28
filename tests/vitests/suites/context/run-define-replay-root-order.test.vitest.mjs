/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-define-replay-root-order.test.vitest.mjs
 *	@Date: 2026-12-27T00:00:00-08:00 (1798358400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T00:00:00-08:00 (1798358400)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What a run's partial definition stays once the run has a tree of its own, how a run fixes an accessor
 * of the api root, and the order a closed view lists its members in (#2057, #2149).
 *
 * @description
 * A definition made before `api.add` is made again on the tree the run gets, with the fields it names and no others, so
 * the member keeps what it held and nothing reaches the instance. A fixing accessor definition of the root is answered
 * as the root answers it outside a run. A member a run adds stays last in the listing once the object is sealed or
 * closed, as on a plain object.
 *
 * @module tests/vitests/suites/context/run-define-replay-root-order
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "run-define-replay-root-order");
const BASE = path.join(ROOT, "api");
const EXTRA = path.resolve(import.meta.dirname, "../../../../api_tests/api_test_run_write_copies_extra/api");

const FILL = `export function fill(target) {
	target.dat = 1;
	target.child = { n: 1 };
	target.fn = function fn() {
		return "F";
	};
	Object.defineProperty(target, "lockw", { value: 1, writable: true, enumerable: true, configurable: false });
	return target;
}
`;

const CONTAINERS = {
	obj: "fill({})",
	inst: "fill(new (class Box {})())",
	func: "fill(function func() {})",
	arr: "fill([1, 2, 3])"
};

const MOD = `import { self } from "@cldmv/slothlet/runtime";

const attempt = (step) => {
	try {
		return step();
	} catch (error) {
		return error?.code ?? error?.constructor?.name;
	}
};

/** Defines the member's \`child\`, mounts a module, and writes below the member. */
export async function below(container, definition) {
	const target = self.data[container];
	Object.defineProperty(target, "child", definition);
	await self.slothlet.api.add("extra2057", ${JSON.stringify(EXTRA)}, { id: "extra2057" });
	return attempt(() => {
		target.child.n = 2;
		return target.child.n;
	});
}

/** Defines an accessor at the root. */
export function rootAccessor(name, definition) {
	return attempt(() => {
		Object.defineProperty(self, name, definition);
		return "taken";
	});
}
`;

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(path.join(BASE, "data"), { recursive: true });
	mkdirSync(path.join(ROOT, "lib"), { recursive: true });
	writeFileSync(path.join(ROOT, "lib", "fill.mjs"), FILL);
	for (const [name, source] of Object.entries(CONTAINERS))
		writeFileSync(path.join(BASE, "data", `${name}.mjs`), `import { fill } from "../../lib/fill.mjs";\n\nexport default ${source};\n`);
	writeFileSync(path.join(BASE, "mod.mjs"), MOD);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const configs = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) => [false, true].map((guarded) => ({ mode, runtime, guarded })))
);

const getter = () => 2;

describe.each(configs)("$mode / $runtime / permissions $guarded", ({ mode, runtime, guarded }) => {
	let api;

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
	});

	/**
	 * Load the fixture, every node of it materialized.
	 * @param {Array<object>} [rules] - The rules, while permissions are on.
	 * @returns {Promise<object>} The api.
	 */
	async function load(rules = []) {
		api = await slothlet({
			base: BASE,
			mode,
			runtime,
			silent: true,
			...(guarded ? { permissions: { mode: "on", policy: "allow", rules } } : {})
		});
		for (const name of Object.keys(CONTAINERS)) await api.data[name];
		await api.mod;
		return api;
	}

	const mount = () => api.slothlet.api.add("extra2057", EXTRA, { id: "extra2057" });
	const inRun = (fn) => api.slothlet.context.run.self({}, fn);
	const inNested = (fn) => api.slothlet.context.run.self({}, () => api.slothlet.context.run.self({}, fn));
	const flows = [
		["a run", inRun],
		["a nested run", inNested]
	];

	// A lazy class instance's member takes a write below it on the instance whatever the definition names, so it is not
	// one of these rows' places.
	const places = Object.keys(CONTAINERS).filter((name) => !(mode === "lazy" && name === "inst"));

	describe.each([
		["writable: false", { writable: false }],
		["enumerable: false", { enumerable: false }],
		["configurable: false", { configurable: false }]
	])("a definition naming %s, then api.add", (_name, definition) => {
		it.each(places)("on the %s: a write below the member stays in the run", async (place) => {
			await load();
			const seen = await inRun(async (view) => {
				const target = view.data[place];
				Object.defineProperty(target, "child", definition);
				await mount();
				target.child.n = 2;
				return target.child.n;
			});
			expect(seen).toBe(2);
			expect(api.data[place].child).toEqual({ n: 1 });
		});

		it.each(places)("on the %s, by module code: the write is taken and stays in the run", async (place) => {
			await load();
			expect(await inRun((view) => view.mod.below(place, definition))).toBe(2);
			expect(api.data[place].child).toEqual({ n: 1 });
		});

		it.each(places)("on the %s, defined and mounted by a nested run", async (place) => {
			await load();
			const seen = await inNested(async (view) => {
				const target = view.data[place];
				Object.defineProperty(target, "child", definition);
				await mount();
				target.child.n = 2;
				return target.child.n;
			});
			expect(seen).toBe(2);
			expect(api.data[place].child).toEqual({ n: 1 });
		});
	});

	it.each(["obj", "inst"])("a function member of the %s made read-only stays out of the instance's JSON", async (place) => {
		await load();
		await inRun(async (view) => {
			Object.defineProperty(view.data[place], "fn", { writable: false });
			await mount();
		});
		expect(Object.keys(JSON.parse(JSON.stringify(api.data[place])))).not.toContain("fn");
	});

	describe.each(flows)("a fixed writable member of the module's object, in %s", (_flow, open) => {
		it.each(Object.keys(CONTAINERS))("on the %s: a value the run defined is read after api.add", async (place) => {
			await load();
			const seen = await open(async (view) => {
				const target = view.data[place];
				Object.defineProperty(target, "lockw", { value: 5 });
				await mount();
				return target.lockw;
			});
			expect(seen).toBe(5);
			expect(api.data[place].lockw).toBe(1);
		});

		it.each(Object.keys(CONTAINERS))("on the %s: made read-only it is described so after api.add", async (place) => {
			await load();
			const seen = await open(async (view) => {
				const target = view.data[place];
				Object.defineProperty(target, "lockw", { writable: false });
				await mount();
				const { value, writable } = Object.getOwnPropertyDescriptor(target, "lockw");
				return { value, writable };
			});
			expect(seen).toEqual({ value: 1, writable: false });
		});
	});

	it("a partial definition a nested run makes over its outer run's is read after the outer run's api.add", async () => {
		await load();
		const seen = await inRun(async (view) => {
			Object.defineProperty(view.data.obj, "lockw", { value: 5 });
			const nested = await api.slothlet.context.run.self({}, async (inner) => {
				Object.defineProperty(inner.data.obj, "lockw", { writable: false });
				await mount();
				const { value, writable } = Object.getOwnPropertyDescriptor(inner.data.obj, "lockw");
				return { value, writable };
			});
			return { nested, outer: view.data.obj.lockw };
		});
		expect(seen).toEqual({ nested: { value: 5, writable: false }, outer: 5 });
	});

	const rootFlows = [
		...flows.map(([name, open]) => [name, (definitions, key) => open((view) => defineAll(view, key, definitions))]),
		[
			"module code",
			(definitions, key) =>
				inRun(async (view) => {
					const answers = [];
					for (const definition of definitions) answers.push(await view.mod.rootAccessor(key, definition));
					return { answers, value: view[key], held: held(view, key) };
				})
		]
	];
	const held = (target, key) => {
		const descriptor = Object.getOwnPropertyDescriptor(target, key);
		return descriptor === undefined
			? null
			: { get: typeof descriptor.get, set: typeof descriptor.set, configurable: descriptor.configurable };
	};
	const defineAll = (view, key, definitions) => {
		const answers = definitions.map((definition) => {
			try {
				Object.defineProperty(view, key, definition);
				return "taken";
			} catch (error) {
				return error?.code ?? error?.constructor?.name;
			}
		});
		return { answers, value: view[key], held: held(view, key) };
	};
	const refusal = "PERMISSION_MEMBER_FIXED_ACCESSOR";

	describe.each(rootFlows)("an accessor of the api root, by %s", (flow, define) => {
		// Module code's `self` takes no definition that fixes a member, whatever the root would answer.
		it.skipIf(flow === "module code")("fixed in one step is answered as the root answers it", async () => {
			await load();
			expect(await define([{ get: getter, configurable: false }], "r18")).toEqual(
				guarded
					? { answers: [refusal], value: undefined, held: null }
					: { answers: ["taken"], value: 2, held: { get: "function", set: "undefined", configurable: false } }
			);
		});

		it("new and naming no configurable is answered as the root answers it", async () => {
			await load();
			expect((await define([{ get: getter }], "r17")).answers).toEqual([guarded ? refusal : "taken"]);
		});

		it("holding configurable: true takes a definition naming only the other half", async () => {
			await load();
			expect(await define([{ get: getter, configurable: true }, { set: () => {} }], "r3")).toEqual({
				answers: ["taken", "taken"],
				value: 2,
				held: { get: "function", set: "function", configurable: true }
			});
		});
	});

	if (guarded) {
		it("a writer the rules deny is answered by them", async () => {
			await load([{ caller: "mod.**", target: "r18:write", effect: "deny" }]);
			const answer = await inRun((view) => view.mod.rootAccessor("r18", { get: getter }));
			expect(answer).toBe("PERMISSION_DENIED");
		});
	}

	describe.each(flows)("the order of the members once closed, in %s", (_flow, open) => {
		describe.each([
			["naming no configurable", {}],
			["naming configurable: false", { configurable: false }],
			["naming configurable: true", { configurable: true }]
		])("after a member added %s", (_name, extra) => {
			it.each(["obj", "inst", "func"])("the %s lists it last, sealed or not extensible", async (place) => {
				await load();
				for (const close of [Object.seal, Object.preventExtensions]) {
					const seen = await open((view) => {
						const target = view.data[place];
						const before = Reflect.ownKeys(target);
						Object.defineProperty(target, "nu", { value: 6, enumerable: true, ...extra });
						close(target);
						return { before, after: Reflect.ownKeys(target) };
					});
					expect(seen.after).toEqual([...seen.before, "nu"]);
				}
			});
		});
	});
});
