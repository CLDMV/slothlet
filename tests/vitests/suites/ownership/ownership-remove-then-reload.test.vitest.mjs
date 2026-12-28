/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/ownership/ownership-remove-then-reload.test.vitest.mjs
 *	@Date: 2026-12-25T18:00:00-08:00 (1798250400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T18:00:00-08:00 (1798250400)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A removal and a reload around modules that share a path (#2139): each answer is what a fresh instance
 * making the same adds and removals with the final files gives, value and owner both.
 * @module tests/vitests/suites/ownership/ownership-remove-then-reload
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeEach, afterEach, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";
import { resolveWrapper } from "#handlers/unified-wrapper";
import { suppressSlothletDebugOutput } from "../../setup/vitest-helper.mjs";

const ROOT = path.join(process.cwd(), "tmp", "2139-remove-then-reload");
let seq = 0;

/** The files of each module shape, for a module name and a version. */
const SHAPES = {
	leaf: (name, version) => ({
		"shared/box.mjs": `export const plain = "${name}${version}";\n`,
		"x.mjs": `export const x = () => "${name}-x${version}";\n`,
		[`only${name}.mjs`]: `export const only${name} = () => "${name}${version}";\n`
	}),
	callable: (name, version) => ({
		"main.mjs": `export default () => "${name}-fn${version}";\nexport const two = () => "${name}-two${version}";\n`,
		"shared/box.mjs": `export const plain = "${name}${version}";\n`
	}),
	main: (name, version) => ({ "main.mjs": `export const main = () => "${name}-main${version}";\n` }),
	fnOnly: (name, version) => ({
		"main.mjs": `export default () => "${name}-fn${version}";\nexport const two = () => "${name}-two${version}";\n`
	}),
	named: (name, version) => ({ [`${name}.mjs`]: `export const ${name} = () => "${name}${version}";\n` }),
	getters: (name, version) => ({
		"shared/box.mjs": `export default { ao${name}: "${name}${version}", get aget${name}() { return "g" + this.ao${name}; }, get same() { return "same-${name}${version}"; } };\n`,
		"x.mjs": `export const x = () => "${name}-x${version}";\n`
	})
};

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

describe.each([["eager"], ["lazy"]])("a removal and a reload around a shared path (%s)", (mode) => {
	let api;
	let dir;
	let restoreDebugOutput;

	const write = (name, shape, version) => {
		for (const [file, body] of Object.entries(SHAPES[shape](name, version))) {
			const target = path.join(dir, name, file);
			mkdirSync(path.dirname(target), { recursive: true });
			writeFileSync(target, body);
		}
	};
	const add = (name, apiPath, collision) =>
		api.slothlet.api.add(apiPath, path.join(dir, name), { id: name, ...(collision ? { collision: { mode: collision } } : {}) });
	const ownerOf = (apiPath) => resolveWrapper(api.core).____slothlet.handlers.ownership.getCurrentOwner(apiPath)?.moduleID ?? null;
	// Reads one member at a time, so a lazy folder on the way is loaded as a caller's read loads it.
	const read = async (apiPath) => {
		let value = api;
		for (const key of apiPath.split(".")) value = await value?.[key];
		return value;
	};

	beforeEach(async () => {
		restoreDebugOutput = suppressSlothletDebugOutput();
		dir = path.join(ROOT, `${mode}-${++seq}`);
		mkdirSync(path.join(dir, "base", "core"), { recursive: true });
		writeFileSync(path.join(dir, "base", "core", "alpha.mjs"), 'export const alpha = () => "base";\n');
		api = await slothlet({ base: path.join(dir, "base"), mode, runtime: "async", silent: true, api: { collision: { override: true } } });
	});

	afterEach(async () => {
		if (api?.shutdown) await api.shutdown();
		api = null;
		restoreDebugOutput?.();
	});

	it.each([
		["b", "a1"],
		["h", "a2"]
	])("after reload(%s), removing the module that replaced a callable folder brings its subfolder back", async (reloaded, expected) => {
		write("a", "callable", 1);
		write("b", "leaf", 1);
		await add("a", "h");
		await add("b", "h", "replace");
		write("b", "leaf", 2);
		if (reloaded === "h") write("a", "callable", 2);
		await api.slothlet.api.reload(reloaded);
		await api.slothlet.api.remove("b");

		expect(await read("h.shared.box.plain")).toBe(expected);
		expect(ownerOf("h.shared.box")).toBe("a");
		expect(ownerOf("h.shared.box.plain")).toBe("a");
	});

	it.each([["skip"], ["warn"]])("a module added with %s owns nothing after a reload of the one that stands", async (collision) => {
		for (const name of ["a", "b", "c"]) write(name, "leaf", 1);
		await add("a", "h");
		await add("b", "h", collision);
		await add("c", "h", collision);
		write("a", "leaf", 2);
		await api.slothlet.api.reload("a");

		expect(await read("h.shared.box.plain")).toBe("a2");
		expect(ownerOf("h.shared.box")).toBe("a");
		expect(ownerOf("h.shared.box.plain")).toBe("a");
	});

	it("a reload of the path keeps the module a removal brought back, with its new code", async () => {
		for (const name of ["a", "b", "c"]) write(name, "leaf", 1);
		await add("a", "h");
		await add("b", "h", "merge");
		await add("c", "h", "merge");
		await api.slothlet.api.remove("a");
		for (const name of ["b", "c"]) write(name, "leaf", 2);
		await api.slothlet.api.reload("h");

		expect(await (await read("h.x"))()).toBe("b-x2");
		expect(await read("h.shared.box.plain")).toBe("b2");
		expect(ownerOf("h.x")).toBe("b");
		expect(ownerOf("h.shared.box.plain")).toBe("b");
	});

	it("a full reload keeps a module removed whose mount path another module's function holds", async () => {
		write("a", "main", 1);
		write("b", "leaf", 1);
		await add("b", "h");
		await add("a", "h.x", "merge-replace");
		await api.slothlet.api.remove("a");
		await api.slothlet.reload();

		expect(await (await read("h.x"))()).toBe("b-x1");
		expect(ownerOf("h.x")).toBe("b");
		expect(ownerOf("h.x.main")).toBe(null);
	});
});

const MATRIX = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) => [
		{ name: `${mode} ${runtime}, permissions off`, mode, runtime, permissions: undefined },
		{ name: `${mode} ${runtime}, permissions on`, mode, runtime, permissions: { policy: "deny", owner: true } }
	])
);

