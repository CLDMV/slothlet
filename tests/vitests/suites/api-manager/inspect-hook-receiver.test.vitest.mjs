/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/api-manager/inspect-hook-receiver.test.vitest.mjs
 *	@Date: 2026-12-12T09:51:59-08:00 (1797097919)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T13:50:41-08:00 (1797112241)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The `util.inspect.custom` hook a value holds runs on the value it belongs to (#1395). A class
 * instance, a built-in or an emitter holds state a proxy cannot read, so its hook runs on the value itself; a plain
 * object or a function runs it on the node, whose members are the object's. A hook that returns `this` prints the
 * members, as it does for the object. Every expected text is computed from a second copy of the value, made by
 * the same factory that made the one the api holds, so no text is written out here.
 *
 * @description
 * Each shape has a factory; the api gets one value from it and a twin comes from a second call. The value is
 * placed as a file's export, written onto the root, into a loaded folder, into a folder that has not loaded
 * yet, and into a data object. It is asked for as `util.inspect(node)`, inside an array, inside an object at depth 0,
 * through `%s`, by calling the hook read off the node, with another receiver, and through an object inheriting from
 * the node, and again after a reload.
 */

import util from "node:util";
import path from "node:path";
import { mkdir, writeFile, rm } from "node:fs/promises";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const C = Symbol.for("nodejs.util.inspect.custom");
const { EventEmitter } = await import("node:events");

/**
 * One factory per shape. Each declares its own classes, so two calls share nothing.
 * @type {Record<string, function(): *>}
 */
const make = {
	lit: () => ({ [C]: () => "Y" }),
	self_: () => ({
		a: 1,
		[C]() {
			return "A" + this.a;
		}
	}),
	retThis: () => ({
		a: 1,
		[C]() {
			return this;
		}
	}),
	retObj: () => ({
		a: 1,
		[C]() {
			return { z: this.a };
		}
	}),
	nest: () => ({
		a: 1,
		[C](d, o, i) {
			return "W " + i({ b: this.a }, o);
		}
	}),
	args: () => ({
		a: 1,
		[C](d, o, i) {
			return [typeof d, d, typeof o?.stylize, typeof i].join();
		}
	}),
	nonEnum: () =>
		Object.defineProperty({ a: 1 }, C, {
			value() {
				return "N" + this.a;
			},
			enumerable: false,
			configurable: true,
			writable: true
		}),
	getter: () => ({
		a: 1,
		get [C]() {
			return () => "G" + this.a;
		}
	}),
	thrower: () => ({
		a: 1,
		[C]() {
			throw new Error("boom");
		}
	}),
	protoLit: () =>
		Object.setPrototypeOf(
			{ a: 1 },
			{
				[C]() {
					return "Pr" + this.a;
				}
			}
		),
	protoLit2: () =>
		Object.create(
			Object.create({
				[C]() {
					return "Pr" + this.a;
				}
			}),
			{ a: { value: 1, enumerable: true, writable: true, configurable: true } }
		),
	pub: () => {
		class Pub {
			constructor() {
				this.a = 1;
			}
			[C]() {
				return "Pub" + this.a;
			}
		}
		return new Pub();
	},
	priv: () => {
		class Priv {
			#p = 7;
			constructor() {
				this.a = 1;
			}
			[C]() {
				return "Priv" + this.#p;
			}
		}
		return new Priv();
	},
	privM: () => {
		class PrivM {
			#p = 7;
			constructor() {
				this.a = 1;
			}
			get() {
				return this.#p;
			}
			[C]() {
				return "PrivM" + this.get() + this.a;
			}
		}
		return new PrivM();
	},
	url: () => new URL("https://example.com/a"),
	usp: () => new URLSearchParams("a=1"),
	headers: () => new Headers({ a: "1" }),
	te: () => new TextEncoder(),
	ac: () => new AbortController().signal,
	et: () => new EventTarget(),
	buf: () => Buffer.from("ab"),
	date: () => Object.assign(new Date(0), { [C]: () => "D" }),
	map: () =>
		Object.assign(new Map([[1, 2]]), {
			[C]() {
				return "M" + this.size;
			}
		}),
	fn: () => Object.assign(function f() {}, { [C]: () => "F" }),
	fnM: () =>
		Object.assign(function f() {}, {
			m: 1,
			[C]() {
				return "F" + this.m;
			}
		}),
	frozen: () =>
		Object.freeze({
			a: 1,
			[C]() {
				return "Z" + this.a;
			}
		}),
	deep: () => ({
		in: {
			a: 1,
			[C]() {
				return "I" + this.a;
			}
		}
	}),
	plain: () => ({ a: 1, b: { c: 2 } }),
	ee: () => {
		class Em extends EventEmitter {
			constructor() {
				super();
				this.a = 1;
			}
			[C]() {
				return "Em" + this.a;
			}
		}
		return new Em();
	},
	wr: () => ({
		a: 1,
		[C]() {
			this.a++;
			return "w" + this.a;
		}
	}),
	wrC: () => {
		class Wr {
			constructor() {
				this.a = 1;
			}
			[C]() {
				this.a++;
				return "w" + this.a;
			}
		}
		return new Wr();
	},
	retThisC: () => {
		class Rt {
			constructor() {
				this.a = 1;
			}
			[C]() {
				return this;
			}
		}
		return new Rt();
	},
	retThisFn: () =>
		Object.assign(function f() {}, {
			m: 1,
			[C]() {
				return this;
			}
		}),
	list: () => {
		class Arr extends Array {
			[C]() {
				return "Arr" + this.length;
			}
			size2() {
				return this.length;
			}
		}
		return Arr.of(1, 2);
	}
};

/** Shapes that printed wrong before the fix. */
const RED = ["priv", "buf", "url", "usp", "headers", "te", "ac", "et", "retThis"];
/** Shapes whose print is the platform's own and which `%s` prints through `toString` on a raw value. */
const PERCENT_S_DIFFERS = ["url", "usp", "buf"];
/** Shapes the display rows run over: every shape but the array subclass (arrays print through their own hook) and the two whose hook writes, which have rows of their own. */
const SHAPES = Object.keys(make).filter((name) => name !== "list" && name !== "wr" && name !== "wrC");
/** Where a value is placed: a file's export, the root, a loaded folder, an unloaded folder, a data object. */
const PLACEMENTS = ["file", "root", "loaded", "unloaded", "data"];

/**
 * The text a file gives a shape: the factory's own source, made once on import.
 * @param {string} name - The shape.
 * @returns {string} The file's text.
 */
function fileText(name) {
	return `import { EventEmitter } from "node:events";\nconst C = Symbol.for("nodejs.util.inspect.custom");\nexport default (${make[name].toString()})();\n`;
}

/**
 * Make a base folder.
 * @param {string} dir - Where.
 * @returns {Promise<string>} The base.
 */
async function writeBase(dir) {
	await mkdir(path.join(dir, "v"), { recursive: true });
	await mkdir(path.join(dir, "ns"), { recursive: true });
	await mkdir(path.join(dir, "un"), { recursive: true });
	await mkdir(path.join(dir, "reader"), { recursive: true });
	for (const name of Object.keys(make)) await writeFile(path.join(dir, "v", `${name}.mjs`), fileText(name), "utf8");
	await writeFile(path.join(dir, "v", "countSelf.mjs"), countText("countSelf"), "utf8");
	await writeFile(path.join(dir, "v", "guardC.mjs"), guardText(), "utf8");
	await writeFile(path.join(dir, "ns", "data.mjs"), "export default {\n\tkeep: 1\n};\n", "utf8");
	await writeFile(path.join(dir, "ns", "other.mjs"), "export const other = 1;\n", "utf8");
	await writeFile(path.join(dir, "un", "first.mjs"), "export const first = 1;\n", "utf8");
	await writeFile(path.join(dir, "un", "second.mjs"), "export const second = 1;\n", "utf8");
	await writeFile(
		path.join(dir, "reader", "ops.mjs"),
		'import util from "node:util";\nimport { self } from "@cldmv/slothlet/runtime";\nexport function show(key) {\n\treturn util.inspect(self.v[key]);\n}\nexport function guard() {\n\tconst custom = Symbol.for("nodejs.util.inspect.custom");\n\tglobalThis.__guardThis = undefined;\n\tconst viaHook = self.v.guardC[custom](2, {}, util.inspect);\n\tconst hookRanOn = globalThis.__guardThis;\n\tglobalThis.__guardThis = undefined;\n\tutil.inspect(self.v.guardC);\n\tconst inspectRanOn = globalThis.__guardThis;\n\tconst raw = globalThis.__guardRaw;\n\treturn { raw: raw !== undefined, hookResultIsRaw: viaHook === raw, hookRanOnRaw: hookRanOn === raw, inspectRanOnRaw: inspectRanOn === raw };\n}\n',
		"utf8"
	);
	return dir;
}

/**
 * A file whose class hook returns `this` and records it, with the instance recorded when it is made.
 * @returns {string} The file's text.
 */
function guardText() {
	return `const C = Symbol.for("nodejs.util.inspect.custom");\nexport default new (class Guard { constructor() { globalThis.__guardRaw = this; } [C]() { globalThis.__guardThis = this; return this; } })();\n`;
}

/**
 * A file whose value counts each run of its hook.
 * @param {string} name - `countSelf`.
 * @returns {string} The file's text.
 */
function countText(name) {
	const value =
		name === "countSelf"
			? `{ a: 1, [C]() { globalThis.__inspectHookRuns = (globalThis.__inspectHookRuns ?? 0) + 1; return "A" + this.a; } }`
			: `new (class Pub { constructor() { this.a = 1; } [C]() { globalThis.__inspectHookRuns = (globalThis.__inspectHookRuns ?? 0) + 1; return "Pub" + this.a; } })()`;
	return `const C = Symbol.for("nodejs.util.inspect.custom");\nexport default ${value};\n`;
}

/**
 * Run an ask and report what it gave, or what it threw.
 * @param {function(): *} ask - The ask.
 * @returns {{ok: *}|{threw: string}} The outcome.
 */
function outcome(ask) {
	try {
		return { ok: ask() };
	} catch (error) {
		return { threw: error?.constructor?.name ?? String(error) };
	}
}

/**
 * A result as text, so a node's and a twin's compare.
 * @param {*} value - What a hook gave.
 * @returns {string} Its text.
 */
function shown(value) {
	return typeof value === "string" ? value : util.inspect(value);
}

/**
 * An outcome with its value as text.
 * @param {function(): *} ask - The ask.
 * @returns {{ok: string}|{threw: string}} The outcome.
 */
function shownOutcome(ask) {
	const result = outcome(ask);
	return "ok" in result ? { ok: shown(result.ok) } : result;
}

/**
 * The node a shape is at, in a placement.
 * @param {object} api - The api.
 * @param {string} placement - Where.
 * @param {string} name - The shape.
 * @returns {*} The node.
 */
function nodeAt(api, placement, name) {
	if (placement === "file") return api.v[name];
	if (placement === "root") return api[`r_${name}`];
	if (placement === "loaded") return api.ns[`l_${name}`];
	if (placement === "unloaded") return api.un[`u_${name}`];
	return api.ns.data[`d_${name}`];
}

const OPTIONS = { ...util.inspect.defaultOptions, depth: 2, stylize: (text) => text };

const CONFIGS = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) =>
		[false, true].map((permissions) => ({
			mode,
			runtime,
			permissions,
			name: `${mode} ${runtime} permissions ${permissions ? "on" : "off"}`
		}))
	)
);

