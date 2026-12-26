/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lifecycle/no-load-after-shutdown.test.vitest.mjs
 *	@Date: 2026-12-23T10:30:00-08:00 (1798050600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T19:24:32-08:00 (1798082672)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An instance that has shut down starts no load, so no file runs once `shutdown()` has resolved (#2351).
 *
 * @description
 * A file that was loading when `shutdown()` was called is waited for (see shutdown-waits-superseded-loads). A load that
 * would start later is a different case: the instance is gone, so its file must not import and run its top level. `restart()`
 * and a `reload()` of a shut-down instance bring loading back, and a second instance on the same folder is unaffected.
 *
 * Each fixture file pushes its own name onto `globalThis.__ran2351` as its first line. A row swaps in a fresh list once
 * the instance has ended and reads it after the operation under test, so what ran after the end is the list's content.
 * @module tests/vitests/suites/lifecycle/no-load-after-shutdown
 */

import path from "node:path";
import { Worker } from "node:worker_threads";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "no-load-after-shutdown");
const BASE = path.join(ROOT, "api");
const EXTRA = path.join(ROOT, "extra");
const VERSIONS = path.join(ROOT, "versions");
const HELD = path.join(ROOT, "held");

const RAN = "globalThis.__ran2351?.push";

// Awaits unloaded nodes through a run's view after the end, in a thread of its own: where the await never settles it spins
// and fills the heap, and the thread is stopped instead of the test process.
const WORKER = [
	'import { workerData, parentPort } from "node:worker_threads";',
	'import slothlet from "@cldmv/slothlet";',
	"const { base, permissions } = workerData;",
	'const api = await slothlet({ base, mode: "lazy", runtime: "async", silent: true, ...(permissions ? { permissions } : {}) });',
	"await api.c.noop();",
	"let open;",
	"const gate = new Promise((resolve) => (open = resolve));",
	"const run = api.slothlet.context.run.self({}, async (view) => {",
	"\tawait gate;",
	"\tconst settle = (read) => Promise.resolve().then(read).then((node) => typeof node, (error) => error.code);",
	"\treturn {",
	"\t\tfolder: await settle(() => view.ns),",
	"\t\tother: await settle(() => view.tgt),",
	"\t\tcallable: await settle(() => view.cf),",
	"\t\tmember: await settle(() => view.ns.m)",
	"\t};",
	"});",
	"await api.slothlet.shutdown();",
	"open();",
	"parentPort.postMessage(await run);"
].join("\n");

const FILES = {
	[path.join(ROOT, "view-worker.mjs")]: WORKER + "\n",
	[path.join(BASE, "ns", "m.mjs")]: `${RAN}("m");\nexport function value() {\n\treturn 2;\n}\n`,
	[path.join(BASE, "tgt", "t.mjs")]: `${RAN}("t");\nexport function value() {\n\treturn 3;\n}\n`,
	[path.join(BASE, "c", "c.mjs")]: [
		'import { self } from "@cldmv/slothlet/runtime";',
		`${RAN}("c");`,
		"export function noop() {",
		"\treturn 1;",
		"}",
		"export async function late(gate) {",
		"\tawait gate;",
		"\treturn self.tgt.t.value();",
		"}"
	].join("\n"),
	[path.join(BASE, "cf", "cf.mjs")]: `${RAN}("cf");\nexport default function cf() {\n\treturn "cf";\n}\n`,
	[path.join(HELD, "h.mjs")]:
		[
			"const hold = globalThis.__h2351?.take() ?? null;",
			"if (hold !== null) {",
			"\tawait hold.gate;",
			'\thold.ran("file ran");',
			"}",
			"export function value() {",
			"\treturn 6;",
			"}"
		].join("\n") + "\n",
	[path.join(EXTRA, "e.mjs")]: `${RAN}("e");\nexport function value() {\n\treturn 4;\n}\n`,
	[path.join(VERSIONS, "v1", "sub", "f.mjs")]: `${RAN}("v1");\nexport function value() {\n\treturn "v1";\n}\n`,
	[path.join(VERSIONS, "v2", "sub", "f.mjs")]: `${RAN}("v2");\nexport function value() {\n\treturn "v2";\n}\n`
};

/** Let every timer, immediate and file read a late load would need get its turns: the loop yields to the event loop. */
async function turns() {
	for (let ofIndex = 0; ofIndex < 100; ofIndex++) await new Promise((resolve) => setImmediate(resolve));
}

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	for (const [file, source] of Object.entries(FILES)) {
		mkdirSync(path.dirname(file), { recursive: true });
		writeFileSync(file, source);
	}
});

