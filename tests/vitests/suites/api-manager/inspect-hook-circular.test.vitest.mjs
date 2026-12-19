/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/api-manager/inspect-hook-circular.test.vitest.mjs
 *	@Date: 2026-12-12T12:21:48-08:00 (1797106908)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T13:02:50-08:00 (1797109370)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A hook that returns `this` on a plain object or a function that refers back to itself prints as the
 * object does (#1395): the repeat is marked, `{ depth: null }` ends, and several back-references do not multiply the
 * output. Every expected text comes from a twin made by the same factory.
 */

import util from "node:util";
import path from "node:path";
import { mkdir, writeFile, rm } from "node:fs/promises";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const C = Symbol.for("nodejs.util.inspect.custom");

/** One factory per shape. */
const make = {
	self_: () => {
		const o = {
			a: 1,
			[C]() {
				return this;
			}
		};
		o.self = o;
		return o;
	},
	family: () => {
		const parent = {
			name: "p",
			kids: [],
			[C]() {
				return this;
			}
		};
		for (let i = 0; i < 4; i++) parent.kids.push({ id: i, parent, up: parent, root: parent });
		parent.me = parent;
		parent.again = parent;
		return parent;
	},
	fnSelf: () => {
		const f = Object.assign(function f() {}, {
			m: 1,
			[C]() {
				return this;
			}
		});
		f.self = f;
		return f;
	},
	nested: () => {
		const outer = {
			in: {
				[C]() {
					return this;
				},
				tag: 1
			}
		};
		outer.in.outer = outer;
		return outer;
	}
};

const ASKS = {
	"util.inspect": (value) => util.inspect(value),
	"depth null": (value) => util.inspect(value, { depth: null }),
	"depth 1": (value) => util.inspect(value, { depth: 1 }),
	"inside an array": (value) => util.inspect([value, value], { depth: null })
};

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime, name: `${mode} ${runtime}` })));

/**
 * An ask's outcome.
 * @param {function(): string} ask - The ask.
 * @returns {{ok: string}|{threw: string}} The outcome.
 */
function outcome(ask) {
	try {
		return { ok: ask() };
	} catch (error) {
		return { threw: error?.constructor?.name ?? String(error) };
	}
}

describe.each(CONFIGS)("a hook that returns this on a node that refers to itself (#1395) > $name", ({ mode, runtime }) => {
	let base;
	let api;

	beforeAll(async () => {
		base = path.join("tmp", "inspect-hook-circular", `${mode}-${runtime}-${process.pid}-${Date.now()}`);
		await mkdir(path.join(base, "v"), { recursive: true });
		for (const name of Object.keys(make)) {
			await writeFile(
				path.join(base, "v", `${name}.mjs`),
				`const C = Symbol.for("nodejs.util.inspect.custom");\nexport default (${make[name].toString()})();\n`,
				"utf8"
			);
		}
		api = await slothlet({ base, mode, runtime, silent: true });
		await api.v;
		for (const name of Object.keys(make)) {
			await api.v[name];
		}
	});

	afterAll(async () => {
		await api?.shutdown?.();
		await rm(base, { recursive: true, force: true });
	});

	for (const name of Object.keys(make)) {
		// An object with a cycle written onto the root is held as nodes copied from it, which unroll as deep as they are asked: that is
		// not the hook, and the rows hold the file's export.
		for (const placement of ["file"]) {
			for (const [label, ask] of Object.entries(ASKS)) {
				it(`${name} at ${placement}: ${label} prints as the twin does`, { timeout: 5000 }, () => {
					const node = api.v[name];
					expect(outcome(() => ask(node))).toEqual(outcome(() => ask(make[name]())));
				});
			}
		}
	}
});
