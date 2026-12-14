/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/unified-wrapper/accessor-fix-later-definitions.test.vitest.mjs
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
 * @fileoverview A definition made after a member was written, or made on an array's named member, completes from the member as it is, as on the plain object.
 * @description
 * Two groups of rows, each run on a plain twin and in a full run, a run inside one, a run three deep and module code's `self` in a run, on all four configs.
 *
 * - A named member an array holds (`list.d`) takes a sequence of partial definitions and a write, and each step answers as it does on the plain array.
 * - A non-enumerable member a run writes keeps its attributes through a later definition that names a value: `Object.keys` does not list it before or after.
 *
 * A third group is a member an outer run fixed, which an inner run defines without changing it: the outer run's view is described the same during and after.
 *
 * Fixture (written at run time): `config.mjs` exporting the object (built by `lib/steps.mjs`), `ops.mjs` running the steps through `self`.
 * @module tests/vitests/suites/unified-wrapper/accessor-fix-later-definitions
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import path from "node:path";
import { pathToFileURL } from "node:url";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "accessor-fix-later-definitions");
const BASE = path.join(ROOT, "api");
const STEPS = pathToFileURL(path.join(ROOT, "lib", "steps.mjs")).href;

const STEPS_SOURCE = `const attempt = (fn) => {
	try {
		return { ok: fn() };
	} catch (error) {
		return { threw: error.constructor.name };
	}
};

export const describeMember = (target, key) => {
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

class Box {
	constructor() {
		this.x = 7;
	}
}

export function makeConfig() {
	const list = [1, 2, 3];
	list.d = 1;
	const fn = function () {
		return 1;
	};
	const config = { list, fn, inst: new Box(), x: 7, q: 1 };
	for (const object of [config, list, fn, config.inst]) {
		Object.defineProperty(object, "hid", { value: 1, writable: true, enumerable: false, configurable: true });
	}
	return config;
}

export function runNamedOnArray(target) {
	const out = {};
	const reflect = (descriptor) => attempt(() => Reflect.defineProperty(target, "d", descriptor));
	out.hide = reflect({ enumerable: false });
	out.value = reflect({ value: 3 });
	out.write = attempt(() => {
		target.d = 4;
		return target.d;
	});
	out.fixed = reflect({ configurable: false });
	out.later = reflect({ value: 5 });
	out.readOnly = reflect({ writable: false });
	out.last = reflect({ value: 6 });
	out.described = describeMember(target, "d");
	out.listed = Object.keys(target).includes("d");
	return out;
}

export function runWrittenHidden(target) {
	const out = {};
	out.write = attempt(() => {
		target.hid = 5;
		return target.hid;
	});
	out.described = describeMember(target, "hid");
	out.define = attempt(() => Reflect.defineProperty(target, "hid", { value: 6 }));
	out.definedAs = describeMember(target, "hid");
	out.listed = Object.keys(target).includes("hid");
	out.readOnly = attempt(() => Reflect.defineProperty(target, "hid", { writable: false }));
	out.last = describeMember(target, "hid");
	out.listedAfter = Object.keys(target).includes("hid");
	return out;
}

export const STEPS_BY_NAME = { array: runNamedOnArray, hidden: runWrittenHidden };
`;

const OPS_SOURCE = `import { self } from "@cldmv/slothlet/runtime";
import { STEPS_BY_NAME } from "${STEPS}";

export async function steps(which, parts) {
	let at = self;
	for (const part of parts) at = at[part];
	return STEPS_BY_NAME[which](await at);
}
`;

mkdirSync(path.join(ROOT, "lib"), { recursive: true });
writeFileSync(path.join(ROOT, "lib", "steps.mjs"), STEPS_SOURCE);

beforeAll(() => {
	mkdirSync(BASE, { recursive: true });
	writeFileSync(path.join(BASE, "config.mjs"), `import { makeConfig } from "${STEPS}";\nexport default makeConfig();\n`);
	writeFileSync(path.join(BASE, "ops.mjs"), OPS_SOURCE);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const { makeConfig, describeMember, STEPS_BY_NAME } = await import(STEPS);

const configs = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
const routes = [
	["run", 1],
	["nested", 2],
	["nested three deep", 3],
	["self", -1]
];
const json = (value) => JSON.parse(JSON.stringify(value));

describe.each(configs)("a definition made after a write completes from the member as it is ($mode, $runtime)", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		if (api?.shutdown) await api.shutdown();
		api = null;
	});

	const reach = async (root, parts) => {
		let node = root;
		for (const part of parts) node = await node[part];
		return node;
	};

	describe.each([
		["a named member of an array", "array", ["list"]],
		["a non-enumerable member that was written", "hidden", [null, "list", "fn", "inst"]]
	])("%s", (_name, which, shapes) => {
		describe.each(shapes)("on %s", (shape) => {
			describe.each(routes)("through %s", (route, depth) => {
				it("answers as the plain object does", async () => {
					api = await slothlet({ base: BASE, mode, runtime, silent: true });
					const parts = shape === null ? ["config"] : ["config", shape];
					const plain = makeConfig();
					const twin = json(STEPS_BY_NAME[which](shape === null ? plain : plain[shape]));
					const open = (levels) =>
						api.slothlet.context.run.self({}, async (view) =>
							levels === 1 ? STEPS_BY_NAME[which](await reach(view, parts)) : open(levels - 1)
						);
					const answers = route === "self" ? await api.slothlet.context.run.self({}, () => api.ops.steps(which, parts)) : await open(depth);
					expect(json(answers)).toEqual(twin);
				});
			});
		});
	});

	describe.each([
		["nested", 2],
		["nested three deep", 3]
	])("a member an outer run fixed, defined again without a change by an inner run, through %s", (_route, depth) => {
		it("leaves the outer run's view of it as it was", async () => {
			api = await slothlet({ base: BASE, mode, runtime, silent: true });
			const plain = makeConfig();
			Object.defineProperty(plain, "q", { value: 1, writable: true, enumerable: true, configurable: false });
			const held = json(describeMember(plain, "q"));
			const seen = await api.slothlet.context.run.self({}, async (outer) => {
				const mine = await outer.config;
				Reflect.defineProperty(mine, "q", { configurable: false });
				const inside = async (levels) =>
					api.slothlet.context.run.self({}, async (view) => {
						if (levels > 1) return inside(levels - 1);
						const target = await view.config;
						const made = Reflect.defineProperty(target, "q", { value: 1, configurable: false });
						return { made, during: describeMember(mine, "q") };
					});
				const result = await inside(depth - 1);
				return { ...result, after: describeMember(mine, "q"), value: mine.q };
			});
			expect(json(seen)).toEqual({ made: true, during: held, after: held, value: 1 });
		});
	});
});
