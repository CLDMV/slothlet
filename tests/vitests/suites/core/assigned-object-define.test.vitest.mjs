/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/core/assigned-object-define.test.vitest.mjs
 *	@Date: 2026-12-12T09:31:57-08:00 (1797096717)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T09:33:12-08:00 (1797096792)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A definition on an object assigned below the root takes, as the same definition of the plain object does.
 * @description
 * `api.ns.late = { a: 1 }` builds the object a node as any assignment does, but a definition on it answered unlike the
 * same definition of the object itself: a definition of an existing member was reported and kept nothing, a partial one
 * (`{ writable: false }` alone) left every read of the member throwing, and an assignment to a member showed an accessor
 * where the plain object shows a data member. The rows hold every kind of definition on such an object — and on a class
 * instance, an array, an object assigned inside a file's object and on a mount, across a reload, in runs, and from a
 * module through `self` under write rules — to the answers the same steps give on a plain twin.
 *
 * Fixture (written at run time): `ns/file.mjs` exporting `{ held: { a: 1 } }`, and `ns/writer.mjs` whose function
 * defines a member of `ns.late` through `self`.
 *
 * @module tests/vitests/suites/core/assigned-object-define
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "assigned-object-define");
const BASE = path.join(ROOT, "api");

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(path.join(BASE, "ns"), { recursive: true });
	writeFileSync(path.join(BASE, "ns", "file.mjs"), `export default {\n\theld: {\n\t\ta: 1\n\t}\n};\n`);
	writeFileSync(
		path.join(BASE, "writer.mjs"),
		`import { self } from "@cldmv/slothlet/runtime";

export function defineMember() {\n\tObject.defineProperty(self.ns.late, "a", { value: 2, writable: true, enumerable: true, configurable: true });\n\treturn self.ns.late.a;\n}\n\nexport function evalIn(src) {\n\treturn new Function("self", \`\${src}\`)(self);\n}\n`
	);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const configs = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime, name: `${mode} / ${runtime}` })));

/** The definition the run rows make through the module, as its own code. */
const DEFINE = `Object.defineProperty(self.ns.late, "a", { value: 2, writable: true, enumerable: true, configurable: true }); return self.ns.late.a;`;

/**
 * The shape the rows assign below the root, fresh each time.
 * @returns {object} The shape.
 */
function shape() {
	return { a: 1, b: 2, c: 3, deep: { d: 1 } };
}

/**
 * The same descriptor the plain object holds for one of its members, as a fresh object.
 * @param {object} plain - The plain object.
 * @param {string} key - The member.
 * @returns {object} The descriptor.
 */
const plainDescriptor = (plain, key) => ({ ...Object.getOwnPropertyDescriptor(plain, key) });