describe.each(MATRIX)("what stands at a shared path after a reload ($name)", ({ mode, runtime, permissions }) => {
	let api;
	let dir;
	let restoreDebugOutput;

	const write = (name, shape, version) => {
		for (const [file, body] of Object.entries(SHAPES[shape](name, version))) {
			const target = path.join(dir, name, file);
			mkdirSync(path.dirname(target), { recursive: true });
			writeFileSync(target, body);
		}
	};
	const add = (name, collision) =>
		api.slothlet.api.add("h", path.join(dir, name), { id: name, ...(collision ? { collision: { mode: collision } } : {}) });
	const boxOf = async () => {
		await api.h.shared.box;
		return api.h.shared.box;
	};
	// Every module adds its own folder of getters at `h`, the later ones under `collision`.
	const addGetters = async (names, collision) => {
		for (const name of names) write(name, "getters", 1);
		await add(names[0]);
		for (const name of names.slice(1)) await add(name, collision);
	};

	beforeEach(async () => {
		restoreDebugOutput = suppressSlothletDebugOutput();
		dir = path.join(ROOT, `matrix-${mode}-${runtime}-${permissions ? "on" : "off"}-${++seq}`);
		mkdirSync(path.join(dir, "base", "core"), { recursive: true });
		writeFileSync(path.join(dir, "base", "core", "alpha.mjs"), 'export const alpha = () => "base";\n');
		api = await slothlet({
			base: path.join(dir, "base"),
			mode,
			runtime,
			silent: true,
			api: { collision: { override: true } },
			...(permissions ? { permissions } : {})
		});
	});

	afterEach(async () => {
		if (api?.shutdown) await api.shutdown();
		api = null;
		restoreDebugOutput?.();
	});

	it.each([["b"], ["c"]])("a replaced function stays replaced after reload(%s)", async (reloaded) => {
		write("a", "fnOnly", 1);
		write("x", "named", 1);
		write("c", "named", 1);
		await add("a");
		await api.slothlet.api.add("h", path.join(dir, "x"), { id: "b", collision: { mode: "replace" } });
		await add("c", "merge");
		await api.slothlet.api.reload(reloaded);

		await expect(async () => await api.h()).rejects.toThrow(/API_PATH_NOT_CALLABLE/);
		expect(await api.h.two).toBe(undefined);
		expect(await api.h.x()).toBe("x1");
		expect(await api.h.c()).toBe("c1");
	});

	it("a reload of the path keeps the first module's getter under merge", async () => {
		await addGetters(["a", "b"], "merge");
		for (const name of ["a", "b"]) write(name, "getters", 2);
		await api.slothlet.api.reload("h");

		expect((await boxOf()).same).toBe("same-a2");
	});

	it("removing a reloaded merge-replace module takes its own getter away", async () => {
		await addGetters(["a", "b"], "merge-replace");
		write("b", "getters", 2);
		await api.slothlet.api.reload("b");
		await api.slothlet.api.remove("b");

		expect((await boxOf()).agetb).toBe(undefined);
	});

	it("a reload after the first of four merge-replace modules is removed keeps a later one's getter answering", async () => {
		await addGetters(["a", "b", "c", "d"], "merge-replace");
		await api.slothlet.api.remove("a");
		write("b", "getters", 2);
		await api.slothlet.api.reload("b");

		expect((await boxOf()).agetb).toBe("gb2");
	});
});

/** A module of the shared folder for the removal-by-path rows: `shared/box.mjs`, and a reader of its private member. */
const HOLDER = (name) => ({
	"shared/box.mjs": `export const plain = "${name}1";\nexport const _secret = "s-${name}1";\n`,
	[`act${name}.mjs`]: `import { self } from "@cldmv/slothlet/runtime";\nexport const act${name} = () => self.h.shared.box._secret;\n`
});
const DEFAULT_FN = { "main.mjs": `export default () => "fn";\n` };

