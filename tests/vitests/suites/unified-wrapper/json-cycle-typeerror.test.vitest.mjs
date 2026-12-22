/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/unified-wrapper/json-cycle-typeerror.test.vitest.mjs
 *	@Date: 2026-12-22T01:45:51-08:00 (1797932751)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T01:45:51-08:00 (1797932751)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview `JSON.stringify` of a folder-loaded export that holds a cycle throws the `TypeError` plain JS throws,
 * not a stack overflow (#2050).
 *
 * @description
 * Fixture `api_test_2050_json_cycle` (`api/syn.mjs`) exports every cycle shape — an object that refers back to itself, a
 * two-object ring, an object two levels down that refers back to its root, a function member that holds its holder, a
 * child that points at its parent — and one acyclic value beside them. Serializing a node rebuilds the value it fronts
 * by walking it; a member that refers back to a value already on the walk handed back that value's wrapper again, so
 * the walk recursed into the same wrapper until the stack overflowed and the host got `RangeError`, where the same
 * plain twin gets JSON's own `TypeError` ("Converting circular structure to JSON"). The serializer now answers a
 * wrapper already on the walk with the object being rebuilt for it, so the rebuilt value holds the cycle the value
 * holds and JSON throws its own `TypeError` for it, as the plain twin's. A function member holds no place in JSON
 * (it is left out, as it is on the twin), so its row pins the twin's string, and `util.inspect` (which prints the
 * cycle as `[Circular *1]`) and `structuredClone` (which walks the node's own members and refuses the function as the
 * twin's is refused) do not go through the serializer; their rows pin that they keep answering as the twin's.
 *
 * Every row runs against the plain twin of the same shape built in the test: what the node gives, the twin gives, the
 * `TypeError` included. Under vitest's module runner each file is evaluated in its importer's flow, so the rows run in
 * Node processes of their own, all the rows in one process (see permissions-load-flow).
 *
 * @module tests/vitests/suites/unified-wrapper/json-cycle-typeerror
 */
import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { isDeepStrictEqual } from "node:util";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const DIR = path.resolve(ROOT, "api_tests/api_test_2050_json_cycle/api");

const SHAPES = ["x", "ring0", "two", "fnHolder", "child", "plain"];
/** The shapes whose cycle JSON.stringify walks: the function member holds no place in JSON. */
const CYCLIC = ["x", "ring0", "two", "child"];

const CONFIGS = [];
for (const mode of ["eager", "lazy"])
	for (const runtime of ["async", "live"])
		for (const permissions of ["off", "on"])
			CONFIGS.push({ name: `${mode} / ${runtime} / permissions ${permissions}`, mode, runtime, permissions });

/**
 * The plain twin of the fixture's exports: the same shapes with nothing of slothlet behind them.
 * @param {string} shape - The export's name.
 * @returns {*} The twin value.
 */
function twinOf(shape) {
	const x = { secret: 1 };
	x.self = x;
	const peer = { name: "peer" };
	const ring = { name: "ring" };
	peer.peer = ring;
	ring.peer = peer;
	const two = { name: "two" };
	two.a = { b: { root: two } };
	const fnHolder = { name: "fn" };
	fnHolder.fn = function pick() {
		return "fn";
	};
	fnHolder.fn.owner = fnHolder;
	const child = { name: "child" };
	child.a = {};
	child.a.me = child;
	const plain = { ok: 1, list: [1, 2], nested: { deep: "v" } };
	return { x, ring0: peer, two, fnHolder, child, plain }[shape];
}

/** What JSON gives for a value: its string, or `TypeError` / the other error's name. */
const jsonOf = (value) => {
	try {
		return JSON.stringify(value);
	} catch (error) {
		return error instanceof TypeError && String(error.message).startsWith("Converting circular structure to JSON")
			? "TypeError"
			: `threw ${error?.name}`;
	}
};

/** What a structured clone gives for a value: whether it deep-equals the twin, or the error's name. */
const cloneOf = (value, twin) => {
	try {
		return isDeepStrictEqual(structuredClone(value), twin) ? "clone" : "different";
	} catch (error) {
		return `threw ${error?.name}`;
	}
};

/**
 * Build the fixture's instance once per config, all rows in one Node process of their own, and record what each
 * serialization of each export gave. The script defines its own twins and helpers: a function this file defines
 * cannot be handed to the child as its source, which the module runner has rewritten, so the helpers here are the
 * script's own.
 * @returns {Record<string, string>} What each kind gave, by config, shape and kind.
 */
function runRows() {
	const script = `
		import slothlet from "@cldmv/slothlet";
		import { inspect, isDeepStrictEqual } from "node:util";
		const keep = setInterval(() => {}, 1000);
		const SHAPES = ${JSON.stringify(SHAPES)};
		const CYCLIC = ${JSON.stringify(CYCLIC)};
		// The plain twin of the fixture's exports: the same shapes with nothing of slothlet behind them.
		const twinOf = (shape) => {
			const x = { secret: 1 };
			x.self = x;
			const peer = { name: "peer" };
			const ring = { name: "ring" };
			peer.peer = ring;
			ring.peer = peer;
			const two = { name: "two" };
			two.a = { b: { root: two } };
			const fnHolder = { name: "fn" };
			fnHolder.fn = function pick() {
				return "fn";
			};
			fnHolder.fn.owner = fnHolder;
			const child = { name: "child" };
			child.a = {};
			child.a.me = child;
			const plain = { ok: 1, list: [1, 2], nested: { deep: "v" } };
			return { x, ring0: peer, two, fnHolder, child, plain }[shape];
		};
		// What JSON gives for a value: its string, or the name of the error it threw. The cycle error the twin
		// throws is recorded as "TypeError", the name the row expects, not the message it carries.
		const jsonOf = (value) => {
			try {
				return JSON.stringify(value);
			} catch (error) {
				return error instanceof TypeError && String(error.message).startsWith("Converting circular structure to JSON")
					? "TypeError"
					: \`threw \${error?.name}\`;
			}
		};
		// What a structured clone gives for a value: whether it deep-equals the twin, or the error's name.
		const cloneOf = (value, twin) => {
			try {
				return isDeepStrictEqual(structuredClone(value), twin) ? "clone" : "different";
			} catch (error) {
				return \`threw \${error?.name}\`;
			}
		};
		const CONFIGS = ${JSON.stringify(CONFIGS.map(({ mode, runtime, permissions }) => ({ mode, runtime, permissions })))};
		const out = {};
		for (const { mode, runtime, permissions } of CONFIGS) {
			const api = await slothlet({
				base: ${JSON.stringify(DIR)}, mode, runtime, silent: true,
				...(permissions === "on" ? { permissions: { mode: "on" } } : {})
			});
			for (const shape of SHAPES) {
				const twin = twinOf(shape);
				out[\`\${mode}|\${runtime}|\${permissions}|\${shape}|json\`] = jsonOf(api.syn[shape]);
				try {
					const shown = inspect(api.syn[shape], { depth: 4 });
					out[\`\${mode}|\${runtime}|\${permissions}|\${shape}|inspect\`] =
						CYCLIC.includes(shape) || shape === "fnHolder" ? (shown.includes("[Circular") ? "circular" : "no circular marker") : shown;
				} catch (error) {
					out[\`\${mode}|\${runtime}|\${permissions}|\${shape}|inspect\`] = \`threw \${error?.name}\`;
				}
				out[\`\${mode}|\${runtime}|\${permissions}|\${shape}|clone\`] = cloneOf(api.syn[shape], twin);
			}
			await api.slothlet.shutdown();
		}
		process.stdout.write("RESULT " + JSON.stringify(out) + "\\n");
		clearInterval(keep);
	`;
	const child = spawnSync(process.execPath, ["--conditions=slothlet-dev", "--input-type=module", "-e", script], {
		cwd: ROOT,
		encoding: "utf8",
		timeout: 240000
	});
	const line = String(child.stdout)
		.split("\n")
		.find((text) => text.startsWith("RESULT "));
	if (!line) throw new Error(`no result: ${child.stderr}`);
	return JSON.parse(line.slice("RESULT ".length));
}

describe("JSON of a folder-loaded export that holds a cycle (#2050)", () => {
	/** @type {Record<string, string>|null} */
	let rows = null;
	const answers = () => (rows ??= runRows());

	describe.each(CONFIGS)("$name", ({ mode, runtime, permissions }) => {
		it.each(SHAPES)("serializes $shape as its plain twin does", (shape) => {
			const twin = twinOf(shape);
			const key = (kind) => `${mode}|${runtime}|${permissions}|${shape}|${kind}`;
			// JSON: the cyclic shapes throw JSON's own TypeError, as the twin's does; the function member holds no
			// place in JSON and the acyclic value serializes to the twin's string.
			expect(answers()[key("json")]).toBe(jsonOf(twin));
			// util.inspect prints the cycle as [Circular], as it prints the twin's, and the acyclic value as itself.
			if (CYCLIC.includes(shape) || shape === "fnHolder") expect(answers()[key("inspect")]).toBe("circular");
			else expect(answers()[key("inspect")]).toContain("deep: 'v'");
			// structuredClone walks the node's own members: the cyclic shapes clone to their twins, the function
			// member is refused as the twin's is.
			expect(answers()[key("clone")]).toBe(cloneOf(twin, twin));
		});
	});
});
