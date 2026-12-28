/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/run-kept-view-module-code.test.vitest.mjs
 *	@Date: 2026-12-27T23:38:24-08:00 (1798443504)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T23:40:43-08:00 (1798443643)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A view the host keeps from its run gives a module's code nothing its own rules don't: a function a
 * module handed out, called by the host with the kept view while the run still has work pending, reads, calls and
 * writes as that module, in both runtimes. The host's own use of the view, and an allowed module's, are not refused.
 */
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "run-kept-view-module-code");
const DENIED = "PERMISSION_DENIED";

const handing = [
	'import { hwrite } from "../shared/h.mjs";',
	"const call = (view) => view.data.peek();",
	"const read = (view) => view.data.box.n;",
	"const write = (view) => { view.data.box.n = 6; return 6; };",
	"const then = (view) => Promise.resolve().then(view.data.peek);",
	"const step = (it) => it.next().value;",
	"export function outs() { return { d: { call, read, write, hwrite, then, step } }; }",
	""
].join("\n");

const FILES = {
	"api/math.mjs": "export function add(a, b) { return a + b; }\n",
	"data/data.mjs": "export const box = { n: 5 };\nexport function peek() { return 5; }\n",
	"free/free.mjs": [
		'import { self } from "@cldmv/slothlet/runtime";',
		"export const val = { n: 5 };",
		"export function* gen() { yield self.data.box.n; yield self.data.peek(); }",
		""
	].join("\n"),
	// A helper file two modules import: the frames do not say which of them it writes for.
	"shared/h.mjs": "export const hwrite = (view) => { view.free.val.n = 6; return 6; };\n",
	// A CommonJS helper two modules import, which the host also requires itself.
	"shared/h.cjs": [
		"exports.call = (view) => view.data.peek();",
		"exports.read = (view) => view.data.box.n;",
		"exports.write = (view) => { view.data.box.n = 6; return 6; };",
		""
	].join("\n"),
	"hc/hc.mjs": 'import helper from "../shared/h.cjs";\nexport const use = () => helper;\n',
	"hd/hd.mjs": 'import helper from "../shared/h.cjs";\nexport const use = () => helper;\n',
	"ga/ga.mjs": handing,
	"gb/gb.mjs": handing
};

const COMBOS = ["live", "async"].flatMap((runtime) =>
	["eager", "lazy"].flatMap((mode) => ["precise", "fast"].map((attribution) => [runtime, mode, attribution]))
);

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	for (const [file, text] of Object.entries(FILES)) {
		mkdirSync(path.dirname(path.join(ROOT, file)), { recursive: true });
		writeFileSync(path.join(ROOT, file), text);
	}
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

