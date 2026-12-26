/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/core/callable-node-open-descriptors.test.vitest.mjs
 *	@Date: 2026-12-18T15:47:50-08:00 (1797637670)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T16:13:23-08:00 (1797639203)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An open callable node describes its own function keys, and a member defined non-configurable, as a plain function does.
 * @description
 * A folder file with a default-exported function and a named export is a callable node. Open, and after `Object.preventExtensions`,
 * `Object.seal` and `Object.freeze`, its own keys (`length`, `name`, `prototype`) and a member defined non-configurable but writable
 * (written, read, deleted and redefined) are compared with a plain function, in eager and lazy, async and live (#1644, #1645).
 *
 * Fixture (written at run time): `fnode.mjs` (default function plus a named export) and `klass.mjs` (default class plus a named export).
 *
 * @module tests/vitests/suites/core/callable-node-open-descriptors
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "callable-node-open-descriptors");
const BASE = path.join(ROOT, "api");

const FUNCTION_SOURCE = `export default function fnode(a, b) {
	return a + b;
}
export const extra = 1;
`;
const CLASS_SOURCE = `export default class Klass {
	constructor(a) {
		this.a = a;
	}
}
export const extra = 1;
`;

const BARE_SOURCE = `export default function bare(a, b) {
	return a + b;
}
`;
const GENERATOR_SOURCE = `export default function* gen() {
	yield 1;
}
export const extra = 1;
`;

const configs = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

const closers = {
	open: () => {},
	preventExtensions: (o) => Object.preventExtensions(o),
	seal: (o) => Object.seal(o),
	freeze: (o) => Object.freeze(o)
};

const keyShape = (o) => ({
	keys: Reflect.ownKeys(o).map(String),
	descriptors: Object.fromEntries(
		Reflect.ownKeys(o).map((key) => {
			const held = Object.getOwnPropertyDescriptor(o, key);
			return [String(key), { writable: held.writable, enumerable: held.enumerable, configurable: held.configurable }];
		})
	),
	extensible: Object.isExtensible(o),
	sealed: Object.isSealed(o),
	frozen: Object.isFrozen(o)
});

const members = ["added", "extra"];
const fixed = (o, MEMBER) => {
	const out = {};
	const held = Object.getOwnPropertyDescriptor(o, MEMBER);
	out.descriptor = held && [held.value, held.writable, held.enumerable, held.configurable];
	out.set = Reflect.set(o, MEMBER, 2);
	out.read = o[MEMBER];
	out.strictSet = (() => {
		"use strict";
		try {
			o[MEMBER] = 3;
			return "no throw";
		} catch (error) {
			return error.constructor.name;
		}
	})();
	out.readAfterStrict = o[MEMBER];
	out.delete = Reflect.deleteProperty(o, MEMBER);
	out.redefineValue = Reflect.defineProperty(o, MEMBER, { value: 4 });
	out.readRedefined = o[MEMBER];
	out.redefineConfigurable = Reflect.defineProperty(o, MEMBER, { configurable: true });
	out.redefineReadOnly = Reflect.defineProperty(o, MEMBER, { writable: false });
	out.setAfterReadOnly = Reflect.set(o, MEMBER, 5);
	out.readEnd = o[MEMBER];
	out.attrs = (({ writable, enumerable, configurable }) => [writable, enumerable, configurable])(
		Object.getOwnPropertyDescriptor(o, MEMBER) ?? {}
	);
	return out;
};

const functionTwin = () => {
	const twin = function fnode(a, b) {
		return a + b;
	};
	twin.extra = 1;
	return twin;
};
const classTwin = () => {
	const twin = class Klass {
		constructor(a) {
			this.a = a;
		}
	};
	twin.extra = 1;
	return twin;
};

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(BASE, { recursive: true });
	writeFileSync(path.join(BASE, "fnode.mjs"), FUNCTION_SOURCE);
	writeFileSync(path.join(BASE, "klass.mjs"), CLASS_SOURCE);
	writeFileSync(path.join(BASE, "bare.mjs"), BARE_SOURCE);
	writeFileSync(path.join(BASE, "gen.mjs"), GENERATOR_SOURCE);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

