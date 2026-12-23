/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-attribute-only-define-value.test.vitest.mjs
 *	@Date: 2026-12-22T15:27:27-08:00 (1797982047)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T18:22:27-08:00 (1797992547)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A definition that names only attributes keeps the member's value, as plain JS keeps it.
 * @description
 * `Object.defineProperty` on a member that exists changes only the attributes the descriptor names: the member keeps its
 * value, and the flags it names are updated. Inside a run, a definition that carries no `value`, `get` or `set` made the
 * member read `undefined` afterwards, as if it had been defined new with no value. The rows here read the member, its
 * nested members, what lists it and what describes it after such a definition, in a run and outside one, and compare a
 * plain object doing the same. A write after such a definition decides as one on the member the node holds, with the
 * flags the definition named set: read-only, the write is refused; writable, it lands and the member keeps those flags.
 * A definition that names `writable` over an accessor turns the member into data with no value, as plain JS builds one.
 *
 * Fixture (written at run time): `data/data.mjs`, `box` (with `inner.deep`, `inner.flat`), `other` (with `keep`),
 * `prim`, `holder` (with the getter `g`) and `fixed` (with the non-configurable `pinned`); `extra/extra.mjs` for the row
 * that gives the run a tree of its own.
 * @module tests/vitests/suites/run/run-attribute-only-define-value
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "run-attribute-only-define-value");

/**
 * Write the fixture into a folder of its own: the module's objects are shared by every instance that loads the same
 * file, so each load gets files of its own and no row sees what another changed.
 * @param {number} id - The load's number.
 * @returns {string} The folder.
 */
function writeFixture(id) {
	const BASE = path.join(ROOT, `api-${id}`);
	fixtureBase = BASE;
	mkdirSync(path.join(BASE, "data"), { recursive: true });
	mkdirSync(path.join(BASE, "extra"), { recursive: true });
	writeFileSync(
		path.join(BASE, "data", "data.mjs"),
		[
			"export const box = { inner: { deep: 1 }, flat: 2 };",
			"export const other = { keep: 3 };",
			"export const prim = 5;",
			"export const holder = (() => {",
			"\tconst held = { v: 1 };",
			'\tObject.defineProperty(held, "g", { get() { return 11; }, enumerable: true, configurable: true });',
			"\treturn held;",
			"})();",
			"export const fixed = Object.defineProperties({}, {",
			"\tpinned: { value: 7, enumerable: true, writable: true, configurable: false }",
			"});"
		].join("\n") + "\n"
	);
	writeFileSync(path.join(BASE, "extra", "extra.mjs"), "export const made = { deep: { er: 4 } };\n");
	return BASE;
}

let loads = 0;
// The folder the last load wrote its fixture into, for the row that mounts another module of it in the run.
let fixtureBase = "";

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

/**
 * The permission settings a row runs under. The allow keeps every read of the data module going, so the rows read
 * values under the permission system as they do without it.
 * @type {Record<string, object|undefined>}
 */
const RULES = {
	"the permission system off": undefined,
	"a deny policy and an allow on data": {
		policy: "deny",
		rules: [{ caller: "**", target: "data.**", effect: "allow" }]
	},
	"permissions on with an allow-all policy": { mode: "on", policy: "allow" },
	"the permission system disabled": { mode: "disabled" }
};

/**
 * What the reader sees of a member after an attribute-only definition, read the ways a read can.
 * @param {*} holder - The node or view the member sits on.
 * @param {string} name - The member.
 * @returns {object} What it answers.
 */
const readOf = (holder, name) => {
	const described = Object.getOwnPropertyDescriptor(holder, name);
	return {
		value: holder[name],
		nested: holder[name]?.inner?.deep,
		flat: holder[name]?.flat,
		listed: Object.keys(holder).includes(name),
		inObject: name in holder,
		enumerable: described?.enumerable,
		hasValue: described !== undefined && "value" in described,
		writable: described?.writable,
		configurable: described?.configurable
	};
};

