/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/proxies/api-structure-close-kind-rule.test.vitest.mjs
 *	@Date: 2026-12-23T09:37:03-08:00 (1798047423)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T21:14:04-08:00 (1798262044)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What a path holds, structure or data, is recorded once, on the entry of the writer that placed it, and a
 * closing of the node is judged by the entries of its path (#1464).
 *
 * @description
 * With the freeze option off, closing a node that holds api structure (a folder, a function or class a module exports)
 * is refused, and closing plain data the api holds is not. The answers: a replaced path takes the kind of what replaced
 * it, and removing the replacement brings back the kind underneath; merged content is structure when any of it is; a
 * value the host writes over a member is data of that value; a path with no entry (a member of an assigned array, a
 * static of an assigned function, a node held after its module was removed, a member a run creates) is plain data.
 * Every expected answer is what plain JavaScript gives for the same closing of the same kind of value. Eager and lazy;
 * async and live.
 *
 * Fixtures: `api_tests/api_test_structure_close/api` (the base: `math` and `ns` folders, `cfg` a plain object, `named` a
 * function with a named export) and `api_tests/api_test_1464_function_leaf` (the replacers: `fn.mjs` a function,
 * `arr.mjs` an array, `data.mjs` a plain object). The rows on who may close use
 * `api_tests/api_test_structure_close_option/api` (`leaves.closer` closes nodes of `self` from inside a call), and the rows
 * on a changed file write their own module folder to a temporary directory. The rows on a reload keeping what was written
 * mount `api_tests/api_test_1464_reload_written` (`writer.put` writes below its own mount).
 * @module tests/vitests/suites/proxies/api-structure-close-kind-rule
 */

import { describe, it, expect, afterEach } from "vitest";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const BASE = resolve("api_tests/api_test_structure_close/api");
const SOURCES = resolve("api_tests/api_test_1464_function_leaf");
const SUB = resolve(BASE, "ns/sub");
const CALLERS = resolve("api_tests/api_test_structure_close_option/api");
const WRITER = resolve("api_tests/api_test_1464_reload_written");
const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
const REFUSED = expect.objectContaining({ code: "API_STRUCTURE_CLOSE_REFUSED" });
const OVERRIDE = { api: { collision: { override: true } } };

describe.each(CONFIGS)("the kind of a path is the one its writers recorded ($mode, $runtime)", ({ mode, runtime }) => {
	let api;

	const load = async (options = {}) => (api = await slothlet({ base: BASE, mode, runtime, silent: true, ...options }));
	const replace = (path, source, id) => api.slothlet.api.add(path, resolve(SOURCES, source), { id, collision: { mode: "replace" } });

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
	});

	describe("a replace", () => {
		it.each([
			["a function over a plain object", "cfg", "fn.mjs"],
			["a function over a folder", "ns", "fn.mjs"],
			["a folder over a plain object", "cfg", "ns"]
		])("%s is api structure: refused, and the node stays open", async (_label, path, source) => {
			await load(OVERRIDE);
			if (source === "ns") await api.slothlet.api.add(path, resolve(BASE, "ns"), { id: "r", collision: { mode: "replace" } });
			else await replace(path, source, "r");
			expect(() => Object.freeze(api[path])).toThrow(REFUSED);
			expect(Object.isExtensible(api[path])).toBe(true);
		});

		it("a plain object over a folder is data: the node closes as a plain object does, and holds only the object's members", async () => {
			await load(OVERRIDE);
			await replace("ns", "data.mjs", "r");
			expect(api.ns.one).toBeUndefined();
			expect(typeof api.ns.handler).toBe("function");
			Object.freeze(api.ns);
			expect(Object.isFrozen(api.ns)).toBe(true);
		});

		it("an array over a folder is data", async () => {
			await load(OVERRIDE);
			await replace("ns", "arr.mjs", "r");
			Object.freeze(api.ns);
			expect(Object.isFrozen(api.ns)).toBe(true);
		});

		it.each([
			["a function", "fn.mjs", "cfg", "data", true],
			["a plain object", "data.mjs", "ns", "structure", true],
			// The member read after an array's removal is #2355; the closing answer is still checked.
			["an array", "arr.mjs", "ns", "structure", false]
		])("the remove of %s brings back the kind underneath", async (_label, source, path, underneath, readsMember) => {
			await load(OVERRIDE);
			await replace(path, source, "r");
			expect(await api.slothlet.api.remove("r")).toBe(true);
			if (underneath === "data") {
				Object.freeze(api[path]);
				expect(Object.isFrozen(api[path])).toBe(true);
				expect(api[path].a).toBe(1);
			} else {
				expect(() => Object.freeze(api[path])).toThrow(REFUSED);
				expect(Object.isExtensible(api[path])).toBe(true);
				if (readsMember) expect(api[path].one.first()).toBe("first");
			}
		});

		it("a replace without api.collision.override is a merge, and is judged as one", async () => {
			await load();
			await replace("ns", "data.mjs", "r");
			expect(api.ns.one.first()).toBe("first");
			expect(() => Object.freeze(api.ns)).toThrow(REFUSED);
		});
	});

	describe("a merge", () => {
		it.each([
			["a plain object", "data.mjs"],
			["a function", "fn.mjs"],
			["an array", "arr.mjs"]
		])("%s merged onto a folder leaves it structure, and a member can still be mounted below it", async (_label, source) => {
			await load();
			await api.slothlet.api.add("ns", resolve(SOURCES, source), { id: "m" });
			expect(() => Object.freeze(api.ns)).toThrow(REFUSED);
			expect(Object.isExtensible(api.ns)).toBe(true);
			await api.slothlet.api.add("ns.late", SUB, { id: "late" });
			expect(api.ns.late).toBeDefined();
		});

		it("a plain object merged onto a plain object is data", async () => {
			await load();
			await api.slothlet.api.add("cfg", resolve(SOURCES, "data.mjs"), { id: "m" });
			Object.freeze(api.cfg);
			expect(Object.isFrozen(api.cfg)).toBe(true);
		});

		it("a folder merged onto a plain object is structure", async () => {
			await load();
			await api.slothlet.api.add("cfg", resolve(BASE, "ns"), { id: "m" });
			expect(() => Object.freeze(api.cfg)).toThrow(REFUSED);
		});

		it("a function both of two merged modules supplied is still structure after the first one is removed", async () => {
			await load();
			await api.slothlet.api.add("m", resolve(BASE, "ns"), { id: "first" });
			await api.slothlet.api.add("m", resolve(BASE, "ns"), { id: "second", collision: { mode: "merge" } });
			expect(await api.slothlet.api.remove("first")).toBe(true);
			expect(await api.m.one.first()).toBe("first");
			expect(() => Object.freeze(api.m.one.first)).toThrow(REFUSED);
			expect(Object.isExtensible(api.m.one.first)).toBe(true);
			expect(() => Object.freeze(api.m.one)).toThrow(REFUSED);
		});

		it("the remove of a merged module leaves the kind of the entries that remain", async () => {
			await load();
			await api.slothlet.api.add("cfg", resolve(BASE, "ns"), { id: "m" });
			expect(await api.slothlet.api.remove("m")).toBe(true);
			Object.freeze(api.cfg);
			expect(Object.isFrozen(api.cfg)).toBe(true);
		});
	});

	describe("a value the host writes over a member", () => {
		it.each([
			["a folder", "ns", { h: 1 }],
			["a folder", "ns", [1]],
			["a function", "named", { h: 1 }],
			["a function", "named", [1]],
			["a plain object", "cfg", [1]]
		])(
			"over %s (%s) is data of that value: a fixed definition and a freeze close it as they close a plain value",
			async (_label, path, value) => {
				await load();
				api[path] = value;
				Object.defineProperty(api[path], "fixed", { value: 1 });
				expect(Object.getOwnPropertyDescriptor(api[path], "fixed")).toMatchObject({ value: 1, configurable: false });
				Object.freeze(api[path]);
				expect(Object.isFrozen(api[path])).toBe(true);
			}
		);

		it("a new member below a folder is data", async () => {
			await load();
			api.ns.neu = { h: 1 };
			Object.freeze(api.ns.neu);
			expect(Object.isFrozen(api.ns.neu)).toBe(true);
			expect(() => Object.freeze(api.ns)).toThrow(REFUSED);
		});

		it("a node a folder holds is still structure after a sibling is overwritten", async () => {
			await load();
			api.ns.neu = { h: 1 };
			expect(() => Object.freeze(api.ns)).toThrow(REFUSED);
			expect(() => Object.freeze(api.math)).toThrow(REFUSED);
		});
	});

	describe("a path with no entry holds plain data", () => {
		it("a member of an assigned array, and a static of an assigned function", async () => {
			await load();
			api.list = [{ x: 1 }];
			api.tool = Object.assign(function tool() {}, { statics: { a: 1 } });
			Object.freeze(api.list[0]);
			Object.freeze(api.tool.statics);
			expect([Object.isFrozen(api.list[0]), Object.isFrozen(api.tool.statics)]).toEqual([true, true]);
		});

		it("a node held after its module was removed", async () => {
			await load();
			await api.slothlet.api.add("extra", SUB, { id: "gone" });
			const held = api.extra;
			expect(await api.slothlet.api.remove("gone")).toBe(true);
			Object.freeze(held);
			expect(Object.isFrozen(held)).toBe(true);
		});

		it("a member a full-isolation run creates", async () => {
			await load();
			const frozen = await api.slothlet.context.scope({
				context: {},
				isolation: "full",
				self: true,
				fn: (view) => {
					view.cfg.neu = { z: 1 };
					Object.freeze(view.cfg.neu);
					return Object.isFrozen(view.cfg.neu);
				}
			});
			expect(frozen).toBe(true);
		});

		it("a member a partial-isolation run creates, and a value it writes over a folder", async () => {
			await load();
			const seen = await api.slothlet.context.scope({
				context: {},
				isolation: "partial",
				self: true,
				fn: (view) => {
					view.ns.neu = { z: 1 };
					Object.freeze(view.ns.neu);
					view.math = { h: 1 };
					Object.freeze(view.math);
					return [Object.isFrozen(view.ns.neu), Object.isFrozen(view.math)];
				}
			});
			expect(seen).toEqual([true, true]);
		});
	});
});

