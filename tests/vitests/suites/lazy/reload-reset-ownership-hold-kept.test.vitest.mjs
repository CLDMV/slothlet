/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/reload-reset-ownership-hold-kept.test.vitest.mjs
 *	@Date: 2026-12-19T05:05:06-08:00 (1797685506)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T05:15:37-08:00 (1797686137)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A record below a lazy folder a reload reset without loading it holds its node weakly (#1446). An add
 * under the same module id that is refused and rolled back leaves the record holding it the same way, and a full
 * reload that keeps a member module code created below the folder records its owner holding the node the same way:
 * the record still answers the node while it is held, and does not keep it reachable by itself.
 *
 * @description
 * Fixture (written at run time): a module mounted at `mnt` (id `mnt-mod`) holding `q/w.mjs`, which exports `v()` and an
 * object `box`; a second folder `extra/` holding `w.mjs`. The instance's collision mode is `"error"`. The test loads
 * `mnt.q.w`, rewrites the file, reloads `mnt.q` (which resets the folder without loading it), then adds `extra/` at
 * `mnt.q` under the same module id, which is refused and rolled back. The record of `mnt.q.w` is read straight from the
 * instance's ownership records.
 *
 * Second group: a base folder `ns/a.mjs` whose `make()` sets `self.ns.made` to an object. The test calls `make()`,
 * rewrites the file, reloads `ns` (which resets the folder without loading it), then runs a full reload, and reads the
 * record of `ns.made` before and after it.
 * @module tests/vitests/suites/lazy/reload-reset-ownership-hold-kept
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { resolveWrapper } from "#handlers/unified-wrapper";

const ROOT = path.join(process.cwd(), "tmp", "reload-reset-ownership-hold-kept");
const BASE = path.join(ROOT, "api");
const MOUNT = path.join(ROOT, "mnt");
const EXTRA = path.join(ROOT, "extra");
const FILE = path.join(MOUNT, "q", "w.mjs");
const MODULE_ID = "mnt-mod";

/**
 * The records under the module at a path.
 * @param {object} api - The api.
 * @param {string} apiPath - The path.
 * @returns {object[]} The module's records at the path.
 */
function records(api, apiPath) {
	const ownership = resolveWrapper(api.mnt).____slothlet.handlers.ownership;
	const stack = ownership.pathToModule.get(apiPath) ?? [];
	return stack.filter((entry) => entry.moduleID === MODULE_ID);
}

describe.each([["async"], ["live"]])("%s runtime: a refused add under the module id of a reset folder", (runtime) => {
	let api;

	beforeEach(() => {
		rmSync(ROOT, { recursive: true, force: true });
		mkdirSync(BASE, { recursive: true });
		mkdirSync(path.dirname(FILE), { recursive: true });
		mkdirSync(EXTRA, { recursive: true });
		writeFileSync(path.join(BASE, "root.mjs"), `export function root() {\n\treturn "root";\n}\n`);
		writeFileSync(FILE, `export function v() {\n\treturn "v1";\n}\nexport const box = { mark: "v1" };\n`);
		writeFileSync(path.join(EXTRA, "w.mjs"), `export function v() {\n\treturn "extra";\n}\n`);
	});

	afterEach(async () => {
		await api?.slothlet.shutdown();
		api = null;
		rmSync(ROOT, { recursive: true, force: true });
	});

	it("leaves the record below the folder answering its node through the weak hold it had", async () => {
		api = await slothlet({ base: BASE, runtime, mode: "lazy", silent: true, api: { collision: "error" } });
		await api.slothlet.api.add("mnt", MOUNT, { id: MODULE_ID });
		await api.mnt.q.w;
		const kept = api.mnt.q.w;
		writeFileSync(FILE, `export function v() {\n\treturn "v2";\n}\nexport const box = { mark: "v2" };\n`);
		await api.slothlet.api.reload("mnt.q");
		const [before] = records(api, "mnt.q.w");
		expect(before).toBeDefined();
		expect(typeof Object.getOwnPropertyDescriptor(before, "value").get).toBe("function");
		await expect(api.slothlet.api.add("mnt.q", EXTRA, { id: MODULE_ID })).rejects.toThrow();
		const [after] = records(api, "mnt.q.w");
		expect(after).toBe(before);
		expect(typeof Object.getOwnPropertyDescriptor(after, "value").get).toBe("function");
		expect(resolveWrapper(after.value)).toBe(resolveWrapper(kept));
	});
});

const SELF_BASE = path.join(ROOT, "self-api");
const SELF_FILE = path.join(SELF_BASE, "ns", "a.mjs");

/**
 * The source of `ns/a.mjs` for the second group.
 * @param {string} value - What `f()` returns.
 * @returns {string} The file's source.
 */
function selfSource(value) {
	return `import { self } from "@cldmv/slothlet/runtime";\nexport function f() {\n\treturn "${value}";\n}\nexport function make() {\n\tself.ns.made = { n: 1 };\n}\n`;
}

/**
 * The base module's record at a path, from the instance's current ownership records.
 * @param {object} api - The api.
 * @param {string} apiPath - The path.
 * @returns {object|undefined} The record.
 */
function baseRecord(api, apiPath) {
	const ownership = resolveWrapper(api.ns).____slothlet.handlers.ownership;
	const owner = ownership.getCurrentOwner("ns")?.moduleID;
	return (ownership.pathToModule.get(apiPath) ?? []).find((entry) => entry.moduleID === owner);
}

describe.each([["async"], ["live"]])("%s runtime: a full reload keeping a member created below a reset folder", (runtime) => {
	let api;

	beforeEach(() => {
		rmSync(ROOT, { recursive: true, force: true });
		mkdirSync(path.dirname(SELF_FILE), { recursive: true });
		writeFileSync(SELF_FILE, selfSource("f1"));
	});

	afterEach(async () => {
		await api?.slothlet.shutdown();
		api = null;
		rmSync(ROOT, { recursive: true, force: true });
	});

	it("records the member's owner answering its node through a weak hold", async () => {
		api = await slothlet({ base: SELF_BASE, runtime, mode: "lazy", silent: true });
		await api.ns.a.make();
		const made = api.ns.made;
		writeFileSync(SELF_FILE, selfSource("f2"));
		await api.slothlet.api.reload("ns");
		const before = baseRecord(api, "ns.made");
		expect(before?.source).toBe("created");
		expect(typeof Object.getOwnPropertyDescriptor(before, "value").get).toBe("function");
		await api.slothlet.reload();
		const after = baseRecord(api, "ns.made");
		expect(after?.source).toBe("created");
		expect(typeof Object.getOwnPropertyDescriptor(after, "value").get).toBe("function");
		expect(resolveWrapper(after.value)).not.toBe(null);
		expect(made).toBeDefined();
	});
});
