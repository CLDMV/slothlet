/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-changes-one-key.test.vitest.mjs
 *	@Date: 2026-12-23T11:08:20-08:00 (1798052900)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T11:40:02-08:00 (1798054802)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What a run changed at a node reads back after the node loads, in the tree of a run above, and after the
 * host changes the tree meanwhile (#2027).
 *
 * @description
 * A run keeps a node's changes by one key, whichever way the node is read. The rows write in a run, then make what
 * hands the run another node for the same object: a lazy file loads, a run above has a tree of its own, or the host
 * removes or reloads a module while the run is open. The expected answers are plain JavaScript's: a run reads what it
 * wrote, the run above and the instance keep theirs.
 *
 * Fixture: written at `tmp/run-changes-one-key` by the suite.
 * @module tests/vitests/suites/context/run-changes-one-key
 */

import path from "node:path";
import { AsyncResource } from "node:async_hooks";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, beforeEach, afterAll, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { ____jsonWalkReads } from "#helpers/json-walk-reads";

const ROOT = path.join(process.cwd(), "tmp", "run-changes-one-key");
const BASE = path.join(ROOT, "api");
const EXT = path.join(ROOT, "ext");

const put = (file, lines) => {
	mkdirSync(path.dirname(file), { recursive: true });
	writeFileSync(file, `${lines.join("\n")}\n`);
};

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	put(path.join(BASE, "data", "data.mjs"), [
		"class Holder {",
		"\tconstructor() {",
		"\t\tthis.sub = { p: 1, list: [1] };",
		"\t}",
		"}",
		"export const inst = new Holder();",
		"export const box = { inner: { n: 1, p: 1, list: [1] } };",
		"export function ping() {",
		"\treturn 1;",
		"}"
	]);
	put(path.join(BASE, "fold", "leaf.mjs"), [
		"export const cfg = { c: { d: 1, p: 1, list: [1] } };",
		"export const alias = cfg;",
		"export function ping() {",
		"\treturn 1;",
		"}"
	]);
	put(path.join(BASE, "writer", "writer.mjs"), [
		'import { self } from "@cldmv/slothlet/runtime";',
		"export function writeAdded(value) {",
		"\tself.fold.leaf.added = value;",
		"}",
		"export function readAdded() {",
		"\treturn self.fold.leaf.added;",
		"}"
	]);
	put(path.join(EXT, "ext.mjs"), ["export const mounted = true;"]);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const RULES = [{ caller: "writer.**", target: "**:write", effect: "allow" }];
const PERMISSIONS = {
	"permissions off": undefined,
	"permissions precise": { mode: "on", policy: "allow", rules: RULES },
	"permissions fast": { mode: "on", policy: "allow", rules: RULES, caller: { attribution: "fast" } }
};

// One change each, made on an object `o` and read back from it: what the run reads after, and what everything else
// reads.
const OPS = {
	write: {
		act: (o) => {
			o.p = 5;
		},
		read: (o) => o.p,
		changed: 5,
		kept: 1
	},
	define: {
		act: (o) => {
			Object.defineProperty(o, "q", { value: 5, configurable: true, enumerable: true, writable: true });
		},
		read: (o) => o.q,
		changed: 5,
		kept: undefined
	},
	delete: {
		act: (o) => {
			delete o.p;
		},
		read: (o) => "p" in o,
		changed: false,
		kept: true
	},
	push: {
		act: (o) => {
			o.list.push(5);
		},
		read: (o) => [...o.list],
		changed: [1, 5],
		kept: [1]
	},
	prototype: {
		act: (o) => {
			Object.setPrototypeOf(o, { hi: 5 });
		},
		read: (o) => o.hi,
		changed: 5,
		kept: undefined
	}
};
// The object each scenario changes: below a class instance, below a plain export, below a file that loads on first use.
const TARGETS = {
	instance: (v) => v.data.inst.sub,
	plain: (v) => v.data.box.inner,
	leaf: (v) => v.fold.leaf.cfg.c
};

describe.each(["eager", "lazy"])("what a run changed is kept by one key (%s)", (mode) => {
	describe.each(["async", "live"])("%s", (runtime) => {
		describe.each(Object.keys(PERMISSIONS))("%s", (permissions) => {
			let api;
			let outside;
			beforeEach(async () => {
				api = await slothlet({ base: BASE, mode, runtime, silent: true, permissions: PERMISSIONS[permissions] });
				const host = new AsyncResource("run-changes-one-key");
				outside = (fn) => host.runInAsyncScope(fn);
			});
			afterEach(async () => {
				await api?.slothlet.shutdown();
				api = null;
			});

			it("a write made before the file loads reads back after it", async () => {
				await api.slothlet.context.run.self({}, async (self) => {
					self.fold.leaf.added = 5;
					await api.fold.leaf.ping();
					expect(self.fold.leaf.added).toBe(5);
				});
				await api.fold.leaf.ping();
				expect("added" in api.fold.leaf).toBe(false);
			});

			it("a module's write made before the file loads reads back after it, in a nested run too", async () => {
				await api.slothlet.context.run({}, async () => {
					await api.writer.writeAdded(5);
					await api.fold.leaf.ping();
					expect(await api.writer.readAdded()).toBe(5);
					await api.slothlet.context.run({}, async () => {
						expect(await api.writer.readAdded()).toBe(5);
					});
				});
			});

			it("a write made before the file loads reads back through the other name the file gives the object", async () => {
				await api.slothlet.context.run.self({}, async (self) => {
					self.fold.leaf.cfg.c.d = 5;
					await api.fold.leaf.ping();
					expect(self.fold.leaf.alias.c.d).toBe(5);
					expect(self.fold.leaf.cfg.c.d).toBe(5);
				});
				expect(await api.fold.leaf.cfg.c.d).toBe(1);
			});

			it("a write below a class instance reads back in a run opened in a run with a tree of its own", async () => {
				await api.data.ping();
				await api.slothlet.context.run.self({}, async (outer) => {
					await outer.slothlet.api.add("ext", EXT);
					await outer.data.ping();
					await api.slothlet.context.run.self({}, async (inner) => {
						inner.data.inst.sub.p = 5;
						expect(inner.data.inst.sub.p).toBe(5);
					});
					expect(outer.data.inst.sub.p).toBe(1);
				});
				expect(api.data.inst.sub.p).toBe(1);
			});

			it("a node the run changed nothing in answers JSON from its own serializer, whatever else the run changed", async () => {
				await api.data.ping();
				await api.slothlet.context.run.self({}, async (self) => {
					self.data.inst.sub.p = 5;
					const before = ____jsonWalkReads();
					expect(JSON.stringify(self.data.box)).toBe('{"inner":{"n":1,"p":1,"list":[1]}}');
					expect(____jsonWalkReads() - before).toBe(0);
					self.data.box.inner.n = 5;
					expect(JSON.stringify(self.data.box)).toBe('{"inner":{"n":5,"p":1,"list":[1]}}');
				});
			});

			it.each(["remove", "reload"])("a nested write reads back after the host's %s of the module", async (change) => {
				await api.data.ping();
				await api.slothlet.context.run.self({}, async (self) => {
					self.held = self.data.box;
					self.data.box.inner.n = 5;
					await outside(() => api.slothlet.api[change]("data"));
					expect(self.data.box.inner.n).toBe(5);
					expect(self.held.inner.n).toBe(5);
				});
			});

			describe.each(Object.keys(OPS))("%s", (name) => {
				const op = OPS[name];

				it("a change made in a run opened in a run with a tree of its own stays in the inner run", async () => {
					await api.data.ping();
					await api.slothlet.context.run.self({}, async (outer) => {
						await outer.slothlet.api.add("ext", EXT);
						await outer.data.ping();
						await api.slothlet.context.run.self({}, async (inner) => {
							op.act(TARGETS.instance(inner));
							expect(op.read(TARGETS.instance(inner))).toEqual(op.changed);
						});
						expect(op.read(TARGETS.instance(outer))).toEqual(op.kept);
					});
					expect(op.read(TARGETS.instance(api))).toEqual(op.kept);
				});

				it("a change made through a plain export in a run opened in a run with a tree of its own stays in the inner run", async () => {
					await api.data.ping();
					await api.slothlet.context.run.self({}, async (outer) => {
						await outer.slothlet.api.add("ext", EXT);
						await api.slothlet.context.run.self({}, async (inner) => {
							op.act(TARGETS.plain(inner));
							expect(op.read(TARGETS.plain(inner))).toEqual(op.changed);
						});
						expect(op.read(TARGETS.plain(outer))).toEqual(op.kept);
					});
					expect(op.read(TARGETS.plain(api))).toEqual(op.kept);
				});

				// A call made on a member of a file that has not loaded is documented as await first, so a push has no row here.
				if (name !== "push") {
					it("a change made before the file loads reads back after it", async () => {
						await api.slothlet.context.run.self({}, async (self) => {
							op.act(TARGETS.leaf(self));
							await api.fold.leaf.ping();
							expect(op.read(TARGETS.leaf(self))).toEqual(op.changed);
						});
						await api.fold.leaf.ping();
						expect(op.read(TARGETS.leaf(api))).toEqual(op.kept);
					});
				}

				it("a change made through a key an outer run with a tree of its own stored reads back through the key and the path", async () => {
					await api.data.ping();
					await api.slothlet.context.run.self({}, async (outer) => {
						await outer.slothlet.api.add("ext", EXT);
						outer.k = outer.data.box;
						await api.slothlet.context.run.self({}, async (inner) => {
							op.act(inner.k.inner);
							expect(op.read(inner.k.inner)).toEqual(op.changed);
							expect(op.read(inner.data.box.inner)).toEqual(op.changed);
							expect(op.read(inner.k.inner)).toEqual(op.changed);
						});
						expect(op.read(outer.k.inner)).toEqual(op.kept);
						expect(op.read(outer.data.box.inner)).toEqual(op.kept);
					});
					expect(op.read(api.data.box.inner)).toEqual(op.kept);
				});

				it("a change made through that key reads back through the key and the path after the host removes the module", async () => {
					await api.data.ping();
					await api.slothlet.context.run.self({}, async (outer) => {
						await outer.slothlet.api.add("ext", EXT);
						outer.k = outer.data.box;
						await api.slothlet.context.run.self({}, async (inner) => {
							op.act(inner.k.inner);
							await outside(() => api.slothlet.api.remove("data"));
							expect(op.read(inner.k.inner)).toEqual(op.changed);
							expect(op.read(inner.data.box.inner)).toEqual(op.changed);
						});
						expect(op.read(outer.k.inner)).toEqual(op.kept);
					});
				});

				if (name !== "push") {
					it("a change made through that key before the file loads reads back through the key and the path after it", async () => {
						await api.slothlet.context.run.self({}, async (outer) => {
							await outer.slothlet.api.add("ext", EXT);
							outer.k = outer.fold.leaf.cfg;
							await api.slothlet.context.run.self({}, async (inner) => {
								op.act(inner.k.c);
								await api.fold.leaf.ping();
								expect(op.read(inner.k.c)).toEqual(op.changed);
								expect(op.read(inner.fold.leaf.cfg.c)).toEqual(op.changed);
							});
						});
						await api.fold.leaf.ping();
						expect(op.read(api.fold.leaf.cfg.c)).toEqual(op.kept);
					});
				}

				it.each(["remove", "reload"])("a change made in a run reads back after the host's %s of the module", async (change) => {
					await api.data.ping();
					await api.slothlet.context.run.self({}, async (self) => {
						self.held = TARGETS.plain(self);
						op.act(TARGETS.plain(self));
						await outside(() => api.slothlet.api[change]("data"));
						expect(op.read(TARGETS.plain(self))).toEqual(op.changed);
						expect(op.read(self.held)).toEqual(op.changed);
					});
				});
			});

			it("a write through a key reads back through the node's path and the other way", async () => {
				await api.data.ping();
				await api.slothlet.context.run.self({}, async (self) => {
					self.k = self.data.inst.sub;
					self.k.p = 5;
					expect(self.data.inst.sub.p).toBe(5);
					self.data.inst.sub.list.push(7);
					expect([...self.k.list]).toEqual([1, 7]);
				});
				expect(api.data.inst.sub.p).toBe(1);
			});

			it("a write through a key does not turn the serializer off for a node the run changed nothing in", async () => {
				await api.data.ping();
				await api.slothlet.context.run.self({}, async (self) => {
					self.k = self.data.inst.sub;
					self.k.p = 5;
					const before = ____jsonWalkReads();
					expect(JSON.stringify(self.data.box)).toBe('{"inner":{"n":1,"p":1,"list":[1]}}');
					expect(____jsonWalkReads() - before).toBe(0);
				});
			});

			it("a node that holds an object the run changed at another path serializes the change", async () => {
				await api.fold.leaf.ping();
				await api.slothlet.context.run.self({}, async (self) => {
					self.fold.leaf.cfg.c.d = 5;
					expect(JSON.parse(JSON.stringify(self.fold.leaf.alias)).c.d).toBe(5);
					expect(JSON.parse(JSON.stringify(self.fold.leaf)).cfg.c.d).toBe(5);
				});
				expect(JSON.parse(JSON.stringify(api.fold.leaf.alias)).c.d).toBe(1);
			});
		});
	});
});
