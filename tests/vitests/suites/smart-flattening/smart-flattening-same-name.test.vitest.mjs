/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/smart-flattening/smart-flattening-same-name.test.vitest.mjs
 *	@Date: 2026-10-08T00:00:00-07:00 (1791442800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-29T13:53:12-08:00 (1798581192)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview Same-named files and folders compose the same api in eager and lazy mode (#583).
 *
 * @description
 * The rules (docs/API-RULES.md):
 * - A file named after its folder flattens into it: a default export becomes the folder itself,
 *   with the other files as properties (Rule 8); named exports become the folder's members (Rule 1).
 * - A FOLDER named after its parent stays a nested namespace when anything else sits beside it. When it is its
 *   parent's only entry the two are one level (Rule 22, #743). (An `api.add` mount also hoists a same-named direct
 *   child, Rule 13.)
 * - A sibling file is never dropped.
 *
 * Each fixture is `api_tests/smart_flatten/api_smart_flatten_same_name_<case>`; every leaf returns its
 * own api path, so a call proves the leaf sits where the shape says.
 *
 * @module tests/vitests/suites/smart-flattening/smart-flattening-same-name
 */

import { describe, it, expect, afterEach } from "vitest";
import path from "node:path";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs, TEST_DIRS } from "../../setup/vitest-helper.mjs";

/** Root-level keys the framework adds itself. */
const FRAMEWORK_ROOT_KEYS = new Set(["slothlet", "shutdown", "destroy", "initialize"]);

/**
 * Load every node, then list each api path with its kind: `fn` (callable), `ns` (namespace) or the
 * JSON of a primitive.
 * @param {object} api - Composed api.
 * @returns {Promise<string[]>} `"<path> : <kind>"` entries, sorted.
 */
async function shapeOf(api) {
	const out = [];
	const walk = async (node, at, depth) => {
		await node;
		if (at) {
			const callable =
				typeof node === "function" && (api.slothlet.node(node).callable === undefined ? true : api.slothlet.node(node).callable === true);
			const kind =
				typeof node === "function" ? (callable ? "fn" : "ns") : node !== null && typeof node === "object" ? "ns" : JSON.stringify(node);
			out.push(`${at} : ${kind}`);
		}
		if (node === null || (typeof node !== "object" && typeof node !== "function")) return;
		for (const key of Object.keys(node)) {
			if (key.startsWith("_") || (depth === 0 && FRAMEWORK_ROOT_KEYS.has(key))) continue;
			await walk(node[key], at ? `${at}.${key}` : key, depth + 1);
		}
	};
	await walk(api, "", 0);
	return out.sort();
}

/**
 * Fixture → expected shape, and the calls (api path → return value) that prove placement.
 * @type {Record<string, {shape: string[], calls: Record<string, string>}>}
 */
const CASES = {
	// s/s.mjs (named getService) + s/s/worker.mjs
	a: {
		shape: ["s : ns", "s.getService : fn", "s.s : ns", "s.s.worker : ns", "s.s.worker.doWork : fn"],
		calls: { "s.getService": "s.getService", "s.s.worker.doWork": "s.s.worker.doWork" }
	},
	// s/s.mjs (default s + named extra) + s/s/worker.mjs
	b: {
		shape: ["s : fn", "s.extra : fn", "s.s : ns", "s.s.worker : ns", "s.s.worker.doWork : fn"],
		calls: { s: "s", "s.extra": "s.extra", "s.s.worker.doWork": "s.s.worker.doWork" }
	},
	// s/other.mjs + s/s/worker.mjs
	c: {
		shape: ["s : ns", "s.other : fn", "s.s : ns", "s.s.worker : ns", "s.s.worker.doWork : fn"],
		calls: { "s.other": "s.other", "s.s.worker.doWork": "s.s.worker.doWork" }
	},
	// s/s.mjs (named s + version) + s/helper.mjs
	d: {
		shape: ["s : ns", "s.helper : ns", "s.helper.fmt : fn", "s.s : fn", 's.version : "1"'],
		calls: { "s.s": "s.s", "s.helper.fmt": "s.helper.fmt" }
	},
	// s/s.mjs (default s) + s/helper.mjs
	e: {
		shape: ["s : fn", "s.helper : ns", "s.helper.fmt : fn"],
		calls: { s: "s", "s.helper.fmt": "s.helper.fmt" }
	},
	// s/s/worker.mjs: the outer folder holds only the same-named folder, so the two are one level (#743)
	f: {
		shape: ["s : ns", "s.worker : ns", "s.worker.doWork : fn"],
		calls: { "s.worker.doWork": "s.worker.doWork" }
	},
	// s/s.mjs (only named s) + s/helper.mjs
	g: {
		shape: ["s : ns", "s.helper : ns", "s.helper.fmt : fn", "s.s : fn"],
		calls: { "s.s": "s.s", "s.helper.fmt": "s.helper.fmt" }
	},
	// s/s.mjs (named object s = { a }) + s/helper.mjs
	h: {
		shape: ["s : ns", "s.a : fn", "s.helper : ns", "s.helper.fmt : fn"],
		calls: { "s.a": "s.a", "s.helper.fmt": "s.helper.fmt" }
	},
	// s/s.mjs (only named s), alone in its folder
	i: {
		shape: ["s : fn"],
		calls: { s: "s" }
	}
};

