/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/addapi/addapi-mount-primitive-default.test.vitest.mjs
 *	@Date: 2026-11-28T00:00:00-08:00 (1795852800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-28T00:00:00-08:00 (1795852800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A folder mounted with `api.add()` whose same-named file default-exports a primitive keeps the folder's
 * other files, as the same folder loaded in the base does (#1053).
 *
 * @description
 * Fixture `api_test_add_primitive_default`:
 *
 * ```text
 * api/cfg/
 * ├── cfg.mjs     → export default 42;
 * └── other.mjs   → export const x = 1;
 * ```
 *
 * Loaded as part of an eager base, `api.cfg` is `{ default: 42, other: { x: 1 } }`. Mounted with
 * `api.slothlet.api.add("cfg", ".../api/cfg")`, it gave `42` and `other` was gone. The eager base load is the reference
 * for the mounted shape, in every mode and runtime.
 *
 * @module tests/vitests/suites/addapi/addapi-mount-primitive-default
 */
import { describe, it, expect, afterEach } from "vitest";
import path from "node:path";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

const FIXTURE = path.resolve(process.cwd(), "api_tests/api_test_add_primitive_default");

/**
 * The shape of `cfg` as plain data: its default and its `other.x`.
 * @param {*} cfg - The node at `cfg`.
 * @returns {Promise<*>} `{ default, other }` for a namespace, or the value itself.
 */
async function shapeOf(cfg) {
	if (cfg === null || (typeof cfg !== "object" && typeof cfg !== "function")) return cfg;
	return { keys: Object.keys(cfg).sort(), default: await cfg.default, otherX: await cfg.other?.x };
}

describe.each(getMatrixConfigs())("api.add of a folder with a primitive self-named default (#1053) > $name", ({ config }) => {
	let reference;
	let api;

	afterEach(async () => {
		await reference?.shutdown?.();
		await api?.shutdown?.();
		reference = null;
		api = null;
	});

	it("keeps the folder's other files beside the default, as the base load does", async () => {
		reference = await slothlet({ base: path.join(FIXTURE, "api"), mode: "eager", runtime: config.runtime, silent: true });
		const expected = await shapeOf(reference.cfg);
		expect(expected).toEqual({ keys: ["default", "other"], default: 42, otherX: 1 });

		api = await slothlet({ ...config, base: path.join(FIXTURE, "host"), silent: true });
		await api.slothlet.api.add("cfg", path.join(FIXTURE, "api", "cfg"));
		expect(await shapeOf(api.cfg)).toEqual(expected);
	});
});
