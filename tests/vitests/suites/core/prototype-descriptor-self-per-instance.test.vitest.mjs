/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/core/prototype-descriptor-self-per-instance.test.vitest.mjs
 *	@Date: 2026-12-18T22:50:21-08:00 (1797663021)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T00:01:08-08:00 (1797667268)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module's `self` describes the `prototype` of its own instance's api root, whatever other instances run in the process (#1652, #1653).
 * @description
 * Two instances run in one process, one after the other and in both orders. Each module's `self` lists and describes `prototype` as the host's api
 * of its own instance does, whichever kinds of root the instances have, through every runtime entry. A class root's `prototype` is described as a
 * class node describes it.
 *
 * Fixtures (written at run time): `<kind>/root.mjs` + `<kind>/probe.mjs` for each runtime entry.
 *
 * @module tests/vitests/suites/core/prototype-descriptor-self-per-instance
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "prototype-descriptor-self-per-instance");

const SOURCES = {
	function: `export default function root() {\n\treturn "root";\n}\nexport const helper = 1;\n`,
	arrow: `export default () => "root";\nexport const helper = 1;\n`,
	async: `export default async () => "root";\nexport const helper = 1;\n`,
	class: `export default class Root {\n\tstatic make() {\n\t\treturn 1;\n\t}\n}\nexport const helper = 1;\n`,
	object: `export default { value: 1 };\nexport const helper = 1;\n`
};
const TWINS = {
	function: () => function root() {},
	arrow: () => () => "root",
	async: () => async () => "root",
	class: () => class Root {},
	object: () => ({ value: 1 })
};
const shape = (o) => {
	const held = Object.getOwnPropertyDescriptor(o, "prototype");
	return (
		held && {
			writable: held.writable,
			enumerable: held.enumerable,
			configurable: held.configurable,
			hasValue: "value" in held,
			// The value the descriptor holds is the one the member reads.
			isRead: "value" in held ? held.value === o.prototype : undefined
		}
	);
};
// A class root's `prototype` is described as a class node's is, where the class itself reports it non-configurable (the documented
// class-node exception).
const expected = (kind) => {
	const twin = shape(TWINS[kind]());
	return kind === "class" ? { ...twin, configurable: true } : twin;
};
const entries = [
	{ entry: "runtime", runtime: "async" },
	{ entry: "runtime", runtime: "live" },
	{ entry: "runtime/async", runtime: "async" },
	{ entry: "runtime/live", runtime: "live" }
];
const modes = ["eager", "lazy"];
const pairs = [];
for (const other of ["arrow", "async", "class", "object"]) {
	pairs.push(["function", other], [other, "function"]);
}
pairs.push(["class", "arrow"], ["arrow", "class"]);

const probeSource = (entry) =>
	[
		`import { self } from "@cldmv/slothlet/${entry}";`,
		`export const describe = () => {`,
		`\tconst held = Object.getOwnPropertyDescriptor(self, "prototype");`,
		`\treturn held && { writable: held.writable, enumerable: held.enumerable, configurable: held.configurable, hasValue: "value" in held, isRead: "value" in held ? held.value === self.prototype : undefined };`,
		`};`,
		`export const keys = () => Reflect.ownKeys(self).includes("prototype");`,
		`export const has = () => Reflect.has(self, "prototype");`,
		``
	].join("\n");

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	for (const { entry } of entries) {
		for (const kind of Object.keys(SOURCES)) {
			const dir = path.join(ROOT, entry.replace("/", "-"), kind);
			mkdirSync(dir, { recursive: true });
			writeFileSync(path.join(dir, "root.mjs"), SOURCES[kind]);
			writeFileSync(path.join(dir, "probe.mjs"), probeSource(entry));
		}
	}
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const start = (entry, kind, mode, runtime, extra = {}) =>
	slothlet({ base: path.join(ROOT, entry.replace("/", "-"), kind), mode, runtime, silent: true, ...extra });

const answers = async (api, kind) => {
	const twin = TWINS[kind]();
	await api.helper;
	expect(shape(api)).toEqual(expected(kind));
	expect(await api.probe.describe()).toEqual(expected(kind));
	expect(await api.probe.keys()).toBe(Reflect.ownKeys(twin).includes("prototype"));
	expect(await api.probe.has()).toBe(Reflect.has(twin, "prototype"));
};

describe.each(entries)(
	"a module's self lists and describes prototype for its own instance's root ($entry, $runtime)",
	({ entry, runtime }) => {
		describe.each(modes)("%s", (mode) => {
			it.each(pairs)("%s root, then a %s root in the same process", async (first, second) => {
				const a = await start(entry, first, mode, runtime);
				const b = await start(entry, second, mode, runtime);
				try {
					await answers(a, first);
					await answers(b, second);
					await answers(a, first);
					await answers(b, second);
				} finally {
					await b.shutdown();
					await a.shutdown();
				}
			});
		});
	}
);

describe.each(entries)("a class root's prototype through self is a class node's ($entry, $runtime)", ({ entry, runtime }) => {
	describe.each(modes)("%s", (mode) => {
		it.each([
			["permissions off", {}],
			["permissions disabled", { permissions: { mode: "disabled" } }]
		])("%s", async (_label, extra) => {
			const api = await start(entry, "class", mode, runtime, extra);
			try {
				await answers(api, "class");
				expect(await api.probe.describe()).toEqual({
					writable: false,
					enumerable: false,
					configurable: true,
					hasValue: true,
					isRead: true
				});
			} finally {
				await api.shutdown();
			}
		});
	});
});