afterAll(() => {
	delete globalThis.__ran2351;
	delete globalThis.__h2351;
	rmSync(ROOT, { recursive: true, force: true });
});

const runtimes = ["async", "live"];
const attributions = [undefined, "precise", "fast"];

const configs = (mode) =>
	runtimes.flatMap((runtime) =>
		attributions.map((attribution) => ({
			mode,
			runtime,
			permissions: attribution ? { mode: "on", caller: { attribution } } : undefined,
			name: `${mode} / ${runtime} / ${attribution ?? "permissions off"}`
		}))
	);

describe.each([...configs("lazy"), ...configs("eager")])("no load after shutdown() > $name", ({ mode, runtime, permissions }) => {
	const lazy = mode === "lazy";
	const instances = [];

	/**
	 * A new instance of the fixture folder, kept so the row's end can shut it down.
	 * @param {object} [extra={}] - More options.
	 * @returns {Promise<object>} The api.
	 */
	async function make(extra = {}) {
		// Every import the instance starts is noted in the ran list, so a row sees a load that began even when its file has not run yet.
		const loader = {
			...extra.loader,
			import: (url) => {
				globalThis.__ran2351?.push(`import ${String(url).split("?")[0].split("/").pop()}`);
				return import(url);
			}
		};
		const api = await slothlet({ base: BASE, mode, runtime, silent: true, ...(permissions ? { permissions } : {}), ...extra, loader });
		instances.push(api);
		return api;
	}

	/**
	 * The ran list a row reads, swapped in as the instance ends so only later runs are in it.
	 * @returns {string[]} The new list.
	 */
	function fresh() {
		globalThis.__ran2351 = [];
		return globalThis.__ran2351;
	}

	afterEach(async () => {
		// An ended instance's api no longer carries `slothlet`; one a row brought back still does.
		while (instances.length > 0)
			await instances
				.pop()
				.slothlet?.shutdown()
				.catch(() => {});
		delete globalThis.__ran2351;
		delete globalThis.__h2351;
	});

	/**
	 * An instance that has shut down, with the module `c` loaded first.
	 * @returns {Promise<{api: object, ran: string[]}>} The ended api and its list.
	 */
	async function ended() {
		const api = await make();
		await api.c.noop();
		await api.slothlet.shutdown();
		return { api, ran: fresh() };
	}

	it.runIf(lazy)("a call is rejected with INSTANCE_SHUT_DOWN and its file does not run", async () => {
		const { api, ran } = await ended();
		await expect(Promise.resolve().then(() => api.ns.m.value())).rejects.toMatchObject({ code: "INSTANCE_SHUT_DOWN" });
		await turns();
		expect(ran).toEqual([]);
	});

	it.runIf(lazy)("listing a folder answers as it did and its file does not run", async () => {
		const { api, ran } = await ended();
		expect(Object.keys(api.ns)).toEqual([]);
		expect("m" in api.ns).toBe(false);
		await turns();
		expect(ran).toEqual([]);
	});

	it.runIf(lazy)("awaiting a folder is rejected with INSTANCE_SHUT_DOWN and its file does not run", async () => {
		const { api, ran } = await ended();
		await expect(Promise.resolve(api.ns)).rejects.toMatchObject({ code: "INSTANCE_SHUT_DOWN" });
		await turns();
		expect(ran).toEqual([]);
	});

	it.runIf(lazy)("a reference held to a folder lists and calls as before, and no file runs", async () => {
		const api = await make();
		await api.c.noop();
		const held = api.tgt;
		await api.slothlet.shutdown();
		const ran = fresh();
		expect(Object.keys(held)).toEqual([]);
		await expect(Promise.resolve().then(() => held.t.value())).rejects.toMatchObject({ code: "INSTANCE_SHUT_DOWN" });
		await turns();
		expect(ran).toEqual([]);
	});

	it.runIf(lazy)(
		"a module's call that reaches a folder through self once the shutdown has begun loads it first or not at all",
		async () => {
			const api = await make();
			await api.c.noop();
			let open;
			const gate = new Promise((resolve) => (open = resolve));
			// The shutdown's own event opens the gate: the module's read of `self.tgt` comes after the shutdown has begun.
			api.slothlet.lifecycle.on("shutdown", () => open());
			const call = api.c.late(gate).catch(() => {});
			await api.slothlet.shutdown();
			const ran = fresh();
			await call;
			await turns();
			expect(ran).toEqual([]);
		}
	);

	it.runIf(lazy)("destroy() ends loading as shutdown() does", async () => {
		const api = await make();
		await api.c.noop();
		const held = api.tgt;
		await api.destroy();
		const ran = fresh();
		await expect(Promise.resolve().then(() => held.t.value())).rejects.toMatchObject({ code: "INSTANCE_SHUT_DOWN" });
		await turns();
		expect(ran).toEqual([]);
	});

	/**
	 * What an add or reload that was under way when the instance ended answers: it either finished before the end, or it is
	 * refused under its own name. Either way no file runs once the shutdown has resolved.
	 * @param {Promise<*>} operation - The call.
	 * @param {string[]} name - The call's name in an error.
	 * @returns {Promise<void>}
	 */
	async function refusedOrDone(operation, name) {
		const outcome = await operation.then(
			() => null,
			(error) => error
		);
		if (outcome !== null) {
			expect(outcome.code).toBe("INSTANCE_SHUT_DOWN");
			expect(outcome.details.operation).toEqual(name);
		}
	}

	it("a folder added while shutdown() runs does not load its file", async () => {
		const api = await make();
		await api.c.noop();
		const added = api.slothlet.api.add("extra", EXTRA);
		await api.slothlet.shutdown();
		const ran = fresh();
		await refusedOrDone(added, ["slothlet", "api", "add"]);
		await turns();
		expect(ran).toEqual([]);
	});

	it.runIf(!lazy)("an eager reload(path) under way while shutdown() runs does not load its file", async () => {
		const api = await make();
		await api.ns.m.value();
		const reloading = api.slothlet.api.reload("ns.m");
		await api.slothlet.shutdown();
		const ran = fresh();
		await refusedOrDone(reloading, ["slothlet", "api", "reload"]);
		await turns();
		expect(ran).toEqual([]);
	});

	it.runIf(lazy)("a lazy reload(path) under way while shutdown() runs does not load its file", async () => {
		const api = await make();
		await api.ns.m.value();
		const reloading = api.slothlet.api.reload("ns.m");
		await api.slothlet.shutdown();
		const ran = fresh();
		await expect(reloading).resolves.toBeUndefined();
		await turns();
		expect(ran).toEqual([]);
	});

	it("an add() or reload() nobody awaits ends nothing when shutdown() refuses its load", async () => {
		const api = await make();
		await api.c.noop();
		const unhandled = [];
		const note = (reason) => unhandled.push(reason);
		process.on("unhandledRejection", note);
		try {
			api.slothlet.api.add("extra", EXTRA);
			api.slothlet.api.reload("ns.m");
			await api.slothlet.shutdown();
			await turns();
		} finally {
			process.off("unhandledRejection", note);
		}
		expect(unhandled).toEqual([]);
	});

	/**
	 * Suspend the next import of the held fixture file on its first line.
	 * @returns {{release: function(): void, started: Promise<void>, ran: Promise<void>, order: string[]}} The hold.
	 */
	function hold() {
		const order = [];
		let release;
		let ended;
		let begun;
		const started = new Promise((resolve) => (begun = resolve));
		const gate = new Promise((resolve) => (release = resolve));
		const ran = new Promise((resolve) => (ended = resolve));
		let next = {
			gate,
			ran: (what) => {
				order.push(what);
				ended();
			}
		};
		globalThis.__h2351 = {
			take: () => {
				const held = next;
				next = null;
				if (held !== null) begun();
				return held;
			}
		};
		return { release, started, ran, order };
	}

	it("the file of an add() that has started loading runs before shutdown() resolves", async () => {
		const api = await make();
		await api.c.noop();
		const { release, started, ran, order } = hold();
		const added = api.slothlet.api.add("held", HELD);
		await started;
		const ended = api.slothlet.shutdown().then(() => order.push("ended"));
		// The file waits at its first line: if the shutdown does not wait for it, it resolves inside this window.
		await Promise.race([ended, new Promise((resolve) => setTimeout(resolve, 250))]);
		release();
		await Promise.all([ended, ran, added.catch(() => {})]);
		expect(order).toEqual(["file ran", "ended"]);
	});

	it.runIf(lazy && permissions === undefined)(
		"a load started at any point of the shutdown's teardown runs before it resolves or not at all",
		async () => {
			for (let depth = 0; depth < 40; depth++) {
				const api = await make();
				await api.c.noop();
				const ending = api.slothlet.shutdown();
				// Starts a load once `depth` microtask turns of the shutdown have passed: every point of its teardown is tried, with no timer.
				let turnsLeft = depth;
				const start = () => {
					if (turnsLeft-- > 0) queueMicrotask(start);
					else Promise.resolve(api.tgt.t.value()).catch(() => {});
				};
				start();
				await ending;
				const ran = fresh();
				await turns();
				expect(ran, `depth ${depth}`).toEqual([]);
			}
		}
	);

	it.runIf(lazy)("calling an unloaded callable folder is rejected with INSTANCE_SHUT_DOWN and does not load its file", async () => {
		const { api, ran } = await ended();
		await expect(Promise.resolve().then(() => api.cf())).rejects.toMatchObject({ code: "INSTANCE_SHUT_DOWN" });
		await turns();
		expect(ran).toEqual([]);
	});

	it.runIf(lazy)("constructing an unloaded callable folder is refused with INSTANCE_SHUT_DOWN and does not load its file", async () => {
		const { api, ran } = await ended();
		await expect(Promise.resolve().then(() => new api.cf())).rejects.toMatchObject({ code: "INSTANCE_SHUT_DOWN" });
		await turns();
		expect(ran).toEqual([]);
	});

	it.runIf(lazy)("materialize.wait() pending at shutdown() is rejected with INSTANCE_SHUT_DOWN", async () => {
		const api = await make({ loader: { materialize: true } });
		const waiting = api.slothlet.materialize.wait();
		await api.slothlet.shutdown();
		await expect(waiting).rejects.toMatchObject({ code: "INSTANCE_SHUT_DOWN" });
	});

	it.runIf(lazy)("materialize.wait() asked for after the end is rejected with INSTANCE_SHUT_DOWN", async () => {
		const api = await make();
		const control = api.slothlet;
		await api.slothlet.shutdown();
		await expect(Promise.resolve().then(() => control.materialize.wait())).rejects.toMatchObject({ code: "INSTANCE_SHUT_DOWN" });
	});

	it.runIf(lazy)("materialize.wait() after the end returns a promise that rejects, it does not throw", async () => {
		const api = await make();
		const control = api.slothlet;
		expect(control.materialize.wait.constructor.name).toBe("AsyncFunction");
		await api.slothlet.shutdown();
		let waiting;
		expect(() => (waiting = control.materialize.wait())).not.toThrow();
		expect(waiting).toBeInstanceOf(Promise);
		await expect(waiting).rejects.toMatchObject({ code: "INSTANCE_SHUT_DOWN" });
	});

	it.runIf(lazy)("a materialize.wait() nobody awaits, pending or asked for after the end, reports nothing", async () => {
		const api = await make({ loader: { materialize: true } });
		const control = api.slothlet;
		const reported = [];
		const note = (reason) => reported.push(reason?.code ?? reason);
		process.on("unhandledRejection", note);
		try {
			control.materialize.wait();
			await api.slothlet.shutdown();
			control.materialize.wait();
			await turns();
		} finally {
			process.off("unhandledRejection", note);
		}
		expect(reported).toEqual([]);
	});

	it.runIf(lazy)("materialize.wait() pending over a restart() keeps waiting and resolves once everything has loaded", async () => {
		const api = await make();
		const waiting = api.slothlet.materialize.wait();
		await api.slothlet.restart();
		await Promise.all([api.c.noop(), api.ns.m.value(), api.tgt.t.value(), api.cf(), api.extra]);
		await expect(waiting).resolves.toBeUndefined();
	});

	it.runIf(lazy)("a version's unloaded subfolder loads no file once the instance has ended", async () => {
		const api = await make();
		await api.slothlet.api.add("auth", path.join(VERSIONS, "v1"), { version: { tag: "v1", default: true } });
		await api.slothlet.api.add("auth", path.join(VERSIONS, "v2"), { version: { tag: "v2" } });
		const held = api.v1.auth.sub;
		await api.slothlet.shutdown();
		const ran = fresh();
		Object.keys(held);
		await expect(Promise.resolve().then(() => api.v2.auth.sub.f.value())).rejects.toMatchObject({ code: "INSTANCE_SHUT_DOWN" });
		await Promise.resolve()
			.then(() => api.auth.sub.f.value())
			.catch(() => {});
		await turns();
		expect(ran).toEqual([]);
	});

	it.runIf(lazy && runtime === "async")("a run's view reads and calls as before, and no file runs", async () => {
		const api = await make();
		await api.c.noop();
		let open;
		const gate = new Promise((resolve) => (open = resolve));
		const run = api.slothlet.context.run.self({}, async (view) => {
			await gate;
			const keys = Object.keys(view.tgt);
			const call = await Promise.resolve()
				.then(() => view.tgt.t.value())
				.catch((error) => error.code);
			return { keys, call };
		});
		await api.slothlet.shutdown();
		const ran = fresh();
		open();
		await expect(run).resolves.toEqual({ keys: [], call: "INSTANCE_SHUT_DOWN" });
		await turns();
		expect(ran).toEqual([]);
	});

	it.runIf(lazy).each([
		["reload()", (api) => api.slothlet.reload()],
		["restart()", (api) => api.slothlet.restart()],
		["a run that gets a tree of its own", (api) => api.slothlet.context.run.self({}, (view) => view.slothlet.api.add("extra2", EXTRA))]
	])("materialize.wait() pending over %s is rejected by a later shutdown(), naming itself", async (_, between) => {
		const api = await make();
		const waiting = api.slothlet.materialize.wait();
		await between(api);
		await api.slothlet.shutdown();
		await expect(waiting).rejects.toMatchObject({
			code: "INSTANCE_SHUT_DOWN",
			details: { operation: ["slothlet", "materialize", "wait"] }
		});
	});

	it.runIf(lazy).each(["before", "around", "after"])(
		"with an async %s hook, a call of an unloaded callable folder is rejected with INSTANCE_SHUT_DOWN",
		async (type) => {
			const api = await make({ hook: true });
			await api.c.noop();
			api.slothlet.hook.on(`**:${type}`, type === "around" ? async ({ next }) => next() : async () => {});
			await api.slothlet.shutdown();
			const ran = fresh();
			await expect(Promise.resolve().then(() => api.cf())).rejects.toMatchObject({ code: "INSTANCE_SHUT_DOWN" });
			await turns();
			expect(ran).toEqual([]);
		}
	);

	it.runIf(lazy && runtime === "async")(
		"awaiting an unloaded node through a run's view is rejected with INSTANCE_SHUT_DOWN, as it is outside the run, and no file runs",
		async () => {
			const worker = new Worker(path.join(ROOT, "view-worker.mjs"), {
				workerData: { base: BASE, permissions },
				execArgv: [...process.execArgv, "--conditions=slothlet-dev"],
				resourceLimits: { maxOldGenerationSizeMb: 256 }
			});
			let stop;
			const answer = await new Promise((resolve) => {
				stop = setTimeout(() => resolve("did not settle within 30 s"), 30000);
				worker.once("message", resolve);
				worker.once("error", (error) => resolve(`worker failed: ${error.code ?? error.message}`));
			});
			clearTimeout(stop);
			await worker.terminate();
			expect(answer).toEqual({
				folder: "INSTANCE_SHUT_DOWN",
				other: "INSTANCE_SHUT_DOWN",
				callable: "INSTANCE_SHUT_DOWN",
				member: "INSTANCE_SHUT_DOWN"
			});
		},
		60000
	);

	it("an error of the caller's own that carries the code is passed on", async () => {
		const api = await make();
		const own = Object.assign(new Error("own"), { code: "INSTANCE_SHUT_DOWN" });
		const options = {
			get metadata() {
				throw own;
			}
		};
		await expect(api.slothlet.api.add("extra2", EXTRA, options)).rejects.toBe(own);
	});

	it.runIf(lazy)("loader.materialize: true with an early shutdown() loads no file", async () => {
		const api = await make({ loader: { materialize: true } });
		await api.slothlet.shutdown();
		const ran = fresh();
		await turns();
		expect(ran).toEqual([]);
	});

	it("control: restart() after shutdown() loads again", async () => {
		const { api, ran } = await ended();
		await api.slothlet.restart();
		await expect(Promise.resolve().then(() => api.ns.m.value())).resolves.toBe(2);
		expect(ran).toContain("m");
	});

	it("control: reload() of a shut-down instance loads again", async () => {
		const { api, ran } = await ended();
		await api.slothlet.reload();
		await expect(Promise.resolve().then(() => api.ns.m.value())).resolves.toBe(2);
		expect(ran).toContain("m");
	});

	it("control: a second instance on the same folder keeps loading", async () => {
		const { ran } = await ended();
		const other = await make();
		await expect(Promise.resolve().then(() => other.ns.m.value())).resolves.toBe(2);
		expect(ran).toContain("m");
	});
});
