/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_reload_kept_nested_runs/nested-open.mjs
 *	@Date: 2026-12-14T00:13:25-08:00 (1797236005)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-14T00:13:25-08:00 (1797236005)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The kept-copy repro of #1453 (review round 2): an outer run with a tree of its own is open and has read
 * `y` before the host changes the files and reloads. A run nested in it starts on the outer run's copy, so it reads what
 * the outer copy read (`y` as it was); a file the outer copy never read takes the reload's version in lazy mode, and
 * eager mode's copy read every file when it was built. The nested runs add to the api, or add nothing, one and two deep.
 * Runs alone in a plain node process with `--conditions=slothlet-dev`. The arguments are the mode and the runtime.
 * Prints one JSON line keyed `<target>|<adds>|<depth>`.
 * @module api_tests/api_test_reload_kept_nested_runs/nested-open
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
 * Open `depth` runs inside one another and read in the innermost, each adding to the api or none of them.
 * @param {object} api - The api.
 * @param {object} shape - The case: `depth`, `adds`, `isolation`, and `inner`, a reload made inside the innermost run.
 * @param {number} [level=shape.depth] - How many runs are left to open.
 * @returns {Promise<object>} The innermost run's answers.
 */
const nest = (api, shape, level = shape.depth) =>
	api.slothlet.context.scope({
		context: {},
		isolation: shape.isolation,
		self: true,
		fn: async (view) => {
			if (shape.adds) await api.slothlet.api.add(`nested${level}`, MADE);
			if (level > 1) return nest(api, shape, level - 1);
			if (shape.inner) await api.slothlet.api.reload(shape.target);
			return { api: await read(api), view: await read(view) };
		}
	});

/**
 * The cases: every reload path with the nested runs adding or not, one and two deep, then the other axes one at a time.
 * @type {Array<object>}
 */
const CASES = [];
for (const target of ["ns", "ns.sub"]) {
	for (const adds of [true, false]) for (const depth of [1, 2]) CASES.push({ target, adds, depth });
}
CASES.push({ target: ".", adds: true, depth: 1 }, { target: ".", adds: false, depth: 2 });
CASES.push({ target: "ns", adds: true, depth: 2, isolation: "partial" });
CASES.push({ target: "ns", adds: true, depth: 1, deny: true });
CASES.push({ target: "ns", adds: true, depth: 2, inner: true }, { target: "ns", adds: false, depth: 1, inner: true });

const report = {};
for (const shape of CASES) {
	const { target, isolation = "full", deny = false } = shape;
	write(1);
	const permissions = deny ? { permissions: { policy: "deny", rules: [{ caller: "**", target: "**", effect: "allow" }] } } : {};
	const api = await slothlet({ base: BASE, mode, runtime, silent: true, ...permissions });
	let ready;
	let release;
	const readyPromise = new Promise((resolve) => {
		ready = resolve;
	});
	const gate = new Promise((resolve) => {
		release = resolve;
	});
	const outer = api.slothlet.context.scope({
		context: {},
		isolation,
		self: true,
		fn: async (view) => {
			// An add gives the outer run a tree of its own; reading `y` loads it there before the reload.
			await api.slothlet.api.add("outer", MADE);
			await view.ns.sub.y.f();
			ready();
			await gate;
			return nest(api, { ...shape, isolation });
		}
	});
	await readyPromise;
	write(2);
	await api.slothlet.api.reload(target);
	release();
	report[JSON.stringify([target, shape.adds, shape.depth, isolation, deny, shape.inner === true])] = await outer;
	await api.shutdown();
}
write(1);
console.log(JSON.stringify(report));
process.exit(0);
