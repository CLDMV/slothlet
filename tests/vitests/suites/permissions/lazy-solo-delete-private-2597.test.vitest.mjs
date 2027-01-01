/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/lazy-solo-delete-private-2597.test.vitest.mjs
 *	@Date: 2026-12-31T23:00:20-08:00 (1798786820)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-31T23:00:20-08:00 (1798786820)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module cannot reach a member that holds a private one, in lazy mode either (#2597).
 *
 * @description
 * A folder's only file exports a function as its default, and that function carries a member `cfg` with a private
 * member (`__s`) in it. In eager mode another module's delete of `cfg` is refused: the module may not reach the
 * private member. In lazy mode, while the folder has not loaded, the delete went through — the folder is the default
 * function itself, `cfg` is not known before the load, and the delete counted as one of a member that is not there.
 * The rows hold the refusal in both modes. A write over the member is a set, which a sole file's unloaded folder
 * cannot tell from a creation (#2379's pinned row holds a set landing on another module's unloaded folder), so the
 * eager refusal alone is pinned here and the lazy variant is the design question the PR reports. A folder with a
 * second file is the control: the folder is a namespace there, the default function's private member is not what the
 * delete would reach, and eager answers as the issue records it — `done` in both modes.
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "lazy-solo-delete-private-2597");
const BASE = path.join(ROOT, "base", "api");
const SOLO = path.join(ROOT, "ext-solo", "ext");
const TWO = path.join(ROOT, "ext-two", "ext");

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(BASE, { recursive: true });
	mkdirSync(path.join(SOLO, "solof"), { recursive: true });
	mkdirSync(path.join(TWO, "solof"), { recursive: true });
	writeFileSync(
		path.join(BASE, "mod.mjs"),
		'import { self } from "@cldmv/slothlet/runtime";\nexport const del = () => { delete self.ext.solof.cfg; return "done"; };\nexport const put = () => { self.ext.solof.cfg = { pub: 9 }; return "done"; };\n'
	);
	writeFileSync(path.join(SOLO, "solof", "x.mjs"), 'const f = () => 1;\nf.cfg = { pub: 1, __s: () => "s" };\nexport default f;\n');
	writeFileSync(path.join(TWO, "solof", "x.mjs"), 'const f = () => 1;\nf.cfg = { pub: 1, __s: () => "s" };\nexport default f;\n');
	writeFileSync(path.join(TWO, "solof", "y.mjs"), "export const y = 2;\n");
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const PERMISSIONS = { mode: "on", policy: "allow", rules: [] };

/**
 * What `mod`'s step answers, as its value or the refusal's code.
 * @param {object} api - The instance.
 * @param {"del"|"put"} step - The step.
 * @returns {Promise<string>} The answer.
 */
async function answered(api, step) {
	try {
		return await api.mod[step]();
	} catch (error) {
		return error.code ?? error.message;
	}
}

describe.each(["eager", "lazy"])("a member that holds a private one is out of reach in lazy mode too (#2597) > $mode", (mode) => {
	it("another module's delete of it is refused", async () => {
		const api = await slothlet({ base: BASE, mode, runtime: "async", silent: true, permissions: PERMISSIONS });
		await api.slothlet.api.add("ext", SOLO);
		expect(await answered(api, "del")).toBe("PERMISSION_DENIED");
		await api.slothlet.shutdown();
	});
});

describe("a write over the member is eager's own refusal (#2597)", () => {
	it("in eager mode, another module's write over it is refused", async () => {
		const api = await slothlet({ base: BASE, mode: "eager", runtime: "async", silent: true, permissions: PERMISSIONS });
		await api.slothlet.api.add("ext", SOLO);
		expect(await answered(api, "put")).toBe("PERMISSION_DENIED");
		await api.slothlet.shutdown();
	});
});

describe.each(["eager", "lazy"])("a folder with a second file is the namespace control (#2597) > $mode", (mode) => {
	it("the delete of a member of the folder's file is the folder member's own answer", async () => {
		const api = await slothlet({ base: BASE, mode, runtime: "async", silent: true, permissions: PERMISSIONS });
		await api.slothlet.api.add("ext", TWO);
		expect(await answered(api, "del")).toBe("done");
		await api.slothlet.shutdown();
	});
});
