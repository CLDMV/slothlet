/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/reload-kept-on-value.test.vitest.mjs
 *	@Date: 2026-12-28T00:53:51-08:00 (1798448031)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-28T01:20:29-08:00 (1798449629)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What the host wrote before and after a reload is what a lazy node answers once it has loaded (#1937):
 * also where the value behind the node answers its own reads (a class instance, an array, an emitter), where the
 * write changed the file's own array or removed and rewrote a member, where a run was open before the write, and where
 * a full reload follows a write on a node that has not loaded (#2400, #2399).
 *
 * Fixture: written under `tmp/reload-kept-on-value`, one folder per row, so a row can change its own files.
 *
 * @module tests/vitests/suites/lazy/reload-kept-on-value
 */
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, afterEach, afterAll, vi } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "reload-kept-on-value");
let fixtures = 0;

const MATH =
	'export const x = 1;\nexport const label = "math";\nexport const count = 1;\nexport const list = [1, 2, 3];\nexport const add = (a, b) => a + b;\n';
const FILES = {
	"math/math.mjs": MATH,
	"arr/arr.mjs": "const data = [1, 2, 3];\nexport default data;\n",
	"cls/cls.mjs":
		'class C {\n\tconstructor() {\n\t\tthis.n = 1;\n\t}\n\tm() {\n\t\treturn this.n;\n\t}\n\tset thr(value) {\n\t\tthrow new Error("refused");\n\t}\n}\nexport default new C();\n',
	"emt/emt.mjs": 'import { EventEmitter } from "node:events";\nexport default new EventEmitter();\n'
};

/** The reload shapes: by path, through `.`, and the whole instance. */
const RELOADS = {
	path: (api, name) => api.slothlet.api.reload(name),
	dot: (api) => api.slothlet.api.reload("."),
	full: (api) => api.slothlet.reload()
};

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

/** The instances and fixtures of the row that is running. */
let api;
let base;

afterEach(async () => {
	await api?.slothlet.shutdown();
	api = null;
});

/**
 * Write a fresh fixture and boot an instance on it.
 * @param {object} config - `mode`, `runtime` and any further instance option.
 * @returns {Promise<object>} The api.
 */
async function boot(config) {
	base = path.join(ROOT, `f${process.pid}-${++fixtures}`);
	for (const [file, source] of Object.entries(FILES)) {
		mkdirSync(path.dirname(path.join(base, file)), { recursive: true });
		writeFileSync(path.join(base, file), source);
	}
	api = await slothlet({ base, silent: true, ...config });
	return api;
}

const plain = (key, value) => ({ value, writable: true, enumerable: true, configurable: true, ...key });
const RUNTIMES = ["async", "live"];
const MODES = ["eager", "lazy"].flatMap((mode) => RUNTIMES.map((runtime) => ({ mode, runtime })));

describe.each(RUNTIMES)("the value behind a lazy node keeps the host's writes across a reload — %s", (runtime) => {
	describe.each(
		["m", "n", "n1"]
			.map((key) => ["cls", key])
			.concat([
				["arr", "n1"],
				["emt", "n1"]
			])
	)("%s.%s", (name, key) => {
		it.each(
			Object.keys(RELOADS).flatMap((how) => [
				[how, "loaded"],
				[how, "unloaded"]
			])
		)("a write after a %s reload wins, first write on the %s node", async (how, state) => {
			await boot({ mode: "lazy", runtime });
			if (state === "loaded") await api[name];
			api[name][key] = "a";
			await RELOADS[how](api, name);
			api[name][key] = "b";
			await api[name];
			expect(api[name][key]).toBe("b");
			if (key === "n" && name === "cls") expect(api.cls.m(), "the file's method reads the field").toBe("b");
		});
	});

	it("an array's length written again after the reload stands", async () => {
		await boot({ mode: "lazy", runtime });
		await api.arr;
		api.arr.length = 1;
		await api.slothlet.api.reload("arr");
		api.arr.length = 2;
		await api.arr;
		expect([api.arr.length, api.arr[0], api.arr[1]]).toEqual([2, 1, 2]);
	});

	it("a kept accessor on an array element takes later writes", async () => {
		await boot({ mode: "lazy", runtime });
		await api.arr;
		let held = "a";
		Object.defineProperty(api.arr, "0", {
			get: () => held,
			set: (value) => {
				held = value;
			},
			configurable: true,
			enumerable: true
		});
		await api.slothlet.api.reload("arr");
		api.arr[0] = "b";
		await api.arr;
		api.arr[0] = "c";
		expect(api.arr[0]).toBe("c");
	});

	it("the descriptor before the load shows the later write", async () => {
		await boot({ mode: "lazy", runtime });
		await api.cls;
		api.cls.n1 = "a";
		await api.slothlet.api.reload("cls");
		api.cls.n1 = "b";
		expect(Object.getOwnPropertyDescriptor(api.cls, "n1").value).toBe("b");
	});

	it("a definition on a loaded instance after a reload replaces the one made before it", async () => {
		await boot({ mode: "lazy", runtime });
		await api.cls;
		Object.defineProperty(api.cls, "n1", plain({}, "a"));
		await api.slothlet.api.reload("cls");
		await api.cls;
		Object.defineProperty(api.cls, "n1", plain({}, "b"));
		expect(api.cls.n1).toBe("b");
	});

	it("a setter that throws at the load leaves the load to succeed, with one warning", async () => {
		const lines = [];
		const spy = vi.spyOn(console, "warn").mockImplementation((...args) => lines.push(args.map(String).join(" ")));
		try {
			await boot({ mode: "lazy", runtime, silent: false });
			await api.cls;
			api.cls.n1 = "k";
			await api.slothlet.api.reload("cls");
			api.cls.thr = "b";
			await api.cls;
			expect(api.cls.n, "the file's member after the load").toBe(1);
			expect(lines.filter((line) => line.includes("WARNING_LAZY_WRITE_REFUSED"))).toHaveLength(1);
		} finally {
			spy.mockRestore();
		}
	});

	it("a write on an unloaded node survives a full reload (#2400)", async () => {
		await boot({ mode: "lazy", runtime });
		api.math.n1 = "h";
		await api.slothlet.reload();
		await api.math;
		expect(api.math.n1).toBe("h");
	});

	it("a write repeated around a reload by path survives a full reload", async () => {
		await boot({ mode: "lazy", runtime });
		api.math.n1 = 5;
		await api.math;
		await api.slothlet.api.reload("math");
		api.math.n1 = 5;
		await api.slothlet.reload();
		await api.math;
		expect(api.math.n1).toBe(5);
	});

	it("an array's first element and length written as the very first access stand after the load (#2399)", async () => {
		await boot({ mode: "lazy", runtime });
		api.arr[0] = "h";
		api.arr.length = 2;
		await api.arr;
		expect([api.arr[0], api.arr.length]).toEqual(["h", 2]);
	});

	it.each([
		["cls", "n"],
		["cls", "n1"],
		["arr", "0"]
	])("a write to %s.%s as the very first access stands after the load (#2399)", async (name, key) => {
		await boot({ mode: "lazy", runtime });
		api[name][key] = "h";
		await api[name];
		expect(api[name][key]).toBe("h");
	});

	it.each([
		["cls", "m"],
		["arr", "n1"],
		["math", "label"]
	])("the host's last write to %s.%s stands after two reloads with a run open", async (name, key) => {
		await boot({ mode: "lazy", runtime });
		await api[name];
		api[name][key] = "a";
		await api.slothlet.api.reload(".");
		let release;
		const gate = new Promise((resolve) => (release = resolve));
		const run = api.slothlet.context.run.self({}, async (view) => {
			await gate;
			await view[name];
		});
		api[name][key] = "b";
		await api.slothlet.api.reload(".");
		api[name][key] = "c";
		release();
		await run;
		await api[name];
		expect(api[name][key]).toBe("c");
	});
});

