/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/core/prototype-descriptor-self-shared-forms.test.vitest.mjs
 *	@Date: 2026-12-18T23:47:17-08:00 (1797666437)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T00:01:08-08:00 (1797667268)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The `self` the host and other instances read leaves each instance's own `prototype` alone (#1652, #1653).
 * @description
 * Instances with function, class and object roots run at once, in both orders, and the host reads its own `self` in each one's flow, after one
 * shuts down, with permissions on from the start and after the permission mode switches at run time. A class root's `prototype` is described
 * through `self` as a class node describes it, in every mode. A reload from one class to another describes the new class's prototype. A `self`
 * a file captured at the top level while the api loaded is the one it reads afterwards.
 *
 * Fixtures (written at run time): `<kind>/root.mjs` + `<kind>/probe.mjs`, `reload/root.mjs` + `reload/probe.mjs`.
 *
 * @module tests/vitests/suites/core/prototype-descriptor-self-shared-forms
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { self as asyncSelf } from "@cldmv/slothlet/runtime/async";
import { self as liveSelf } from "@cldmv/slothlet/runtime/live";

const ROOT = path.join(process.cwd(), "tmp", "prototype-descriptor-self-shared-forms");

const SOURCES = {
	function: `export default function root() {\n\treturn "root";\n}\nexport const helper = 1;\n`,
	class: `export default class Root {\n\tstatic make() {\n\t\treturn 1;\n\t}\n}\nexport const helper = 1;\n`,
	classB: `export default class Other {\n\tstatic make() {\n\t\treturn 2;\n\t}\n}\nexport const helper = 1;\n`,
	object: `export default { value: 1 };\nexport const helper = 1;\n`
};
const configs = ["eager", "lazy"].flatMap((mode) =>
	[
		{ runtime: "async", host: asyncSelf, entry: "runtime/async" },
		{ runtime: "live", host: liveSelf, entry: "runtime/live" }
	].map((c) => ({ mode, ...c }))
);

const probeSource = (entry) =>
	[
		`import { self } from "@cldmv/slothlet/${entry}";`,
		`export const within = (fn) => fn();`,
		`export const shape = () => {`,
		`\tconst held = Object.getOwnPropertyDescriptor(self, "prototype");`,
		`\treturn held && { writable: held.writable, enumerable: held.enumerable, configurable: held.configurable, hasValue: "value" in held };`,
		`};`,
		`export const keys = () => Reflect.ownKeys(self).includes("prototype");`,
		`export const read = () => {`,
		`\ttry {\n\t\treturn self.prototype === undefined ? "undefined" : typeof self.prototype;\n\t} catch (error) {\n\t\treturn error.constructor.name;\n\t}`,
		`};`,
		`export const probes = () => ({ has: "prototype" in self, value: self.prototype });`,
		``
	].join("\n");

const shapeOf = (o) => {
	const held = Object.getOwnPropertyDescriptor(o, "prototype");
	return held && { writable: held.writable, enumerable: held.enumerable, configurable: held.configurable, hasValue: "value" in held };
};
const hostShape = (host) => {
	try {
		return { ok: shapeOf(host), keys: Reflect.ownKeys(host).includes("prototype"), read: typeof host.prototype };
	} catch (error) {
		return { thrown: error.constructor.name };
	}
};
const CLASS_NODE = { writable: false, enumerable: false, configurable: true, hasValue: true };

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	for (const { entry } of configs) {
		for (const kind of Object.keys(SOURCES)) {
			const dir = path.join(ROOT, entry.replace("/", "-"), kind);
			mkdirSync(dir, { recursive: true });
			writeFileSync(path.join(dir, "root.mjs"), SOURCES[kind]);
			writeFileSync(path.join(dir, "probe.mjs"), probeSource(entry));
		}
	}
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const running = [];
afterEach(async () => {
	while (running.length) await running.pop().shutdown();
});
const start = async (cfg, kind, extra = {}) => {
	const api = await slothlet({
		base: path.join(ROOT, cfg.entry.replace("/", "-"), kind),
		mode: cfg.mode,
		runtime: cfg.runtime,
		silent: true,
		...extra
	});
	running.push(api);
	await api.helper;
	return api;
};
const without = (api) => {
	running.splice(running.indexOf(api), 1);
	return api.shutdown();
};

