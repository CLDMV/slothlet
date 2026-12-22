/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-isolation-getter-only-instance-member.test.vitest.mjs
 *	@Date: 2026-12-19T00:40:48-08:00 (1797669648)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T08:20:10-08:00 (1797956410)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A full-isolation run's write to a class instance's getter-only member refuses (#1686).
 *
 * @description
 * A file's default export is a class instance whose `fixed` member is a getter with no setter (`api/plainbox.mjs`). The
 * getter lives on the class prototype, so outside a run the write refuses with the TypeError plain JavaScript throws.
 * Inside a full-isolation run the same write refuses too (#1500): the run's view inherits the accessor and a getter-only
 * one takes no write, in every configuration.
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { self } from "@cldmv/slothlet/runtime";

const ROOT = path.join(process.cwd(), "tmp", "run-isolation-getter-only-instance-member");
const BASE = path.join(ROOT, "api");

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(BASE, { recursive: true });
	writeFileSync(path.join(BASE, "plainbox.mjs"), "export default new (class { get fixed() { return 7; } })();\n");
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const CONFIGS = [];
for (const mode of ["eager", "lazy"]) for (const runtime of ["async", "live"]) CONFIGS.push({ mode, runtime });

/**
 * Build an instance for a configuration.
 * @param {{mode: string, runtime: string}} config - The configuration.
 * @returns {Promise<object>} The api.
 */
function make({ mode, runtime }) {
	return slothlet({ base: BASE, runtime, mode, silent: true, permissions: { mode: "off" } });
}

describe.each(CONFIGS)("Context > a run's write to a class instance's getter-only member refuses ($mode, runtime $runtime)", (config) => {
	/** @type {object|undefined} */
	let api;

	afterEach(async () => {
		// An instance a test destroyed has no namespace left to shut down.
		await api?.slothlet?.shutdown().catch(() => {});
		api = undefined;
	});

	it("the run's write refuses with the TypeError the same write outside the run throws", async () => {
		api = await make(config);
		expect(api.plainbox.fixed).toBe(7);
		// Outside a run the write refuses: the accessor has no setter.
		expect(() => {
			api.plainbox.fixed = 9;
		}).toThrow(TypeError);
		const outcome = await api.slothlet.context.run({}, () => {
			try {
				self.plainbox.fixed = 9;
			} catch (error) {
				return { thrown: error };
			}
			return { value: self.plainbox.fixed };
		});
		expect(outcome.thrown).toBeInstanceOf(TypeError);
		expect(outcome.value).toBeUndefined();
		expect(api.plainbox.fixed).toBe(7);
	});
});