/**
 * The answers a member of the data node gives after each definition the row makes, read through `self` in the run.
 * @param {*} self - The run's own view.
 * @param {string} name - The member.
 * @returns {object} What it answers.
 */
const selfRead = (self, name) => readOf(self.data, name);

/**
 * What the instance holds after the run, and what a second run reads: the record the run kept reaches neither, so
 * both answer the member as it was before the run.
 * @param {object} api - The api.
 * @param {string[]} names - The members to read.
 * @returns {Promise<object>} What each answers outside the run and in a second run.
 */
const kept = async (api, names) => {
	const outside = {};
	for (const name of names) outside[name] = readOf(api.data, name);
	const second = await api.slothlet.context.run.self({}, (self) => {
		const read = {};
		for (const name of names) read[name] = selfRead(self, name);
		return read;
	});
	return { outside, second };
};

describe.each(CONFIGS)("an attribute-only definition inside a run keeps the member's value ($mode, $runtime)", ({ mode, runtime }) => {
	describe.each(Object.entries(RULES))("with %s", (_label, permissions) => {
		/**
		 * Load the fixture under this row's settings.
		 * @returns {Promise<object>} The api.
		 */
		const load = async () => {
			const api = await slothlet({
				base: writeFixture(loads++),
				silent: true,
				mode,
				runtime,
				...(permissions === undefined ? {} : { permissions })
			});
			await api.data;
			return api;
		};

		it("a member defined non-enumerable reads its value, holds its nested members and stays unlisted", async () => {
			const api = await load();
			try {
				const got = await api.slothlet.context.run.self({}, (self) => {
					Object.defineProperty(self.data, "box", { enumerable: false });
					Object.defineProperty(self.data, "prim", { enumerable: false });
					return {
						box: selfRead(self, "box"),
						prim: selfRead(self, "prim"),
						sibling: selfRead(self, "other"),
						json: JSON.stringify(self.data)
					};
				});
				// The member keeps its value; only the listing changed.
				expect(got.box.value).not.toBeUndefined();
				expect(got.box.nested).toBe(1);
				expect(got.box.flat).toBe(2);
				expect(got.box.hasValue).toBe(true);
				expect(got.box.enumerable).toBe(false);
				expect(got.box.listed).toBe(false);
				expect(got.box.inObject).toBe(true);
				// A primitive member keeps its value too.
				expect(got.prim.value).toBe(5);
				expect(got.prim.enumerable).toBe(false);
				expect(got.prim.listed).toBe(false);
				// The sibling is untouched: still enumerable, still listed, value as it was.
				expect(got.sibling.value).not.toBeUndefined();
				expect(got.sibling.nested).toBeUndefined();
				expect(got.sibling.value.keep).toBe(3);
				expect(got.sibling.enumerable).toBe(true);
				expect(got.sibling.listed).toBe(true);
				// What serializes the node leaves the non-enumerable member out and keeps the sibling.
				expect(got.json).not.toContain('"box"');
				expect(got.json).toContain('"other"');
			} finally {
				await api.shutdown();
			}
		});

		it("a member read before the definition reads the same value after it", async () => {
			const api = await load();
			try {
				const got = await api.slothlet.context.run.self({}, (self) => {
					const before = self.data.box;
					const beforeRead = before.inner.deep;
					Object.defineProperty(self.data, "box", { enumerable: false });
					return { before, beforeRead, after: self.data.box, afterRead: self.data.box.inner.deep, same: self.data.box === before };
				});
				expect(got.beforeRead).toBe(1);
				expect(got.afterRead).toBe(1);
				expect(got.after).not.toBeUndefined();
				expect(got.same).toBe(true);
			} finally {
				await api.shutdown();
			}
		});

		it("a member defined read-only reads its value, as plain JS keeps it", async () => {
			const api = await load();
			try {
				const got = await api.slothlet.context.run.self({}, (self) => {
					Object.defineProperty(self.data, "box", { writable: false });
					const read = selfRead(self, "box");
					return { read, json: JSON.stringify(self.data) };
				});
				expect(got.read.value).not.toBeUndefined();
				expect(got.read.nested).toBe(1);
				expect(got.read.hasValue).toBe(true);
				expect(got.read.writable).toBe(false);
				// Only the write rule changed; the member still lists.
				expect(got.read.enumerable).toBe(true);
				expect(got.read.listed).toBe(true);
				expect(got.json).toContain('"box"');
			} finally {
				await api.shutdown();
			}
		});

		it("a member defined non-enumerable and fixed reads its value and reports the fix", async () => {
			const api = await load();
			try {
				const got = await api.slothlet.context.run.self({}, (self) => {
					Object.defineProperty(self.data, "box", { enumerable: false, configurable: false });
					return selfRead(self, "box");
				});
				expect(got.value).not.toBeUndefined();
				expect(got.nested).toBe(1);
				expect(got.hasValue).toBe(true);
				expect(got.enumerable).toBe(false);
				expect(got.configurable).toBe(false);
				expect(got.listed).toBe(false);
			} finally {
				await api.shutdown();
			}
		});

		it("a definition that names the listing again lists the member again, value as it was", async () => {
			const api = await load();
			try {
				const got = await api.slothlet.context.run.self({}, (self) => {
					Object.defineProperty(self.data, "box", { enumerable: false });
					const hidden = selfRead(self, "box");
					Object.defineProperty(self.data, "box", { enumerable: true });
					return { hidden, after: selfRead(self, "box") };
				});
				expect(got.hidden.enumerable).toBe(false);
				expect(got.hidden.value).not.toBeUndefined();
				expect(got.after.enumerable).toBe(true);
				expect(got.after.listed).toBe(true);
				expect(got.after.nested).toBe(1);
			} finally {
				await api.shutdown();
			}
		});

		it("a member the run removed and defines again by attributes alone reads as a new member does", async () => {
			const api = await load();
			try {
				const got = await api.slothlet.context.run.self({}, (self) => {
					delete self.data.box;
					const gone = selfRead(self, "box");
					Object.defineProperty(self.data, "box", { enumerable: false });
					return { gone, after: selfRead(self, "box") };
				});
				// Plain JS: the definition makes the member again, with no value until one is given.
				expect(got.gone.value).toBeUndefined();
				expect(got.after.value).toBeUndefined();
				expect(got.after.enumerable).toBe(false);
				expect(got.after.listed).toBe(false);
				expect(got.after.inObject).toBe(true);
			} finally {
				await api.shutdown();
			}
		});

		it("a value the run wrote itself keeps it through an attribute-only definition", async () => {
			const api = await load();
			try {
				const got = await api.slothlet.context.run.self({}, (self) => {
					self.data.made = { a: 1 };
					Object.defineProperty(self.data, "made", { enumerable: false });
					const onNode = selfRead(self, "made");
					const view = self.data.box;
					view.extra = { q: 9 };
					Object.defineProperty(view, "extra", { enumerable: false });
					return {
						onNode,
						onView: { value: view.extra, q: view.extra?.q, listed: Object.keys(view).includes("extra") }
					};
				});
				expect(got.onNode.value).toEqual({ a: 1 });
				expect(got.onNode.enumerable).toBe(false);
				expect(got.onNode.listed).toBe(false);
				expect(got.onView.value).not.toBeUndefined();
				expect(got.onView.q).toBe(9);
				expect(got.onView.listed).toBe(false);
			} finally {
				await api.shutdown();
			}
		});

		it("a definition the host makes through api inside the run keeps the member's value for the run and the instance", async () => {
			const api = await load();
			try {
				const got = await api.slothlet.context.run.self({}, (self) => {
					Object.defineProperty(api.data, "box", { enumerable: false });
					return { inRun: selfRead(self, "box"), throughApi: readOf(api.data, "box") };
				});
				// The run reads the instance as it was when it started: the member keeps its value, and the definition the
				// host made after the start is not the run's to see.
				expect(got.inRun.value).not.toBeUndefined();
				expect(got.inRun.nested).toBe(1);
				expect(got.inRun.enumerable).toBe(true);
				expect(got.inRun.listed).toBe(true);
				// The instance took the definition: the member keeps its value and only stops being listed.
				expect(got.throughApi.value).not.toBeUndefined();
				expect(got.throughApi.nested).toBe(1);
				expect(got.throughApi.enumerable).toBe(false);
				expect(got.throughApi.listed).toBe(false);
			} finally {
				await api.shutdown();
			}
		});

		it("a write after a definition that names writable false is refused, and the member keeps what it held", async () => {
			const api = await load();
			try {
				const got = await api.slothlet.context.run.self({}, (self) => {
					Object.defineProperty(self.data, "box", { writable: false });
					let refused = false;
					try {
						self.data.box = 9;
					} catch (error) {
						refused = error instanceof TypeError;
					}
					return { refused, read: selfRead(self, "box") };
				});
				// Plain JS refuses the write and keeps the member as it was: the definition fixed it read-only.
				expect(got.refused).toBe(true);
				expect(got.read.nested).toBe(1);
				expect(got.read.flat).toBe(2);
				expect(got.read.hasValue).toBe(true);
				expect(got.read.writable).toBe(false);
				expect(got.read.enumerable).toBe(true);
				expect(got.read.listed).toBe(true);
				// The record reaches neither the instance nor a second run: the member is as it was.
				const after = await kept(api, ["box"]);
				expect(after.outside.box.nested).toBe(1);
				expect(after.outside.box.writable).toBe(true);
				expect(after.outside.box.enumerable).toBe(true);
				expect(after.outside.box.listed).toBe(true);
				expect(after.second.box.nested).toBe(1);
				expect(after.second.box.writable).toBe(true);
				expect(after.second.box.enumerable).toBe(true);
			} finally {
				await api.shutdown();
			}
		});

		it("a write after a definition that names the listing keeps the member's flags", async () => {
			const api = await load();
			try {
				const got = await api.slothlet.context.run.self({}, (self) => {
					Object.defineProperty(self.data, "box", { enumerable: false });
					let refused = false;
					try {
						self.data.box = 9;
					} catch (error) {
						refused = error instanceof TypeError;
					}
					return { refused, read: selfRead(self, "box") };
				});
				// Plain JS takes the write and keeps the attributes the definition set: the member stays unlisted.
				expect(got.refused).toBe(false);
				expect(got.read.value).toBe(9);
				expect(got.read.nested).toBeUndefined();
				expect(got.read.writable).toBe(true);
				expect(got.read.enumerable).toBe(false);
				expect(got.read.listed).toBe(false);
				// The record reaches neither the instance nor a second run: the member is as it was.
				const after = await kept(api, ["box"]);
				expect(after.outside.box.nested).toBe(1);
				expect(after.outside.box.enumerable).toBe(true);
				expect(after.outside.box.listed).toBe(true);
				expect(after.second.box.nested).toBe(1);
				expect(after.second.box.enumerable).toBe(true);
			} finally {
				await api.shutdown();
			}
		});

		it("a member a definition makes new refuses a write, as plain JS does", async () => {
			const api = await load();
			try {
				const got = await api.slothlet.context.run.self({}, (self) => {
					Object.defineProperty(self.data, "nm", { enumerable: true });
					let refused = false;
					try {
						self.data.nm = 1;
					} catch (error) {
						refused = error instanceof TypeError;
					}
					return { refused, read: selfRead(self, "nm") };
				});
				// Plain JS refuses the write: a member made new by a definition that names no writable is read-only.
				expect(got.refused).toBe(true);
				expect(got.read.value).toBeUndefined();
				expect(got.read.writable).toBe(false);
				expect(got.read.enumerable).toBe(true);
				expect(got.read.listed).toBe(true);
				expect(got.read.inObject).toBe(true);
				// The record reaches neither the instance nor a second run: the member exists in neither.
				const after = await kept(api, ["nm"]);
				expect(after.outside.nm.inObject).toBe(false);
				expect(after.outside.nm.listed).toBe(false);
				expect(after.second.nm.inObject).toBe(false);
			} finally {
				await api.shutdown();
			}
		});

		it("a definition that names writable over an accessor the run defined makes the member data with no value", async () => {
			const api = await load();
			try {
				const got = await api.slothlet.context.run.self({}, (self) => {
					let gotGetter = false;
					Object.defineProperty(self.data, "acc", {
						get() {
							gotGetter = true;
							return 7;
						},
						set() {},
						configurable: true
					});
					Object.defineProperty(self.data, "acc", { writable: false });
					let refused = false;
					try {
						self.data.acc = 1;
					} catch (error) {
						refused = error instanceof TypeError;
					}
					return { gotGetter, refused, read: selfRead(self, "acc"), keys: Object.keys(self.data).includes("acc") };
				});
				// Plain JS turns the accessor into data with no value: the getter answers no longer, the member is
				// read-only and unlisted, and a write is refused.
				expect(got.gotGetter).toBe(false);
				expect(got.refused).toBe(true);
				expect(got.read.value).toBeUndefined();
				expect(got.read.hasValue).toBe(true);
				expect(got.read.writable).toBe(false);
				expect(got.read.enumerable).toBe(false);
				expect(got.read.listed).toBe(false);
				expect(got.read.inObject).toBe(true);
				expect(got.keys).toBe(false);
				// The record reaches neither the instance nor a second run: the instance holds no such member.
				const after = await kept(api, ["acc"]);
				expect(after.outside.acc.inObject).toBe(false);
				expect(after.second.acc.inObject).toBe(false);
			} finally {
				await api.shutdown();
			}
		});

		it("a definition that names writable over a getter the module holds makes the member data with no value", async () => {
			const api = await load();
			try {
				const got = await api.slothlet.context.run.self({}, (self) => {
					Object.defineProperty(self.data.holder, "g", { writable: false });
					let refused = false;
					try {
						self.data.holder.g = 5;
					} catch (error) {
						refused = error instanceof TypeError;
					}
					return {
						refused,
						read: readOf(self.data.holder, "g"),
						keys: Object.keys(self.data.holder).includes("g"),
						v: self.data.holder.v
					};
				});
				// Plain JS turns the getter into data with no value and keeps the flags it held: the member stays listed,
				// read-only, and a write is refused.
				expect(got.read.value).toBeUndefined();
				expect(got.read.writable).toBe(false);
				expect(got.read.enumerable).toBe(true);
				expect(got.read.listed).toBe(true);
				expect(got.read.inObject).toBe(true);
				expect(got.keys).toBe(true);
				expect(got.refused).toBe(true);
				// The member beside it is untouched.
				expect(got.v).toBe(1);
				// The record reaches neither the instance nor a second run: the getter answers as it did.
				expect(api.data.holder.g).toBe(11);
				expect(Object.keys(api.data.holder).includes("g")).toBe(true);
				const second = await api.slothlet.context.run.self({}, (self) => self.data.holder.g);
				expect(second).toBe(11);
			} finally {
				await api.shutdown();
			}
		});

		it("a write after a definition that names the listing of an accessor runs its setter, and the accessor stays", async () => {
			const api = await load();
			try {
				const got = await api.slothlet.context.run.self({}, (self) => {
					let setTo;
					Object.defineProperty(self.data, "acc", {
						get() {
							return 7;
						},
						set(value) {
							setTo = value;
						},
						enumerable: true,
						configurable: true
					});
					Object.defineProperty(self.data, "acc", { enumerable: false });
					self.data.acc = 42;
					return { setTo, read: selfRead(self, "acc") };
				});
				// Plain JS runs the setter and keeps the accessor, with the listing the definition named.
				expect(got.setTo).toBe(42);
				expect(got.read.value).toBe(7);
				expect(got.read.hasValue).toBe(false);
				expect(got.read.enumerable).toBe(false);
				expect(got.read.listed).toBe(false);
				// The record reaches neither the instance nor a second run: the instance holds no such member.
				const after = await kept(api, ["acc"]);
				expect(after.outside.acc.inObject).toBe(false);
				expect(after.second.acc.inObject).toBe(false);
			} finally {
				await api.shutdown();
			}
		});

		it("a member the module holds non-configurable reads and describes as plain JS does", async () => {
			const api = await load();
			try {
				const got = await api.slothlet.context.run.self({}, (self) => ({ read: readOf(self.data.fixed, "pinned") }));
				// Plain JS: the member is listed, writable and fixed against attribute changes. A definition that names
				// the listing of a non-configurable member throws on the plain object; the run accepts it (issue #2209) —
				// so the row makes no such definition and asserts nothing about it. The member reads and describes as
				// plain JS holds it, but for `configurable`: the node and the run report it configurable, as they report
				// their members, where plain JS holds it fixed.
				expect(got.read.value).toBe(7);
				expect(got.read.hasValue).toBe(true);
				expect(got.read.writable).toBe(true);
				expect(got.read.enumerable).toBe(true);
				expect(got.read.listed).toBe(true);
				expect(got.read.inObject).toBe(true);
				// The record reaches neither the instance nor a second run.
				const after = await kept(api, ["fixed"]);
				expect(after.outside.fixed.value.pinned).toBe(7);
				expect(after.second.fixed.value.pinned).toBe(7);
			} finally {
				await api.shutdown();
			}
		});

		it("a definition inside a run opened in a partial scope decides as plain JS does", async () => {
			const api = await load();
			try {
				const got = await api.slothlet.context.scope({
					context: {},
					isolation: "partial",
					self: true,
					fn: async () =>
						await api.slothlet.context.run.self({}, (v) => {
							Object.defineProperty(v.data, "box", { enumerable: false });
							let refused = false;
							try {
								v.data.box = 9;
							} catch (error) {
								refused = error instanceof TypeError;
							}
							return { refused, read: selfRead(v, "box") };
						})
				});
				// The write is allowed and keeps the listing the definition named.
				expect(got.refused).toBe(false);
				expect(got.read.value).toBe(9);
				expect(got.read.enumerable).toBe(false);
				expect(got.read.listed).toBe(false);
				// The record reaches neither the instance nor a second run: the member is as the scope left it.
				const after = await kept(api, ["box"]);
				expect(after.outside.box.nested).toBe(1);
				expect(after.outside.box.enumerable).toBe(true);
				expect(after.outside.box.listed).toBe(true);
				expect(after.second.box.nested).toBe(1);
				expect(after.second.box.enumerable).toBe(true);
			} finally {
				await api.shutdown();
			}
		});

		it("a definition inside a run with a tree of its own decides as plain JS does", async () => {
			const api = await load();
			try {
				const got = await api.slothlet.context.run.self({}, async (self) => {
					await api.slothlet.api.add("extra", path.join(fixtureBase, "extra"), { id: "extra" });
					Object.defineProperty(self.data, "box", { enumerable: false });
					let refused = false;
					try {
						self.data.box = 9;
					} catch (error) {
						refused = error instanceof TypeError;
					}
					return { refused, read: selfRead(self, "box") };
				});
				// The run's own tree takes the definition and the write the way a plain object does.
				expect(got.refused).toBe(false);
				expect(got.read.value).toBe(9);
				expect(got.read.enumerable).toBe(false);
				expect(got.read.listed).toBe(false);
				// The record reaches neither the instance nor a second run: the member is as it was.
				const after = await kept(api, ["box"]);
				expect(after.outside.box.nested).toBe(1);
				expect(after.outside.box.enumerable).toBe(true);
				expect(after.second.box.nested).toBe(1);
			} finally {
				await api.shutdown();
			}
		});

		it("a definition inside a run opened in a run decides as plain JS does", async () => {
			const api = await load();
			try {
				const got = await api.slothlet.context.run.self({}, async (outer) => {
					const inner = await api.slothlet.context.run.self({}, (v) => {
						Object.defineProperty(v.data, "box", { enumerable: false });
						let refused = false;
						try {
							v.data.box = 9;
						} catch (error) {
							refused = error instanceof TypeError;
						}
						return { refused, read: selfRead(v, "box") };
					});
					return { inner, outer: selfRead(outer, "box") };
				});
				// The inner run takes the write and keeps the listing the definition named.
				expect(got.inner.refused).toBe(false);
				expect(got.inner.read.value).toBe(9);
				expect(got.inner.read.enumerable).toBe(false);
				expect(got.inner.read.listed).toBe(false);
				// The outer run reads the member as it was when it started, and so does the instance and a second run.
				expect(got.outer.nested).toBe(1);
				expect(got.outer.enumerable).toBe(true);
				expect(got.outer.listed).toBe(true);
				const after = await kept(api, ["box"]);
				expect(after.outside.box.nested).toBe(1);
				expect(after.outside.box.enumerable).toBe(true);
				expect(after.second.box.nested).toBe(1);
			} finally {
				await api.shutdown();
			}
		});

		it("a write after a definition made before an await decides as plain JS does", async () => {
			const api = await load();
			try {
				const got = await api.slothlet.context.run.self({}, async (self) => {
					Object.defineProperty(self.data, "box", { enumerable: false });
					await Promise.resolve();
					let refused = false;
					try {
						self.data.box = 9;
					} catch (error) {
						refused = error instanceof TypeError;
					}
					return { refused, read: selfRead(self, "box") };
				});
				// The write is allowed and keeps the listing the definition named, as plain JS keeps it across the await.
				expect(got.refused).toBe(false);
				expect(got.read.value).toBe(9);
				expect(got.read.enumerable).toBe(false);
				expect(got.read.listed).toBe(false);
				// The record reaches neither the instance nor a second run: the member is as it was.
				const after = await kept(api, ["box"]);
				expect(after.outside.box.nested).toBe(1);
				expect(after.outside.box.enumerable).toBe(true);
				expect(after.second.box.nested).toBe(1);
			} finally {
				await api.shutdown();
			}
		});

		it("outside a run, the same definition keeps the member's value", async () => {
			const api = await load();
			try {
				Object.defineProperty(api.data, "box", { enumerable: false });
				const read = readOf(api.data, "box");
				expect(read.value).not.toBeUndefined();
				expect(read.nested).toBe(1);
				expect(read.flat).toBe(2);
				expect(read.hasValue).toBe(true);
				expect(read.enumerable).toBe(false);
				expect(read.listed).toBe(false);
				expect(read.inObject).toBe(true);
				// The sibling is untouched.
				const sibling = readOf(api.data, "other");
				expect(sibling.value.keep).toBe(3);
				expect(sibling.listed).toBe(true);
				expect(JSON.stringify(api.data)).not.toContain('"box"');
				expect(JSON.stringify(api.data)).toContain('"other"');
			} finally {
				await api.shutdown();
			}
		});
	});
});

