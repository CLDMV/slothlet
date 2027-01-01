/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lifecycle/write-same-value-ownership.test.vitest.mjs
 *	@Date: 2026-12-27T21:37:33-08:00 (1798436253)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:45:15-08:00 (1798825515)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A write of the value a member already holds is still a write for everything but what a reload keeps: the
 * member keeps its owner, later writes are allowed or refused as before, removing a module leaves what it left before,
 * and a setter runs for every write.
 * @module tests/vitests/suites/lifecycle/write-same-value-ownership
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
const PATHS = ["r", "aye.held", "aye.data.cfg.n"];
const WRITER = [
	'import { self } from "@cldmv/slothlet/runtime";',
	"function at(p) {",
	'	const keys = p.split(".");',
	"	const last = keys.pop();",
	"	return [keys.reduce((node, key) => node[key], self), last];",
	"}",
	"export function back(p) {",
	"	const [holder, key] = at(p);",
	"	const own = holder[key];",
	"	holder[key] = own;",
	"}",
	"export function write(p, v) {",
	"	try {",
	"		const [holder, key] = at(p);",
	"		holder[key] = v;",
	'		return "written";',
	"	} catch (error) {",
	"		return error.code;",
	"	}",
	"}",
	""
].join("\n");
const FILES = {
	"base/r.mjs": "export default 1;\n",
	"base/see.mjs": WRITER,
	"A/held.mjs": "export default 1;\n",
	"A/data.mjs": "export const cfg = { n: 1 };\n",
	"A/acc.mjs": "let n = 0;\nexport const box = { get x() { return 1; }, set x(v) { n++; } };\nexport function count() { return n; }\n",
	"B/w.mjs": WRITER,
	"C/w.mjs": WRITER
};

describe.each(CONFIGS)("who owns a member written the value it holds ($mode, $runtime)", (config) => {
	let api = null;
	let root = null;
	let ids = null;

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
		if (root) rmSync(root, { recursive: true, force: true });
		root = null;
	});

	/**
	 * Load the base and the two modules, module B granted to write anywhere.
	 * @returns {Promise<void>}
	 */
	async function boot() {
		root = makeTestTmpDirSync("write-same-value-ownership");
		for (const [file, source] of Object.entries(FILES)) {
			mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
			writeFileSync(path.join(root, file), source);
		}
		api = await slothlet({
			base: path.join(root, "base"),
			...config,
			silent: true,
			permissions: { policy: "allow", rules: [{ caller: "bee.**", target: "**:write", effect: "allow" }] }
		});
		ids = {
			a: await api.slothlet.api.add("aye", path.join(root, "A")),
			b: await api.slothlet.api.add("bee", path.join(root, "B"))
		};
	}

	/**
	 * Read a member by its path.
	 * @param {string} at - The path.
	 * @returns {Promise<*>} The value, or undefined when nothing is there.
	 */
	async function read(at) {
		let node = api;
		const keys = at.split(".");
		const last = keys.pop();
		for (const key of keys) node = node?.[key];
		return await node?.[last];
	}

	/**
	 * Write a member back from the host.
	 * @param {string} at - The path.
	 * @returns {void}
	 */
	function hostBack(at) {
		const keys = at.split(".");
		const last = keys.pop();
		const holder = keys.reduce((node, key) => node[key], api);
		const own = holder[last];
		holder[last] = own;
	}

	it.each(PATHS)("%s keeps its owners when a granted module writes it back", async (at) => {
		await boot();
		await read(at);
		const before = [...(api.slothlet.owner.get(at) ?? [])];
		await api.bee.w.back(at);
		expect([...(api.slothlet.owner.get(at) ?? [])]).toEqual(before);
		await api.slothlet.api.remove(ids.b);
		expect(await read(at)).toBe(1);
		await api.slothlet.api.remove(ids.a);
		expect(await read(at)).toBe(at === "r" ? 1 : undefined);
	});

	it.each(PATHS)("%s written back by the host refuses and takes later writes as before", async (at) => {
		await boot();
		await read(at);
		const before = await api.see.write(at, 1);
		hostBack(at);
		expect(await api.see.write(at, 6)).toBe(before);
		expect(await api.bee.w.write(at, 7)).toBe("written");
		expect(await read(at)).toBe(7);
	});

	it.each(PATHS)("%s written back, by the host or a module, announces nothing", async (at) => {
		await boot();
		await read(at);
		let events = 0;
		api.slothlet.lifecycle.on("impl:changed", () => events++);
		api.slothlet.lifecycle.on("impl:created", () => events++);
		for (let turn = 0; turn < 3; turn++) hostBack(at);
		await api.bee.w.back(at);
		expect(events).toBe(0);
	});

	it.each(PATHS)("%s refuses a module that does not own it, also the value it holds", async (at) => {
		await boot();
		await api.slothlet.api.add("cee", path.join(root, "C"));
		await read(at);
		expect(await api.cee.w.write(at, 1)).toBe("LOOSE_SET_NOT_OWNED");
		expect(await read(at)).toBe(1);
	});

	it("an accessor's setter runs for every write of the value it answers", async () => {
		await boot();
		await api.aye.acc.count();
		const box = api.aye.acc.box;
		const own = await box.x;
		box.x = own;
		box.x = own;
		await api.bee.w.write("aye.acc.box.x", own);
		expect(await api.aye.acc.count()).toBe(3);
	});
});
