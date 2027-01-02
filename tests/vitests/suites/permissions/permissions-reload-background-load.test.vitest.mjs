/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-reload-background-load.test.vitest.mjs
 *	@Date: 2026-12-14T00:00:00-08:00 (1797235200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-14T00:00:00-08:00 (1797148800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The load slothlet starts in the background after `reload(path)` runs as slothlet: it completes, the code
 * capability is not charged to the leaf being loaded, and nothing rejects unhandled (#1527).
 *
 * @description
 * Runs under vitest, where a lazy node's file is compiled by vitest's module runner with `vm`. Fixture (written to
 * tmp/): `d1/d2/leaf.mjs` calls `d1.d2.d3.deep` through `self`. For each config the leaf is called, `d1.d2` is
 * reloaded, and the process's unhandled rejections are collected after the calls that follow the reload and a few turns
 * of the event loop.
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "permissions-reload-background-load");
const API = path.join(ROOT, "api");

const MATRIX = [];
for (const runtime of ["live", "async"]) {
	for (const mode of ["eager", "lazy"]) {
		for (const permissions of ["off", "on"]) {
			for (const hooks of [false, true]) MATRIX.push({ runtime, mode, permissions, hooks });
		}
	}
}

const code = (error) => `ERR:${error?.cause?.code ?? error?.code ?? error?.name}`;
const call = (fn) => Promise.resolve().then(fn).catch(code);
const turn = () => new Promise((resolve) => setImmediate(resolve));

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(path.join(API, "d1", "d2", "d3"), { recursive: true });
	writeFileSync(
		path.join(API, "d1", "d2", "leaf.mjs"),
		'import { self } from "@cldmv/slothlet/runtime";\nexport async function f() {\n\treturn (await self.d1.d2.d3.deep.g()) === "deep" ? "leaf" : "none";\n}\n'
	);
	writeFileSync(path.join(API, "d1", "d2", "d3", "deep.mjs"), "export function g() {\n\treturn 'deep';\n}\n");
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

describe("the load after a reload runs as slothlet", () => {
	it.each(MATRIX)(
		"the reload completes and nothing rejects unhandled [$runtime/$mode/permissions $permissions/hooks $hooks]",
		async (entry) => {
			const unhandled = [];
			const listener = (reason) => unhandled.push(code(reason));
			process.on("unhandledRejection", listener);
			const api = await slothlet({
				base: API,
				runtime: entry.runtime,
				mode: entry.mode,
				silent: true,
				hook: entry.hooks,
				...(entry.permissions === "on" ? { permissions: { mode: "on", policy: "allow", rules: [] } } : {})
			});
			try {
				const before = await call(() => api.d1.d2.leaf.f());
				const reloaded = await call(() => api.slothlet.api.reload("d1.d2"));
				const leaf = await call(() => api.d1.d2.leaf.f());
				const deep = await call(() => api.d1.d2.d3.deep.g());
				for (let index = 0; index < 5; index++) await turn();
				expect({ before, reloaded: reloaded === undefined ? "ok" : reloaded, leaf, deep, unhandled }).toEqual({
					before: "leaf",
					reloaded: "ok",
					leaf: "leaf",
					deep: "deep",
					unhandled: []
				});
			} finally {
				process.off("unhandledRejection", listener);
				await api.shutdown();
			}
		}
	);
});

describe("the nodes answer after a reload of a path inside a module (#1527)", () => {
	const CALLS = [];
	for (const runtime of ["live", "async"]) {
		for (const mode of ["eager", "lazy"]) {
			for (const permissions of ["off", "on"]) CALLS.push({ runtime, mode, permissions });
		}
	}

	it.each(CALLS)(
		"leaf, deep and a node the runtime wrote answer after reload d1.d2 [$runtime/$mode/permissions $permissions]",
		async (entry) => {
			const calls = path.join(process.cwd(), "tmp", "permissions-reload-background-load-calls");
			rmSync(calls, { recursive: true, force: true });
			mkdirSync(path.join(calls, "d1", "d2", "d3"), { recursive: true });
			writeFileSync(path.join(calls, "d1", "d2", "leaf.mjs"), 'export function f() {\n\treturn "v1";\n}\n');
			writeFileSync(path.join(calls, "d1", "d2", "d3", "deep.mjs"), 'export function f() {\n\treturn "deep";\n}\n');
			const api = await slothlet({
				base: calls,
				runtime: entry.runtime,
				mode: entry.mode,
				silent: true,
				...(entry.permissions === "on" ? { permissions: { mode: "on", policy: "allow", rules: [] } } : {})
			});
			try {
				await api.d1.d2.leaf.f();
				await api.d1.d2.d3.deep.f();
				api.d1.d2.d3.w3 = { q: () => "q" };
				await api.slothlet.api.reload("d1.d2");
				const answers = [
					await call(() => api.d1.d2.leaf.f()),
					await call(() => api.d1.d2.d3.deep.f()),
					await call(() => api.d1.d2.d3.w3.q())
				];
				expect(answers).toEqual(["v1", "deep", "q"]);
			} finally {
				await api.shutdown();
				rmSync(calls, { recursive: true, force: true });
			}
		}
	);
});
