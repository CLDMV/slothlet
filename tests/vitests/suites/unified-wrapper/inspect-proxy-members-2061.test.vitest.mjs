/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/unified-wrapper/inspect-proxy-members-2061.test.vitest.mjs
 *	@Date: 2026-12-23T00:00:00-08:00 (1798012800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-24T05:44:54+00:00 (1798091094)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The host's print of a node over a module's own Proxy: the plain Proxy's print, then the node's other
 * members, and no trap of the Proxy run (#2061).
 * @module tests/vitests/suites/unified-wrapper/inspect-proxy-members-2061
 */

import util from "node:util";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect, afterEach, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";

const ROOT = makeTestTmpDirSync("inspect-proxy-members-2061");
const BASE = join(ROOT, "api");
const ADDED = join(ROOT, "added");

/** A handler that counts every trap the print would run. */
const COUNTED = `new Proxy({}, { get: (t, trap) => (...args) => {
	globalThis.__traps2061 = (globalThis.__traps2061 ?? 0) + 1;
	return Reflect[trap](...args);
} })`;

const TARGETS = {
	none: "{ a: 1 }",
	one: "{ a: 1 }",
	several: "{ a: 1 }",
	arr: "[1, 2]",
	accessor: "{ get g() { globalThis.__traps2061 = 1000; return 1; } }",
	symbol: '{ [Symbol.for("k")]: 1 }'
};
const BESIDE = {
	none: {},
	one: { log: 5 },
	several: { log: 5, more: "two", other: [3] },
	arr: { log: 5 },
	accessor: { log: 5 },
	symbol: { log: 5 }
};

beforeAll(() => {
	mkdirSync(BASE, { recursive: true });
	mkdirSync(ADDED, { recursive: true });
	for (const [name, target] of Object.entries(TARGETS)) {
		const named = Object.entries(BESIDE[name]).map(([key, value]) => `export const ${key} = ${JSON.stringify(value)};\n`);
		writeFileSync(join(BASE, `${name}.mjs`), `${named.join("")}export default new Proxy(${target}, ${COUNTED});\n`);
	}
	writeFileSync(join(ADDED, "deep.mjs"), "export const value = 7;\n");
});
afterAll(() => rmSync(ROOT, { recursive: true, force: true }));

/**
 * The plain Proxy a fixture's default is.
 * @param {string} name - The fixture.
 * @returns {object} A Proxy over a fresh target of the same source.
 */
const twinOf = (name) => new Proxy(new Function(`return (${TARGETS[name]});`)(), {});

/**
 * What the node's print should be.
 * @param {string} name - The fixture.
 * @param {object} beside - The members the node holds beside the Proxy.
 * @param {object} [options] - Print options.
 * @returns {string} The text.
 */
function expected(name, beside, options) {
	const text = util.inspect(twinOf(name), options);
	return Object.keys(beside).length === 0 ? text : `${text} ${util.inspect(beside, options)}`;
}

const CONFIGS = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) => ["off", "on"].map((permissions) => ({ mode, runtime, permissions })))
);

describe.each(CONFIGS)(
	"a module's own Proxy node printed with its members $mode/$runtime/$permissions",
	({ mode, runtime, permissions }) => {
		let api;

		afterEach(async () => {
			await api?.slothlet.shutdown();
			api = null;
			delete globalThis.__traps2061;
		});

		/**
		 * Build the instance with every node loaded and the trap count cleared.
		 * @returns {Promise<object>} The api.
		 */
		async function make() {
			api = await slothlet({
				base: BASE,
				mode,
				runtime,
				silent: true,
				...(permissions === "on" ? { permissions: { mode: "on", policy: "allow", rules: [] } } : {})
			});
			for (const name of Object.keys(TARGETS)) await api[name];
			delete globalThis.__traps2061;
			return api;
		}

		it.each(Object.keys(TARGETS))("%s: the plain Proxy's print, then the other members, no trap run", async (name) => {
			await make();
			const beside = Object.fromEntries(
				Object.keys(BESIDE[name])
					.sort()
					.map((key) => [key, BESIDE[name][key]])
			);
			expect(util.inspect(api[name])).toBe(expected(name, beside));
			expect(util.inspect(api[name], { colors: true })).toBe(expected(name, beside, { colors: true }));
			expect(globalThis.__traps2061).toBeUndefined();
		});

		it("shows a module added below the node later", async () => {
			await make();
			await api.slothlet.api.add("one.sub", ADDED);
			const sub = api.one.sub;
			void sub.value;
			delete globalThis.__traps2061;
			expect(util.inspect(api.one)).toBe(expected("one", { log: 5, sub }));
			expect(globalThis.__traps2061).toBeUndefined();
		});

		it("hands an inspect the caller passes nothing", async () => {
			await make();
			const given = [];
			const answer = api.one[util.inspect.custom](2, {}, (value) => {
				given.push(value);
				return "OWN";
			});
			expect(typeof answer).toBe("string");
			expect(given).toEqual([]);
		});
	}
);
