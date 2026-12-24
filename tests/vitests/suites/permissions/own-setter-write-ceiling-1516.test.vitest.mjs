/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/own-setter-write-ceiling-1516.test.vitest.mjs
 *	@Date: 2026-12-23T17:04:47-08:00 (1798074287)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T17:04:47-08:00 (1798074287)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A function of the setter's own module that the setter's body calls writes the node as the host does,
 * whichever file of the module's api folder it is in and whether or not it is exported (#1516).
 *
 * @description
 * Fixture `tmp/own-setter-write-ceiling-1516`: the module `data` (`data/data.mjs`, `data/units.mjs`) holds a node `obj`
 * with one setter for each function and kind of write. `data.mjs` imports `units.mjs`, which exports one function and
 * keeps another unexported but reachable through a registry in `lib/`, outside every api folder. The module `other`
 * (`other/other.mjs`) has the same pair, and the host hands in one function of its own. A rule denies every write under
 * `data.**`. The host writes each setter, which calls one function with the node, the kind and a value:
 *
 * - a function of the module's other api file, exported or not: the setter's own code, so the write lands;
 * - a function of the module `other`, exported or not, and the host's function: another party's code, so the write is
 *   refused and the node keeps its value.
 *
 * The kinds are a data member, an element of an array the node holds, and a member the write adds. Every row runs on the
 * plain api, in a run, in a run nested in another, and in a partial scope, on every mode, runtime and
 * `caller.attribution` value. Each place writes members of its own, so one instance, with fixture files of its own,
 * serves every row of a configuration.
 *
 * @module tests/vitests/suites/permissions/own-setter-write-ceiling-1516
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "own-setter-write-ceiling-1516");
const PLACE_NAMES = ["plain", "run", "nested", "partial"];

/** What a function writes, for each kind: a data member, an element of an array, a member that is added. */
const PUT = `function put(node, kind, key, value) {
	if (kind === "data") node[key] = value;
	else if (kind === "array") node.lists[key][0] = value;
	else node["new_" + key] = value;
}
`;

/**
 * The functions a setter calls, and whether the write they make lands: the own-module ones do, the others are refused.
 * @type {Array<[string, string, boolean]>}
 */
const FUNCTIONS = [
	["unit exported", 'expUnit(this, "KIND", "NAME", v)', true],
	["unit not exported", 'registry.get("hidUnit")(this, "KIND", "NAME", v)', true],
	["other exported", 'globalThis.__expOther(this, "KIND", "NAME", v)', false],
	["other not exported", 'registry.get("hidOther")(this, "KIND", "NAME", v)', false],
	["host", 'globalThis.__hostPut(this, "KIND", "NAME", v)', false]
];
const KINDS = ["data", "array", "added"];

/**
 * The name of the setter for a place, a function and a kind. Each place writes members of its own.
 * @param {string} place - The place the host writes from.
 * @param {string} fn - The function's label.
 * @param {string} kind - The kind of write.
 * @returns {string} The setter's name, which is also the key its write uses.
 */
const nameOf = (place, fn, kind) => `${place}__${fn.replace(/ /g, "_")}__${kind}`;

/** @returns {string} The source of `data/data.mjs`: the node with its members and one setter per function and kind. */
function dataSource() {
	const members = [];
	const lists = [];
	const setters = [];
	for (const place of PLACE_NAMES)
		for (const [fn, call] of FUNCTIONS)
			for (const kind of KINDS) {
				const name = nameOf(place, fn, kind);
				members.push(`\t${name}_data: 1,`);
				lists.push(`\t\t${name}: [1],`);
				setters.push(`\tset ${name}(v) { ${call.replace("KIND", kind).replace("NAME", kind === "data" ? `${name}_data` : name)}; },`);
			}
	return `import { registry } from "../lib/registry.mjs";
import { expUnit } from "./units.mjs";
export function ping() { return 1; }
export const obj = {
${members.join("\n")}
	lists: {
${lists.join("\n")}
	},
${setters.join("\n")}
};
`;
}

/**
 * Write the fixture of one configuration into a folder of its own, so no two instances share a loaded file.
 * @param {string} root - The folder.
 * @returns {{base: string, data: string, other: string}} The folders to load.
 */
