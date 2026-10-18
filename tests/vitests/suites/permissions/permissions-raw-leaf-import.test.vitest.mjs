/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: /tests/vitests/suites/permissions/permissions-raw-leaf-import.test.vitest.mjs
 *	@Date: 2026-10-17T21:13:43-07:00 (1792296823)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-10-18T09:05:57-07:00 (1792339557)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A raw import of another leaf's file is gated like a call through `self` (#626).
 *
 * @description
 * A leaf is reached through `self`, where the permission gate sees who is calling. A file of the instance can
 * also `import` another leaf's file directly, which used to hand it the leaf's real function: called directly it
 * skipped the gate, and handed to a leaf of the callee — bare, bound, behind a getter or a Proxy — it ran inside
 * that leaf's call with that leaf's rights.
 *
 * Under Node, slothlet's loader hooks serve such an import a shim of the leaf's file. The shim re-exports the
 * module instance the api runs, so its state and live bindings stay shared, and replaces each exported function
 * (and each object holding functions) with one that calls the leaf through the api as the importing file: the
 * same gate as `self`, and the importer's rights travel with the function wherever it is handed. Every leaf file
 * is gated this way, a sibling in the same folder included; shared code and state belong in helper files outside
 * the api tree, which stay real imports.
 *
 * Leaves load through one of two paths: Node's loader hooks, or — under vitest, and for any vite user — vite's
 * module graph with slothlet's vite plugin. The same scenario runs on both: in a plain Node child process, and
 * in this test's own vite graph. Each case is asserted for every mode × runtime × hooks combination on both
 * paths, and the two must report identical outcomes, so the paths cannot drift apart.
 */

import { describe, it, expect, beforeAll } from "vitest";
import slothlet from "@cldmv/slothlet";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { existsSync } from "node:fs";
import { instanceImportsPluginHooks, queryParams, viteLeafShimSource } from "@cldmv/slothlet/helpers/instance-imports";
import { TEST_DIRS } from "../../setup/vitest-helper.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const FIXTURE = path.resolve(TEST_DIRS.API_TEST_RAW_LEAF_IMPORT, "..");
const NATIVE_PROBE = path.join(FIXTURE, "native-probe.mjs");
const DENIED = "PERMISSION_DENIED";

const CONFIGS = [];
for (const mode of ["eager", "lazy"]) {
	for (const runtime of ["async", "live"]) {
		for (const hook of [true, false]) CONFIGS.push({ key: `${mode}/${runtime}/hook:${hook}` });
	}
}

/**
 * Outcomes by path, then by configuration.
 * @type {{native: Record<string, object>, vite: Record<string, object>}}
 */
const outcomes = {};

beforeAll(async () => {
	const result = spawnSync(process.execPath, ["--conditions=slothlet-dev", NATIVE_PROBE], { cwd: REPO_ROOT, encoding: "utf8" });
	if (result.status !== 0) throw new Error(`native probe failed (${result.status}):\n${result.stderr}`);
	outcomes.native = JSON.parse(result.stdout.trim().split("\n").pop());
	const { runScenario } = await import(pathToFileURL(path.join(FIXTURE, "scenario.mjs")).href);
	outcomes.vite = await runScenario(
		slothlet,
		(tag) => import(`${pathToFileURL(path.join(FIXTURE, "api/callee/ops.mjs")).href}?host=${tag}`)
	);
}, 240_000);

describe("Permissions > raw leaf imports (#626) > loader paths", () => {
	it("reports identical outcomes through Node's loader hooks and through vite", () => {
		expect(outcomes.vite).toEqual(outcomes.native);
	});
});

const PATHS = [];
for (const { key } of CONFIGS) for (const loader of ["native", "vite"]) PATHS.push({ key, loader });

