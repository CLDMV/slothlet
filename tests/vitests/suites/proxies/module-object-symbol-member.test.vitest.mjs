/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/proxies/module-object-symbol-member.test.vitest.mjs
 *	@Date: 2026-12-27T20:04:54-08:00 (1798430694)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:47:02-08:00 (1798825622)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The api follows a change a module makes to a symbol-keyed member of its own exported object, as it
 * follows a string-keyed one (#2511).
 * @module tests/vitests/suites/proxies/module-object-symbol-member
 */

import path from "node:path";
import { rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
const V = Symbol.for("v");
const W = Symbol.for("w");
const SOURCE = `const V = Symbol.for("v");
export const o = { [V]: 1, s: 1 };
export const set = () => { o[V] = 9; o.s = 9; };
export const add = () => { o[Symbol.for("w")] = 9; };
export const drop = () => { delete o[V]; delete o.s; };
export const noop = () => 0;
`;

/** What each step leaves on a plain object, in the order of the steps. */
const STEPS = [
	["set", { v: 9, s: 9, w: undefined, keys: ["s", V] }],
	["add", { v: 9, s: 9, w: 9, keys: ["s", V, W] }],
	["drop", { v: undefined, s: undefined, w: 9, keys: [W] }]
];

const read = (root) => ({ v: root.data.o[V], s: root.data.o.s, w: root.data.o[W], keys: Reflect.ownKeys(root.data.o) });

describe.each(CONFIGS)("a symbol-keyed member a module changes on its own object ($mode, $runtime)", (config) => {
	let api = null;
	let root = null;

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
		if (root) rmSync(root, { recursive: true, force: true });
		root = null;
	});

	/**
	 * Load the module.
	 * @returns {Promise<void>}
	 */
	async function boot() {
		root = makeTestTmpDirSync("module-object-symbol-member");
		writeFileSync(path.join(root, "data.mjs"), SOURCE);
		api = await slothlet({ base: root, ...config, silent: true });
		await api.data.noop();
	}

	it("reads on the api what the object holds", async () => {
		await boot();
		for (const [step, expected] of STEPS) {
			await api.data[step]();
			expect(read(api)).toEqual(expected);
		}
	});

	it("reads it in a run opened afterwards, after a call into the file", async () => {
		await boot();
		for (const [step, expected] of STEPS) {
			await api.data[step]();
			await api.slothlet.context.run.self({}, async (view) => {
				await view.data.noop();
				expect(read(view)).toEqual(expected);
			});
		}
	});
});
