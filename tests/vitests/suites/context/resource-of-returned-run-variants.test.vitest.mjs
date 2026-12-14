/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/resource-of-returned-run-variants.test.vitest.mjs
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
 * @fileoverview Code entering an async resource made in a root run runs as its own call in its own run, whoever made the resource and however it enters.
 * @description
 * An `AsyncResource` made inside `run({ user: "root" }, …)`, by host code or by a leaf (`maker.make()`), is later entered by
 * module code that opened a run of its own. That code is not the resource's maker: it reads its own run's context and its own
 * leaf in `metadata.self()`, entering directly, after an await and from a timer, with the root run open or returned, with
 * permissions off and on. The maker's own code entering the resource keeps the run the resource was made in.
 *
 * Fixture (written at run time): `maker/maker.mjs` makes a resource and enters one; `guest/guest.mjs` opens a run of its
 * own and enters the resource.
 * @module tests/vitests/suites/context/resource-of-returned-run-variants
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { AsyncResource } from "node:async_hooks";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "resource-of-returned-run-variants");

let loads = 0;

/**
 * Write the fixture into a folder of its own.
 * @returns {string} The folder.
 */
function writeFixture() {
	const base = path.join(ROOT, `api-${loads++}`);
	for (const folder of ["guest", "maker", "other"]) mkdirSync(path.join(base, folder), { recursive: true });
	writeFileSync(
		path.join(base, "maker", "maker.mjs"),
		[
			'import { AsyncResource } from "node:async_hooks";',
			'import { context } from "@cldmv/slothlet/runtime";',
			"export function make() {",
			'\treturn new AsyncResource("job");',
			"}",
			"export function reenter(resource) {",
			"\treturn resource.runInAsyncScope(() => context.user);",
			"}"
		].join("\n") + "\n"
	);
	writeFileSync(
		path.join(base, "other", "other.mjs"),
		[
			'import { self, context } from "@cldmv/slothlet/runtime";',
			"export function enter(resource) {",
			'\treturn resource.runInAsyncScope(() => `${context.user}|${self.slothlet.metadata.self().path.join(".")}`);',
			"}"
		].join("\n") + "\n"
	);
	writeFileSync(
		path.join(base, "guest", "guest.mjs"),
		[
			'import { self, context } from "@cldmv/slothlet/runtime";',
			'const read = () => `${context.user}|${self.slothlet.metadata.self().path.join(".")}`;',
			'const inOwnRun = (resource) => self.slothlet.context.run({ user: "visitor" }, () => resource.runInAsyncScope(read));',
			"export function enter(resource) {",
			"\treturn inOwnRun(resource);",
			"}",
			"export async function enterAfterAwait(resource) {",
			"\tawait null;",
			"\treturn inOwnRun(resource);",
			"}",
			"export function viaOther(resource) {",
			'\treturn self.slothlet.context.run({ user: "visitor" }, () => self.other.enter(resource));',
			"}",
			"export function viaSibling(resource) {",
			'\treturn self.slothlet.context.run({ user: "visitor" }, () => self.guest.enterPlain(resource));',
			"}",
			"export function enterPlain(resource) {",
			"\treturn resource.runInAsyncScope(read);",
			"}",
			"export function enterFromTimer(resource) {",
			"\treturn new Promise((resolve, reject) => {",
			"\t\tsetTimeout(() => {",
			"\t\t\ttry {",
			"\t\t\t\tresolve(inOwnRun(resource));",
			"\t\t\t} catch (error) {",
			"\t\t\t\treject(error);",
			"\t\t\t}",
			"\t\t}, 0);",
			"\t});",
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

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
const PERMISSIONS = {
	"permissions off": undefined,
	"permissions on": { mode: "on", policy: "allow", rules: [] }
};
const MAKERS = ["host", "leaf"];
const STATES = ["returned", "open"];

describe.each(CONFIGS)("code entering a resource of a root run ($mode, $runtime)", ({ mode, runtime }) => {
	describe.each(Object.entries(PERMISSIONS))("with %s", (_label, permissions) => {
		/**
		 * Load the fixture.
		 * @returns {Promise<object>} The api.
		 */
		const load = async () => {
			const api = await slothlet({ base: writeFixture(), silent: true, mode, runtime, ...(permissions ? { permissions } : {}) });
			await api.guest;
			await api.maker;
			return api;
		};

		/**
		 * Make a resource in a root run made by `maker`, then call `body` with it, with the root run open or returned.
		 * @param {object} api - The api.
		 * @param {string} maker - "host" or "leaf".
		 * @param {string} state - "returned" or "open".
		 * @param {function(AsyncResource): Promise<*>} body - The work.
		 * @returns {Promise<*>} What `body` answered.
		 */
		const withResource = async (api, maker, state, body) => {
			const make = () => (maker === "leaf" ? api.maker.make() : new AsyncResource("job"));
			if (state === "returned") {
				let resource;
				await api.slothlet.context.run({ user: "root" }, () => {
					resource = make();
				});
				return body(resource);
			}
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
				resource = make();
				made();
				await gate;
			});
			await open;
			try {
				return await body(resource);
			} finally {
				release();
				await root;
			}
		};

		describe.each(MAKERS)("a resource made by %s code", (maker) => {
			it.each(STATES.flatMap((state) => ["enter", "enterAfterAwait", "enterFromTimer"].map((member) => [state, member])))(
				"with the root run %s, %s runs in its own run and as its own leaf",
				async (state, member) => {
					const api = await load();
					try {
						expect(await withResource(api, maker, state, (resource) => api.guest[member](resource))).toBe(`visitor|guest.${member}`);
					} finally {
						await api.shutdown();
					}
				}
			);
		});

		/**
		 * Open two root runs at once, each making a resource with a leaf, and let the first return while the second is open.
		 * @param {object} api - The api.
		 * @param {function(object, object): Promise<void>} body - Called with the resources, with one run returned and one open, then once both have returned.
		 * @returns {Promise<void>}
		 */
		const withTwoRuns = async (api, body) => {
			const gates = {};
			const resources = {};
			const runs = {};
			for (const user of ["root", "other"]) {
				let opened;
				const open = new Promise((resolve) => {
					opened = resolve;
				});
				const gate = new Promise((resolve) => {
					gates[user] = resolve;
				});
				runs[user] = api.slothlet.context.run({ user }, async () => {
					resources[user] = api.maker.make();
					opened();
					await gate;
				});
				await open;
			}
			try {
				gates.root();
				await runs.root;
				await body(resources, "one returned");
			} finally {
				gates.other();
				await runs.other;
			}
			await body(resources, "both returned");
		};

		it("two root runs open at once: the maker entering each resource keeps that resource's own run", async () => {
			const api = await load();
			try {
				await withTwoRuns(api, async (resources) => {
					expect(await api.maker.reenter(resources.root)).toBe("root");
					expect(await api.maker.reenter(resources.other)).toBe("other");
				});
			} finally {
				await api.shutdown();
			}
		});

		it("two root runs open at once: the guest entering each resource runs in its own run", async () => {
			const api = await load();
			try {
				await withTwoRuns(api, async (resources) => {
					expect(await api.guest.enter(resources.root)).toBe("visitor|guest.enter");
					expect(await api.guest.enter(resources.other)).toBe("visitor|guest.enter");
				});
			} finally {
				await api.shutdown();
			}
		});

		it.each([
			["viaOther", "visitor|other.enter"],
			["viaSibling", "visitor|guest.viaSibling"]
		])("a run a module opened keeps it for the code it calls there that enters the resource: %s", async (member, expected) => {
			const api = await load();
			try {
				expect(await withResource(api, "leaf", "returned", (resource) => api.guest[member](resource))).toBe(expected);
			} finally {
				await api.shutdown();
			}
		});

		// A run the host opened is not the module's own: the module's code entering the resource inside it gets nothing of either flow.
		(runtime === "async" ? it : it.skip)(
			"a run the host opened is not kept by the module code that enters the resource inside it",
			async () => {
				const api = await load();
				try {
					expect(
						await withResource(api, "leaf", "returned", (resource) =>
							api.slothlet.context.run({ user: "mallory" }, () => api.guest.enterPlain(resource))
						)
					).toBe("undefined|guest");
				} finally {
					await api.shutdown();
				}
			}
		);

		it.each(STATES)("the maker's own code entering its resource keeps the root run (%s)", async (state) => {
			const api = await load();
			try {
				expect(await withResource(api, "leaf", state, (resource) => api.maker.reenter(resource))).toBe("root");
			} finally {
				await api.shutdown();
			}
		});
	});
});
