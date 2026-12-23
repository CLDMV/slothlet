/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/core/prototype-descriptor-root-kinds-and-reload.test.vitest.mjs
 *	@Date: 2026-12-18T16:56:33-08:00 (1797641793)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T00:01:07-08:00 (1797667267)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
/**
 * @fileoverview The api root's own `prototype` for every kind of root, through `self`, and across a reload that changes the root's kind (#1652, #1653).
 * @description
 * An arrow, async, class or function root is described, deleted and redefined as a plain function of the same kind is, with and without being
 * described first. A function root that was described, listed or inspected and is then reloaded as an arrow, an object or a class (and back) lists,
 * describes and inspects without throwing. A module's `self` answers as the host's api does. A class node's `prototype` is a class's.
 *
 * Fixtures (written at run time): `kinds/<kind>/root.mjs`, `self/root.mjs` + `self/probe.mjs`, `reload/root.mjs` and `nodes/*.mjs`.
 *
 * @module tests/vitests/suites/core/prototype-descriptor-root-kinds-and-reload
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import path from "node:path";
import util from "node:util";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "prototype-descriptor-root-kinds-and-reload");
const configs = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
const permissionAxes = [
	["permissions off", {}],
	["permissions on, precise", { permissions: { policy: "allow", caller: { attribution: "precise" } } }],
	["permissions on, fast", { permissions: { policy: "allow", caller: { attribution: "fast" } } }]
];

const SOURCES = {
	function: `export default function root() {\n\treturn "root";\n}\nexport const helper = 1;\n`,
	arrow: `export default () => "root";\nexport const helper = 1;\n`,
	async: `export default async () => "root";\nexport const helper = 1;\n`,
	class: `export default class Root {\n\tstatic make() {\n\t\treturn 1;\n\t}\n}\nexport const helper = 1;\n`,
	object: `export default { value: 1 };\nexport const helper = 1;\n`
};
const TWINS = {
	function: () => {
		const twin = function root() {
			return "root";
		};
		twin.helper = 1;
		return twin;
	},
	arrow: () => {
		const twin = () => "root";
		twin.helper = 1;
		return twin;
	},
	async: () => {
		const twin = async () => "root";
		twin.helper = 1;
		return twin;
	},
	class: () => {
		class Root {
			static make() {
				return 1;
			}
		}
		Root.helper = 1;
		return Root;
	}
};

const shape = (o) => {
	const held = Object.getOwnPropertyDescriptor(o, "prototype");
	// The value the descriptor holds is the one the member reads.
	return (
		held && {
			writable: held.writable,
			enumerable: held.enumerable,
			configurable: held.configurable,
			hasValue: "value" in held,
			isRead: "value" in held ? held.value === o.prototype : undefined
		}
	);
};
// A class root's `prototype` is described as a class node's is, where the class itself reports it non-configurable (the documented
// class-node exception); every other answer is the class's own.
const asClassNode = (answer) =>
	answer !== null && typeof answer === "object" && "configurable" in answer
		? { ...answer, configurable: true }
		: answer !== null && typeof answer === "object"
			? Object.fromEntries(Object.entries(answer).map(([key, value]) => [key, asClassNode(value)]))
			: answer;
const strictDelete = (o) => {
	"use strict";
	try {
		return delete o.prototype;
	} catch (error) {
		return error.constructor.name;
	}
};
const operations = {
	describe: (o) => ({ shape: shape(o) }),
	delete: (o) => ({ delete: Reflect.deleteProperty(o, "prototype"), after: shape(o) }),
	"strict delete": (o) => ({ delete: strictDelete(o), after: shape(o) }),
	"redefine configurable": (o) => ({ define: Reflect.defineProperty(o, "prototype", { configurable: true }), after: shape(o) }),
	"redefine writable and configurable": (o) => ({
		define: Reflect.defineProperty(o, "prototype", { value: {}, writable: true, configurable: true }),
		after: shape(o)
	}),
	"redefine read-only and configurable": (o) => ({
		define: Reflect.defineProperty(o, "prototype", { writable: false, configurable: true }),
		after: shape(o)
	}),
	"redefine value": (o) => ({ define: Reflect.defineProperty(o, "prototype", { value: {} }), after: shape(o) }),
	"redefine read-only": (o) => ({ define: Reflect.defineProperty(o, "prototype", { writable: false }), after: shape(o) }),
	set: (o) => ({ set: Reflect.set(o, "prototype", 7), after: shape(o) })
};

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	for (const kind of Object.keys(SOURCES)) {
		mkdirSync(path.join(ROOT, "kinds", kind), { recursive: true });
		writeFileSync(path.join(ROOT, "kinds", kind, "root.mjs"), SOURCES[kind]);
	}
	mkdirSync(path.join(ROOT, "self"), { recursive: true });
	writeFileSync(path.join(ROOT, "self", "root.mjs"), SOURCES.function);
	writeFileSync(
		path.join(ROOT, "self", "probe.mjs"),
		[
			`import { self } from "@cldmv/slothlet/runtime";`,
			`export const describe = () => {`,
			`\tconst held = Object.getOwnPropertyDescriptor(self, "prototype");`,
			`\treturn held && { writable: held.writable, enumerable: held.enumerable, configurable: held.configurable, hasValue: "value" in held, isRead: "value" in held ? held.value === self.prototype : undefined };`,
			`};`,
			`export const remove = () => Reflect.deleteProperty(self, "prototype");`,
			`export const keys = () => Reflect.ownKeys(self).includes("prototype");`,
			`export const close = () => {`,
			`\ttry {`,
			`\t\treturn Reflect.preventExtensions(self);`,
			`\t} catch (error) {`,
			`\t\treturn error.code ?? error.constructor.name;`,
			`\t}`,
			`};`,
			``
		].join("\n")
	);
	mkdirSync(path.join(ROOT, "selfclass"), { recursive: true });
	writeFileSync(path.join(ROOT, "selfclass", "root.mjs"), SOURCES.class);
	writeFileSync(
		path.join(ROOT, "selfclass", "probe.mjs"),
		[
			`import { self } from "@cldmov/slothlet/runtime";`.replace("cldmov", "cldmv"),
			`export const define = () => {`,
			`\ttry {`,
			`\t\treturn Reflect.defineProperty(self, "prototype", { configurable: false });`,
			`\t} catch (error) {`,
			`\t\treturn error.constructor.name;`,
			`\t}`,
			`};`,
			``
		].join("\n")
	);
	mkdirSync(path.join(ROOT, "nodes"), { recursive: true });
	writeFileSync(path.join(ROOT, "nodes", "klass.mjs"), `export default class Klass {}\nexport const extra = 1;\n`);
	writeFileSync(path.join(ROOT, "nodes", "plainarrow.mjs"), `export default () => "arrow";\n`);
	writeFileSync(path.join(ROOT, "nodes", "plainasync.mjs"), `export default async () => "async";\n`);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

describe.each(configs)("every kind of api root's own prototype is a plain function's ($mode, $runtime)", ({ mode, runtime }) => {
	describe.each(Object.keys(TWINS))("%s root", (kind) => {
		describe.each([
			["no describe first", false],
			["described first", true]
		])("%s", (_when, describeFirst) => {
			it.each(Object.entries(operations))("%s", async (_name, operation) => {
				const api = await slothlet({
					api: { mutations: { freeze: true } },
					base: path.join(ROOT, "kinds", kind),
					mode,
					runtime,
					silent: true
				});
				try {
					await api.helper;
					const twin = TWINS[kind]();
					const expected = kind === "class" ? asClassNode : (answer) => answer;
					if (describeFirst) expect(shape(api)).toEqual(expected(shape(twin)));
					expect(operation(api)).toEqual(expected(operation(twin)));
					expect(shape(api)).toEqual(expected(shape(twin)));
					expect(Reflect.ownKeys(api).includes("prototype")).toBe(Reflect.ownKeys(twin).includes("prototype"));
				} finally {
					await api.shutdown();
				}
			});
		});
	});
});

describe.each(configs)("a module's self answers for a function root's prototype as the api does ($mode, $runtime)", ({ mode, runtime }) => {
	describe.each(permissionAxes)("%s", (_axis, extra) => {
		it("describes and refuses a removal as the host's api does", async () => {
			const api = await slothlet({
				api: { mutations: { freeze: true } },
				base: path.join(ROOT, "self"),
				mode,
				runtime,
				silent: true,
				...extra
			});
			try {
				await api.helper;
				const twin = TWINS.function();
				expect(shape(api)).toEqual(shape(twin));
				expect(await api.probe.describe()).toEqual(shape(twin));
				expect(await api.probe.keys()).toBe(true);
				expect(await api.probe.remove()).toBe(Reflect.deleteProperty(twin, "prototype"));
				expect(shape(api)).toEqual(shape(twin));
			} finally {
				await api.shutdown();
			}
		});
	});
});

describe.each(configs)("a class root's prototype redefined as non-configurable is refused ($mode, $runtime)", ({ mode, runtime }) => {
	// The root describes the class's `prototype` as configurable, so a definition fixing it as non-configurable is refused, not thrown.
	it.each(permissionAxes)("through the api and through self, %s", async (_axis, extra) => {
		const api = await slothlet({
			api: { mutations: { freeze: true } },
			base: path.join(ROOT, "selfclass"),
			mode,
			runtime,
			silent: true,
			...extra
		});
		try {
			await api.helper;
			expect(Reflect.defineProperty(api, "prototype", { configurable: false })).toBe(false);
			expect(await api.probe.define()).toBe(false);
			expect(shape(api).configurable).toBe(true);
		} finally {
			await api.shutdown();
		}
	});
});

const RELOAD_STEPS = [
	["arrow", "arrow"],
	["object", "object"],
	["class", "class"],
	["arrow then function", "arrow", "function"],
	["class then function", "class", "function"]
];
const PINS = {
	"described": (api) => Reflect.getOwnPropertyDescriptor(api, "prototype"),
	"listed with Object.keys": (api) => Object.keys(api),
	"inspected": (api) => util.inspect(api)
};

describe.each(configs)(
	"a function root pinned and then reloaded as another kind lists and describes without throwing ($mode, $runtime)",
	({ mode, runtime }) => {
		describe.each(Object.entries(PINS))("%s first", (_pinName, pin) => {
			it.each(RELOAD_STEPS)("%s", async (_label, ...kinds) => {
				const base = path.join(ROOT, "reload", `${mode}-${runtime}-${_pinName.replace(/\W+/g, "")}-${kinds.join("-")}`);
				mkdirSync(base, { recursive: true });
				writeFileSync(path.join(base, "root.mjs"), SOURCES.function);
				const api = await slothlet({ api: { mutations: { freeze: true } }, base, mode, runtime, silent: true });
				try {
					await api.helper;
					pin(api);
					for (const kind of kinds) {
						writeFileSync(path.join(base, "root.mjs"), SOURCES[kind]);
						await api.slothlet.reload();
						await api.helper;
						expect(() => Reflect.ownKeys(api)).not.toThrow();
						expect(() => Object.keys(api)).not.toThrow();
						expect(() => util.inspect(api)).not.toThrow();
						expect(() => Reflect.getOwnPropertyDescriptor(api, "prototype")).not.toThrow();
						expect(() => Reflect.has(api, "prototype")).not.toThrow();
						// The root lists and describes the prototype it held as its target does: non-configurable and not enumerable.
						expect(Reflect.ownKeys(api)).toContain("prototype");
						expect(shape(api)).toMatchObject({ enumerable: false, configurable: false, hasValue: true });
					}
				} finally {
					await api.shutdown();
				}
			});
		});

		it("a change the root refuses pins nothing", async () => {
			const base = path.join(ROOT, "reload", `${mode}-${runtime}-refused`);
			mkdirSync(base, { recursive: true });
			writeFileSync(path.join(base, "root.mjs"), SOURCES.function);
			writeFileSync(
				path.join(base, "probe.mjs"),
				`import { self } from "@cldmv/slothlet/runtime";\nexport const close = () => {\n\ttry {\n\t\treturn Reflect.preventExtensions(self);\n\t} catch (error) {\n\t\treturn error.code ?? error.constructor.name;\n\t}\n};\n`
			);
			const api = await slothlet({
				api: { mutations: { freeze: true } },
				base,
				mode,
				runtime,
				silent: true,
				permissions: { policy: "allow" }
			});
			try {
				await api.helper;
				const refused = await api.probe.close();
				expect(refused).not.toBe(true);
				expect(Object.isExtensible(api)).toBe(true);
				writeFileSync(path.join(base, "root.mjs"), SOURCES.arrow);
				await api.slothlet.reload();
				await api.helper;
				expect(Reflect.ownKeys(api).includes("prototype")).toBe(false);
			} finally {
				await api.shutdown();
			}
		});
	}
);

describe.each(configs)(
	"a class node's prototype is a class's, and a default-only arrow or async node takes a defined prototype as a function does ($mode, $runtime)",
	({ mode, runtime }) => {
		const classTwin = () => {
			class Klass {}
			Klass.extra = 1;
			return Klass;
		};
		const classDefinitions = {
			"configurable": { configurable: true },
			"enumerable": { enumerable: true },
			"writable and configurable": { value: {}, writable: true, configurable: true },
			"read-only and configurable": { writable: false, configurable: true },
			"writable": { writable: true },
			"another value": { value: {} },
			"an accessor": { get: () => ({}) },
			"non-configurable": { configurable: false }
		};
		it.each(Object.entries(classDefinitions))(
			"class node: a definition of prototype made %s answers as a class does",
			async (_label, definition) => {
				const api = await slothlet({ api: { mutations: { freeze: true } }, base: path.join(ROOT, "nodes"), mode, runtime, silent: true });
				try {
					await api.klass.extra;
					expect(Reflect.defineProperty(api.klass, "prototype", { ...definition })).toBe(
						Reflect.defineProperty(classTwin(), "prototype", { ...definition })
					);
				} finally {
					await api.shutdown();
				}
			}
		);

		const DEFINITIONS = {
			"read-only, configurable": { value: {}, writable: false, configurable: true },
			"writable, configurable": { value: {}, writable: true, configurable: true },
			"read-only, not configurable": { value: {}, writable: false, configurable: false },
			"writable, not configurable": { value: {}, writable: true, configurable: false }
		};
		const closers = {
			open: () => {},
			preventExtensions: (o) => Object.preventExtensions(o),
			freeze: (o) => Object.freeze(o)
		};
		describe.each([
			["plainarrow", () => () => "arrow"],
			["plainasync", () => async () => "async"]
		])("%s", (name, twinOf) => {
			describe.each(Object.entries(closers))("%s", (_closeName, close) => {
				it.each(Object.entries(DEFINITIONS))("defined %s", async (_label, definition) => {
					const api = await slothlet({ api: { mutations: { freeze: true } }, base: path.join(ROOT, "nodes"), mode, runtime, silent: true });
					try {
						const twin = twinOf();
						expect(Reflect.defineProperty(api[name], "prototype", { ...definition })).toBe(
							Reflect.defineProperty(twin, "prototype", { ...definition })
						);
						close(api[name]);
						close(twin);
						expect(shape(api[name])).toEqual(shape(twin));
						expect(Reflect.deleteProperty(api[name], "prototype")).toBe(Reflect.deleteProperty(twin, "prototype"));
						expect(Reflect.defineProperty(api[name], "prototype", { value: {} })).toBe(
							Reflect.defineProperty(twin, "prototype", { value: {} })
						);
						expect(shape(api[name])).toEqual(shape(twin));
					} finally {
						await api.shutdown();
					}
				});
			});
		});
	}
);