// A class node's `prototype` is the documented shape (see function-node-prototype-descriptor): configurable while open, and
// writable once closed, where a plain class holds it read-only and not configurable. A function node's is a plain function's.
const lenient = (held, isClass) => {
	if (isClass && held.descriptors?.prototype) {
		held.descriptors.prototype.writable = undefined;
		held.descriptors.prototype.configurable = undefined;
	}
	return held;
};

describe.each(configs)(
	"a callable node's own keys and a non-configurable writable member are a plain function's ($mode, $runtime)",
	({ mode, runtime }) => {
		describe.each(Object.entries(closers))("%s", (_name, close) => {
			for (const [label, pick, twinOf, isClass] of [
				["function node", (api) => api.fnode, functionTwin, false],
				["class node", (api) => api.klass, classTwin, true]
			]) {
				it(`${label}: own keys`, async () => {
					const api = await slothlet({ api: { mutations: { freeze: true } }, base: BASE, mode, runtime, silent: true });
					try {
						await pick(api).extra;
						const node = pick(api);
						const twin = twinOf();
						close(node);
						close(twin);
						expect(lenient(keyShape(node), isClass)).toEqual(lenient(keyShape(twin), isClass));
					} finally {
						await api.shutdown();
					}
				});
				it.each(members)(`${label}: a member (%s) defined non-configurable and writable`, async (member) => {
					const api = await slothlet({ api: { mutations: { freeze: true } }, base: BASE, mode, runtime, silent: true });
					try {
						await pick(api).extra;
						const node = pick(api);
						const twin = twinOf();
						// A closed callable node takes no new member, so the member is defined first, then closed.
						const before = { node: Reflect.defineProperty(node, member, { value: 1, writable: true, configurable: false }) };
						before.twin = Reflect.defineProperty(twin, member, { value: 1, writable: true, configurable: false });
						expect(before.node).toBe(before.twin);
						close(node);
						close(twin);
						expect(fixed(node, member)).toEqual(fixed(twin, member));
					} finally {
						await api.shutdown();
					}
				});
			}
		});
	}
);

const prototypeOutcome = (o) => {
	const out = {};
	out.delete = Reflect.deleteProperty(o, "prototype");
	out.strictDelete = (() => {
		"use strict";
		try {
			delete o.prototype;
			return "no throw";
		} catch (error) {
			return error.constructor.name;
		}
	})();
	return out;
};
const prototypeRedefine = (o) => {
	const out = {};
	out.configurable = Reflect.defineProperty(o, "prototype", { configurable: true });
	out.enumerable = Reflect.defineProperty(o, "prototype", { enumerable: true });
	out.value = Reflect.defineProperty(o, "prototype", { value: {} });
	return out;
};
const prototypeTwins = {
	fnode: () =>
		function fnode(a, b) {
			return a + b;
		},
	bare: () =>
		function bare(a, b) {
			return a + b;
		},
	gen: () =>
		function* gen() {
			yield 1;
		}
};

const permissionAxes = [
	["permissions off", {}],
	["permissions on", { permissions: { mode: "on" } }]
];

describe.each(configs)(
	"a function node's own prototype before it is described is a plain function's ($mode, $runtime)",
	({ mode, runtime }) => {
		describe.each(permissionAxes)("%s", (_label, extra) => {
			for (const name of Object.keys(prototypeTwins)) {
				for (const [opName, op] of [
					["delete", prototypeOutcome],
					["redefine", prototypeRedefine]
				]) {
					it(`${name}: ${opName} with no describe first`, async () => {
						const api = await slothlet({ api: { mutations: { freeze: true } }, base: BASE, mode, runtime, silent: true, ...extra });
						try {
							const twin = prototypeTwins[name]();
							expect(op(api[name])).toEqual(op(twin));
							expect(Object.getOwnPropertyDescriptor(api[name], "prototype")?.configurable).toBe(
								Object.getOwnPropertyDescriptor(twin, "prototype")?.configurable
							);
						} finally {
							await api.shutdown();
						}
					});
				}
			}
		});
	}
);
