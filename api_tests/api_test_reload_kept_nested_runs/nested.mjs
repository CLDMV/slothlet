/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_reload_kept_nested_runs/nested.mjs
 *	@Date: 2026-12-13T21:27:15-08:00 (1797226035)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-13T21:27:15-08:00 (1797226035)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The nested-run repro of #1453: a folder reloaded after its files changed, then read inside runs nested
 * in one another, each of which adds to the api. The outer run reads nothing, only `y`, or every file; the innermost
 * run reads all four files through the api and through its view. Runs alone in a plain node process with
 * `--conditions=slothlet-dev`. The arguments are the mode and the runtime. Prints one JSON line keyed by
 * `<target>|<outer read>|<depth>`.
 * @module api_tests/api_test_reload_kept_nested_runs/nested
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
	for (const [name, file] of Object.entries(FILES)) {
		writeFileSync(path.join(BASE, file), `export function f() {\n\treturn "${name}${version}";\n}\n`);
	}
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

/**
 * Open `depth` runs inside one another, each adding to the api, and read in the innermost.
 * @param {object} api - The api.
 * @param {number} depth - How many runs.
 * @returns {Promise<object>} The innermost run's answers.
 */
const nest = async (api, depth) => {
	if (depth === 0) return { api: await read(api), view: null };
	return api.slothlet.context.scope({
		context: {},
		isolation: "full",
		self: true,
		fn: async (view) => {
			await api.slothlet.api.add(`made${depth}`, MADE);
			const inner = depth === 1 ? { api: await read(api), view: await read(view) } : await nest(api, depth - 1);
			return inner;
		}
	});
};

/**
 * What the outer run reads before the inner ones open.
 * @type {Record<string, (view: object) => Promise<unknown>>}
 */
const OUTER = {
	nothing: async () => null,
	y: async (view) => view.ns.sub.y.f(),
	all: async (view) => read(view)
};

const report = {};
for (const target of ["ns", "ns.sub"]) {
	for (const outer of Object.keys(OUTER)) {
		for (const depth of [2, 3, 4]) {
			write(1);
			const api = await slothlet({ base: BASE, mode, runtime, silent: true });
			await api.ns.sub.y;
			write(2);
			await api.slothlet.api.reload(target);
			report[`${target}|${outer}|${depth}`] = await api.slothlet.context.scope({
				context: {},
				isolation: "full",
				self: true,
				fn: async (view) => {
					await api.slothlet.api.add("outer", MADE);
					await OUTER[outer](view);
					return nest(api, depth - 1);
				}
			});
			await api.shutdown();
		}
	}
}
write(1);
console.log(JSON.stringify(report));
process.exit(0);
