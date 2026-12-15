/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/core/assigned-object-define-fixed.test.vitest.mjs
 *	@Date: 2026-12-13T21:07:58-08:00 (1797224878)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
=======
 *	@Last modified time: 2026-12-14T19:24:03-08:00 (1797305043)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A definition that fixes a member of an object assigned below the root, and a new member it defines, take as on the plain object.
 * @description
 * An object assigned below the root answers a definition as the same definition of the plain object does: a definition that fixes an
 * existing member (`configurable: false`, whole or partial) is made once or refused as a whole, `Reflect.defineProperty` answers false where
 * the plain object's answer is false, a new member holding an object, a function or a class instance lists last, and a new member defined
 * with only a value is described non-configurable, non-writable and non-enumerable, also after the folder reloads. Each row makes the steps
 * on a plain twin and on the assigned object, at depths one to three, through `api`, through a module's `self` and through a node a module
 * kept, with the permission system off and on, in eager and lazy, async and live.
 *
 * Fixture (written at run time): `ns/file.mjs` exporting `{ held: { a: 1 } }`, `ops.mjs` running the steps through `self` or a node it kept,
 * and `lib/steps.mjs` holding the steps both sides run.
 *
 * @module tests/vitests/suites/core/assigned-object-define-fixed
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import path from "node:path";
import { pathToFileURL } from "node:url";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "assigned-object-define-fixed");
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
	if (which === "fix") {
		out.define = attempt(() => Object.defineProperty(target, "a", { value: 5, writable: false, enumerable: true, configurable: false }) === target);
		out.described = describeMember(target, "a");
		out.read = attempt(() => target.a);
		out.write = attempt(() => {
			target.a = 6;
			return target.a;
		});
		out.redefine = attempt(() => Object.defineProperty(target, "a", { value: 7 }) === target);
		out.reflect = attempt(() => Reflect.defineProperty(target, "a", { value: 7 }));
		out.same = attempt(() => Reflect.defineProperty(target, "a", { value: 5, writable: false, enumerable: true, configurable: false }));
		out.deleted = attempt(() => delete target.a);
		out.keys = Object.keys(target);
	} else if (which === "partial") {
		out.define = attempt(() => Object.defineProperty(target, "b", { configurable: false }) === target);
		out.described = describeMember(target, "b");
		out.read = attempt(() => target.b);
		out.write = attempt(() => {
			target.b = 9;
			return target.b;
		});
		out.reflect = attempt(() => Reflect.defineProperty(target, "b", { enumerable: false }));
		out.again = attempt(() => Reflect.defineProperty(target, "b", { configurable: true }));
		out.deleted = attempt(() => delete target.b);
		out.keys = Object.keys(target);
	} else if (which === "new") {
		out.object = attempt(() => Object.defineProperty(target, "o", { value: { v: 1 }, writable: true, enumerable: true, configurable: true }) === target);
		out.fn = attempt(() => Object.defineProperty(target, "f", { value: () => "f", writable: true, enumerable: true, configurable: true }) === target);
		out.instance = attempt(() => Object.defineProperty(target, "i", { value: new Box(), writable: true, enumerable: true, configurable: true }) === target);
		out.primitive = attempt(() => Object.defineProperty(target, "p", { value: 3, writable: true, enumerable: true, configurable: true }) === target);
		out.keys = Object.keys(target);
		out.read = attempt(() => [target.o.v, target.f(), target.i.boxed, target.p]);
		out.own = Reflect.ownKeys(target);
	} else if (which === "fixedobject") {
		out.object = attempt(() => Object.defineProperty(target, "q", { value: { v: 2 } }) === target);
		out.fn = attempt(() => Object.defineProperty(target, "r", { value: () => "r" }) === target);
		out.own = Reflect.ownKeys(target);
		out.described = [describeMember(target, "q"), describeMember(target, "r")];
		out.read = attempt(() => [target.q.v, target.r()]);
	} else if (which === "value") {
		out.define = attempt(() => Object.defineProperty(target, "n", { value: 1 }) === target);
		out.described = describeMember(target, "n");
		out.write = attempt(() => {
			target.n = 2;
			return target.n;
		});
		out.keys = Object.keys(target);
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
const routes = ["api", "self", "kept"];
const stepNames = ["fix", "partial", "new", "value", "fixedobject"];
const permissionModes = ["off", "on"];

/**
 * The shape the rows assign, fresh each time.
 * @returns {object} The shape.
 */
function shape() {
	return { a: 1, b: 2, c: 3 };
}

const { runSteps } = await import(STEPS);

describe.each(configs)(
	"a definition that fixes a member, and a new member, of an object assigned below the root ($mode, $runtime)",
	({ mode, runtime }) => {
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
		 * @param {string} route - `"api"`, `"self"` or `"kept"`.
		 * @param {string} which - The steps.
		 * @returns {Promise<object>} The answers.
		 */
		async function through(parts, route, which) {
			if (route === "api") {
				let at = api;
				for (const part of parts) at = at[part];
				return JSON.parse(JSON.stringify(runSteps(await at, which)));
			}
			return JSON.parse(JSON.stringify(await api.ops.steps("node", route, parts, which)));
		}

		describe.each(depths)("$name", ({ parts }) => {
			describe.each(permissionModes)("permissions %s", (permission) => {
				describe.each(routes)("through %s", (route) => {
					// With the permission system on, a read-only, non-configurable member holding an object or a function is refused in one
					// step (PERMISSION_MEMBER_FIXED_OBJECT), so that definition is held to the plain object's answer with it off only.
					it.each(stepNames.filter((name) => name !== "fixedobject" || permission === "off"))(
						"steps %s answer as the plain object's do",
						async (which) => {
							await assigned(parts, permission);
							const twin = JSON.parse(JSON.stringify(runSteps(shape(), which)));
							expect(await through(parts, route, which)).toEqual(twin);
						}
					);
				});
			});
		});

		it("a new member defined with only a value stays described as the plain object has it after the folder reloads", async () => {
			await assigned(["ns", "late"], "off");
			const node = await api.ns.late;
			Object.defineProperty(node, "n", { value: 1 });
			const plain = shape();
			Object.defineProperty(plain, "n", { value: 1 });
			const before = { ...Object.getOwnPropertyDescriptor(node, "n") };
			await api.slothlet.api.reload("ns");
			const after = { ...Object.getOwnPropertyDescriptor(await api.ns.late, "n") };
			expect(before).toEqual({ ...Object.getOwnPropertyDescriptor(plain, "n") });
			expect(after).toEqual({ ...Object.getOwnPropertyDescriptor(plain, "n") });
		});
	}
);
