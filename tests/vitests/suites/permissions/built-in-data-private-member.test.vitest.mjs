/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/built-in-data-private-member.test.vitest.mjs
 *	@Date: 2026-12-31T22:38:45-08:00 (1798785525)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-31T22:58:20-08:00 (1798786700)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A private member (`_key`) of a Map or a Date inside an exported object is held to its module like the
 * object beside it (#2585). The guest reads, lists and writes through each member of the exported object; every one of
 * the answers is the module's own privacy, whether the value is built-in data (a Map, a Date), an object, an array, a
 * class instance or a function — eager and lazy, on both runtimes.
 *
 * @description
 * The bug (#2585, seen on b1de3462f): a Map's or a Date's `_key` read by another module answers "K" and is listed, and
 * its write is accepted without any rule that allows it, while the plain object beside them is refused. The rows pin
 * the issue's expected table for every member shape: the read is `PERMISSION_DENIED`, `_key` is not listed, and the
 * write is refused — with no rule and with `guest.**` allowed `**:write` alike (a write rule grants the value's own
 * members, never another module's private one) — outside a run, eager and lazy, on both runtimes.
 *
 * @module tests/vitests/suites/permissions/built-in-data-private-member
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";

/** The module's files: the exported object whose members each carry a private `_key`, and the guest module of its own. */
const FILES = {
	"api/data.mjs": `class Box {}
const secret = (value) => Object.assign(value, { _key: "K" });
export const inner = {
	map: secret(new Map([["a", 1]])),
	date: secret(new Date(0)),
	object: secret({ a: 1 }),
	array: secret([1]),
	instance: secret(new Box()),
	call: secret(() => 1)
};
`,
	"guest/look.mjs": `import { self } from "@cldmv/slothlet/runtime";
export const read = (name) => self.data.inner[name]._key;
export const list = (name) => Object.keys(self.data.inner[name]).includes("_key");
export const write = (name) => (self.data.inner[name]._key = "W");
`
};

/** The member shapes the issue's table covers. */
const NAMES = ["map", "date", "object", "array", "instance", "call"];

/**
 * A read, a listing answer or a write, or the code that names what it threw.
 * @param {Function} step - The operation.
 * @returns {Promise<string|*>} The answer, or `ERR:`-prefixed code.
 */
async function answer(step) {
	try {
		return await step();
	} catch (error) {
		return `ERR:${error?.code ?? error?.constructor?.name}`;
	}
}

describe.each([
	{ mode: "eager", runtime: "async" },
	{ mode: "lazy", runtime: "async" },
	{ mode: "eager", runtime: "live" },
	{ mode: "lazy", runtime: "live" }
])("a private member of built-in data inside an exported object is held to its module (#2585) > $mode-$runtime", ({ mode, runtime }) => {
	let opened = [];
	let roots = [];

	afterEach(async () => {
		for (const api of opened.splice(0)) await api.slothlet.shutdown();
		for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
	});

	/**
	 * Open the api over the issue's files, with the rules given.
	 * @param {Array<object>} rules - The permission rules.
	 * @returns {Promise<object>} The api.
	 */
	async function openApi(rules) {
		const root = makeTestTmpDirSync("built-in-data-private-member");
		roots.push(root);
		for (const [file, source] of Object.entries(FILES)) {
			mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
			writeFileSync(path.join(root, file), source);
		}
		const api = await slothlet({
			base: path.join(root, "api"),
			mode,
			runtime,
			permissions: { mode: "on", policy: "allow", rules },
			silent: true
		});
		opened.push(api);
		await api.slothlet.api.add("guest", path.join(root, "guest"));
		return api;
	}

	it("reads, lists and writes every member under the module's own privacy", async () => {
		const api = await openApi([]);
		for (const name of NAMES) {
			expect(await answer(() => api.guest.look.read(name)), `read ${name}`).toBe("ERR:PERMISSION_DENIED");
			expect(await answer(() => api.guest.look.list(name)), `list ${name}`).toBe(false);
			const written = await answer(() => api.guest.look.write(name));
			expect(["ERR:LOOSE_SET_NOT_OWNED", "ERR:PERMISSION_DENIED"], `write ${name} refused (${written})`).toContain(written);
		}
	});

	it("a write rule does not lift the member's privacy", async () => {
		const api = await openApi([{ caller: "guest.**", target: "**:write", effect: "allow" }]);
		for (const name of NAMES) {
			expect(await answer(() => api.guest.look.read(name)), `read ${name}`).toBe("ERR:PERMISSION_DENIED");
			expect(await answer(() => api.guest.look.list(name)), `list ${name}`).toBe(false);
			const written = await answer(() => api.guest.look.write(name));
			expect(["ERR:LOOSE_SET_NOT_OWNED", "ERR:PERMISSION_DENIED"], `write ${name} refused (${written})`).toContain(written);
		}
	});
});
