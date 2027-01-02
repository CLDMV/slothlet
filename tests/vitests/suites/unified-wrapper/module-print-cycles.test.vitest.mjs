/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/unified-wrapper/module-print-cycles.test.vitest.mjs
 *	@Date: 2026-12-23T11:53:52-08:00 (1798055632)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T11:53:52-08:00 (1798055632)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */
/**
 * @fileoverview A value whose members lead back prints for a module as it prints in plain JS (#2035).
 *
 * @description
 * Each node a module printed was printed by a `util.inspect` of its own, whose record of the values it is walking starts
 * empty: a member leading back to its node or to one above it was printed over again at every node, more levels than
 * asked for, and with `depth: null` without end. Expected: the text plain JS prints for the same value, at every depth and
 * with every option, in every permission mode, in and outside runs, eager and lazy, async and live; and a reader refused a
 * member is shown no more by a mark than by the members it may read.
 * @module tests/vitests/suites/unified-wrapper/module-print-cycles
 */

import util from "node:util";
import { describe, it, expect, afterEach, beforeAll } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_module_print_cycles");

const OBJECTS = ["me", "up", "ring.a", "list", "held", "twice", "two", "own", "frozen", "got", "mixed", "itself", "text"];
const KINDS = ["tree", "guard", "tool", "verbs", "map", "set", "holds", "bag"];
/** Bounded depths first: a print that starts over at every node differs at one of them, before the endless one is asked. */
const DEPTHS = [0, 1, 2, 5, 12, null];

