/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-reload-concurrent-late-repeat.test.vitest.mjs
 *	@Date: 2026-12-19T00:00:00-08:00 (1797667200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T00:00:00-08:00 (1797667200)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A compile under the name a reload's load was compiled under, made after that load is over, is refused
 * and leaves another reload's load of the file, still running, its own compile (#1565).
 *
 * @description
 * Under vitest a loading file is compiled by vitest's module runner, and that compile is allowed once per load. A load
 * is told apart from another load of the file by the reload stamp it imports under. Once a load is over, a compile under
 * its name is no running load's: it is refused, and the other load's compile is still allowed.
 *
 * The order is forced with the `loader.import` option and gates the test controls: the first reload's import is held
 * until the second reload's import is asked for; the second reload starts only once the clock has moved past the first
 * reload's stamp, so the two loads import under stamps of their own. The second reload's import waits until the first
 * reload has settled, drops vitest's module cache, imports the first reload's URL again (the late compile), and then
 * imports its own URL. Fixture (written to tmp/): `d1/d2/leaf.mjs` exports `f()`, which answers `"leaf"`.
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, afterAll, vi } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "permissions-reload-concurrent-late-repeat");
const API = path.join(ROOT, "api");
const REFUSED = "ERR:PERMISSION_CAPABILITY_REFUSED";

const code = (error) => `ERR:${error?.cause?.code ?? error?.code ?? error?.name}`;
const call = (fn) => Promise.resolve().then(fn).catch(code);

/**
 * A promise and the function that settles it.
 * @returns {{promise: Promise<*>, open: function(*): void}} The gate.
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
 * An importer for the `loader.import` option that, once armed, runs the order the file describes.
 * @returns {object} The importer, its arming, its gates and what it saw.
 */
function lateImporter() {
	let armed = false;
	let count = 0;
	const firstAsked = gate();
	const secondAsked = gate();
	const firstSettled = gate();
	const seen = { imports: [], late: null };
	const importer = async (url) => {
		if (!armed) return import(url);
		const index = count++;
		seen.imports.push(url);
		if (index === 0) {
			firstAsked.open(url);
			await secondAsked.promise;
			return import(url);
		}
		if (index === 1) {
			secondAsked.open();
			await firstSettled.promise;
			vi.resetModules();
			seen.late = await import(seen.imports[0]).then(() => "loaded", code);
			return import(url);
		}
		return import(url);
	};
	return { importer, arm: () => (armed = true), firstAsked, firstSettled, seen };
}

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

describe("a late compile under an earlier load's name is refused and leaves the running load its compile (#1565)", () => {
	it.each(["live", "async"])("the late compile is refused and both reloads answer [%s/eager/permissions on]", async (runtime) => {
		rmSync(ROOT, { recursive: true, force: true });
		mkdirSync(path.join(API, "d1", "d2"), { recursive: true });
		writeFileSync(path.join(API, "d1", "d2", "leaf.mjs"), 'export function f() {\n\treturn "leaf";\n}\n');
		const racing = lateImporter();
		const api = await slothlet({
			base: API,
			runtime,
			mode: "eager",
			silent: true,
			loader: { import: racing.importer },
			permissions: { mode: "on", policy: "allow", rules: [] }
		});
		try {
			expect(await call(() => api.d1.d2.leaf.f())).toBe("leaf");
			racing.arm();
			const first = call(() => api.slothlet.api.reload("d1.d2"));
			first.then(() => racing.firstSettled.open());
			pastStamp(await racing.firstAsked.promise);
			const second = call(() => api.slothlet.api.reload("d1.d2"));
			const answers = await Promise.all([first, second]);
			expect(racing.seen.imports).toHaveLength(2);
			expect(new URL(racing.seen.imports[1]).searchParams.get("_reload")).not.toBe(
				new URL(racing.seen.imports[0]).searchParams.get("_reload")
			);
			expect({ late: racing.seen.late, answers }).toEqual({ late: REFUSED, answers: [undefined, undefined] });
			expect(await call(() => api.d1.d2.leaf.f())).toBe("leaf");
		} finally {
			await api.shutdown();
			rmSync(ROOT, { recursive: true, force: true });
		}
	});
});
