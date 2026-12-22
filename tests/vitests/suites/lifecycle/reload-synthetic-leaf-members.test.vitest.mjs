/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lifecycle/reload-synthetic-leaf-members.test.vitest.mjs
 *	@Date: 2026-12-22T00:00:00-08:00 (1797926400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T00:00:00-08:00 (1797926400)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A leaf added from a value (`api.slothlet.api.add()` with an inline function or object) is still there after
 * a reload, at the root and below it (#1427).
 *
 * @description
 * Fixture (written at run time): `base.mjs` and `dir/inner.mjs`. A root add of `{ exports: { rootping } }` puts `rootping`
 * on the api root, and a nested add puts `tools.ping` under `tools`. After a reload of the added module, of a file, of a
 * folder or of the whole instance, each is a function with the value it had, and the added value made no level of its own
 * (`api.synthetic`). Eager and lazy, async and live, permissions off and on with each attribution.
 * @module tests/vitests/suites/lifecycle/reload-synthetic-leaf-members
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "reload-synthetic-leaf-members");
const BASE = path.join(ROOT, "api");

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(path.join(BASE, "dir"), { recursive: true });
	writeFileSync(path.join(BASE, "base.mjs"), `export function base() {\n\treturn "base";\n}\n`);
	writeFileSync(path.join(BASE, "dir", "inner.mjs"), `export function inner() {\n\treturn "inner";\n}\n`);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const PERMISSIONS = [
	["permissions off", undefined],
	["permissions on, precise", { mode: "on", policy: "allow", rules: [], caller: { attribution: "precise" } }],
	["permissions on, fast", { mode: "on", policy: "allow", rules: [], caller: { attribution: "fast" } }]
];
const configs = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) =>
		PERMISSIONS.map(([label, permissions]) => ({ mode, runtime, permissions, name: `${mode} / ${runtime} / ${label}` }))
	)
);

describe.each(configs)("a leaf added from a value after a reload > $name", ({ mode, runtime, permissions }) => {
	let api;

	afterEach(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	const boot = async () => {
		api = await slothlet({
			base: BASE,
			mode,
			runtime,
			silent: true,
			api: { mutations: { add: true, remove: true, reload: true } },
			...(permissions ? { permissions } : {})
		});
	};

	const reloads = [
		["the added module", (a, id) => a.slothlet.api.reload(id)],
		["a file", (a) => a.slothlet.api.reload("base")],
		["a folder", (a) => a.slothlet.api.reload("dir")],
		["the whole instance", (a) => a.slothlet.reload()]
	];

	it.each(reloads)("a root leaf is still a function with its value after a reload of %s", async (_label, reload) => {
		await boot();
		const id = await api.slothlet.api.add("", { exports: { rootping: () => "rp", rootpong: () => "rg" } });
		await reload(api, id);
		expect(typeof api.rootping).toBe("function");
		expect(await api.rootping()).toBe("rp");
		expect(await api.rootpong()).toBe("rg");
		expect(api.synthetic).toBeUndefined();
		expect(await api.base()).toBe("base");
	});

	it.each(reloads)("a leaf under a path is still a function with its value after a reload of %s", async (_label, reload) => {
		await boot();
		const id = await api.slothlet.api.add("tools", { exports: { ping: () => "pong" } });
		await reload(api, id);
		expect(typeof api.tools.ping).toBe("function");
		expect(await api.tools.ping()).toBe("pong");
		expect(await api.dir.inner()).toBe("inner");
	});

	it("a root leaf made from a function is still there after two reloads of the added module", async () => {
		await boot();
		const id = await api.slothlet.api.add("", function greet(name) {
			return `Hi ${name}`;
		});
		await api.slothlet.api.reload(id);
		await api.slothlet.api.reload(id);
		expect(await api.greet("x")).toBe("Hi x");
		expect(api.synthetic).toBeUndefined();
	});
});
