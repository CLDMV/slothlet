/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-held-node-holder.test.vitest.mjs
 *	@Date: 2026-12-22T19:47:53-08:00 (1797997673)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T20:24:29-08:00 (1797999869)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A run's change to what it held reads back through the holder it was kept by, across a change the host
 * makes to the tree (#2027).
 *
 * @description
 * With the permission system on, a read the run's start state answers through a node made to stand for what the run
 * held. That node is the object it stands for to the run: a write on a node's member, a write below a node, a delete,
 * an array push, a prototype, a close, an accessor definition, a store at the root — each reads back as the run made
 * it, after the host adds a module, replaces the node's path, or replaces a root member, over run.self, scope and run,
 * eager and lazy, async and live, with the permission system absent, off, on and disabled. The expected answers are a
 * plain-JS twin's: what the run reads is the run's world's answer — the state as the run started it, plus the run's
 * writes, a host change during the run reaching the instance world only — and the instance's own state after the shape
 * is the instance world's.
 *
 * Fixture: written at `tmp/run-held-node-holder` by the suite, so the data, probe and mounted modules are the suite's
 * own.
 * @module tests/vitests/suites/context/run-held-node-holder
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "run-held-node-holder");
const BASE = path.join(ROOT, "api");
const EXT = path.join(ROOT, "ext");

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(path.join(BASE, "data"), { recursive: true });
	mkdirSync(path.join(BASE, "probe"), { recursive: true });
	mkdirSync(EXT, { recursive: true });
	writeFileSync(
		path.join(BASE, "data", "data.mjs"),
		[
			"export const box = { n: 1, inner: { m: 1 } };",
			"export const list = { items: [1, 2] };",
			"export function raw() {",
			"\treturn JSON.stringify({ box, list });",
			"}"
		].join("\n") + "\n"
	);
	writeFileSync(
		path.join(BASE, "probe", "probe.mjs"),
		[
			'import { self } from "@cldmv/slothlet/runtime";',
			"export function write(n) {",
			"\tself.data.box.n = n;",
			"}",
			"export function read() {",
			"\treturn self.data.box.n;",
			"}",
			"export function writeDeep(n) {",
			"\tself.data.box.inner.m = n;",
			"}",
			"export function readDeep() {",
			"\treturn self.data.box.inner.m;",
			"}",
			"export function defineAcc() {",
			'\tObject.defineProperty(self.data.box, "acc", {',
			"\t\tget() {",
			"\t\t\treturn this._x ?? 7;",
			"\t\t},",
			"\t\tset(x) {",
			"\t\t\tthis._x = x;",
			"\t\t},",
			"\t\tconfigurable: true,",
			"\t\tenumerable: true",
			"\t});",
			"\tself.data.box.acc = 3;",
			"}",
			"export function readAcc() {",
			"\treturn self.data.box.acc;",
			"}",
			"export function del() {",
			"\tdelete self.data.box.n;",
			"}",
			"export function has() {",
			'\treturn "n" in self.data.box;',
			"}",
			"export function push(x) {",
			"\tself.data.list.items.push(x);",
			"}",
			"export function items() {",
			"\treturn [...self.data.list.items];",
			"}",
			"export function proto() {",
			"\tObject.setPrototypeOf(self.data.box, { hi: 1 });",
			"}",
			"export function hi() {",
			"\treturn self.data.box.hi;",
			"}",
			"export function close() {",
			"\tObject.preventExtensions(self.data.box);",
			"}",
			"export function extensible() {",
			"\treturn Object.isExtensible(self.data.box);",
			"}",
			"export function setRoot(o) {",
			"\tself.top = o;",
			"}",
			"export function readRoot() {",
			"\treturn self.top?.a;",
			"}",
			"export function readRootG() {",
			"\treturn self.top.g;",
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
const KINDS = ["run.self", "scope", "run"];

/**
 * The toolkit a shape works with: reads and writes to what the run held, and the host's changes. One per kind: the
 * run's own through its view or the probe module, the host's through the instance.
 * @param {object} api - The instance.
 * @param {string} kind - "run.self", "scope" or "run".
 * @param {object} view - The run's view, for the view kinds.
 * @returns {object} The toolkit.
 */
function toolkitOf(api, kind, view) {
	const probe = api.probe;
	const byView =
		kind === "run"
			? null
			: {
					write: (n) => {
						view.data.box.n = n;
					},
					read: () => view.data.box.n,
					writeDeep: (n) => {
						view.data.box.inner.m = n;
					},
					readDeep: () => view.data.box.inner.m,
					defineAcc: () => {
						Object.defineProperty(view.data.box, "acc", {
							get() {
								return this._x ?? 7;
							},
							set(x) {
								this._x = x;
							},
							configurable: true,
							enumerable: true
						});
						view.data.box.acc = 3;
					},
					readAcc: () => view.data.box.acc,
					del: () => {
						delete view.data.box.n;
					},
					has: () => "n" in view.data.box,
					push: (x) => {
						view.data.list.items.push(x);
					},
					items: () => [...view.data.list.items],
					proto: () => {
						Object.setPrototypeOf(view.data.box, { hi: 1 });
					},
					hi: () => view.data.box.hi,
					close: () => {
						Object.preventExtensions(view.data.box);
					},
					extensible: () => Object.isExtensible(view.data.box),
					setRoot: (o) => {
						view.top = o;
					},
					readRoot: () => view.top?.a,
					readRootG: () => view.top.g
				};
	const t = byView ?? {
		write: (n) => probe.write(n),
		read: () => probe.read(),
		writeDeep: (n) => probe.writeDeep(n),
		readDeep: () => probe.readDeep(),
		defineAcc: () => probe.defineAcc(),
		readAcc: () => probe.readAcc(),
		del: () => probe.del(),
		has: () => probe.has(),
		push: (x) => probe.push(x),
		items: () => probe.items(),
		proto: () => probe.proto(),
		hi: () => probe.hi(),
		close: () => probe.close(),
		extensible: () => probe.extensible(),
		setRoot: (o) => probe.setRoot(o),
		readRoot: () => probe.readRoot(),
		readRootG: () => probe.readRootG()
	};
	// The host's changes, through the instance, whichever kind the run is.
	t.add = async () => api.slothlet.api.add("extra", EXT);
	t.replaceBelow = () => {
		api.data.box = { n: 5, inner: { m: 5 } };
	};
	t.replaceRoot = (o) => {
		api.top = o;
	};
	return t;
}

/**
 * The shapes. Each runs in the run and answers what the run saw. `add` shapes change nothing the instance holds; the
 * replace shape changes the node's member, which the instance's own state then shows.
 * @type {Array<{name: string, steps: function(object): Promise<*>}>}
 */
const SHAPES = [
	{
		name: "a write on a node's member, then a host add",
		steps: async (t) => {
			t.write(9);
			await t.add();
			return t.read();
		}
	},
	{
		name: "a write below a node, then a host add",
		steps: async (t) => {
			t.writeDeep(9);
			await t.add();
			return t.readDeep();
		}
	},
	{
		name: "an accessor the run defines on a node, then a host add",
		steps: async (t) => {
			t.defineAcc();
			await t.add();
			return t.readAcc();
		}
	},
	{
		name: "a delete on a node, then a host add",
		steps: async (t) => {
			t.del();
			await t.add();
			return t.has();
		}
	},
	{
		name: "a push to a node's array, then a host add",
		steps: async (t) => {
			t.push(3);
			await t.add();
			return json(t.items());
		}
	},
	{
		name: "a prototype the run gives a node, then a host add",
		steps: async (t) => {
			t.proto();
			await t.add();
			return t.hi();
		}
	},
	{
		name: "a close of a node, then a host add",
		steps: async (t) => {
			t.close();
			await t.add();
			return t.extensible();
		}
	},
	{
		name: "a write on a node's member the host replaces, with no add",
		steps: async (t) => {
			t.write(9);
			t.replaceBelow();
			return t.read();
		}
	},
	{
		name: "a store at the root the host replaces",
		steps: async (t) => {
			t.setRoot({ a: 9 });
			t.replaceRoot({ a: 2 });
			return t.readRoot();
		}
	},
	{
		name: "an accessor the run stores at the root, then a host add",
		steps: async (t) => {
			t.setRoot({
				get g() {
					return this._v ?? 1;
				},
				set g(x) {
					this._v = x;
				}
			});
			await t.add();
			return t.readRootG();
		}
	}
];

/**
 * The twin's toolkit: the same shapes on two plain worlds. A write the run makes lands in the run's world only; a host
 * change during the run lands in the instance's world only, as the run reads as of its start (a host change reaches the
 * instance, never the run's reads). A mount nothing, a host change a plain assignment.
 * @param {object} world - The run's world.
 * @param {object} instance - The instance's world.
 * @returns {object} The toolkit.
 */
function twinToolkit(world, instance) {
	return {
		write: (n) => {
			world.data.box.n = n;
		},
		read: () => world.data.box.n,
		writeDeep: (n) => {
			world.data.box.inner.m = n;
		},
		readDeep: () => world.data.box.inner.m,
		defineAcc: () => {
			Object.defineProperty(world.data.box, "acc", {
				get() {
					return this._x ?? 7;
				},
				set(x) {
					this._x = x;
				},
				configurable: true,
				enumerable: true
			});
			world.data.box.acc = 3;
		},
		readAcc: () => world.data.box.acc,
		del: () => {
			delete world.data.box.n;
		},
		has: () => "n" in world.data.box,
		push: (x) => {
			world.data.list.items.push(x);
		},
		items: () => [...world.data.list.items],
		proto: () => {
			Object.setPrototypeOf(world.data.box, { hi: 1 });
		},
		hi: () => world.data.box.hi,
		close: () => {
			Object.preventExtensions(world.data.box);
		},
		extensible: () => Object.isExtensible(world.data.box),
		setRoot: (o) => {
			world.top = o;
		},
		readRoot: () => world.top?.a,
		readRootG: () => world.top.g,
		add: async () => {},
		replaceBelow: () => {
			instance.data.box = { n: 5, inner: { m: 5 } };
		},
		replaceRoot: (o) => {
			instance.top = o;
		}
	};
}

describe.each(CONFIGS.map((config) => [config.mode, config.runtime, config.permissions]))(
	"a run's change to what it held reads back across a host change — $mode / $runtime / permissions $permissions",
	(mode, runtime, permissions) => {
		describe.each(KINDS)("%s", (kind) => {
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
					const world = { data: { box: { n: 1, inner: { m: 1 } }, list: { items: [1, 2] } } };
					const instanceWorld = { data: { box: { n: 1, inner: { m: 1 } }, list: { items: [1, 2] } } };
					const twin = await shape.steps(twinToolkit(world, instanceWorld));
					let real;
					if (kind === "run.self") {
						real = await api.slothlet.context.run.self({}, async (v) => shape.steps(toolkitOf(api, kind, v)));
					} else if (kind === "scope") {
						real = await api.slothlet.context.scope({
							context: {},
							self: true,
							fn: async (v) => shape.steps(toolkitOf(api, kind, v))
						});
					} else {
						real = await api.slothlet.context.run({}, async () => shape.steps(toolkitOf(api, kind, null)));
					}
					// The instance's own state after the shape is the instance world's: a run's write shows in the run only, a
					// host change in both.
					const instance = json({ box: api.data.box, list: api.data.list });
					expect(instance, `the instance's own state (${shape.name}, ${kind}, ${mode}/${runtime}, permissions ${permissions})`).toBe(
						json({ box: instanceWorld.data.box, list: instanceWorld.data.list })
					);
					expect(json(real), `${shape.name} (${kind}, ${mode}/${runtime}, permissions ${permissions})`).toEqual(json(twin));
				} finally {
					if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
				}
			});
		});
	}
);
