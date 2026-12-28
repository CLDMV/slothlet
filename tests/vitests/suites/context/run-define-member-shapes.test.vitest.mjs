/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-define-member-shapes.test.vitest.mjs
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
 * @fileoverview A define in a run on a member of each shape answers as on a plain object (#1917).
 *
 * @description
 * The shapes are an array's element, a class instance, a function and a Proxy the run stored. Also: a member a run's
 * definition made not enumerable stays out of the JSON after a write, the changes made through the view of an object the
 * run stored are made on that object, and what a run with a tree of its own fixes or closes.
 *
 * @module tests/vitests/suites/context/run-define-member-shapes
 */

import path from "node:path";
import { pathToFileURL } from "node:url";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "run-define-member-shapes");
const BASE = path.join(ROOT, "api");
const EXTRA = path.resolve(import.meta.dirname, "../../../../api_tests/api_test_run_write_copies_extra/api");

const FILL = `export function fill(target) {
	let stored = 1;
	target.dat = 1;
	Object.defineProperty(target, "acc", {
		get: () => stored,
		set: (value) => {
			stored = value;
		},
		enumerable: true,
		configurable: true
	});
	return target;
}
`;

const CONTAINERS = {
	obj: "fill({})",
	inst: "fill(new (class Box {})())",
	func: "fill(function func() {})",
	list: "[fill({})]"
};

/** Takes the two definitions of a program on \`target\`, a \`get\` of \`"G"\` answering "G", and gives the JSON. */
const BETWEEN = `const built = (definition) => {
	const made = { ...definition };
	if (made.get === "G") made.get = () => "G";
	if (made.set === "S") made.set = () => {};
	return made;
};
export function before(target, key, first) {
	if (typeof first === "number") target[key] = first;
	else Object.defineProperty(target, key, built(first));
}
export function after(target, key, second, write) {
	if (second !== undefined) Object.defineProperty(target, key, built(second));
	if (write !== undefined) target[key] = write;
	return JSON.stringify(target);
}
`;

const MOD = `import { self } from "@cldmv/slothlet/runtime";
import { before, after } from "../lib/between.mjs";

export async function between(name, key, first, second, write) {
	before(self.data[name], key, first);
	await self.slothlet.api.add("extra2057", ${JSON.stringify(EXTRA)}, { id: "extra2057" });
	return after(self.data[name], key, second, write);
}

/** Closes the node, in a run that has a tree of its own. */
export async function freeze() {
	await self.slothlet.api.add("extra2057", ${JSON.stringify(EXTRA)}, { id: "extra2057" });
	try {
		Object.freeze(self.data.obj);
		return "taken";
	} catch (error) {
		return error?.code ?? error?.constructor?.name;
	}
}
`;

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(path.join(BASE, "data"), { recursive: true });
	mkdirSync(path.join(ROOT, "lib"), { recursive: true });
	writeFileSync(path.join(ROOT, "lib", "fill.mjs"), FILL);
	for (const [name, source] of Object.entries(CONTAINERS))
		writeFileSync(path.join(BASE, "data", `${name}.mjs`), `import { fill } from "../../lib/fill.mjs";\n\nexport default ${source};\n`);
	writeFileSync(path.join(ROOT, "lib", "between.mjs"), BETWEEN);
	writeFileSync(path.join(BASE, "mod.mjs"), MOD);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const configs = ["eager", "lazy"].flatMap((mode) => [false, true].map((guarded) => ({ mode, guarded })));

/** A plain object holding what the fixture's members hold. */
const plain = () => {
	let stored = 1;
	const target = { dat: 1 };
	Object.defineProperty(target, "acc", {
		get: () => stored,
		set: (value) => {
			stored = value;
		},
		enumerable: true,
		configurable: true
	});
	return target;
};

/** A member as a row compares it. */
const described = (target, key) => {
	const { get, set, ...rest } = Object.getOwnPropertyDescriptor(target, key);
	return "value" in rest ? rest : { ...rest, get: typeof get, set: typeof set };
};

const STEPS = {
	"a set alone over an accessor": ["acc", [{ set: () => {} }]],
	"a get alone over an accessor": ["acc", [{ get: () => 7 }]],
	"a value alone over data": ["dat", [{ value: 5 }]],
	"enumerable: false alone over data": ["dat", [{ enumerable: false }]],
	"writable: false alone over data": ["dat", [{ writable: false }]],
	"configurable: false alone over data": ["dat", [{ configurable: false }]],
	"a new writable member then made read-only": ["nu", [{ value: 5, writable: true }, { writable: false }]]
};

