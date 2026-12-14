/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/core/assigned-object-fixed-members.test.vitest.mjs
 *	@Date: 2026-12-14T03:00:00-08:00 (1797246000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-14T03:00:00-08:00 (1797246000)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An object assigned below the root keeps the non-configurable members it already had, described and refused as on the object itself.
 * @description
 * An object that already holds a non-configurable member (a data member, a read-only one, an accessor) is described by the node as the
 * object describes it, and a later definition, an assignment and a deletion of the member answer as plain JS does. Each row makes the
 * steps on a plain twin and on the assigned object, at depths one to three, through `api`, through a module's `self` and through a node a
 * module kept, with the permission system off and on, in eager and lazy, async and live.
 *
 * Fixture (written at run time): `ns/file.mjs` exporting `{ held: { a: 1 } }`, `ops.mjs` running the steps through `self` or a node it kept,
 * and `lib/steps.mjs` holding the steps both sides run.
 *
 * @module tests/vitests/suites/core/assigned-object-fixed-members
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import path from "node:path";
import { pathToFileURL } from "node:url";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "assigned-object-fixed-members");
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
		out.value = typeof held.value === "object" || typeof held.value === "function" ? typeof held.value : held.value;
	} else {
		out.get = typeof held.get;
		out.set = typeof held.set;
	}
	return out;
};

class Box {
	constructor() {
		this.boxed = 1;
	}
}

export function runSteps(target, which) {
	const out = {};
	out.described = ["k", "d", "g", "a", "w"].map((key) => describeMember(target, key));
	out.keys = Object.keys(target);
	out.own = Reflect.ownKeys(target);
	if (which === "refuse") {
		out.redefine = attempt(() => Object.defineProperty(target, "k", { value: 2 }) === target);
		out.reflect = attempt(() => Reflect.defineProperty(target, "k", { value: 2 }));
		out.same = attempt(() => Reflect.defineProperty(target, "k", { value: 1, enumerable: true }));
		out.write = attempt(() => {
			target.k = 3;
			return target.k;
		});
		out.deleted = attempt(() => delete target.k);
		out.deletedFixed = attempt(() => delete target.d);
		out.accessor = attempt(() => Reflect.defineProperty(target, "g", { get: () => 2 }));
		out.after = ["k", "d", "g"].map((key) => describeMember(target, key));
		// A member that is writable and non-configurable can be made read-only, and then takes no write.
		out.fixWritable = attempt(() => Reflect.defineProperty(target, "w", { writable: false }));
		out.afterFix = describeMember(target, "w");
		out.writeFixed = attempt(() => {
			target.w = 4;
			return target.w;
		});
	} else if (which === "configurable") {
		out.free = attempt(() => Object.defineProperty(target, "a", { value: 5, writable: true, enumerable: true, configurable: true }) === target);
		out.freeDescribed = describeMember(target, "a");
		out.freeDeleted = attempt(() => delete target.a);
	}
	return out;
}
`;

const OPS_SOURCE = `import { self } from "@cldmv/slothlet/runtime";
import { runSteps } from "${STEPS}";

const kept = {};

async function reach(parts) {
	let at = self;
	for (const part of parts) at = at[part];
	return await at;
}

export async function keep(name, parts) {
	kept[name] = await reach(parts);
}