describe.each(configs)("the host's self next to instances of other kinds ($entry, $mode)", (cfg) => {
	const orders = [
		["function", "class", "object"],
		["object", "class", "function"],
		["class", "function", "object"],
		["class", "object", "function"]
	];
	it.each(orders)("%s, %s, %s roots alive together: reads in each flow, and each root's own self", async (...kinds) => {
		const apis = {};
		for (const kind of kinds) apis[kind] = await start(cfg, kind);
		for (let round = 0; round < 2; round++) {
			for (const kind of kinds) {
				const seen = await apis[kind].probe.within(() => hostShape(cfg.host));
				expect(seen.thrown).toBeUndefined();
				if (kind === "class") expect(seen.ok).toEqual(CLASS_NODE);
				for (const own of kinds) {
					const twin = { function: () => function () {}, class: () => class {}, object: () => ({}) }[own]();
					expect(await apis[own].probe.keys()).toBe(own === "class" ? true : Reflect.ownKeys(twin).includes("prototype"));
					expect(await apis[own].probe.read()).not.toMatch(/Error/);
				}
			}
		}
		expect(await apis.object.probe.keys()).toBe(false);
		expect(await apis.object.probe.shape()).toBeUndefined();
	});

	it("a class root read through the host's self, then shut down: the next class root's prototype is described", async () => {
		const first = await start(cfg, "class");
		const before = await first.probe.within(() => cfg.host.prototype);
		expect(before).toBe(first.prototype);
		await without(first);
		const second = await start(cfg, "classB");
		expect(await second.probe.within(() => cfg.host.prototype)).toBe(second.prototype);
		expect(await second.probe.within(() => shapeOf(cfg.host))).toEqual(CLASS_NODE);
		expect(second.prototype).not.toBe(before);
	});

	it("a function root keeps its own prototype next to a class root the host read", async () => {
		const fn = await start(cfg, "function");
		const cls = await start(cfg, "class");
		await cls.probe.within(() => hostShape(cfg.host));
		expect((await fn.probe.within(() => hostShape(cfg.host))).thrown).toBeUndefined();
		const own = await fn.probe.shape();
		expect(own).toEqual({ writable: true, enumerable: false, configurable: false, hasValue: true });
		expect(await fn.probe.read()).toBe("object");
		expect((await cls.probe.within(() => hostShape(cfg.host))).thrown).toBeUndefined();
	});

	it("an instance's module sees its own prototype by every kind of access", async () => {
		const fn = await start(cfg, "function");
		const cls = await start(cfg, "class");
		const a = await fn.probe.probes();
		const b = await cls.probe.probes();
		expect(a.has).toBe(true);
		expect(a.value).toBe(fn.prototype);
		expect(b.has).toBe(true);
		expect(b.value).toBe(cls.prototype);
		expect(a.value).not.toBe(b.value);
	});

	it.each([
		["permissions on from the start", { permissions: { policy: "allow" } }],
		["permissions off, switched on", { switchTo: "on" }],
		["permissions disabled, switched on", { permissions: { mode: "disabled" }, switchTo: "on" }]
	])("a class root with %s: the prototype is a class node's and reading it never throws", async (_label, { switchTo, ...extra }) => {
		const cls = await start(cfg, "class", extra);
		const fn = await start(cfg, "function", extra);
		expect(await cls.probe.shape()).toEqual(CLASS_NODE);
		await cls.probe.within(() => hostShape(cfg.host));
		if (switchTo) {
			cls.slothlet.permissions.control.mode(switchTo);
			fn.slothlet.permissions.control.mode(switchTo);
		}
		expect(await cls.probe.read()).not.toMatch(/Error/);
		expect(await cls.probe.shape()).toEqual(CLASS_NODE);
		expect((await cls.probe.within(() => hostShape(cfg.host))).thrown).toBeUndefined();
		expect((await fn.probe.within(() => hostShape(cfg.host))).thrown).toBeUndefined();
		expect(await fn.probe.read()).toBe("object");
		expect(Reflect.ownKeys(fn)).toContain("prototype");
	});
});

describe.each(configs)("a class root reloaded as another class ($entry, $mode)", (cfg) => {
	it("describes the new class's prototype through the api and through self", async () => {
		const base = path.join(ROOT, "reload", `${cfg.mode}-${cfg.runtime}`);
		mkdirSync(base, { recursive: true });
		writeFileSync(path.join(base, "root.mjs"), SOURCES.class);
		writeFileSync(path.join(base, "probe.mjs"), probeSource(cfg.entry));
		const api = await slothlet({ base, mode: cfg.mode, runtime: cfg.runtime, silent: true });
		running.push(api);
		await api.helper;
		const old = api.prototype;
		expect(await api.probe.read()).toBe("object");
		expect(await api.probe.shape()).toEqual(CLASS_NODE);
		writeFileSync(path.join(base, "root.mjs"), SOURCES.classB);
		await api.slothlet.reload();
		await api.helper;
		expect(api.prototype).not.toBe(old);
		expect(api.prototype.constructor.name).toBe("Other");
		expect(Object.getOwnPropertyDescriptor(api, "prototype").value).toBe(api.prototype);
		expect((await api.probe.probes()).value).toBe(api.prototype);
		expect(await api.probe.shape()).toEqual(CLASS_NODE);
	});

	it("a function root reloaded as a class describes the class's prototype", async () => {
		const base = path.join(ROOT, "reload", `${cfg.mode}-${cfg.runtime}-fn`);
		mkdirSync(base, { recursive: true });
		writeFileSync(path.join(base, "root.mjs"), SOURCES.function);
		writeFileSync(path.join(base, "probe.mjs"), probeSource(cfg.entry));
		const api = await slothlet({ base, mode: cfg.mode, runtime: cfg.runtime, silent: true });
		running.push(api);
		await api.helper;
		expect(await api.probe.shape()).toEqual({ writable: true, enumerable: false, configurable: false, hasValue: true });
		writeFileSync(path.join(base, "root.mjs"), SOURCES.class);
		await api.slothlet.reload();
		await api.helper;
		expect((await api.probe.probes()).value).toBe(api.prototype);
		expect(await api.probe.read()).toBe("object");
	});
});

describe.each(configs)("a self captured while the api loads ($entry, $mode)", (cfg) => {
	it("is the self the file reads afterwards", async () => {
		const base = path.join(ROOT, "capture", `${cfg.mode}-${cfg.runtime}`);
		mkdirSync(base, { recursive: true });
		writeFileSync(path.join(base, "root.mjs"), SOURCES.function);
		writeFileSync(
			path.join(base, "probe.mjs"),
			`import { self } from "@cldmv/slothlet/${cfg.entry}";\nconst captured = self;\nexport const same = () => captured === self;\n`
		);
		const api = await slothlet({ base, mode: cfg.mode, runtime: cfg.runtime, silent: true });
		running.push(api);
		await api.helper;
		expect(await api.probe.same()).toBe(true);
		await api.slothlet.reload();
		await api.helper;
		expect(await api.probe.same()).toBe(true);
	});
});
