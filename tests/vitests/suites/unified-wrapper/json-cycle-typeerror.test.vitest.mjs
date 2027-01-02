/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/unified-wrapper/json-cycle-typeerror.test.vitest.mjs
 *	@Date: 2026-12-22T01:45:51-08:00 (1797932751)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T17:37:36-08:00 (1798249056)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview `JSON.stringify` of a folder-loaded export that holds a cycle throws the `TypeError` plain JS throws,
 * not a stack overflow (#2050), and what a gated caller's serialization redacts stays redacted through the cycle
 * (#2050).
 *
 * @description
 * Fixture `api_test_2050_json_cycle` (`api/syn.mjs`, `api/cross/`) exports every cycle shape — an object that refers
 * back to itself, a two-object ring, an object two levels down that refers back to its root, a function member that
 * holds its holder, a child that points at its parent, and a cycle that crosses two files — and one acyclic value
 * beside them. Serializing a node rebuilds the value it fronts by walking it; a member that refers back to a value
 * already on the walk handed back that value's wrapper again, so the walk recursed into the same wrapper until the
 * stack overflowed and the host got `RangeError`, where the same plain twin gets JSON's own `TypeError` ("Converting
 * circular structure to JSON"). The serializer now answers a wrapper already on the walk with the object being rebuilt
 * for it, so the rebuilt value holds the cycle the value holds and JSON throws its own `TypeError` for it, as the
 * plain twin's. A function member holds no place in JSON (it is left out, as it is on the twin), so its row pins the
 * twin's string, and `util.inspect` (which prints the cycle as `[Circular *1]`) and `structuredClone` (which walks the
 * node's own members and refuses the function as the twin's is refused) do not go through the serializer; their rows
 * pin that they keep answering as the twin's. A cycle-breaking replacer — the first sight of an object kept, the next
 * answered "[C]" — walks the same value without throwing, and its output is the twin's.
 *
 * The gated half (`api/gated.mjs`, `api/callers/reader.mjs`) holds the same cyclic shapes with a `secret` member the
 * rules deny a caller module: every serialization runs inside that caller, so what the redaction leaves out is decided
 * for it. A snapshot's member that refers back to an object already on the redaction's walk used to hand back the
 * original, which still holds the denied member, so the denied value came out through the cycle point — a
 * cycle-breaking replacer, `toJSON()` called directly, or a spread read it at depth two. The redaction now answers a
 * back-reference with the copy being built for that object, so the denied member is gone from the cycle point too, and
 * the outputs are what the redacted plain twin's are; the denied member never appears. The permission-less config
 * carries no rules: the caller reads the secret, and its outputs are the full twin's.
 *
 * Every row runs against the plain twin of the same shape built in the test: what the node gives, the twin gives, the
 * `TypeError` and its full message included. Under vitest's module runner each file is evaluated in its importer's
 * flow, so the rows run in Node processes of their own, all the rows in one process (see permissions-load-flow).
 *
 * @module tests/vitests/suites/unified-wrapper/json-cycle-typeerror
 */
import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { inspect, isDeepStrictEqual } from "node:util";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const DIR = path.resolve(ROOT, "api_tests/api_test_2050_json_cycle/api");

const SHAPES = ["x", "ring0", "two", "fnHolder", "child", "cross", "plain"];
/** The shapes whose cycle JSON.stringify walks: the function member holds no place in JSON. */
const CYCLIC = ["x", "ring0", "two", "child", "cross"];

const CONFIGS = [];
for (const mode of ["eager", "lazy"])
	for (const runtime of ["async", "live"])
		for (const permissions of ["off", "precise", "fast"])
			CONFIGS.push({ name: `${mode} / ${runtime} / permissions ${permissions}`, mode, runtime, permissions });

/** The gated shapes and the ways the denied caller serializes them. */
const GATED_SHAPES = ["cyc", "ring0", "deep"];
const GATED_KINDS = ["plain", "replacer", "toJSONDirect", "spread"];

const GATED_CONFIGS = [];
for (const mode of ["eager", "lazy"])
	for (const runtime of ["async", "live"])
		for (const permissions of ["off", "precise", "fast"])
			GATED_CONFIGS.push({ name: `${mode} / ${runtime} / permissions ${permissions}`, mode, runtime, permissions });

/** Gated reads beside the cycle rows: the shape and the way the denied caller reads it. */
const HELD_ROWS = [
	["tj", "plain"],
	["gsh", "plain"],
	["withFn", "plain"],
	["kept", "method"]
];

/**
 * What the plain twin of a held row gives, with what the reader's rules deny taken out.
 * @param {string} shape - The gated export's name.
 * @param {boolean} denied - Whether the reader's rules apply.
 * @returns {string} The expected answer.
 */
function heldTwinOf(shape, denied) {
	const held = { open: "ok", hidden: "H" };
	const pair = { a: held, b: denied ? { open: "ok" } : held };
	const withFn = denied ? { open: "ok", list: [1] } : { open: "ok", secret: "S3CR3T", list: [1] };
	return { tj: JSON.stringify(pair), gsh: JSON.stringify({ g: pair }), withFn: JSON.stringify(withFn), kept: "kept" }[shape];
}

/** The plain twin of the two-object default export (#1995). */
function pairdefTwin() {
	const first = { name: "first" };
	const second = { name: "second" };
	first.other = second;
	second.other = first;
	return { first, second };
}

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
	const crossTwo = { name: "two" };
	const cross = { name: "one", two: crossTwo };
	crossTwo.one = cross;
	const plain = { ok: 1, list: [1, 2], nested: { deep: "v" } };
	return { x, ring0: peer, two, fnHolder, child, cross, plain }[shape];
}

