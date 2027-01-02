/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/api-manager/delete-during-path-reload.test.vitest.mjs
 *	@Date: 2027-01-02T05:43:44-08:00 (1798897424)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-02T05:43:47-08:00 (1798897427)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A member the host deletes while a reload of another path is still loading: the node either has the
 * member or hasn't, and both ways of asking say the same.
 * @module tests/vitests/suites/api-manager/delete-during-path-reload
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { shutdownTestApi } from "../../setup/test-teardown.mjs";

const ROOT = path.join(process.cwd(), "tmp", "delete-during-path-reload");
const BASE = path.join(ROOT, "api");
const GATE = "__slothletDeleteDuringPathReload";

const FILES = {
	"kept.mjs": "export const one = () => 1;\nexport const two = () => 2;\n",
	"slow/slow.mjs": `const gate = globalThis.${GATE};\nif (gate) {\n\tgate.entered();\n\tawait gate.hold;\n}\nexport const z = 1;\n`
};

/**
 * What a node says about its member `two`.
 * @param {object} api - The api.
 * @returns {string} Whether the member is in the node, and the type of what a read gives.
 */
const member = (api) => `${"two" in api.kept}:${api.kept.two === null ? "null" : typeof api.kept.two}`;

describe.each(["async", "live"])("a delete while another path reloads (%s)", (runtime) => {
	let api = null;

	beforeAll(() => {
		for (const [file, source] of Object.entries(FILES)) {
			mkdirSync(path.dirname(path.join(BASE, file)), { recursive: true });
			writeFileSync(path.join(BASE, file), source);
		}
	});

	afterEach(async () => {
		delete globalThis[GATE];
		await shutdownTestApi(api);
		api = null;
	});

	afterAll(() => rmSync(ROOT, { recursive: true, force: true }));

	it("leaves the node with the member or without it", async () => {
		api = await slothlet({ base: BASE, mode: "eager", runtime, silent: true });
		expect(api.kept.two()).toBe(2);

		const gate = {};
		gate.hold = new Promise((resolve) => (gate.open = resolve));
		const loading = new Promise((resolve) => (gate.entered = resolve));
		globalThis[GATE] = gate;
		const reloaded = api.slothlet.api.reload("slow");
		await loading;
		delete api.kept.two;
		gate.open();
		await reloaded;
		expect(["true:function", "false:undefined"]).toContain(member(api));

		delete globalThis[GATE];
		await api.slothlet.reload();
		expect(["true:function", "false:undefined"]).toContain(member(api));
		expect(api.kept.one()).toBe(1);
	});
});