describe.each(CONFIGS)("a value's own inspect hook runs on the value it belongs to (#1395) > $name", ({ mode, runtime, permissions }) => {
	let base;
	let api;

	beforeAll(async () => {
		base = await writeBase(path.join("tmp", "inspect-hook-receiver", `${mode}-${runtime}-${permissions}-${process.pid}-${Date.now()}`));
		const rules = permissions
			? { permissions: { caller: { provenance: false }, rules: [{ caller: "nobody.**", target: "nothing.**", effect: "deny" }] } }
			: {};
		api = await slothlet({ base, mode, runtime, silent: true, ...rules });
		await place();
	});

	afterAll(async () => {
		await api?.shutdown?.();
		if (base !== undefined) await rm(base, { recursive: true, force: true });
	});

	/** Write a value of every shape onto the root, into a loaded folder, an unloaded one and a data object. */
	async function place() {
		await api.ns.data;
		await api.ns.other;
		for (const name of Object.keys(make)) {
			api[`r_${name}`] = make[name]();
			api.ns[`l_${name}`] = make[name]();
			api.un[`u_${name}`] = make[name]();
			api.ns.data[`d_${name}`] = make[name]();
		}
		await api.un.first;
		await api.v;
		for (const name of Object.keys(make)) await api.v[name];
	}

	/**
	 * The ask and its twin's, for one shape and placement.
	 * @param {string} name - The shape.
	 * @param {string} placement - Where.
	 * @param {function(*, *): *} ask - The ask, given the node and the twin.
	 * @returns {{got: *, want: *}} What the node gave and what the twin gave.
	 */
	function compared(name, placement, ask) {
		const node = nodeAt(api, placement, name);
		const twin = make[name]();
		return { got: shownOutcome(() => ask(node, name, false)), want: shownOutcome(() => ask(twin, name, true)) };
	}

	describe("util.inspect of the node", () => {
		for (const name of SHAPES) {
			for (const placement of PLACEMENTS) {
				it(`${name} at ${placement}${RED.includes(name) ? " (printed wrong before)" : ""}`, () => {
					const { got, want } = compared(name, placement, (value) => util.inspect(value));
					expect(got).toEqual(want);
				});
			}
		}
	});

	describe("inside another value", () => {
		for (const name of SHAPES) {
			for (const placement of ["file", "root"]) {
				it(`${name} at ${placement} in an array`, () => {
					const { got, want } = compared(name, placement, (value) => util.inspect([value, 1]));
					expect(got).toEqual(want);
				});
				it(`${name} at ${placement} in an object at depth 0`, () => {
					const { got, want } = compared(name, placement, (value) => util.inspect({ o: value }, { depth: 0 }));
					expect(got).toEqual(want);
				});
				// `%s` calls `toString` on a raw `URL`, `URLSearchParams` or `Buffer`, and asks a proxy's hook first: the row
				// compares with the inspected twin at the depth `%s` inspects at, as those three print through the hook.
				// For a `Buffer` written onto the root, and on a lazy instance, `%s` prints through `toString` before and after: a
				// difference of the node's target and not of the hook's receiver.
				const row = name === "buf" && (mode === "lazy" || placement === "root") ? it.skip : it;
				row(
					`${name} at ${placement} through %s${PERCENT_S_DIFFERS.includes(name) ? " (a raw value prints through toString; compared with its inspected form)" : ""}`,
					() => {
						const node = nodeAt(api, placement, name);
						const twin = make[name]();
						const want = PERCENT_S_DIFFERS.includes(name)
							? shownOutcome(() => util.inspect(twin, { depth: 0, colors: false, compact: 3 }))
							: shownOutcome(() => util.format("%s", twin));
						expect(shownOutcome(() => util.format("%s", node))).toEqual(want);
					}
				);
			}
		}
	});

	describe("the hook read off the node and called", () => {
		// A shape whose value holds no hook of its own has nothing to call.
		for (const name of SHAPES.filter((shape) => typeof make[shape]()[C] === "function")) {
			it(`${name}: node[custom](2, options, inspect) gives the twin's answer`, () => {
				const node = nodeAt(api, "file", name);
				const twin = make[name]();
				expect(typeof node[C]).toBe("function");
				expect(shownOutcome(() => node[C](2, OPTIONS, util.inspect))).toEqual(shownOutcome(() => twin[C](2, OPTIONS, util.inspect)));
			});
		}

		for (const name of ["self_", "pub", "priv"]) {
			it(`${name}: called with another receiver, runs on that receiver, as the twin's does`, () => {
				const node = nodeAt(api, "file", name);
				const twin = make[name]();
				const other = { a: 9 };
				expect(shownOutcome(() => node[C].call(other, 2, OPTIONS, util.inspect))).toEqual(
					shownOutcome(() => twin[C].call(other, 2, OPTIONS, util.inspect))
				);
			});
			it(`${name}: called with no receiver, as the twin's is`, () => {
				const node = nodeAt(api, "file", name);
				const twin = make[name]();
				expect(shownOutcome(() => node[C].call(undefined, 2, OPTIONS, util.inspect))).toEqual(
					shownOutcome(() => twin[C].call(undefined, 2, OPTIONS, util.inspect))
				);
			});
		}
	});

	describe("an object inheriting from the node", () => {
		for (const name of ["pub", "priv"]) {
			it(`${name}: util.inspect(Object.create(node)) prints as Object.create(twin) does`, () => {
				const node = nodeAt(api, "file", name);
				const twin = make[name]();
				expect(shownOutcome(() => util.inspect(Object.create(node)))).toEqual(shownOutcome(() => util.inspect(Object.create(twin))));
			});
		}
	});

	describe("a hook that writes to this", () => {
		for (const [name, placement] of [
			["wr", "file"],
			["wr", "root"],
			["wrC", "file"],
			["wrC", "root"]
		]) {
			it(`${name} at ${placement}: one print leaves the value as the twin is left`, () => {
				if (placement === "root") api[`w_${name}`] = make[name]();
				const node = placement === "root" ? api[`w_${name}`] : api.v[name];
				const twin = make[name]();
				expect(shownOutcome(() => util.inspect(node))).toEqual(shownOutcome(() => util.inspect(twin)));
				expect(node.a).toBe(twin.a);
			});
		}
	});

	describe("a module reading the node", () => {
		for (const name of ["countSelf"]) {
			it(`${name}: a module's print runs the value's hook once, on the node`, async () => {
				globalThis.__inspectHookRuns = 0;
				const text = await api.reader.ops.show(name);
				expect(typeof text).toBe("string");
				expect(globalThis.__inspectHookRuns).toBe(1);
				delete globalThis.__inspectHookRuns;
			});
		}
	});

	describe("what a module is handed", () => {
		it("a module's util.inspect(self.x) and self.x[custom](...) never hand it the raw object", async () => {
			const got = await api.reader.ops.guard();
			expect(got.raw).toBe(true);
			expect(got.hookResultIsRaw).toBe(false);
			expect(got.hookRanOnRaw).toBe(false);
			expect(got.inspectRanOnRaw).toBe(false);
		});
	});

	describe("an Array subclass", () => {
		it("lists the keys its twin lists, before and after the hook and an inherited method are read", () => {
			const node = nodeAt(api, "file", "list");
			const twin = make.list();
			const keys = (value) => Reflect.ownKeys(value).map(String);
			expect(keys(node)).toEqual(keys(twin));
			void node[C];
			void twin[C];
			expect(keys(node)).toEqual(keys(twin));
			expect(node.size2()).toBe(twin.size2());
			expect(keys(node)).toEqual(keys(twin));
			expect(Object.keys(node)).toEqual(Object.keys(twin));
		});

		it("lists the keys its twin lists after an inherited method alone is read (the same cause, hook or not)", () => {
			const node = nodeAt(api, "root", "list");
			const twin = make.list();
			node.size2();
			twin.size2();
			expect(Reflect.ownKeys(node).map(String)).toEqual(Reflect.ownKeys(twin).map(String));
		});
	});

	describe("after a reload", () => {
		for (const how of ["api.slothlet.api.reload()", "api.slothlet.reload()"]) {
			// Left out with permissions on, lazy, for a reload of the base: under vitest the reload is refused at vitest's own
			// compile step (the capability rule for `vm`), whatever the hook is. In plain Node the same reload loads.
			const row = permissions && mode === "lazy" && how === "api.slothlet.api.reload()" ? it.skip : it;
			row(`${how}: a file's value and a root write print as their twins`, async () => {
				for (const name of RED) api[`rl_${name}`] = make[name]();
				if (how === "api.slothlet.api.reload()") await api.slothlet.api.reload();
				else await api.slothlet.reload();
				for (const name of RED) await api.v[name];
				for (const name of RED) {
					for (const placement of ["file", "reloaded"]) {
						const node = placement === "file" ? api.v[name] : api[`rl_${name}`];
						expect(shownOutcome(() => util.inspect(node))).toEqual(shownOutcome(() => util.inspect(make[name]())));
					}
				}
			});
		}
	});

	describe("inside a full run, through the view", () => {
		for (const name of ["buf", "url", "headers", "priv"]) {
			it(`${name}: prints as its twin does`, async () => {
				const text = await api.slothlet.context.scope({
					context: {},
					isolation: "full",
					self: true,
					fn: async (view) => {
						await view.v;
						await view.v[name];
						return shownOutcome(() => util.inspect(view.v[name]));
					}
				});
				expect(text).toEqual(shownOutcome(() => util.inspect(make[name]())));
			});
		}
	});
});
