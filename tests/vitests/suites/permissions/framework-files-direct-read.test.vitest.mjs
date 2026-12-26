/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/framework-files-direct-read.test.vitest.mjs
 *	@Date: 2026-12-22T20:00:00-08:00 (1797998400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T20:56:25-08:00 (1798001785)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A file of slothlet's own that loads before the hardened reader of stack frames registers answers for
 * its own script in the load-time check (#2245).
 *
 * @description
 * Until `stack-read` registers, the check reads the frame of the file that called it directly. The frame it takes is
 * that file's own, never the check's host file: an early file that alone is transformed stands the comparison down,
 * and a late file edited on disk after the decision was sealed refuses with `SLOTHLET_UPGRADED_ON_DISK`. Every row
 * runs in a child process on a small copy of the host file and a fixture file under it, with the hardened reader never
 * registered.
 *
 * @module tests/vitests/suites/permissions/framework-files-direct-read
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import path from "node:path";
import fs from "node:fs";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const SCRATCH = path.join(ROOT, "tmp");
const HOST_SOURCE = path.join(ROOT, "src", "lib", "helpers", "framework-hashes-host.mjs");

const FIXTURE =
	'import { checkFrameworkScript } from "./helpers/framework-hashes-host.mjs";\ncheckFrameworkScript();\nexport const loaded = true;\n';
const EDITED = `${FIXTURE}// edited after the package loaded\n`;

const hashOf = (text) => crypto.createHash("sha256").update(text).digest("hex");

/** The child: supplies the list, optionally seals the decision, loads the fixture and reports what the check did. */
const CHILD = `
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
const dir = process.argv[2];
const scenario = JSON.parse(process.argv[3]);
const host = await import(pathToFileURL(path.join(dir, "lib/helpers/framework-hashes-host.mjs")).href);
const hostText = fs.readFileSync(path.join(dir, "lib/helpers/framework-hashes-host.mjs"));
const hash = (data) => createHash("sha256").update(data).digest("hex");
host.useFrameworkHashes(new Map([
	["lib/helpers/framework-hashes-host.mjs", [hash(hostText)]],
	["lib/fixture.mjs", [scenario.listed]]
]));
host.useFrameworkHashDiskReader((relative) => (scenario.disk && relative === "lib/fixture.mjs" ? [scenario.disk] : null));
if (scenario.seal) host.sealFrameworkSource();
fs.writeFileSync(path.join(dir, "lib/fixture.mjs"), scenario.text);
let result;
try {
	await import(pathToFileURL(path.join(dir, "lib/fixture.mjs")).href);
	result = { ok: true };
} catch (error) {
	result = { ok: false, code: error.code };
}
result.transformed = host.frameworkSourceTransformed();
process.stdout.write(JSON.stringify(result));
`;

describe("the direct read judges the file that called the check (#2245)", () => {
	let dir;

	beforeAll(() => {
		fs.mkdirSync(SCRATCH, { recursive: true });
		dir = fs.mkdtempSync(path.join(SCRATCH, "direct-read-"));
		fs.mkdirSync(path.join(dir, "lib", "helpers"), { recursive: true });
		fs.copyFileSync(HOST_SOURCE, path.join(dir, "lib", "helpers", "framework-hashes-host.mjs"));
		fs.writeFileSync(path.join(dir, "child.mjs"), CHILD);
	});

	afterAll(() => {
		fs.rmSync(dir, { recursive: true, force: true });
	});

	const run = (scenario) => {
		const done = spawnSync(process.execPath, [path.join(dir, "child.mjs"), dir, JSON.stringify(scenario)], {
			encoding: "utf8",
			timeout: 30000
		});
		expect(done.error, `the child did not finish within 30 s: ${done.error?.message}`).toBeUndefined();
		expect(done.status, done.stderr).toBe(0);
		return JSON.parse(done.stdout);
	};

	it("leaves the comparison up when the early file is the one the list holds", () => {
		expect(run({ listed: hashOf(FIXTURE), text: FIXTURE, seal: false })).toEqual({ ok: true, transformed: false });
	});

	it("stands the comparison down when an early file alone is transformed", () => {
		expect(run({ listed: hashOf(FIXTURE), text: EDITED, seal: false })).toEqual({ ok: true, transformed: true });
	});

	it("refuses an edited late file the list on disk holds with SLOTHLET_UPGRADED_ON_DISK", () => {
		expect(run({ listed: hashOf(FIXTURE), text: EDITED, seal: true, disk: hashOf(EDITED) })).toEqual({
			ok: false,
			code: "SLOTHLET_UPGRADED_ON_DISK",
			transformed: false
		});
	});

	it("loads a late file neither list holds with no refusal", () => {
		expect(run({ listed: hashOf(FIXTURE), text: EDITED, seal: true })).toEqual({ ok: true, transformed: false });
	});
});