describe.each(configs)("a definition on an object assigned below the root takes as on the plain object — $name", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		if (api?.shutdown) await api.shutdown();
		api = null;
		await new Promise((r) => setTimeout(r, 30));
	});

	/**
	 * Builds the api, assigns the shape below the root, and hands the node and its plain twin back.
	 * @returns {Promise<{node: object, plain: object}>} The assigned node and the twin.
	 */
	async function assigned() {
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		api.ns.late = shape();
		return { node: await api.ns.late, plain: shape() };
	}

	it("a definition of an existing member takes, as on the plain object", async () => {
		const { node, plain } = await assigned();
		Object.defineProperty(node, "a", { value: 2, writable: true, enumerable: true, configurable: true });
		Object.defineProperty(plain, "a", { value: 2, writable: true, enumerable: true, configurable: true });
		expect(node.a).toBe(plain.a);
		expect({ ...Object.getOwnPropertyDescriptor(node, "a") }).toEqual(plainDescriptor(plain, "a"));
		// `Reflect.defineProperty` and `Object.defineProperties` take the same way, on members of their own.
		expect(Reflect.defineProperty(node, "r", { value: 5, writable: true, enumerable: true, configurable: true })).toBe(true);
		expect(Reflect.defineProperty(plain, "r", { value: 5, writable: true, enumerable: true, configurable: true })).toBe(true);
		Object.defineProperties(node, { s: { value: 6, writable: true, enumerable: true, configurable: true } });
		Object.defineProperties(plain, { s: { value: 6, writable: true, enumerable: true, configurable: true } });
		expect(node.r).toBe(plain.r);
		expect(node.s).toBe(plain.s);
	});

	it("a member defined to an object or a function holds it, as on the plain object", async () => {
		const { node, plain } = await assigned();
		Object.defineProperty(node, "o", { value: { v: 1 }, writable: true, enumerable: true, configurable: true });
		Object.defineProperty(plain, "o", { value: { v: 1 }, writable: true, enumerable: true, configurable: true });
		Object.defineProperty(node, "f", { value: () => "f", writable: true, enumerable: true, configurable: true });
		Object.defineProperty(plain, "f", { value: () => "f", writable: true, enumerable: true, configurable: true });
		expect(node.o.v).toBe(plain.o.v);
		expect(typeof node.f).toBe("function");
		expect(node.f()).toBe(plain.f());
	});

	it("a partial definition keeps the member's other fields, as on the plain object", async () => {
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		api.ns.late = shape();
		const plain = shape();
		// The reference the definition is made through is not awaited first, as the repro runs: in lazy the
		// definition waits for the load and lands when it has.
		Object.defineProperty(api.ns.late, "a", { value: 7 });
		Object.defineProperty(plain, "a", { value: 7 });
		Object.defineProperty(api.ns.late, "b", { writable: false });
		Object.defineProperty(plain, "b", { writable: false });
		Object.defineProperty(api.ns.late, "c", { enumerable: false });
		Object.defineProperty(plain, "c", { enumerable: false });
		const node = await api.ns.late;
		expect(node.a).toBe(plain.a);
		// The read that used to throw answers as the plain object's does, and a write to the member is refused
		// on both, its writable taken as asked.
		expect(node.b).toBe(plain.b);
		expect(() => {
			node.b = 9;
		}).toThrow();
		expect(() => {
			plain.b = 9;
		}).toThrow();
		expect(Object.keys(node)).toEqual(Object.keys(plain));
		expect(node.c).toBe(plain.c);
	});

	it("a new member lists where it was defined, as on the plain object", async () => {
		const { node, plain } = await assigned();
		Object.defineProperty(node, "n", { value: 1, writable: true, enumerable: true, configurable: true });
		Object.defineProperty(plain, "n", { value: 1, writable: true, enumerable: true, configurable: true });
		Object.defineProperty(node, "g", { get: () => 2, enumerable: true, configurable: true });
		Object.defineProperty(plain, "g", { get: () => 2, enumerable: true, configurable: true });
		expect(node.n).toBe(plain.n);
		expect(node.g).toBe(plain.g);
		expect(Object.keys(node)).toEqual(Object.keys(plain));
	});

	it("an assignment to a member it holds shows a data descriptor, as on the plain object", async () => {
		const { node, plain } = await assigned();
		node.a = 2;
		plain.a = 2;
		expect(node.a).toBe(plain.a);
		expect({ ...Object.getOwnPropertyDescriptor(node, "a") }).toEqual(plainDescriptor(plain, "a"));
	});

	it("an accessor defined on a member it holds takes assignments, as on the plain object", async () => {
		const { node, plain } = await assigned();
		Object.defineProperty(node, "a", {
			get() {
				return this._v;
			},
			set(v) {
				this._v = v;
			},
			configurable: true
		});
		Object.defineProperty(plain, "a", {
			get() {
				return this._v;
			},
			set(v) {
				this._v = v;
			},
			configurable: true
		});
		node.a = 5;
		plain.a = 5;
		expect(node.a).toBe(plain.a);
		expect(node._v).toBe(plain._v);
	});

	it("a member deleted after it was defined stays deleted, as on the plain object", async () => {
		const { node, plain } = await assigned();
		Object.defineProperty(node, "a", { value: 5, writable: true, enumerable: true, configurable: true });
		Object.defineProperty(plain, "a", { value: 5, writable: true, enumerable: true, configurable: true });
		delete node.a;
		delete plain.a;
		expect("a" in node).toBe("a" in plain);
		expect(Object.keys(node)).toEqual(Object.keys(plain));
		expect(node.a).toBe(plain.a);
	});

	it("a definition in a full run stays in the run, and one in a partial run is kept", async () => {
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		api.ns.late = shape();
		// A full-isolation run keeps its writes in its own copy: the definition answers inside the run and is
		// gone to the node once it ends, as the run's writes are.
		const inside = await api.slothlet.context.run({}, () => api.writer.evalIn(DEFINE));
		expect(inside).toBe(2);
		expect((await api.ns.late).a).toBe(1);
		// Under isolation partial the write is kept, as before: the node takes it.
		await api.slothlet.context.scope({ context: {}, isolation: "partial", fn: () => api.writer.evalIn(DEFINE) });
		expect((await api.ns.late).a).toBe(2);
	});

	it("a class instance and an array assigned the same way take definitions, as on the plain object", async () => {
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		class Box {
			constructor() {
				this.a = 1;
			}
		}
		api.ns.box = new Box();
		api.ns.list = [1, 2, 3];
		const box = await api.ns.box;
		const list = await api.ns.list;
		const plainBox = new Box();
		const plainList = [1, 2, 3];
		Object.defineProperty(box, "a", { value: 2, writable: true, enumerable: true, configurable: true });
		Object.defineProperty(plainBox, "a", { value: 2, writable: true, enumerable: true, configurable: true });
		Object.defineProperty(list, "0", { value: 9, writable: true, enumerable: true, configurable: true });
		Object.defineProperty(plainList, "0", { value: 9, writable: true, enumerable: true, configurable: true });
		expect(box.a).toBe(plainBox.a);
		expect(list[0]).toBe(plainList[0]);
		expect(list.length).toBe(plainList.length);
	});

	it("an object assigned inside a file's object and on a mount take definitions", async () => {
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		const file = await api.ns.file;
		file.made = shape();
		const made = await file.made;
		Object.defineProperty(made, "a", { value: 2, writable: true, enumerable: true, configurable: true });
		expect(made.a).toBe(2);
		await api.slothlet.api.add("mnt", {});
		api.mnt.late = shape();
		const mounted = await api.mnt.late;
		Object.defineProperty(mounted, "a", { value: 2, writable: true, enumerable: true, configurable: true });
		expect(mounted.a).toBe(2);
	});

	it("a definition on the assigned object stands after a reload", async () => {
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		api.ns.late = shape();
		const late = await api.ns.late;
		Object.defineProperty(late, "a", { value: 2, writable: true, enumerable: true, configurable: true });
		await api.slothlet.api.reload("ns");
		expect((await api.ns.late).a).toBe(2);
	});

	it("a module defines through self under a write rule that allows it", async () => {
		api = await slothlet({
			base: BASE,
			mode,
			runtime,
			silent: true,
			// The test runner compiles the module files it loads through `vm`, so loading needs the code
			// capability open, as in the other suites that load modules under permissions.
			permissions: {
				mode: "on",
				policy: "allow",
				rules: [
					{ caller: "**", target: "capability:code", effect: "allow" },
					{ caller: "writer.**", target: "ns.late.**:write", effect: "allow" }
				]
			}
		});
		api.ns.late = shape();
		expect(await api.writer.defineMember()).toBe(2);
		expect((await api.ns.late).a).toBe(2);
	});

	it("a module defining through self under a write rule that refuses it changes nothing", async () => {
		api = await slothlet({
			base: BASE,
			mode,
			runtime,
			silent: true,
			permissions: {
				mode: "on",
				policy: "allow",
				rules: [
					{ caller: "**", target: "capability:code", effect: "allow" },
					{ caller: "writer.**", target: "ns.late.**:write", effect: "deny" }
				]
			}
		});
		api.ns.late = shape();
		expect(() => api.writer.defineMember()).toThrow();
		expect((await api.ns.late).a).toBe(1);
	});
});
