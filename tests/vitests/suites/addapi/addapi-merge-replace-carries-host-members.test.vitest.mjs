/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/addapi/addapi-merge-replace-carries-host-members.test.vitest.mjs
 *	@Date: 2026-12-21T00:00:00-08:00 (1797840000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-28T04:41:34-08:00 (1798461694)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A merge-replace function over a host-written object carries the object's members, as
 * `Object.defineProperty` would define them on the incoming function (#1732, #1852).
 *
 * @description
 * The base has `tree/first/deep.mjs`, so `tree.first` is a namespace, and `g/read.mjs`, a module
 * whose leaf reads `tree.first.hns.x`. The host writes an object onto `tree.first.hns`, then a
 * module brings a function onto the same member with a `merge-replace` add. The carried member is a
 * real own property of the node, as the twin below defines it on a fresh copy of the function:
 * reads, descriptors, `in`, the key lists (in the twin's order), spread and JSON agree for every
 * key class — primitives, objects, `name`/`length`, a `prototype` the function holds configurable,
 * `caller`/`arguments` on a strict function, `constructor`/`toString`/`valueOf`/`toJSON`,
 * `call`/`apply`/`bind`, `Symbol.hasInstance` and other symbols, an accessor member whose getter
 * never runs while the carry composes and whose setter writes onto the node, non-enumerable and
 * read-only members, an own `__proto__` key. A key the incoming function holds non-configurable (a
 * class's or plain function's `prototype`, a sloppy function's `caller`/`arguments`) is the
 * function's own while it holds the slot: the host's member is hidden and comes back on remove, as
 * is every carried member when the function is closed to new keys. A key the add brings wins. The
 * module's function is never written: its own keys and descriptors are the same before and after
 * the add, a write, a define, a delete, a remove and a reload. The carry leaves with the add: the
 * object's members answer as the object holds them after a remove, a reload carries from the object
 * as it stands with the writes made through the node kept, and a fresh module reload carries from
 * the object with nothing of the old function. With the permission system on, a carried member is
 * read- and write-gated at its own path before and after the add: the module whose rules deny it
 * are refused, the module the add brought may write it, the host always may, a run with a tree of
 * its own writes a copy and one without writes through, and `run.self` reads what the instance
 * reads. The rows run in every matrix config, at the mount and one level down.
 *
 * The twin the rows compare against (plain JS, Node v24):
 *
 * ```
 * function twin(fn, obj, brought) {
 * 	for (const key of Reflect.ownKeys(obj)) {
 * 		if (key === "____childFilePaths" || key === "____filePath" || brought.has(key)) continue;
 * 		const own = Object.getOwnPropertyDescriptor(fn, key);
 * 		if (own && !own.configurable) continue;
 * 		if (!Object.isExtensible(fn)) break;
 * 		Object.defineProperty(fn, key, Object.getOwnPropertyDescriptor(obj, key));
 * 	}
 * 	return fn;
 * }
 * ```
 *
 * Built-ins the carry does not take (`name` when the object has none, `prototype` of a plain
 * function or a class) do not follow the twin: the node's own `name` is the api path by design, and
 * a `prototype` the function holds non-configurable is the function's own.
 *
 * Fixture (written at run time): `api/tree/first/deep.mjs`, a member of `tree.first` answering "y";
 * `api/g/read.mjs`, a leaf reading `tree.first.hns.x`; `api/f/hns.mjs`, the incoming function; and
 * `api/f/bump.mjs`, a leaf of the same module writing the carried member.
 *
 * @module tests/vitests/suites/addapi/addapi-merge-replace-carries-host-members
 */

import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from "vitest";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";

vi.setConfig({ hookTimeout: 60000, testTimeout: 60000 });

let root = null;
let base = null;
let fDir = null;

beforeAll(() => {
	root = makeTestTmpDirSync("addapi-merge-replace-carries-host-members");
	base = path.join(root, "api");
	mkdirSync(path.join(base, "tree", "first"), { recursive: true });
	writeFileSync(path.join(base, "tree", "first", "deep.mjs"), 'export function y() {\n\treturn "y";\n}\n');
	mkdirSync(path.join(base, "g"), { recursive: true });
	writeFileSync(
		path.join(base, "g", "read.mjs"),
		'import { self } from "@cldmv/slothlet/runtime";\nexport async function hnsX() {\n\treturn self.tree.first.hns.x;\n}\n'
	);
	// The module the add brings: its default is the function that takes the slot, and its leaf writes
	// the carried member through its own node.
	fDir = path.join(base, "f");
	mkdirSync(fDir, { recursive: true });
	writeFileSync(fDir + "/hns.mjs", 'export default function incoming() {\n\treturn "fn";\n}\n');
	// A composed function default beside its own named export, for the composed row.
	mkdirSync(path.join(fDir, "composed"), { recursive: true });
	writeFileSync(
		path.join(fDir, "composed", "index.mjs"),
		'export default function incoming() {\n\treturn "fn";\n}\nexport const extra = "e";\n'
	);
	writeFileSync(
		fDir + "/bump.mjs",
		'import { self } from "@cldmv/slothlet/runtime";\nexport async function bump() {\n\tself.tree.first.hns.x = 2;\n\treturn self.tree.first.hns.x;\n}\n'
	);
	// A leaf of another module deleting the carried member.
	writeFileSync(
		path.join(base, "g", "drop.mjs"),
		'import { self } from "@cldmv/slothlet/runtime";\nexport async function hnsX() {\n\treturn delete self.tree.first.hns.x;\n}\n'
	);
	// A leaf of the composed module writing the carried member through the node it is mounted at.
	writeFileSync(
		path.join(fDir, "composed", "bump.mjs"),
		'import { self } from "@cldmv/slothlet/runtime";\nexport async function bump() {\n\tself.x = 2;\n\treturn self.x;\n}\n'
	);
});

afterAll(() => {
	if (root) rmSync(root, { recursive: true, force: true });
});

/** The file of the rows over a file's own function: a member the host's object has too, and one it has not. */
const toolFile = (text) => `export default Object.assign(function tool() {\n\treturn "${text}";\n}, { own: "${text}", x: "${text}" });\n`;

/**
 * Write the base of the rows over a file's own function: `tree.tool` is a file's function, and `w.put`
 * is a module writing an object over it.
 * @returns {string} The base folder.
 */
function toolBase() {
	const dir = path.join(root, "over-file");
	mkdirSync(path.join(dir, "tree"), { recursive: true });
	writeFileSync(path.join(dir, "tree", "tool.mjs"), toolFile("file1"));
	writeFileSync(path.join(dir, "tree", "other.mjs"), 'export function o() {\n\treturn "o";\n}\n');
	writeFileSync(
		path.join(dir, "w.mjs"),
		'import { self } from "@cldmv/slothlet/runtime";\nexport function put() {\n\tself.tree.tool = { x: 1, y: 2 };\n}\n'
	);
	return dir;
}

/** The file of the module whose function the rows with a later add edit. */
const slotFile = (text) => `export default function slot() {\n\treturn "${text}";\n}\n`;

/**
 * Write the base of the rows with a later add on the path, and the file of the module they reload.
 * @returns {{dir: string, mount: string}} The base folder and the folder of the module's file.
 */
function slotBase() {
	const dir = path.join(root, "later-add");
	const mount = path.join(root, "later-add-f");
	mkdirSync(path.join(dir, "tree"), { recursive: true });
	mkdirSync(mount, { recursive: true });
	writeFileSync(path.join(dir, "tree", "other.mjs"), 'export function o() {\n\treturn "o";\n}\n');
	writeFileSync(path.join(mount, "slot.mjs"), slotFile("F1"));
	return { dir, mount };
}

/**
 * Write the base of the rows that remove the add from over a file's function with a member of its own.
 * @returns {string} The base folder.
 */
function memberBase() {
	const dir = path.join(root, "over-member");
	mkdirSync(path.join(dir, "tree"), { recursive: true });
	writeFileSync(
		path.join(dir, "tree", "tool.mjs"),
		'export default Object.assign(function tool() {\n\treturn "file";\n}, { m0: "m0" });\n'
	);
	writeFileSync(path.join(dir, "tree", "other.mjs"), 'export function o() {\n\treturn "o";\n}\n');
	return dir;
}

/** The symbol the symbol rows key a member by. */
const SYM = Symbol("s");

/**
 * The plain-JS twin: what a fresh copy of the function answers after the host's members are defined
 * on it, with the add's own members and the framework's reserved names left out.
 * @param {Function} fn - A fresh copy of the incoming function.
 * @param {object} obj - The host object, shared with the row.
 * @param {Iterable<PropertyKey>} [brought=[]] - The keys the add brings.
 * @returns {Function} The twin.
 */
function twin(fn, obj, brought = []) {
	const taken = new Set(brought);
	for (const key of Reflect.ownKeys(obj)) {
		if (key === "____childFilePaths" || key === "____filePath") continue;
		if (taken.has(key)) continue;
		const own = Object.getOwnPropertyDescriptor(fn, key);
		if (own && !own.configurable) continue;
		if (!Object.isExtensible(fn)) break;
		Object.defineProperty(fn, key, Object.getOwnPropertyDescriptor(obj, key));
	}
	return fn;
}

/**
 * The incoming function kinds, each made fresh per call. The composed kind is a real module (see the
 * fixture): a function default with named exports is a layer the build composes, which a members map
 * passed as a value is not.
 * @returns {Record<string, Function|object>} The makers.
 */
const FN_KINDS = {
	strict: () =>
		function incoming() {
			return "fn";
		},
	arrow: () => () => "fn",
	async: () =>
		async function incoming() {
			return "fn";
		},
	generator: () =>
		function* incoming() {
			yield "fn";
		},
	class: () =>
		class Incoming {
			static st = "s";
		},
	bound: () => {
		const inner = function inner() {
			return "fn";
		};
		return inner.bind(null);
	},
	method: () =>
		({
			m() {
				return "fn";
			}
		}).m,
	sloppy: () => new Function("return 'fn';"),
	proxy: () =>
		new Proxy(function incoming() {
			return "fn";
		}, {})
};

/** What one test mounts and inspects. */

/** The levels every row runs at: the mount path itself, and one level down. */
const LEVELS = ["mount", "down"];

/** What one test mounts and inspects. */
let api = null;

for (const { config, name } of getMatrixConfigs()) {
	describe(`a merge-replace carries a host-written object's members (#1732) - ${name}`, () => {
		afterEach(async () => {
			if (api?.shutdown) await api.shutdown();
			api = null;
		});

		/**
		 * Create an instance whose api collision mode is merge-replace, with adds enabled.
		 * @param {object} [permissions] - Permission settings replacing the config's own.
		 * @returns {Promise<object>} Slothlet API proxy.
		 */
		function createInstance(permissions) {
			return slothlet({
				...config,
				base,
				silent: true,
				...(permissions ? { permissions } : {}),
				api: {
					...config.api,
					collision: { mode: { initial: "merge", api: "merge-replace" } },
					mutations: { add: true, remove: true, reload: true }
				}
			});
		}

		/**
		 * Write the host object onto `tree.first.hns` and bring the incoming function over it.
		 * @param {object} obj - The object the host writes.
		 * @param {Function|object} incoming - The function (or members map) the add brings.
		 * @param {object} [options] - How to write and where to add.
		 * @param {string} [options.write] - `one go`, `steps`, `after read` or `define`.
		 * @param {string} [options.level] - `mount` adds at `tree.first.hns`, `down` at `tree.first`.
		 * @param {object} [options.permissions] - Permission settings for the instance.
		 * @param {string} [options.id] - The add's module id.
		 * @returns {Promise<{node: object, fn: Function, obj: object, brought: PropertyKey[]}>} The node,
		 *   a fresh copy of the incoming function, the host object, and the keys the add brings.
		 */
		async function carry(obj, incoming, { write = "one go", level = "down", permissions, id = "F" } = {}) {
			// A row that carries in a loop leaves no earlier instance running.
			await api?.shutdown();
			api = await createInstance(permissions);
			await api.tree.first;
			const memberMap = typeof incoming === "function" ? { default: incoming } : incoming;
			const fn = memberMap.default;
			const brought = [];
			for (const key of Reflect.ownKeys(memberMap)) if (key !== "default") brought.push(key);
			for (const key of Reflect.ownKeys(fn)) {
				if (typeof key !== "string") continue;
				const own = Object.getOwnPropertyDescriptor(fn, key);
				if (own?.enumerable) brought.push(key);
			}
			if (write === "one go") {
				api.tree.first.hns = obj;
			} else if (write === "steps") {
				api.tree.first.hns = {};
				for (const key of Reflect.ownKeys(obj)) {
					const descriptor = Object.getOwnPropertyDescriptor(obj, key);
					if ("value" in descriptor) api.tree.first.hns[key] = descriptor.value;
					else Object.defineProperty(api.tree.first.hns, key, descriptor);
				}
			} else if (write === "after read") {
				api.tree.first.hns = { ...obj };
				void api.tree.first.hns;
				for (const key of Reflect.ownKeys(obj)) api.tree.first.hns[key] = obj[key];
			} else if (write === "define") {
				Object.defineProperty(api.tree.first, "hns", { value: obj, writable: true, enumerable: true, configurable: true });
			}
			if (level === "mount") {
				await api.slothlet.api.add("tree.first.hns", memberMap, { id, collision: { mode: "merge-replace" } });
			} else {
				await api.slothlet.api.add("tree.first", { exports: { hns: incoming } }, { id, collision: { mode: "merge-replace" } });
			}
			return { node: api.tree.first.hns, fn, obj, brought };
		}

		/**
		 * The checks one carried member answers: its value, descriptor, `in`, the key lists, spread
		 * and JSON.
		 * @param {object} node - The node.
		 * @param {object} expected - The twin to compare with.
		 * @param {PropertyKey} key - The member.
		 * @returns {void}
		 */
		function answersLike(node, expected, key) {
			expect(node[key]).toEqual(expected[key]);
			expect(Object.getOwnPropertyDescriptor(node, key)).toEqual(Object.getOwnPropertyDescriptor(expected, key));
			expect(key in node).toBe(key in expected);
			expect(Object.keys(node).includes(key)).toBe(Object.keys(expected).includes(key));
			expect(Reflect.ownKeys(node).includes(key)).toBe(Reflect.ownKeys(expected).includes(key));
			expect(JSON.stringify({ ...node })).toBe(JSON.stringify({ ...expected }));
		}

		/**
		 * A function's own keys and descriptors, as a snapshot to compare later: the module's function is
		 * never written, so the snapshot taken before a step is the one after it.
		 * @param {Function} fn - The module's function.
		 * @returns {string[]} One entry per own key, with the descriptor's shape.
		 */
		function ownShape(fn) {
			return Reflect.ownKeys(fn).map((key) => {
				const descriptor = Object.getOwnPropertyDescriptor(fn, key);
				return `${String(key)}:${descriptor === undefined ? "gone" : JSON.stringify(descriptor, (ignored, value) => (typeof value === "function" ? "fn" : value))}`;
			});
		}

		it.each(LEVELS)("%s: carries the primitives the object holds (K1)", async (level) => {
			const obj = { x: 1, str: "s", flag: false, nil: null, u: undefined };
			const { node } = await carry(obj, FN_KINDS.strict(), { level });
			const expected = twin(FN_KINDS.strict(), obj);
			for (const key of ["x", "str", "flag", "nil", "u"]) answersLike(node, expected, key);
			expect("u" in node).toBe(true);
		});

		it.each(LEVELS)("%s: carries the primitives however the object was written (K1)", async (level) => {
			for (const write of ["one go", "steps", "after read", "define"]) {
				const obj = { x: 1, str: "s" };
				const { node } = await carry(obj, FN_KINDS.strict(), { write, level });
				const expected = twin(FN_KINDS.strict(), obj);
				answersLike(node, expected, "x");
				answersLike(node, expected, "str");
			}
		});

		it.each(LEVELS)("%s: carries an object member as a node that reads through (K2)", async (level) => {
			const obj = { y: { x: 2 }, f: () => "f" };
			const { node, obj: written } = await carry(obj, FN_KINDS.strict(), { level });
			const expected = twin(FN_KINDS.strict(), obj);
			expect(node.y.x).toBe(2);
			expect(node.y).toEqual({ x: 2 });
			expect(Object.getOwnPropertyDescriptor(node, "y")).toEqual(Object.getOwnPropertyDescriptor(expected, "y"));
			expect(typeof node.f).toBe("function");
			// The member is the same object: a change behind the api's back shows through.
			written.y.x = 8;
			expect(node.y.x).toBe(8);
		});

		it.each(LEVELS)("%s: carries name and length at the twin's positions (K3)", async (level) => {
			const obj = { x: 1, name: "n", length: 3, y: 2 };
			const { node } = await carry(obj, FN_KINDS.strict(), { level });
			const expected = twin(FN_KINDS.strict(), obj);
			expect(node.name).toBe("n");
			expect(node.length).toBe(3);
			expect(Object.getOwnPropertyDescriptor(node, "name")).toEqual(Object.getOwnPropertyDescriptor(expected, "name"));
			expect(Object.getOwnPropertyDescriptor(node, "length")).toEqual(Object.getOwnPropertyDescriptor(expected, "length"));
			// The twin's key order: the function's own keys keep their place, then the host's new keys.
			expect(Reflect.ownKeys(node)).toEqual(Reflect.ownKeys(expected));
			expect(Object.keys(node)).toEqual(Object.keys(expected));
		});

		it.each(LEVELS)(
			"%s: carries prototype where the function holds it configurable, and keeps it where it does not (K4)",
			async (level) => {
				for (const [kind, carried] of [
					["arrow", true],
					["async", true],
					["bound", true],
					["method", true],
					["class", false],
					["strict", false],
					["generator", false]
				]) {
					const obj = { x: 1, prototype: { p: 1 } };
					const { node, fn } = await carry(obj, FN_KINDS[kind](), { level });
					if (carried) {
						const expected = twin(FN_KINDS[kind](), obj);
						answersLike(node, expected, "prototype");
						if (kind === "bound") {
							// The twin's own answer: a bound function's construct and instanceof go to its
							// target, so the instance is of the target's own prototype, which the carried
							// member only shadows for reads. The two bound functions are distinct, so the
							// honest comparison is the instanceof answer, not a prototype identity.
							expect(new node() instanceof node).toBe(true);
						}
					} else {
						// The function keeps its slot: the host's member is hidden until the add is removed, and
						// the node's `prototype` is the function's own slot — a generator's is a generator
						// object, so the check is by identity, not by structure.
						expect(node.prototype).toBe(fn.prototype);
						expect(Object.getOwnPropertyDescriptor(node, "x")?.value).toBe(1);
					}
				}
			}
		);

		it.each(LEVELS)("%s: carries caller and arguments on a strict function (K5)", async (level) => {
			const obj = { caller: "c", arguments: "a", x: 1 };
			const { node } = await carry(obj, FN_KINDS.strict(), { level });
			const expected = twin(FN_KINDS.strict(), obj);
			answersLike(node, expected, "caller");
			answersLike(node, expected, "arguments");
			expect(JSON.stringify({ ...node })).toContain('"c"');
		});

		it.each(LEVELS)(
			"%s: caller and arguments over a sloppy function answer as the twin's do, and the host's come back on removal (K5)",
			async (level) => {
				// Whether a sloppy function holds `caller` and `arguments` of its own depends on the engine: Node 24
				// holds both ({ value: null, writable: false, enumerable: false, configurable: false }), so the
				// function's own key wins and the host's member is hidden until the add is removed; Node 26 holds
				// neither, so the host's `caller` carries like any other member. The twin answers for the running
				// engine. The node reports the own key configurable where the function holds it non-configurable
				// (issue #1644), so the comparison takes value, writable and enumerable, not configurable.
				const sloppy = { caller: "c", x: 1 };
				const { node } = await carry(sloppy, FN_KINDS.sloppy(), { level });
				const expected = twin(FN_KINDS.sloppy(), sloppy);
				for (const key of ["caller", "arguments"]) {
					expect(node[key]).toBe(expected[key]);
					expect(Reflect.ownKeys(node).includes(key)).toBe(Reflect.ownKeys(expected).includes(key));
					const given = Object.getOwnPropertyDescriptor(node, key);
					const wanted = Object.getOwnPropertyDescriptor(expected, key);
					expect(given?.value).toBe(wanted?.value);
					expect(given?.writable).toBe(wanted?.writable);
					expect(given?.enumerable).toBe(wanted?.enumerable);
				}
				expect(node.x).toBe(1);
				await api.slothlet.api.remove("F");
				expect(node.caller).toBe("c");
				expect(node.x).toBe(1);
			}
		);

		it.each(LEVELS)("%s: carries constructor, toString, valueOf and toJSON as the twin does (K6)", async (level) => {
			const obj = { constructor: "k", toString: "ts", valueOf: "vo", toJSON: "tj", x: 1 };
			const { node } = await carry(obj, FN_KINDS.strict(), { level });
			const expected = twin(FN_KINDS.strict(), obj);
			for (const key of ["constructor", "toString", "valueOf", "toJSON"]) answersLike(node, expected, key);
			expect(node.constructor).toBe("k");
		});

		it.each(LEVELS)("%s: carries call, apply and bind, and the node still calls (K7)", async (level) => {
			const obj = { call: "c", apply: "a", bind: "b", x: 1 };
			const { node } = await carry(obj, FN_KINDS.strict(), { level });
			const expected = twin(FN_KINDS.strict(), obj);
			for (const key of ["call", "apply", "bind"]) answersLike(node, expected, key);
			expect(node()).toBe("fn");
		});

		it.each(LEVELS)("%s: carries Symbol.hasInstance and a symbol member, and instanceof answers (K8)", async (level) => {
			const hasInstance = () => true;
			const obj = { [SYM]: "sym", x: 1 };
			Object.defineProperty(obj, Symbol.hasInstance, { value: hasInstance, writable: true, enumerable: false, configurable: true });
			const { node } = await carry(obj, FN_KINDS.arrow(), { level });
			const expected = twin(FN_KINDS.arrow(), obj);
			expect(node[SYM]).toBe("sym");
			expect(node[Symbol.hasInstance]).toBe(hasInstance);
			expect(Object.getOwnPropertyDescriptor(node, Symbol.hasInstance)).toEqual(
				Object.getOwnPropertyDescriptor(expected, Symbol.hasInstance)
			);
			expect({} instanceof node).toBe(true);
			expect(Object.keys(node)).toEqual(Object.keys(expected));
			expect(Reflect.ownKeys(node)).toEqual(Reflect.ownKeys(expected));
		});

		it.each(LEVELS)("%s: carries an accessor member whose getter never runs while composing (K9)", async (level) => {
			let reads = 0;
			let writes = 0;
			const obj = {
				get g() {
					reads++;
					return `g${reads}`;
				},
				set g(value) {
					writes++;
					this.held = value;
				},
				x: 1
			};
			const { node } = await carry(obj, FN_KINDS.strict(), { write: "define", level });
			expect(reads).toBe(0);
			expect(writes).toBe(0);
			const descriptor = Object.getOwnPropertyDescriptor(node, "g");
			expect(typeof descriptor.get).toBe("function");
			expect(typeof descriptor.set).toBe("function");
			expect(node.g).toBe("g1");
			expect(reads).toBe(1);
			node.g = "w";
			expect(writes).toBe(1);
			expect(node.held).toBe("w");
		});

		it.each(LEVELS)("%s: carries non-enumerable and read-only members with their attributes (K10)", async (level) => {
			const obj = {};
			Object.defineProperty(obj, "h", { value: 3, enumerable: false, writable: true, configurable: true });
			Object.defineProperty(obj, "ro", { value: 4, enumerable: true, writable: false, configurable: true });
			const { node } = await carry(obj, FN_KINDS.strict(), { level });
			const expected = twin(FN_KINDS.strict(), obj);
			answersLike(node, expected, "h");
			answersLike(node, expected, "ro");
			expect(Object.keys(node)).not.toContain("h");
			expect(() => {
				node.ro = 5;
			}).toThrow(TypeError);
			expect(node.ro).toBe(4);
		});

		it.each(LEVELS)("%s: carries an own __proto__ key as an own key (K11)", async (level) => {
			const obj = JSON.parse('{"__proto__": 1, "x": 2}');
			const { node } = await carry(obj, FN_KINDS.strict(), { level });
			const expected = twin(FN_KINDS.strict(), obj);
			answersLike(node, expected, "__proto__");
			expect(node.__proto__).toBe(1);
			expect(Object.getPrototypeOf(node)).toBe(Object.getPrototypeOf(expected));
		});

		it.each(LEVELS)("%s: does not carry a framework-reserved key (K12)", async (level) => {
			const obj = { ____childFilePaths: ["x"], ____filePath: "f", x: 1 };
			const { node } = await carry(obj, FN_KINDS.strict(), { level });
			expect(node.x).toBe(1);
			expect(Object.getOwnPropertyDescriptor(node, "____childFilePaths")).toBe(undefined);
			expect(Object.getOwnPropertyDescriptor(node, "____filePath")).toBe(undefined);
		});

		it.each(LEVELS)("%s: lets the add's own members win (K13)", async (level) => {
			const fn = function incoming() {
				return "fn";
			};
			fn.x = 9;
			fn.y = 8;
			const obj = { x: 1, y: 2, z: 3 };
			const { node } = await carry(obj, fn, { level });
			expect(node.x).toBe(9);
			expect(node.y).toBe(8);
			expect(node.z).toBe(3);
		});

		it.each(LEVELS)(
			"%s: carries nothing to a function closed to new keys, and the host object comes back on remove (K14)",
			async (level) => {
				const obj = { x: 1, y: 2 };
				const { node, fn } = await carry(obj, Object.freeze(FN_KINDS.strict()), { level });
				expect(node.x).toBe(undefined);
				expect("x" in node).toBe(false);
				expect(Object.isFrozen(fn)).toBe(true);
				await api.slothlet.api.remove("F");
				expect(api.tree.first.hns.x).toBe(1);
			}
		);

		it.each(LEVELS)("%s: never writes the module's function (K15)", async (level) => {
			const fn = function incoming() {
				return "fn";
			};
			const obj = { x: 1, name: "n", call: "c", [SYM]: "s" };
			const { node } = await carry(obj, fn, { level });
			const before = ownShape(fn);
			// Writes the layer holds (the carried members) and writes it takes for keys the function holds
			// or inherits as writable (`bind` is neither carried nor the function's own): none of them may
			// land on the module's function.
			node.x = 5;
			node.call = "w";
			node[SYM] = "w";
			node.bind = "b";
			Object.defineProperty(node, "defined", { value: 7, enumerable: true });
			delete node.call;
			await api.slothlet.api.remove("F");
			await api.slothlet.reload();
			expect(ownShape(fn)).toEqual(before);
		});

		it.each(LEVELS)("%s: keeps the host's snapshot: an edit to the object after the add does not show (K16)", async (level) => {
			const obj = { x: 1, y: { a: 1 } };
			const { node } = await carry(obj, FN_KINDS.strict(), { level });
			obj.x = 7;
			expect(node.x).toBe(1);
			obj.y.a = 8;
			expect(node.y.a).toBe(8);
		});

		it.each(LEVELS)("%s: answers writes, defines and deletes on the node like the twin does", async (level) => {
			const obj = { x: 1, name: "n", caller: "c" };
			const { node } = await carry(obj, FN_KINDS.strict(), { level });
			const expected = twin(FN_KINDS.strict(), obj);
			node.x = 5;
			expected.x = 5;
			expect(node.x).toBe(5);
			expect(Object.getOwnPropertyDescriptor(node, "x")).toEqual(Object.getOwnPropertyDescriptor(expected, "x"));
			delete node.x;
			delete expected.x;
			expect("x" in node).toBe("x" in expected);
			node.defined = 9;
			expected.defined = 9;
			expect(node.defined).toBe(9);
			expect(Object.getOwnPropertyDescriptor(node, "defined")).toEqual(Object.getOwnPropertyDescriptor(expected, "defined"));
		});

		it.each(LEVELS)(
			"%s: a write or define of a key the function holds or inherits lands on the layer, never the function",
			async (level) => {
				for (const kind of ["arrow", "strict", "class", "generator"]) {
					const obj = { x: 1 };
					const { node, fn } = await carry(obj, FN_KINDS[kind](), { level });
					const before = ownShape(fn);
					// `bind`, `apply` and `call` are the function's inherited methods; `prototype` is a plain,
					// strict and generator function's own writable member and a class's own read-only one.
					node.bind = 2;
					expect(node.bind).toBe(2);
					node.apply = 3;
					expect(node.apply).toBe(3);
					node.call = 4;
					expect(node.call).toBe(4);
					if (kind === "class") {
						// The class keeps its own non-writable `prototype`: the write is refused, as on the
						// function itself.
						expect(() => {
							node.prototype = 9;
						}).toThrow(TypeError);
						// A class node answers a call the way the class does: only `new` runs it.
						expect(() => node()).toThrow(TypeError);
					} else {
						node.prototype = 9;
						expect(node.prototype).toBe(9);
					}
					// A define of an inherited key is held by the layer, as the write is.
					Object.defineProperty(node, "bind", { value: 6, enumerable: true });
					expect(node.bind).toBe(6);
					if (kind === "arrow") {
						// An arrow has no own `prototype`: the define takes, as on the function.
						Object.defineProperty(node, "prototype", { value: 10, enumerable: true });
						expect(node.prototype).toBe(10);
					} else if (kind !== "class") {
						// A plain and a generator function hold `prototype` non-configurable: the define is
						// refused, as on the function itself.
						expect(() => Object.defineProperty(node, "prototype", { value: 10, enumerable: true })).toThrow(TypeError);
					}
					expect(ownShape(fn)).toEqual(before);
					// The node answers a call as the function does: `fn`, a generator object, or the class's
					// only-with-`new` refusal.
					if (kind === "generator") {
						const answered = node();
						expect(answered.next().value).toBe("fn");
					} else if (kind !== "class") {
						expect(node()).toBe("fn");
					}
				}
			}
		);

		it.each(LEVELS)("%s: removes the carry with the add, and the object answers as it holds now (L1)", async (level) => {
			const obj = { x: 1, y: 2 };
			const { node } = await carry(obj, FN_KINDS.strict(), { level });
			node.x = 5;
			obj.y = 20;
			await api.slothlet.api.remove("F");
			expect(api.tree.first.hns.x).toBe(1);
			expect(api.tree.first.hns.y).toBe(20);
			void node;
		});

		it.each(LEVELS)("%s: removes by id alone, and the object answers as it holds now (L1)", async (level) => {
			const obj = { x: 1 };
			const { node } = await carry(obj, FN_KINDS.strict(), { level });
			await api.slothlet.api.remove("F");
			expect(api.tree.first.hns.x).toBe(1);
			void node;
		});

		it.each(LEVELS)(
			"%s: removes the carry with the add: symbols, accessors and non-enumerable members answer as the object holds them (L1, #1852)",
			async (level) => {
				const tag = Symbol("t");
				let reads = 0;
				const obj = { x: 1, [tag]: "sym" };
				Object.defineProperty(obj, "g", {
					get() {
						reads++;
						return `g${reads}`;
					},
					set(value) {
						this.held = value;
					},
					enumerable: true,
					configurable: true
				});
				Object.defineProperty(obj, "h", { value: 3, enumerable: false, writable: true, configurable: true });
				const { node } = await carry(obj, FN_KINDS.strict(), { level });
				expect(node[tag]).toBe("sym");
				expect(node.h).toBe(3);
				expect(node.g).toBe("g1");
				node.g = "w";
				expect(node.held).toBe("w");
				await api.slothlet.api.remove("F");
				// The object answers as it holds now: the symbol, the non-enumerable member and the accessor
				// come back as the object holds them, and the write made through the node is gone with the add.
				expect(api.tree.first.hns[tag]).toBe("sym");
				expect(api.tree.first.hns.h).toBe(3);
				expect(Object.getOwnPropertyDescriptor(api.tree.first.hns, "h")?.enumerable).toBe(false);
				const gDescriptor = Object.getOwnPropertyDescriptor(api.tree.first.hns, "g");
				expect(typeof gDescriptor?.get).toBe("function");
				expect(typeof gDescriptor?.set).toBe("function");
				const readsBefore = reads;
				expect(api.tree.first.hns.g).toBe(`g${reads}`);
				expect(reads).toBeGreaterThan(readsBefore);
				void node;
			}
		);

		it.each(LEVELS)("%s: reloads with the carried members and the writes made through the node (L2)", async (level) => {
			const obj = { x: 1, y: 2 };
			const { node } = await carry(obj, FN_KINDS.strict(), { level });
			node.x = 5;
			await api.slothlet.reload();
			expect(api.tree.first.hns.x).toBe(5);
			expect(api.tree.first.hns.y).toBe(2);
			expect(typeof api.tree.first.hns).toBe("function");
		});

		it.each(LEVELS)("%s: reloads the path keeping what was written through the node (L3)", async (level) => {
			const obj = { x: 1, caller: "c", name: "n" };
			const { node } = await carry(obj, FN_KINDS.strict(), { level });
			node.x = 5;
			await api.slothlet.api.reload("tree.first.hns");
			// The carry runs again from the object as it stands, and the write made through the node is kept.
			expect(api.tree.first.hns.x).toBe(5);
			expect(api.tree.first.hns.caller).toBe("c");
			expect(api.tree.first.hns.name).toBe("n");
			expect(Reflect.ownKeys(api.tree.first.hns)).toContain("x");
		});

		it("a module reload of a folder add with index.mjs carries again and keeps what was written (L3)", async () => {
			const obj = { x: 1, caller: "c" };
			api = await createInstance();
			await api.tree.first;
			api.tree.first.hns = obj;
			await api.slothlet.api.add("tree.first.hns", path.join(fDir, "composed"), { id: "C", collision: { mode: "merge-replace" } });
			expect(api.tree.first.hns.x).toBe(1);
			expect(api.tree.first.hns.extra).toBe("e");
			api.tree.first.hns.x = 5;
			await api.slothlet.api.reload("C");
			// The fresh function carries from the object as it stands, with the named export beside it, and
			// the write made through the node is kept.
			expect(api.tree.first.hns.x).toBe(5);
			expect(api.tree.first.hns.caller).toBe("c");
			expect(api.tree.first.hns.extra).toBe("e");
		});

		it.each(LEVELS)(
			"%s: a second merge-replace keeps the carry, and removing it gives the first function back with its members and the writes (L6)",
			async (level) => {
				const obj = { x: 1, name: "n" };
				await carry(obj, FN_KINDS.strict(), { level });
				// A fresh reference after every step: a reference taken earlier answers what it was taken from.
				const read = () => api.tree.first.hns;
				expect(read().x).toBe(1);
				expect(read().name).toBe("n");
				read().x = 5;
				const incoming = FN_KINDS.arrow();
				if (level === "mount") {
					await api.slothlet.api.add("tree.first.hns", { default: incoming }, { id: "F2", collision: { mode: "merge-replace" } });
				} else {
					await api.slothlet.api.add("tree.first", { exports: { hns: incoming } }, { id: "F2", collision: { mode: "merge-replace" } });
				}
				// The second function took the slot with the members the layer held, the write included.
				expect(typeof read()).toBe("function");
				expect(read().x).toBe(5);
				expect(read().name).toBe("n");
				const keys = Object.keys(read());
				expect(keys).toEqual([...new Set(keys)]);
				// Removing the second gives the first function back with its members and the writes made
				// through the node.
				await api.slothlet.api.remove("F2");
				expect(typeof read()).toBe("function");
				expect(read().x).toBe(5);
				expect(read().name).toBe("n");
			}
		);

		it.each(LEVELS)("%s: keeps the carry while another module is removed (L7)", async (level) => {
			const obj = { x: 1, name: "n" };
			const { node } = await carry(obj, FN_KINDS.strict(), { level });
			await api.slothlet.api.add("other", { exports: { o: 1 } }, { collision: { mode: "merge-replace" } });
			await api.slothlet.api.remove("other");
			expect(node.x).toBe(1);
			expect(node.name).toBe("n");
		});

		it.each(LEVELS)(
			"%s: a host member held non-configurable, and a frozen host object's members, report as the twin does",
			async (level) => {
				const obj = { x: 1 };
				Object.defineProperty(obj, "nc", { value: 5, enumerable: true, writable: true, configurable: false });
				const { node } = await carry(obj, FN_KINDS.strict(), { level });
				// Before the add the host object reported the member non-configurable; the node does too.
				expect(Object.getOwnPropertyDescriptor(node, "nc")?.configurable).toBe(false);
				const frozen = Object.freeze({ a: 1, b: 2 });
				const { node: frozenNode } = await carry(frozen, FN_KINDS.strict(), { level });
				expect(Object.getOwnPropertyDescriptor(frozenNode, "a")?.configurable).toBe(false);
				expect(Object.getOwnPropertyDescriptor(frozenNode, "b")?.configurable).toBe(false);
			}
		);

		it.each(LEVELS)("%s: a path reload keeps a data member data (descriptor gaps)", async (level) => {
			const obj = { x: 1, y: 2 };
			const { node } = await carry(obj, FN_KINDS.strict(), { level });
			await api.slothlet.api.reload("tree.first.hns");
			const descriptor = Object.getOwnPropertyDescriptor(api.tree.first.hns, "y");
			expect(typeof descriptor?.get).toBe("undefined");
			expect(descriptor?.value).toBe(2);
			expect(descriptor?.writable).toBe(true);
			expect(descriptor?.enumerable).toBe(true);
			void node;
		});

		it("writes onto an unloaded tree.first and the carry still runs when the node loads (L5)", async () => {
			// The lazy folder `tree.first` has not loaded: the host write lands on its lazy wrapper, and
			// the add before the first read carries when the node loads.
			api = await createInstance();
			api.tree.first.hns = { x: 1, name: "n" };
			await api.slothlet.api.add("tree.first.hns", { default: FN_KINDS.strict() }, { id: "F", collision: { mode: "merge-replace" } });
			const node = api.tree.first.hns;
			expect(typeof node).toBe("function");
			expect(node.x).toBe(1);
			expect(node.name).toBe("n");
			expect(node()).toBe("fn");
		});

		it("a lazy folder add carries when the folder's function arrives (L5)", async () => {
			api = await createInstance();
			await api.tree.first;
			api.tree.first.hns = { x: 1, name: "n" };
			await api.slothlet.api.add("tree.first.hns", path.join(fDir, "composed"), { id: "C", collision: { mode: "merge-replace" } });
			// Before the folder's function arrives the node reads as the host object holds it.
			expect(api.tree.first.hns.x).toBe(1);
			// After the load the carry answers, with the folder's named export beside it.
			expect(typeof api.tree.first.hns).toBe("function");
			expect(api.tree.first.hns.x).toBe(1);
			expect(api.tree.first.hns.name).toBe("n");
			expect(api.tree.first.hns.extra).toBe("e");
		});

		it.each(LEVELS)("%s: a scoped remove with a getter-only accessor works", async (level) => {
			let reads = 0;
			const obj = { x: 1 };
			Object.defineProperty(obj, "g", {
				get() {
					reads++;
					return `g${reads}`;
				},
				enumerable: true,
				configurable: true
			});
			await carry(obj, FN_KINDS.strict(), { level });
			void api.tree.first.hns.g;
			const readsBefore = reads;
			// The restore runs the host getter no more than the reads before it did.
			await api.slothlet.api.remove(level === "mount" ? "tree.first.hns" : "tree.first", "F");
			expect(api.tree.first.hns.x).toBe(1);
			expect(Object.getOwnPropertyDescriptor(api.tree.first.hns, "g")?.get).toBeTypeOf("function");
			expect(api.tree.first.hns.g).toBe(`g${reads}`);
			expect(reads).toBeGreaterThan(readsBefore);
		});

		it.each(LEVELS)("%s: a scoped remove with a getter-and-setter accessor runs the host setter never", async (level) => {
			let reads = 0;
			let writes = 0;
			const obj = { x: 1 };
			Object.defineProperty(obj, "g", {
				get() {
					reads++;
					return `g${reads}`;
				},
				set(value) {
					writes++;
					this.held = value;
				},
				enumerable: true,
				configurable: true
			});
			await carry(obj, FN_KINDS.strict(), { level });
			void api.tree.first.hns.g;
			const readsBefore = reads;
			await api.slothlet.api.remove(level === "mount" ? "tree.first.hns" : "tree.first", "F");
			// The whole remove runs the host getter at most twice and its setter never: the restore
			// reads no member value and writes none.
			expect(writes).toBe(0);
			expect(obj.held).toBe(undefined);
			expect(reads).toBeLessThanOrEqual(readsBefore + 2);
			expect(api.tree.first.hns.x).toBe(1);
		});

		it.each(LEVELS)("%s: a module the rules deny reads the carried member before and after the add (P1)", async (level) => {
			const obj = { x: 1 };
			api = await createInstance({
				policy: "deny",
				rules: [
					{ caller: "**", target: "**", effect: "allow" },
					{ caller: "g.**", target: "tree.first.hns.x", effect: "deny" }
				]
			});
			await api.g;
			api.tree.first.hns = obj;
			await expect(api.g.read.hnsX()).rejects.toThrow();
			if (level === "mount") {
				await api.slothlet.api.add("tree.first.hns", { default: FN_KINDS.strict() }, { id: "F", collision: { mode: "merge-replace" } });
			} else {
				await api.slothlet.api.add(
					"tree.first",
					{ exports: { hns: FN_KINDS.strict() } },
					{ id: "F", collision: { mode: "merge-replace" } }
				);
			}
			await expect(api.g.read.hnsX()).rejects.toThrow();
			expect(api.tree.first.hns.x).toBe(1);
		});

		it("the module the add brought writes the carried member; a stranger is refused; the host is not (P2)", async () => {
			const obj = { x: 1 };
			api = await createInstance({
				policy: "deny",
				rules: [
					{ caller: "**", target: "**", effect: "allow" },
					{ caller: "g.**", target: "tree.first.**", effect: "deny" }
				]
			});
			await api.g;
			api.tree.first.hns = obj;
			// The folder add at `tree.first` brings the writing leaf `tree.first.bump`, whose module owns
			// `tree.first.**`; the inline add at the mount then takes the slot with the carry (a folder add
			// does not take it — #2000), so the module the add brought writes the carried member through
			// its own leaf.
			await api.slothlet.api.add("tree.first", fDir, { id: "F", collision: { mode: "merge-replace" } });
			await api.slothlet.api.add("tree.first.hns", { default: FN_KINDS.strict() }, { id: "F2", collision: { mode: "merge-replace" } });
			expect(await api.tree.first.bump()).toBe(2);
			expect(api.tree.first.hns.x).toBe(2);
			// A module the rules deny is refused the whole subtree, carried members included.
			await expect(api.g.read.hnsX()).rejects.toThrow();
			// The host writes it as it pleases.
			api.tree.first.hns.x = 3;
			expect(api.tree.first.hns.x).toBe(3);
		});

		it.each(LEVELS)(
			"%s: a run without a tree of its own writes through; a run with one reads the carry as the instance does (P3)",
			async (level) => {
				const obj = { x: 1 };
				const { node } = await carry(obj, FN_KINDS.strict(), {
					level,
					permissions: { policy: "deny", rules: [{ caller: "**", target: "**", effect: "allow" }] }
				});
				// A run without a tree of its own writes through to the instance's layer.
				await api.slothlet.context.run({}, async () => {
					node.x = 5;
				});
				expect(api.tree.first.hns.x).toBe(5);
				// A run with a tree of its own reads the carried member as the instance holds it now.
				await api.slothlet.context.run.self({}, async (view) => {
					await api.slothlet.api.add("runOwn", { exports: { r: 1 } }, { id: "runOwn" });
					expect(view.tree.first.hns.x).toBe(5);
					view.tree.first.hns.x = 9;
					expect(view.tree.first.hns.x).toBe(9);
				});
				// The write the run made through the member stays in the run: a view of the node is what the
				// run's `self` hands the member out as, so the write is the run's to keep, and the instance
				// holds what it held before the run took.
				expect(api.tree.first.hns.x).toBe(5);
			}
		);

		it.each(LEVELS)("%s: run.self reads the carried members as the instance does (P4)", async (level) => {
			const obj = { x: 1, name: "n" };
			const { node } = await carry(obj, FN_KINDS.strict(), {
				level,
				permissions: { policy: "deny", rules: [{ caller: "**", target: "**", effect: "allow" }] }
			});
			await api.slothlet.context.run.self({}, async (view) => {
				expect(view.tree.first.hns.x).toBe(node.x);
				expect(view.tree.first.hns.name).toBe(node.name);
			});
			expect(await api.slothlet.context.run({}, () => api.tree.first.hns.x)).toBe(1);
		});

		/**
		 * Bring a second function over the node `carry` built, at the same level.
		 * @param {string} level - `mount` or `down`.
		 * @param {Function} incoming - The function the add brings.
		 * @param {string} id - The add's module id.
		 * @returns {Promise<void>}
		 */
		async function addAgain(level, incoming, id) {
			const options = { id, collision: { mode: "merge-replace" } };
			if (level === "mount") await api.slothlet.api.add("tree.first.hns", { default: incoming }, options);
			else await api.slothlet.api.add("tree.first", { exports: { hns: incoming } }, options);
		}

		/** Every level crossed with a reload by the node's path and by the first add's module id. */
		const RELOADS = LEVELS.flatMap((level) => [
			[level, "tree.first.hns"],
			[level, "F"]
		]);

		it.each(RELOADS)("%s: reload(%s), then removing the later add leaves the earlier add's function", async (level, target) => {
			await carry({ x: 1, y: { a: 1 } }, () => "f1", { level });
			await addAgain(level, () => "f2", "F2");
			await api.slothlet.api.reload(target);
			await api.slothlet.api.remove("F2");
			expect(api.tree.first.hns()).toBe("f1");
			expect(api.tree.first.hns.x).toBe(1);
			expect(api.tree.first.hns.y.a).toBe(1);
		});

		it.each(LEVELS)("%s: a run with a tree of its own deletes a carried member for itself alone", async (level) => {
			for (const remove of [(view) => delete view.tree.first.hns.x, (view) => view.g.drop.hnsX()]) {
				await carry({ x: 1, w: 1 }, FN_KINDS.strict(), {
					level,
					permissions: { policy: "deny", rules: [{ caller: "**", target: "**", effect: "allow" }] }
				});
				api.tree.first.hns.w = 2;
				await api.slothlet.context.run.self({}, async (view) => {
					await api.slothlet.api.add("runOwn", { exports: { r: 1 } }, { id: "runOwn" });
					await remove(view);
					delete view.tree.first.hns.w;
					expect(view.tree.first.hns.x).toBeUndefined();
					expect("x" in view.tree.first.hns).toBe(false);
					expect(Object.keys(view.tree.first.hns)).toEqual([]);
				});
				expect(api.tree.first.hns.x).toBe(1);
				expect(api.tree.first.hns.w).toBe(2);
				expect(Object.keys(api.tree.first.hns)).toEqual(["x", "w"]);
				await api.shutdown();
				api = null;
			}
		});

		it.each(LEVELS)("%s: a nested run with a tree of its own reaches the carried object member", async (level) => {
			await carry({ x: 1, y: { a: 1 } }, FN_KINDS.strict(), {
				level,
				permissions: { policy: "deny", rules: [{ caller: "**", target: "**", effect: "allow" }] }
			});
			await api.slothlet.context.run.self({}, async (view) => {
				await api.slothlet.api.add("runOwn", { exports: { r: 1 } }, { id: "runOwn" });
				view.tree.first.hns.y.a = 5;
				await view.slothlet.context.run.self({}, async (inner) => {
					await inner.slothlet.api.add("runInner", { exports: { r: 1 } }, { id: "runInner" });
					expect(Object.keys(inner.tree.first.hns)).toEqual(["x", "y"]);
					expect(typeof inner.tree.first.hns.y?.a).toBe("number");
					inner.tree.first.hns.y.a = 6;
					expect(inner.tree.first.hns.y.a).toBe(6);
				});
				expect(view.tree.first.hns.y.a).toBe(5);
			});
			expect(api.tree.first.hns.y.a).toBe(1);
		});

		it.each(RELOADS)("%s: reload(%s) carries an object member again and keeps what was written", async (level, target) => {
			await carry({ x: 1, y: { a: 1 } }, FN_KINDS.strict(), { level });
			await api.slothlet.api.reload(target);
			expect(api.tree.first.hns.y?.a).toBe(1);
			api.tree.first.hns.x = 5;
			api.tree.first.hns.y = { a: 5 };
			await api.slothlet.api.reload(target);
			expect(api.tree.first.hns.x).toBe(5);
			expect(api.tree.first.hns.y?.a).toBe(5);
			expect(Object.keys(api.tree.first.hns)).toEqual(["x", "y"]);
		});

		it.each(RELOADS)("%s: reload(%s) keeps the members written through the node after the add", async (level, target) => {
			await carry({ q: 1 }, FN_KINDS.strict(), { level });
			api.tree.first.hns.x = 1;
			api.tree.first.hns.y = { a: 1 };
			await api.slothlet.api.reload(target);
			expect(Object.keys(api.tree.first.hns)).toEqual(["q", "x", "y"]);
			expect(api.tree.first.hns.x).toBe(1);
			expect(api.tree.first.hns.y?.a).toBe(1);
			expect(api.tree.first.hns.q).toBe(1);
		});

		it.each(
			LEVELS.flatMap((level) => [
				[level, "a tree of its own"],
				[level, "no tree of its own"]
			])
		)("%s: a reload a run makes keeps what the run wrote, with %s", async (level, tree) => {
			await carry({ x: 1, y: { a: 1 } }, FN_KINDS.strict(), {
				level,
				permissions: { policy: "deny", rules: [{ caller: "**", target: "**", effect: "allow" }] }
			});
			await api.slothlet.context.run.self({}, async (view) => {
				if (tree === "a tree of its own") await api.slothlet.api.add("runOwn", { exports: { r: 1 } }, { id: "runOwn" });
				view.tree.first.hns.x = 9;
				view.tree.first.hns.y.a = 9;
				view.tree.first.hns.z = 9;
				await view.slothlet.api.reload("tree.first.hns");
				expect(view.tree.first.hns.x).toBe(9);
				expect(view.tree.first.hns.y?.a).toBe(9);
				expect(view.tree.first.hns.z).toBe(9);
			});
		});

		const OVER_FILE = ["host", "a module"].flatMap((writer) =>
			LEVELS.flatMap((level) =>
				["path", "id", "parent", "full"].flatMap((reload) => [false, true].map((edited) => [writer, level, reload, edited]))
			)
		);

		it.each(OVER_FILE)(
			"over a file function, written by %s, added at the %s: a %s reload (file edited: %s) keeps every carried member",
			async (writer, level, reload, edited) => {
				const dir = toolBase();
				api = await slothlet({
					...config,
					base: dir,
					silent: true,
					api: {
						...config.api,
						collision: { mode: { initial: "merge", api: "merge-replace" }, override: true },
						mutations: { add: true, remove: true, reload: true }
					}
				});
				await api.tree.tool();
				if (writer === "host") api.tree.tool = { x: 1, y: 2 };
				else await api.w.put();
				const added = function added() {
					return "added";
				};
				if (level === "mount")
					await api.slothlet.api.add("tree.tool", { default: added }, { id: "F", collision: { mode: "merge-replace" } });
				else await api.slothlet.api.add("tree", { exports: { tool: added } }, { id: "F", collision: { mode: "merge-replace" } });
				if (edited) writeFileSync(path.join(dir, "tree", "tool.mjs"), toolFile("file2"));
				const check = async () => {
					expect(await api.tree.tool()).toBe("added");
					expect(api.tree.tool.x).toBe(1);
					expect(api.tree.tool.y).toBe(2);
					expect(api.tree.tool.own).toBe(undefined);
					expect(Object.keys(api.tree.tool)).toEqual(["x", "y"]);
				};
				await check();
				const run = () =>
					reload === "full" ? api.slothlet.reload() : api.slothlet.api.reload({ path: "tree.tool", id: "F", parent: "tree" }[reload]);
				await run();
				await check();
				await run();
				await check();
			}
		);

		/**
		 * An instance over a base of its own, with later adds on one path allowed.
		 * @param {string} dir - The base folder.
		 * @returns {Promise<object>} Slothlet API proxy.
		 */
		function createOver(dir) {
			return slothlet({
				...config,
				base: dir,
				silent: true,
				api: {
					...config.api,
					collision: { mode: { initial: "merge", api: "merge-replace" }, override: true },
					mutations: { add: true, remove: true, reload: true }
				}
			});
		}

		// The later adds are made at the mount. A function merged in over the add is not reloaded by its own id or by
		// the node's path here, nor are members added with merge-replace reloaded by the node's path.
		const LATER_ADD = ["members", "a function"].flatMap((brings) =>
			["merge", "merge-replace"].flatMap((mode) =>
				["F", "tree.slot", "C"]
					.filter((reload) => !(brings === "a function" && mode === "merge" && reload !== "F"))
					.filter((reload) => !(brings === "members" && mode === "merge-replace" && reload === "tree.slot"))
					.map((reload) => [brings, mode, "mount", reload])
			)
		);

		it.each(LATER_ADD)(
			"after a later add of %s with %s, added at the %s: reload(%s) leaves the node the function that is live",
			async (brings, mode, level, reload) => {
				const { dir, mount } = slotBase();
				api = await createOver(dir);
				await api.tree.other.o();
				api.tree.slot = { x: 1, y: 2 };
				const collision = { mode: "merge-replace" };
				if (level === "mount") await api.slothlet.api.add("tree.slot", path.join(mount, "slot.mjs"), { id: "F", collision });
				else await api.slothlet.api.add("tree", path.join(mount, "slot.mjs"), { id: "F", collision });
				const later =
					brings === "members"
						? { k: 1 }
						: function later() {
								return "C1";
							};
				const content = level === "down" ? { exports: { slot: later } } : brings === "members" ? { exports: later } : { default: later };
				await api.slothlet.api.add(level === "mount" ? "tree.slot" : "tree", content, { id: "C", collision: { mode } });
				const takesSlot = brings === "a function" && mode === "merge-replace";
				expect(await api.tree.slot()).toBe(takesSlot ? "C1" : "F1");
				writeFileSync(path.join(mount, "slot.mjs"), slotFile("F2"));
				await api.slothlet.api.reload(reload);
				expect(await api.tree.slot()).toBe(takesSlot ? "C1" : reload === "C" ? "F1" : "F2");
				expect(api.tree.slot.x).toBe(1);
				expect(api.tree.slot.y).toBe(2);
				if (brings === "members") expect(api.tree.slot.k).toBe(1);
				await api.slothlet.api.remove("C");
				expect(await api.tree.slot()).toBe(reload === "C" ? "F1" : "F2");
				expect(api.tree.slot.x).toBe(1);
				expect(api.tree.slot.y).toBe(2);
			}
		);

		// One level down with a path reload first, the root module's file is read again and is what the
		// removal leaves: that shape is not one of these rows.
		it.each([
			["mount", false],
			["mount", true],
			["down", false]
		])(
			"over a file function with a member of its own, added at the %s (path reload first: %s): removing the add leaves the object",
			async (level, reloaded) => {
				api = await createOver(memberBase());
				await api.tree.tool();
				api.tree.tool = { x: 1, y: { a: 1 } };
				const added = function added() {
					return "added";
				};
				if (level === "mount")
					await api.slothlet.api.add("tree.tool", { default: added }, { id: "F", collision: { mode: "merge-replace" } });
				else await api.slothlet.api.add("tree", { exports: { tool: added } }, { id: "F", collision: { mode: "merge-replace" } });
				if (reloaded) await api.slothlet.api.reload("tree.tool");
				await api.slothlet.api.remove("F");
				expect(api.tree.tool.x).toBe(1);
				expect(api.tree.tool.y?.a).toBe(1);
			}
		);

		it.each(["merge", "merge-replace"])(
			"reloading a later add (%s) under another module's live function keeps the host's members",
			async (mode) => {
				const { dir, mount } = slotBase();
				api = await createOver(dir);
				await api.tree.other.o();
				api.tree.slot = { x: 1, y: 2 };
				await api.slothlet.api.add("tree.slot", path.join(mount, "slot.mjs"), { id: "F", collision: { mode: "merge-replace" } });
				await api.slothlet.api.add("tree.slot", { exports: { k: 1 } }, { id: "C", collision: { mode } });
				await api.slothlet.api.reload("C");
				expect(await api.tree.slot()).toBe("F1");
				expect(Object.keys(api.tree.slot).sort()).toEqual(["k", "x", "y"]);
				expect(api.tree.slot.x).toBe(1);
				expect(api.tree.slot.y).toBe(2);
				expect(api.tree.slot.k).toBe(1);
				await api.slothlet.api.remove("C");
				expect(await api.tree.slot()).toBe("F1");
				expect(api.tree.slot.x).toBe(1);
				expect(api.tree.slot.y).toBe(2);
			}
		);

		it("carries to a module proxy over a function", async () => {
			const obj = { x: 1 };
			const { node } = await carry(obj, FN_KINDS.proxy());
			expect(node.x).toBe(1);
			expect(node()).toBe("fn");
		});

		it("carries to a composed function default beside its own members", async () => {
			const obj = { x: 1, name: "n" };
			api = await createInstance();
			await api.tree.first;
			api.tree.first.hns = obj;
			// The module the add brings is a real one: its function default and its named export compose
			// into the layer the build lays over the function, and the carry joins that layer.
			await api.slothlet.api.add("tree.first.hns", path.join(fDir, "composed"), { id: "F", collision: { mode: "merge-replace" } });
			const node = api.tree.first.hns;
			expect(node.x).toBe(1);
			expect(node.name).toBe("n");
			expect(node.extra).toBe("e");
			expect(node()).toBe("fn");
			// Construction goes through the function, as for a composed default.
			expect(new node() instanceof node).toBe(true);
		});
	});
}