describe.each(MATRIX)("a removal by path at a shared path ($name)", ({ mode, runtime, permissions }) => {
	let api;
	let dir;
	let restoreDebugOutput;

	const add = async (name, files, collision) => {
		for (const [file, body] of Object.entries(files)) {
			const target = path.join(dir, name, file);
			mkdirSync(path.dirname(target), { recursive: true });
			writeFileSync(target, body);
		}
		await api.slothlet.api.add("h", path.join(dir, name), { id: name, ...(collision ? { collision: { mode: collision } } : {}) });
	};
	const ownerOf = (apiPath) => resolveWrapper(api.core).____slothlet.handlers.ownership.getCurrentOwner(apiPath)?.moduleID ?? null;

	beforeEach(async () => {
		restoreDebugOutput = suppressSlothletDebugOutput();
		dir = path.join(ROOT, `bypath-${mode}-${runtime}-${permissions ? "on" : "off"}-${++seq}`);
		mkdirSync(path.join(dir, "base", "core"), { recursive: true });
		writeFileSync(path.join(dir, "base", "core", "alpha.mjs"), 'export const alpha = () => "base";\n');
		api = await slothlet({
			base: path.join(dir, "base"),
			mode,
			runtime,
			silent: true,
			api: { collision: { override: true } },
			...(permissions ? { permissions } : {})
		});
	});

	afterEach(async () => {
		if (api?.shutdown) await api.shutdown();
		api = null;
		restoreDebugOutput?.();
	});

	it("removing the replacing module by path gives the folder back to the module that won the merge", async () => {
		await add("a", HOLDER("a"));
		await add("b", { ...HOLDER("b"), ...DEFAULT_FN }, "merge");
		await add("c", HOLDER("c"), "replace");
		await api.slothlet.api.remove("h");

		await api.h.shared.box;
		expect(await api.h.shared.box.plain).toBe("a1");
		expect(ownerOf("h.shared.box.plain")).toBe("a");
		expect(ownerOf("h.shared.box._secret")).toBe("a");
		expect(await api.h.acta()).toBe("s-a1");
		if (permissions) await expect(async () => await api.h.actb()).rejects.toThrow(/PERMISSION_DENIED/);
		else expect(await api.h.actb()).toBe("s-a1");
	});

	it("a module that lost a merge stays beneath it after its reload and a removal by path", async () => {
		await add("a", { ...HOLDER("a"), ...DEFAULT_FN });
		await add("b", HOLDER("b"), "merge");
		await add("c", HOLDER("c"), "replace");
		await api.slothlet.api.reload("b");
		await api.slothlet.api.remove("h.shared.box");

		await api.h.shared.box;
		expect(await api.h.shared.box.plain).toBe("a1");
		expect(ownerOf("h.shared.box.plain")).toBe("a");
	});
});

/** What `h.t.k` of the base can be, its file text, and what it must answer once the replacing module is gone. */
const FORMS = [
	["an array", '["b", 1]', (k) => expect([Array.isArray(k), [...k]]).toEqual([true, ["b", 1]])],
	["a class instance", "new C()", (k) => expect([k.constructor.name, k.who()]).toEqual(["C", "bwho"])],
	["null", "null", (k) => expect(k).toBe(null)]
];
const BASE_T = (value) =>
	`class C { constructor() { this.i = "b"; } who() { return "bwho"; } }\nexport default { plain: "b", k: ${value} };\n`;

describe.each(MATRIX)("a removal that changes what a member is ($name)", ({ mode, runtime, permissions }) => {
	let api;
	let dir;
	let restoreDebugOutput;

	const write = (file, body) => {
		const target = path.join(dir, file);
		mkdirSync(path.dirname(target), { recursive: true });
		writeFileSync(target, body);
		return target;
	};
	const start = async (files) => {
		write("base/core/alpha.mjs", 'export const alpha = () => "base";\n');
		for (const [file, body] of Object.entries(files)) write(`base/${file}`, body);
		api = await slothlet({
			base: path.join(dir, "base"),
			mode,
			runtime,
			silent: true,
			api: { collision: { override: true } },
			...(permissions ? { permissions } : {})
		});
	};
	const add = (apiPath, target, id) => api.slothlet.api.add(apiPath, target, { id, collision: { mode: "replace" } });
	const addT = (body) => add("h.t", write("x/t.mjs", `export default ${body};\n`), "x");
	const load = async (apiPath) => {
		let value = api;
		for (const key of apiPath.split(".")) value = await value?.[key];
		return value;
	};
	const REMOVALS = [
		["by path", (apiPath, id) => api.slothlet.api.remove(apiPath, id)],
		["by id", (apiPath, id) => api.slothlet.api.remove(id)]
	];

	beforeEach(() => {
		restoreDebugOutput = suppressSlothletDebugOutput();
		dir = path.join(ROOT, `form-${mode}-${runtime}-${permissions ? "on" : "off"}-${++seq}`);
	});

	afterEach(async () => {
		if (api?.shutdown) await api.shutdown();
		api = null;
		restoreDebugOutput?.();
	});

	describe.each(REMOVALS)("removed %s", (_, remove) => {
		it.each(FORMS)("the base's %s comes back as what it was", async (__, text, check) => {
			await start({ "h/t.mjs": BASE_T(text) });
			await addT('{ plain: "x", k: "xk" }');
			await load("h.t.k");
			await remove("h.t", "x");
			await load("h.t");

			expect(await api.h.t.plain).toBe("b");
			check(api.h.t.k);
		});

		it("an array taken before the add is the same array afterwards", async () => {
			await start({ "h/box.mjs": 'export default ["b", 1];\n' });
			await load("h.box");
			const held = api.h.box;
			await add("h.box", write("x/box.mjs", 'export default { k: "xk" };\n'), "x");
			await load("h.box.k");
			await remove("h.box", "x");
			await load("h.box");

			expect(api.h.box).toBe(held);
			expect([Array.isArray(held), [...held]]).toEqual([true, ["b", 1]]);
		});

		it.each([FORMS[0], FORMS[2]])("%s comes back while another module stays mounted below it", async (__, text, check) => {
			await start({ "h/t.mjs": BASE_T(text) });
			await addT('{ plain: "x", k: { q: 1 } }');
			write("d/v.mjs", 'export const v = () => "d";\n');
			await add("h.t.k.sub", path.join(dir, "d"), "d");
			await load("h.t.k.sub.v");
			await remove("h.t", "x");
			await load("h.t");

			expect(await api.h.t.k.sub.v()).toBe("d");
			if (text === "null") {
				expect(await api.h.t.k.q).toBe(undefined);
				await api.slothlet.api.remove("d");
				await load("h.t");
				expect(api.h.t.k).toBe(null);
			} else check(api.h.t.k);
		});

		it("a member the host wrote stays on a node whose form changes", async () => {
			await start({ "h/t.mjs": BASE_T('["b", 1]') });
			await addT('{ plain: "x", k: { q: 1 } }');
			await load("h.t.k");
			api.h.t.k.mine = "host";
			await remove("h.t", "x");
			await load("h.t");

			expect([Array.isArray(api.h.t.k), await api.h.t.k.mine]).toEqual([true, "host"]);
		});

		it("a reference to an object a primitive takes the place of runs none of its module's code", async () => {
			await start({ "h/t.mjs": BASE_T('"b"') });
			await addT('{ plain: "x", k: { run: () => "x-code" } }');
			await load("h.t.k.run");
			const held = api.h.t.k;
			await remove("h.t", "x");
			await load("h.t");

			expect(api.h.t.k).toBe("b");
			let answered;
			try {
				answered = await held.run?.();
			} catch {
				answered = undefined;
			}
			expect(answered).toBe(undefined);
		});
	});

	it.skipIf(mode !== "eager")("a reference to a class instance is the same object after a reload of its module", async () => {
		await start({});
		const body = (answer) => `class Foo { who() { return "${answer}"; } }\nexport default new Foo();\n`;
		write("x/inst.mjs", body("one"));
		await add("h", path.join(dir, "x"), "x");
		const held = api.h.inst;
		write("x/inst.mjs", body("two"));
		await api.slothlet.api.reload("x");

		expect(api.h.inst).toBe(held);
		expect(held.who()).toBe("two");
	});
});

