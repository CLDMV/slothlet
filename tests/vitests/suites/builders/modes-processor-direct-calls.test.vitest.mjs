/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/builders/modes-processor-direct-calls.test.vitest.mjs
 *	@Date: 2026-11-28T00:00:00-08:00 (1795852800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-29T13:50:34-08:00 (1798581034)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview ModesProcessor's build methods called directly with the arguments their defaults and guards cover.
 *
 * @description
 * `processFiles()` and `createLazySubdirectoryWrapper()` are public on `sl.builders.modesProcessor`. The eager and lazy
 * builds always pass a module id, a source folder and a collision mode, and never ask for an unwrapped lazy level; a
 * direct call can leave each of those out. These tests make those calls against the
 * `api_test_modes_processor_direct` fixture and check the answer each default gives:
 *
 * - a level built with no wrapping (lazy, populated directly) holds each export as the plain value the file exported;
 * - a level built with no module id records every path under the file's own id, and its folder node under the
 *   folder's name, with the folder as its source;
 * - a level built with the ownership, metadata or routine handler off still builds;
 * - a lazy folder wrapper made with no source folder, no collision mode and no `directories` list still materializes,
 *   and a reserved key among the collision members is left off it;
 * - a synthetic module whose default throws when read is reported as a load failure carrying that error.
 *
 * @module tests/vitests/suites/builders/modes-processor-direct-calls
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { resolveWrapper } from "#handlers/unified-wrapper";
import { API_TEST_BASE } from "../../setup/vitest-helper.mjs";

const FIXTURE = path.resolve(process.cwd(), API_TEST_BASE, "api_test_modes_processor_direct", "api");
const MOUNT = path.resolve(process.cwd(), API_TEST_BASE, "api_test_modes_processor_direct", "mount");

let api = null;

afterEach(async () => {
	api = await shutdownTestApi(api);
});

/**
 * A fresh instance with no base directory and one synthetic module, and the internal Slothlet behind it.
 * @param {object} [config] - Extra instance config.
 * @returns {Promise<object>} The internal Slothlet instance.
 */
async function makeInstance(config = {}) {
	api = await slothlet({ mode: "eager", silent: true, ...config });
	await api.slothlet.api.add("anchor", { exports: { ping: () => "pong" } });
	return resolveWrapper(api.anchor).____slothlet;
}

/**
 * One folder of the fixture, as the loader scans it.
 * @param {object} sl - Internal Slothlet instance.
 * @param {string} name - Folder name.
 * @returns {Promise<object>} The folder's scan entry.
 */
async function scanned(sl, name) {
	const root = await sl.processors.loader.scanDirectory(FIXTURE);
	const dir = root.directories.find((d) => d.name === name);
	if (!dir) throw new Error(`fixture folder ${name} not found`);
	return dir;
}

/**
 * Build one fixture folder through `processFiles()`, with no module id, source folder or cache-bust token.
 * @param {object} sl - Internal Slothlet instance.
 * @param {string} name - Folder name.
 * @param {object} options - The call's mode and flags.
 * @param {"eager"|"lazy"} options.mode - Build mode.
 * @param {boolean} [options.isRoot=false] - Whether the folder is a root level.
 * @param {boolean} [options.populateDirectly=false] - Pour the folder's files into `target` with no folder node.
 * @param {boolean} [options.recursive=false] - Recurse into subfolders.
 * @param {object} [options.target={}] - The api object to build into.
 * @param {string|null} [options.collisionMode=null] - Collision mode override.
 * @returns {Promise<{target: object, dir: object, result: *}>} The target, the scanned folder, and what the call returned.
 */
async function build(sl, name, { mode, isRoot = false, populateDirectly = false, recursive = false, target = {}, collisionMode = null }) {
	const dir = await scanned(sl, name);
	const result = await sl.builders.modesProcessor.processFiles(
		target,
		dir.children.files,
		{ name: dir.name, path: dir.path, children: dir.children },
		1,
		mode,
		isRoot,
		recursive,
		populateDirectly,
		"",
		"initial",
		null,
		null,
		null,
		collisionMode
	);
	return { target, dir, result };
}

/**
 * The module id every path in `paths` is currently owned by.
 * @param {object} sl - Internal Slothlet instance.
 * @param {string[]} paths - Api paths.
 * @returns {Record<string, (string|null)>} Path to owning module id.
 */
function ownersOf(sl, paths) {
	return Object.fromEntries(paths.map((p) => [p, sl.handlers.ownership.getCurrentOwner(p)?.moduleID ?? null]));
}

describe("processFiles: a lazy level populated directly holds the exports unwrapped", () => {
	it("a self-named default function keeps its named export, both plain functions", async () => {
		const sl = await makeInstance();
		const { target } = await build(sl, "case2", { mode: "lazy", populateDirectly: true });
		expect(resolveWrapper(target.case2)).toBeNull();
		expect(target.case2()).toBe("case2");
		expect(target.case2.extra()).toBe("case2.extra");
	});

	it("a self-named default function with no named exports is the plain function", async () => {
		const sl = await makeInstance();
		const { target } = await build(sl, "case2only", { mode: "lazy", populateDirectly: true });
		expect(resolveWrapper(target.case2only)).toBeNull();
		expect(target.case2only()).toBe("case2only");
	});

	it("an object named after the folder spreads its members beside the other named export", async () => {
		const sl = await makeInstance();
		const { target } = await build(sl, "case3obj", { mode: "lazy", populateDirectly: true });
		expect(resolveWrapper(target.alpha)).toBeNull();
		expect(target.alpha()).toBe("alpha");
		expect(target.beta).toBe(2);
		expect(target.other()).toBe("other");
	});

	it("a self-named file of named exports puts each on the level", async () => {
		const sl = await makeInstance();
		const { target } = await build(sl, "case3multi", { mode: "lazy", populateDirectly: true });
		expect(resolveWrapper(target.one)).toBeNull();
		expect(target.one()).toBe("one");
		expect(target.two()).toBe("two");
	});

	it("a file's single export named after the file, and an object default, sit under their names", async () => {
		const sl = await makeInstance();
		const { target } = await build(sl, "tools", { mode: "lazy", populateDirectly: true });
		expect(resolveWrapper(target.getThing)).toBeNull();
		expect(target.getThing()).toBe("thing");
		expect(resolveWrapper(target.misc)).toBeNull();
		expect(target.misc.kind).toBe("misc");
	});

	it("a no-default file beside two default files joins the level", async () => {
		const sl = await makeInstance();
		const { target } = await build(sl, "hoist", { mode: "lazy", populateDirectly: true });
		expect(target.a()).toBe("a");
		expect(target.b()).toBe("b");
		expect(resolveWrapper(target.fmt)).toBeNull();
		expect(target.fmt("x")).toBe("<x>");
		expect(target.LIMIT).toBe(3);
	});

	it("an addapi file's object default and named export join the level beside the self-named file", async () => {
		const sl = await makeInstance();
		const { target } = await build(sl, "plug", { mode: "lazy", populateDirectly: true });
		expect(target.main()).toBe("plug.main");
		expect(target.meta).toBe("plug-meta");
		expect(resolveWrapper(target.hook)).toBeNull();
		expect(target.hook()).toBe("plug.hook");
	});

	it("an addapi file's default function sits under the folder's name beside the self-named file's export", async () => {
		const sl = await makeInstance();
		const { target } = await build(sl, "plug2", { mode: "lazy", populateDirectly: true });
		expect(target.main()).toBe("plug2.main");
		expect(resolveWrapper(target.plug2)).toBeNull();
		expect(target.plug2()).toBe("plug2.hook");
	});

	it("two default-function files at a root level each sit under their own name", async () => {
		const sl = await makeInstance();
		const { target, result } = await build(sl, "roots", { mode: "lazy", isRoot: true, populateDirectly: true });
		expect(result).toBeNull();
		expect(resolveWrapper(target.alpha)).toBeNull();
		expect(target.alpha()).toBe("alpha");
		expect(target.beta()).toBe("beta");
	});
});

describe("processFiles: a level built with no module id records the file's own id", () => {
	it("a folder node takes the folder's name as its module and the folder as its source", async () => {
		const sl = await makeInstance();
		const { target, dir } = await build(sl, "tools", { mode: "eager" });
		const node = resolveWrapper(target.tools);
		expect(node).not.toBeNull();
		expect(node.____slothletInternal.moduleID).toBe("tools");
		const facts = sl.handlers.metadata.getSystemMetadata(target.tools);
		expect(facts.baseModuleID).toBe("base");
		expect(facts.sourceFolder).toBe(dir.path);
		expect(await target.tools.getThing()).toBe("thing");
		expect(target.tools.misc.kind).toBe("misc");
	});

	it.each([
		["case1", (t) => t.case1.run(), "case1.run"],
		["case2", (t) => t.case2.extra(), "case2.extra"],
		["case3obj", (t) => t.case3obj.alpha(), "alpha"],
		["case3multi", (t) => t.case3multi.two(), "two"],
		["tools", (t) => t.tools.getThing(), "thing"],
		["hoist", (t) => t.hoist.fmt("y"), "<y>"],
		["plug", (t) => t.plug.hook(), "plug.hook"],
		["plug2", (t) => t.plug2.plug2(), "plug2.hook"]
	])("%s: every path its file registers is owned by the file's id", async (name, call, expected) => {
		const sl = await makeInstance();
		const { target, dir } = await build(sl, name, { mode: "eager" });
		expect(await call(target)).toBe(expected);
		for (const file of dir.children.files) {
			const paths = sl.handlers.ownership.getModulePaths(file.moduleID);
			expect(paths.length).toBeGreaterThan(0);
			for (const [, owner] of Object.entries(ownersOf(sl, paths))) expect(owner).toBe(file.moduleID);
		}
	});

	it("two default-function root files are each owned by their own file", async () => {
		const sl = await makeInstance();
		const { target, dir } = await build(sl, "roots", { mode: "eager", isRoot: true });
		expect(await target.alpha()).toBe("alpha");
		expect(await target.beta()).toBe("beta");
		for (const file of dir.children.files) {
			expect(ownersOf(sl, [file.name])[file.name]).toBe(file.moduleID);
		}
	});

	it("a single default-function root file is the result, owned by its file, its data member a node", async () => {
		const sl = await makeInstance();
		const { result, dir } = await build(sl, "soloroot", { mode: "eager", isRoot: true });
		expect(typeof result).toBe("function");
		expect(result()).toBe("solo");
		expect(await result.tag).toBe("solo-tag");
		const file = dir.children.files[0];
		expect(ownersOf(sl, ["solo"]).solo).toBe(file.moduleID);
	});

	it("a recursive eager build of single-file folders owns each folder's path by its file", async () => {
		const sl = await makeInstance();
		const root = await sl.processors.loader.scanDirectory(FIXTURE);
		const target = {};
		await sl.builders.modesProcessor.processFiles(
			target,
			[],
			{ name: "api", path: FIXTURE, children: { files: [], directories: root.directories } },
			0,
			"eager",
			true,
			true,
			false,
			"",
			"initial"
		);
		expect(await target.case2()).toBe("case2");
		expect(await target.case2.extra()).toBe("case2.extra");
		expect(await target.case3multi.one()).toBe("one");
		const case2File = root.directories.find((d) => d.name === "case2").children.files[0];
		expect(ownersOf(sl, ["case2"]).case2).toBe(case2File.moduleID);
	});
});

describe("processFiles: a level built with a handler off", () => {
	/**
	 * Run `fn` with the named handlers taken off the instance, putting them back after.
	 * @param {object} sl - Internal Slothlet instance.
	 * @param {string[]} names - Handler names.
	 * @param {() => Promise<*>} fn - The call to make.
	 * @returns {Promise<*>} What `fn` resolves to.
	 */
	async function withoutHandlers(sl, names, fn) {
		const saved = names.map((name) => [name, sl.handlers[name]]);
		for (const name of names) sl.handlers[name] = null;
		try {
			return await fn();
		} finally {
			for (const [name, handler] of saved) sl.handlers[name] = handler;
		}
	}

	it.each([["case1"], ["case2"], ["case3obj"], ["case3multi"], ["tools"], ["hoist"], ["plug"], ["plug2"]])(
		"%s builds with no ownership, metadata or routine handler",
		async (name) => {
			const sl = await makeInstance();
			const { target } = await withoutHandlers(sl, ["ownership", "metadata", "routineManager"], () => build(sl, name, { mode: "eager" }));
			expect(target[name]).toBeDefined();
			expect(sl.handlers.ownership.getModulePaths(name)).toEqual([]);
		}
	);

	it("a recursive eager build of single-file folders builds with no ownership handler", async () => {
		const sl = await makeInstance();
		const root = await sl.processors.loader.scanDirectory(FIXTURE);
		const target = {};
		await withoutHandlers(sl, ["ownership"], () =>
			sl.builders.modesProcessor.processFiles(
				target,
				[],
				{ name: "api", path: FIXTURE, children: { files: [], directories: root.directories } },
				0,
				"eager",
				true,
				true,
				false,
				"",
				"initial"
			)
		);
		expect(await target.case3multi.two()).toBe("two");
		expect(sl.handlers.ownership.getCurrentOwner("case3multi")).toBeNull();
	});

	it("root files build with no ownership handler", async () => {
		const sl = await makeInstance();
		const multi = await withoutHandlers(sl, ["ownership"], () => build(sl, "roots", { mode: "eager", isRoot: true }));
		expect(await multi.target.alpha()).toBe("alpha");
		const solo = await withoutHandlers(sl, ["ownership"], () => build(sl, "soloroot", { mode: "eager", isRoot: true }));
		expect(solo.result()).toBe("solo");
	});

	it("a skip-rejected plain member with no ownership handler leaves the existing value", async () => {
		const sl = await makeInstance();
		const target = { LIMIT: "kept" };
		await withoutHandlers(sl, ["ownership"], () =>
			build(sl, "hoist", { mode: "lazy", populateDirectly: true, target, collisionMode: "skip" })
		);
		expect(target.LIMIT).toBe("kept");
		expect(target.fmt("z")).toBe("<z>");
	});
});

describe("createLazySubdirectoryWrapper: a direct call with its defaults", () => {
	it("materializes a folder given with no source folder or collision mode, under debug", async () => {
		const sl = await makeInstance({ debug: { modes: true } });
		const dir = await scanned(sl, "tools");
		const proxy = sl.builders.modesProcessor.createLazySubdirectoryWrapper(dir, "tools");
		const wrapper = resolveWrapper(proxy);
		expect(wrapper.____slothletInternal.state.collisionMode).toBe("merge");
		expect(await proxy.getThing()).toBe("thing");
		expect((await proxy.misc).kind).toBe("misc");
	});

	it("materializes a folder holding only a subfolder, under debug", async () => {
		const sl = await makeInstance({ debug: { modes: true } });
		const dir = await scanned(sl, "empty");
		const proxy = sl.builders.modesProcessor.createLazySubdirectoryWrapper(dir, "empty", null, FIXTURE);
		expect(await proxy.inner()).toBe("inner");
	});

	it("materializes a single-file folder given with no source folder", async () => {
		const sl = await makeInstance();
		const dir = await scanned(sl, "case3multi");
		const proxy = sl.builders.modesProcessor.createLazySubdirectoryWrapper(dir, "case3multi");
		expect(await proxy.one()).toBe("one");
		expect(await proxy.two()).toBe("two");
	});

	it("keeps the wrapper's own collision mode when given none, and leaves a reserved collision member off", async () => {
		const sl = await makeInstance();
		const dir = await scanned(sl, "tools");
		const proxy = sl.builders.modesProcessor.createLazySubdirectoryWrapper(
			dir,
			"tools",
			null,
			FIXTURE,
			null,
			{ carried: "from-file", ____impl: "reserved" },
			"warn"
		);
		const wrapper = resolveWrapper(proxy);
		expect(Object.getOwnPropertyDescriptor(wrapper, "carried")?.value).toBe("from-file");
		expect(Object.hasOwn(wrapper, "____impl")).toBe(false);
		const plain = resolveWrapper(sl.builders.modesProcessor.createLazySubdirectoryWrapper(dir, "tools2", null, FIXTURE, null, null, null));
		expect(plain.____slothletInternal.state.collisionMode).toBe("merge");
	});
});

describe("processFiles: a lazy mount whose transparent folder holds a folder the mount already has", () => {
	it.each([["eager"], ["lazy"]])("%s: both folders compose onto the one node", async (mode) => {
		api = await slothlet({ mode, silent: true });
		await api.slothlet.api.add("zz", MOUNT);
		expect(await api.zz.b.other()).toBe("b.other");
		expect(await api.zz.b.inside()).toBe("zz.b.inside");
	});
});

describe("processFiles: a module whose export throws when read", () => {
	it("an inline module whose default getter throws is a load failure carrying that error", async () => {
		await makeInstance();
		const boom = new Error("default getter threw");
		const exports = {
			get default() {
				throw boom;
			},
			other: () => "other"
		};
		const failure = await api.slothlet.api.add("broken", { exports }).catch((error) => error);
		expect(failure).toBeInstanceOf(Error);
		expect(failure.code).toBe("MODULE_LOAD_FAILED");
		expect(failure.cause).toBe(boom);
		expect(api.broken).toBeUndefined();
	});

	it("a synthetic file built with no module id reports its own id in the load failure", async () => {
		const sl = await makeInstance();
		const boom = new Error("default getter threw");
		const file = {
			path: "synthetic:broken",
			name: "broken",
			fullName: "broken.mjs",
			moduleID: "broken-file",
			synthetic: true,
			exports: {
				get default() {
					throw boom;
				}
			}
		};
		const failure = await sl.builders.modesProcessor
			.processFiles(
				{},
				[file],
				{ name: "broken", path: "synthetic:broken", children: { files: [file], directories: [] } },
				1,
				"eager",
				false,
				false
			)
			.catch((error) => error);
		expect(failure.code).toBe("MODULE_LOAD_FAILED");
		expect(failure.cause).toBe(boom);
		expect(failure.details.module).toBe("broken-file");
	});
});
