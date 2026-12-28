/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-fixed-member-refusal.test.vitest.mjs
 *	@Date: 2026-12-27T18:10:33-08:00 (1798423833)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T19:20:51-08:00 (1798428051)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A run fixing a member read-only answers as the same steps outside a run, wherever what fixes it comes
 * from: the definition itself, the run's own record, or the record of the run above (#2149). With the permission system
 * on, a member left fixed holding a raw object or function is refused.
 *
 * @description
 * A table: where the member comes from (nobody, the host, the module, an earlier definition of the run or of the run
 * above), what fixes it, the value, the holder (the api root or a node) and the run (a run, one opened in another, one with a tree of its own). Each cell plays the same steps
 * outside a run and in one and compares the answer and what the holder then reports.
 *
 * A run with a tree of its own is not covered where the run above made or fixed the member (#2149), nor at its root for a
 * primitive or for a member the run fixed first. An api node defined at the root while permissions are on is not covered.
 * @module tests/vitests/suites/run/run-fixed-member-refusal
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const BASE = path.resolve(import.meta.dirname, "../../../../api_tests/api_test_2057_run_fixing/api");
const EXTRA = path.resolve(import.meta.dirname, "../../../../api_tests/api_test_run_write_copies_extra/api");

const PERMISSIONS = [
	["on", { policy: "allow", rules: [{ caller: "reader.**", target: "**.hidden", effect: "deny" }] }],
	["off", { mode: "off" }]
];

const configs = [
	["eager", "async"],
	["lazy", "live"]
].flatMap(([mode, runtime]) => PERMISSIONS.map(([permission, settings]) => ({ mode, runtime, permission, settings })));

const VALUES = [
	["a raw object", () => ({ hidden: "H" })],
	["a function", () => Object.assign(() => 3, { hidden: "H" })],
	["an array", () => [{ hidden: "H" }]],
	[
		"a class instance",
		() =>
			new (class Held {
				hidden = "H";
			})()
	],
	["a primitive", () => 5],
	["an api node", (top) => top.writer]
];

/** The member fixed writable: what a run does first so that its record, not the next definition, holds the fixing. */
const fixWritable = (holder, key) =>
	Object.defineProperty(holder, key, { value: 1, writable: true, enumerable: true, configurable: false });

/** What fixes the member: the steps before the definition, who makes them, and the definition. */
const FIXINGS = [
	{ name: "the definition itself", before: null, by: null, definition: (value) => ({ value, writable: false, configurable: false }) },
	{ name: "the run's own record", before: fixWritable, by: "run", definition: (value) => ({ value, writable: false }) },
	{ name: "the record of the run above", before: fixWritable, by: "above", definition: (value) => ({ value, writable: false }) }
];

/** An earlier definition that leaves the member open. */
const defineOpen = (holder, key) => Object.defineProperty(holder, key, { value: 1, writable: true, enumerable: true, configurable: true });

/** Where the member comes from: who makes the earlier definition, when one does. */
const SOURCES = [
	{ from: "nobody", by: null },
	{ from: "the host", by: null },
	{ from: "the module", by: null },
	{ from: "an earlier definition of the run", by: "run" },
	{ from: "a definition of the run above", by: "above" }
];
const HOLDERS = ["root", "node"];
const PLACES = ["a run", "a run opened in another", "a run with a tree of its own"];

describe.each(configs)("a run fixing a member answers as outside — $mode / $runtime / permissions $permission", (config) => {
	let api;

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
	});

	async function load() {
		await api?.slothlet?.shutdown?.();
		api = await slothlet({ base: BASE, mode: config.mode, runtime: config.runtime, silent: true, permissions: config.settings });
		await api.data.obj.zk;
		return api;
	}

	const keyOf = (source) => (source.from === "the module" ? "zk" : "zn");
	const holderOf = async (top, holder) => (holder === "root" ? top : (await top.data).obj);

	/** How a step went: "taken", or what it threw. */
	const answerOf = (step) => {
		try {
			step();
			return "taken";
		} catch (error) {
			return error.code ?? error.constructor.name;
		}
	};

	/** What the holder reports of the member. */
	const reported = (holder, key) => {
		const d = Object.getOwnPropertyDescriptor(holder, key);
		return { writable: d?.writable, enumerable: d?.enumerable, configurable: d?.configurable };
	};

	const own = async (view) => {
		await view.slothlet.api.add("extra2057", EXTRA, { id: "extra2057" });
	};

	/** Run `fn(view)` at a place, after each of `preparations` has been made by whoever its `by` says. */
	const at = async (place, holder, preparations, fn) => {
		const prepare = async (view, who) => {
			for (const preparation of preparations) if (preparation.by === who) preparation.step(await holderOf(view, holder));
		};
		const inner = async (view) => {
			await prepare(view, "run");
			return fn(view);
		};
		return api.slothlet.context.run.self({}, async (view) => {
			if (place === "a run") return inner(view);
			if (place === "a run with a tree of its own") {
				await own(view);
				return inner(view);
			}
			await prepare(view, "above");
			return view.slothlet.context.run.self({}, async (deeper) => {
				return inner(deeper);
			});
		});
	};

	/** The cells that exist: a run above needs one, comes before the run's own steps, and the named root cases are left out. */
	const cells = HOLDERS.flatMap((holder) =>
		PLACES.flatMap((place) =>
			FIXINGS.filter((fixing) => {
				if (fixing.by === "above") return place === "a run opened in another";
				if (holder === "root" && place === "a run with a tree of its own") return fixing.by === null && config.permission === "on";
				return true;
			}).flatMap((fixing) =>
				SOURCES.filter((source) => {
					if (source.by === "above" && place !== "a run opened in another") return false;
					return !(source.by === "run" && fixing.by === "above");
				}).map((source) => ({ holder, place, fixing, source, fixedBy: fixing.name, from: source.from }))
			)
		)
	);

	describe.each(cells)("at the $holder, in $place, from $from, fixed by $fixedBy", ({ holder, place, fixing, source }) => {
		const values = VALUES.filter(([name]) => {
			if (name === "an api node") return !(holder === "root" && config.permission === "on");
			return !(name === "a primitive" && holder === "root" && place === "a run with a tree of its own");
		});

		it.each(values)("holding %s", async (name, make) => {
			const key = keyOf(source);
			const defines = async (top) => {
				const target = await holderOf(top, holder);
				const value = make(top);
				const answer = answerOf(() => Object.defineProperty(target, key, fixing.definition(value)));
				return { answer, ...reported(target, key) };
			};
			const preparations = [];
			if (source.by) preparations.push({ by: source.by, step: (target) => defineOpen(target, key) });
			if (fixing.before) preparations.push({ by: fixing.by, step: (target) => fixing.before(target, key) });
			await load();
			const outsideTarget = await holderOf(api, holder);
			if (source.from === "the host") outsideTarget[key] = 1;
			for (const preparation of preparations) preparation.step(outsideTarget);
			const outside = await defines(api);
			if (config.permission === "on" && !["a primitive", "an api node"].includes(name))
				expect(outside.answer).toBe("PERMISSION_MEMBER_FIXED_OBJECT");
			await load();
			if (source.from === "the host") (await holderOf(api, holder))[key] = 1;
			await at(place, holder, preparations, async (view) => {
				expect(await defines(view)).toEqual(outside);
			});
		});
	});

	describe.each(HOLDERS)("an object assigned at the %s and then fixed", (holder) => {
		it.each(PLACES.filter((place) => !(holder === "root" && place === "a run with a tree of its own")))(
			"in %s gives a module denied its member what it gives outside",
			async (place) => {
				const steps = async (top) => {
					const target = await holderOf(top, holder);
					target.zn = { hidden: "H" };
					const answer = answerOf(() => Object.defineProperty(target, "zn", { writable: false, configurable: false }));
					return { answer, read: await top.reader.read.below(holder, "zn") };
				};
				await load();
				const outside = await steps(api);
				if (config.permission === "on") expect(JSON.stringify(outside.read)).not.toContain("H");
				await load();
				await at(place, holder, [], async (view) => {
					expect(await steps(view)).toEqual(outside);
				});
			}
		);
	});

	describe("a node the run closed", () => {
		it("takes no raw object read-only over a member the run fixed writable", async () => {
			const steps = async (top) => {
				const target = await holderOf(top, "node");
				fixWritable(target, "zn");
				Object.preventExtensions(target);
				return answerOf(() => Object.defineProperty(target, "zn", { value: { hidden: "H" }, writable: false }));
			};
			await load();
			const outside = await steps(api);
			expect(outside).toBe(config.permission === "on" ? "PERMISSION_MEMBER_FIXED_OBJECT" : "taken");
			await load();
			await api.slothlet.context.run.self({}, async (view) => {
				expect(await steps(view)).toBe(outside);
			});
		});
	});
});