// A module's box: two getters only it has or every module has, and a plain member.
const BOX = (m, v, more = "") =>
	`const ran = () => { globalThis.__slothletGetterRuns = (globalThis.__slothletGetterRuns ?? 0) + 1; };\n` +
	`export default { ${m}oa: "${m}${v}", get ${m}geta() { ran(); return "g" + this.${m}oa; }, get same() { ran(); return "same-${m}${v}-" + this.${m}oa; }${more} };\n`;

describe.each(MATRIX)("a removal or reload where modules share getters ($name)", ({ mode, runtime, permissions }) => {
	let api;
	let dir;
	let restoreDebugOutput;

	const write = (file, body) => {
		const target = path.join(dir, file);
		mkdirSync(path.dirname(target), { recursive: true });
		writeFileSync(target, body);
	};
	const module = (m, v, more) => {
		write(`${m}/shared/box.mjs`, BOX(m, v, more));
		write(`${m}/x.mjs`, `export const x = () => "${m}-x${v}";\n`);
	};
	const start = async () => {
		write("base/core/alpha.mjs", 'export const alpha = () => "base";\n');
		api = await slothlet({
			base: path.join(dir, "base"),
			mode,
			runtime,
			silent: true,
			api: { collision: { override: true } },
			...(permissions ? { permissions } : {})
		});
	};
	const add = (m, collision) =>
		api.slothlet.api.add("h", path.join(dir, m), { id: m, ...(collision ? { collision: { mode: collision } } : {}) });
	const box = async () => {
		await api.h.shared.box;
		return api.h.shared.box;
	};
	const read = async (key) => await (await box())[key];
	// A getter of `m` that is still one answers from the member it reads now.
	const live = async (m, key) => {
		(await box())[`${m}oa`] = "W";
		return await read(key);
	};

	beforeEach(() => {
		restoreDebugOutput = suppressSlothletDebugOutput();
		dir = path.join(ROOT, `getter-${mode}-${runtime}-${permissions ? "on" : "off"}-${++seq}`);
		globalThis.__slothletGetterRuns = 0;
	});

	afterEach(async () => {
		if (api?.shutdown) await api.shutdown();
		api = null;
		delete globalThis.__slothletGetterRuns;
		restoreDebugOutput?.();
	});

	it("removing the module that replaced a getter gives the earlier module's getter back", async () => {
		await start();
		module("a", 1);
		module("b", 1);
		await add("a");
		await add("b", "merge-replace");
		await box();
		await api.slothlet.api.remove("b");

		expect(await read("same")).toBe("same-a1-a1");
		expect(await live("a", "same")).toBe("same-a1-W");
	});

	it("removing a module that lost a getter leaves the winner's", async () => {
		await start();
		module("a", 1);
		module("b", 1);
		write("c/shared/box.mjs", 'export default { coa: "c1" };\n');
		await add("a");
		await add("b", "merge");
		await add("c", "merge");
		await box();
		await api.slothlet.api.remove("c");

		expect(await live("a", "same")).toBe("same-a1-W");
	});

	it("reloading a module that lost a plain member leaves the winner's", async () => {
		await start();
		module("a", 1, ', plain: "a1"');
		module("b", 1, ', plain: "b1"');
		await add("a");
		await add("b", "merge");
		await box();
		await api.slothlet.api.reload("b");

		expect(await read("plain")).toBe("a1");
	});

	it("removing a replacing module gives back the getter of the module it replaced", async () => {
		await start();
		module("a", 1);
		module("b", 1);
		module("c", 1);
		await add("a");
		await add("b", "replace");
		await add("c", "merge");
		await box();
		await api.slothlet.api.remove("b");

		expect(await live("a", "ageta")).toBe("gW");
	});

	it("a reload at the shared path runs no getter and keeps each one a getter", async () => {
		await start();
		module("a", 1);
		module("b", 1);
		await add("a");
		await add("b", "merge-replace");
		await box();
		module("a", 2);
		module("b", 2);
		await api.slothlet.api.reload("h");

		expect(globalThis.__slothletGetterRuns).toBe(0);
		expect(await read("same")).toBe("same-b2-b2");
		expect(await live("a", "ageta")).toBe("gW");
	});

	it("a reload after a removal among three modules succeeds", async () => {
		await start();
		for (const m of ["a", "b", "c"]) module(m, 1);
		await add("a");
		await add("b", "merge-replace");
		await add("c", "merge-replace");
		await box();
		await api.slothlet.api.remove("b");
		module("a", 2);
		module("c", 2);
		await api.slothlet.api.reload("h");

		expect(await api.h.x()).toBe("c-x2");
		expect(await read("same")).toBe("same-c2-c2");
	});

	it("a member a reloaded module no longer exports is gone, and the hidden one stays hidden until it is removed", async () => {
		await start();
		module("a", 1, ', plain: "a1"');
		module("b", 1, ', plain: "b1"');
		await add("a");
		await add("b", "replace");
		await box();
		module("b", 2);
		await api.slothlet.api.reload("b");

		expect(await read("plain")).toBe(undefined);
		await api.slothlet.api.remove("b");
		expect(await read("plain")).toBe("a1");
	});

	it("a runtime write over an export the new file drops stays through a reload", async () => {
		await start();
		module("a", 1, ', plain: "a1"');
		await add("a");
		(await box()).plain = "host";
		module("a", 2);
		await api.slothlet.api.reload("a");
		expect(await read("plain")).toBe("host");
		await api.slothlet.api.reload("h");
		expect(await read("plain")).toBe("host");
		await api.slothlet.reload();
		expect(await read("plain")).toBe("host");
	});

	it.each([
		["deleted", ""],
		["turned into a function", ', plain() { return "b-fn"; }']
	])("a getter %s from its file leaves nothing of it behind after the module is removed", async (__, more) => {
		await start();
		module("a", 1, ', plain: "a1"');
		module("b", 1, ', get plain() { return "b-get"; }');
		await add("a");
		await add("b", "merge-replace");
		await box();
		module("b", 2, more);
		await api.slothlet.api.reload("b");
		await api.slothlet.api.remove("b");

		expect(await read("plain")).toBe("a1");
	});

	it("an add that is refused leaves no record of its getters", async () => {
		await start();
		module("a", 1);
		module("b", 1);
		await add("a");
		await box();
		await expect(add("b", "error")).rejects.toThrow();
		const ownership = resolveWrapper(api.core).____slothlet.handlers.ownership;

		expect(ownership.getPathHistory("h.shared.box.same").map((entry) => entry.moduleID)).toEqual(["a"]);
		expect(ownership.getPathHistory("h.shared.box.bgeta")).toEqual([]);
	});

	it("the record of the getters is the same after an export and an import of the state", async () => {
		await start();
		module("a", 1);
		module("b", 1);
		await add("a");
		await add("b", "merge-replace");
		await box();
		const ownership = resolveWrapper(api.core).____slothlet.handlers.ownership;
		const records = () =>
			["h.shared.box.same", "h.shared.box.ageta", "h.shared.box.bgeta"].map((at) =>
				ownership.getPathHistory(at).map((entry) => [entry.moduleID, entry.kind, typeof entry.descriptor?.get])
			);
		const before = records();

		expect(before[0]).toEqual([
			["a", "accessor", "function"],
			["b", "accessor", "function"]
		]);
		ownership.importState(ownership.exportState());
		expect(records()).toEqual(before);
	});

	it("removing a module after reloading the others leaves none of its getters", async () => {
		await start();
		for (const m of ["a", "b", "c", "d"]) module(m, 1);
		await add("a");
		for (const m of ["b", "c", "d"]) await add(m, "merge-replace");
		await box();
		await api.slothlet.api.remove("a");
		module("b", 2);
		await api.slothlet.api.reload("b");

		expect(await read("ageta")).toBe(undefined);
		expect(await read("bgeta")).toBe("gb2");
	});
});

