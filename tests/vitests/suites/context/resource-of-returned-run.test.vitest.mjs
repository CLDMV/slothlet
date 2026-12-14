/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/resource-of-returned-run.test.vitest.mjs
 *	@Date: 2026-12-14T00:00:00-08:00 (1797235200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-14T00:00:00-08:00 (1797235200)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Module code entering an async resource made in a run runs as its own call in its own run, whether that run is still open or has returned.
 * @description
 * An `AsyncResource` made inside `run({ user: "root" }, …)` is later entered by module code that opened a run of its own
 * (`run({ user: "visitor" }, () => resource.runInAsyncScope(() => context.user))`). That code is not the resource's maker, so it
 * reads its own run's context, after the root run has returned as well as while it is open.
 *
 * Fixture (written at run time): `guest/guest.mjs` exports `enter(resource)`, which opens a run of its own and enters the resource.
 * @module tests/vitests/suites/context/resource-of-returned-run
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { AsyncResource } from "node:async_hooks";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "resource-of-returned-run");

let loads = 0;

/**
 * Write the fixture into a folder of its own.
 * @returns {string} The folder.
 */
function writeFixture() {
	const base = path.join(ROOT, `api-${loads++}`);
	mkdirSync(path.join(base, "guest"), { recursive: true });
	writeFileSync(
		path.join(base, "guest", "guest.mjs"),
		[
			'import { self, context } from "@cldmv/slothlet/runtime";',
			"export function enter(resource) {",
			'\treturn self.slothlet.context.run({ user: "visitor" }, () => resource.runInAsyncScope(() => context.user));',
			"}",
			"export async function enterAfterAwait(resource) {",
			"\tawait null;",
			'\treturn self.slothlet.context.run({ user: "visitor" }, () => resource.runInAsyncScope(() => context.user));',
			"}"
		].join("\n") + "\n"
	);
	return base;
}

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

// The live runtime keeps identity outside Node's async context and pins a resource itself; the async runtime restores the resource's own store.
const CONFIGS = ["eager", "lazy"].map((mode) => ({ mode, runtime: "live" }));

describe.each(CONFIGS)("module code entering a resource of a root run ($mode, $runtime)", ({ mode, runtime }) => {
	/**
	 * Load the fixture.
	 * @returns {Promise<object>} The api.
	 */
	const load = async () => {
		const api = await slothlet({ base: writeFixture(), silent: true, mode, runtime });
		await api.guest;
		return api;
	};

	it.each(["enter", "enterAfterAwait"])("%s runs in its own run once the root run has returned", async (member) => {
		const api = await load();
		try {
			let resource;
			await api.slothlet.context.run({ user: "root" }, () => {
				resource = new AsyncResource("job");
			});
			expect(await api.guest[member](resource)).toBe("visitor");
		} finally {
			await api.shutdown();
		}
	});

	it.each(["enter", "enterAfterAwait"])("%s runs in its own run while the root run is open", async (member) => {
		const api = await load();
		try {
			let release;
			const gate = new Promise((resolve) => {
				release = resolve;
			});
			let made;
			const open = new Promise((resolve) => {
				made = resolve;
			});
			let resource;
			const root = api.slothlet.context.run({ user: "root" }, async () => {
				resource = new AsyncResource("job");
				made();
				await gate;
			});
			await open;
			try {
				expect(await api.guest[member](resource)).toBe("visitor");
			} finally {
				release();
				await root;
			}
		} finally {
			await api.shutdown();
		}
	});
});