/**
 * The plain twin of a gated export: the same shape with nothing of slothlet behind it, with every `secret` taken
 * out when the reader's rules deny it, as the redaction leaves the node's.
 * @param {string} shape - The gated export's name.
 * @param {boolean} denied - Whether the reader's rules deny `secret`.
 * @returns {*} The twin value.
 */
function gatedTwinOf(shape, denied) {
	const cyc = { open: "ok", secret: "S3CR3T" };
	cyc.self = cyc;
	const peer = { open: "ok", secret: "S3CR3T" };
	const ring = { open: "ok", secret: "S3CR3T" };
	peer.peer = ring;
	ring.peer = peer;
	const deep = { open: "ok", secret: "S3CR3T" };
	deep.a = { b: { root: deep } };
	const twin = { cyc, ring0: peer, deep }[shape];
	if (denied) {
		delete twin.secret;
		// ring0's ring carries its own secret; deep's root is deep itself, whose secret is already gone.
		if (shape === "ring0") delete twin.peer.secret;
	}
	return twin;
}

/** What JSON gives for a value: its string, or the `TypeError`'s full message, or the other error's name. */
const jsonOf = (value) => {
	try {
		return JSON.stringify(value);
	} catch (error) {
		return error instanceof TypeError ? error.message : `threw ${error?.name}`;
	}
};

/**
 * What JSON gives for a value through a cycle-breaking replacer: the first sight of an object is kept, the next
 * answers "[C]".
 * @param {*} value - The value to serialize.
 * @returns {string} What it gave, or the name of the error it threw.
 */
const replacerOf = (value) => {
	const seen = new Set();
	try {
		return JSON.stringify(value, (key, item) => {
			if (typeof item === "object" && item !== null) {
				if (seen.has(item)) return "[C]";
				seen.add(item);
			}
			return item;
		});
	} catch (error) {
		return `threw ${error?.name}`;
	}
};