export async function steps(name, route, parts, which) {
	const target = route === "kept" ? kept[name] : await reach(parts);
	return runSteps(target, which);
}
`;

mkdirSync(path.join(ROOT, "lib"), { recursive: true });
writeFileSync(path.join(ROOT, "lib", "steps.mjs"), STEPS_SOURCE);

beforeAll(() => {
	mkdirSync(path.join(BASE, "ns"), { recursive: true });
	writeFileSync(path.join(BASE, "ns", "file.mjs"), `export default {\n\theld: {\n\t\ta: 1\n\t}\n};\n`);
	writeFileSync(path.join(BASE, "ops.mjs"), OPS_SOURCE);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const configs = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
const depths = [
	{ name: "depth 1", parts: ["ns", "late"] },
	{ name: "depth 2", parts: ["ns", "file", "late"] },
	{ name: "depth 3", parts: ["ns", "file", "late", "mid"] }
];
const routes = ["api", "self", "kept", "run"];
const stepNames = ["refuse", "configurable"];
const permissionModes = ["off", "on"];

/**
 * The shape the rows assign, fresh each time.
 * @returns {object} The shape.
 */
function shape() {
	const object = { a: 1 };
	Object.defineProperty(object, "k", { value: 1, enumerable: true });
	Object.defineProperty(object, "d", { value: 2, writable: false, enumerable: false });
	Object.defineProperty(object, "w", { value: 3, writable: true, enumerable: true });
	Object.defineProperty(object, "g", {
		get() {
			return 7;
		},
		enumerable: true
	});
	return object;
}

const { runSteps } = await import(STEPS);

describe.each(configs)("the non-configurable members of an object assigned below the root ($mode, $runtime)", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		if (api?.shutdown) await api.shutdown();
		api = null;
	});

	/**
	 * Build the api, assign the shape at the depth, and keep the node for the module.
	 * @param {string[]} parts - The path.
	 * @param {string} permission - `"off"` or `"on"`.
	 * @returns {Promise<void>}
	 */
	async function assigned(parts, permission) {
		const options =
			permission === "on"
				? {
						permissions: {
							mode: "on",
							policy: "allow",
							rules: [
								{ caller: "**", target: "capability:code", effect: "allow" },
								{ caller: "ops.**", target: "ns.**:write", effect: "allow" }
							]
						}
					}
				: {};
		api = await slothlet({ base: BASE, mode, runtime, silent: true, ...options });
		if (parts.length === 4) {
			api.ns.file.late = {};
			(await api.ns.file.late).mid = shape();
		} else {
			let at = api;
			for (const part of parts.slice(0, -1)) at = at[part];
			at[parts[parts.length - 1]] = shape();
		}
		await api.ops.keep("node", parts);
	}

	/**
	 * Run the steps through one route on the assigned object.
	 * @param {string[]} parts - The path.
	 * @param {string} route - `"api"`, `"self"`, `"kept"` or `"run"`.
	 * @param {string} which - The steps.
	 * @returns {Promise<object>} The answers.
	 */
	async function through(parts, route, which) {
		if (route === "api") {
			let at = api;
			for (const part of parts) at = at[part];
			return JSON.parse(JSON.stringify(runSteps(await at, which)));
		}
		if (route === "run") {
			// The host's own view in a full run: the object was assigned before the run, and what the steps change stays in the run.
			const answers = await api.slothlet.context.run.self({}, async (view) => {
				let at = view;
				for (const part of parts) at = at[part];
				return runSteps(await at, which);
			});
			return JSON.parse(JSON.stringify(answers));
		}
		return JSON.parse(JSON.stringify(await api.ops.steps("node", route, parts, which)));
	}

	describe.each(depths)("$name", ({ parts }) => {
		describe.each(permissionModes)("permissions %s", (permission) => {
			describe.each(routes)("through %s", (route) => {
				it.each(stepNames)("steps %s answer as the plain object's do", async (which) => {
					await assigned(parts, permission);
					const twin = JSON.parse(JSON.stringify(runSteps(shape(), which)));
					expect(await through(parts, route, which)).toEqual(twin);
				});
			});
		});
	});

	it("describes an accessor with the node's own getter, not the module's", async () => {
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		const original = shape();
		const getter = Object.getOwnPropertyDescriptor(original, "g").get;
		api.ns.late = original;
		const node = await api.ns.late;
		const described = Object.getOwnPropertyDescriptor(node, "g");
		expect(described.get).not.toBe(getter);
		expect(described.get.call(node)).toBe(7);
	});
});
