/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_reload_kept_runtree/runtree.mjs
 *	@Date: 2026-12-13T18:00:00-08:00 (1797213600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-13T18:00:00-08:00 (1797213600)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The kept-tree repro of #1302 at depth: a folder reloaded after its files changed, then read in a run
 * that adds to the api (so the run has a tree of its own). The first file under `ns.sub` loads before the change; the
 * files below it (depths 2 to 4) load for the first time inside the run. Runs alone in a plain node process with
 * `--conditions=slothlet-dev` (inside the test runner a run reads fresh files either way). The arguments are the mode
 * and the runtime. Prints one JSON line: for each reload, the answers of `y`, `z`, `w` and `u` read through the api
 * and through the run's own view.
 * @module api_tests/api_test_reload_kept_runtree/runtree
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { writeFileSync } from "node:fs";
import slothlet from "@cldmv/slothlet";

const [mode = "lazy", runtime = "async"] = process.argv.slice(2);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const BASE = path.join(HERE, "api");
const MADE = path.join(HERE, "made.mjs");
const FILES = { y: "ns/sub/y.mjs", z: "ns/sub/deep/z.mjs", w: "ns/sub/deep/deeper/w.mjs", u: "ns/sub/deep/deeper/deepest/u.mjs" };

/**
 * Write every file with the version's answer.
 * @param {number} version - The version.
 * @returns {void}
 */
const write = (version) => {
	for (const [name, file] of Object.entries(FILES))
		writeFileSync(path.join(BASE, file), `export function f() {\n\treturn "${name}${version}";\n}\n`);
};

/**
 * What the four files answer, read off a root.
 * @param {object} root - The api, or a run's view.
 * @returns {Promise<Record<string, string>>} Each answer, or the throw's constructor name.
 */
const read = async (root) => {
	const nodes = {
		y: () => root.ns.sub.y,
		z: () => root.ns.sub.deep.z,
		w: () => root.ns.sub.deep.deeper.w,
		u: () => root.ns.sub.deep.deeper.deepest.u
	};
	const answered = {};
	for (const [name, get] of Object.entries(nodes)) {
		try {
			answered[name] = await get().f();
		} catch (error) {
			answered[name] = `throw:${error?.constructor?.name}`;
		}
	}
	return answered;
};

const report = {};
for (const target of ["ns", "ns.sub"]) {
	write(1);
	const api = await slothlet({ base: BASE, mode, runtime, silent: true });
	await api.ns.sub.y;
	write(2);
	await api.slothlet.api.reload(target);
	report[target] = await api.slothlet.context.scope({
		context: {},
		isolation: "full",
		self: true,
		fn: async (view) => {
			await api.slothlet.api.add("made", MADE);
			return { api: await read(api), view: await read(view) };
		}
	});
	await api.shutdown();
}
write(1);
console.log(JSON.stringify(report));
process.exit(0);