describe.each(MODES)("what a reload keeps reads as eager mode's does — $mode $runtime", ({ mode, runtime }) => {
	/** Load `math`, change it, reload, and answer the loaded node. */
	async function changed(change, rewrite) {
		await boot({ mode, runtime });
		await api.math;
		change(api.math);
		if (rewrite) writeFileSync(path.join(base, "math", "math.mjs"), rewrite);
		await api.slothlet.api.reload("math");
		await api.math;
		return api.math;
	}
	const REWRITE = MATH.replace("x = 1", "x = 2");

	it("keeps a push onto the file's own array", async () => {
		const math = await changed((node) => node.list.push("h"));
		expect(Array.from(math.list)).toEqual([1, 2, 3, "h"]);
	});

	it("keeps a pop from the file's own array", async () => {
		const math = await changed((node) => node.list.pop());
		expect(Array.from(math.list)).toEqual([1, 2]);
	});

	it("keeps a member deleted and written as null", async () => {
		const math = await changed((node) => {
			delete node.x;
			node.x = null;
		});
		expect(math.x).toBe(null);
	});

	it("keeps a member deleted and written back when the file's value changes", async () => {
		const math = await changed((node) => {
			delete node.x;
			node.x = 1;
		}, REWRITE);
		expect(math.x).toBe(1);
	});

	it("answers a written position and length before the load", async () => {
		await boot({ mode, runtime });
		await api.math;
		api.math[0] = "k";
		api.math.length = "L";
		await api.slothlet.api.reload("math");
		expect([api.math[0], 0 in api.math, api.math.length]).toEqual(["k", true, "L"]);
	});

	it("lists a kept hidden definition after the file's members", async () => {
		const math = await changed((node) => Object.defineProperty(node, "hid", { value: 1, configurable: true }));
		const keys = Reflect.ownKeys(math).filter((key) => typeof key === "string");
		expect(keys).toContain("hid");
		expect(keys.indexOf("hid")).toBeGreaterThan(keys.indexOf("x"));
		expect(keys.indexOf("hid")).toBeGreaterThan(keys.indexOf("list"));
	});

	describe.each(["run", "nested run"])("a %s opened before the host's change", (depth) => {
		it.each([
			["sets a new member", (math) => (math.n1 = "host"), (math) => expect(math.n1).toBe("host")],
			["defines a new member", (math) => Object.defineProperty(math, "n1", plain({}, "host")), (math) => expect(math.n1).toBe("host")],
			["deletes a member", (math) => delete math.label, (math) => expect(math.label).toBe(undefined)]
		])("keeps what it started with when the host %s", async (_what, change, hostAnswers) => {
			await boot({ mode, runtime });
			await api.math;
			api.math.flag = "kept";
			await api.slothlet.reload();
			let release;
			const gate = new Promise((resolve) => (release = resolve));
			const body = async (view) => {
				await gate;
				const sum = await view.math.add(2, 3);
				await view.math;
				return [sum, view.math.count, view.math.label, view.math.flag];
			};
			const run =
				depth === "run"
					? api.slothlet.context.run.self({}, body)
					: api.slothlet.context.run.self({}, () => api.slothlet.context.run.self({}, body));
			change(api.math);
			release();
			expect(await run).toEqual([5, 1, "math", "kept"]);
			await api.math;
			hostAnswers(api.math);
		});
	});
});
