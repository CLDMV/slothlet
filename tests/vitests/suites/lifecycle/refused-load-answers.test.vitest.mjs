/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lifecycle/refused-load-answers.test.vitest.mjs
 *	@Date: 2026-12-23T15:21:12-08:00 (1798068072)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T19:59:28-08:00 (1798084768)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What every caller gets from a load an ended instance will not start (#2351).
 *
 * @description
 * A load the instance refuses is an ordinary load that starts and fails with `INSTANCE_SHUT_DOWN`, so every caller answers it the
 * way it answers a file that throws on import. This file drives the callers: the load itself, an `await`, a call, a `new`, a
 * write and a listing on a folder that never loaded, with and without hooks; every public call that loads, which names itself in
 * the error; a refusal inside a `context.run()` or `context.scope()` callback; a denied folder that never loaded; `modules.add()` refused after its first module; a `materialize.wait()`
 * left over a restart that fails; a shutdown that has to wait for the root file a `reload()` is importing; and a second
 * `shutdown()` or `destroy()` with root hooks that never loaded.
 *
 * A refusal on a live instance is made by answering `_loadsRefused()` with true, so a row can look at the failed call and then at
 * the same call once loading is back. A row that needs the real end uses `shutdown()`.
 * @module tests/vitests/suites/lifecycle/refused-load-answers
 */

import path from "node:path";
import { fileURLToPath } from "node:url";
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from "vitest";
import slothlet from "@cldmv/slothlet";
import { resolveWrapper } from "#handlers/unified-wrapper";

const ROOT = path.join(process.cwd(), "tmp", "refused-load-answers");
const BASE = path.join(ROOT, "api");
const EXTRA = path.join(ROOT, "extra");
const VERSIONS = path.join(ROOT, "versions");
const ROOTED = path.join(ROOT, "rooted");
const HOOKED = path.join(ROOT, "hooked");
const FLAKY = path.join(ROOT, "flaky");
const MODS = path.join(ROOT, "mods");
const DENY = path.join(ROOT, "deny");
const FIX_NPM = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../api_tests/api_test_modules_npm");

const RAN = "globalThis.__refused2351?.push";

const FILES = {
	[path.join(BASE, "ns", "m.mjs")]: `${RAN}("m");\nexport function value() {\n\treturn 2;\n}\n`,
	[path.join(BASE, "tgt", "t.mjs")]: `${RAN}("t");\nexport function value() {\n\treturn 3;\n}\n`,
	[path.join(BASE, "c", "c.mjs")]: `${RAN}("c");\nexport function noop() {\n\treturn 1;\n}\n`,
	[path.join(BASE, "cf", "cf.mjs")]: `${RAN}("cf");\nexport default function cf() {\n\treturn "cf";\n}\n`,
	[path.join(BASE, "prim", "prim.mjs")]: `${RAN}("prim");\nexport default 42;\n`,
	[path.join(EXTRA, "e.mjs")]: `${RAN}("e");\nexport function value() {\n\treturn 4;\n}\n`,
	[path.join(VERSIONS, "v1", "sub", "f.mjs")]: `${RAN}("v1");\nexport function value() {\n\treturn "v1";\n}\n`,
	[path.join(VERSIONS, "v2", "sub", "f.mjs")]: `${RAN}("v2");\nexport function value() {\n\treturn "v2";\n}\n`,
	[path.join(ROOTED, "ns", "m.mjs")]: `${RAN}("m");\nexport function value() {\n\treturn 2;\n}\n`,
	[path.join(ROOTED, "rf.mjs")]:
		[
			"const hold = globalThis.__hold2351?.take() ?? null;",
			"if (hold !== null) {",
			"\tawait hold.gate;",
			'\thold.ran("file ran");',
			"}",
			"export function value() {",
			"\treturn 7;",
			"}"
		].join("\n") + "\n",
	[path.join(HOOKED, "c", "c.mjs")]: `export function noop() {\n\treturn 1;\n}\n`,
	[path.join(HOOKED, "shutdown", "shutdown.mjs")]: `export default function shutdown() {\n\t${RAN}("shutdown hook");\n}\n`,
	[path.join(HOOKED, "destroy", "destroy.mjs")]: `export default function destroy() {\n\t${RAN}("destroy hook");\n}\n`,
	[path.join(FLAKY, "ns", "m.mjs")]: `export function value() {\n\treturn 2;\n}\n`,
	[path.join(FLAKY, "bad.mjs")]:
		'if (globalThis.__flaky2351 === true) throw new Error("this file fails to load");\nexport function value() {\n\treturn 1;\n}\n',
	[path.join(DENY, "asker", "asker.mjs")]:
		[
			'import { self } from "@cldmv/slothlet/runtime";',
			"export function hold() {",
			"\treturn {",
			"\t\tread: () => self.secret.s.value,",
			"\t\twait: async () => await self.secret,",
			"\t\tcall: () => self.secret.s.value()",
			"\t};",
			"}"
		].join("\n") + "\n",
	[path.join(DENY, "secret", "s.mjs")]: `${RAN}("s");\nexport function value() {\n\treturn 6;\n}\n`,
	[path.join(MODS, "package.json")]: '{\n\t"name": "refused-load-answers-host",\n\t"version": "0.0.0",\n\t"private": true\n}\n',
	[path.join(MODS, "node_modules", "mod-r", "package.json")]: '{\n\t"name": "mod-r",\n\t"version": "1.0.0"\n}\n',
	[path.join(MODS, "node_modules", "mod-r", "slothlet.module.json")]:
		'{\n\t"schema": 2,\n\t"mount": ["mods", "r"],\n\t"base": "./api",\n\t"kind": "extension"\n}\n',
	[path.join(MODS, "node_modules", "mod-r", "api", "info.mjs")]: 'export function name() {\n\treturn "mod-r";\n}\n',
	[path.join(MODS, "node_modules", "mod-r", "api", "sub", "f.mjs")]: "export function value() {\n\treturn 5;\n}\n"
};

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	for (const [file, source] of Object.entries(FILES)) {
		mkdirSync(path.dirname(file), { recursive: true });
		writeFileSync(file, source);
	}
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

/** Let every timer, immediate and file read a late load would need get its turns: the loop yields to the event loop. */
async function turns() {
	for (let ofIndex = 0; ofIndex < 100; ofIndex++) await new Promise((resolve) => setImmediate(resolve));
}

/**
 * A promise for `value` after `ms`, so a wait that never settles is told apart from one that does.
 * @param {number} ms - How long.
 * @param {*} value - What it settles with.
 * @returns {Promise<*>} The promise.
 */
function after(ms, value) {
	return new Promise((resolve) => setTimeout(() => resolve(value), ms));
}

const instances = [];
/** Called with the URL of every file an instance has imported, once it is in. */
let afterImport = null;

/**
 * A new instance, kept so the row's end can shut it down. Every import it starts is noted in the ran list.
 * @param {object} [options] - The instance's options, with `mode`, `runtime`, `permissions` and `base` by name.
 * @returns {Promise<object>} The api.
 */
async function make({ mode = "lazy", runtime = "async", permissions, base = BASE, ...extra } = {}) {
	const loader = {
		...extra.loader,
		import: async (url) => {
			globalThis.__refused2351?.push(`import ${String(url).split("?")[0].split("/").pop()}`);
			const loaded = await import(url);
			afterImport?.(String(url));
			return loaded;
		}
	};
	const api = await slothlet({ base, mode, runtime, silent: true, ...(permissions ? { permissions } : {}), ...extra, loader });
	instances.push(api);
	return api;
}

/**
 * The ran list a row reads, swapped in as loading is refused so only later runs are in it.
 * @returns {string[]} The new list.
 */
function fresh() {
	globalThis.__refused2351 = [];
	return globalThis.__refused2351;
}

/**
 * An instance that has shut down, with the module `c` loaded first.
 * @param {object} [options] - Options for {@link make}.
 * @returns {Promise<{api: object, control: object, ran: string[]}>} The ended api, its control namespace and the ran list.
 */
async function ended(options) {
	const api = await make(options);
	await api.c.noop();
	const control = api.slothlet;
	await control.shutdown();
	return { api, control, ran: fresh() };
}

/**
 * Make the instance refuse loads while it is live: `start()` begins, `stop()` brings loading back. With `once`, `start()`
 * refuses the next load only, so what undoes a failed call can load again.
 * @param {object} api - A live api.
 * @returns {{start: function({once?: boolean}=): void, stop: function(): void}} The switch.
 */
function refuse(api) {
	const instance = resolveWrapper(api.c ?? api.asker).____slothlet;
	let refusing = false;
	let once = false;
	vi.spyOn(instance, "_loadsRefused").mockImplementation(() => {
		const answer = refusing;
		if (once) refusing = false;
		return answer;
	});
	return {
		start: (options = {}) => {
			refusing = true;
			once = options.once === true;
		},
		stop: () => {
			refusing = false;
			once = false;
		}
	};
}

/**
 * What a call settles with: the error it rejects or throws with, or null.
 * @param {function(): *} call - The call.
 * @returns {Promise<Error|null>} The error.
 */
function outcomeOf(call) {
	return Promise.resolve()
		.then(call)
		.then(
			() => null,
			(error) => error
		);
}

afterEach(async () => {
	vi.restoreAllMocks();
	afterImport = null;
	while (instances.length > 0)
		await instances
			.pop()
			.slothlet?.shutdown()
			.catch(() => {});
	delete globalThis.__refused2351;
	delete globalThis.__hold2351;
	delete globalThis.__flaky2351;
});

const RUNTIMES = ["async", "live"];
const PERMISSIONS = [
	["permissions unset", undefined],
	["permissions on", { mode: "on", caller: { attribution: "precise" } }],
	["permissions off", { mode: "off" }],
	["permissions disabled", { mode: "disabled" }]
];
const ANSWERED = { code: "INSTANCE_SHUT_DOWN", details: { operation: ["slothlet", "api", "call"] } };

describe("the one place that refuses", () => {
	it("only the node's load and the file's load ask whether loads are refused", () => {
		const src = path.join(process.cwd(), "src");
		const asking = [];
		for (const entry of readdirSync(src, { recursive: true })) {
			if (!String(entry).endsWith(".mjs")) continue;
			const lines = readFileSync(path.join(src, String(entry)), "utf8").split("\n");
			if (lines.some((line) => /\._loadsRefused\(/.test(line) && !/^\s*(\*|\/\/|\/\*)/.test(line)))
				asking.push(String(entry).split(path.sep).join("/"));
		}
		expect(asking.sort()).toEqual(["lib/handlers/unified-wrapper/materialize.mjs", "lib/processors/loader.mjs"]);
	});
});

describe.each(
	RUNTIMES.flatMap((runtime) => PERMISSIONS.map(([label, permissions]) => ({ runtime, permissions, name: `${runtime} / ${label}` })))
)("a node the ended instance will not load > lazy / $name", ({ runtime, permissions }) => {
	const options = { mode: "lazy", runtime, permissions };

	it.each(["ns", "tgt", "cf", "prim"])("loading the folder %s fails with INSTANCE_SHUT_DOWN and leaves no load behind", async (name) => {
		const { api, ran } = await ended(options);
		const wrapper = resolveWrapper(api[name]);
		await expect(wrapper.___materialize()).rejects.toMatchObject({ code: "INSTANCE_SHUT_DOWN" });
		const internal = wrapper.____slothletInternal;
		expect(internal.state.inFlight).toBe(false);
		expect(internal.state.materialized).toBe(false);
		expect(internal.materializationPromise).toBeNull();
		await turns();
		expect(ran).toEqual([]);
	});

	it.each([
		["a folder", (api) => api.ns],
		["a member of a folder", (api) => api.tgt.t],
		["a callable folder", (api) => api.cf],
		["a folder that holds a primitive", (api) => api.prim]
	])("awaiting %s is rejected with INSTANCE_SHUT_DOWN and no file runs", async (_, read) => {
		const { api, ran } = await ended(options);
		await expect(Promise.resolve().then(() => read(api))).rejects.toMatchObject(ANSWERED);
		await turns();
		expect(ran).toEqual([]);
	});

	it.each([
		["a call of a leaf", (api) => api.ns.m.value()],
		["a call of a callable folder", (api) => api.cf()],
		["a new of a callable folder", (api) => new api.cf()]
	])("%s is rejected with INSTANCE_SHUT_DOWN and no file runs", async (_, act) => {
		const { api, ran } = await ended(options);
		await expect(Promise.resolve().then(() => act(api))).rejects.toMatchObject(ANSWERED);
		await turns();
		expect(ran).toEqual([]);
	});

	it.each(["before", "around", "after"])(
		"with an async %s hook, a call and an await are rejected with INSTANCE_SHUT_DOWN",
		async (type) => {
			const api = await make({ ...options, hook: true });
			await api.c.noop();
			api.slothlet.hook.on(`**:${type}`, type === "around" ? async ({ next }) => next() : async () => {});
			await api.slothlet.shutdown();
			const ran = fresh();
			await expect(Promise.resolve().then(() => api.ns.m.value())).rejects.toMatchObject(ANSWERED);
			await expect(Promise.resolve().then(() => api.cf())).rejects.toMatchObject(ANSWERED);
			await expect(Promise.resolve().then(() => api.tgt)).rejects.toMatchObject(ANSWERED);
			await turns();
			expect(ran).toEqual([]);
		}
	);

	it("a listing, a membership test, a write, a definition and a delete load no file and leave nothing unhandled", async () => {
		const { api, ran } = await ended(options);
		const unhandled = [];
		const note = (reason) => unhandled.push(reason);
		process.on("unhandledRejection", note);
		try {
			const operations = [
				() => Object.keys(api.ns),
				() => "m" in api.ns,
				() => Reflect.ownKeys(api.tgt),
				() => Object.getOwnPropertyDescriptor(api.prim, "x"),
				() => {
					api.ns.late = 1;
				},
				() => Object.defineProperty(api.tgt, "late", { value: 1, configurable: true }),
				() => {
					delete api.cf.late;
				}
			];
			// A refused change may throw; what the row asks for is that none loads a file or ends in an unhandled rejection.
			for (const operation of operations) {
				try {
					operation();
				} catch {
					/* answered */
				}
			}
			await turns();
		} finally {
			process.off("unhandledRejection", note);
		}
		expect(ran).toEqual([]);
		expect(unhandled).toEqual([]);
	});
});

describe.each(RUNTIMES)("a refusal answered by each caller > %s", (runtime) => {
	it("a folder removed before the end settles when it is awaited after it", async () => {
		const api = await make({ runtime });
		await api.c.noop();
		const held = api.tgt;
		await api.slothlet.api.remove("tgt");
		await api.slothlet.shutdown();
		const ran = fresh();
		const answer = await Promise.resolve(held).then(
			() => "settled",
			(error) => error.code
		);
		expect(answer).toBe("settled");
		await turns();
		expect(ran).toEqual([]);
	});

	it("a second shutdown() and destroy() with root hook folders that never loaded resolve and run no hook", async () => {
		const api = await make({ runtime, base: HOOKED });
		await api.c.noop();
		const shutdownAgain = api.shutdown;
		const destroyAgain = api.destroy;
		await api.slothlet.shutdown();
		const ran = fresh();
		await shutdownAgain();
		await destroyAgain();
		await turns();
		expect(ran).toEqual([]);
	});

	it("a materialize.wait() left over a restart() that fails is rejected naming itself", async () => {
		const api = await make({ runtime, base: FLAKY });
		const control = api.slothlet;
		const waiting = control.materialize.wait().then(
			() => "resolved",
			(error) => error
		);
		globalThis.__flaky2351 = true;
		const failed = await outcomeOf(() => control.restart());
		expect(failed).not.toBeNull();
		await expect(waiting).resolves.toMatchObject({
			code: "INSTANCE_SHUT_DOWN",
			details: { operation: ["slothlet", "materialize", "wait"] }
		});
	});

	it("the shutdown waits for the root file a reload(path) is importing", async () => {
		const api = await make({ runtime, base: ROOTED });
		await api.ns.m.value();
		const order = [];
		let release;
		let begun;
		let finished;
		const started = new Promise((resolve) => (begun = resolve));
		const gate = new Promise((resolve) => (release = resolve));
		const ran = new Promise((resolve) => (finished = resolve));
		let next = {
			gate,
			ran: (what) => {
				order.push(what);
				finished();
			}
		};
		globalThis.__hold2351 = {
			take: () => {
				const held = next;
				next = null;
				if (held !== null) begun();
				return held;
			}
		};
		const reloading = api.slothlet.api.reload("ns.m");
		await started;
		const ending = api.slothlet.shutdown().then(() => order.push("ended"));
		// The file waits at its first line: if the shutdown does not wait for it, the shutdown resolves inside this window.
		await Promise.race([ending, after(250, null)]);
		release();
		await Promise.all([ending, ran, reloading.catch(() => {})]);
		expect(order).toEqual(["file ran", "ended"]);
	});

	// Every function on api.slothlet either can reach a load and has its arguments here, or never loads and is named in full
	// in NEVER_LOADS. A function in neither fails the row, so a new verb has to be placed in one of them.
	// Per verb: its arguments, and the one answer it gives once the instance has ended. A verb that loads answers
	// INSTANCE_SHUT_DOWN or returns; leaves(), modules.add() and the contexts answer with their own check's code first.
	const ENDED = ["INSTANCE_SHUT_DOWN", "returned"];
	const REACH = {
		"api.add": { args: () => ["extra", EXTRA], after: ENDED },
		"api.remove": { args: () => ["ns"], after: ENDED },
		"api.leaves": { args: () => ["ns"], after: ["MODULE_UNKNOWN"] },
		"api.modules.add": { args: () => ["mod-r"], after: ["MODULE_PACKAGE_NOT_FOUND"] },
		"api.modules.remove": { args: () => ["mod-r"], after: ENDED },
		"versioning.remove": { args: () => ["auth", "v2"], after: ENDED },
		"materialize.wait": { args: () => [], after: ENDED },
		"context.run": { args: (api) => [{}, async () => api.ns.m.value()], after: ["CONTEXT_NOT_FOUND"] },
		"context.run.self": { args: () => [{}, async (view) => view.tgt.t.value()], after: ["CONTEXT_NOT_FOUND"] },
		"context.scope": { args: (api) => [{ context: {}, fn: async () => api.ns.m.value() }], after: ["CONTEXT_NOT_FOUND"] },
		node: { args: (api) => [api.ns], after: ENDED }
	};
	const NEVER_LOADS = [
		"sanitize",
		"same",
		"pin",
		"pin.caller",
		"pin.as",
		"bind",
		"caller",
		"hook.on",
		"hook.remove",
		"hook.clear",
		"hook.off",
		"hook.enable",
		"hook.disable",
		"hook.list",
		"hook.pattern.enable",
		"hook.pattern.disable",
		"hook.pattern.reset",
		"hook.pin.enable",
		"hook.pin.disable",
		"metadata.global",
		"metadata.set",
		"metadata.remove",
		"metadata.get",
		"metadata.self",
		"metadata.caller",
		"diag.hook.compile",
		"owner.get",
		"warnings.get",
		"warnings.clear",
		"lifecycle.on",
		"lifecycle.off",
		"event.on",
		"event.once",
		"event.off",
		"event.emit",
		"event.level",
		"event.strategy",
		"event.deliver",
		"event.rules.add",
		"event.rules.remove",
		"permissions.rules.add",
		"permissions.rules.remove",
		"permissions.principal.register",
		"permissions.principal.unregister",
		"permissions.principal.invalidate",
		"permissions.self.access",
		"permissions.self.rules",
		"permissions.global.check.access",
		"permissions.global.check.call",
		"permissions.global.rules.path",
		"permissions.global.rules.module",
		"permissions.control.mode",
		"permissions.control.gating.read",
		"permissions.control.seal",
		"permissions.control.report",
		"diag.describe",
		"diag.inspect",
		"diag.api",
		"diag.owner.get",
		"diag.owner.list",
		"diag.caches.get",
		"diag.caches.ids",
		"diag.caches.has",
		"i18n.init",
		"i18n.language.get",
		"i18n.language.set",
		"i18n.translate",
		"i18n.t",
		"context.get",
		"context.set",
		"context.diagnostics",
		"materialize.get",
		"api.modules.cache.get",
		"api.modules.cache.clear",
		"api.modules.stale",
		"api.modules.sort",
		"api.modules.discover",
		"versioning.list",
		"versioning.default",
		"versioning.metadata.get",
		"versioning.metadata.set"
	];
	const neverLoads = (where) => NEVER_LOADS.includes(where);

	it("a sweep over api.slothlet places every function, and each call settles with no file run after the end", async () => {
		const api = await make({ runtime, diagnostics: true });
		await api.c.noop();
		const control = api.slothlet;
		await control.api.modules.discover({ root: MODS });
		await control.api.add("auth", path.join(VERSIONS, "v1"), { version: { tag: "v1", default: true } });
		await control.api.add("auth", path.join(VERSIONS, "v2"), { version: { tag: "v2" } });
		// What brings the instance back, or ends it again, is not called: the rows above drive those.
		const skipped = ["shutdown", "destroy", "restart", "reload", "api.reload"];
		const found = [];
		const seen = new Set();
		const walk = (value, route) => {
			if (value === null || (typeof value !== "object" && typeof value !== "function") || seen.has(value)) return;
			seen.add(value);
			// A node of the api is not a namespace (listing it would load it), and an object of a class is not either.
			if (resolveWrapper(value) !== null) return;
			if (typeof value === "object" && ![null, Object.prototype].includes(Reflect.getPrototypeOf(value))) return;
			let keys;
			try {
				keys = Reflect.ownKeys(value);
			} catch {
				return;
			}
			for (const key of keys) {
				if (typeof key !== "string") continue;
				if (typeof value === "function" && ["length", "name", "prototype", "caller", "arguments"].includes(key)) continue;
				let descriptor;
				try {
					descriptor = Reflect.getOwnPropertyDescriptor(value, key);
				} catch {
					continue;
				}
				if (!descriptor || !("value" in descriptor)) continue;
				const where = [...route, key];
				if (typeof descriptor.value === "function") found.push({ where: where.join("."), fn: descriptor.value, owner: value });
				walk(descriptor.value, where);
			}
		};
		walk(control, []);
		expect(found.length).toBeGreaterThan(60);
		const placed = (where) => skipped.includes(where) || where in REACH || neverLoads(where);
		expect(
			found.map((entry) => entry.where).filter((where) => !placed(where)),
			"functions on api.slothlet that are in neither the table of calls that can load nor the list of those that never do"
		).toEqual([]);
		expect(
			Object.keys(REACH).filter((where) => !found.some((entry) => entry.where === where)),
			"table entries that name no function"
		).toEqual([]);
		await control.shutdown();
		const ran = fresh();
		const unhandled = [];
		const note = (reason) => unhandled.push(reason);
		process.on("unhandledRejection", note);
		let answers;
		try {
			answers = await Promise.all(
				found
					.filter((entry) => !skipped.includes(entry.where))
					.map(async (entry) => {
						const args = entry.where in REACH ? REACH[entry.where].args(api) : [];
						const settled = Promise.resolve()
							.then(() => entry.fn.call(entry.owner, ...args))
							.then(
								() => "returned",
								(error) => error?.code ?? "threw"
							);
						return [entry.where, await settled];
					})
			);
			await turns();
		} finally {
			process.off("unhandledRejection", note);
		}
		expect(
			answers.filter(([where, answer]) => where in REACH && !REACH[where].after.includes(answer)),
			"calls that can load whose answer after the end is not the one in the table"
		).toEqual([]);
		expect(ran).toEqual([]);
		expect(unhandled).toEqual([]);
	});
});

describe.each(RUNTIMES.flatMap((runtime) => ["lazy", "eager"].map((mode) => ({ runtime, mode, name: `${mode} / ${runtime}` }))))(
	"a call that loads names itself when a load is refused > $name",
	({ runtime, mode }) => {
		const lazy = mode === "lazy";
		const options = { mode, runtime };

		it("add() rejects as slothlet.api.add, mounts nothing, and works once loading is back", async () => {
			const api = await make(options);
			await api.c.noop();
			const loading = refuse(api);
			loading.start();
			const error = await outcomeOf(() => api.slothlet.api.add("extra", EXTRA));
			expect(error).toMatchObject({ code: "INSTANCE_SHUT_DOWN", details: { operation: ["slothlet", "api", "add"] } });
			expect(api.extra).toBeUndefined();
			loading.stop();
			await api.slothlet.api.add("extra", EXTRA);
			expect(await api.extra.e.value()).toBe(4);
		});

		it.runIf(!lazy)("reload(path) rejects as slothlet.api.reload, and works once loading is back", async () => {
			const api = await make(options);
			await api.ns.m.value();
			const loading = refuse(api);
			loading.start();
			const error = await outcomeOf(() => api.slothlet.api.reload("ns.m"));
			expect(error).toMatchObject({ code: "INSTANCE_SHUT_DOWN", details: { operation: ["slothlet", "api", "reload"] } });
			loading.stop();
			await api.slothlet.api.reload("ns.m");
			expect(await api.ns.m.value()).toBe(2);
		});

		it.runIf(lazy)("remove() of a path under a folder that never loaded rejects as slothlet.api.remove and removes nothing", async () => {
			const api = await make(options);
			await api.c.noop();
			const loading = refuse(api);
			loading.start();
			const error = await outcomeOf(() => api.slothlet.api.remove("ns.m"));
			expect(error).toMatchObject({ code: "INSTANCE_SHUT_DOWN", details: { operation: ["slothlet", "api", "remove"] } });
			loading.stop();
			expect(await api.ns.m.value()).toBe(2);
		});

		it.runIf(lazy)("leaves() of a folder that never loaded rejects as slothlet.api.leaves", async () => {
			const api = await make(options);
			await api.c.noop();
			const loading = refuse(api);
			loading.start();
			const error = await outcomeOf(() => api.slothlet.api.leaves("ns"));
			expect(error).toMatchObject({ code: "INSTANCE_SHUT_DOWN", details: { operation: ["slothlet", "api", "leaves"] } });
			loading.stop();
			expect(Array.isArray(await api.slothlet.api.leaves("ns"))).toBe(true);
		});

		it("modules.add() refused after its first module rejects as slothlet.api.modules.add, and nothing is left half mounted", async () => {
			const api = await make(options);
			await api.c.noop();
			const loading = refuse(api);
			const modules = api.slothlet.api.modules;
			await modules.discover({ root: FIX_NPM });
			const names = ["@org/packrat-driver-foo", "packrat-extension-baz", "@org/packrat-driver-bar"];
			// Loading stops once the first module's file is in, so the second module's load is the first to be refused.
			let refused = false;
			afterImport = (url) => {
				if (url.includes("packrat-") && !refused) {
					refused = true;
					loading.start({ once: true });
				}
			};
			const error = await outcomeOf(() => modules.add(names, { failure: "rollback" }));
			afterImport = null;
			expect(error).toMatchObject({ code: "INSTANCE_SHUT_DOWN", details: { operation: ["slothlet", "api", "modules", "add"] } });
			loading.stop();
			// The same add mounts all three: a module left behind would collide.
			await modules.add(names, { failure: "rollback" });
			expect(await api.drivers.foo.info.name()).toBe("@org/packrat-driver-foo");
			expect(await api.extensions.baz.info.name()).toBe("packrat-extension-baz");
			expect(await api.drivers.bar.info.name()).toBe("@org/packrat-driver-bar");
		});

		it.runIf(lazy)("a refusal met inside a context.run() callback keeps the name of the call that met it", async () => {
			const api = await make(options);
			await api.c.noop();
			const loading = refuse(api);
			loading.start();
			const throughApi = await outcomeOf(() => api.slothlet.context.run.self({}, async () => api.ns.m.value()));
			const throughView = await outcomeOf(() => api.slothlet.context.run.self({}, async (view) => view.tgt.t.value()));
			const throughAdd = await outcomeOf(() => api.slothlet.context.run.self({}, async () => api.slothlet.api.add("extra", EXTRA)));
			loading.stop();
			expect(throughApi).toMatchObject(ANSWERED);
			expect(throughView).toMatchObject(ANSWERED);
			expect(throughAdd).toMatchObject({ code: "INSTANCE_SHUT_DOWN", details: { operation: ["slothlet", "api", "add"] } });
		});
	}
);

describe.each(RUNTIMES)("a refused load under a deny rule answers as before > %s", (runtime) => {
	const permissions = {
		mode: "on",
		caller: { attribution: "precise" },
		rules: [{ caller: "asker.**", target: "secret.**", effect: "deny" }]
	};

	/**
	 * What one access to the denied folder, made from code the asker handed out, answers with, on an instance whose
	 * loads are refused or not.
	 * @param {string} kind - `read`, `wait` or `call`.
	 * @param {boolean} refusing - Whether the instance refuses loads.
	 * @returns {Promise<{code: string|null, message: string|null, ran: string[]}>} The error's code and message, and what ran.
	 */
	async function answer(kind, refusing) {
		const api = await make({ mode: "lazy", runtime, permissions, base: DENY });
		const held = await api.asker.hold();
		const loading = refuse(api);
		const ran = fresh();
		if (refusing) loading.start();
		const error = await outcomeOf(() => held[kind]());
		await turns();
		return { code: error?.code ?? null, message: error?.message ?? null, ran: [...ran] };
	}

	it.each(["read", "wait", "call"])("the %s of a never-loaded folder answers as it does when loads are not refused", async (kind) => {
		const open = await answer(kind, false);
		const refused = await answer(kind, true);
		if (open.code === "PERMISSION_DENIED") {
			expect(refused.code).toBe("PERMISSION_DENIED");
			expect(refused.message).toBe(open.message);
			expect(refused.ran).toEqual([]);
		} else {
			expect(open.code).toBeNull();
			expect([null, "INSTANCE_SHUT_DOWN"]).toContain(refused.code);
		}
	});

	it("the call is refused with PERMISSION_DENIED when loads are refused too, and names nothing about the end", async () => {
		const refused = await answer("call", true);
		expect(refused.code).toBe("PERMISSION_DENIED");
		expect(String(refused.message)).not.toContain("INSTANCE_SHUT_DOWN");
		expect(refused.ran).toEqual([]);
	});
});

describe.each(RUNTIMES.flatMap((runtime) => ["full", "partial"].map((isolation) => ({ runtime, isolation }))))(
	"a refusal met inside context.scope() keeps the name of the call that met it > $runtime / $isolation isolation",
	({ runtime, isolation }) => {
		const options = { mode: "lazy", runtime };

		it("a call, the view's call and an add() inside the callback each answer under their own name", async () => {
			const api = await make(options);
			await api.c.noop();
			const loading = refuse(api);
			loading.start();
			const scope = api.slothlet.context.scope;
			const throughApi = await outcomeOf(() => scope({ context: {}, isolation, fn: async () => api.ns.m.value() }));
			const throughView = await outcomeOf(() => scope({ context: {}, isolation, self: true, fn: async (view) => view.tgt.t.value() }));
			const throughAdd = await outcomeOf(() => scope({ context: {}, isolation, fn: async () => api.slothlet.api.add("extra", EXTRA) }));
			loading.stop();
			expect(throughApi).toMatchObject(ANSWERED);
			expect(throughView).toMatchObject(ANSWERED);
			expect(throughAdd).toMatchObject({ code: "INSTANCE_SHUT_DOWN", details: { operation: ["slothlet", "api", "add"] } });
		});

		it("an await of a folder inside the callback is rejected with INSTANCE_SHUT_DOWN and no file runs", async () => {
			const api = await make(options);
			await api.c.noop();
			const loading = refuse(api);
			const ran = fresh();
			loading.start();
			const error = await outcomeOf(() => api.slothlet.context.scope({ context: {}, isolation, fn: async () => api.ns }));
			loading.stop();
			expect(error).toMatchObject(ANSWERED);
			await turns();
			expect(ran).toEqual([]);
		});
	}
);