// The files of the modules in the lazy rows below. `secret` reads another member of the shared box, so its answer says
// which module the box's members belong to.
const caller = (m) =>
	`import { self } from "@cldmv/slothlet/runtime";\n` +
	`export const act${m} = async () => { try { return String((await self.h.shared.box)._secret); } catch (e) { return e.code ?? e.message; } };\n`;
const secretBox = (m, v) => `export const plain = "${m}${v}";\nexport const _secret = "s-${m}${v}";\n`;
const only = (m, v) => `export const only${m} = () => "${m}${v}";\n`;
const xLeaf = (m, v) => `export const x = () => "${m}-x${v}";\n`;
const defaultFn = (m, v) => `export default () => "${m}-fn${v}";\nexport const two = () => "${m}-two${v}";\n`;
const FORM = {
	leaf: (m, v) => ({ "shared/box.mjs": secretBox(m, v), "x.mjs": xLeaf(m, v), [`only${m}.mjs`]: only(m, v), [`act${m}.mjs`]: caller(m) }),
	acc: (m, v) => ({
		"shared/box.mjs": `export default { plain: "${m}${v}", ao${m}: "${m}${v}", get aget${m}() { return "g" + this.ao${m}; }, get same() { return "same-${m}${v}"; } };\n`,
		"x.mjs": xLeaf(m, v),
		[`act${m}.mjs`]: caller(m)
	}),
	fn: (m, v) => ({ "main.mjs": defaultFn(m, v), "shared/box.mjs": secretBox(m, v), [`act${m}.mjs`]: caller(m) }),
	main: (m, v) => ({ "main.mjs": `export const main = () => "${m}-main${v}";\n` }),
	file: (m, v) => ({ [`${m}.mjs`]: `${xLeaf(m, v)}${only(m, v)}export const shared = { box: { plain: "${m}${v}" } };\n` })
};
const inlineModule = (m) => ({
	x: () => `${m}-x1`,
	[`only${m}`]: () => `${m}1`,
	shared: {
		box: {
			plain: `${m}1`,
			get [`iget${m}`]() {
				return `i${m}`;
			}
		}
	}
});