describe.each(["eager", "lazy"])("a refused close of an unloaded leaf (%s)", (mode) => {
	let api;

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
	});

	it("the node that has not loaded is structure: refused at once, and the folder stays open", async () => {
		api = await slothlet({ base: BASE, mode, silent: true });
		expect(() => Object.freeze(api.ns)).toThrow(REFUSED);
		expect(Object.isExtensible(await api.ns)).toBe(true);
	});
});

describe.each(CONFIGS)("what a module places is judged by the value it placed ($mode, $runtime)", ({ mode, runtime }) => {
	let api;
	let folder;

	const load = async (base = BASE, options = {}) => (api = await slothlet({ base, mode, runtime, silent: true, ...options }));
	const refused = (node) => {
		expect(() => Object.freeze(node)).toThrow(REFUSED);
		expect(Object.isExtensible(node)).toBe(true);
	};
	const closes = (node) => {
		Object.freeze(node);
		expect(Object.isFrozen(node)).toBe(true);
	};
	const write = (file, source) => {
		mkdirSync(dirname(join(folder, file)), { recursive: true });
		writeFileSync(join(folder, file), source);
	};

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
		if (folder) rmSync(folder, { recursive: true, force: true });
		folder = null;
	});

	describe.each([
		["a function", () => () => 1],
		["a class", () => class Held {}],
		["an export map of one default method", () => ({ default() {} })]
	])("an inline add of %s", (_label, make) => {
		it.each(["sf", "sg.sf"])("is api structure at %s", async (path) => {
			await load();
			await api.slothlet.api.add(path, make(), { id: "inline" });
			refused(path.split(".").reduce((node, key) => node[key], api));
		});

		it.each(["its id", "a full reload"])("is still structure after a reload by %s", async (how) => {
			await load();
			await api.slothlet.api.add("sf", make(), { id: "inline" });
			await (how === "its id" ? api.slothlet.api.reload("inline") : api.slothlet.reload());
			refused(api.sf);
		});
	});

	it("a function written at runtime still closes", async () => {
		await load();
		api.written = () => 1;
		api.ns.written = () => 1;
		closes(api.written);
		closes(api.ns.written);
	});

	const NAMED_CJS = "a .cjs named export";
	const FORMS = [
		["an .mjs default export", "mjs", "t", "export default { o: { p: 1 } };\n", "export default function t() {\n\treturn 1;\n}\n"],
		[
			"an .mjs named export",
			"mjs",
			"t.t2",
			"export const t2 = { o: { p: 1 } };\nexport const kept = 2;\n",
			"export function t2() {\n\treturn 1;\n}\nexport const kept = 2;\n"
		],
		["a .cjs module.exports", "cjs", "t", "module.exports = { o: { p: 1 } };\n", "module.exports = function t() {\n\treturn 1;\n};\n"],
		[
			NAMED_CJS,
			"cjs",
			"t.t2",
			"exports.t2 = { o: { p: 1 } };\nexports.kept = 2;\n",
			"exports.t2 = function t2() {\n\treturn 1;\n};\nexports.kept = 2;\n"
		]
	];
	// A file holding a lone function, placed at the root of a folder, makes the folder itself callable: the default
	// exports are tested a folder down, and the named ones at the root too.
	const PLACES = ["mounted", "the base"].flatMap((where) => [
		...FORMS.map((form) => [where, "d/", ...form]),
		[where, "d/e/", ...FORMS[0]],
		...[FORMS[1], FORMS[3]].map((form) => [where, "", ...form])
	]);

	describe.each(PLACES)("a reload that changed the kind of a file (%s %s: %s)", (where, below, form, ext, leaf, OBJECT, FUNCTION) => {
		const inBase = where === "the base";
		const file = `${below}t.${ext}`;
		const parts = below.split("/").filter(Boolean);
		const path = [...(inBase ? [] : ["c"]), ...parts, ...leaf.split(".")];
		const at = (held, keys) => keys.reduce((node, key) => node[key], held);
		const node = () => at(api, path);
		const sibling = () => at(api, [...path.slice(0, inBase ? parts.length : parts.length + 1), "other", "other"]);
		const mount = async (source) => {
			folder = mkdtempSync(join(tmpdir(), "slothlet-1464-kind-"));
			write(file, source);
			write(`${below}other.mjs`, "export default { other: 1 };\n");
			if (inBase) await load(folder);
			else {
				await load();
				await api.slothlet.api.add("c", folder, { id: "changing" });
			}
		};
		// The changed file, and the file beside it, whose new value shows the reload ran.
		const change = async (source, how) => {
			write(file, source);
			write(`${below}other.mjs`, "export default { other: 2 };\n");
			if (how === "a full reload") await api.slothlet.reload();
			else if (how === "the whole base") await api.slothlet.api.reload(".");
			else if (how === "its id") await api.slothlet.api.reload("changing");
			else await api.slothlet.api.reload(inBase ? (parts[0] ?? "t") : "c");
			expect(await sibling()).toBe(2);
		};
		// The base is no added module, so it has no id to reload by.
		const HOWS = inBase ? ["its path", "the whole base", "a full reload"] : ["its id", "its path", "a full reload"];
		const closeAnswer = (value) => {
			try {
				Object.freeze(value);
				return "closed";
			} catch (error) {
				return error.code;
			}
		};

		// A member of a CommonJS `module.exports` object is a member of that value: it answers as a fresh load answers.
		it.each(HOWS)("from an object to a function, by %s: the answer of a fresh load", async (how) => {
			await mount(OBJECT);
			expect(await node().o.p).toBe(1);
			await change(FUNCTION, how);
			const fresh = await slothlet({ base: inBase ? folder : BASE, mode, runtime, silent: true });
			if (!inBase) await fresh.slothlet.api.add("c", folder, { id: "changing" });
			expect(await at(fresh, path)()).toBe(1);
			const expected = closeAnswer(at(fresh, path));
			await fresh.slothlet.shutdown();
			if (form !== NAMED_CJS) expect(expected).toBe("API_STRUCTURE_CLOSE_REFUSED");
			expect(closeAnswer(node())).toBe(expected);
		});

		it.each(HOWS)("from a function to an object, by %s: data", async (how) => {
			await mount(FUNCTION);
			expect(await node()()).toBe(1);
			await change(OBJECT, how);
			expect(await node().o.p).toBe(1);
			closes(node().o);
			closes(node());
		});
	});
});

