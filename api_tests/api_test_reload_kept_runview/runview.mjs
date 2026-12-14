/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_reload_kept_runview/runview.mjs
 *	@Date: 2026-12-13T14:10:57-08:00 (1797199857)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-13T15:13:11-08:00 (1797203591)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The kept-reference repro of #1302 as it answers in a plain node process: a reload re-points a kept
 * node with the epoch the first run's own tree copy takes, so a kept reference read inside a run with a tree of its
 * own answers the file the reload replaced (a nested run too), and a kept reference below the reset node's direct
 * children answers the old file at every depth. A `run()` / `scope()`'s read of the same paths inside the test
 * runner answers fresh even before the fix (the runner's module environment differs), which is why this runs alone.
 * Run with `--conditions=slothlet-dev`; the first argument is the mode, the second the runtime. Prints one JSON
 * line: for every reload (of the path, the parent, everything) what a kept reference to ns/a.mjs answers outside a
 * run, inside a full run, inside one with a tree of its own (the add's path is a new one — a path the api holds
 * does not give the run a tree), and inside a nested one, and what references kept at deep, deep.inner and
 * deep.inner.a (captured before the load below them is awaited) answer after the file deep down changed — each
 * beside the same api's fresh read of the path and the answer the reference held before the reload (a full reload
 * orphans a kept reference outside runs in both modes, so its row answers what it held), so a row over it fails
 * while a kept answer differs from the one it must give.
 * @module api_tests/api_test_reload_kept_runview/runview
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { writeFileSync } from "node:fs";
import slothlet from "@cldmv/slothlet";

const [mode = "lazy", runtime = "async"] = process.argv.slice(2);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const BASE = path.join(HERE, "api");
const MADE = path.join(HERE, "made.mjs");
const A1 = 'export function f() {\n\treturn "v1";\n}\nexport const v = 1;\n';
const D1 = 'export function f() {\n\treturn "deep-v1";\n}\nexport const v = 1;\n';
const V2 = 'export function f() {\n\treturn "v2";\n}\nexport const v = 2;\n';

/**
 * What a kept node answers: its call awaited and its read, or the throw's constructor name.
 * @param {object} node - The node.
 * @returns {Promise<{call: string, v: string}>} Both answers.
 */
const answers = async (node) => {
	await node;
	let call;
	let v;
	try {
		call = JSON.stringify(await node.f());
	} catch (error) {
		call = `throw:${error?.constructor?.name}`;
	}
	try {
		v = JSON.stringify(node.v);
	} catch (error) {
		v = `throw:${error?.constructor?.name}`;
	}
	return { call, v };
};

/** The reloads the kept references follow, as the rows name them. */
const RELOADS = [
	{ name: "path", run: (api) => api.slothlet.api.reload("ns.a") },
	{ name: "parent", run: (api) => api.slothlet.api.reload("ns") },
	{ name: "full", run: (api) => api.slothlet.reload() }
];

const report = { b1: {}, b2: {} };
for (const reload of RELOADS) {
	writeFileSync(path.join(BASE, "ns/a.mjs"), A1);
	const api = await slothlet({ base: BASE, mode, runtime, silent: true });
	await api.ns.a;
	const a = api.ns.a;
	await a;
	const before = await answers(a);
	writeFileSync(path.join(BASE, "ns/a.mjs"), V2);
	await reload.run(api);
	const open = (fn) => api.slothlet.context.scope({ context: {}, isolation: "full", self: true, fn });
	report.b1[reload.name] = {
		before,
		outside: await answers(a),
		plain: await open(() => answers(a)),
		ownTree: await open(async () => {
			await api.slothlet.api.add("made", MADE);
			return answers(a);
		}),
		nested: await open(async () =>
			open(async () => {
				await api.slothlet.api.add("made", MADE);
				return answers(a);
			})
		),
		fresh: await answers(api.ns.a)
	};
	await api.shutdown();
}
for (const reload of RELOADS) {
	writeFileSync(path.join(BASE, "deep/inner/a.mjs"), D1);
	const api = await slothlet({ base: BASE, mode, runtime, silent: true });
	// The references are captured before any of them is awaited, the way module code holds a folder it is walking
	// down: the leaf is what the module awaits, the folders are stand-ins it holds on to.
	await api.deep.inner.a;
	const deep = api.deep;
	const inner = api.deep.inner;
	const leaf = api.deep.inner.a;
	await leaf;
	const beforeLeaf = await answers(leaf);
	writeFileSync(path.join(BASE, "deep/inner/a.mjs"), V2);
	await reload.run(api);
	report.b2[reload.name] = {
		beforeLeaf,
		top: await answers(deep),
		inner: await answers(inner),
		leaf: await answers(leaf),
		freshTop: await answers(api.deep),
		freshInner: await answers(api.deep.inner),
		freshLeaf: await answers(api.deep.inner.a)
	};
	await api.shutdown();
}
console.log(JSON.stringify(report));
process.exit(0);
