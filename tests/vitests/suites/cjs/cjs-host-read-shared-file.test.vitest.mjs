/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/cjs/cjs-host-read-shared-file.test.vitest.mjs
 *	@Date: 2026-12-30T00:00:00-08:00 (1798617600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:43:45-08:00 (1798825425)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The host's own read through a CommonJS file it required itself is the host's, even once a module
 * imports the same file (#2598): the file the host required is loaded outside the instance's loader, and its frame
 * must not be refused as code compiled under the file's name, nor taken for the importing module's.
 *
 * @description
 * The host requires `shared/read.cjs` before any instance exists and calls its `get(view)`; after a module (`ga`)
 * that imports the same file is added, that read was refused with `PERMISSION_DENIED` under no rule at all, and the
 * refusal poisoned the process for every instance after. The rows run the reads in a plain Node child (the runner
 * compiles its own files, so the frames here are only true of a plain run), with no rules and with a deny rule on
 * `ga` — under the deny rule the host's call must still read as the host's, while `ga`'s own call through the file
 * is held to the rule. The ESM twin of the file never refused and stands as the control.
 *
 * Fixture (written at run time): `api/math.mjs` is the base; `gb/gb.mjs` holds the member the reads take;
 * `shared/read.cjs` and `shared/read.mjs` are the file the host loads itself and the module imports; `ga/ga.mjs`
 * imports both and hands them a view.
 * @module tests/vitests/suites/cjs/cjs-host-read-shared-file
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { describe, it, expect, beforeAll, afterAll } from "vitest";

const ROOT = path.join(process.cwd(), "tmp", "cjs-host-read-shared-file");

const MATH_SOURCE = `
export function add(a, b) { return a + b; }
`;

const GB_SOURCE = `
export const store = { x: 0 };
`;

const READ_CJS_SOURCE = `
exports.get = (view) => view.gb.store.x;
`;

const READ_MJS_SOURCE = `
export const get = (view) => view.gb.store.x;
`;

const GA_SOURCE = `
import cjs from "../shared/read.cjs";
import * as esm from "../shared/read.mjs";
export function use(kind, view) { return (kind === "read.cjs" ? cjs : esm).get(view); }
`;

// The child requires the CommonJS file and imports the ES module before it imports slothlet, exactly as the
// issue's host does: the loads are the host's own, outside any instance's loader. It then runs one instance and
// prints the four reads as `before|after|through|direct`.
const CHILD_SOURCE = `
import { createRequire } from "node:module";
const nodeRequire = createRequire(import.meta.url);
const { get } = nodeRequire("./shared/read.cjs");
const esm = await import("./shared/read.mjs");
const slothlet = (await import("@cldmv/slothlet")).default;

const runtime = process.argv[2];
const mode = process.argv[3];
const file = process.argv[4];
const deny = process.argv[5] === "deny";
const attempt = async (fn) => {
	try {
		return await fn();
	} catch (error) {
		return error.code;
	}
};
const api = await slothlet({
	base: "./api",
	runtime,
	mode,
	silent: true,
	permissions: { mode: "on", policy: "allow", rules: deny ? [{ caller: "ga.**", target: "gb.**", effect: "deny" }] : [] }
});
await api.slothlet.api.add("gb", "./gb");
await api.gb.store;
const read = file === "read.cjs" ? get : esm.get;
const before = await attempt(() => read(api));
await api.slothlet.api.add("ga", "./ga");
await api.ga.use;
const after = await attempt(() => read(api));
const through = await attempt(() => api.ga.use(file, api));
const direct = await attempt(() => api.gb.store.x);
process.stdout.write(\`\${before}|\${after}|\${through}|\${direct}\`);
await api.slothlet.shutdown();
`;

// The issue's program: one process, eight instances run in order, the CommonJS module cache shared across them.
// It prints one line per instance; every line must read 0 in every column.
const FULL_SOURCE = `
import { createRequire } from "node:module";
const nodeRequire = createRequire(import.meta.url);
const files = { "read.cjs": nodeRequire("./shared/read.cjs"), "read.mjs": await import("./shared/read.mjs") };
const slothlet = (await import("@cldmv/slothlet")).default;
const attempt = async (fn) => {
	try {
		return await fn();
	} catch (error) {
		return error.code;
	}
};
for (const runtime of ["live", "async"]) {
	for (const mode of ["eager", "lazy"]) {
		for (const [name, { get }] of Object.entries(files)) {
			const api = await slothlet({
				base: "./api",
				runtime,
				mode,
				silent: true,
				permissions: { mode: "on", policy: "allow", rules: [] }
			});
			await api.slothlet.api.add("gb", "./gb");
			await api.gb.store;
			const before = await attempt(() => get(api));
			await api.slothlet.api.add("ga", "./ga");
			await api.ga.use;
			const after = await attempt(() => get(api));
			const through = await attempt(() => api.ga.use(name, api));
			const direct = await attempt(() => api.gb.store.x);
			console.log(\`\${runtime} | \${mode} | \${name} | before ga: \${before} | after ga: \${after} | through ga: \${through} | host's own line: \${direct}\`);
			await api.slothlet.shutdown();
		}
	}
}
`;

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(path.join(ROOT, "api"), { recursive: true });
	mkdirSync(path.join(ROOT, "gb"), { recursive: true });
	mkdirSync(path.join(ROOT, "shared"), { recursive: true });
	mkdirSync(path.join(ROOT, "ga"), { recursive: true });
	writeFileSync(path.join(ROOT, "api", "math.mjs"), MATH_SOURCE);
	writeFileSync(path.join(ROOT, "gb", "gb.mjs"), GB_SOURCE);
	writeFileSync(path.join(ROOT, "shared", "read.cjs"), READ_CJS_SOURCE);
	writeFileSync(path.join(ROOT, "shared", "read.mjs"), READ_MJS_SOURCE);
	writeFileSync(path.join(ROOT, "ga", "ga.mjs"), GA_SOURCE);
	writeFileSync(path.join(ROOT, "child.mjs"), CHILD_SOURCE);
	writeFileSync(path.join(ROOT, "full.mjs"), FULL_SOURCE);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const CONFIGS = [];
for (const runtime of ["live", "async"])
	for (const mode of ["eager", "lazy"]) for (const file of ["read.cjs", "read.mjs"]) CONFIGS.push({ runtime, mode, file });

/**
 * Run one child and return its four reads.
 * @param {string} runtime - The runtime to create the instance with.
 * @param {string} mode - The mode to create the instance with.
 * @param {string} file - Which shared file the host's `get` comes from.
 * @param {boolean} deny - Whether a deny rule on `ga` reading `gb` is set.
 * @returns {string} The reads as `before|after|through|direct`.
 */
function runChild(runtime, mode, file, deny) {
	const args = ["--conditions=slothlet-dev", "child.mjs", runtime, mode, file];
	if (deny) args.push("deny");
	const child = spawnSync(process.execPath, args, { cwd: ROOT, encoding: "utf8" });
	if (child.status !== 0) throw new Error(`child failed: ${child.stderr}`);
	return child.stdout.trim();
}

describe.each(CONFIGS)(
	"the host's read through a CommonJS file it required is its own (#2598) > $runtime / $mode / $file",
	({ runtime, mode, file }) => {
		it("reads 0 with no rule set, before and after the module importing the file is added", { timeout: 60_000 }, () => {
			expect(runChild(runtime, mode, file, false)).toBe("0|0|0|0");
		});

		it("reads 0 under a deny rule on ga, whose own call through the file the rule holds", { timeout: 60_000 }, () => {
			expect(runChild(runtime, mode, file, true)).toBe("0|0|PERMISSION_DENIED|0");
		});
	}
);

describe("the host's read through a CommonJS file it required is its own (#2598) > one process, eight instances", () => {
	it("reads 0 in every instance of the process, the first as much as the later ones", { timeout: 120_000 }, () => {
		const child = spawnSync(process.execPath, ["--conditions=slothlet-dev", "full.mjs"], { cwd: ROOT, encoding: "utf8" });
		if (child.status !== 0) throw new Error(`child failed: ${child.stderr}`);
		const lines = child.stdout.trim().split("\n");
		expect(lines).toHaveLength(8);
		for (const line of lines) {
			expect(line).toMatch(/before ga: 0 \| after ga: 0 \| through ga: 0 \| host's own line: 0$/);
		}
	});
});
