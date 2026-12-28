/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/lazy-removed-node-call-loaded-folder.test.vitest.mjs
 *	@Date: 2026-12-28T03:59:32-08:00 (1798459172)
 *	@Author: Shinrai <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-28T04:14:21-08:00 (1798460061)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A delete stays made when the folder above it is loaded again and then reloaded (#1528).
 *
 * @description
 * Fixture (written at run time): `d1/br.mjs` exporting `bf()`, `d1/d2/leaf.mjs` exporting `f()`, `make()` and `box`,
 * and `vault.mjs` exporting `secret()`. A function made by `d1.d2.leaf` is held, `d1` is reloaded, `d1.d2` is deleted,
 * the folders load again, `d1` is reloaded once more, and the held function is refused. The file holds this case alone:
 * beside the rows of lazy-removed-node-call its answer differs from run to run, and why is not known.
 * @module tests/vitests/suites/lazy/lazy-removed-node-call-loaded-folder
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "lazy-removed-node-call-loaded-folder");

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(path.join(ROOT, "d1", "d2"), { recursive: true });
	writeFileSync(path.join(ROOT, "vault.mjs"), `export function secret() {\n\treturn "SECRET";\n}\n`);
	writeFileSync(path.join(ROOT, "d1", "br.mjs"), `export function bf() {\n\treturn "bf";\n}\n`);
	writeFileSync(
		path.join(ROOT, "d1", "d2", "leaf.mjs"),
		`import { self } from "@cldmv/slothlet/runtime";\nexport function f() {\n\treturn "leaf";\n}\nexport function make() {\n\treturn () => self.vault.secret();\n}\nexport const box = Object.defineProperty({}, "kept", { value: { k: () => "kept" }, enumerable: true });\n`
	);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const configs = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime, name: `${mode} / ${runtime}` })));

/**
 * What a call answered, or `ERR:<code|name>` when it threw.
 * @param {function(): Promise<*>|*} call - The call.
 * @returns {Promise<*>} What it answered.
 */
async function answered(call) {
	try {
		return await call();
	} catch (error) {
		return "ERR:" + (error?.code ?? error?.constructor?.name ?? String(error));
	}
}

describe.each(configs)("a delete stays made after the folders load again (#1528) $name", ({ mode, runtime }) => {
	it("refuses what the module made (delete d1.d2, loaded true, then reload d1)", async () => {
		const api = await slothlet({
			base: ROOT,
			mode,
			runtime,
			silent: true,
			api: { mutations: { add: true, remove: true, reload: true } },
			permissions: { mode: "on" }
		});
		try {
			const made = await api.d1.d2.leaf.make();
			await api.slothlet.api.reload("d1");
			delete api.d1.d2;
			await answered(() => api.d1.br.bf());
			await answered(() => api.d1.d2.leaf.f());
			await answered(() => api.slothlet.api.reload("d1"));
			expect(await answered(() => made())).toBe("ERR:PERMISSION_DENIED");
			await answered(() => api.d1.d2.leaf.f());
			expect(await answered(() => made())).toBe("ERR:PERMISSION_DENIED");
			expect(await answered(() => made())).toBe("ERR:PERMISSION_DENIED");
		} finally {
			await api.slothlet.shutdown();
		}
	});
});
