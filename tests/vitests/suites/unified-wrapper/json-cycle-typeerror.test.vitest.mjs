/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/unified-wrapper/json-cycle-typeerror.test.vitest.mjs
 *	@Date: 2026-12-22T01:45:51-08:00 (1797932751)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-28T04:41:30-08:00 (1798461690)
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
 * carries no rules: the caller reads the secret, and its outputs are the full twin's. The gated shapes also hold a
 * function member (`fnHold`), whose place in JSON is nowhere, as the twin's: the redaction's copy holds it as the
 * original does, never rebuilt as a plain object the JSON would carry.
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
const GATED_SHAPES = ["cyc", "ring0", "deep", "fnHold"];
const GATED_KINDS = ["plain", "replacer", "toJSONDirect", "spread"];

/** Gated shapes beside the cycle rows, each with the way the denied caller reads it. */
const HELD_ROWS = [
	["tj", "plain"],
	["get", "plain"],
	["plainmoney", "fields"],
	["cleanmoney", "fields"],
	["loopbox", "fields"],
	["late", "replacer"]
];

/** The members the rules deny the caller. */
const DENIED = [
	"gated.**.secret",
	"gated.tj.b.hidden",
	"gated.get.g.b.hidden",
	"gated.plainmoney.hidden",
	"gated.loopbox.hidden",
	"gated.late.hidden"
];

/**
 * What plain JS gives for a held shape with what the reader's rules deny taken out.
 * @param {string} shape - The gated export's name.
 * @param {boolean} denied - Whether the reader's rules apply.
 * @returns {string} The expected answer.
 */
function heldTwinOf(shape, denied) {
	const held = { open: "ok", hidden: "H" };
	const pair = { a: held, b: denied ? { open: "ok" } : held };
	const own = (value) => (denied ? value : { hidden: "H", ...value });
	const late = { open: "ok" };
	late.b = { back: late };
	if (!denied) late.hidden = "H";
	return {
		tj: () => JSON.stringify(pair),
		get: () => JSON.stringify({ g: pair }),
		plainmoney: () => JSON.stringify(own({ total: "$8" })),
		cleanmoney: () => JSON.stringify({ list: [1, 2], total: { m: "$7" } }),
		loopbox: () => JSON.stringify(own({ box: "kept" })),
		late: () => replacerOf(late)
	}[shape]();
}

/** The plain twin of the two-object default export (#1995). */
function pairTwin() {
	const first = { name: "a" };
	const second = { name: "b" };
	first.peer = second;
	second.peer = first;
	return { first, second };
}

