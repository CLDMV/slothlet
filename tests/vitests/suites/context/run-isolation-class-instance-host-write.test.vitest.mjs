/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-isolation-class-instance-host-write.test.vitest.mjs
 *	@Date: 2026-12-19T00:40:48-08:00 (1797669648)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T01:25:26-08:00 (1797672326)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A full-isolation run's write to a class-instance member stays in the run, also when the host wrote that
 * member through `api` before the run (#1625).
 *
 * @description
 * A file's default export is a class instance (`api/plainbox.mjs`: `store = 1`, `who()`). The host writes a distinct
 * value, `api.plainbox.store = 5`, before `run()`, then inside the run `self.plainbox.store = 9`. The write is the run's:
 * the run reads its value back, and the instance still holds the host's 5 — a value the run's 9 cannot be mistaken for.
 * A run without the host write behaves the same, and a plain object data leaf (`api/holder.mjs`) keeps its run write out
 * of the instance with the host write too.
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { self } from "@cldmv/slothlet/runtime";

const ROOT = path.join(process.cwd(), "tmp", "run-isolation-class-instance-host-write");
const BASE = path.join(ROOT, "api");

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(BASE, { recursive: true });
	writeFileSync(path.join(BASE, "plainbox.mjs"), "export default new (class { store = 1; who() { return this; } })();\n");
	writeFileSync(path.join(BASE, "holder.mjs"), "export const holder = { store: 1 };\n");
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const CONFIGS = [];
for (const mode of ["eager", "lazy"]) for (const permissions of ["off", "on"]) CONFIGS.push({ mode, permissions });

/**
 * Build an instance for a configuration.
 * @param {{mode: string, permissions: string}} config - The configuration.
 * @returns {Promise<object>} The api.
 */
function make({ mode, permissions }) {
	const perms = permissions === "off" ? { permissions: { mode: "off" } } : { permissions: { mode: "on", policy: "allow", rules: [] } };
	return slothlet({ base: BASE, runtime: "async", mode, silent: true, ...perms });
}

describe.each(CONFIGS)(
	"Context > a full-isolation run's write to a class-instance member stays in the run ($mode, permissions $permissions)",
	(config) => {
		/** @type {object|undefined} */
		let api;

		afterEach(async () => {
			// An instance a test destroyed has no namespace left to shut down.
			await api?.slothlet?.shutdown().catch(() => {});
			api = undefined;
		});

		it("the host's write before the run does not let the run's write reach the instance", async () => {
			api = await make(config);
			api.plainbox.store = 5;
			expect(api.plainbox.store).toBe(5);
			const seen = await api.slothlet.context.run({}, () => {
				self.plainbox.store = 9;
				return self.plainbox.store;
			});
			expect(seen).toBe(9);
			expect(api.plainbox.store).toBe(5);
		});

		it("without the host write the instance stays as it was", async () => {
			api = await make(config);
			const seen = await api.slothlet.context.run({}, () => {
				self.plainbox.store = 9;
				return self.plainbox.store;
			});
			expect(seen).toBe(9);
			expect(api.plainbox.store).toBe(1);
		});

		it("a plain object data leaf with the host write stays isolated as well", async () => {
			api = await make(config);
			api.holder.store = 5;
			expect(api.holder.store).toBe(5);
			const seen = await api.slothlet.context.run({}, () => {
				self.holder.store = 9;
				return self.holder.store;
			});
			expect(seen).toBe(9);
			expect(api.holder.store).toBe(5);
		});
	}
);