const defined = (target, key, definitions) => {
	for (const definition of definitions) Object.defineProperty(target, key, definition);
	return { described: described(target, key), read: target[key] };
};

describe.each(configs)("$mode / permissions $guarded", ({ mode, guarded }) => {
	let api;

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
	});

	/**
	 * Load the fixture, every node of it materialized.
	 * @returns {Promise<object>} The api.
	 */
	async function load() {
		api = await slothlet({
			base: BASE,
			mode,
			silent: true,
			...(guarded ? { permissions: { mode: "on", policy: "allow", rules: [] } } : {})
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

	const shapes = [
		["an array's element", (view) => view.data.list[0]],
		["a class instance", (view) => view.data.inst],
		["a function", (view) => view.data.func],
		[
			"a Proxy the run stored",
			(view) => {
				view.data.obj.made = new Proxy(plain(), {});
				return view.data.obj.made;
			}
		]
	];

	describe.each(flows)("in %s", (_flow, open) => {
		describe.each(shapes)("on %s", (_shape, reach) => {
			it.each(Object.entries(STEPS))("%s answers as on a plain object", async (_name, [key, definitions]) => {
				await load();
				const seen = await open((view) => defined(reach(view), key, definitions));
				expect(seen).toEqual(defined(plain(), key, definitions));
			});
		});

		it.each(["obj", "inst"])("a member of the %s made not enumerable and then written is left out of the JSON", async (place) => {
			await load();
			const seen = await open((view) => {
				const target = view.data[place];
				Object.defineProperty(target, "dat", { enumerable: false });
				target.dat = 9;
				return { read: target.dat, listed: Object.keys(JSON.parse(JSON.stringify(target))).includes("dat") };
			});
			expect(seen).toEqual({ read: 9, listed: false });
		});

		it("changes made through the view of an object the run stored are made on that object", async () => {
			await load();
			const seen = await open((view) => {
				const made = { gone: 1, list: [1], deep: { n: 1 } };
				view.data.obj.made = made;
				const shown = view.data.obj.made;
				Object.defineProperty(shown, "z", { value: 3, enumerable: true });
				delete shown.gone;
				shown.list.push(2);
				shown.deep.n = 3;
				return JSON.stringify(made);
			});
			expect(JSON.parse(seen)).toEqual({ list: [1, 2], deep: { n: 3 }, z: 3 });
		});
	});

	describe("a run with a tree of its own", () => {
		it("keeps its members configurable when an object stops taking new ones", async () => {
			await load();
			const seen = await inRun(async (view) => {
				await mount();
				Object.preventExtensions(view.data.obj);
				return Object.getOwnPropertyDescriptor(view.data.obj, "dat").configurable;
			});
			expect(seen).toBe(true);
		});

		it("takes a freeze made by module code", async () => {
			await load();
			expect(await inRun((view) => view.mod.freeze())).toBe("taken");
		});

		it("reads a root member the host fixed once the run makes it read-only", async () => {
			await load();
			Object.defineProperty(api, "zk", { value: 1, writable: true, enumerable: true, configurable: false });
			const seen = await inRun(async (view) => {
				await mount();
				Object.defineProperty(view, "zk", { writable: false });
				return { read: view.zk, described: Object.getOwnPropertyDescriptor(view, "zk") };
			});
			expect(seen).toEqual({ read: 1, described: { value: 1, writable: false, enumerable: true, configurable: false } });
			expect(api.zk).toBe(1);
		});

		it("takes a new root member naming a value alone, fixed", async () => {
			await load();
			const seen = await inRun(async (view) => {
				await mount();
				Object.defineProperty(view, "rn", { value: 1 });
				return Object.getOwnPropertyDescriptor(view, "rn");
			});
			expect(seen).toEqual({ value: 1, writable: false, enumerable: false, configurable: false });
		});
	});

	it.each([
		["a run", false],
		["a run with a tree of its own", true]
	])("a new member of %s holding an object fixed read-only is answered as outside a run", async (_name, mounted) => {
		await load();
		const seen = await inRun(async (view) => {
			if (mounted) await mount();
			try {
				Object.defineProperty(view.data.obj, "o", { value: { q: 1 } });
				return view.data.obj.o.q;
			} catch (error) {
				return error.code;
			}
		});
		expect(seen).toBe(guarded ? "PERMISSION_MEMBER_FIXED_OBJECT" : 1);
	});
});

/** Two definitions of one member with an \`api.add\` between them: what the run prints is what the second left. */
const BETWEEN_PROGRAMS = [
	["a definition naming nothing, then one naming flags", "obj", "dat", {}, { enumerable: true, configurable: true }, "w"],
	["a read-only member made writable", "obj", "dat", { writable: false }, { writable: true, enumerable: true, configurable: false }, "w"],
	[
		"a new accessor with no getter made data",
		"obj",
		"nu",
		{ get: undefined, enumerable: false, configurable: true },
		{ value: 5, writable: false, enumerable: true, configurable: true }
	],
	[
		"a new data member of an instance defined again",
		"inst",
		"nu",
		{ writable: true, enumerable: true, configurable: true },
		{ value: 5, writable: true, configurable: true },
		"w"
	],
	[
		"a new accessor of an instance made listed",
		"inst",
		"nu",
		{ get: "G", set: "S", configurable: true },
		{ get: "G", set: "S", enumerable: true, configurable: false }
	],
	[
		"an unlisted member of an instance made a listed accessor",
		"inst",
		"f",
		{ get: undefined, enumerable: false, configurable: true },
		{ get: "G", set: "S", enumerable: true }
	],
	[
		"an unlisted accessor made data",
		"obj",
		"acc",
		{ enumerable: false, configurable: true },
		{ value: 5, enumerable: true, configurable: true }
	],
	["a write, then another", "obj", "dat", 2, undefined, 3]
];

/** What the fixture's export of \`name\` is. */
const exported = (name) => {
	const target = plain();
	return name === "inst" ? Object.defineProperties(new (class Box {})(), Object.getOwnPropertyDescriptors(target)) : target;
};

describe.each(configs)("$mode / permissions $guarded: JSON after a definition, an add and another change", (config) => {
	let api;
	afterEach(async () => {
		await api.slothlet.shutdown();
	});
	const boot = async () => {
		api = await slothlet({
			base: BASE,
			mode: config.mode,
			silent: true,
			...(config.guarded ? { permissions: { mode: "on", policy: "allow", rules: [] } } : {})
		});
		await api.data.obj;
		await api.data.inst;
		await api.mod;
	};

	/** The JSON of the plain object taken through the same program. */
	const twin = async (name, key, first, second, write) => {
		const { before, after } = await import(pathToFileURL(path.join(ROOT, "lib", "between.mjs")).href);
		const target = exported(name);
		before(target, key, first);
		return after(target, key, second, write);
	};

	it.each(BETWEEN_PROGRAMS)("prints what the run left, the host: %s", async (_name, name, key, first, second, write) => {
		await boot();
		const { before, after } = await import(pathToFileURL(path.join(ROOT, "lib", "between.mjs")).href);
		const seen = await api.slothlet.context.run.self({}, async (view) => {
			before(view.data[name], key, first);
			await view.slothlet.api.add("extra2057", EXTRA, { id: "extra2057" });
			return after(view.data[name], key, second, write);
		});
		expect(seen).toBe(await twin(name, key, first, second, write));
	});

	it.each(BETWEEN_PROGRAMS)("prints what the run left, a module: %s", async (_name, name, key, first, second, write) => {
		await boot();
		const seen = await api.slothlet.context.run.self({}, () => api.mod.between(name, key, first, second, write));
		expect(seen).toBe(await twin(name, key, first, second, write));
	});
});

describe.each(configs)("$mode / permissions $guarded: a prototype given before an add", (config) => {
	it("gives way to the prototype set after it", async () => {
		const api = await slothlet({
			base: BASE,
			mode: config.mode,
			silent: true,
			...(config.guarded ? { permissions: { mode: "on", policy: "allow", rules: [] } } : {})
		});
		await api.data.obj;
		const first = { p: 1 };
		const second = { q: 2 };
		const seen = await api.slothlet.context.run.self({}, async (view) => {
			Object.setPrototypeOf(view.data.obj, first);
			await view.slothlet.api.add("extra2057", EXTRA, { id: "extra2057" });
			const before = [Object.getPrototypeOf(view.data.obj) === first, view.data.obj.p];
			Object.setPrototypeOf(view.data.obj, second);
			return [...before, Object.getPrototypeOf(view.data.obj) === second, view.data.obj.q, view.data.obj.p];
		});
		expect(seen).toEqual([true, 1, true, 2, undefined]);
		expect(Object.getPrototypeOf(api.data.obj)).toBe(Object.prototype);
		await api.slothlet.shutdown();
	});
});
