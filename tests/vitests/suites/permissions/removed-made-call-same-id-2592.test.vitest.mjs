/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/removed-made-call-same-id-2592.test.vitest.mjs
 *	@Date: 2026-12-31T21:58:30-08:00 (1798783110)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-31T22:07:50-08:00 (1798783670)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A made callable keeps no standing when the module that handed it out was removed, whatever is
 * mounted under the freed id afterwards (#2592).
 *
 * @description
 * Module `b` (id `mb`) hands `c` a function; a call `c` started while `b` is removed is refused, as
 * PERMISSIONS.md's removal contract holds — "all of this holds even after another module is mounted under the freed
 * moduleID, at any path, its old one included". Each row boots its own instance and makes one call, as the removal
 * takes `self.b` away: a second call through `c` after the removal would not reach the choreography at all. The rows
 * hold the contract for the call `c` was already waiting on and for the function `b` returned, when `b` is removed and
 * the same id and path are mounted again, with and without a reload after. On next the returned function answers again
 * once the id is reused (its caller is placed by file and module id, which now name the new module) — that is the bug.
 * The thenable variant of the same choreography is #1369's, not this suite's.
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "removed-made-call-same-id-2592");
const BASE = path.join(ROOT, "base", "api");
const PLUGIN = path.join(ROOT, "plugin", "api");

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(path.join(ROOT, "base", "api"), { recursive: true });
	mkdirSync(path.join(ROOT, "plugin", "api"), { recursive: true });
	writeFileSync(
		path.join(ROOT, "base", "api", "c.mjs"),
		[
			'import { self } from "@cldmv/slothlet/runtime";',
			"const b = () => self.b.b ?? self.b;",
			"export async function call() { return await b().call(); }",
			"export async function fn() { return await b().reader()(); }"
		].join("\n")
	);
	writeFileSync(path.join(ROOT, "base", "api", "v.mjs"), 'export const read = () => "s3cret";');
	writeFileSync(
		path.join(ROOT, "plugin", "api", "b.mjs"),
		[
			'import { self } from "@cldmv/slothlet/runtime";',
			"const read = async () => { globalThis.waiting2592(); await globalThis.gate2592; try { return self.v.read(); } catch (error) { return error.code; } };",
			"export async function call() { return await read(); }",
			"export function reader() { return () => read(); }"
		].join("\n")
	);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const RUNTIMES = ["live", "async"];
const CHOREOGRAPHIES = [
	["nothing", "s3cret"],
	["removed", "PERMISSION_DENIED"],
	["removed, added again", "PERMISSION_DENIED"],
	["removed, added again, reload", "PERMISSION_DENIED"]
];

/**
 * Start `c`'s call of `what`, hold it at `b`'s gate, and run the `meanwhile` choreography before releasing it.
 * @param {object} api - The instance.
 * @param {string} what - The member of `c` to call: "call" or "fn".
 * @param {string} meanwhile - The choreography: "nothing", "removed", "removed, added again", "removed, added again, reload".
 * @returns {Promise<*>} What the call answered.
 */
async function answered(api, what, meanwhile) {
	let open;
	globalThis.gate2592 = new Promise((resolve) => (open = resolve));
	const waiting = new Promise((resolve) => (globalThis.waiting2592 = resolve));
	const got = api.c[what]();
	await waiting;
	if (meanwhile !== "nothing") await api.slothlet.api.remove("b");
	if (meanwhile.includes("again")) await api.slothlet.api.add("b", PLUGIN, { id: "mb" });
	if (meanwhile.includes("reload")) await api.slothlet.reload();
	open();
	const answer = await got;
	delete globalThis.gate2592;
	delete globalThis.waiting2592;
	return answer;
}

describe.each(RUNTIMES)(
	"a made callable keeps no standing across a removed module's id being mounted again (#2592) > $runtime runtime",
	(runtime) => {
		it.each(CHOREOGRAPHIES)("%s: c calling b's own node answers %s", async (meanwhile, expected) => {
			const api = await slothlet({ base: BASE, runtime, silent: true, permissions: { policy: "allow", rules: [] } });
			await api.slothlet.api.add("b", PLUGIN, { id: "mb" });
			expect(await answered(api, "call", meanwhile)).toBe(expected);
			await api.slothlet.shutdown();
		});

		it.each(CHOREOGRAPHIES)("%s: c running a function b handed out answers %s", async (meanwhile, expected) => {
			const api = await slothlet({ base: BASE, runtime, silent: true, permissions: { policy: "allow", rules: [] } });
			await api.slothlet.api.add("b", PLUGIN, { id: "mb" });
			expect(await answered(api, "fn", meanwhile)).toBe(expected);
			await api.slothlet.shutdown();
		});
	}
);
