/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/unified-wrapper/accessor-fix-partials.test.vitest.mjs
 *	@Date: 2026-12-14T02:17:16-08:00 (1797243436)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T19:18:02-08:00 (1797650282)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A definition naming only some of a member's attributes leaves the rest as it was, and a definition that fixes the member keeps its halves, as on the plain object.
 * @description
 * The issue's own object (`{ x: 7, get ax() { return this.x; }, set ax(v) { this.x = v; } }`, exported from a file, plus a data member and a class
 * instance) takes partial definitions ({ enumerable: false }, { configurable: false }, { get }, { get, configurable: false }, { set: undefined,
 * configurable: false }, { value }, { writable: false } and the like). Each row makes the same definition, then reads, writes, lists and deletes the member, on a
 * plain twin and on the node, through `api`, through a module's `self`, in a full run, in a run inside one and in a partial run, in eager and lazy,
 * async and live.
 *
 * Fixture (written at run time): `config.mjs` exporting the object, `data.mjs` exporting a data member `d` and an instance `inst`, `ops.mjs` running
 * the steps through `self`, and `lib/steps.mjs` holding the steps both sides run.
 *
 * @module tests/vitests/suites/unified-wrapper/accessor-fix-partials
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import path from "node:path";
import { pathToFileURL } from "node:url";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "accessor-fix-partials");
const BASE = path.join(ROOT, "api");
const STEPS = pathToFileURL(path.join(ROOT, "lib", "steps.mjs")).href;

const STEPS_SOURCE = `const attempt = (fn) => {
	try {
		return { ok: fn() };
	} catch (error) {
		return { threw: error.constructor.name };
	}
};

const describeMember = (target, key) => {
	const held = Object.getOwnPropertyDescriptor(target, key);
	if (held === undefined) return null;
	const out = { enumerable: held.enumerable, configurable: held.configurable };
	if ("value" in held) {
		out.writable = held.writable;
		out.value = held.value;
	} else {
		out.get = typeof held.get;
		out.set = typeof held.set;
	}
	return out;
};

const G2 = function () {
	return 99;
};

export const DEFINITIONS = {
	"{ enumerable: false }": () => ({ enumerable: false }),
	"{ configurable: false }": () => ({ configurable: false }),
	"{ configurable: true }": () => ({ configurable: true }),
	"{ get }": () => ({ get: G2 }),
	"{ set }": () => ({
		set(value) {
			this.x = value + 1000;
		}
	}),
	"{ get, configurable: false }": () => ({ get: G2, configurable: false }),
	"{ set: undefined, configurable: false }": () => ({ set: undefined, configurable: false }),
	"{ get: undefined }": () => ({ get: undefined }),
	"{ value: 5 }": () => ({ value: 5 }),
	"{ value: 5, configurable: false }": () => ({ value: 5, configurable: false }),
	"{ writable: false }": () => ({ writable: false }),
	"{ writable: false, configurable: false }": () => ({ writable: false, configurable: false })
};

export function runCreated(target) {
	const out = {};
	out.first = attempt(() => Object.defineProperty(target, "q", { value: 1, configurable: true }) === target);
	out.second = attempt(() => Object.defineProperty(target, "q", { writable: true }) === target);
	out.write = attempt(() => {
		target.q = 2;
		return target.q;
	});
	out.described = describeMember(target, "q");
	out.third = attempt(() => Object.defineProperty(target, "q", { enumerable: true }) === target);
	out.after = describeMember(target, "q");
	out.deleted = attempt(() => delete target.q);
	return out;
}

export function runFixedLater(target) {
	const out = {};
	const reflect = (descriptor) => attempt(() => Reflect.defineProperty(target, "q", descriptor));
	out.first = reflect({ value: 1, configurable: true });
	out.writable = reflect({ writable: true });
	out.enumerable = reflect({ enumerable: true });
	out.fixed = reflect({ configurable: false });
	out.sameValue = reflect({ value: 1 });
	out.readOnly = reflect({ value: 3, writable: false });
	out.later = reflect({ value: 4 });
	out.described = describeMember(target, "q");
	out.properties = attempt(() => Object.defineProperties(target, { q: { value: 7 } }) === target);
	out.afterProperties = describeMember(target, "q");
	return out;
}

export function runArrayAccessor(target) {
	const out = {};
	const G = function () {
		return 5;
	};
	const S = function (value) {
		this.x = value;
	};
	out.first = attempt(() => Reflect.defineProperty(target, "acc2", { get: G, set: S, configurable: true, enumerable: true }));
	out.getterOnly = attempt(() => Reflect.defineProperty(target, "acc2", { get: undefined }));
	out.described = describeMember(target, "acc2");
	out.write = attempt(() => {
		target.acc2 = 9;
		return true;
	});
	out.accessor = attempt(() => Reflect.defineProperty(target, "r", { get: G, set: S, configurable: true }));
	out.properties = attempt(() => Object.defineProperties(target, { r: { enumerable: true } }) === target);
	out.describedR = describeMember(target, "r");
	return out;
}

export function runSteps(target, key, definition) {
	const out = {};
	out.before = describeMember(target, key);
	out.define = attempt(() => Object.defineProperty(target, key, DEFINITIONS[definition]()) === target);
	out.described = describeMember(target, key);
	out.read = attempt(() => target[key]);
	out.write = attempt(() => {
		target[key] = 11;
		return [target[key], target.x];
	});
	out.after = describeMember(target, key);
	out.deleted = attempt(() => delete target[key]);
	out.readAfterDelete = attempt(() => target[key]);
	out.listed = Object.keys(target).includes(key);
	return out;
}
`;

