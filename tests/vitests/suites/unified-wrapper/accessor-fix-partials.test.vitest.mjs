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
 * The issue's own object (`{ x: 7, get ax() { return this.x; }, set ax(v) { this.x = v; } }`, exported from a file) takes partial definitions of
 * its accessor `ax` ({ enumerable: false }, { configurable: false }, { get }, { get, configurable: false }, { set: undefined, configurable: false },
 * { value }, { writable: false } and the like). Each row makes the same definition, then reads, writes, lists and deletes the member, on a plain twin
 * and on the node, through `api` and through a module's `self`, in eager and lazy, async and live.
 *
 * Fixture (written at run time): `config.mjs` exporting the object, `ops.mjs` running the steps through `self`, and `lib/steps.mjs` holding the
 * steps both sides run.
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
		return { threw: error instanceof TypeError ? "TypeError" : error.constructor.name };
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
import { runSteps } from "${STEPS}";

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
		`const config = {\n\tx: 7,\n\tget ax() {\n\t\treturn this.x;\n\t},\n\tset ax(value) {\n\t\tthis.x = value;\n\t}\n};\nexport default config;\n`
	);
	writeFileSync(path.join(BASE, "ops.mjs"), OPS_SOURCE);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const { runSteps, DEFINITIONS } = await import(STEPS);

/**
 * The twin of the exported object, fresh each time.
 * @returns {object} The object.
 */
function config() {
	return {
		x: 7,
		get ax() {
			return this.x;
		},
		set ax(value) {
			this.x = value;
		}
	};
}

const configs = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
const routes = ["api", "self"];
// The member is the issue's own accessor.
const KEY = "ax";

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
			const at = async (root) => await root.config;
			const parts = ["config"];
			if (route === "api") return JSON.parse(JSON.stringify(runSteps(await at(api), key, definition)));
			return JSON.parse(JSON.stringify(await api.ops.steps(parts, key, definition)));
		}

		describe.each(routes)("through %s", (route) => {
			// A definition that supplies a function and fixes the member in one step is refused and leaves the member as it was
			// (the plain object takes it); defining the accessor and then fixing it is the other tests' rows.
			const REFUSED_DEFINITION = "{ get, configurable: false }";
			it(`${REFUSED_DEFINITION} is refused and leaves the member as it was`, async () => {
				const answers = await through(route, KEY, REFUSED_DEFINITION);
				expect(answers.define).toEqual({ threw: "TypeError" });
				expect(answers.described).toEqual(answers.before);
				expect(answers.after).toEqual(answers.before);
				expect(answers.read).toEqual({ ok: 7 });
			});
			for (const definition of Object.keys(DEFINITIONS).filter((name) => name !== REFUSED_DEFINITION)) {
				it(`${definition} answers as the plain object's does`, async () => {
					const twin = JSON.parse(JSON.stringify(runSteps(config(), KEY, definition)));
					expect(await through(route, KEY, definition)).toEqual(twin);
				});
			}
		});
	}
);
