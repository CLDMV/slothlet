/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/module-proxy-json-plain-js.test.vitest.mjs
 *	@Date: 2026-12-20T00:03:40-08:00 (1797753820)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T21:52:14-08:00 (1797832334)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview `JSON.stringify` of a node that is a module's own Proxy writes what `JSON.stringify` of the Proxy itself
 * writes, and reads the Proxy as it does, up to the read it throws at.
 *
 * @description
 * The nodes are self-named defaults that are each a module's own Proxy (`lib/shapes.mjs`). `pj` holds members with a
 * `toJSON` of every kind `JSON.stringify` treats apart: a function's own (`fj`), one answering a date (`dj`), a boxed
 * primitive, a map, an object whose own `toJSON` is not called again, one using the key it is given, on array elements and
 * deeper down. It is serialized by the host and by a module, alone and held in an object and an array, with no
 * arguments, a replacer function, a replacer array, and an indent. `pcy` answers its `c` as itself and `pbig` holds a
 * BigInt: each throws as its plain-JS twin throws, with the members after the cycle or the BigInt not read, and with a
 * replacer that cuts the cycle or writes the BigInt as a string each writes what its twin writes, read as often.
 *
 * `px` answers `o` as an object holding `deep.x`: a module that holds `self.px.o` on `box`, whether `px` had loaded or
 * not, reads `deep.x` of what `box` holds after a reload (`api.slothlet.reload()` or `api.slothlet.api.reload()`) as
 * before it, and so does the host.
 *
 * `util.inspect` of `px` made by a module prints what Node prints of the Proxy itself, nothing of the module's run; a
 * member beneath a path its rules refuse shows instead the members the rules let the reader read. The host's print is
 * the api node itself, as Node prints a Proxy over an empty target.
 *
 * Each answer is the one a plain-JS twin gives: the same Proxy built again and serialized directly. Eager and lazy; async
 * and live; hooks on and off; permissions off, and on with no rules and with a rule denying another path.
 */
import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import { inspect } from "node:util";
import slothlet from "@cldmv/slothlet";
import { tojson, cycle, bigint, held } from "../../../../api_tests/api_test_module_proxy_json/lib/shapes.mjs";

const BASE = resolve("api_tests/api_test_module_proxy_json/api");

const CONFIGS = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) => [true, false].map((hooks) => ({ mode, runtime, hooks })))
);

/**
 * The permission settings the rows run under. A lazy node's load after a reload is code the module runs, which the test
 * runner's loader runs through `vm`: opened to every caller, as the permission suites with live loads do.
 * @type {Object<string, object|undefined>}
 */
const PERMISSIONS = {
	"permissions off": undefined,
	"permissions on": { mode: "on", policy: "allow", rules: [{ caller: "**", target: "capability:code", effect: "allow" }] },
	"permissions on, another path denied": {
		mode: "on",
		policy: "allow",
		rules: [
			{ caller: "**", target: "capability:code", effect: "allow" },
			{ caller: "**", target: "nothing.here", effect: "deny" }
		]
	}
};

const upper = (key, value) => (key === "v" ? 10 : typeof value === "string" ? value.toUpperCase() : value);

/**
 * The arguments after the value each serialization is made with.
 * @type {Object<string, Array<*>>}
 */
const ARGS = {
	"no arguments": [],
	"a replacer function": [upper],
	"a replacer array": [["v", "fj", "dj", "kj", "arr", "nest", "inner", "deeper", "z", "bx", "bk", "rm"]],
	"an indent of 2": [null, 2],
	"a tab indent": [null, "\t"],
	"a replacer function and an indent": [upper, 1]
};

/** The keys whose reads the error rows count. @type {string[]} */
const COUNTED = ["a", "b", "c", "d", "z"];

const pick = (reads) => Object.fromEntries(COUNTED.map((key) => [key, reads[key] ?? 0]));

/**
 * A replacer that writes each object once, leaving out one met again: it cuts a cycle.
 * @returns {function(string, *): *} The replacer.
 */
const cutCycles = () => {
	const seen = new WeakSet();
	return (key, value) => {
		if (value !== null && typeof value === "object") {
			if (seen.has(value)) return undefined;
			seen.add(value);
		}
		return value;
	};
};

const bigintAsString = (key, value) => (typeof value === "bigint" ? `${value}n` : value);

