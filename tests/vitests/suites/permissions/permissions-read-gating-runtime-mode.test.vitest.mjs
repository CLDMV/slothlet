/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-read-gating-runtime-mode.test.vitest.mjs
 *	@Date: 2026-12-30T00:00:00-08:00 (1798617600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-30T17:36:11-08:00 (1798680971)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview control.mode("on") on an instance without a permissions config gates reads and writes of data too.
 *
 * @description
 * The mode table in docs/PERMISSIONS.md: mode "on", reached by a config or by control.mode("on"), applies every
 * rule — calls, reads, writes, events, and ownership. The read gate (#readGating) starts off with no permissions
 * config and only the config branch set it, so a config-less instance switched on at runtime refused a denied
 * module's calls but let it read and write data values (#2394). Read gating is default-on and every check pairs it
 * with the mode, so the default is on and an instance whose mode is off gates nothing whatever the flag says.
 * Verified in eager and lazy modes, on the async and live runtimes.
 * @module tests/vitests/suites/permissions/permissions-read-gating-runtime-mode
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

/** The fixture file texts, written into the scratch directory. */
const FIXTURES = {
	"base/quiet.mjs":
		"/** A leaf the base holds, so the folder exists and the modules arrive by add alone. */\nexport const ready = () => true;\n",
	"vault/vault.mjs":
		'/** The vault namespace: data values a deny rule keeps a denied module from reading or writing. */\nexport const obj = { pub: "public" };\nexport const map = new Map([["k", "mapval"]]);\nexport const get = () => "vaultget";\n',
	"reader/reader.mjs":
		'/** The reader module: its reads and writes of the vault\'s data are what the deny rule must refuse. */\nimport { self } from "@cldmv/slothlet/runtime";\n\nexport const readPub = () => self.vault.obj.pub;\nexport const readMap = () => self.vault.map.get("k");\nexport const callGet = () => self.vault.get();\nexport const writePub = () => {\n\tself.vault.obj.pub = "w";\n\treturn "landed";\n};\n'
};

/** Runs a leaf call, returning its error code (or null) and its value: the leaves throw or return synchronously. */
const attempt = async (fn) => {
	try {
		return [null, await fn()];
	} catch (error) {
		return [error?.code ?? error?.name ?? String(error), null];
	}
};

describe.each(CONFIGS)('read gating after control.mode("on") without a permissions config — $name', ({ mode, runtime }) => {
	let root;
	let api;

	/** The base setup every row starts from: the vault and the reader are one module's two mounts. */
	const seed = async (permConfig) => {
		api = await slothlet({
			base: path.join(root, "base"),
			mode,
			runtime,
			silent: true,
			api: { mutations: { add: true } },
			...(permConfig ? { permissions: permConfig } : {})
		});
		await api.slothlet.api.add("vault", path.join(root, "vault"), { id: "R" });
		await api.slothlet.api.add("reader", path.join(root, "reader"), { id: "R" });
	};

	/** Switch the mode on and deny reader's reach into the vault. */
	const deny = () => {
		api.slothlet.permissions.control.mode("on");
		api.slothlet.permissions.rules.add({ caller: "reader.**", target: "vault.**", effect: "deny" });
	};

	beforeAll(async () => {
		root = await makeTestTmpDir("read-gating-runtime-mode");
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

	it("a config-less instance switched on refuses a denied module's reads of data", async () => {
		await seed();
		deny();
		expect((await attempt(() => api.reader.readPub()))[0]).toBe("PERMISSION_DENIED");
		expect((await attempt(() => api.reader.readMap()))[0]).toBe("PERMISSION_DENIED");
		expect((await attempt(() => api.reader.callGet()))[0]).toBe("PERMISSION_DENIED");
	});

	it("its write of data is refused too", async () => {
		await seed();
		deny();
		expect((await attempt(() => api.reader.writePub()))[0]).toBe("PERMISSION_DENIED");
		expect(api.vault.obj.pub).toBe("public"); // nothing landed
	});

	it("control.gating.read() reports on after the switch", async () => {
		await seed();
		expect(api.slothlet.permissions.control.gating.read()).toBe(true);
		deny();
		expect(api.slothlet.permissions.control.gating.read()).toBe(true);
	});

	it("an instance whose mode is never switched on gates nothing", async () => {
		await seed();
		expect(await attempt(() => api.reader.readPub())).toEqual([null, "public"]);
		expect(await attempt(() => api.reader.readMap())).toEqual([null, "mapval"]);
		expect(await attempt(() => api.reader.writePub())).toEqual([null, "landed"]);
	});

	it("a config opt-out (gating.read: false) keeps reads ungated after the switch", async () => {
		await seed({ gating: { read: false } });
		deny();
		expect(await attempt(() => api.reader.readPub())).toEqual([null, "public"]); // reads stay open
		expect((await attempt(() => api.reader.callGet()))[0]).toBe("PERMISSION_DENIED"); // the call is refused
		expect(api.slothlet.permissions.control.gating.read()).toBe(false);
	});

	it('the { mode: "off" } config column refuses all four acts, as before', async () => {
		await seed({ mode: "off" });
		deny();
		expect((await attempt(() => api.reader.readPub()))[0]).toBe("PERMISSION_DENIED");
		expect((await attempt(() => api.reader.readMap()))[0]).toBe("PERMISSION_DENIED");
		expect((await attempt(() => api.reader.callGet()))[0]).toBe("PERMISSION_DENIED");
		expect((await attempt(() => api.reader.writePub()))[0]).toBe("PERMISSION_DENIED");
		expect(api.slothlet.permissions.control.gating.read()).toBe(true); // the config's gating stands
	});
});
