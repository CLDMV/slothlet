/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/instance-await-caller-deny.test.vitest.mjs
 *	@Date: 2026-12-18T00:00:00-08:00 (1797580800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T18:10:45-08:00 (1797646245)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A class-instance folder's awaited call keeps its caller under deny rules (#1480 round 2).
 *
 * A folder whose same-named file's default export is a class instance keeps its caller after an `await`: the calls
 * its methods make through `self` run as the folder's own module, so a deny rule on an unrelated module does not
 * refuse them, a deny on the folder's own module does, and a deny on every caller names the folder. Before the fix
 * the resumed body was held to every module of the instance, so a deny on an unrelated module refused it.
 */

import path from "node:path";
import { mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { describe, it, expect, afterEach, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const BASE = new URL("../../../../api_tests/api_test_1480_px_await_caller/api", import.meta.url).pathname;

/**
 * Call a member, reporting what it gave or the code it threw.
 * @param {function(): Promise<*>} call - The call.
 * @returns {Promise<string>} What it gave, or the error code.
 */
const attempt = async (call) => {
	try {
		return String(await call());
	} catch (error) {
		return error.code ?? error.message;
	}
};

/**
 * Call a member, reporting the error it threw.
 * @param {function(): Promise<*>} call - The call.
 * @returns {Promise<*>} The error, or null when the call answered.
 */
const attemptError = async (call) => {
	try {
		await call();
		return null;
	} catch (error) {
		return error;
	}
};

describe.each([
	{ mode: "lazy", runtime: "live" },
	{ mode: "eager", runtime: "live" },
	{ mode: "lazy", runtime: "async" },
	{ mode: "eager", runtime: "async" }
])("a class-instance folder's awaited call keeps its caller under deny rules (#1480) — $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		if (api) await api.shutdown();
		api = null;
	});

	it("refuses the folder a deny names, and answers the other instance folders", async () => {
		api = await slothlet({
			base: BASE,
			mode,
			runtime,
			silent: true,
			permissions: { mode: "on", policy: "allow", rules: [{ caller: "px.**", target: "hop.**", effect: "deny" }] }
		});
		expect(await attempt(() => api.px.before())).toBe("PERMISSION_DENIED");
		expect(await attempt(() => api.px.nested())).toBe("PERMISSION_DENIED");
		expect(await attempt(() => api.plain.nested())).toBe("plain|plain");
		expect(await attempt(() => api.q.before())).toBe("q");
		expect(await attempt(() => api.q.work())).toBe("q|q");
	});

	it("refuses plain under a deny on plain, and answers the other instance folders", async () => {
		api = await slothlet({
			base: BASE,
			mode,
			runtime,
			silent: true,
			permissions: { mode: "on", policy: "allow", rules: [{ caller: "plain.**", target: "hop.**", effect: "deny" }] }
		});
		expect(await attempt(() => api.plain.nested())).toBe("PERMISSION_DENIED");
		expect(await attempt(() => api.px.nested())).toBe("px|px");
		expect(await attempt(() => api.q.work())).toBe("q|q");
	});

	it("answers every instance folder when a deny names hop as the caller", async () => {
		api = await slothlet({
			base: BASE,
			mode,
			runtime,
			silent: true,
			permissions: { mode: "on", policy: "allow", rules: [{ caller: "hop.**", target: "hop.**", effect: "deny" }] }
		});
		expect(await attempt(() => api.q.work())).toBe("q|q");
		expect(await attempt(() => api.plain.nested())).toBe("plain|plain");
		expect(await attempt(() => api.px.nested())).toBe("px|px");
	});

	it("names the folder as the caller when every call to hop is denied", async () => {
		api = await slothlet({
			base: BASE,
			mode,
			runtime,
			silent: true,
			permissions: { mode: "on", policy: "allow", rules: [{ caller: "**", target: "hop.**", effect: "deny" }] }
		});
		const error = await attemptError(() => api.q.work());
		expect(error?.code).toBe("PERMISSION_DENIED");
		expect(error?.message).toContain("caller 'q'");
	});
});

/**
 * A class-instance folder under a symlinked base: the file's frames are named by the real path, and the
 * folder's node must still place them on its own calls (#1480 round 2, the symlink case).
 */
describe("a class-instance folder under a symlinked base keeps its caller (#1480)", () => {
	const ROOT = path.join(process.cwd(), "tmp", "instance-await-caller-deny");
	const REAL = path.join(ROOT, "real");
	const LINK = path.join(ROOT, "link");

	beforeAll(() => {
		rmSync(ROOT, { recursive: true, force: true });
		/**
		 * Write a fixture file, creating its folder.
		 * @param {string} file - Path below the real root.
		 * @param {string} code - File contents.
		 * @returns {void}
		 */
		const write = (file, code) => {
			const target = path.join(REAL, file);
			mkdirSync(path.dirname(target), { recursive: true });
			writeFileSync(target, code);
		};
		write("api/hop/target.mjs", 'export async function target() {\n\treturn "reached";\n}\n');
		write(
			"api/plain/plain.mjs",
			[
				'import { self } from "@cldmv/slothlet/runtime";',
				"class P {",
				"\tasync nested() {",
				"\t\tawait null;",
				"\t\tawait new Promise((resolve) => setTimeout(resolve, 2));",
				"\t\tconst first = await self.hop.target();",
				"\t\tawait null;",
				"\t\treturn `${first}|${await self.hop.target()}`;",
				"\t}",
				"}",
				"export default new P();",
				""
			].join("\n")
		);
		symlinkSync(REAL, LINK, "dir");
	});

	afterAll(() => {
		rmSync(ROOT, { recursive: true, force: true });
	});

	it.each([
		{ mode: "lazy", runtime: "live" },
		{ mode: "eager", runtime: "live" },
		{ mode: "lazy", runtime: "async" },
		{ mode: "eager", runtime: "async" }
	])("its awaited call is answered under a deny on every caller to hop — $mode / $runtime", async ({ mode, runtime }) => {
		const api = await slothlet({
			base: path.join(LINK, "api"),
			mode,
			runtime,
			silent: true,
			permissions: { mode: "on", policy: "allow", rules: [{ caller: "**", target: "hop.**", effect: "deny" }] }
		});
		try {
			let error = null;
			try {
				await api.plain.nested();
			} catch (thrown) {
				error = thrown;
			}
			expect(error?.code).toBe("PERMISSION_DENIED");
			expect(error?.message).toContain("caller 'plain'");
		} finally {
			await api.shutdown();
		}
	});
});