const GATED_CONFIGS = [];
for (const mode of ["eager", "lazy"])
	for (const runtime of ["async", "live"])
		for (const permissions of ["off", "precise", "fast"])
			GATED_CONFIGS.push({ name: `${mode} / ${runtime} / permissions ${permissions}`, mode, runtime, permissions });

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
	const fnHold = { open: "ok", secret: "S3CR3T" };
	fnHold.fn = function hold() {
		return "fn";
	};
	fnHold.fn.owner = fnHold;
	const twin = { cyc, ring0: peer, deep, fnHold }[shape];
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
			out[\`\${mode}|\${runtime}|\${permissions}|pair|json\`] = jsonOf(await api.pair);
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
		const DENIED = ${JSON.stringify(DENIED)};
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
								rules: DENIED.map((target) => ({ caller: "callers.**", target, effect: "deny" })),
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
			// A spread is a new top object over the node's own reads, in plain JS too.
			expect(answers()[key("spread")]).toBe(replacerOf({ ...twin }));
		});
	});
});

describe("A default export of two objects that refer to each other (#1995)", () => {
	/** @type {Record<string, string>|null} */
	let rows = null;
	const answers = () => (rows ??= runRows());

	it.each(CONFIGS)("$name throws the twin's TypeError", ({ mode, runtime, permissions }) => {
		expect(answers()[`${mode}|${runtime}|${permissions}|pair|json`]).toBe(jsonOf(pairTwin()));
	});
});

describe("A gated serialization redacts by path and keeps what it redacts nothing under (#2050)", () => {
	/** @type {Record<string, string>|null} */
	let rows = null;
	const answers = () => (rows ??= runGatedRows());

	describe.each(GATED_CONFIGS)("$name", ({ mode, runtime, permissions }) => {
		it.each(HELD_ROWS)("reads %s as plain JS does with the denied members gone", (shape, kind) => {
			expect(answers()[`${mode}|${runtime}|${permissions}|${shape}|${kind}`]).toBe(heldTwinOf(shape, permissions !== "off"));
		});
	});
});

const RING_DIR = path.resolve(ROOT, "api_tests/api_test_2050_ring_web/api");

/** What a child process runs for one ring web: the rows name what they ask of it. */
const RING_SCRIPT = `
	import slothlet from "@cldmv/slothlet";
	const keep = setInterval(() => {}, 1000);
	const { base, deny, asks, count } = JSON.parse(process.env.RING_ROW);
	// The work a serialization does, counted so that no row depends on how fast the machine is: how often a getter of
	// the data runs, and, in a row that counts them, how often the rule on the hidden member of an object is asked.
	// Only there does that rule carry a condition: a rule with one is asked at every decision.
	const counted = { getters: 0, hidden: 0 };
	const define = Object.defineProperty;
	Object.defineProperty = (object, name, given) =>
		define(object, name, name === "via" && given.get ? { ...given, get() { counted.getters++; return given.get.call(this); } } : given);
	const rule = (target) => ({
		caller: "callers.**", target, effect: "deny",
		...(count && target === "g.**.hidden" ? { condition: () => (counted.hidden++, true) } : {})
	});
	const counting = async (answer) => {
		const before = { ...counted };
		return { answer: await answer(), getters: counted.getters - before.getters, hidden: counted.hidden - before.hidden };
	};
	const boot = async () => {
		const api = await slothlet({
			base, mode: "eager", runtime: "async", silent: true,
			permissions: { mode: "on", policy: "allow", rules: (deny === null ? [] : ["vault.key", ...deny]).map(rule) }
		});
		await api.g;
		return { api, r: await api.callers.r, s: await api.other.s };
	};
	// Every object reachable once by each way that does not come round: what was denied but found, and what threw.
	const scan = (given) => {
		const found = { hidden: 0, key: 0, threw: [] };
		let count = 0;
		const walk = (value, on) => {
			if (value === "H") found.hidden++;
			if (value === "K") found.key++;
			if (value === null || typeof value !== "object" || on.includes(value) || count++ > 5000) return;
			for (const name of Object.keys(value)) {
				let member;
				try {
					member = value[name];
				} catch (error) {
					if (!found.threw.includes(error.name)) found.threw.push(error.name);
					continue;
				}
				walk(member, [...on, value]);
			}
		};
		walk(given, []);
		return found;
	};
	// The first member left for later that leads to an object not on the way to it. One that leads back answers the copy
	// already handed over.
	const later = (value, on = []) => {
		if (value === null || typeof value !== "object" || on.length > 7) return null;
		const way = [...on, value.id];
		for (const [name, held] of Object.entries(Object.getOwnPropertyDescriptors(value))) {
			if (held.get && /^p\\d+$/.test(name) && !way.includes(Number(name.slice(1)))) return [value, name];
			const found = "value" in held ? later(held.value, way) : null;
			if (found) return found;
		}
		return null;
	};
	const out = {};
	for (const ask of asks) {
		const { api, r, s } = await boot();
		if (ask === "stringify") out[ask] = await counting(() => r.answer("plain"));
		else if (ask === "hostPlain")
			out[ask] = await counting(() => {
				try {
					return JSON.stringify(api.g.data);
				} catch (error) {
					return error.name;
				}
			});
		else if (ask === "seen") out[ask] = await r.answer("seen");
		else if (ask === "reads") {
			const replacers = {
				seen: () => {
					const seen = new Set();
					return (k, v) => (v && typeof v === "object" ? (seen.has(v) ? "[C]" : (seen.add(v), v)) : v);
				},
				drop: () => (k, v) => (k === "parent" || /^p\\d+$/.test(k) ? undefined : v)
			};
			const given = {};
			for (const how of ["seen", "drop"]) {
				try {
					given["host " + how] = JSON.stringify(api.g.data, replacers[how]());
				} catch (error) {
					given["host " + how] = error.name;
				}
				const run = (store, fn) => api.slothlet.context.run(store, fn);
				given["module " + how] = await r.answer(how);
				given["run " + how] = await run({ u: 1 }, () => r.answer(how));
				given["nested " + how] = await run({ u: 1 }, () => run({ u: 2 }, () => r.answer(how)));
			}
			out[ask] = given;
		}
		else if (ask === "hostSeen") {
			const seen = new Set();
			out[ask] = JSON.stringify(api.g.data, (k, v) => (v && typeof v === "object" ? (seen.has(v) ? "[C]" : (seen.add(v), v)) : v));
		} else if (ask === "direct") {
			const result = await r.result();
			out[ask] = { module: r.read(() => scan(result)), host: scan(result), other: s.read(() => scan(result)) };
		} else if (ask === "denyLater") {
			const result = await r.result();
			api.slothlet.permissions.rules.add({ caller: "callers.**", target: "g.**.id", effect: "deny" });
			const found = later(result);
			const member = found && found[0][found[1]];
			out[ask] = member ? { id: member.id ?? "left out", hidden: member.hidden ?? "left out" } : "nothing left for later";
		} else {
			const result = await r.result();
			if (ask === "remove") await api.slothlet.api.remove("g");
			else await api.slothlet.api.reload("g");
			const four = result.p5?.p4;
			out[ask] = four === undefined ? "left out" : "given";
		}
		await api.slothlet.shutdown();
	}
	process.stdout.write("RESULT " + JSON.stringify(out) + "\\n");
	clearInterval(keep);
`;

/**
 * Ask a ring web what the row asks, in a Node process of its own.
 * @param {string} ringCase - The web, as the fixture's `RING_CASE` names it.
 * @param {string[]} deny - What the caller is denied beside `vault.key`.
 * @param {string[]} asks - What is asked of it.
 * @param {boolean} [count=false] - Whether to count how often the rule on a hidden member is asked.
 * @returns {object} What each ask gave.
 */
function askRing(ringCase, deny, asks, count = false) {
	const child = spawnSync(process.execPath, ["--conditions=slothlet-dev", "--input-type=module", "-e", RING_SCRIPT], {
		cwd: ROOT,
		encoding: "utf8",
		timeout: 240000,
		maxBuffer: 32 * 1024 * 1024,
		env: { ...process.env, RING_CASE: ringCase, RING_ROW: JSON.stringify({ base: RING_DIR, deny, asks, count }) }
	});
	const line = String(child.stdout)
		.split("\n")
		.find((text) => text.startsWith("RESULT "));
	if (!line) throw new Error(`no result: ${child.signal} ${child.stderr}`);
	return JSON.parse(line.slice("RESULT ".length));
}

/**
 * The plain twin of a six-object ring web, through a replacer that answers "[C]" for what it has seen.
 * @param {boolean} getters - Whether each object holds the value its getter reads.
 * @returns {string} The text.
 */
function ringText(getters) {
	const objects = Array.from({ length: 6 }, (_, id) => ({ id, hidden: "H" }));
	for (const [i, object] of objects.entries()) for (const [j, other] of objects.entries()) if (i !== j) object[`p${j}`] = other;
	if (getters) for (const object of objects) object.via = "K";
	return replacerOf(objects[0]);
}

/**
 * The plain twin of the fixture's list of rows that each point back to it.
 * @param {number} count - How many rows.
 * @param {boolean} getters - Whether each row holds the value its getter reads.
 * @param {boolean} denied - Whether the reader is denied `password`.
 * @returns {object} The list.
 */
function rowsTwin(count, getters, denied) {
	const root = { name: "root", ...(denied ? {} : { password: "P" }), rows: {} };
	for (let id = 0; id < count; id++) root.rows[`r${id}`] = { id, info: { k: id, ...(getters ? { label: `L${id}` } : {}) }, parent: root };
	return root;
}

/** What a replacer that leaves out every link back gives for a value. */
const dropOf = (value) => JSON.stringify(value, (key, item) => (key === "parent" || /^p\d+$/.test(key) ? undefined : item));

describe("A replacer that cuts the links back writes plain JS's text for a gated reader (#2050)", () => {
	it.each([
		["a list of 1500 rows with getters from its own toJSON, password denied", "tjrows1500", ["**.password"], true],
		["a list of 1500 rows with getters from its own toJSON, a deny that matches nothing", "tjrows1500", ["**.nomatch"], false],
		["a list of 1500 rows as data, password denied", "rows1500", ["**.password"], true]
	])(
		"%s",
		(_, ringCase, deny, denied) => {
			const given = askRing(ringCase, deny, ["reads"]).reads;
			const getters = ringCase.startsWith("tj");
			for (const who of ["host", "module", "run", "nested"]) {
				const twin = rowsTwin(1500, getters, denied && who !== "host");
				expect(given[`${who} seen`]).toBe(replacerOf(twin));
				expect(given[`${who} drop`]).toBe(dropOf(twin));
			}
		},
		120000
	);

	it("six linked objects with getters from their own toJSON", () => {
		const given = askRing("getring6", ["**.password"], ["reads"]).reads;
		for (const who of ["host", "module", "run", "nested"]) {
			// The getter a module's serialization runs is checked as that module, the one the host's runs is not.
			const via = who === "host" ? "K" : "PERMISSION_DENIED";
			expect(given[`${who} seen`]).toBe(ringText(true).replaceAll('"via":"K"', `"via":"${via}"`));
			expect(given[`${who} drop`]).toBe(JSON.stringify({ id: 0, hidden: "H", via }));
		}
	}, 120000);
});

describe("JSON of objects that all refer to each other (#2050)", () => {
	// The most times each web asks the rule on a hidden member. The export's own data is rebuilt with each object once and
	// its members are left for later past a budget; what a module's own `toJSON` gives is walked once along every path,
	// with getters (`getring`) as without (`tjring`), and the getters run along the way. A web whose own data holds
	// getters (`getnode`) is refused before it is walked and before any of them runs.
	const DECISIONS = { ring6: 326, ring8: 1008, tjring6: 326, tjring8: 13700, getnode6: 0, getnode8: 0, getring6: 326, getring8: 13700 };

	it.each(Object.keys(DECISIONS))(
		"throws JSON's TypeError for %s with a member denied",
		(ringCase) => {
			const given = askRing(ringCase, ["g.**.hidden"], ["stringify"], true).stringify;
			expect(given.answer).toBe("TypeError");
			expect(given.hidden).toBeLessThanOrEqual(DECISIONS[ringCase]);
			if (DECISIONS[ringCase] > 0) expect(given.hidden).toBeGreaterThan(0);
			if (ringCase.startsWith("getnode")) expect(given.getters).toBe(0);
			if (ringCase.startsWith("getring")) expect(given.getters).toBeGreaterThan(0);
		},
		120000
	);

	it.each([
		["nothing more", []],
		["a deny that matches nothing", ["**.nomatch"]]
	])(
		"gives a replacer that cuts the ring plain JS's text with %s denied",
		(_, deny) => {
			expect(askRing("tjring6", deny, ["seen"]).seen).toBe(ringText(false));
		},
		120000
	);

	it("gives that text for a web with getters when only what they read is denied", () => {
		const rows = askRing("getring6", [], ["seen", "hostSeen"]);
		// The getter a caller's serialization runs is checked as that caller, the one the host's runs is not.
		expect(rows.seen).toBe(ringText(true).replaceAll('"via":"K"', '"via":"PERMISSION_DENIED"'));
		expect(rows.hostSeen).toBe(ringText(true));
	}, 120000);

	it.each(["tjring6", "getring6"])(
		"keeps the denied values of %s out of a replacer's text and out of the toJSON() result, whoever reads it",
		(ringCase) => {
			const rows = askRing(ringCase, ["g.**.hidden"], ["seen", "direct"]);
			expect(rows.seen).not.toContain('"H"');
			for (const reader of ["module", "host", "other"]) {
				expect(rows.direct[reader].hidden).toBe(0);
				expect(rows.direct[reader].key).toBe(0);
			}
		},
		120000
	);

	// The export's own data: its members are left for later. What a module's own `toJSON` gives is built whole at the call,
	// so a rule added afterwards finds nothing left in it to apply to.
	it("applies a deny added after toJSON() to the members not yet read", () => {
		expect(askRing("ring8", ["g.**.hidden"], ["denyLater"]).denyLater).toEqual({ id: "left out", hidden: "left out" });
	}, 120000);

	it("keeps an exact deny on an object in the result after the module is removed or reloaded", () => {
		expect(askRing("ring6", ["g.data.p5.p4"], ["remove", "reload"])).toEqual({ remove: "left out", reload: "left out" });
	}, 120000);

	it.each(
		["getnode7", "getnode8", "gloop8", "gloop12", "gloop20"].flatMap((ringCase) => [
			[ringCase, "a module denied a member", ["g.**.hidden"], "stringify"],
			[ringCase, "the host", ["g.**.hidden"], "hostPlain"],
			[ringCase, "a module under no rule", null, "stringify"],
			[ringCase, "a module whose rules do not reach the data", ["other.**"], "stringify"]
		])
	)(
		"throws JSON's TypeError for %s before any getter runs, for %s",
		(ringCase, _, deny, ask) => {
			// The rule on a hidden member can only be asked where the caller is a module the rules deny that member.
			const denied = ask === "stringify" && deny?.includes("g.**.hidden") === true;
			const given = askRing(ringCase, deny, [ask], denied)[ask];
			expect(given.answer).toBe("TypeError");
			expect(given.getters).toBe(0);
			if (denied) expect(given.hidden).toBe(0);
		},
		120000
	);

	it("gives a replacer that remembers what it has seen plain JS's text with a deny on every id that matches nothing", () => {
		expect(askRing("tjring6", ["**.nomatch.id"], ["seen"]).seen).toBe(ringText(false));
	}, 120000);

	it("gives the text of one object held at two keys", () => {
		const expected = JSON.stringify({ a: { n: { k: 1 }, v: 1 }, b: { n: { k: 1 }, v: 1 } });
		const rows = askRing("twice1", ["g.**.hidden"], ["hostPlain", "stringify"]);
		expect(rows.hostPlain.answer).toBe(expected);
		expect(rows.stringify.answer).toBe(expected);
	}, 120000);

	it.each([
		["ring8", "a data web"],
		["loop12", "one ring of 12"],
		["loop20", "one ring of 20"]
	])(
		"gives a replacer that cuts %s (%s) plain JS's text",
		(ringCase) => {
			const count = Number(ringCase.replace(/\D/g, ""));
			const nodes = Array.from({ length: count }, (_, id) => ({ id, hidden: "H" }));
			for (const [i, node] of nodes.entries())
				if (ringCase.startsWith("loop")) node.next = nodes[(i + 1) % count];
				else for (const [j, other] of nodes.entries()) if (i !== j) node[`p${j}`] = other;
			expect(askRing(ringCase, ["g.**.hidden"], ["hostSeen"]).hostSeen).toBe(replacerOf(nodes[0]));
		},
		120000
	);
});
