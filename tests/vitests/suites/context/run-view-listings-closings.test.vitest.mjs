/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-view-listings-closings.test.vitest.mjs
 *	@Date: 2026-12-22T18:40:25-08:00 (1797993625)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T19:06:27-08:00 (1797995187)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A run view's member listing answers what a plain object's does, and a close of the run's root holds
 * (#2027).
 *
 * @description
 * The prototype a run gives an object and the closing it makes are kept in the object's own record under the
 * framework's own symbols. Those are none of the value's: after a setPrototypeOf, a preventExtensions, a seal or a
 * freeze through the view, its ownKeys and symbols are the plain object's. And a close of the run's root is kept at the
 * root's own record: writes and definitions the root refuses afterwards, as plain JS refuses them, with and without a
 * tree of the run's own, over eager and lazy, async and live, with the permission system absent, off, on and disabled.
 *
 * Fixture: written at `tmp/run-view-listings-closings` by the suite, so the data module and the mounted module are the
 * suite's own.
 * @module tests/vitests/suites/context/run-view-listings-closings
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "run-view-listings-closings");
const BASE = path.join(ROOT, "api");
const EXT = path.join(ROOT, "ext");

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(path.join(BASE, "data"), { recursive: true });
	mkdirSync(EXT, { recursive: true });
	writeFileSync(
		path.join(BASE, "data", "data.mjs"),
		["export const box = { inner: { n: 1 } };", "export function raw() {", "\treturn JSON.stringify({ box });", "}"].join("\n") + "\n"
	);
	writeFileSync(path.join(EXT, "ext.mjs"), "export function ready() {\n\treturn true;\n}\n");
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const json = (x) => JSON.stringify(x);

// The permissions settings: none (no `permissions` config), off (`false`), on (the default-allow policy) and disabled.
const PERMISSIONS = {
	none: null,
	off: false,
	on: { mode: "on", policy: "allow", rules: [] },
	disabled: { mode: "disabled" }
};

const CONFIGS = [];
for (const mode of ["eager", "lazy"]) {
	for (const runtime of ["async", "live"]) {
		for (const permissions of Object.keys(PERMISSIONS)) {
			for (const tree of [false, true]) CONFIGS.push({ mode, runtime, permissions, tree });
		}
	}
}

/**
 * Run a shape on the instance, with a tree of the run's own when the config asks for one.
 * @param {{mode: string, runtime: string, permissions: string, tree: boolean}} config - The config.
 * @param {function(object): *} body - The shape, given the run's view.
 * @returns {Promise<*>} What the shape answered.
 */
async function inRun(config, body) {
	const api = await slothlet({
		base: BASE,
		mode: config.mode,
		runtime: config.runtime,
		silent: true,
		...(PERMISSIONS[config.permissions] === null ? {} : { permissions: PERMISSIONS[config.permissions] })
	});
	try {
		await api.data.raw();
		return await api.slothlet.context.run.self({}, async (v) => {
			if (config.tree) await v.slothlet.api.add("ext1", EXT);
			return body(v);
		});
	} finally {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
	}
}

describe.each(CONFIGS)("a run view's listing and closings — $mode / $runtime / permissions $permissions / tree $tree", (config) => {
	it("a prototype the run gives, then the listing, is the plain object's", async () => {
		const seen = await inRun(config, async (v) => {
			Object.setPrototypeOf(v.data.box, { hi: 1 });
			return [json(Reflect.ownKeys(v.data.box)), Object.getOwnPropertySymbols(v.data.box).length];
		});
		expect(seen).toEqual(['["inner"]', 0]);
	});

	it("a close of a node, then the listing, is the plain object's", async () => {
		const seen = await inRun(config, async (v) => {
			Object.preventExtensions(v.data.box);
			return [json(Reflect.ownKeys(v.data.box)), Object.getOwnPropertySymbols(v.data.box).length];
		});
		expect(seen).toEqual(['["inner"]', 0]);
	});

	it("a seal of a node, then the listing, is the plain object's", async () => {
		const seen = await inRun(config, async (v) => {
			Object.seal(v.data.box);
			return [json(Reflect.ownKeys(v.data.box)), Object.getOwnPropertySymbols(v.data.box).length];
		});
		expect(seen).toEqual(['["inner"]', 0]);
	});

	it("a freeze of a node, then the listing, is the plain object's", async () => {
		const seen = await inRun(config, async (v) => {
			Object.freeze(v.data.box);
			return [json(Reflect.ownKeys(v.data.box)), Object.getOwnPropertySymbols(v.data.box).length];
		});
		expect(seen).toEqual(['["inner"]', 0]);
	});

	/**
	 * What a close of the run's root leaves: the extensibility, and whether a write and a definition are refused as
	 * plain JS refuses them.
	 * @param {function(object): void} close - The closing (`preventExtensions`, `seal` or `freeze`).
	 * @returns {Promise<Array<*>>} `[extensible, write, define]`, a refused change named by its error.
	 */
	const closedRoot = async (close) =>
		inRun(config, async (v) => {
			close(v);
			const extensible = Object.isExtensible(v);
			let write = "no-throw";
			try {
				v.zz = 1;
			} catch (error) {
				write = `!${error.name}`;
			}
			let define = "no-throw";
			try {
				Object.defineProperty(v, "ww", {
					value: 1,
					configurable: true,
					writable: true,
					enumerable: true
				});
			} catch (error) {
				define = `!${error.name}`;
			}
			return [extensible, write, define];
		});

	it("a close of the run's root holds", async () => {
		expect(await closedRoot((v) => Object.preventExtensions(v))).toEqual([false, "!TypeError", "!TypeError"]);
	});

	it("a seal of the run's root holds", async () => {
		expect(await closedRoot((v) => Object.seal(v))).toEqual([false, "!TypeError", "!TypeError"]);
	});

	it("a freeze of the run's root holds", async () => {
		expect(await closedRoot((v) => Object.freeze(v))).toEqual([false, "!TypeError", "!TypeError"]);
	});
});
