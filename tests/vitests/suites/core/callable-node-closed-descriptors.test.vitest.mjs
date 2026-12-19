/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/core/callable-node-closed-descriptors.test.vitest.mjs
 *	@Date: 2026-12-18T15:00:00-08:00 (1797634800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T15:00:00-08:00 (1797634800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A callable node closed with seal, freeze or preventExtensions describes its own function keys as a plain function does.
 * @description
 * A folder file with a default-exported function and a named export is a callable node. After `Object.seal`, `Object.freeze`,
 * `Object.preventExtensions` or `Object.preventExtensions` with a member fixed first, each own key's descriptor, `Object.isFrozen`,
 * `Object.isSealed`, `Object.isExtensible` and `Reflect.ownKeys` are compared with a plain function closed the same way, on a callable node
 * at the root and one nested, for a function and an arrow function, in eager and lazy, async and live.
 *
 * Fixture (written at run time): `fnode.mjs` and `arrow.mjs` (default function plus a named export) `ns/fnode.mjs` and `ns/sibling.mjs`.
 *
 * @module tests/vitests/suites/core/callable-node-closed-descriptors
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "callable-node-closed-descriptors");
const BASE = path.join(ROOT, "api");

const FUNCTION_SOURCE = `export default function fnode(a, b) {
	return a + b;
}
export const extra = 1;
`;
const ARROW_SOURCE = `export default (a) => a;
export const extra = 1;
`;

const CLASS_SOURCE = `export default class Klass {
	constructor(a) {
		this.a = a;
	}
}
export const extra = 1;
`;

const closers = {
	freeze: (o) => Object.freeze(o),
	seal: (o) => Object.seal(o),
	"preventExtensions": (o) => Object.preventExtensions(o),
	"preventExtensions with a fixed member": (o) => {
		Object.defineProperty(o, "extra", { configurable: false });
		Object.preventExtensions(o);
	}
};

const shape = (o) => ({
	keys: Reflect.ownKeys(o).map(String),
	descriptors: Object.fromEntries(
		Reflect.ownKeys(o).map((key) => {
			const held = Object.getOwnPropertyDescriptor(o, key);
			return [String(key), { writable: held.writable, enumerable: held.enumerable, configurable: held.configurable }];
		})
	),
	frozen: Object.isFrozen(o),
	sealed: Object.isSealed(o),
	extensible: Object.isExtensible(o)
});

const twinOf = (kind) => {
	const twin =
		kind === "arrow"
			? { default: (a) => a }.default
			: function fnode(a, b) {
					return a + b;
				};
	twin.extra = 1;
	return twin;
};

const configs = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
const targets = [
	{ label: "a function at the root", kind: "function", pick: (api) => api.fnode },
	{ label: "an arrow function at the root", kind: "arrow", pick: (api) => api.arrow },
	{ label: "a function nested", kind: "function", pick: (api) => api.ns.fnode }
];

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(path.join(BASE, "ns"), { recursive: true });
	writeFileSync(path.join(BASE, "fnode.mjs"), FUNCTION_SOURCE);
	writeFileSync(path.join(BASE, "arrow.mjs"), ARROW_SOURCE);
	writeFileSync(path.join(BASE, "ns", "fnode.mjs"), FUNCTION_SOURCE);
	writeFileSync(path.join(BASE, "ns", "sibling.mjs"), "export const other = 2;\n");
	writeFileSync(path.join(BASE, "klass.mjs"), CLASS_SOURCE);
	for (const key of ["prototype", "name", "length"]) {
		mkdirSync(path.join(BASE, "m" + key, key), { recursive: true });
		writeFileSync(path.join(BASE, "m" + key, "m" + key + ".mjs"), `export default function m${key}() {\n\treturn 1;\n}\n`);
		writeFileSync(path.join(BASE, "m" + key, key, "get.mjs"), "export function get() {\n\treturn 1;\n}\n");
	}
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

describe.each(configs)("a callable node closed describes its own keys as a plain function does ($mode, $runtime)", ({ mode, runtime }) => {
	describe.each(Object.entries(closers))("%s", (_name, close) => {
		it.each(targets)("$label", async ({ kind, pick }) => {
			const api = await slothlet({ api: { mutations: { freeze: true } }, base: BASE, mode, runtime, silent: true });
			try {
				// A lazy folder not loaded yet is closed once loaded (see sealShell), so the member is awaited first.
				await pick(api).extra;
				const node = pick(api);
				const twin = twinOf(kind);
				close(node);
				close(twin);
				expect(shape(node)).toEqual(shape(twin));
			} finally {
				await api.shutdown();
			}
		});
	});
});

const closerList = Object.entries(closers);

// What a write or a definition does to a closed node and to the same plain function, in sloppy and strict code.
// The test runner names an anonymous default export; plain Node names it "default", as the twin is.
const named = (value) => (value === "__vite_ssr_export_default__" ? "default" : value);
const attempts = (o) => {
	const out = {};
	out.setLength = Reflect.set(o, "length", 9);
	out.readLength = o.length;
	out.defineLength = Reflect.defineProperty(o, "length", { value: 7 });
	out.readLengthAfter = o.length;
	out.setName = Reflect.set(o, "name", "other");
	out.readName = named(o.name);
	out.defineName = Reflect.defineProperty(o, "name", { value: "third" });
	out.readNameAfter = named(o.name);
	out.strictSet = (() => {
		"use strict";
		try {
			o.length = 1;
			return "no throw";
		} catch (error) {
			return error.constructor.name;
		}
	})();
	out.strictName = (() => {
		"use strict";
		try {
			o.name = "x";
			return "no throw";
		} catch (error) {
			return error.constructor.name;
		}
	})();
	out.descriptor = ["length", "name"].map((key) => {
		const held = Object.getOwnPropertyDescriptor(o, key);
		return [key, named(held.value), held.writable, held.configurable];
	});
	return out;
};

describe.each(configs)(
	"writes and definitions of a closed callable node's length and name are as a plain function's ($mode, $runtime)",
	({ mode, runtime }) => {
		describe.each(closerList)("%s", (_name, close) => {
			it.each(targets)("$label", async ({ kind, pick }) => {
				const api = await slothlet({ api: { mutations: { freeze: true } }, base: BASE, mode, runtime, silent: true });
				try {
					await pick(api).extra;
					const node = pick(api);
					const twin = twinOf(kind);
					close(node);
					close(twin);
					expect(attempts(node)).toEqual(attempts(twin));
				} finally {
					await api.shutdown();
				}
			});
		});
	}
);

describe.each(configs)(
	"a closed class node and a call of a closed node are as a plain class's and function's ($mode, $runtime)",
	({ mode, runtime }) => {
		describe.each(closerList)("%s", (_name, close) => {
			it("class node: shape, writes, construct", async () => {
				const api = await slothlet({ api: { mutations: { freeze: true } }, base: BASE, mode, runtime, silent: true });
				try {
					await api.klass.extra;
					const twin = class Klass {
						constructor(a) {
							this.a = a;
						}
					};
					twin.extra = 1;
					close(api.klass);
					close(twin);
					// A class node's own `prototype` stays writable, its documented shape; a plain class holds it read-only.
					const classShape = (o) => {
						const held = shape(o);
						held.descriptors.prototype.writable = undefined;
						return held;
					};
					expect(classShape(api.klass)).toEqual(classShape(twin));
					expect(attempts(api.klass)).toEqual(attempts(twin));
					expect(new api.klass(5).a).toBe(new twin(5).a);
				} finally {
					await api.shutdown();
				}
			});
			it("function node: still called", async () => {
				const api = await slothlet({ api: { mutations: { freeze: true } }, base: BASE, mode, runtime, silent: true });
				try {
					await api.fnode.extra;
					close(api.fnode);
					expect(await api.fnode(1, 2)).toBe(3);
				} finally {
					await api.shutdown();
				}
			});
		});
	}
);

describe.each(configs)(
	"a member named prototype, name or length of a callable node is not pinned by preventExtensions ($mode, $runtime)",
	({ mode, runtime }) => {
		describe.each(["prototype", "name", "length"])("%s", (key) => {
			it.each(["preventExtensions", "preventExtensions with a fixed member"])("%s", async (closerName) => {
				const api = await slothlet({ api: { mutations: { freeze: true } }, base: BASE, mode, runtime, silent: true });
				try {
					const node = api["m" + key];
					await node[key];
					// An arrow function has no own prototype, so a member of that name is as configurable on it as on the node.
					const twin = key === "prototype" ? () => {} : function twin() {};
					Object.defineProperty(twin, key, { value: { get: 1 }, writable: true, enumerable: true, configurable: true });
					twin.extra = 1;
					Object.defineProperty(node, "extra", { value: 1, writable: true, enumerable: true, configurable: true });
					if (closerName === "preventExtensions") {
						Object.preventExtensions(node);
						Object.preventExtensions(twin);
					} else {
						Object.defineProperty(node, key, { enumerable: true });
						Object.defineProperty(twin, key, { enumerable: true });
						Object.preventExtensions(node);
						Object.preventExtensions(twin);
					}
					const held = Object.getOwnPropertyDescriptor(node, key);
					const plain = Object.getOwnPropertyDescriptor(twin, key);
					expect(held.configurable).toBe(plain.configurable);
					expect(held.writable).toBe(plain.writable);
					expect(Reflect.defineProperty(node, key, { value: 5 })).toBe(Reflect.defineProperty(twin, key, { value: 5 }));
					expect(node[key]).toBe(twin[key]);
				} finally {
					await api.shutdown();
				}
			});
		});
	}
);

describe.each(configs)(
	"a node closed with preventExtensions answers the length and name of the function a reload brought ($mode, $runtime)",
	({ mode, runtime }) => {
		it("length and name follow the reloaded function", async () => {
			const dir = path.join(ROOT, "reload-" + mode + "-" + runtime);
			mkdirSync(dir, { recursive: true });
			writeFileSync(path.join(dir, "fnode.mjs"), FUNCTION_SOURCE);
			writeFileSync(path.join(dir, "arrow.mjs"), ARROW_SOURCE);
			writeFileSync(path.join(dir, "logger.mjs"), "export default function log(a, b) {\n\treturn a + b;\n}\nexport const extra = 1;\n");
			const api = await slothlet({ api: { mutations: { freeze: true } }, base: dir, mode, runtime, silent: true });
			try {
				await api.logger.extra;
				const before = { length: api.logger.length, name: api.logger.name };
				expect(before.length).toBe(2);
				Object.preventExtensions(api.logger);
				expect(api.logger.length).toBe(2);
				const closedName = api.logger.name;
				expect(closedName).toBe("log");
				writeFileSync(
					path.join(dir, "logger.mjs"),
					"export default function logNew(a, b, c, d) {\n\treturn a + b + c + d;\n}\nexport const extra = 1;\n"
				);
				await api.slothlet.api.reload("logger");
				expect(api.logger.length).toBe(4);
				expect(api.logger.name).toBe("logNew");
				expect(Object.getOwnPropertyDescriptor(api.logger, "length").value).toBe(4);
				expect(Reflect.defineProperty(api.logger, "length", { value: 6 })).toBe(true);
				expect(api.logger.length).toBe(6);
			} finally {
				await api.shutdown();
			}
		});
	}
);
