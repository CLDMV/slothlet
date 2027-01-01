/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/denied-getter-unloaded-2579.test.vitest.mjs
 *	@Date: 2026-12-31T22:15:44-08:00 (1798784144)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-31T22:49:26-08:00 (1798786166)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A function whose getter is denied stays refused across a lazy reload, whatever is called while the
 * module is unloaded (#2579).
 *
 * @description
 * `m.a` hands the same function out of `hand()` and out of a getter `go` that `user` may not use; `user` keeps the
 * function and calling it is refused, because it is the function behind the denied getter. After `reload("m")` in lazy
 * mode, a call made while `m` has not loaded again answers — and from then on it keeps answering, also once `m` has
 * loaded: while `m` is unloaded the call finds no getters to ask, and that empty list is kept after the folder loads.
 * Eager refuses every time, and so does lazy when nothing is called during the load; the rows hold both as controls.
 * The `undefined` a full reload's re-take can print is the user module's own variable — not a gate answer — so the
 * full-reload rows read the gate only once `m` has loaded again.
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "denied-getter-unloaded-2579");
const BASE = path.join(ROOT, "base");
const USER = path.join(ROOT, "user");

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(path.join(ROOT, "lib"), { recursive: true });
	mkdirSync(path.join(BASE, "m"), { recursive: true });
	mkdirSync(USER, { recursive: true });
	writeFileSync(path.join(ROOT, "lib", "fn.mjs"), 'export const secret = () => "answered";\n');
	writeFileSync(
		path.join(BASE, "m", "a.mjs"),
		'import { secret } from "../../lib/fn.mjs";\nexport default {\n\thand() { return secret; },\n\tget go() { return secret; }\n};\n'
	);
	writeFileSync(
		path.join(USER, "user.mjs"),
		'import { self } from "@cldmv/slothlet/runtime";\nlet kept;\nexport const take = async () => { kept = await self.m.a.hand(); };\nexport const call = async () => { try { return await kept(); } catch (e) { return e.code; } };\n'
	);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const PERMISSIONS = { mode: "on", policy: "allow", rules: [{ caller: "user.**", target: "m.a.go", effect: "deny" }] };

/**
 * Boot the instance, add the user module, have it take the function, and return the pieces the rows read.
 * @param {string} mode - The mode.
 * @returns {Promise<object>} The api.
 */
async function booted(mode) {
	const api = await slothlet({ base: BASE, mode, silent: true, permissions: PERMISSIONS });
	await api.slothlet.api.add("user", USER, { id: "user" });
	await api.user.take();
	return api;
}

describe.each(["eager", "lazy"])("a denied getter's function stays refused across a reload (#2579) > $mode", (mode) => {
	it("reload(m), a call made while m is unloaded: refused then and once m has loaded", async () => {
		const api = await booted(mode);
		expect(await api.user.call()).toBe("PERMISSION_DENIED");
		await api.slothlet.api.reload("m");
		const unloaded = await api.user.call().catch((error) => error.code ?? error.message);
		expect(unloaded).toBe("PERMISSION_DENIED");
		await api.m.a.hand();
		await api.user.take();
		expect(await api.user.call()).toBe("PERMISSION_DENIED");
		await api.slothlet.shutdown();
	});

	it("reload(m), nothing called while m is unloaded: refused once m has loaded", async () => {
		const api = await booted(mode);
		expect(await api.user.call()).toBe("PERMISSION_DENIED");
		await api.slothlet.api.reload("m");
		await api.m.a.hand();
		await api.user.take();
		expect(await api.user.call()).toBe("PERMISSION_DENIED");
		await api.slothlet.shutdown();
	});

	it("a full reload keeps the refusal once m has loaded again", async () => {
		const api = await booted(mode);
		expect(await api.user.call()).toBe("PERMISSION_DENIED");
		await api.slothlet.reload();
		await api.user.take();
		await api.m.a.hand();
		await api.user.take();
		expect(await api.user.call()).toBe("PERMISSION_DENIED");
		await api.slothlet.shutdown();
	});
});