describe.each(CONFIGS)("merged adds of one path are judged by what answers there ($mode, $runtime)", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
	});

	it.each([
		["an object, a function and a second function, the first function removed", ["data", "fn", "asyncfn"], false],
		["a function, a second function and an object, the first removed", ["fn", "asyncfn", "data"], false],
		["a function, a second function and an object, the first removed and the others reloaded", ["fn", "asyncfn", "data"], true]
	])("%s: the function that answers is structure", async (_label, files, reloads) => {
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		for (const file of files) await api.slothlet.api.add("m", resolve(SOURCES, `${file}.mjs`), { id: file, collision: { mode: "merge" } });
		expect(await api.slothlet.api.remove("fn")).toBe(true);
		if (reloads) for (const file of files.filter((name) => name !== "fn")) await api.slothlet.api.reload(file);
		expect(await api.m()).toBe("asyncfn");
		expect(() => Object.freeze(api.m)).toThrow(REFUSED);
		expect(Object.isExtensible(api.m)).toBe(true);
	});
});

describe.each(CONFIGS)(
	"a refused caller meets its own refusal only where the structure one stands ($mode, $runtime)",
	({ mode, runtime }) => {
		let api;

		const load = async (denied) =>
			(api = await slothlet({
				base: CALLERS,
				mode,
				runtime,
				silent: true,
				permissions: {
					mode: "on",
					policy: "allow",
					audit: "verbose",
					gating: { read: false },
					rules: [
						...denied.map((target) => ({ caller: "leaves.**", target, effect: "deny" })),
						{ caller: "leaves.**", target: "**:write", effect: "allow" }
					]
				}
			}));

		afterEach(async () => {
			await api?.slothlet?.shutdown?.();
			api = null;
		});

		it.each(["freeze", "seal", "preventExtensions"])("plain data a module may not call still takes %s from it", async (kind) => {
			await load(["cfg.inner"]);
			expect(await api.cfg.inner.b).toBe(2);
			expect(await api.leaves.closer.close("cfg.inner", kind)).toBe("ok");
			expect(Object.isExtensible(api.cfg.inner)).toBe(false);
		});

		it("plain data a module may not call still takes a fixed definition from it", async () => {
			// The call alone is denied: a deny that takes the read away takes the write of a new member with it.
			await load(["cfg.inner:call"]);
			expect(await api.cfg.inner.b).toBe(2);
			expect(await api.leaves.closer.define("cfg.inner", "fx", { value: 1 })).toBe("ok");
			expect(Object.getOwnPropertyDescriptor(api.cfg.inner, "fx")).toMatchObject({ value: 1, configurable: false });
		});

		it("a freeze of data asks no call permission of the node", async () => {
			await load([]);
			expect(await api.cfg.inner.b).toBe(2);
			await api.leaves.closer.keep("cfg.inner");
			const asked = [];
			for (const event of ["permission:allowed", "permission:denied", "permission:default"])
				api.slothlet.lifecycle.on(event, (data) => asked.push(data.target?.join(".")));
			expect(await api.leaves.closer.closeKept("freeze")).toBe("ok");
			await new Promise((settled) => setImmediate(settled));
			expect(asked.filter((target) => target === "cfg.inner")).toEqual([]);
			// The events do reach this listener: a refusal of structure asks the call permission of its node.
			await api.ns;
			expect(await api.leaves.closer.close("ns", "freeze")).toBe("API_STRUCTURE_CLOSE_REFUSED");
			await new Promise((settled) => setImmediate(settled));
			expect(asked).toContain("ns");
		});

		describe.each([
			["a module that may not call the folder", ["ns", "ns.**"], "PERMISSION_DENIED"],
			["a module that may", [], "API_STRUCTURE_CLOSE_REFUSED"]
		])("through an alias of a folder, %s", (_label, denied, code) => {
			const alias = async () => {
				await load(denied);
				await api.ns;
				api.al = api.ns;
			};

			it("a fixed definition answers with that code", async () => {
				await alias();
				expect(await api.leaves.closer.define("al", "fx", { value: 1 })).toBe(code);
				expect(Reflect.has(api.al, "fx")).toBe(false);
			});

			it("a freeze answers with that code", async () => {
				await alias();
				expect(await api.leaves.closer.close("al", "freeze")).toBe(code);
				expect(Object.isExtensible(api.al)).toBe(true);
			});
		});
	}
);