describe("a plain object answering the same definitions", () => {
	it("keeps the member's value through every attribute-only definition", () => {
		const plain = { box: { inner: { deep: 1 }, flat: 2 }, other: { keep: 3 }, prim: 5 };
		Object.defineProperty(plain, "box", { enumerable: false });
		const hidden = readOf(plain, "box");
		expect(hidden.nested).toBe(1);
		expect(hidden.flat).toBe(2);
		expect(hidden.hasValue).toBe(true);
		expect(hidden.enumerable).toBe(false);
		expect(hidden.writable).toBe(true);
		expect(hidden.configurable).toBe(true);
		expect(hidden.listed).toBe(false);
		expect(hidden.inObject).toBe(true);
		Object.defineProperty(plain, "prim", { enumerable: false });
		expect(readOf(plain, "prim").value).toBe(5);
		Object.defineProperty(plain, "box", { writable: false });
		expect(readOf(plain, "box").nested).toBe(1);
		expect(readOf(plain, "box").writable).toBe(false);
		Object.defineProperty(plain, "box", { enumerable: true });
		expect(readOf(plain, "box").listed).toBe(true);
		expect(readOf(plain, "box").writable).toBe(false);
		plain.made = { a: 1 };
		Object.defineProperty(plain, "made", { enumerable: false });
		expect(readOf(plain, "made").value).toEqual({ a: 1 });
	});

	it("refuses a write after a definition that names writable false, and keeps the member", () => {
		const plain = { box: { inner: { deep: 1 }, flat: 2 } };
		Object.defineProperty(plain, "box", { writable: false });
		let refused = false;
		try {
			plain.box = 9;
		} catch (error) {
			refused = error instanceof TypeError;
		}
		expect(refused).toBe(true);
		const read = readOf(plain, "box");
		expect(read.nested).toBe(1);
		expect(read.flat).toBe(2);
		expect(read.writable).toBe(false);
		expect(read.enumerable).toBe(true);
		expect(read.listed).toBe(true);
	});

	it("keeps the flags a definition named through a write it allows", () => {
		const plain = { made: { a: 1 } };
		Object.defineProperty(plain, "made", { enumerable: false });
		plain.made = 9;
		const read = readOf(plain, "made");
		expect(read.value).toBe(9);
		expect(read.writable).toBe(true);
		expect(read.enumerable).toBe(false);
		expect(read.listed).toBe(false);
	});

	it("refuses a write to a member a definition makes new", () => {
		const plain = {};
		Object.defineProperty(plain, "nm", { enumerable: true });
		let refused = false;
		try {
			plain.nm = 1;
		} catch (error) {
			refused = error instanceof TypeError;
		}
		expect(refused).toBe(true);
		const read = readOf(plain, "nm");
		expect(read.value).toBeUndefined();
		expect(read.writable).toBe(false);
		expect(read.enumerable).toBe(true);
		expect(read.listed).toBe(true);
	});

	it("turns an accessor into data with no value when a definition names writable", () => {
		const plain = {};
		Object.defineProperty(plain, "acc", {
			get() {
				return 7;
			},
			set() {},
			configurable: true
		});
		Object.defineProperty(plain, "acc", { writable: false });
		expect(plain.acc).toBeUndefined();
		const read = readOf(plain, "acc");
		expect(read.hasValue).toBe(true);
		expect(read.writable).toBe(false);
		expect(read.enumerable).toBe(false);
		expect(read.configurable).toBe(true);
		expect(read.listed).toBe(false);
		let refused = false;
		try {
			plain.acc = 1;
		} catch (error) {
			refused = error instanceof TypeError;
		}
		expect(refused).toBe(true);
		// The getter member the module holds turns the same way, and keeps the flags it held.
		const holder = { v: 1 };
		Object.defineProperty(holder, "g", {
			get() {
				return 11;
			},
			enumerable: true,
			configurable: true
		});
		Object.defineProperty(holder, "g", { writable: false });
		expect(holder.g).toBeUndefined();
		const getter = readOf(holder, "g");
		expect(getter.writable).toBe(false);
		expect(getter.enumerable).toBe(true);
		expect(getter.listed).toBe(true);
	});

	it("runs an accessor's setter through a write after a definition that names the listing, and keeps the accessor", () => {
		const plain = {};
		Object.defineProperty(plain, "acc", {
			get() {
				return 7;
			},
			set(value) {
				plain.setTo = value;
			},
			enumerable: true,
			configurable: true
		});
		Object.defineProperty(plain, "acc", { enumerable: false });
		plain.acc = 42;
		expect(plain.setTo).toBe(42);
		const read = readOf(plain, "acc");
		expect(read.value).toBe(7);
		expect(read.hasValue).toBe(false);
		expect(read.enumerable).toBe(false);
		expect(read.listed).toBe(false);
	});

	it("throws when a definition names the listing of a non-configurable member", () => {
		const plain = {};
		Object.defineProperty(plain, "pinned", { value: 7, enumerable: true, writable: true, configurable: false });
		const read = readOf(plain, "pinned");
		expect(read.value).toBe(7);
		expect(read.writable).toBe(true);
		expect(read.configurable).toBe(false);
		expect(read.enumerable).toBe(true);
		expect(read.listed).toBe(true);
		let threw = false;
		try {
			Object.defineProperty(plain, "pinned", { enumerable: false });
		} catch (error) {
			threw = error instanceof TypeError;
		}
		expect(threw).toBe(true);
	});
});