describe.each(COMBOS)("a module's code using a view the host kept: %s runtime, %s mode, %s attribution", (runtime, mode, attribution) => {
	let api = null;
	let kept = null;

	beforeEach(async () => {
		api = await slothlet({
			base: path.join(ROOT, "api"),
			runtime,
			mode,
			silent: true,
			permissions: {
				mode: "on",
				policy: "allow",
				caller: { attribution },
				rules: [
					{ caller: "ga.**", target: "data.**:full", effect: "deny" },
					{ caller: "gb.**", target: "data.**:write", effect: "allow" }
				]
			}
		});
		for (const name of ["data", "free", "ga", "gb"]) await api.slothlet.api.add(name, path.join(ROOT, name));
		await api.data.box;
		await api.free.val;
		await api.slothlet.context.run.self({}, async (view) => {
			kept = view;
			await view.data.box;
			await view.free.val;
			setTimeout(() => {}, 200);
		});
	});

	afterEach(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	it.each(["call", "read"])("a denied module's %s is refused", async (name) => {
		const { d } = await api.ga.outs();
		await expect((async () => d[name](kept))()).rejects.toMatchObject({ code: DENIED });
	});

	it.each(["call", "read"])("an allowed module's %s answers", async (name) => {
		const { d } = await api.gb.outs();
		expect(await d[name](kept)).toBe(5);
	});

	it("the host's own call, read and write are not refused", async () => {
		expect(await kept.data.peek()).toBe(5);
		expect(kept.data.box.n).toBe(5);
		kept.data.box.n = 7;
		expect(kept.data.box.n).toBe(7);
	});

	it("a denied module's write is refused", async () => {
		const { d } = await api.ga.outs();
		await expect((async () => d.write(kept))()).rejects.toMatchObject({ code: DENIED });
		expect(api.data.box.n).toBe(5);
	});

	it.each(["ga", "gb"])("a helper file two modules import writes, handed out by %s", async (name) => {
		const { d } = await api[name].outs();
		expect(await d.hwrite(kept)).toBe(6);
		expect(kept.free.val.n).toBe(6);
	});

	it.each(["ga", "gb"])("a function %s only reads and hands on is run by the host's code", async (name) => {
		const { d } = await api[name].outs();
		expect(await d.then(kept)).toBe(5);
	});

	it("a denied module stepping a generator leaves the host's and an allowed module's steps as they were", async () => {
		const { d: denied } = await api.ga.outs();
		const { d: allowed } = await api.gb.outs();
		try {
			await denied.step(await kept.free.gen());
		} catch (error) {
			expect(error.code).toBe(DENIED);
		}
		const it = await kept.free.gen();
		expect([await allowed.step(it), await allowed.step(it)]).toEqual([5, 5]);
		const values = [];
		for (const value of await kept.free.gen()) values.push(value);
		expect(values).toEqual([5, 5]);
	});
});

const INSTANCE_COMBOS = ["live", "async"].flatMap((runtime) =>
	["eager", "lazy"].flatMap((mode) => [1, 2].map((count) => [runtime, mode, count]))
);

describe.each(INSTANCE_COMBOS)(
	"code nothing places in a module, using a view the host kept: %s runtime, %s mode, %i instance(s)",
	(runtime, mode, count) => {
		let instances = [];
		let api = null;
		let kept = null;

		/**
		 * Boot the instances over the same folders, and keep a view from a run of the first.
		 * @param {Array<object>} rules - The rules of each instance.
		 * @returns {Promise<object>} The helper, as the host requires it itself.
		 */
		async function boot(rules) {
			for (let index = 0; index < count; index++) {
				const instance = await slothlet({
					base: path.join(ROOT, "api"),
					runtime,
					mode,
					silent: true,
					permissions: { mode: "on", policy: "allow", rules }
				});
				instances.push(instance);
				for (const name of ["data", "ga", "hc", "hd"]) await instance.slothlet.api.add(name, path.join(ROOT, name));
			}
			api = instances[0];
			await api.data.box;
			await api.slothlet.context.run.self({}, async (view) => {
				kept = view;
				await view.data.box;
				setTimeout(() => {}, 200);
			});
			return createRequire(import.meta.url)(path.join(ROOT, "shared", "h.cjs"));
		}

		afterEach(async () => {
			for (const instance of instances) await instance.slothlet.shutdown();
			instances = [];
			api = null;
		});

		// The live runtime refuses such a helper every use of the view, with no rule at all (#2598), so it has no rows here.
		if (runtime === "async") {
			it("with no rule, a helper the host requires itself calls", async () => {
				const helper = await boot([]);
				expect(await helper.call(kept)).toBe(5);
			});

			it("with no rule, a helper the host requires itself reads", async () => {
				const helper = await boot([]);
				expect(await helper.read(kept)).toBe(5);
			});

			it("with no rule, a helper the host requires itself writes", async () => {
				const helper = await boot([]);
				expect(await helper.write(kept)).toBe(6);
				expect(kept.data.box.n).toBe(6);
			});
		}

		it("a module a rule names is still refused", async () => {
			await boot([{ caller: "ga.**", target: "data.**:full", effect: "deny" }]);
			const { d } = await api.ga.outs();
			await expect((async () => d.call(kept))()).rejects.toMatchObject({ code: DENIED });
			await expect((async () => d.read(kept))()).rejects.toMatchObject({ code: DENIED });
			await expect((async () => d.write(kept))()).rejects.toMatchObject({ code: DENIED });
		});
	}
);
