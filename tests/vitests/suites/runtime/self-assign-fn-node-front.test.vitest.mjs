/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/runtime/self-assign-fn-node-front.test.vitest.mjs
 *	@Date: 2026-12-30T00:00:00-08:00 (1798617600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-30T19:00:30-08:00 (1798686030)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview a key that stores a function fronts the function's node, so writes through the key reach it.
 *
 * @description
 * A member another module or the host writes with a key that stores a value fronts the node the value stands
 * for: a write through the key is the same access on the node, the node's own traps deciding (#1394). A
 * function's node was layered instead of fronted — a callable node's proxy is a function-target proxy, and
 * `_cloneImpl` kept only object node proxies as they are — so a write to the function's member through the key
 * landed on the shell and never reached the function, and a deny on the member's path did not hold through the
 * key (#2363). Fronted like an object's, the write reaches the function, the close reaches it, and the path's
 * write rules answer the key's write as they answer the path's own.
 * Verified in eager and lazy modes, on the async and live runtimes, with the key stored by a module and by the
 * host.
 * @module tests/vitests/suites/runtime/self-assign-fn-node-front
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import slothlet from "@cldmv/slothlet";
import { makeTestTmpDir } from "../../setup/test-fixtures-tmp.mjs";

const CONFIGS = [
	{ name: "eager/async", mode: "eager", runtime: "async" },
	{ name: "eager/live", mode: "eager", runtime: "live" },
	{ name: "lazy/async", mode: "lazy", runtime: "async" },
	{ name: "lazy/live", mode: "lazy", runtime: "live" }
];

/** The fixture file texts, written into the scratch directory. The writer is part of the base, so it owns the tree. */
const FIXTURES = {
	"base/quiet.mjs":
		"/** A leaf the base holds, so the folder exists and the modules arrive by add alone. */\nexport const ready = () => true;\n",
	"base/data.mjs":
		'/** A function with a data member beside an object, both for writes through keys that store them. */\nexport const tool = Object.assign(function tool() {\n\treturn "ran";\n}, { count: 0 });\nexport const box = { n: 0 };\n',
	"base/w.mjs":
		'/** The writer, part of the base: it owns the tree, so its keys and writes through them are its own. */\nimport { self } from "@cldmv/slothlet/runtime";\n\nexport const store = () => {\n\tself.t = self.data.tool;\n\tself.b = self.data.box;\n};\n\nexport const writeFunctionKey = () => {\n\tself.t.count = 6;\n};\n\nexport const writeFunctionPath = () => {\n\tself.data.tool.count = 7;\n};\n\nexport const writeObjectKey = () => {\n\tself.b.n = 6;\n};\n\nexport const closeFunctionKey = () => {\n\tObject.preventExtensions(self.t);\n};\n'
};

/** Runs a leaf call, returning its error code (or null) and its value: the leaves throw or return synchronously. */
const attempt = async (fn) => {
	try {
		return [null, await fn()];
	} catch (error) {
		return [error?.code ?? error?.name ?? String(error), null];
	}
};

describe.each(CONFIGS)("a key that stores a function fronts the function's node — $name", ({ mode, runtime }) => {
	let root;
	let api;

	/** Boots the instance with the writer's tree, and stores the two keys. */
	const seed = async (permConfig) => {
		api = await slothlet({
			base: path.join(root, "base"),
			mode,
			runtime,
			silent: true,
			...(permConfig ? { permissions: permConfig } : {})
		});
		await api.w.store();
	};

	beforeAll(async () => {
		root = await makeTestTmpDir("self-assign-fn-node-front");
		for (const [rel, text] of Object.entries(FIXTURES)) {
			fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
			fs.writeFileSync(path.join(root, rel), text);
		}
	});

	afterAll(() => {
		fs.rmSync(root, { recursive: true, force: true });
	});

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	it("a member write through the key reaches the function", async () => {
		await seed();
		expect(await attempt(() => api.w.writeFunctionKey())).toEqual([null, undefined]);
		expect(api.data.tool.count).toBe(6);
	});

	it("the write is visible through the key too, and the function still calls", async () => {
		await seed();
		await api.w.writeFunctionKey();
		expect(api.t.count).toBe(6);
		expect(await api.t()).toBe("ran");
		expect(api.data.tool.count).toBe(6);
	});

	it("the object control: a key that stores an object fronts the object's node", async () => {
		await seed();
		expect(await attempt(() => api.w.writeObjectKey())).toEqual([null, undefined]);
		expect(api.data.box.n).toBe(6);
	});

	it("closing the key closes the function's node", async () => {
		await seed();
		expect(await attempt(() => api.w.closeFunctionKey())).toEqual([null, undefined]);
		expect(Object.isExtensible(api.data.tool)).toBe(false);
	});

	it("a deny on the function's member path holds through the key", async () => {
		await seed({ mode: "on", rules: [{ caller: "**", target: "data.tool.count:write", effect: "deny" }] });
		expect((await attempt(() => api.w.writeFunctionPath()))[0]).toBe("PERMISSION_DENIED");
		expect((await attempt(() => api.w.writeFunctionKey()))[0]).toBe("PERMISSION_DENIED");
		expect(api.data.tool.count).toBe(0);
	});

	it("a key the host stores fronts the node the same way", async () => {
		await seed();
		api.hosted = api.data.tool;
		api.hosted.count = 6;
		expect(api.data.tool.count).toBe(6);
		expect(api.hosted.count).toBe(6);
	});
});
