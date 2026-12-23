/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/core/prototype-descriptor-root-and-arrow.test.vitest.mjs
 *	@Date: 2026-12-18T16:56:33-08:00 (1797641793)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T17:22:16-08:00 (1797643336)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A function api root's own `prototype`, and a `prototype` defined on an arrow or async node, are a plain function's (#1652, #1653).
 * @description
 * The api root whose root file default-exports a function with a named export is described, deleted and redefined, before and after being
 * described and after each closing, and compared with a plain function. An arrow or async node, which has no `prototype` of its own, is given
 * one by a definition and then closed with preventExtensions, seal and freeze, and compared with a plain arrow or async function.
 *
 * Fixtures (written at run time): `root/root.mjs` (default function plus a named export) and `nodes/{arrow,asyncarrow}.mjs`.
 *
 * @module tests/vitests/suites/core/prototype-descriptor-root-and-arrow
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "prototype-descriptor-root-and-arrow");
const ROOT_BASE = path.join(ROOT, "root");
const NODES_BASE = path.join(ROOT, "nodes");

const configs = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
const closers = {
	open: () => {},
	preventExtensions: (o) => Object.preventExtensions(o),
	seal: (o) => Object.seal(o),
	freeze: (o) => Object.freeze(o)
};

const permissionAxes = [
	["permissions off", {}],
	["permissions on, precise", { permissions: { policy: "allow", caller: { attribution: "precise" } } }],
	["permissions on, fast", { permissions: { policy: "allow", caller: { attribution: "fast" } } }]
];

const shape = (o) => {
	const held = Object.getOwnPropertyDescriptor(o, "prototype");
	return held && { writable: held.writable, enumerable: held.enumerable, configurable: held.configurable, hasValue: "value" in held };
};

const strictDelete = (o) => {
	"use strict";
	try {
		return delete o.prototype;
	} catch (error) {
		return error.constructor.name;
	}
};

const strictSet = (o) => {
	"use strict";
	try {
		o.prototype = 7;
		return "no throw";
	} catch (error) {
		return error.constructor.name;
	}
};

const operations = {
	describe: (o) => ({ shape: shape(o) }),
	delete: (o) => ({ delete: Reflect.deleteProperty(o, "prototype"), after: shape(o) }),
	"strict delete": (o) => ({ delete: strictDelete(o), after: shape(o) }),
	"redefine configurable": (o) => ({ define: Reflect.defineProperty(o, "prototype", { configurable: true }), after: shape(o) }),
	"redefine enumerable": (o) => ({ define: Reflect.defineProperty(o, "prototype", { enumerable: true }), after: shape(o) }),
	"redefine value": (o) => ({ define: Reflect.defineProperty(o, "prototype", { value: {} }), after: shape(o) }),
	"redefine read-only": (o) => ({ define: Reflect.defineProperty(o, "prototype", { writable: false }), after: shape(o) }),
	set: (o) => ({ set: Reflect.set(o, "prototype", 7), strict: strictSet(o), after: shape(o) })
};

const rootTwin = () => {
	const twin = function root() {
		return "root";
	};
	twin.helper = 1;
	return twin;
};

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(ROOT_BASE, { recursive: true });
	mkdirSync(NODES_BASE, { recursive: true });
	writeFileSync(path.join(ROOT_BASE, "root.mjs"), `export default function root() {\n\treturn "root";\n}\nexport const helper = 1;\n`);
	writeFileSync(path.join(NODES_BASE, "arrow.mjs"), `export default () => "arrow";\nexport const extra = 1;\n`);
	writeFileSync(path.join(NODES_BASE, "asyncarrow.mjs"), `export default async () => "async";\nexport const extra = 1;\n`);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

describe.each(configs)("a function api root's own prototype is a plain function's ($mode, $runtime)", ({ mode, runtime }) => {
	describe.each(permissionAxes)("%s", (_axis, extra) => {
		describe.each(Object.entries(closers))("%s", (_closeName, close) => {
			describe.each([
				["no describe first", false, false],
				["described first", true, false],
				["closed after being described", true, true]
			])("%s", (_when, describeFirst, closeAfter) => {
				it.each(Object.entries(operations))("%s", async (_name, operation) => {
					const api = await slothlet({ api: { mutations: { freeze: true } }, base: ROOT_BASE, mode, runtime, silent: true, ...extra });
					try {
						expect(typeof api).toBe("function");
						await api.helper;
						const twin = rootTwin();
						if (!closeAfter) {
							close(api);
							close(twin);
						}
						if (describeFirst) expect(shape(api)).toEqual(shape(twin));
						if (closeAfter) {
							close(api);
							close(twin);
						}
						expect(operation(api)).toEqual(operation(twin));
						expect(shape(api)).toEqual(shape(twin));
					} finally {
						await api.shutdown();
					}
				});
			});
		});
	});
});

const nodeTwins = {
	arrow: () => {
		const twin = () => "arrow";
		twin.extra = 1;
		return twin;
	},
	asyncarrow: () => {
		const twin = async () => "async";
		twin.extra = 1;
		return twin;
	}
};

const definitions = {
	"read-only, configurable": { value: {}, writable: false, configurable: true },
	"writable, configurable": { value: {}, writable: true, configurable: true },
	"read-only, not configurable": { value: {}, writable: false, configurable: false },
	"writable, not configurable": { value: {}, writable: true, configurable: false },
	"writable left out": { value: {}, configurable: true }
};

const afterClose = (o) => {
	const out = { shape: shape(o), value: typeof Object.getOwnPropertyDescriptor(o, "prototype")?.value };
	out.set = Reflect.set(o, "prototype", 7);
	out.strictSet = strictSet(o);
	out.delete = Reflect.deleteProperty(o, "prototype");
	out.redefineValue = Reflect.defineProperty(o, "prototype", { value: {} });
	out.redefineWritable = Reflect.defineProperty(o, "prototype", { writable: true });
	out.end = shape(o);
	return out;
};

describe.each(configs)("an arrow or async node's defined prototype is a plain function's ($mode, $runtime)", ({ mode, runtime }) => {
	describe.each(Object.entries(closers))("%s", (_closeName, close) => {
		describe.each(Object.keys(nodeTwins))("%s", (name) => {
			it.each(Object.entries(definitions))("defined %s", async (_label, definition) => {
				const api = await slothlet({ api: { mutations: { freeze: true } }, base: NODES_BASE, mode, runtime, silent: true });
				try {
					await api[name].extra;
					const twin = nodeTwins[name]();
					expect(Reflect.defineProperty(api[name], "prototype", { ...definition })).toBe(
						Reflect.defineProperty(twin, "prototype", { ...definition })
					);
					close(api[name]);
					close(twin);
					expect(afterClose(api[name])).toEqual(afterClose(twin));
				} finally {
					await api.shutdown();
				}
			});
		});
	});
});
