/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/core/reload-seal-release.test.vitest.mjs
 *	@Date: 2026-12-19T03:35:53-08:00 (1797680153)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T03:46:44-08:00 (1797680804)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The scripts a stamped CommonJS load is sealed with last as long as the tree that loaded them, and no
 * longer. Reloads of a CommonJS leaf's path seal one script each and keep them while the tree stands; a full reload
 * builds the tree anew and lets go of them, and so does a shutdown; a run's reloads keep theirs with the run, which lets
 * go of them when it ends. Counted through the record of known scripts on the object slothlet copies share, in a process
 * of its own run with `--expose-gc`, after running the collector until the count settles or a fixed number of rounds
 * pass.
 *
 * Fixture (written at run time): `cjsprobe/cjsprobe.cjs` answers a value.
 *
 * @module tests/vitests/suites/core/reload-seal-release
 */
import path from "node:path";
import { spawnSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";

const ROOT = path.join(process.cwd(), "tmp", "reload-seal-release");
const PROBE = path.join(ROOT, "probe.mjs");

// How many reloads of the leaf's path, of the whole instance, and in a run.
const RELOADS = 5;

const PROBE_SOURCE = `
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { mkdirSync, writeFileSync } from "node:fs";
import slothlet from "@cldmv/slothlet";

const [runtime, mode] = process.argv.slice(2);
const BASE = path.join(path.dirname(fileURLToPath(import.meta.url)), runtime + "-" + mode, "api");
mkdirSync(path.join(BASE, "cjsprobe"), { recursive: true });
const FILE = path.join(BASE, "cjsprobe", "cjsprobe.cjs");
writeFileSync(FILE, "exports.later = function later() {\\n\\treturn 1;\\n};\\n");
const known = () => {
	const state = globalThis[Symbol.for("@cldmv/slothlet.instanceImports")];
	return state.scripts.hashes(state.scriptKeyOf(pathToFileURL(FILE).href)).length;
};
// The collector runs until the count is down to what is expected, or for a fixed number of rounds. Reading the count
// keeps every seal it looks at alive to the end of that turn, so each collection runs in a turn of its own.
const turn = () => new Promise((resolve) => setImmediate(resolve));
const settle = async (expected) => {
	for (let round = 0; round < 50; round++) {
		await turn();
		globalThis.gc();
		await turn();
		if (known() <= expected) break;
	}
	return known();
};
const out = {};
const api = await slothlet({ base: BASE, runtime, mode, silent: true });
await api.cjsprobe.later();
out.load = known();
for (let index = 0; index < ${RELOADS}; index++) {
	await api.slothlet.api.reload("cjsprobe");
	await api.cjsprobe.later();
}
out.path = await settle(0);
await api.slothlet.reload();
await api.cjsprobe.later();
out.full = await settle(out.load);
for (let index = 0; index < ${RELOADS}; index++) {
	await api.slothlet.reload();
	await api.cjsprobe.later();
}
out.fulls = await settle(out.load);
await api.slothlet.context.run({ who: "run" }, async () => {
	for (let index = 0; index < ${RELOADS}; index++) {
		await api.slothlet.reload();
		await api.cjsprobe.later();
	}
	out.inRun = known();
});
await api.slothlet.shutdown();
out.shutdown = await settle(out.load);
console.log(JSON.stringify(out));
`;

/**
 * Run the probe in a process of its own.
 * @param {string} runtime - The runtime.
 * @param {string} mode - The mode.
 * @returns {{load: number, path: number, full: number, fulls: number, inRun: number, shutdown: number}} The counts.
 */
function probe(runtime, mode) {
	const run = spawnSync(process.execPath, ["--expose-gc", "--conditions=slothlet-dev", PROBE, runtime, mode], {
		encoding: "utf8",
		timeout: 120_000
	});
	expect(run.stderr).toBe("");
	return JSON.parse(run.stdout.trim());
}

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(ROOT, { recursive: true });
	writeFileSync(PROBE, PROBE_SOURCE);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

describe.each([["async"], ["live"]])("%s runtime: the scripts of stamped CommonJS loads", (runtime) => {
	describe.each([["eager"], ["lazy"]])("%s mode", (mode) => {
		it("are kept while the tree stands, and let go of by a full reload, the run that made them and a shutdown", () => {
			const counts = probe(runtime, mode);
			// Each reload of the leaf's path seals one script, kept while the tree that loaded it stands.
			expect(counts.path).toBe(counts.load + RELOADS);
			// A full reload builds the tree anew: the scripts the earlier tree sealed go with it, however many reloads follow.
			expect(counts.full).toBe(counts.load);
			expect(counts.fulls).toBe(counts.load);
			// A run's reloads seal scripts of their own while the run is open.
			expect(counts.inRun).toBeGreaterThan(counts.load);
			// The run's scripts go with it, and nothing the instance sealed outlives its shutdown.
			expect(counts.shutdown).toBe(counts.load);
		});
	});
});
