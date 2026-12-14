/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/proxy-instance-call-after-await.test.vitest.mjs
 *	@Date: 2026-12-14T00:00:00-08:00 (1797235200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-14T00:00:00-08:00 (1797235200)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A call a module makes after an await is still that module's, when the module exports a class instance through a Proxy.
 * @description
 * A module's code after an await is still that module, so a call it makes is judged by the rules on it. With a policy of
 * allow and no rules every call is allowed, whichever member of the instance makes it, however many awaits come first, and
 * whether or not another member was called before.
 *
 * Fixture (written at run time): `px/px.mjs` default-exports a Proxy over an instance of a class whose members call
 * `self.hop.target()` (once, before an await, after an await, twice around awaits); `hop/target.mjs` answers the module
 * that called it; `user/user.mjs` calls each member from another module.
 * @module tests/vitests/suites/permissions/proxy-instance-call-after-await
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "proxy-instance-call-after-await");

let loads = 0;

/**
 * Write the fixture into a folder of its own.
 * @returns {string} The folder.
 */
function writeFixture() {
	const base = path.join(ROOT, `api-${loads++}`);
	for (const folder of ["px", "hop", "user"]) mkdirSync(path.join(base, folder), { recursive: true });
	writeFileSync(
		path.join(base, "px", "px.mjs"),
		[
			'import { self } from "@cldmv/slothlet/runtime";',
			"class P {",
			"\tbefore() {",
			"\t\treturn self.hop.target();",
			"\t}",
			"\tasync once() {",
			"\t\tawait null;",
			"\t\treturn self.hop.target();",
			"\t}",
			"\tasync nested() {",
			"\t\tawait null;",
			"\t\tawait new Promise((resolve) => setTimeout(resolve, 2));",
			"\t\tconst first = await self.hop.target();",
			"\t\tawait null;",
			"\t\treturn `${first}|${await self.hop.target()}`;",
			"\t}",
			"}",
			"export default new Proxy(new P(), {});"
		].join("\n") + "\n"
	);
	writeFileSync(
		path.join(base, "hop", "target.mjs"),
		[
			'import { self } from "@cldmv/slothlet/runtime";',
			"export async function target() {",
			'\treturn self.slothlet.metadata.caller().path.join(".");',
			"}"
		].join("\n") + "\n"
	);
	writeFileSync(
		path.join(base, "user", "user.mjs"),
		[
			'import { self } from "@cldmv/slothlet/runtime";',
			"export const before = () => self.px.before();",
			"export const once = () => self.px.once();",
			"export const nested = () => self.px.nested();"
		].join("\n") + "\n"
	);
	return base;
}

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

describe.each(CONFIGS)("a Proxy-exported instance's call after an await ($mode, $runtime)", ({ mode, runtime }) => {
	/**
	 * Load the fixture with a policy of allow and no rules.
	 * @returns {Promise<object>} The api.
	 */
	const load = async () => {
		const api = await slothlet({
			base: writeFixture(),
			silent: true,
			mode,
			runtime,
			permissions: { mode: "on", policy: "allow", rules: [] }
		});
		await api.user;
		return api;
	};

	it("answers the member that calls once before an await", async () => {
		const api = await load();
		try {
			expect(await api.user.before()).toBe("px");
		} finally {
			await api.shutdown();
		}
	});

	it("answers the member that awaits, then calls once", async () => {
		const api = await load();
		try {
			expect(await api.user.once()).toBe("px");
		} finally {
			await api.shutdown();
		}
	});

	it("answers the member that awaits and calls twice, on the first call", async () => {
		const api = await load();
		try {
			expect(await api.user.nested()).toBe("px|px");
		} finally {
			await api.shutdown();
		}
	});

	it("answers each member that awaits before calling, once another member has been called", async () => {
		const api = await load();
		try {
			expect(await api.user.before()).toBe("px");
			expect(await api.user.once()).toBe("px");
			expect(await api.user.nested()).toBe("px|px");
			expect(await api.user.nested()).toBe("px|px");
		} finally {
			await api.shutdown();
		}
	});
});