// Each row: [name, the form of each module, the adds as [module, path, mode], what happens then, the answers expected].
// An answer is that of an instance which made the same adds, without the removed module, with the final files.
const three = (forms, second, third) => [
	Object.fromEntries(["a", "b", "c"].map((m, i) => [m, forms[i]])),
	[
		["a", "h"],
		["b", "h", second],
		["c", "h", third]
	]
];
const SECRET_DENIED = "PERMISSION_DENIED";
const LAZY_ROWS = [
	[
		"leaf,leaf,leaf merge,skip: read, remove a",
		...three(["leaf", "leaf", "leaf"], "merge", "skip"),
		["read", "rm a"],
		{ "h.actb": "s-b1", "h.shared.box.plain": "b1", "own(h.shared.box.plain)": "b" }
	],
	[
		"leaf,leaf,leaf skip,merge: remove a",
		...three(["leaf", "leaf", "leaf"], "skip", "merge"),
		["rm a"],
		{ "h.actc": SECRET_DENIED, "own(h.shared.box.plain)": "b" }
	],
	[
		"leaf,leaf,leaf skip,merge: reload a, remove a",
		...three(["leaf", "leaf", "leaf"], "skip", "merge"),
		["reload a", "rm a"],
		{ "h.actc": SECRET_DENIED, "own(h.shared.box.plain)": "b" }
	],
	[
		"leaf,leaf,leaf skip,merge: reload c, remove a",
		...three(["leaf", "leaf", "leaf"], "skip", "merge"),
		["reload c", "rm a"],
		{ "h.actc": SECRET_DENIED, "own(h.shared.box.plain)": "b" }
	],
	[
		"leaf,leaf,leaf skip,merge: remove a, reload b",
		...three(["leaf", "leaf", "leaf"], "skip", "merge"),
		["rm a", "reload b"],
		{ "h.actc": SECRET_DENIED, "own(h.shared.box.plain)": "b" }
	],
	[
		"leaf,leaf,leaf skip,merge: remove a twice",
		...three(["leaf", "leaf", "leaf"], "skip", "merge"),
		["rm a", "rm a"],
		{ "h.actc": SECRET_DENIED, "own(h.shared.box.plain)": "b" }
	],
	[
		"leaf,callable,leaf skip,merge: remove a",
		...three(["leaf", "fn", "leaf"], "skip", "merge"),
		["rm a"],
		{ "h.actc": SECRET_DENIED, "own(h.shared.box.plain)": "b" }
	],
	[
		"leaf,callable,leaf merge,skip: reload c, remove a",
		...three(["leaf", "fn", "leaf"], "merge", "skip"),
		["reload c", "rm a"],
		{ "h.actb": "s-b1", "h.shared.box.plain": "b1", "own(h.shared.box.plain)": "b" }
	],
	[
		"file,inline,leaf merge,skip: reload b, remove a",
		...three(["file", "inline", "leaf"], "merge", "skip"),
		["reload b", "rm a"],
		{ "h.shared.box.plain": "b1", "own(h.shared.box.plain)": "b" }
	],
	[
		"leaf,callable,leaf merge,skip: remove c, remove a",
		...three(["leaf", "fn", "leaf"], "merge", "skip"),
		["rm c", "rm a"],
		{ "h.shared.box.plain": "b1" }
	],
	[
		"callable,leaf,getters merge,skip: remove c, remove a",
		...three(["fn", "leaf", "acc"], "merge", "skip"),
		["rm c", "rm a"],
		{ "h.shared.box.plain": "b1" }
	],
	["leaf,callable,leaf replace,merge: reload c", ...three(["leaf", "fn", "leaf"], "replace", "merge"), ["reload c"], { "h.onlyc": "c2" }],
	[
		"leaf,callable,leaf replace,merge: reload the path",
		...three(["leaf", "fn", "leaf"], "replace", "merge"),
		["reload h"],
		{ "h.onlyc": "c2" }
	],
	[
		"leaf,callable,leaf replace,merge: remove a, reload all, reload the path",
		...three(["leaf", "fn", "leaf"], "replace", "merge"),
		["rm a", "full", "reload h"],
		{ "h.onlyc": "c3", "h.x": "c-x3" }
	],
	[
		"leaf,callable,leaf replace,merge: reload b, remove c",
		...three(["leaf", "fn", "leaf"], "replace", "merge"),
		["reload b", "rm c"],
		{ "h.actb": "s-b2", "h.shared.box.plain": "b2" }
	],
	[
		"one module mounted twice: remove a, reload b",
		{ a: "leaf", b: "leaf" },
		[
			["a", "h"],
			["b", "g"],
			["b", "h", "replace"]
		],
		["rm a", "reload b"],
		{ "g.shared.box.plain": "b2" }
	],
	[
		"one module mounted twice: remove a twice, reload the first mount",
		{ a: "leaf", b: "leaf" },
		[
			["a", "h"],
			["b", "g"],
			["b", "h", "replace"]
		],
		["rm a", "rm a", "reload g"],
		{ "g.shared.box.plain": "b2" }
	],
	[
		"leaf,leaf replace: remove the replacing module, nothing read",
		{ a: "leaf", b: "leaf" },
		[
			["a", "h"],
			["b", "h", "replace"]
		],
		["rm b"],
		{ "h.acta": "s-a1", "h.shared.box.plain": "a1", "own(h.shared.box)": "a", "keys(h.shared.box)": "plain" }
	],
	[
		"leaf,leaf replace: remove the replacing module twice",
		{ a: "leaf", b: "leaf" },
		[
			["a", "h"],
			["b", "h", "replace"]
		],
		["rm b", "rm b"],
		{ "h.acta": "s-a1", "h.shared.box.plain": "a1", "own(h.shared.box)": "a", "keys(h.shared.box)": "plain" }
	],
	[
		"leaf,leaf replace: reload the replaced module, remove the replacing one",
		{ a: "leaf", b: "leaf" },
		[
			["a", "h"],
			["b", "h", "replace"]
		],
		["reload a", "rm b"],
		{ "h.acta": "s-a2", "h.shared.box.plain": "a2", "own(h.shared.box)": "a", "keys(h.shared.box)": "plain" }
	],
	[
		"leaf,leaf replace: remove the path of the replacing module",
		{ a: "leaf", b: "leaf" },
		[
			["a", "h"],
			["b", "h", "replace"]
		],
		["rm h"],
		{ "h.acta": "s-a1", "h.shared.box.plain": "a1", "own(h.shared.box)": "a", "keys(h.shared.box)": "plain" }
	],
	[
		"a namespace below a namespace: reload the path below, reload the outer, remove the inner",
		{ a: "main", b: "acc" },
		[
			["a", "h.x"],
			["b", "h", "merge"]
		],
		["reload h.x", "reload a", "rm b"],
		{ "h.x.main": "a-main3" }
	]
];

