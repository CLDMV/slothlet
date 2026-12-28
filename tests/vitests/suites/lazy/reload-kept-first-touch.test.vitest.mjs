/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/reload-kept-first-touch.test.vitest.mjs
 *	@Date: 2026-12-23T10:20:00-08:00 (1798050000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T12:04:16-08:00 (1798056256)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A member a reload kept answers every first touch as eager mode's does (#2018): a partial definition
 * as the first touch keeps the value, a descriptor read shows it, a run open on another instance hides nothing, and a
 * host write made while a run is open wins over the kept value. A run opened after the reload reads what was there
 * when it started — the kept value — also for a member the reload kept defined or deleted, in a run in a run, across
 * two host writes, and when its first read comes after the host's write. A partial scope keeps no snapshot, so a
 * module reading through its `self` there sees the host's write made while the scope is open. A member put back to
 * what the module exports is no change: the file's new value wins at the next reload, eager and lazy alike (#1132).
 *
 * Fixture: written at `tmp/reload-kept-first-touch` by the suite, so the data module and the mounted module are the
 * suite's own.
 *
 * @module tests/vitests/suites/lazy/reload-kept-first-touch
 */
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, afterEach, beforeAll, afterAll } from "vitest";
import slothletInstance from "@cldmv/slothlet";

/**
 * Create an instance with `permissions.provenance` pinned off (#597, #682): under vitest this file's code is
 * transformed, so it cannot be verified as the host's own source.
 * @param {object} config - The instance's configuration.
 * @returns {Promise<object>} The api.
 */
const slothlet = (config) =>
	slothletInstance(config?.permissions ? { ...config, permissions: { caller: { provenance: false }, ...config.permissions } } : config);

const ROOT = path.join(process.cwd(), "tmp", "reload-kept-first-touch");
const BASE = path.join(ROOT, "api");

const CONFIGS = [
	{ mode: "eager", runtime: "async", name: "eager async" },
	{ mode: "eager", runtime: "live", name: "eager live" },
	{ mode: "lazy", runtime: "async", name: "lazy async" },
	{ mode: "lazy", runtime: "live", name: "lazy live" }
];

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(path.join(BASE, "math"), { recursive: true });
	// `readFlag` reads through the module's own `self`, for the partial-scope row: inside a scope with isolation
	// "partial" a module's `self` is the instance's own, so it answers what the instance answers now.
	writeFileSync(
		path.join(BASE, "math", "pi.mjs"),
		[
			'import { self } from "@cldmv/slothlet/runtime";',
			"export const pi = 3;",
			"export function readFlag() {",
			"\treturn self.math.flag;",
			"}"
		].join("\n") + "\n"
	);
	// A file module under a folder: `data.counter.count` is a member the module itself exports, which the set-back
	// rows redefine. A folder-file node, so a lazy reload resets it and the put-back is judged on the node that
	// loads again (a file at the api root is always eager, even in lazy mode).
	mkdirSync(path.join(BASE, "data"), { recursive: true });
	writeFileSync(path.join(BASE, "data", "counter.mjs"), "export const pi = 3;\nexport const count = 1;\n");
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

