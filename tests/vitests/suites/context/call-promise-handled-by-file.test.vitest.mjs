/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/call-promise-handled-by-file.test.vitest.mjs
 *	@Date: 2026-11-30T20:09:32-08:00 (1796098172)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T20:14:34-08:00 (1796098474)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A rejected promise a call returns, which the file handled itself, is not reported when the caller
 * drops the result (#745).
 *
 * @description
 * In plain JS a promise the file attaches `.catch` to is handled, so a caller that never awaits it sees no
 * unhandled rejection and Node keeps running. Through slothlet the call hands back a promise of its own; that promise
 * has to count as handled whenever the file's promise is. A promise the file left unhandled and the caller drops still
 * ends the process, as plain JS does. Each case runs in its own Node process, because an unhandled rejection exits it.
 * Eager and lazy mode, async and live runtime, with the permission system off and on.
 * @module tests/vitests/suites/context/call-promise-handled-by-file
 */

import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const BASE = path.resolve(ROOT, "api_tests/api_test_handled_promise/api");

const CONFIGS = [];
for (const mode of ["eager", "lazy"])
	for (const runtime of ["async", "live"])
		for (const permissions of [null, { policy: "allow" }]) CONFIGS.push({ mode, runtime, permissions });

/**
 * Run `body` against a fresh api in its own Node process, then wait for Node to report unhandled rejections.
 * @param {object} config - The slothlet config, without `base`.
 * @param {string} body - The statements to run, with `api` in scope.
 * @returns {{status: number|null, alive: boolean, stderr: string}} How the process ended.
 */
function runInNode(config, body) {
	const script = `
		import slothlet from "@cldmv/slothlet";
		const api = await slothlet({ ...${JSON.stringify(config)}, base: ${JSON.stringify(BASE)}, silent: true });
		${body}
		await new Promise((resolve) => setTimeout(resolve, 50));
		await new Promise((resolve) => setImmediate(resolve));
		process.stdout.write("ALIVE\\n");
		await api.slothlet.shutdown();
	`;
	const child = spawnSync(process.execPath, ["--conditions=slothlet-dev", "--input-type=module", "-e", script], {
		cwd: ROOT,
		encoding: "utf8",
		timeout: 120000
	});
	return { status: child.status, alive: String(child.stdout).includes("ALIVE"), stderr: String(child.stderr) };
}

describe.each(CONFIGS)("a call's promise the file handled > $mode $runtime permissions:$permissions", (settings) => {
	const config = { mode: settings.mode, runtime: settings.runtime, ...(settings.permissions ? { permissions: settings.permissions } : {}) };

	it("does not end the process when the host never awaits the call", () => {
		const out = runInNode(config, "api.owner.handled();");
		expect(out.stderr).not.toContain("handled by the file");
		expect(out.alive).toBe(true);
		expect(out.status).toBe(0);
	});

	it("does not end the process when another file never awaits the call", () => {
		const out = runInNode(config, "await api.caller.drop();");
		expect(out.stderr).not.toContain("handled by the file");
		expect(out.alive).toBe(true);
		expect(out.status).toBe(0);
	});

	it("does not end the process when the host handles the call's result", () => {
		const out = runInNode(config, "api.owner.unhandled().catch(() => {});");
		expect(out.alive).toBe(true);
		expect(out.status).toBe(0);
	});

	it("ends the process with the file's error when neither the file nor the caller handles it, as plain JS does", () => {
		const out = runInNode(config, "api.owner.unhandled();");
		expect(out.stderr).toContain("left to the caller");
		expect(out.alive).toBe(false);
		expect(out.status).not.toBe(0);
	});
});