describe.each(PATHS)("Permissions > raw leaf imports (#626) > $loader > $key", ({ key, loader }) => {
	/**
	 * This configuration's outcomes on this path.
	 * @returns {object} The outcomes.
	 */
	const r = () => outcomes[loader][key];

	it("denies the guarded call through self, the baseline every raw route must match", () => {
		expect(r().viaSelf).toBe(DENIED);
	});

	it("denies a raw import called directly", () => {
		expect(r().direct).toBe(DENIED);
	});

	it("denies a raw import handed to a leaf of the callee", () => {
		expect(r().handoff).toBe(DENIED);
	});

	it("denies a bound raw import, called directly or handed over", () => {
		expect(r().boundDirect).toBe(DENIED);
		expect(r().bound).toBe(DENIED);
	});

	it("denies a raw import handed over behind a getter or a Proxy", () => {
		expect(r().getter).toBe(DENIED);
		expect(r().proxied).toBe(DENIED);
	});

	it("denies a function of a raw-imported default object", () => {
		expect(r().defaultObject).toBe(DENIED);
	});

	it("denies constructing a raw-imported class", () => {
		expect(r().construct).toBe(DENIED);
	});

	it("denies a raw import handed out to the host", () => {
		expect(r().hostLeak).toBe(DENIED);
	});

	it("denies a method a raw-imported class instance inherits, a function in a raw-imported array, and one in a raw-imported let", () => {
		expect(r().classMethod).toBe(DENIED);
		expect(r().arrayFunction).toBe(DENIED);
		expect(r().letFunction).toBe(DENIED);
	});

	it("gates leaves that import each other in a cycle", () => {
		expect(r().cycle).toEqual([DENIED, "open:first"]);
	});

	it("gates a leaf whose import graph awaits at top level (slothlet's runtime)", () => {
		expect(r().selfLeaf).toBe(true);
	});

	it("still runs a raw-imported function the importer may call", () => {
		expect(r().allowed).toBe("ran");
	});

	it("gates an import served before the api has built its target", () => {
		expect(r().early).toBe(DENIED);
	});

	it("gates a sibling leaf's import of a leaf in the same folder", () => {
		expect(r().siblingDirect).toBe(DENIED);
		expect(r().siblingAllowed).toBe("ran");
	});

	it("gates a CommonJS leaf imported by an ES module, required by a CommonJS sibling, and an ES module leaf required from CommonJS", () => {
		expect(r().commonJS).toBe(DENIED);
		expect(r().commonJSAllowed).toBe("open");
		expect(r().cjsSiblingDirect).toBe(DENIED);
		expect(r().cjsSiblingAllowed).toBe("open");
		expect(r().cjsRequiresEsm).toBe(DENIED);
	});

	it("shares the module instance the api runs, with live bindings for data", () => {
		expect(r().state).toEqual({ count: 2, limit: 3 });
	});

	it("keeps a non-leaf helper a real, shared import", () => {
		expect(r().shared).toEqual([1, 1]);
	});

	it("gates a helper's import as the leaf calling into the helper", () => {
		expect(r().viaRelay).toBe(DENIED);
		expect(r().trustedRelay).toBe("secret:3");
	});

	it("keeps every leaf that imports a helper as the floor when the helper's copy is handed on", () => {
		expect(r().relayHandoff).toBe(DENIED);
	});

	it("leaves a host import of a leaf file alone: the host gets its own plain copy, not the instance's", () => {
		expect(r().hostImport).toEqual(["secret:1", 3]);
	});

	it("gates a leaf import inside an api.slothlet.api.add mount, sharing the mount's module instance", () => {
		expect(r().mount).toEqual([DENIED, "mount-secret", 1]);
	});

	it("runs every raw route through the api when permissions are off", () => {
		expect(r().unrestricted).toEqual(["secret:1", "secret:2", ["cjs-secret"], "cjs-secret", "key", "queried", "stepped", "handled"]);
	});

	it("refuses a leaf called while an eager build loads its importer; a lazy api answers once it has built the target", () => {
		expect(r().topLevel).toBe(key.startsWith("eager") ? "MODULE_IMPORT_FAILED:LEAF_IMPORT_UNRESOLVED" : "built");
	});

	it("denies every name a function is exported under", () => {
		expect(r().aliases).toEqual([DENIED, DENIED, DENIED]);
	});

	it("denies the guarded function through every object shape: getter, descriptor, symbol, hidden, Map, depth, own property, static, prototype", () => {
		expect(r().shapes).toEqual({
			getter: DENIED,
			descriptor: DENIED,
			symbol: DENIED,
			hidden: DENIED,
			map: DENIED,
			deep: DENIED,
			fnProperty: DENIED,
			staticMethod: DENIED,
			prototypeCall: DENIED,
			prototypeConstructor: DENIED
		});
	});

	it("never hands out raw a function assigned to an exported let after load, sync or on a later turn", () => {
		expect(r().lateLet).toEqual(["not raw", "not raw"]);
	});

	it("gates the leaf whatever query, hash or specifier form names it", () => {
		expect(r().queryForms).toEqual({
			module: DENIED,
			reload: DENIED,
			otherInstance: DENIED,
			apiOwn: DENIED,
			hash: DENIED,
			absolute: DENIED
		});
	});

	it("gates a leaf reached through a package #imports entry", () => {
		expect(r().subpathImport).toBe(DENIED);
	});

	it("fails closed on a source a naive scan misreads", () => {
		expect(r().tricky).toEqual(["not raw", "not raw"]);
	});

	it("gates a leaf required outside any load: a CommonJS leaf requiring when called, and createRequire() in an ES module", () => {
		expect(r().lateRequires).toEqual([DENIED, DENIED]);
	});

	it("evaluates a CommonJS leaf once: a raw import reaches the copy the api runs", () => {
		expect(r().cjsEvaluations).toBe(1);
	});

	it("keeps the host's own require of a leaf the plain module after leaves required it", () => {
		expect(r().hostRequire).toBe("key");
		expect(r().hostRequireAfter).toBe("cjs-secret");
	});

	it("gates an api base reached through a symbolic link", () => {
		expect(r().symlinkedBase).toBe(DENIED);
	});

	it("refuses a function the importer sets on a view, rather than calling it with the leaf's raw value as this", () => {
		expect(r().setOnView).toEqual({ thisOfAdded: DENIED, added: DENIED });
	});

	it("exposes no raw leaf value through slothlet's process-wide state or require.cache", () => {
		expect(r().processState).toEqual({
			leafShim: { url: "none", read: "not raw", second: "LEAF_IMPORT_CLAIMED" },
			namespaces: "not raw",
			requireCJS: "not raw",
			requireESM: "not raw",
			requireCacheNonce: "not raw"
		});
	});

	it("hands no replaced built-in the leaf's raw value", () => {
		expect(r().replacedBuiltins).toBe("not raw");
	});

	it("answers instanceof for subclasses of an imported class as plain JS does", () => {
		expect(r().subclasses).toEqual([true, true, true, true, true]);
	});

	it("refreshes an exported let the leaf sets during a call the host made through the api", () => {
		expect(r().letAfterHostCall).toBe("client");
	});

	it("never lets a helper import pinned to another instance reach that instance's leaves ungated", () => {
		expect(r().crossInstance).toBe("not raw");
	});

	it("gates the this an engine method hands a callback", () => {
		expect(r().engineThis).toBe(DENIED);
	});

	it("decides what is an engine method from built-ins captured at load, not from Function.prototype.toString or RegExp", () => {
		expect(r().patchedNative).toEqual({ method: DENIED, prototype: DENIED });
	});

	it("never serves a leaf raw to a data: module or a Function-made import()", () => {
		expect(r().untaggedImports).toEqual({ dataApiOwn: "not raw", dataFresh: "not raw", functionImport: "not raw" });
	});

	it("answers instanceof through a class's own or inherited Symbol.hasInstance", () => {
		expect(r().customInstanceof).toEqual([true, false, true]);
	});

	it("never calls the importer's own function with the leaf's values, stored through a setter or nested in an object", () => {
		expect(r().foreignRoutes).toEqual({ descriptorSetter: DENIED, nestedForeign: DENIED });
	});

	it("refuses a string conversion it cannot make yet rather than returning a promise, and makes it once it can", () => {
		expect(r().toStringAtLoad).toBe("LEAF_IMPORT_UNRESOLVED");
		expect(r().toStringNow).toBe("named");
	});

	it("refreshes an exported let the leaf sets while the host constructs one of its classes", () => {
		expect(r().letAfterHostConstruct).toBe("made");
	});

	it("keeps gating after a full reload", () => {
		expect(r().afterReload).toEqual([DENIED, "ran"]);
	});
});