describe.each(CONFIGS)("a kept member answers every first touch — $name", ({ mode, runtime }) => {
	/** The api under test. @type {object} */
	let api;
	/** A second instance, for the run-open-elsewhere row. @type {object} */
	let other;

	afterEach(async () => {
		await other?.slothlet.shutdown();
		other = null;
		if (api?.slothlet.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	/**
	 * Boot, load `math`, plant the kept member, and reload it, so the member is kept and the node has not loaded
	 * again (in lazy mode; in eager mode the node is loaded as always).
	 * @param {string} [key="math"] - The node to plant on and reload.
	 * @returns {Promise<object>} The api.
	 */
	async function kept(key = "math") {
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		await api[key];
		return api;
	}

	it("a partial definition as the first touch keeps the value", async () => {
		await kept();
		api.math.customFlag = "kept";
		await api.slothlet.api.reload("math");
		// The definition is the node's first touch after the reload: nothing has read it yet.
		Object.defineProperty(api.math, "customFlag", { enumerable: false, configurable: true });
		expect(api.math.customFlag).toBe("kept");
	});

	it("a descriptor read is the first touch and shows the kept member", async () => {
		await kept();
		api.math.customFlag = "kept";
		await api.slothlet.api.reload("math");
		const descriptor = Object.getOwnPropertyDescriptor(api.math, "customFlag");
		expect(descriptor?.value).toBe("kept");
		expect(Object.hasOwn(api.math, "customFlag")).toBe(true);
		expect(Object.keys(api.math)).toContain("customFlag");
	});

	it("a run open on another instance hides nothing", async () => {
		await kept();
		api.math.customFlag = "kept";
		await api.slothlet.api.reload("math");
		other = await slothlet({ base: BASE, mode, runtime, silent: true });
		// The run stays open until the row releases it, so the read below provably happens while it is open.
		let releaseRun;
		const runGate = new Promise((resolve) => (releaseRun = resolve));
		const answer = other.slothlet.context.run.self({}, async () => {
			await runGate;
			return "run";
		});
		// The read is the node's first touch, made while the other instance's run is open.
		expect(api.math.customFlag).toBe("kept");
		releaseRun();
		expect(await answer).toBe("run");
	});

	it("a host write made while a run is open wins over the kept value (#2265)", async () => {
		await kept();
		api.math.flag = "kept";
		await api.slothlet.api.reload("math");
		let releaseRun;
		const runGate = new Promise((resolve) => (releaseRun = resolve));
		const answer = api.slothlet.context.run.self({}, async (v) => {
			await runGate;
			return v.math.flag;
		});
		api.math.flag = "host";
		releaseRun();
		// The run reads what was there when it started; the host's write wins on the instance.
		expect(await answer).toBe("kept");
		expect(api.math.flag).toBe("host");
	});

	it("a run opened after the reload reads the kept value of a member the host defined", async () => {
		await kept();
		api.math.added = "kept";
		await api.slothlet.api.reload("math");
		let releaseRun;
		const runGate = new Promise((resolve) => (releaseRun = resolve));
		const answer = api.slothlet.context.run.self({}, async (v) => {
			await runGate;
			return v.math.added;
		});
		api.math.added = "host";
		releaseRun();
		expect(await answer).toBe("kept");
		expect(api.math.added).toBe("host");
	});

	it("a run opened after the reload reads a kept deletion as gone, and the host's write after it lands", async () => {
		await kept();
		delete api.math.flag;
		await api.slothlet.api.reload("math");
		let releaseRun;
		const runGate = new Promise((resolve) => (releaseRun = resolve));
		const answer = api.slothlet.context.run.self({}, async (v) => {
			await runGate;
			return [v.math.flag, "flag" in v.math];
		});
		api.math.flag = "host";
		releaseRun();
		expect(await answer).toEqual([undefined, false]);
		expect("flag" in api.math).toBe(true);
		expect(api.math.flag).toBe("host");
	});

	it("a run in a run reads the kept value", async () => {
		await kept();
		api.math.flag = "kept";
		await api.slothlet.api.reload("math");
		let releaseInner;
		const innerGate = new Promise((resolve) => (releaseInner = resolve));
		const answer = api.slothlet.context.run.self({}, async (v) => {
			const inner = api.slothlet.context.run.self({}, async () => {
				await innerGate;
				return v.math.flag;
			});
			api.math.flag = "host";
			releaseInner();
			return [await inner, api.math.flag];
		});
		expect(await answer).toEqual(["kept", "host"]);
	});

	it("two host writes during the run leave the run at the kept value", async () => {
		await kept();
		api.math.flag = "kept";
		await api.slothlet.api.reload("math");
		let releaseRun;
		const runGate = new Promise((resolve) => (releaseRun = resolve));
		const answer = api.slothlet.context.run.self({}, async (v) => {
			const first = v.math.flag;
			await runGate;
			const second = v.math.flag;
			return [first, second];
		});
		api.math.flag = "host1";
		api.math.flag = "host2";
		releaseRun();
		expect(await answer).toEqual(["kept", "kept"]);
		expect(api.math.flag).toBe("host2");
	});

	it("a host write before the run's first read leaves the run at the kept value", async () => {
		await kept();
		api.math.flag = "kept";
		await api.slothlet.api.reload("math");
		let releaseRun;
		const runGate = new Promise((resolve) => (releaseRun = resolve));
		const answer = api.slothlet.context.run.self({}, async (v) => {
			await runGate;
			return v.math.flag;
		});
		api.math.flag = "host";
		releaseRun();
		expect(await answer).toBe("kept");
	});

	it("a host write after the run's first read leaves the run at the kept value", async () => {
		await kept();
		api.math.flag = "kept";
		await api.slothlet.api.reload("math");
		// The run reports its first read, so the row writes only after it: no clock, the row orders it.
		let releaseRun, readDone;
		const runGate = new Promise((resolve) => (releaseRun = resolve));
		const readGate = new Promise((resolve) => (readDone = resolve));
		const answer = api.slothlet.context.run.self({}, async (v) => {
			const first = v.math.flag;
			readDone();
			await runGate;
			return [first, v.math.flag];
		});
		await readGate;
		api.math.flag = "host";
		releaseRun();
		expect(await answer).toEqual(["kept", "kept"]);
	});

	it("a partial scope's self reads the host's write made while it is open", async () => {
		await kept();
		api.math.flag = "kept";
		await api.slothlet.api.reload("math");
		let releaseScope;
		const scopeGate = new Promise((resolve) => (releaseScope = resolve));
		// A partial run keeps no snapshot: its `self` is the instance's own, so a module reading through it sees
		// what the host writes while the scope is open (docs/CONTEXT-PROPAGATION.md, Partial Isolation).
		const answer = api.slothlet.context.scope({
			context: {},
			isolation: "partial",
			fn: async () => {
				await scopeGate;
				return api.math.pi.readFlag();
			}
		});
		api.math.flag = "host";
		releaseScope();
		expect(await answer).toBe("host");
	});
});

describe.each(CONFIGS)("a member put back to the module's own is no change — $name", ({ mode, runtime }) => {
	/** The api under test. @type {object} */
	let api;

	afterEach(async () => {
		if (api?.slothlet.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	/**
	 * Boot on the file module, redefine `count`, reload, and put it back to the module's own.
	 * @param {("define"|"assign")} how - How the redefinition and the put-back are made.
	 * @returns {Promise<object>} The api, with `count` back at the module's own and the file still exporting 1.
	 */
	async function setBack(how) {
		// The rows before this one leave the file at their own value; every set-back starts from the file's own 1,
		// so the put-back is a put-back whatever ran before it.
		writeFileSync(path.join(BASE, "data", "counter.mjs"), "export const pi = 3;\nexport const count = 1;\n");
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		await api.data.counter;
		if (how === "define") Object.defineProperty(api.data.counter, "count", { value: 99, configurable: true });
		else api.data.counter.count = 99;
		await api.slothlet.api.reload("data.counter");
		if (how === "define") Object.defineProperty(api.data.counter, "count", { value: 1, configurable: true });
		else api.data.counter.count = 1;
		// A lazy node that has not loaded again answers a member read with its stand-in: awaited, it answers as
		// eager mode does (see docs/RELOAD.md).
		await api.data.counter;
		return api;
	}

	it("a redefinition put back with defineProperty lets the file's new value win (#1132)", async () => {
		await setBack("define");
		writeFileSync(path.join(BASE, "data", "counter.mjs"), "export const pi = 3;\nexport const count = 2;\n");
		await api.slothlet.api.reload("data.counter");
		await api.data.counter;
		expect(api.data.counter.count).toBe(2);
	});

	it("a redefinition put back with an assignment lets the file's new value win (#1132)", async () => {
		await setBack("assign");
		writeFileSync(path.join(BASE, "data", "counter.mjs"), "export const pi = 3;\nexport const count = 2;\n");
		await api.slothlet.api.reload("data.counter");
		await api.data.counter;
		expect(api.data.counter.count).toBe(2);
	});

	it("a redefinition kept stands over the file's member, also eager", async () => {
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		await api.data.counter;
		api.data.counter.count = 99;
		writeFileSync(path.join(BASE, "data", "counter.mjs"), "export const pi = 3;\nexport const count = 2;\n");
		await api.slothlet.api.reload("data.counter");
		await api.data.counter;
		expect(api.data.counter.count).toBe(99);
	});
});
