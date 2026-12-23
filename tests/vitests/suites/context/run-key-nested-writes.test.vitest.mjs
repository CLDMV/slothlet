/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-key-nested-writes.test.vitest.mjs
 *	@Date: 2026-12-22T20:24:22-08:00 (1797999862)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T23:08:11-08:00 (1798009691)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A key a run stored a node under reads what the runs around it wrote and what the node holds after its
 * path changes (#2241, #2242).
 *
 * @description
 * A run opened in another reads the node a key holds stacked on the views of the runs it is opened in, so the key and
 * the path read the same layers: what the outer run wrote, defined or deleted through the node reads through the key
 * the inner run stored (#2241), with a run key and with a node key, and what the inner run wrote through the node's
 * path reads through the key the outer run stored (#2242), three runs deep both ways. The key reads the node it holds
 * after the path was replaced or deleted, without reading the path again, so a getter on the path runs as a read of
 * the path runs, at two, three and five below the data node, with and without the outer run's tree built. Over eager
 * and lazy, async and live, with the permission system absent, off, on and disabled. The expected answers are plain
 * JS's: one object, so every reader of it reads every write made to it.
 *
 * Fixture: written at `tmp/run-key-nested-writes` by the suite, so the data module is the suite's own.
 * @module tests/vitests/suites/context/run-key-nested-writes
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "run-key-nested-writes");
const BASE = path.join(ROOT, "api");
const EXT = path.join(ROOT, "ext");

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(path.join(BASE, "data"), { recursive: true });
	mkdirSync(EXT, { recursive: true });
	writeFileSync(
		path.join(BASE, "data", "data.mjs"),
		[
			"export const box = { inner: { n: 1 } };",
			"export const d2 = { a: { inner: { n: 1 } } };",
			"export const d3 = { a: { b: { inner: { n: 1 } } } };",
			"export const d5 = { a: { b: { c: { d: { inner: { n: 1 } } } } } };",
			"export function raw() {",
			"\treturn JSON.stringify({ box, d2, d3, d5 });",
			"}"
		].join("\n") + "\n"
	);
	writeFileSync(path.join(EXT, "ext.mjs"), "export function ready() {\n\treturn true;\n}\n");
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const json = (x) => JSON.stringify(x);

// The permissions settings: none (no `permissions` config), off (`false`), on (the default-allow policy) and disabled.
const PERMISSIONS = {
	none: null,
	off: false,
	on: { mode: "on", policy: "allow", rules: [] },
	disabled: { mode: "disabled" }
};

const CONFIGS = [];
for (const mode of ["eager", "lazy"]) {
	for (const runtime of ["async", "live"]) {
		for (const permissions of Object.keys(PERMISSIONS)) CONFIGS.push({ mode, runtime, permissions });
	}
}

/**
 * The shapes. Each runs its nesting on the instance and answers what the run the shape ends in saw.
 * @type {Array<{name: string, steps: function(object): Promise<*>, want: string}>}
 */
const SHAPES = [
	{
		name: "a run key sees what the outer run wrote",
		want: "[9,9,7]",
		steps: async (api) =>
			api.slothlet.context.run.self({}, (o) => {
				o.data.box.inner.n = 9;
				o.data.box.top = 7;
				return api.slothlet.context.run.self({}, (w) => {
					w.x = w.data.box;
					return [w.x.inner.n, w.data.box.inner.n, w.x.top];
				});
			})
	},
	{
		name: "a node key sees what the outer run wrote",
		want: "[9,9]",
		steps: async (api) =>
			api.slothlet.context.run.self({}, (o) => {
				o.data.box.inner.n = 9;
				return api.slothlet.context.run.self({}, (w) => {
					w.data.h = w.data.box;
					return [w.data.h.inner.n, w.data.box.inner.n];
				});
			})
	},
	{
		name: "a run key sees what the outer run deleted and added",
		want: "[false,1]",
		steps: async (api) =>
			api.slothlet.context.run.self({}, (o) => {
				delete o.data.box.inner.n;
				o.data.box.added = 1;
				return api.slothlet.context.run.self({}, (w) => {
					w.x = w.data.box;
					return ["n" in w.x.inner, w.x.added];
				});
			})
	},
	{
		name: "a run key sees the accessor the outer run defined",
		want: "6",
		steps: async (api) =>
			api.slothlet.context.run.self({}, (o) => {
				Object.defineProperty(o.data.box, "acc", { get: () => 6, set: () => {}, configurable: true, enumerable: true });
				return api.slothlet.context.run.self({}, (w) => {
					w.x = w.data.box;
					return w.x.acc;
				});
			})
	},
	{
		name: "three runs deep, the outer run's write through a key of each",
		want: "[9,3,9,3]",
		steps: async (api) =>
			api.slothlet.context.run.self({}, (o) => {
				o.data.box.inner.n = 9;
				return api.slothlet.context.run.self({}, (m) => {
					m.y = m.data.box;
					m.data.box.mid = 3;
					return api.slothlet.context.run.self({}, (w) => {
						w.z = w.data.box;
						return [w.z.inner.n, w.z.mid, m.y.inner.n, m.y.mid];
					});
				});
			})
	},
	{
		name: "the outer run's key sees the inner run's path write",
		want: "9",
		steps: async (api) =>
			api.slothlet.context.run.self({}, (o) => {
				o.x = o.data.box;
				return api.slothlet.context.run.self({}, (w) => {
					w.data.box.inner.n = 9;
					return w.x.inner.n;
				});
			})
	},
	{
		name: "the outer run's node key sees the inner run's path write",
		want: "9",
		steps: async (api) =>
			api.slothlet.context.run.self({}, (o) => {
				o.data.h = o.data.box;
				return api.slothlet.context.run.self({}, (w) => {
					w.data.box.inner.n = 9;
					return w.data.h.inner.n;
				});
			})
	},
	{
		name: "three runs deep, the innermost run's path write through the outer run's key",
		want: "[9,9]",
		steps: async (api) =>
			api.slothlet.context.run.self({}, (o) => {
				o.x = o.data.box;
				return api.slothlet.context.run.self({}, (m) => {
					m.y = m.data.box;
					return api.slothlet.context.run.self({}, (w) => {
						w.data.box.inner.n = 9;
						return [w.x.inner.n, w.y.inner.n];
					});
				});
			})
	},
	{
		name: "a run key reads the node after the path was replaced",
		want: "[9,5]",
		steps: async (api) =>
			api.slothlet.context.run.self({}, (o) => {
				o.data.box.inner.n = 9;
				return api.slothlet.context.run.self({}, (w) => {
					w.x = w.data.box;
					w.data.box = { inner: { n: 5 } };
					return [w.x.inner.n, w.data.box.inner.n];
				});
			})
	},
	{
		name: "a run key reads and writes the node after the path was replaced",
		want: "[7,5,9]",
		steps: async (api) =>
			api.slothlet.context.run.self({}, (o) => {
				o.data.box.inner.n = 9;
				o.data.box.top = 9;
				return api.slothlet.context.run.self({}, (w) => {
					w.x = w.data.box;
					w.data.box = { inner: { n: 5 } };
					w.x.inner.n = 7;
					return [w.x.inner.n, w.data.box.inner.n, w.x.top];
				});
			})
	},
	{
		name: "a run key reads the node after the path was deleted",
		want: "9",
		steps: async (api) =>
			api.slothlet.context.run.self({}, (o) => {
				o.data.box.inner.n = 9;
				return api.slothlet.context.run.self({}, (w) => {
					w.x = w.data.box;
					delete w.data.box;
					return w.x.inner.n;
				});
			})
	},
	{
		name: "a getter on the path runs once per path read",
		want: "[9,9,9,2]",
		steps: async (api) => {
			let calls = 0;
			return api.slothlet.context.run.self({}, (o) => {
				const b = o.data.box;
				b.inner.n = 9;
				Object.defineProperty(o.data, "box", {
					get() {
						calls++;
						return b;
					},
					configurable: true,
					enumerable: true
				});
				return api.slothlet.context.run.self({}, (w) => {
					w.x = w.data.box;
					const first = w.x.inner.n;
					const second = w.x.inner.n;
					const at = w.data.box.inner.n;
					return [first, second, at, calls];
				});
			});
		}
	},
	{
		name: "a run key two below the data node reads the node after the path was replaced",
		want: "[9,5]",
		steps: async (api) =>
			api.slothlet.context.run.self({}, (o) => {
				o.data.d2.a.inner.n = 9;
				return api.slothlet.context.run.self({}, (w) => {
					w.x = w.data.d2.a;
					w.data.d2.a = { inner: { n: 5 } };
					return [w.x.inner.n, w.data.d2.a.inner.n];
				});
			})
	},
	{
		name: "a run key three below the data node reads the node after the path was replaced",
		want: "[9,5]",
		steps: async (api) =>
			api.slothlet.context.run.self({}, (o) => {
				o.data.d3.a.b.inner.n = 9;
				return api.slothlet.context.run.self({}, (w) => {
					w.x = w.data.d3.a.b;
					w.data.d3.a.b = { inner: { n: 5 } };
					return [w.x.inner.n, w.data.d3.a.b.inner.n];
				});
			})
	},
	{
		name: "a run key five below the data node reads the node after the path was replaced",
		want: "[9,5]",
		steps: async (api) =>
			api.slothlet.context.run.self({}, (o) => {
				o.data.d5.a.b.c.d.inner.n = 9;
				return api.slothlet.context.run.self({}, (w) => {
					w.x = w.data.d5.a.b.c.d;
					w.data.d5.a.b.c.d = { inner: { n: 5 } };
					return [w.x.inner.n, w.data.d5.a.b.c.d.inner.n];
				});
			})
	},
	{
		name: "a run key reads the node after the path was replaced, with the outer run's tree built",
		want: "[9,5]",
		steps: async (api) =>
			api.slothlet.context.run.self({}, async (o) => {
				await api.slothlet.api.add("ext1", EXT);
				o.data.box.inner.n = 9;
				return api.slothlet.context.run.self({}, (w) => {
					w.x = w.data.box;
					w.data.box = { inner: { n: 5 } };
					return [w.x.inner.n, w.data.box.inner.n];
				});
			})
	}
];

describe.each(CONFIGS.map((config) => [config.mode, config.runtime, config.permissions]))(
	"a key reads what the runs around it wrote — $mode / $runtime / permissions $permissions",
	(mode, runtime, permissions) => {
		it.each(SHAPES)("$name", async (shape) => {
			const api = await slothlet({
				base: BASE,
				mode,
				runtime,
				silent: true,
				...(PERMISSIONS[permissions] === null ? {} : { permissions: PERMISSIONS[permissions] })
			});
			try {
				await api.data.raw();
				const seen = await shape.steps(api);
				expect(json(seen), `${shape.name} (${mode}/${runtime}, permissions ${permissions})`).toBe(shape.want);
			} finally {
				if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
			}
		});
	}
);