const OPS_SOURCE = `import { self } from "@cldmv/slothlet/runtime";
import { runSteps, runCreated, runFixedLater, runArrayAccessor } from "${STEPS}";

export async function later(which, parts) {
	let at = self;
	for (const part of parts) at = at[part];
	return (which === "array" ? runArrayAccessor : runFixedLater)(await at);
}

export async function created(parts) {
	let at = self;
	for (const part of parts) at = at[part];
	return runCreated(await at);
}

export async function steps(parts, key, definition) {
	let at = self;
	for (const part of parts) at = at[part];
	return runSteps(await at, key, definition);
}
`;

mkdirSync(path.join(ROOT, "lib"), { recursive: true });
writeFileSync(path.join(ROOT, "lib", "steps.mjs"), STEPS_SOURCE);

beforeAll(() => {
	mkdirSync(BASE, { recursive: true });
	writeFileSync(
		path.join(BASE, "config.mjs"),
		`class Box {\n\tconstructor() {\n\t\tthis.x = 7;\n\t}\n\tget v() {\n\t\treturn this.x;\n\t}\n\tset v(value) {\n\t\tthis.x = value;\n\t}\n}\nconst config = {\n\tlist: [1, 2, 3],\n\tfn() {\n\t\treturn 1;\n\t},\n\tx: 7,\n\tget ax() {\n\t\treturn this.x;\n\t},\n\tset ax(value) {\n\t\tthis.x = value;\n\t},\n\td: 1,\n\tinst: new Box()\n};\nexport default config;\n`
	);
	writeFileSync(path.join(BASE, "ops.mjs"), OPS_SOURCE);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const { runSteps, runCreated, runFixedLater, runArrayAccessor, DEFINITIONS } = await import(STEPS);

class Box {
	constructor() {
		this.x = 7;
	}
	get v() {
		return this.x;
	}
	set v(value) {
		this.x = value;
	}
}

/**
 * The twin of the exported object, fresh each time.
 * @returns {object} The object.
 */
function config() {
	return {
		list: [1, 2, 3],
		fn() {
			return 1;
		},
		inst: new Box(),
		x: 7,
		get ax() {
			return this.x;
		},
		set ax(value) {
			this.x = value;
		},
		d: 1
	};
}

const configs = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
const routes = ["api", "self", "run", "nested", "partial"];
// `n` is a member the object does not hold: a definition makes it new, so it is fixed unless the definition says otherwise.
// A data member takes the same definitions in a full run and in one inside it; outside a run the member is the node's own, which a
// definition that fixes it leaves unwritable on the host (#1459).
const membersFor = (route) => (route === "run" || route === "nested" ? ["ax", "d", "v", "n"] : ["ax", "v", "n"]);

describe.each(configs)(
	"a partial definition and a fixing definition take as on the plain object ($mode, $runtime)",
	({ mode, runtime }) => {
		let api;

		afterEach(async () => {
			if (api?.shutdown) await api.shutdown();
			api = null;
		});

		/**
		 * Run the steps through one route.
		 * @param {string} route - The route.
		 * @param {string} key - The member.
		 * @param {string} definition - The definition's name.
		 * @returns {Promise<object>} The answers.
		 */
		async function through(route, key, definition) {
			api = await slothlet({ base: BASE, mode, runtime, silent: true });
			// `v` is the accessor a class instance inherits from its prototype; the other members are the object's own.
			const at = async (root) => (key === "v" ? (await root.config).inst : await root.config);
			const parts = key === "v" ? ["config", "inst"] : ["config"];
			if (route === "api") return JSON.parse(JSON.stringify(runSteps(await at(api), key, definition)));
			if (route === "self") return JSON.parse(JSON.stringify(await api.ops.steps(parts, key, definition)));
			if (route === "run") {
				const answers = await api.slothlet.context.run.self({}, async (view) => runSteps(await at(view), key, definition));
				return JSON.parse(JSON.stringify(answers));
			}
			if (route === "nested") {
				const answers = await api.slothlet.context.run.self({}, (outer) =>
					api.slothlet.context.run.self({}, async (view) => (await outer.config, runSteps(await at(view), key, definition)))
				);
				return JSON.parse(JSON.stringify(answers));
			}
			const answers = await api.slothlet.context.scope({
				context: {},
				isolation: "partial",
				self: true,
				fn: async (view) => runSteps(await at(view), key, definition)
			});
			return JSON.parse(JSON.stringify(answers));
		}

		describe.each(routes)("through %s", (route) => {
			describe.each(membersFor(route))("member %s", (key) => {
				for (const definition of Object.keys(DEFINITIONS)) {
					it(`${definition} answers as the plain object's does`, async () => {
						const plain = config();
						const twin = JSON.parse(JSON.stringify(runSteps(key === "v" ? plain.inst : plain, key, definition)));
						expect(await through(route, key, definition)).toEqual(twin);
					});
				}
			});
		});
		// A member the run created takes a later partial definition as the plain object takes it: it is the member the run holds, not a new one.
		describe.each(["list", "fn", "inst", "config"])("a member created on %s", (shape) => {
			describe.each([
				["api", 0],
				["self", 0],
				["run", 1],
				["nested", 2],
				["nested three deep", 3]
			])("through %s", (route, depth) => {
				it("takes the later definitions as the plain object does", async () => {
					api = await slothlet({ base: BASE, mode, runtime, silent: true });
					const parts = shape === "config" ? ["config"] : ["config", shape];
					const twin = JSON.parse(JSON.stringify(runCreated(shape === "config" ? config() : config()[shape])));
					const at = async (root) => {
						let node = root;
						for (const part of parts) node = await node[part];
						return node;
					};
					// A run opened inside the run before it, `levels` deep; the steps run through the innermost one's view.
					const open = (levels) =>
						api.slothlet.context.run.self({}, async (view) => (levels === 1 ? runCreated(await at(view)) : open(levels - 1)));
					let answers;
					if (route === "api") answers = runCreated(await at(api));
					else if (route === "self") answers = await api.ops.created(parts);
					else answers = await open(depth);
					expect(JSON.parse(JSON.stringify(answers))).toEqual(twin);
				});
			});
		});
		// A later definition of a member the run fixed, and a partial one of an accessor on an array, take as the plain object takes them.
		describe.each([
			["a fixed member the run created", "fixed", ["obj", "fn", "inst"], runFixedLater],
			["an accessor on an array", "array", ["list"], runArrayAccessor]
		])("%s", (_name, which, shapes, steps) => {
			describe.each(shapes)("on %s", (shape) => {
				describe.each([
					["run", 1],
					["nested", 2],
					["nested three deep", 3],
					["self", -1]
				])("through %s", (route, depth) => {
					it("takes the later definitions as the plain object does", async () => {
						api = await slothlet({ base: BASE, mode, runtime, silent: true });
						const plain = config();
						const parts = shape === "obj" ? ["config"] : ["config", shape === "fn" ? "fn" : shape];
						const twin = JSON.parse(JSON.stringify(steps(shape === "obj" ? plain : plain[shape])));
						const at = async (root) => {
							let node = root;
							for (const part of parts) node = await node[part];
							return node;
						};
						const open = (levels) =>
							api.slothlet.context.run.self({}, async (view) => (levels === 1 ? steps(await at(view)) : open(levels - 1)));
						const answers =
							route === "self" ? await api.slothlet.context.run.self({}, () => api.ops.later(which, parts)) : await open(depth);
						expect(JSON.parse(JSON.stringify(answers))).toEqual(twin);
					});
				});
			});
		});
	}
);