describe.each([["async"], ["live"]])("a removal and a reload in lazy mode, under the owner rule (%s)", (runtime) => {
	let api;
	let dir;
	let restoreDebugOutput;

	beforeEach(() => {
		restoreDebugOutput = suppressSlothletDebugOutput();
		dir = path.join(ROOT, `lazy-rows-${seq++}`);
	});
	afterEach(async () => {
		await api?.shutdown();
		api = null;
		restoreDebugOutput();
	});

	const write = (file, body) => {
		const target = path.join(dir, file);
		mkdirSync(path.dirname(target), { recursive: true });
		writeFileSync(target, body);
	};
	const answer = async (apiPath) => {
		try {
			let value = api;
			for (const key of apiPath.split(".")) {
				value = await value?.[key];
				if (value === undefined || value === null) break;
			}
			if (typeof value === "function") return String(await value());
			return value !== null && typeof value === "object" ? "{}" : String(value);
		} catch (error) {
			return error.code ?? error.message;
		}
	};
	const token = async (name) => {
		const [, kind, apiPath] = /^(own|keys)?\(?([^)]*)\)?$/.exec(name);
		if (kind === "own") return resolveWrapper(api.core).____slothlet.handlers.ownership.getCurrentOwner(apiPath)?.moduleID ?? null;
		if (kind === "keys") {
			let value = api;
			for (const key of apiPath.split(".")) value = await value?.[key];
			return Object.keys(value ?? {})
				.sort()
				.join(",");
		}
		return answer(apiPath);
	};

	it.each(LAZY_ROWS)("%s", async (__, forms, adds, steps, expected) => {
		const versions = Object.fromEntries(Object.keys(forms).map((m) => [m, 1]));
		const files = (m) => {
			for (const [file, body] of Object.entries(FORM[forms[m]](m, versions[m]))) write(`${m}/${file}`, body);
		};
		write("base/core/alpha.mjs", 'export const alpha = () => "base";\n');
		for (const m of Object.keys(forms)) if (forms[m] !== "inline") files(m);
		api = await slothlet({
			base: path.join(dir, "base"),
			mode: "lazy",
			runtime,
			silent: true,
			api: { collision: { override: true } },
			permissions: { policy: "deny", owner: true }
		});
		for (const [m, at, collision] of adds) {
			const source = forms[m] === "inline" ? inlineModule(m) : forms[m] === "file" ? path.join(dir, m, `${m}.mjs`) : path.join(dir, m);
			await api.slothlet.api.add(at, source, { id: m, ...(collision ? { collision: { mode: collision } } : {}) });
		}
		for (const step of steps) {
			const [verb, target] = step.split(" ");
			// A module that took no path has nothing to reload or remove; the call says so and the flow goes on.
			const call = (made) => made.catch((error) => expect(error.code).toBe("API_PATH_NOT_FOUND"));
			if (verb === "read") await answer("h.shared.box.plain");
			else if (verb === "rm") await call(api.slothlet.api.remove(target));
			else {
				// A reload reads the files as they are now: those of every module it reaches are edited first.
				const reached = adds.filter(([m, at]) => verb === "full" || m === target || at === target).map(([m]) => m);
				for (const m of new Set(reached)) {
					if (forms[m] === "inline") continue;
					versions[m]++;
					files(m);
				}
				if (verb === "full") await api.slothlet.reload();
				else await call(api.slothlet.api.reload(target));
			}
		}

		const got = {};
		for (const name of Object.keys(expected)) got[name] = await token(name);
		expect(got).toEqual(expected);
	});

	it("removing a module that is not standing loads no other module's files", async () => {
		write("base/core/alpha.mjs", 'export const alpha = () => "base";\n');
		for (const m of ["a", "b"]) write(`${m}/shared/box.mjs`, `globalThis.__slothletLoaded?.push("${m}");\nexport const plain = "${m}1";\n`);
		api = await slothlet({
			base: path.join(dir, "base"),
			mode: "lazy",
			runtime,
			silent: true,
			api: { collision: { override: true } }
		});
		await api.slothlet.api.add("h", path.join(dir, "a"), { id: "a" });
		await api.slothlet.api.add("h", path.join(dir, "b"), { id: "b", collision: { mode: "replace" } });
		globalThis.__slothletLoaded = [];
		try {
			await api.slothlet.api.remove("a");
			expect(globalThis.__slothletLoaded).toEqual([]);
		} finally {
			delete globalThis.__slothletLoaded;
		}
		expect(await answer("h.shared.box.plain")).toBe("b1");
	});
});

