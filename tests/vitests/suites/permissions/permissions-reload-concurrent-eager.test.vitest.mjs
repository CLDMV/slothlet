/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-reload-concurrent-eager.test.vitest.mjs
 *	@Date: 2026-12-17T21:44:30-08:00 (1797572670)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-17T21:44:30-08:00 (1797572670)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Two concurrent reloads of one path in eager mode each settle as they would on their own: neither
 * reload's compile of the file being loaded is refused the `code` capability (#1565).
 *
 * @description
 * Runs under vitest, where a loading file is compiled by vitest's module runner and the runner's compile of a file the
 * loader is loading is allowed once per load. Two reloads of one path race their loads of the file, and the lookup that
 * matches a compile to the load it belongs to must still give each load its one-compile allowance. Fixture (written to
 * tmp/): `d1/d2/leaf.mjs` exports `f()`, which answers `"leaf"`.
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "permissions-reload-concurrent-eager");
const API = path.join(ROOT, "api");

const MATRIX = [];
for (const runtime of ["live", "async"]) {
	for (const permissions of ["on", "off"]) MATRIX.push({ runtime, mode: "eager", permissions });
}

const code = (error) => `ERR:${error?.cause?.code ?? error?.code ?? error?.name}`;
const call = (fn) => Promise.resolve().then(fn).catch(code);
const turn = () => new Promise((resolve) => setImmediate(resolve));

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

describe("two concurrent reloads of one path settle as they would on their own (#1565)", () => {
	it.each(MATRIX)(
		"both reloads answer and the leaf answers after them, ten rounds [$runtime/$mode/permissions $permissions]",
		async (entry) => {
			mkdirSync(path.join(API, "d1", "d2"), { recursive: true });
			writeFileSync(path.join(API, "d1", "d2", "leaf.mjs"), 'export function f() {\n\treturn "leaf";\n}\n');
			const api = await slothlet({
				base: API,
				runtime: entry.runtime,
				mode: entry.mode,
				silent: true,
				...(entry.permissions === "on" ? { permissions: { mode: "on", policy: "allow", rules: [] } } : {})
			});
			try {
				expect(await call(() => api.d1.d2.leaf.f())).toBe("leaf");
				for (let round = 0; round < 10; round++) {
					const answers = await Promise.all([call(() => api.slothlet.api.reload("d1.d2")), call(() => api.slothlet.api.reload("d1.d2"))]);
					expect(answers).toEqual([undefined, undefined]);
					expect(await call(() => api.d1.d2.leaf.f())).toBe("leaf");
				}
				for (let index = 0; index < 5; index++) await turn();
			} finally {
				await api.shutdown();
				rmSync(ROOT, { recursive: true, force: true });
			}
		}
	);
});