const matrix = ["off", "on", "disabled"].flatMap((permissions) =>
	["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ permissions, mode, runtime })))
);
const CONFIG = { off: {}, on: { permissions: { mode: "on", policy: "allow" } }, disabled: { permissions: { mode: "disabled" } } };
const denyOn = (...targets) => ({
	permissions: { mode: "on", policy: "allow", rules: targets.map((target) => ({ caller: "guest.**", target, effect: "deny" })) }
});

const twins = {};
beforeAll(async () => {
	twins.obj = await import(resolve(FIXTURE, "v", "obj.mjs"));
	twins.kinds = await import(resolve(FIXTURE, "v", "kinds.mjs"));
});

/** The value plain JS holds at `path` of a fixture file. */
const twin = (file, path) => path.split(".").reduce((value, key) => value[key], twins[file]);
/** Text without the `Proxy(…)` Node 26 puts round a proxy: a module's own Proxy is printed as what it stands for, a closed node inside one. */
const bareText = (name, text) => (name === "own" || name === "frozen" ? text.replaceAll(/Proxy\(|\)/g, "") : text);

let api;
afterEach(async () => {
	await api?.shutdown?.();
	api = null;
});
const load = async (mode, runtime, config) => {
	api = await slothlet({ base: FIXTURE, mode, runtime, silent: true, ...config });
	return api.guest.print;
};

describe.each(matrix)("a module's print of a value that leads back — $permissions / $mode / $runtime", ({ permissions, mode, runtime }) => {
	it("prints as plain JS prints it, at every depth", async () => {
		const print = await load(mode, runtime, CONFIG[permissions]);
		for (const [file, names] of [
			["obj", OBJECTS],
			["kinds", KINDS]
		])
			for (const name of names)
				for (const depth of DEPTHS)
					expect(bareText(name, await print.inspect(`v.${file}.${name}`, { depth })), `${name} at depth ${depth}`).toBe(
						bareText(name, util.inspect(twin(file, name), { depth }))
					);
	});

	it("prints as plain JS prints it with each option", async () => {
		const print = await load(mode, runtime, CONFIG[permissions]);
		const options = [
			{ sorted: true },
			{ sorted: (a, b) => (a < b ? 1 : a > b ? -1 : 0) },
			{ compact: false },
			{ compact: 1 },
			{ breakLength: Infinity },
			{ breakLength: 20 },
			{ colors: true },
			{ getters: true },
			{ maxArrayLength: 1 }
		];
		for (const name of ["up", "ring.a", "held", "got", "two"])
			for (const option of options) {
				const text = await print.inspect(`v.obj.${name}`, { depth: 6, ...option });
				expect(text, `${name} with ${util.inspect(option)}`).toBe(util.inspect(twin("obj", name), { depth: 6, ...option }));
			}
	});

	it.each([[["full"]], [["partial"]], [["full", "full"]], [["partial", "full"]]])(
		"prints as plain JS prints it in a run: %j",
		async (runs) => {
			const print = await load(mode, runtime, CONFIG[permissions]);
			for (const name of ["me", "up", "ring.a", "list"])
				for (const depth of DEPTHS)
					expect(await print.run(`v.obj.${name}`, { depth }, runs), `${name} at depth ${depth}`).toBe(
						util.inspect(twin("obj", name), { depth })
					);
		}
	);

	it("keeps prints made at once, and one inside another, apart", async () => {
		const print = await load(mode, runtime, CONFIG[permissions]);
		const text = util.inspect(twins.obj.up, { depth: 12 });
		expect(await print.inspect("v.obj.up", { depth: 12 })).toBe(text);
		expect(await Promise.all([0, 1, 2].map(() => print.inspect("v.obj.up", { depth: null })))).toEqual([text, text, text]);
		const { outer, inner } = await print.within("v.obj.me");
		expect(inner).toBe("<ref *1> { v: 1, self: [Circular *1] }");
		expect(outer).toBe("[\n  <ref *1> { v: 1, self: [Circular *1] },\n  asked,\n  <ref *1> { v: 1, self: [Circular *1] }\n]");
	});

	it("marks values of two files that hold each other", async () => {
		const print = await load(mode, runtime, CONFIG[permissions]);
		const [one, two] = [await api.v.one, await api.v.two];
		one.other = two;
		two.other = one;
		const plain = { name: "one", other: { name: "two" } };
		plain.other.other = plain;
		for (const depth of DEPTHS) expect(await print.inspect("v.one", { depth })).toBe(util.inspect(plain, { depth }));
	});

	it("ends for a folder whose files lead back", async () => {
		const print = await load(mode, runtime, CONFIG[permissions]);
		const text = await print.inspect("v", { depth: 12 });
		expect(text).toContain("[Circular *");
		expect(await print.inspect("v", { depth: null })).toBe(text);
	});

	it("gives a module that calls the hook by hand nothing but text to print", async () => {
		const print = await load(mode, runtime, CONFIG[permissions]);
		expect((await print.byhand("v.obj.me")).text).toBe("<ref *1> { v: 1, self: [Circular *1] }");
	});
});

describe.each(["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime }))))(
	"a refused reader's print of a value that leads back — $mode / $runtime",
	({ mode, runtime }) => {
		it("leaves out what is refused where it is refused, and marks no repeat there", async () => {
			// `v.obj.up.kid.up` may be read, its `v` may not: a mark would say the value above, whose `v` was shown, is the same.
			const print = await load(mode, runtime, denyOn("v.obj.up.kid.up.v"));
			const text = await print.inspect("v.obj.up", { depth: 12 });
			expect(text).toBe(await print.inspect("v.obj.up", { depth: null }));
			expect(text.match(/v: 1/g)).toHaveLength(1);
			expect(text).not.toBe(util.inspect(twins.obj.up, { depth: null }));
		});

		it("never shows a member refused at every path, and ends", async () => {
			const print = await load(mode, runtime, denyOn("v.**.v"));
			for (const name of ["me", "up"]) {
				expect(await print.inspect(`v.obj.${name}`, { depth: 12 })).not.toContain("v: 1");
				expect(await print.inspect(`v.obj.${name}`, { depth: null })).not.toContain("v: 1");
			}
		});

		it("leaves out a refused member that leads back", async () => {
			const print = await load(mode, runtime, denyOn("v.obj.me.self"));
			expect(await print.inspect("v.obj.me", { depth: null })).toBe("{ v: 1 }");
		});
	}
);