describe("Permissions > raw leaf imports (#626) > vite plugin ids", () => {
	const hooks = instanceImportsPluginHooks();

	/**
	 * Resolve `source` from `importer` through the plugin, with vite's resolver answering `resolvedId`.
	 * @param {string} source - The specifier.
	 * @param {string} importer - The importer's id.
	 * @param {string} resolvedId - What vite resolves the specifier to.
	 * @returns {Promise<object|null>} The plugin's resolution.
	 */
	const resolve = (source, importer, resolvedId) =>
		hooks.resolveId.call({ resolve: async () => ({ id: resolvedId }) }, source, importer, {});

	it("serves an import of an instance file the shim id: the instance and the importer, as parsed parameters", async () => {
		const out = await resolve("./b.mjs", "/app/api/a.mjs?slothlet_instance=abc", "/app/api/b.mjs");
		const [path] = out.id.split("?");
		const params = queryParams(out.id);
		expect(path).toBe("/app/api/b.mjs");
		expect(params.get("slothlet_instance")).toBe("abc");
		expect(params.get("slothlet_importer")).toBe("/app/api/a.mjs");
	});

	it("keeps the ids' other parameters and round-trips encoded paths", async () => {
		const importer = "/app/my api/a&b.mjs?v=1&slothlet_instance=a%26b";
		const out = await resolve("./c.mjs", importer, "/app/my api/c.mjs?v=9");
		const params = queryParams(out.id);
		expect(params.get("v")).toBe("9");
		expect(params.get("slothlet_instance")).toBe("a&b");
		expect(params.get("slothlet_importer")).toBe("/app/my api/a&b.mjs");
	});

	it("reads only the parameters themselves, never a name that merely ends the same way", async () => {
		expect(await resolve("./b.mjs", "/app/api/a.mjs?xslothlet_instance=abc", "/app/api/b.mjs")).toBeNull();
		expect(hooks.load("/app/api/b.mjs?slothlet_instance=abc&xslothlet_importer=%2Fapp%2Fa.mjs")).toBeNull();
	});

	it("never shims a shim's own import of the module it stands for", async () => {
		const fromShim = await resolve(
			"./b.mjs",
			"/app/api/b.mjs?slothlet_instance=abc&slothlet_importer=%2Fapp%2Fx.mjs",
			"/app/api/b.mjs?slothlet_instance=abc&module=m"
		);
		expect(queryParams(fromShim.id).has("slothlet_importer")).toBe(false);
	});

	it("decides from the importer: the child's own slothlet parameters are dropped and the importer's instance applies", async () => {
		const mounted = await resolve(
			"./b.mjs",
			"/app/api/a.mjs?slothlet_instance=abc",
			"/app/api/b.mjs?slothlet_instance=zzz&module=m&_reload=1&v=2"
		);
		const params = queryParams(mounted.id);
		expect(params.get("slothlet_instance")).toBe("abc");
		expect(params.get("slothlet_importer")).toBe("/app/api/a.mjs");
		expect(params.has("module")).toBe(false);
		expect(params.has("_reload")).toBe(false);
		expect(params.get("v")).toBe("2");
	});

	it("loads a shim id as the leaf shim, which falls back to the file's own per-instance copy without the importer", () => {
		const id = "/app/my api/b.mjs?v=9&slothlet_instance=abc&slothlet_importer=%2Fapp%2Fmy%20api%2Fa.mjs";
		const loaded = hooks.load(id);
		expect(loaded.code).toBe(viteLeafShimSource(id));
		const args = JSON.parse(`[${/leafShim\((.*)\);/.exec(loaded.code)[1]}]`);
		expect(args.slice(0, 3)).toEqual(["abc", "/app/my api/b.mjs", "/app/my api/a.mjs"]);
		const [fallbackPath, fallbackQuery] = args[3].split("?");
		expect(fallbackPath).toBe("/app/my api/b.mjs");
		expect([...new URLSearchParams(fallbackQuery)]).toEqual([
			["v", "9"],
			["slothlet_instance", "abc"]
		]);
	});

	it("applies to server environments only: a client build is served no SSR shim", async () => {
		expect(hooks.applyToEnvironment({ config: { consumer: "client" } })).toBe(false);
		expect(hooks.applyToEnvironment({ config: { consumer: "server" } })).toBe(true);
		const client = await hooks.resolveId.call(
			{ resolve: async () => ({ id: "/app/api/b.mjs" }) },
			"./b.mjs",
			"/app/api/a.mjs?slothlet_instance=abc",
			{ ssr: false }
		);
		expect(client).toBeNull();
		expect(hooks.load("/app/api/b.mjs?slothlet_instance=abc&slothlet_importer=%2Fapp%2Fapi%2Fa.mjs", { ssr: false })).toBeNull();
	});

	it("ships as @cldmv/slothlet-vite: a named plugin around the same hooks", async () => {
		const file = path.join(REPO_ROOT, existsSync(path.join(REPO_ROOT, "src")) ? "src" : "dist", "vite", "slothlet-vite.mjs");
		const { default: slothletVite } = await import(pathToFileURL(file).href);
		const plugin = slothletVite();
		expect(plugin.name).toBe("slothlet-vite");
		expect(plugin.enforce).toBe("pre");
		expect(Object.keys(plugin)).toEqual(["name", "enforce", "applyToEnvironment", "resolveId", "transform", "load"]);
	});
});