describe.each([["eager"], ["lazy"]])("the host's removal of one of two merged modules with private members (%s)", (mode) => {
	let api;
	let restoreDebugOutput;

	beforeEach(() => {
		restoreDebugOutput = suppressSlothletDebugOutput();
	});
	afterEach(async () => {
		await api?.shutdown();
		api = null;
		restoreDebugOutput();
	});

	it("remove(path, moduleID) goes through and leaves the other module's members", async () => {
		const dir = path.join(ROOT, `private-members-${mode}-${seq++}`);
		const write = (file, body) => {
			mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
			writeFileSync(path.join(dir, file), body);
		};
		write("base/core/alpha.mjs", 'export const alpha = () => "base";\n');
		for (const m of ["a", "b"]) {
			write(`${m}/shared/box.mjs`, `export const plain = "${m}1";\nexport const _secret = "s-${m}1";\n`);
			write(`${m}/only${m}.mjs`, `export const only${m} = () => "${m}1";\n`);
		}
		api = await slothlet({
			base: path.join(dir, "base"),
			mode,
			silent: true,
			api: { collision: { override: true } },
			permissions: { policy: "deny", owner: true }
		});
		await api.slothlet.api.add("h", path.join(dir, "a"), { id: "a" });
		await api.slothlet.api.add("h", path.join(dir, "b"), { id: "b", collision: { mode: "merge" } });

		expect(await api.slothlet.api.remove("h", "b")).toBe(true);
		expect(Object.keys(api.h).sort()).toEqual(["onlya", "shared"]);
		expect(await (await api.h.shared.box).plain).toBe("a1");
	});
});

describe.each([["eager"], ["lazy"]])("a module removed by path stays off the api after a reload (%s)", (mode) => {
	let api;
	let dir;
	let restoreDebugOutput;

	beforeEach(() => {
		restoreDebugOutput = suppressSlothletDebugOutput();
		dir = path.join(ROOT, `removed-stays-${mode}-${seq++}`);
	});
	afterEach(async () => {
		await api?.shutdown();
		api = null;
		restoreDebugOutput();
	});

	const write = (name, shape, version) => {
		for (const [file, body] of Object.entries(SHAPES[shape](name, version))) {
			const target = path.join(dir, name, file);
			mkdirSync(path.dirname(target), { recursive: true });
			writeFileSync(target, body);
		}
	};

	it.each([
		["a base folder, a callable and the removed module", ["a", "b"], "reload b"],
		["a base folder, a callable and the removed module", ["a", "b"], "reload h"],
		["three modules, the callable in the middle", ["a", "b", "c"], "reload c"],
		["three modules, the callable in the middle", ["a", "b", "c"], "reload h"]
	])("%s: remove(path), then %s", async (title, names, step) => {
		const callable = names.length === 2 ? "a" : "b";
		for (const name of names) write(name, name === callable ? "callable" : "leaf", 1);
		mkdirSync(path.join(dir, "base", "h"), { recursive: true });
		writeFileSync(path.join(dir, "base", "h", "x.mjs"), 'export const x = () => "base";\n');
		api = await slothlet({
			base: path.join(dir, "base"),
			mode,
			silent: true,
			api: { collision: { override: true } },
			permissions: { policy: "deny", owner: true }
		});
		for (const name of names) await api.slothlet.api.add("h", path.join(dir, name), { id: name, collision: { mode: "replace" } });

		const removed = names[names.length - 1];
		await api.slothlet.api.remove("h");
		await api.slothlet.api.reload(step.split(" ")[1]);

		const standing = names[names.length - 2];
		expect(Object.keys(api.h)).not.toContain(`only${removed}`);
		expect(await (await api.h.shared.box).plain).toBe(`${standing}1`);
		expect(resolveWrapper(api.h).____slothlet.handlers.ownership.getCurrentOwner(`h.only${removed}`)).toBeNull();
	});
});

describe.each([["eager"], ["lazy"]])("a root key removal after a reload at the api root (%s)", (mode) => {
	let api;
	let dir;
	let restoreDebugOutput;

	beforeEach(() => {
		restoreDebugOutput = suppressSlothletDebugOutput();
		dir = path.join(ROOT, `kept-node-${mode}-${seq++}`);
	});
	afterEach(async () => {
		await api?.shutdown();
		api = null;
		restoreDebugOutput();
	});

	const write = (file, body) => {
		mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
		writeFileSync(path.join(dir, file), body);
	};
	const start = () => slothlet({ base: path.join(dir, "base"), mode, silent: true, api: { collision: { override: true } } });

	it.each([
		["reload, then replace and remove", false],
		["replace, then reload and remove", true]
	])("a root key a module reloaded comes back with the reloaded content: %s", async (_order, replaced) => {
		write("base/core/alpha.mjs", 'export const alpha = () => "base";\n');
		write("a/h.mjs", 'export const plain = "a1";\n');
		write("b/x.mjs", 'export const x = () => "b";\n');
		api = await start();
		await api.slothlet.api.add("", path.join(dir, "a"), { id: "a" });
		const replace = () => api.slothlet.api.add("h", path.join(dir, "b"), { id: "b", collision: { mode: "replace" } });
		if (replaced) await replace();
		write("a/h.mjs", 'export const plain = "a2";\n');
		await api.slothlet.api.reload("a");
		if (!replaced) await replace();

		await api.slothlet.api.remove("b");
		expect(await (await api.h).plain).toBe("a2");
	});
});