describe.each(CONFIGS)("a value written at runtime is still data after a reload ($mode, $runtime)", ({ mode, runtime }) => {
	let api;

	const closes = (node) => {
		Object.freeze(node);
		expect(Object.isFrozen(node)).toBe(true);
	};

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
	});

	describe.each([
		["the whole base", (w) => w.slothlet.api.reload(".")],
		["a path", (w, writer) => w.slothlet.api.reload(writer === "host" ? "ns" : "w")],
		["the added module's id", (w) => w.slothlet.api.reload("writing")]
	])("reloaded by %s", (_label, reload) => {
		describe.each([
			["the host", "host"],
			["a module", "module"]
		])("written by %s", (_name, writer) => {
			const places = writer === "host" ? ["hw", "hwf", "ns.hw", "ns.hwf"] : ["w.mw", "w.mwf", "w.inner.mw", "w.inner.mwf"];
			const node = (path) => path.split(".").reduce((held, key) => held[key], api);
			const mountAndWrite = async () => {
				api = await slothlet({ base: BASE, mode, runtime, silent: true });
				await api.slothlet.api.add("w", WRITER, { id: "writing" });
				for (const path of places) {
					const fn = path.endsWith("f");
					if (writer === "module") await api.w.writer.put(path.slice(2), fn);
					else {
						const parts = path.split(".");
						const key = parts.pop();
						(parts.length === 0 ? api : node(parts.join(".")))[key] = fn ? () => 1 : { z: { y: 1 } };
					}
				}
			};

			it.each([
				["once", 1],
				["three times in a row", 3]
			])("%s: closes before its folder loads", async (_times, count) => {
				await mountAndWrite();
				for (let index = 0; index < count; index++) await reload(api, writer);
				for (const path of places) closes(node(path));
			});

			it.each([
				["once", 1],
				["three times in a row", 3]
			])("%s: closes after its folder loads", async (_times, count) => {
				await mountAndWrite();
				for (let index = 0; index < count; index++) await reload(api, writer);
				expect(await api.ns.one.first()).toBe("first");
				expect(await api.w.inner.a.first()).toBe("a");
				for (const path of places) {
					if (path.endsWith("f")) expect(await node(path)()).toBe(1);
					else expect(await node(path).z.y).toBe(1);
					closes(node(path));
				}
			});
		});
	});
});