/** What `util.inspect` shows for a value at the depth the rows read. */
const inspectOf = (value) => inspect(value, { depth: 4 });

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
			const crossTwo = { name: "two" };
			const cross = { name: "one", two: crossTwo };
			crossTwo.one = cross;
			const plain = { ok: 1, list: [1, 2], nested: { deep: "v" } };
			return { x, ring0: peer, two, fnHolder, child, cross, plain }[shape];
		};
		// What JSON gives for a value: its string, or the TypeError's full message, or the other error's name.
		const jsonOf = (value) => {
			try {
				return JSON.stringify(value);
			} catch (error) {
				return error instanceof TypeError ? error.message : \`threw \${error?.name}\`;
			}
		};
		// What JSON gives through a cycle-breaking replacer: the first sight of an object kept, the next "[C]".
		const replacerOf = (value) => {
			const seen = new Set();
			try {
				return JSON.stringify(value, (key, item) => {
					if (typeof item === "object" && item !== null) {
						if (seen.has(item)) return "[C]";
						seen.add(item);
					}
					return item;
				});
			} catch (error) {
				return \`threw \${error?.name}\`;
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
				...(permissions === "off"
					? {}
					: { permissions: { mode: "on", caller: { attribution: permissions } } })
			});
			for (const shape of SHAPES) {
				const twin = twinOf(shape);
				// The cross leaf is awaited: a lazy node that has not loaded answers undefined to a serialization,
				// as the docs' "await first" says, and the twin's is a loaded value.
				const node = shape === "cross" ? await api.cross.one : api.syn[shape];
				out[\`\${mode}|\${runtime}|\${permissions}|\${shape}|json\`] = jsonOf(node);
				out[\`\${mode}|\${runtime}|\${permissions}|\${shape}|inspect\`] = inspect(node, { depth: 4 });
				out[\`\${mode}|\${runtime}|\${permissions}|\${shape}|clone\`] = cloneOf(node, twin);
				out[\`\${mode}|\${runtime}|\${permissions}|\${shape}|replacer\`] = replacerOf(node);
			}
			out[\`\${mode}|\${runtime}|\${permissions}|pairdef|json\`] = jsonOf(await api.pairdef);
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

/**
 * Build the gated fixture's instance once per config — the deny rule denying `gated.**.secret` to the caller
 * module under `callers.**` — and record what each serialization the caller's leaves run gave.
 * @returns {Record<string, string>} What each kind gave, by config, shape and kind.
 */
function runGatedRows() {
	const script = `
		import slothlet from "@cldmv/slothlet";
		const keep = setInterval(() => {}, 1000);
		const SHAPES = ${JSON.stringify(GATED_SHAPES)};
		const KINDS = ${JSON.stringify(GATED_KINDS)};
		const HELD_ROWS = ${JSON.stringify(HELD_ROWS)};
		const CONFIGS = ${JSON.stringify(GATED_CONFIGS.map(({ mode, runtime, permissions }) => ({ mode, runtime, permissions })))};
		const out = {};
		for (const { mode, runtime, permissions } of CONFIGS) {
			const api = await slothlet({
				base: ${JSON.stringify(DIR)}, mode, runtime, silent: true,
				...(permissions === "off"
					? {}
					: {
							permissions: {
								policy: "allow",
								rules: ["gated.**.secret", "gated.tj.b.hidden", "gated.gsh.g.b.hidden"].map((target) => ({
									caller: "callers.**",
									target,
									effect: "deny"
								})),
								...(permissions === "fast" ? { caller: { attribution: "fast" } } : {})
							}
						})
			});
			for (const shape of SHAPES) {
				for (const kind of KINDS) {
					out[\`\${mode}|\${runtime}|\${permissions}|\${shape}|\${kind}\`] = await api.callers.reader[kind](shape);
				}
			}
			for (const [shape, kind] of HELD_ROWS) {
				out[\`\${mode}|\${runtime}|\${permissions}|\${shape}|\${kind}\`] = await api.callers.reader[kind](shape);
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
			// JSON: the cyclic shapes throw JSON's own TypeError with the twin's full message, the function member
			// holds no place in JSON and the acyclic value serializes to the twin's string.
			expect(answers()[key("json")]).toBe(jsonOf(twin));
			// util.inspect prints the cycle as [Circular *1], the twin's exact numbering, and the acyclic value as
			// itself.
			if (CYCLIC.includes(shape) || shape === "fnHolder") expect(answers()[key("inspect")]).toBe(inspectOf(twin));
			else expect(answers()[key("inspect")]).toContain("deep: 'v'");
			// structuredClone walks the node's own members: the cyclic shapes clone to their twins, the function
			// member is refused as the twin's is.
			expect(answers()[key("clone")]).toBe(cloneOf(twin, twin));
			// A cycle-breaking replacer walks the value without throwing, and its output is the twin's.
			expect(answers()[key("replacer")]).toBe(replacerOf(twin));
		});
	});
});

describe("JSON of a read-gated cyclic export keeps its denied member out of the cycle (#2050)", () => {
	/** @type {Record<string, string>|null} */
	let rows = null;
	const answers = () => (rows ??= runGatedRows());

	describe.each(GATED_CONFIGS)("$name", ({ mode, runtime, permissions }) => {
		const denied = permissions !== "off";

		it.each(GATED_SHAPES)("serializes $shape as the twin the reader's rules leave", (shape) => {
			const twin = gatedTwinOf(shape, denied);
			const key = (kind) => `${mode}|${runtime}|${permissions}|${shape}|${kind}`;
			// Plain JSON: the redacted snapshot throws the twin's TypeError with its full message, the
			// permission-less config serializes the full twin's string.
			expect(answers()[key("plain")]).toBe(jsonOf(twin));
			// The cycle-breaking replacer and toJSON() called directly: what they give is the twin's, and the
			// denied member is nowhere in it — the permission-less config reads it, as its twin holds it.
			for (const kind of ["replacer", "toJSONDirect"]) {
				expect(answers()[key(kind)]).toBe(replacerOf(twin));
				if (denied) expect(answers()[key(kind)]).not.toContain("S3CR3T");
			}
			// A spread serializes through the node's own reads: whatever it gives, the denied member is nowhere in
			// it, and the permission-less config reads it.
			if (denied) expect(answers()[key("spread")]).not.toContain("S3CR3T");
			else expect(answers()[key("spread")]).toContain("S3CR3T");
		});
	});
});

describe("A default export of two objects that refer to each other (#1995)", () => {
	/** @type {Record<string, string>|null} */
	let rows = null;
	const answers = () => (rows ??= runRows());

	it.each(CONFIGS)("$name throws the twin's TypeError", ({ mode, runtime, permissions }) => {
		expect(answers()[`${mode}|${runtime}|${permissions}|pairdef|json`]).toBe(jsonOf(pairdefTwin()));
	});
});

describe("A gated serialization redacts by path and keeps what it denies nothing under (#2050)", () => {
	/** @type {Record<string, string>|null} */
	let rows = null;
	const answers = () => (rows ??= runGatedRows());

	describe.each(GATED_CONFIGS)("$name", ({ mode, runtime, permissions }) => {
		it.each(HELD_ROWS)("reads %s as the twin the reader's rules leave", (shape, kind) => {
			expect(answers()[`${mode}|${runtime}|${permissions}|${shape}|${kind}`]).toBe(heldTwinOf(shape, permissions !== "off"));
		});
	});
});