/**
 * What `JSON.stringify` of a fresh twin answers, and the reads its `get` trap made.
 * @param {function(object): object} make - The maker.
 * @param {Array<*>} rest - The replacer and indent.
 * @returns {{json?: string, error?: string, reads: Object<string, number>}} The answer.
 */
function twin(make, ...rest) {
	const tally = {};
	const proxy = make(tally);
	try {
		return { json: JSON.stringify(proxy, ...rest), reads: pick(tally) };
	} catch (error) {
		return { error: error.constructor.name, reads: pick(tally) };
	}
}

let api = null;
afterEach(async () => {
	await api?.shutdown().catch(() => {});
	api = null;
});

const boot = async ({ mode, runtime, hooks }, permissions) => {
	api = await slothlet({ base: BASE, mode, runtime, silent: true, hook: { enabled: hooks }, ...(permissions ? { permissions } : {}) });
	await api.pj;
	await api.pcy;
	await api.pbig;
	await api.px;
	await api.box;
	return api;
};

/**
 * What the host's `JSON.stringify` of a node answers, and the reads its `get` trap made.
 * @param {object} api - The api.
 * @param {string} name - The node.
 * @param {Array<*>} rest - The replacer and indent.
 * @returns {Promise<{json?: string, error?: string, reads: Object<string, number>}>} The answer.
 */
async function host(api, name, ...rest) {
	await api.user.reset(name);
	let answer;
	try {
		answer = { json: JSON.stringify(api[name], ...rest) };
	} catch (error) {
		answer = { error: error.constructor.name };
	}
	return { ...answer, reads: pick(await api.user.reads(name)) };
}

describe("the plain-JS twins answer what the rows hold them to", () => {
	it("a member's toJSON is called once, on a function too, and what it answers is written by its own members", () => {
		const json = JSON.parse(JSON.stringify(tojson()));
		expect(json.fj).toBe("F");
		expect(json.dj).toEqual({});
		expect(json.kj).toBe("k:kj");
		expect(json.arr).toEqual([1, "e:1", "fk:2", ["1970-01-01T00:00:00.000Z", 2], {}]);
		expect(json.nest).toEqual({ inner: { z: 1 }, deeper: { kj: "n:kj" } });
		expect([json.bx, json.bs, json.bb, json.bk, json.rm]).toEqual([5, "s", false, {}, {}]);
		expect("fn" in json).toBe(false);
	});

	it("a cycle and a BigInt throw at the read that reaches them, and a replacer that changes them reads on", () => {
		expect(twin(cycle)).toEqual({ error: "TypeError", reads: { a: 1, b: 0, c: 1, d: 0, z: 0 } });
		expect(twin(bigint)).toEqual({ error: "TypeError", reads: { a: 1, b: 1, c: 0, d: 0, z: 0 } });
		expect(twin(cycle, cutCycles())).toEqual({ json: '{"a":1,"z":2}', reads: { a: 1, b: 0, c: 1, d: 0, z: 1 } });
		expect(twin(bigint, bigintAsString)).toEqual({ json: '{"a":1,"b":"10n","z":2,"d":{"y":3}}', reads: { a: 1, b: 1, c: 0, d: 1, z: 1 } });
	});

	it("a member held on another object reads as the member", () => {
		const box = {};
		box.held = held().o;
		expect(box.held.deep.x).toBe("X");
	});
});

