/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-reload-concurrent-recompile.test.vitest.mjs
 *	@Date: 2026-12-19T00:00:00-08:00 (1797667200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T01:44:27-08:00 (1797673467)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Two concurrent reloads of one path in eager mode both settle when the file one reload is loading is
 * compiled a second time under the same name before the other reload's load compiles it (#1565).
 *
 * @description
 * Under vitest a loading file is compiled by vitest's module runner, and that compile is allowed once per load. The
 * shared server can send a module under load again, and the runner then compiles it a second time under the name the
 * load was compiled under. That repeat belongs to the load that was compiled under the name: it must not use up the
 * allowance of the other load of the file, whose own compile would then be refused.
 *
 * The order is forced with the `loader.import` option and gates the test controls: the first reload's import waits
 * until the second reload's load has started, imports the file, drops vitest's module cache and imports it again (a
 * second compile under the same name), and only then lets the second reload's import go ahead. The second reload starts
 * only once the clock has moved past the first reload's stamp, so its load imports under a stamp of its own and its
 * compile is of its own name. Fixture (written to tmp/): `d1/d2/leaf.mjs` exports `f()`, which answers `"leaf"`.
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, afterAll, vi } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "permissions-reload-concurrent-recompile");
const API = path.join(ROOT, "api");

const MATRIX = [];
for (const runtime of ["live", "async"]) {
	for (const permissions of ["on", "off"]) MATRIX.push({ runtime, mode: "eager", permissions });
}

const code = (error) => `ERR:${error?.cause?.code ?? error?.code ?? error?.name}`;
const call = (fn) => Promise.resolve().then(fn).catch(code);

/**
 * A promise and the function that settles it.
 * @returns {{promise: Promise<void>, open: function(): void}} The gate.
 */
function gate() {
	let open;
	const promise = new Promise((resolve) => {
		open = resolve;
	});
	return { promise, open };
}

/**
 * Returns once the clock reads past a reload stamp, so a reload started now takes a stamp of its own.
 * @param {string} url - A URL the loader imports, with its reload stamp.
 * @returns {void}
 */
function pastStamp(url) {
	const stamp = Number(new URL(url).searchParams.get("_reload"));
	while (Date.now() <= stamp);
}

/**
 * An importer for the `loader.import` option that, once armed, holds the first import until the second import has
 * been asked for, compiles the first import's module twice, and then lets the second import go ahead.
 * @returns {{importer: function(string): Promise<object>, arm: function(): void, firstAsked: object, imports: string[]}}
 *   The importer.
 */
function racingImporter() {
	let armed = false;
	let count = 0;
	const firstAsked = gate();
	const secondAsked = gate();
	const firstRecompiled = gate();
	const imports = [];
	const importer = async (url) => {
		if (!armed) return import(url);
		const index = count++;
		imports.push(url);
		if (index === 0) {
			firstAsked.open(url);
			await secondAsked.promise;
			const module = await import(url);
			vi.resetModules();
			await import(url);
			firstRecompiled.open();
			return module;
		}
		if (index === 1) {
			secondAsked.open();
			await firstRecompiled.promise;
			return import(url);
		}
		return import(url);
	};
	return { importer, arm: () => (armed = true), firstAsked, imports };
}

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

describe("a repeat compile of one load leaves the other concurrent load its allowance (#1565)", () => {
	it.each(MATRIX)("both reloads answer and the leaf answers after them [$runtime/$mode/permissions $permissions]", async (entry) => {
		rmSync(ROOT, { recursive: true, force: true });
		mkdirSync(path.join(API, "d1", "d2"), { recursive: true });
		writeFileSync(path.join(API, "d1", "d2", "leaf.mjs"), 'export function f() {\n\treturn "leaf";\n}\n');
		const racing = racingImporter();
		const api = await slothlet({
			base: API,
			runtime: entry.runtime,
			mode: entry.mode,
			silent: true,
			loader: { import: racing.importer },
			...(entry.permissions === "on" ? { permissions: { mode: "on", policy: "allow", rules: [] } } : {})
		});
		try {
			expect(await call(() => api.d1.d2.leaf.f())).toBe("leaf");
			racing.arm();
			const first = call(() => api.slothlet.api.reload("d1.d2"));
			pastStamp(await racing.firstAsked.promise);
			const answers = await Promise.all([first, call(() => api.slothlet.api.reload("d1.d2"))]);
			expect(racing.imports).toHaveLength(2);
			expect(new URL(racing.imports[1]).searchParams.get("_reload")).not.toBe(new URL(racing.imports[0]).searchParams.get("_reload"));
			expect(answers).toEqual([undefined, undefined]);
			expect(await call(() => api.d1.d2.leaf.f())).toBe("leaf");
		} finally {
			await api.shutdown();
			rmSync(ROOT, { recursive: true, force: true });
		}
	});
});
