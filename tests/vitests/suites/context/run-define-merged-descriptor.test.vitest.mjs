/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-define-merged-descriptor.test.vitest.mjs
 *	@Date: 2026-12-21T00:00:00-08:00 (1797840000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T00:00:00-08:00 (1797840000)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A define in a run is kept as the member it makes, merged as JS merges it (#1917).
 *
 * @description
 * Fixture (written at run time): `data/obj.mjs` default-exports an object holding an accessor pair `acc` over a closure value, a data member `dat`,
 * an object member `child`, an array `arr` and a member `locked` the node holds fixed. `lib/play.mjs` holds the steps and `mod.mjs` runs them as module
 * code. Each sequence defines a member with descriptors that name only some fields (a `set` alone over an accessor, a `get` then a `set` on a new
 * member, `get: undefined` then a `set`, a `value` over an accessor, a `get` over data, `enumerable` or `configurable` alone, a new member that names
 * no `configurable`, an array's `length`, a symbol key, a member the node holds fixed). After every define the steps read the member, assign it, list
 * it, describe it and serialize the object, then delete it; some sequences freeze or seal the object. The answers are compared with the same steps on a
 * plain object outside any run, and nothing the run did reaches the instance. Eager and lazy, async and live; in a run the host opens (`context.run`,
 * `context.scope`, `run.self`), in a `run.self` a module opens, in a run opened inside another, and in a run that has a tree of its own.
 *
 * @module tests/vitests/suites/context/run-define-merged-descriptor
 */

import path from "node:path";
import { pathToFileURL } from "node:url";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "run-define-merged-descriptor");
const BASE = path.join(ROOT, "api");
const PLAY = pathToFileURL(path.join(ROOT, "lib", "play.mjs")).href;
const OBJ = pathToFileURL(path.join(BASE, "data", "obj.mjs")).href;

const PLAY_SOURCE = `const attempt = (step) => {
	try {
		return { ok: step() };
	} catch (error) {
		return { threw: error?.code ?? error?.constructor?.name };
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

const listed = (target, key) => Reflect.ownKeys(target).some((name) => name === key && Object.getOwnPropertyDescriptor(target, name).enumerable);

export const SEQUENCES = {
	"a set alone over an accessor": { member: "acc", defs: [{ set: "S" }] },
	"a get then a set on a new member": { member: "m", defs: [{ get: "G", configurable: true }, { set: "S" }] },
	"get: undefined then a set over an accessor": { member: "acc", defs: [{ get: "u" }, { set: "S" }] },
	"a value over an accessor": { member: "acc", defs: [{ value: 5 }] },
	"a writable value over an accessor": { member: "acc", defs: [{ value: 5, writable: true }] },
	"a value not enumerable over an accessor": { member: "acc", defs: [{ value: 5, enumerable: false }] },
	"a value not configurable over an accessor": { member: "acc", defs: [{ value: 5, configurable: false }] },
	"a get not configurable over data": { member: "dat", defs: [{ get: "G", configurable: false }] },
	"a get over data": { member: "dat", defs: [{ get: "G" }] },
	"enumerable alone over an accessor": { member: "acc", defs: [{ enumerable: false }] },
	"configurable alone over an accessor": { member: "acc", defs: [{ configurable: false }] },
	"enumerable alone over data": { member: "dat", defs: [{ enumerable: false }] },
	"configurable alone over data": { member: "dat", defs: [{ configurable: false }] },
	"a full accessor that is not enumerable": { member: "acc", defs: [{ get: "G", enumerable: false }] },
	"a new member naming value, enumerable and writable": { at: "root", member: "nu", defs: [{ value: 5, enumerable: true, writable: true }], onlyIn: ["run.self, the host's view", "a run inside a run"] },
	"a new member naming a value alone": { member: "nu", defs: [{ value: 5 }] },
	"a new member naming a value alone, then another value": { member: "nu", defs: [{ value: 5 }, { value: 2 }] },
	"a new member naming a value alone, then enumerable": { member: "nu", defs: [{ value: 5 }, { enumerable: true }] },
	"a new writable member naming no configurable": { member: "nu", defs: [{ value: 5, writable: true }, { value: 6 }] },
	"a new member keyed by a symbol": { member: "symbol:k", defs: [{ value: 5 }] },
	"a new member on the object that holds an object": { at: "child", member: "nu", defs: [{ value: 5 }] },
	"a value then enumerable alone, as one definition each": { member: "nu", defs: [{ value: 5, writable: true, configurable: true }, { enumerable: false }] },
	"an object member's enumerable alone": { member: "child", defs: [{ enumerable: false }], then: "change child" },
	"an object member's writable alone": { member: "child", defs: [{ writable: false }], then: "change child" },
	"an array's length": { at: "arr", member: "length", defs: [{ value: 1 }], skipWrite: true },
	"an array's length named by nothing": { at: "arr", member: "length", defs: [{}], skipWrite: true },
	"an array's length not enumerable": { at: "arr", member: "length", defs: [{ enumerable: false }], skipWrite: true },
	"an array element's enumerable alone": { at: "arr", member: "1", defs: [{ enumerable: false }] },
	"a freeze after a define": { member: "acc", defs: [{ set: "S" }], then: "freeze", notIn: ["a run inside a run", "a module's run inside a run"]},
	"a seal after a define": { member: "dat", defs: [{ enumerable: false }], then: "seal", notIn: ["a run inside a run", "a module's run inside a run"]},
	"a freeze": { member: "dat", defs: [], then: "freeze", notIn: ["a run inside a run", "a module's run inside a run"]},
	"a seal": { member: "dat", defs: [], then: "seal", notIn: ["a run inside a run", "a module's run inside a run"]},
	"a new member, then a seal": { member: "nu", defs: [{ value: 6, enumerable: true }], then: "seal", notIn: ["a run inside a run", "a module's run inside a run"]}
};

const build = (def, log) => {
	const out = {};
	for (const key of Object.keys(def)) {
		const given = def[key];
		out[key] = given === "G" ? () => "G" : given === "S" ? (value) => log.push(value) : given === "u" ? undefined : given;
	}
	return out;
};

const targetOf = (view, at) => (at === "root" ? view : at === "arr" ? view.data.obj.arr : at === "child" ? view.data.obj.child : view.data.obj);

const keyOf = (member) => (member.startsWith("symbol:") ? Symbol.for(member.slice(7)) : member);

const serialize = (target, at) => {
	if (at === "root") return undefined;
	try {
		return JSON.stringify(target);
	} catch (error) {
		return { threw: error?.code ?? error?.constructor?.name };
	}
};

export function play(view, name) {
	const { at, member, defs, then, skipWrite } = SEQUENCES[name];
	const target = targetOf(view, at);
	const key = keyOf(member);
	const log = [];
	const out = { steps: [] };
	for (const def of defs) {
		const step = {};
		step.define = attempt(() => Object.defineProperty(target, key, build(def, log)) === target);
		step.described = describeMember(target, key);
		step.read = attempt(() => target[key]);
		if (skipWrite !== true) {
			step.write = attempt(() => {
				target[key] = "w";
				return [log.length, target[key]];
			});
		}
		step.listed = listed(target, key);
		step.after = describeMember(target, key);
		step.json = serialize(target, at);
		out.steps.push(step);
	}
	if (then === "change child") {
		out.child = attempt(() => {
			target.child.n = 2;
			return target.child.n;
		});
	}
	if (then === "freeze" || then === "seal") {
		out.closing = attempt(() => (then === "freeze" ? Object.freeze(target) : Object.seal(target)) === target);
		out.closed = then === "freeze" ? Object.isFrozen(target) : Object.isSealed(target);
		out.after = describeMember(target, key);
		// The order the members list in is the order plain JS keeps: a member a define added before the seal is
		// listed where it was added, not first (#1917 review, fault G).
		out.order = Reflect.ownKeys(target).map(String).join(",");
		out.json = serialize(target, at);
		out.add = attempt(() => Object.defineProperty(target, "late", { value: 1 }) === target);
	}
	out.deleted = attempt(() => delete target[key]);
	out.holds = key in target;
	return out;
}
`;

const OBJ_SOURCE = [
	"let stored = 1;",
	"",
	"const holder = {",
	"\tdat: 1,",
	"\tchild: { n: 1 },",
	"\tarr: [1, 2, 3],",
	"\tget acc() {",
	"\t\treturn stored;",
	"\t},",
	"\tset acc(value) {",
	"\t\tstored = value;",
	"\t}",
	"};",
	'Object.defineProperty(holder, "locked", { value: 1, writable: false, enumerable: true, configurable: false });',
	"",
	"export default holder;"
].join("\n");

const MOB_SOURCE = [
	'import { self } from "@cldmv/slothlet/runtime";',
	"",
	"/** A write the rules judge at the member's own path: answered as accepted or as the code that refused it. */",
	"export async function write(value) {",
	"\ttry {",
	"\t\tself.data.obj.dat = value;",
	'\t\treturn "accepted";',
	"\t} catch (error) {",
	"\t\treturn error?.code ?? error?.constructor?.name;",
	"\t}",
	"}",
	"",
	"/** A read of the member the write rules cover. */",
	"export function read() {",
	"\treturn self.data.obj.dat;",
	"}"
].join("\n");

const MOD_SOURCE = [
	'import { self } from "@cldmv/slothlet/runtime";',
	`import { play } from "${PLAY}";`,
	"",
	"/** Runs the sequence on the api as this module. */",
	"export function steps(name) {",
	"\treturn play(self, name);",
	"}",
	"",
	"/** Opens a run.self from module code and runs the sequence on the view. */",
	"export function inOwnRun(name) {",
	"\treturn self.slothlet.context.run.self({}, (view) => play(view, name));",
	"}",
	"",
	"const attempt = (step) => {",
	"\ttry {",
	"\t\treturn { ok: step() };",
	"\t} catch (error) {",
	"\t\treturn { threw: error?.code ?? error?.constructor?.name };",
	"\t}",
	"};",
	"",
	"/** Two definitions of one member, the second naming one field, and the removal of the member. */",
	"export function partials() {",
	"\tconst out = {};",
	'\tout.first = attempt(() => Object.defineProperty(self.data.obj, "acc", { value: 5, writable: true, configurable: true }) === self.data.obj);',
	'\tout.second = attempt(() => Object.defineProperty(self.data.obj, "acc", { enumerable: false }) === self.data.obj);',
	"\tout.deleted = attempt(() => delete self.data.obj.acc);",
	'\tout.holds = attempt(() => "acc" in self.data.obj);',
	"\treturn out;",
	"}",
	"",
	"/** A write the rules judge at the member's own path: answered as accepted or as the code that refused it. */",
	"export async function write(value) {",
	"\ttry {",
	"\t\tself.data.obj.dat = value;",
	'\t\treturn "accepted";',
	"\t} catch (error) {",
	"\t\treturn error?.code ?? error?.constructor?.name;",
	"\t}",
	"}",
	"",
	"/** A read of the member the write rules cover. */",
	"export function read() {",
	"\treturn self.data.obj.dat;",
	"}",
	"",
	"/** A member the module makes, stored on the instance, then written below. */",
	"export function made() {",
	"\tconst made = { n: 1 };",
	"\tself.data.obj.made = made;",
	"\tself.data.obj.made.n = 3;",
	"\treturn [made.n, self.data.obj.made.n].join();",
	"}",
	"",
	"/** The same, with a write made back on the made object itself. */",
	"export function madeBack() {",
	"\tconst made = { n: 1 };",
	"\tself.data.obj.made = made;",
	"\tself.data.obj.made.n = 3;",
	"\tmade.n = 4;",
	"\treturn [made.n, self.data.obj.made.n].join();",
	"}"
].join("\n");

const matrix = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

/**
 * The rules: a write grant on the data subtree, and a deny on `data.obj` when asked.
 * @param {boolean} deny - Whether `data.obj` is denied to the module.
 * @returns {Array<object>} The rules.
 */
const rules = (deny) => [
	{ caller: "mod.**", target: "data.**:write", effect: "allow" },
	...(deny ? [{ caller: "mod.**", target: "data.obj", effect: "deny" }] : [])
];

// The steps are written before the test imports them; the rest of the fixture is written once the file runs.
rmSync(ROOT, { recursive: true, force: true });
mkdirSync(path.join(ROOT, "lib"), { recursive: true });
writeFileSync(path.join(ROOT, "lib", "play.mjs"), PLAY_SOURCE);

beforeAll(() => {
	mkdirSync(path.join(BASE, "data"), { recursive: true });
	writeFileSync(path.join(BASE, "data", "obj.mjs"), OBJ_SOURCE + "\n");
	writeFileSync(path.join(BASE, "mod.mjs"), MOD_SOURCE + "\n");
	writeFileSync(path.join(BASE, "mob.mjs"), MOB_SOURCE + "\n");
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const { SEQUENCES, play } = await import(PLAY);

let twins = 0;
/**
 * A plain object holding what the api's `data.obj` holds, with the api's shape around it.
 * @returns {Promise<object>} The plain stand-in for the api.
 */
const plainApi = async () => ({ data: { obj: (await import(`${OBJ}?twin=${twins++}`)).default } });

/**
 * The answers of the same steps on a plain object outside any run.
 * @param {string} name - The sequence.
 * @returns {Promise<object>} The answers.
 */
const twinAnswers = async (name) => JSON.parse(JSON.stringify(play(await plainApi(), name)));

/**
 * What a run may not change of the instance: its keys and plain members, as the instance holds them.
 * @param {object} api - The api.
 * @returns {string} The members, serialized.
 */
const instanceState = (api) =>
	JSON.stringify({
		keys: Reflect.ownKeys(api.data.obj).map(String),
		dat: api.data.obj.dat,
		child: api.data.obj.child.n,
		arr: [...api.data.obj.arr],
		root: Reflect.ownKeys(api).includes("nu")
	});

/** The ways code reaches the node in a run: each takes the api and the sequence's name and answers the steps' answers. */
const FLOWS = {
	"context.run, module code": (api, name) => api.slothlet.context.run({}, () => api.mod.steps(name)),
	"context.scope, module code": (api, name) =>
		api.slothlet.context.scope({ context: {}, isolation: "full", fn: () => api.mod.steps(name) }),
	"run.self, the host's view": (api, name) => api.slothlet.context.run.self({}, (view) => play(view, name)),
	"run.self, module code": (api, name) => api.slothlet.context.run.self({}, () => api.mod.steps(name)),
	"run.self a module opens": (api, name) => api.mod.inOwnRun(name),
	"a run inside a run": (api, name) =>
		api.slothlet.context.run.self({}, () => api.slothlet.context.run.self({}, (view) => play(view, name))),
	"a module's run inside a run": (api, name) => api.slothlet.context.run({}, () => api.slothlet.context.run({}, () => api.mod.steps(name)))
};

/**
 * Boot the fixture with the node and the module loaded.
 * @param {{mode: string, runtime: string}} config - The load mode and the runtime.
 * @param {boolean} deny - Whether `data.obj` is denied to the module.
 * @returns {Promise<object>} The api.
 */
const boot = async ({ mode, runtime }, deny) => {
	const api = await slothlet({
		base: BASE,
		mode,
		runtime,
		silent: true,
		permissions: { mode: "on", policy: "allow", rules: rules(deny) }
	});
	await api.data.obj;
	await api.mod;
	return api;
};

/**
 * Boot the fixture with rules of the caller's own, and the modules the rules name loaded.
 * @param {{mode: string, runtime: string}} config - The load mode and the runtime.
 * @param {Array<object>} given - The rules.
 * @returns {Promise<object>} The api.
 */
const bootRules = async ({ mode, runtime }, given) => {
	const api = await slothlet({
		base: BASE,
		mode,
		runtime,
		silent: true,
		permissions: { mode: "on", policy: "allow", rules: given }
	});
	await api.data.obj;
	await api.mod;
	await api.mob;
	return api;
};

describe.each(matrix)("a define in a run is kept as the merged member > $mode / $runtime", (config) => {
	describe.each(Object.entries(FLOWS))("%s", (_flow, open) => {
		it.each(
			Object.keys(SEQUENCES).filter(
				(name) => (SEQUENCES[name].onlyIn ?? [_flow]).includes(_flow) && !(SEQUENCES[name].notIn ?? []).includes(_flow)
			)
		)("%s answers as the plain object does, and the instance is untouched", async (name) => {
			const api = await boot(config, false);
			const before = instanceState(api);
			const answers = JSON.parse(JSON.stringify(await open(api, name)));
			expect(answers).toEqual(await twinAnswers(name));
			expect(instanceState(api)).toEqual(before);
			await api.shutdown();
		});
	});

	describe("a run that has a tree of its own", () => {
		/**
		 * Steps the run takes after an `api.add` gave it a tree of its own, each as a list of calls on the object.
		 * @type {Record<string, {before: Array<Function>, after: Array<Function>}>}
		 */
		const STEPS = {
			"writable false, then writable true, then an assignment": {
				before: [(o) => Object.defineProperty(o, "dat", { value: 1, writable: false, configurable: true })],
				after: [(o) => Object.defineProperty(o, "dat", { writable: true }), (o) => (o.dat = 9)]
			},
			"a getter, then a setter, then an assignment": {
				before: [(o) => Object.defineProperty(o, "g", { get: () => "G", configurable: true })],
				after: [
					(o) =>
						Object.defineProperty(o, "g", {
							set(v) {
								o.seen = v;
							}
						}),
					(o) => (o.g = 4)
				]
			},
			"not enumerable, then enumerable, then an assignment": {
				before: [(o) => Object.defineProperty(o, "dat", { enumerable: false })],
				after: [(o) => Object.defineProperty(o, "dat", { enumerable: true }), (o) => (o.dat = 7)]
			},
			"writable false, then a delete, then an assignment": {
				before: [(o) => Object.defineProperty(o, "dat", { writable: false })],
				after: [(o) => delete o.dat, (o) => (o.dat = 9)]
			},
			"a freeze": { before: [], after: [(o) => Object.freeze(o)] },
			"a seal": { before: [(o) => Object.defineProperty(o, "dat", { enumerable: false })], after: [(o) => Object.seal(o)] },
			"a partial define of an accessor under a module's run": {
				before: [(o) => Object.defineProperty(o, "acc", { enumerable: false })],
				after: [
					(o) => Object.defineProperty(o, "acc", { configurable: false }),
					(o) => Object.defineProperty(o, "acc", { enumerable: true })
				]
			},
			"a write before the add reads after it": {
				before: [(o) => (o.dat = 2)],
				after: [(o) => o.dat]
			},
			"a define before the add reads after it": {
				before: [(o) => Object.defineProperty(o, "nu", { value: 5, enumerable: true })],
				after: [(o) => o.nu, (o) => "nu" in o]
			},
			"a delete before the add stays after it": {
				before: [(o) => delete o.dat],
				after: [(o) => o.dat]
			},
			"a key the run adds lists after the add": {
				before: [(o) => (o.nu = 2)],
				after: [(o) => Reflect.ownKeys(o).map(String).join()]
			},
			"an object member made read-only reads its member after the add": {
				before: [(o) => Object.defineProperty(o, "child", { writable: false })],
				after: [(o) => o.child.n]
			}
		};
		const settle = (object, calls) => {
			const out = [];
			for (const call of calls) {
				try {
					out.push({ ok: String(call(object)) });
				} catch (error) {
					out.push({ threw: error?.code ?? error?.constructor?.name });
				}
			}
			const seen = {};
			for (const key of ["dat", "g", "acc"]) {
				const held = Object.getOwnPropertyDescriptor(object, key);
				seen[key] =
					held === undefined
						? null
						: { enumerable: held.enumerable, configurable: held.configurable, kind: "value" in held ? "data" : "accessor" };
			}
			return { out, seen, frozen: Object.isFrozen(object), sealed: Object.isSealed(object) };
		};
		it.each(Object.entries(STEPS))("%s answers as the plain object does", async (_name, { before, after }) => {
			const api = await boot(config, false);
			const twin = (await plainApi()).data.obj;
			const wanted = JSON.parse(JSON.stringify({ before: settle(twin, before), after: settle(twin, after) }));
			const got = JSON.parse(
				JSON.stringify(
					await api.slothlet.context.run.self({}, async (view) => {
						const first = settle(view.data.obj, before);
						await view.slothlet.api.add("extra", { x: 1 });
						return { before: first, after: settle(view.data.obj, after) };
					})
				)
			);
			expect(got).toEqual(wanted);
			await api.shutdown();
		});
	});

	describe("a run opened inside a run", () => {
		it("a member the outer run made read-only can be deleted and written again in the inner run", async () => {
			const api = await boot(config, false);
			const twin = (await plainApi()).data.obj;
			Object.defineProperty(twin, "dat", { writable: false });
			delete twin.dat;
			twin.dat = 5;
			const got = await api.slothlet.context.run.self({}, (outer) => {
				Object.defineProperty(outer.data.obj, "dat", { writable: false });
				return api.slothlet.context.run.self({}, (inner) => {
					delete inner.data.obj.dat;
					inner.data.obj.dat = 5;
					return inner.data.obj.dat;
				});
			});
			expect(got).toEqual(twin.dat);
			await api.shutdown();
		});

		it("a partial define of an object member leaves the instance's member as it was", async () => {
			const api = await boot(config, false);
			api.slothlet.context.run.self({}, () =>
				api.slothlet.context.run.self({}, (inner) => {
					Object.defineProperty(inner.data.obj, "child", { enumerable: false });
					inner.data.obj.child.n = 2;
				})
			);
			expect(api.data.obj.child.n).toBe(1);
			await api.shutdown();
		});
	});

	describe("under a deny on the node", () => {
		const OPENERS = {
			"a run": (api) => api.slothlet.context.run({}, () => api.mod.partials()),
			"a run inside a run": (api) => api.slothlet.context.run({}, () => api.slothlet.context.run({}, () => api.mod.partials()))
		};
		it.each(Object.entries(OPENERS))("a second partial define in %s keeps the member the first made", async (_name, open) => {
			const api = await boot(config, true);
			const answers = JSON.parse(JSON.stringify(await open(api)));
			expect(answers).toEqual({ first: { ok: true }, second: { ok: true }, deleted: { ok: true }, holds: { ok: false } });
			await api.shutdown();
		});
	});

	describe("under a deny on the member's write", () => {
		const RULES = [
			{ caller: "mob.**", target: "data.**:write", effect: "allow" },
			{ caller: "mod.**", target: "data.obj.dat:write", effect: "deny" }
		];
		it("a write the host made first holds, and the module's denied write is refused", async () => {
			const api = await bootRules(config, RULES);
			const answers = await api.slothlet.context.run.self({}, async (view) => {
				view.data.obj.dat = 5;
				return [await view.mod.write(9), await view.mod.read(), view.data.obj.dat];
			});
			expect(answers).toEqual(["PERMISSION_DENIED", 5, 5]);
			await api.shutdown();
		});

		it("a write another module made first holds, and the denied write is refused", async () => {
			const api = await bootRules(config, RULES);
			const answers = await api.slothlet.context.run({}, async () => [
				await api.mob.write(5),
				await api.mod.write(9),
				await api.mob.read()
			]);
			expect(answers).toEqual(["accepted", "PERMISSION_DENIED", 5]);
			await api.shutdown();
		});

		it("a denied write with nothing written first is refused", async () => {
			const api = await bootRules(config, RULES);
			const answers = await api.slothlet.context.run({}, async () => [await api.mod.write(9), await api.mod.read()]);
			expect(answers).toEqual(["PERMISSION_DENIED", 1]);
			await api.shutdown();
		});

		it("a denied write outside a run is refused", async () => {
			const api = await bootRules(config, RULES);
			expect(await api.mod.write(9)).toEqual("PERMISSION_DENIED");
			await api.shutdown();
		});
	});

	describe("an object the run made", () => {
		const OPENERS = {
			"the host's view": (api) =>
				api.slothlet.context.run.self({}, (view) => {
					const made = { n: 1 };
					view.data.obj.made = made;
					view.data.obj.made.n = 3;
					return [made.n, view.data.obj.made.n].join();
				}),
			"module code": (api) => api.slothlet.context.run({}, () => api.mod.made()),
			"module code, written back": (api) => api.slothlet.context.run({}, () => api.mod.madeBack())
		};
		it.each(Object.entries(OPENERS))("a write below it reaches it in %s", async (_name, open) => {
			const api = await boot(config, false);
			const answers = await open(api);
			expect(answers).toEqual(_name === "module code, written back" ? "4,4" : "3,3");
			await api.shutdown();
		});
	});

	describe("two definitions across runs", () => {
		const attempt = (step) => {
			try {
				return { ok: step() };
			} catch (error) {
				return { threw: error?.code ?? error?.constructor?.name };
			}
		};
		/**
		 * The two-step shapes a run's merge must answer as plain JS does: each steps the first definition, the second
		 * one, then a read (the last case's read is the write plain JS refuses).
		 * @type {Record<string, {first: Function, second: Function, read: Function}>}
		 */
		const CASES = {
			"a symbol member made writable, then read-only": {
				first: (o) => attempt(() => Object.defineProperty(o, Symbol.for("run-define-f1"), { value: 5, writable: true }) === o),
				second: (o) => attempt(() => Object.defineProperty(o, Symbol.for("run-define-f1"), { writable: false }) === o),
				read: (o) => attempt(() => o[Symbol.for("run-define-f1")])
			},
			"a new member made not writable, then not configurable": {
				first: (o) => attempt(() => Object.defineProperty(o, "f2", { value: 5, writable: false, enumerable: true }) === o),
				second: (o) => attempt(() => Object.defineProperty(o, "f2", { configurable: false }) === o),
				read: (o) => attempt(() => o.f2)
			},
			"data made not enumerable and fixed, then given a value": {
				first: (o) => attempt(() => Object.defineProperty(o, "dat", { enumerable: false, configurable: false }) === o),
				second: (o) => attempt(() => Object.defineProperty(o, "dat", { value: 5, writable: false }) === o),
				read: (o) => attempt(() => o.dat)
			},
			"a member holding a function, made read-only, then a write": {
				first: (o) => attempt(() => Object.defineProperty(o, "f4", { value: () => "F", writable: true, configurable: false }) === o),
				second: (o) => attempt(() => Object.defineProperty(o, "f4", { writable: false }) === o),
				read: (o) => attempt(() => (o.f4 = 9))
			}
		};
		const OPENERS = {
			"in one run": (api, steps) =>
				api.slothlet.context.run.self({}, (view) => [steps.first(view.data.obj), steps.second(view.data.obj), steps.read(view.data.obj)]),
			"the second in an inner run": (api, steps) =>
				api.slothlet.context.run.self({}, (outer) => {
					const first = steps.first(outer.data.obj);
					return api.slothlet.context.run.self({}, (inner) => [first, steps.second(inner.data.obj), steps.read(inner.data.obj)]);
				})
		};
		it.each(Object.entries(OPENERS))("%s answer as the plain object does", async (_name, open) => {
			const api = await boot(config, false);
			for (const steps of Object.values(CASES)) {
				const twin = (await plainApi()).data.obj;
				const wanted = JSON.parse(JSON.stringify([steps.first(twin), steps.second(twin), steps.read(twin)]));
				const got = JSON.parse(JSON.stringify(await open(api, steps)));
				expect(got).toEqual(wanted);
			}
			await api.shutdown();
		});
	});
});