describe.each(CONFIGS)("JSON.stringify of a module's own Proxy ($mode, $runtime, hooks $hooks)", (config) => {
	describe.each(Object.entries(PERMISSIONS))("%s", (_label, permissions) => {
		it.each(Object.keys(ARGS))("the host serializes it as its twin, with %s", async (args) => {
			await boot(config, permissions);
			expect(JSON.stringify(api.pj, ...ARGS[args])).toBe(JSON.stringify(tojson(), ...ARGS[args]));
		});

		it.each(Object.keys(ARGS))("the host serializes it held in an object and an array as its twin, with %s", async (args) => {
			await boot(config, permissions);
			const twinProxy = tojson();
			expect(JSON.stringify({ outer: api.pj, list: [api.pj] }, ...ARGS[args])).toBe(
				JSON.stringify({ outer: twinProxy, list: [twinProxy] }, ...ARGS[args])
			);
		});

		it.each(Object.keys(ARGS))("a module serializes it as its twin, with %s", async (args) => {
			await boot(config, permissions);
			expect((await api.user.stringify("pj", ...ARGS[args])).json).toBe(JSON.stringify(tojson(), ...ARGS[args]));
		});

		it("a cycle throws as its twin does, reading nothing after it", async () => {
			await boot(config, permissions);
			expect(await host(api, "pcy")).toEqual(twin(cycle));
			const byModule = await api.user.stringify("pcy");
			expect({ error: byModule.error, reads: pick(byModule.reads) }).toEqual(twin(cycle));
		});

		it("a BigInt throws as its twin does, reading nothing after it", async () => {
			await boot(config, permissions);
			expect(await host(api, "pbig")).toEqual(twin(bigint));
			const byModule = await api.user.stringify("pbig");
			expect({ error: byModule.error, reads: pick(byModule.reads) }).toEqual(twin(bigint));
		});

		it("a replacer that cuts the cycle writes and reads as its twin does", async () => {
			await boot(config, permissions);
			expect(await host(api, "pcy", cutCycles())).toEqual(twin(cycle, cutCycles()));
			const byModule = await api.user.stringify("pcy", cutCycles());
			expect({ json: byModule.json, reads: pick(byModule.reads) }).toEqual(twin(cycle, cutCycles()));
		});

		it("a replacer that writes the BigInt as a string writes and reads as its twin does", async () => {
			await boot(config, permissions);
			expect(await host(api, "pbig", bigintAsString)).toEqual(twin(bigint, bigintAsString));
			const byModule = await api.user.stringify("pbig", bigintAsString);
			expect({ json: byModule.json, reads: pick(byModule.reads) }).toEqual(twin(bigint, bigintAsString));
		});
	});
});

describe.each(CONFIGS)("a member of a module's own Proxy held on another node ($mode, $runtime, hooks $hooks)", (config) => {
	const cases = Object.entries(PERMISSIONS).flatMap(([label, permissions]) =>
		[true, false].flatMap((first) =>
			["api.slothlet.reload()", "api.slothlet.api.reload()"].map((reload) => [label, first, reload, permissions])
		)
	);

	it.each(cases)("reads as the member after a reload (%s, node awaited first: %s, %s)", async (_label, first, reload, permissions) => {
		api = await slothlet({
			base: BASE,
			mode: config.mode,
			runtime: config.runtime,
			hook: { enabled: config.hooks },
			silent: true,
			...(permissions ? { permissions } : {})
		});
		await api.box;
		await api.user.hold("px", first);
		await api.px;
		expect(api.box.held_px.deep.x).toBe("X");
		expect(await api.user.heldX("px")).toBe("X");
		await (reload === "api.slothlet.reload()" ? api.slothlet.reload() : api.slothlet.api.reload());
		await api.px;
		await api.box;
		expect(api.box.held_px.deep.x).toBe("X");
		expect(await api.user.heldX("px")).toBe("X");
	});
});

describe.each(CONFIGS)("util.inspect of a module's own Proxy ($mode, $runtime, hooks $hooks)", (config) => {
	describe.each(Object.entries(PERMISSIONS))("%s", (_label, permissions) => {
		it("a module sees the print Node makes of the Proxy itself, the host the node over an empty target", async () => {
			await boot(config, permissions);
			expect(await api.user.inspected("px")).toBe(inspect(held()));
			expect(inspect(api.px)).toBe(inspect(new Proxy({}, {})));
		});
	});

	it("a module sees a member beneath a path its rules refuse left out, at the floor of the listing", async () => {
		await boot(config, {
			mode: "on",
			policy: "allow",
			rules: [
				{ caller: "user.**", target: "px.o.deep", effect: "deny" },
				{ caller: "user.**", target: "px.o.deep.**", effect: "deny" }
			]
		});
		// The tally is read through the module's own copy of the shapes module, which is where the node's handler
		// counts: emptied in place, so the reads this inspect makes are the ones seen.
		await api.user.reset("px");
		expect(await api.user.inspected("px")).toBe(inspect({ o: {} }));
		// The floor of the listing: `ownKeys` of the Proxy, and one read of the member it shows. The await's own
		// `then` lookup is the language's interop read, counted beside them.
		expect(await api.user.reads("px")).toEqual({ then: 1, o: 1 });
	});
});