function writeFixture(root) {
	const dirs = {
		base: path.join(root, "api"),
		data: path.join(root, "data"),
		other: path.join(root, "other"),
		lib: path.join(root, "lib")
	};
	for (const dir of Object.values(dirs)) mkdirSync(dir, { recursive: true });
	writeFileSync(path.join(dirs.base, "math.mjs"), "export function add(a, b) {\n\treturn a + b;\n}\n");
	writeFileSync(path.join(dirs.lib, "registry.mjs"), "export const registry = new Map();\n");
	writeFileSync(path.join(dirs.data, "data.mjs"), dataSource());
	writeFileSync(
		path.join(dirs.data, "units.mjs"),
		`import { registry } from "../lib/registry.mjs";
${PUT}export function expUnit(node, kind, key, value) { put(node, kind, key, value); }
function hidUnit(node, kind, key, value) { put(node, kind, key, value); }
registry.set("hidUnit", hidUnit);
`
	);
	writeFileSync(
		path.join(dirs.other, "other.mjs"),
		`import { registry } from "../lib/registry.mjs";
${PUT}export function ping() { return 1; }
globalThis.__expOther = function expOther(node, kind, key, value) { put(node, kind, key, value); };
function hidOther(node, kind, key, value) { put(node, kind, key, value); }
registry.set("hidOther", hidOther);
`
	);
	return dirs;
}

beforeAll(() => rmSync(ROOT, { recursive: true, force: true }));
afterAll(() => rmSync(ROOT, { recursive: true, force: true }));

/**
 * What a check gave, or the code of what it threw.
 * @param {function(): *} fn - The check.
 * @returns {string} `"ok"`, or the code of what it threw.
 */
function codeOf(fn) {
	try {
		fn();
		return "ok";
	} catch (error) {
		return error?.code ?? error?.message;
	}
}

/**
 * What the node holds for a function and a kind after the write, read through the view the host wrote through.
 * @param {object} view - The api, or the view of a run or scope.
 * @param {string} place - The place the host wrote from.
 * @param {string} fn - The function's label.
 * @param {string} kind - The kind of write.
 * @returns {*} The member's value, or `undefined` when it was never added.
 */
function heldBy(view, place, fn, kind) {
	const name = nameOf(place, fn, kind);
	if (kind === "data") return view.data.obj[`${name}_data`];
	if (kind === "array") return view.data.obj.lists[name][0];
	return view.data.obj[`new_${name}`];
}

const DENY = [{ caller: "**", target: "data.**:write", effect: "deny" }];

describe.each([
	["async", "eager", "precise"],
	["async", "lazy", "precise"],
	["live", "eager", "precise"],
	["live", "lazy", "precise"],
	["async", "eager", "fast"],
	["async", "lazy", "fast"],
	["live", "eager", "fast"],
	["live", "lazy", "fast"]
])("own setter write ceiling %s/%s/%s", (runtime, mode, attribution) => {
	let api;

	beforeAll(async () => {
		const dirs = writeFixture(path.join(ROOT, `${runtime}-${mode}-${attribution}`));
		api = await slothlet({
			base: dirs.base,
			runtime,
			mode,
			silent: true,
			permissions: { mode: "on", policy: "allow", rules: DENY, caller: { attribution } }
		});
		await api.slothlet.api.add("data", dirs.data);
		await api.slothlet.api.add("other", dirs.other);
		await api.data.ping();
		await api.other.ping();
		await api.data.obj;
		globalThis.__hostPut = (node, kind, key, value) => {
			if (kind === "data") node[key] = value;
			else if (kind === "array") node.lists[key][0] = value;
			else node["new_" + key] = value;
		};
	});
	afterAll(async () => {
		await api?.slothlet.shutdown();
		api = null;
		delete globalThis.__hostPut;
		delete globalThis.__expOther;
	});

	const PLACES = [
		["plain", (write) => write(api)],
		["run", (write) => api.slothlet.context.run.self({}, (view) => write(view))],
		["nested", (write) => api.slothlet.context.run.self({}, () => api.slothlet.context.run.self({}, (view) => write(view)))],
		["partial", (write) => api.slothlet.context.scope({ context: {}, isolation: "partial", fn: (view) => write(view ?? api) })]
	];

	describe.each(PLACES)("%s", (place, from) => {
		describe.each(FUNCTIONS)("a setter calling %s", (fn, _call, lands) => {
			it.each(KINDS)("writes a %s member", async (kind) => {
				const seen = await from((view) => ({
					code: codeOf(() => (view.data.obj[nameOf(place, fn, kind)] = 7)),
					held: heldBy(view, place, fn, kind)
				}));
				if (lands) expect(seen).toEqual({ code: "ok", held: 7 });
				else expect(seen).toEqual({ code: "PERMISSION_DENIED", held: kind === "added" ? undefined : 1 });
			});
		});
	});
});