describe.each(getMatrixConfigs())("same-named files and folders (#583) > $name", ({ config }) => {
	let api;

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	describe.each(Object.entries(CASES))("case %s", (name, { shape, calls }) => {
		it("composes the documented shape", async () => {
			api = await slothlet({ ...config, base: path.join(TEST_DIRS.SMART_FLATTEN, `api_smart_flatten_same_name_${name}`) });
			for (const [apiPath, expected] of Object.entries(calls)) {
				const fn = apiPath.split(".").reduce((node, key) => node[key], api);
				expect(await fn(), apiPath).toBe(expected);
			}
			expect(await shapeOf(api)).toEqual([...shape].sort());
		});
	});
});

/**
 * A sibling file and a self-named file's single named object both supply `s.a` (#583 review). The
 * sibling is composed first, so it is the existing side: it wins the conflict under every mode but
 * `merge-replace` (the incoming object wins) and `replace` (the object replaces the folder's members).
 * @type {Record<string, {a: string, keys: string[]}>}
 */
const SIBLING_CONFLICT = {
	merge: { a: "sibling-a", keys: ["a", "b"] },
	"merge-replace": { a: "object-a", keys: ["a", "b"] },
	replace: { a: "object-a", keys: ["a", "b"] },
	skip: { a: "sibling-a", keys: ["a", "b"] }
};

describe.each(getMatrixConfigs())("self-named object vs sibling conflict (#583 review) > $name", ({ config }) => {
	let api;

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	it.each(Object.entries(SIBLING_CONFLICT))("collision.initial %s", async (initial, { a, keys }) => {
		api = await slothlet({
			...config,
			base: path.join(TEST_DIRS.SMART_FLATTEN, "api_smart_flatten_same_name_j"),
			api: { collision: { mode: { initial } } }
		});
		expect(await api.s.a()).toBe(a);
		expect(await api.s.b()).toBe("object-b");
		await api.s;
		expect(Object.keys(api.s).sort()).toEqual(keys);
	});
});

/**
 * An object default and a named export of the same key resolve by collision mode (#421, #587):
 * `merge` / `skip` keep the default's key, `warn` / `replace` / `merge-replace` let the named export
 * overwrite it, and `error` throws. The module's own default object is never mutated.
 * @type {Record<string, string|null>}
 */
const DEFAULT_CONFLICT = {
	merge: "default-init",
	skip: "default-init",
	warn: "named-init",
	replace: "named-init",
	"merge-replace": "named-init",
	error: null
};

describe.each(getMatrixConfigs())("object default vs a same-named named export (#587) > $name", ({ config }) => {
	let api;

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	/**
	 * Compose, then return the node holding the module, or the thrown error.
	 * @param {string} initial - collision mode for the build and for api.add.
	 * @param {"folder"|"mount"|"plain"} shape - Which fixture.
	 * @returns {Promise<object>} `{ node }` or `{ error }`.
	 */
	const compose = async (initial, shape) => {
		const collision = { mode: { initial, api: initial } };
		try {
			if (shape === "mount") {
				api = await slothlet({
					...config,
					silent: true,
					api: {
						collision
					},
					base: path.join(TEST_DIRS.SMART_FLATTEN, "api_smart_flatten_same_name_i")
				});
				await api.slothlet.api.add("plugin", path.join(TEST_DIRS.SMART_FLATTEN, "api_smart_flatten_addapi_conflict_mount"));
				await api.plugin;
				return { node: api.plugin };
			}
			const base = shape === "folder" ? "api_smart_flatten_addapi_conflict" : "api_smart_flatten_object_default_conflict";
			api = await slothlet({ ...config, silent: true, api: { collision }, base: path.join(TEST_DIRS.SMART_FLATTEN, base) });
			const node = shape === "folder" ? api.addapi : api.cfg;
			await node;
			// Lazy defers a module's load until first access; touch a member so its import runs here.
			await node.run();
			return { node };
		} catch (error) {
			return { error };
		}
	};

	describe.each(["folder", "mount", "plain"])("%s", (shape) => {
		it.each(Object.entries(DEFAULT_CONFLICT))("collision %s", async (initial, expected) => {
			const { node, error } = await compose(initial, shape);
			if (expected === null) {
				expect(error?.message).toMatch(/COLLISION_DEFAULT_EXPORT_ERROR/);
				return;
			}
			expect(error).toBeUndefined();
			const init = typeof node.init === "function" ? await node.init() : node.init;
			expect(init).toBe(expected);
			expect(node.label).toBe("plugin-label");
			expect(await node.run()).toBe("named-run");
			// The module's own default object keeps exactly its own keys.
			expect(await node.snapshot()).toBe("init,label");
		});
	});
});
