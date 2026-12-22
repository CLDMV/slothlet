/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-attribute-only-define-value.test.vitest.mjs
 *	@Date: 2026-12-22T15:27:27-08:00 (1797982047)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T15:27:27-08:00 (1797982047)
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
 * plain object doing the same.
 *
 * Fixture (written at run time): `data/data.mjs`, `box` (with `inner.deep`, `inner.flat`), `other` (with `keep`) and
 * `prim`.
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
	mkdirSync(path.join(BASE, "data"), { recursive: true });
	writeFileSync(
		path.join(BASE, "data", "data.mjs"),
		["export const box = { inner: { deep: 1 }, flat: 2 };", "export const other = { keep: 3 };", "export const prim = 5;"].join("\n") + "\n"
	);
	return BASE;
}

let loads = 0;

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
	}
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
});
