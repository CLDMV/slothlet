/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/lazy-held-then-read-rules.test.vitest.mjs
 *	@Date: 2026-12-12T03:00:00-08:00 (1797073200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T03:00:00-08:00 (1797073200)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A `then` written on a folder before it loads is read under the reader's own rules (#1260).
 *
 * @description
 * One leaf writes a `then` that is no function onto a folder still to load; another leaf, which a rule refuses that member,
 * reads it: directly, through an object inheriting from the folder, and after an await of the folder. The read is refused
 * as the loaded folder's is, before the load and after it, whichever leaf wrote the value. The writer, the host and a leaf of
 * the reader's own module that no rule names read the value. Every expected answer is eager's.
 * @module tests/vitests/suites/lazy/lazy-held-then-read-rules
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const BASE = resolve("api_tests/api_test_held_then_reads");

const matrix = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
const FOLDERS = [
	{ name: "ns.inner", path: "ns.inner", load: (api) => api.ns.inner.zeta() },
	{ name: "ns.w", path: "ns.w", load: (api) => api.ns.w.other() },
	{ name: "ns.plug", path: "ns.plug", load: (api) => api.ns.plug.more() }
];
const HOWS = ["direct", "heir", "await"];
const VALUES = [5, "x"];

let api;
afterEach(async () => {
	await api?.shutdown?.();
	api = null;
});

/**
 * Build with the rule, and let the writer write.
 * @param {object} options - The mode and the runtime.
 * @param {Array<object>} rules - The rules.
 * @param {object} folder - The folder.
 * @param {*} value - The `then` to write.
 * @returns {Promise<object>} The api.
 */
async function build({ mode, runtime }, rules, folder, value) {
	api = await slothlet({ base: BASE, mode, runtime, silent: true, permissions: { mode: "on", policy: "allow", rules } });
	await api.leaves.writer.write(folder.path, value);
	return api;
}

/**
 * What a read answers: the value, or the code of the error it threw.
 * @param {function(): Promise<*>} read - The read.
 * @returns {Promise<*>} The answer.
 */
async function answer(read) {
	try {
		return await read();
	} catch (error) {
		return error?.code ?? error?.name;
	}
}

const refuse = (target) => [{ caller: "leaves.denied.read", target, effect: "deny" }];

describe.each(matrix)("a held then is read under the reader's own rules ($mode, $runtime)", (config) => {
	describe.each(FOLDERS)("$name", (folder) => {
		describe.each([`${folder.path}.then`, `${folder.path}.then:read`, `${folder.path}.**`, `${folder.path}.**:read`])("a rule on %s", (target) => {
			it.each(VALUES)("refuses the leaf it names, directly, through an heir and after an await, before and after the load (%s)", async (value) => {
				await build(config, refuse(target), folder, value);
				const read = async () => Object.fromEntries(await Promise.all(HOWS.map(async (how) => [how, await answer(() => api.leaves.denied.read(folder.path, how))])));
				const refused = { direct: "PERMISSION_DENIED", heir: "PERMISSION_DENIED", await: "PERMISSION_DENIED" };
				expect(await read()).toEqual(refused);
				await folder.load(api);
				expect(await read()).toEqual(refused);
			});
		});

		it.each(VALUES)("is read by the leaf that wrote it and by a leaf of the reader's module no rule names, and by the host once it loads (%s)", async (value) => {
			await build(config, refuse(`${folder.path}.**`), folder, value);
			expect(await api.leaves.writer.read(folder.path)).toBe(value);
			expect(await api.leaves.allowed.read(folder.path)).toBe(value);
			expect(await api.leaves.denied.readOk(folder.path, "direct")).toBe(value);
			await folder.load(api);
			expect(await api.leaves.denied.readOk(folder.path, "direct")).toBe(value);
			expect(folder.path.split(".").reduce((node, key) => node[key], api).then).toBe(value);
		});
	});
});
