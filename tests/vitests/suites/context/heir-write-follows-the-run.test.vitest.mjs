/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/heir-write-follows-the-run.test.vitest.mjs
 *	@Date: 2026-12-12T03:20:00-08:00 (1797074400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T08:57:40-08:00 (1797094660)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A write through an object inheriting from a node follows what the run sees at the member, and the node it is
 * made through.
 *
 * @description
 * Fixture `api_test_heir_fixup`: `data.gate` holds a data member, string-keyed and symbol-keyed setters and getter-only
 * accessors; `data.inst` is an instance of a class with a setter; `user` writes through `Object.create(<node>)`, through
 * `self` or through a node it kept before the run. Rows: a heir made before `api.slothlet.restart()` keeps the write on
 * itself, in a lazy tree too; a rule on the member, the node or its path refuses a setter a run defined on a node that had
 * not loaded when it was kept; an accessor the run deleted no longer decides the write, in a run and in one nested in the run
 * that deleted it; a prototype the run gave an instance decides it, in a run and in a nested one; a node the run closed through `self`
 * refuses the write. Every expected value is
 * what the same code answers on plain objects. Eager and lazy; async and live.
 * @module tests/vitests/suites/context/heir-write-follows-the-run
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";
import {
	held,
	heirWrite,
	makeGate,
	Box,
	makeProto,
	SYMBOL,
	RECEIVER_SYMBOL,
	writeOn
} from "../../../../api_tests/api_test_heir_fixup/lib/ops.mjs";

const BASE = resolve("api_tests/api_test_heir_fixup/api");
const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
const VIA = ["self", "kept"];
const GO = Symbol.for("slothlet.test.heir.fixup.go");
const KEYS = { sx: "sx", sy: SYMBOL, gonly: "gonly", go: GO, idx: "0" };

const instances = [];
afterEach(async () => {
	while (instances.length) await instances.pop().shutdown();
});

/**
 * Boot the fixture and let `user` keep the nodes.
 * @param {object} config - The mode and the runtime.
 * @param {object} [options] - `loaded: false` leaves the tree unloaded (lazy); `rules` turns permissions on, `[]` for no rule.
 * @returns {Promise<object>} The api.
 */
async function boot({ mode, runtime }, { loaded = true, rules = null } = {}) {
	const api = await slothlet({
		base: BASE,
		mode,
		runtime,
		silent: true,
		...(rules === null ? {} : { permissions: { mode: "on", policy: "allow", rules } })
	});
	instances.push(api);
	if (loaded) {
		await api.data.gate.x;
		await api.data.inst;
		await api.data.list;
	}
	await api.user.keep();
	return api;
}

const full = (api, fn) => api.slothlet.context.scope({ context: {}, isolation: "full", fn });

/**
 * What the same code answers on plain objects.
 * @param {function(): *} fn - The code, using `held`.
 * @returns {*} Its answer.
 */
function plain(fn) {
	held.state = "untouched";
	return fn();
}

describe.each(CONFIGS)("a write through an object inheriting from a node ($mode, $runtime)", (config) => {
	describe.each(["off", "on"])("a heir made before api.slothlet.restart(), permissions %s", (perm) => {
		it("takes the member itself and leaves the node as it was", async () => {
			const api = await boot(config, { rules: perm === "on" ? [] : null });
			const heir = Object.create(api.data.gate);
			await api.slothlet.restart();
			heir.x = 2;
			expect([Object.hasOwn(heir, "x"), heir.x]).toEqual([true, 2]);
			expect((await api.data.gate).x).toBe(7);
		});

		it.each([
			["a string-keyed setter", "rs"],
			["a symbol-keyed setter", RECEIVER_SYMBOL],
			["a getter-only accessor", "gonly"],
			["a data member", "x"]
		])("written before the node has loaded again: %s answers as on a plain object", async (_, key) => {
			const api = await boot(config, { rules: perm === "on" ? [] : null });
			const heir = Object.create(api.data.gate);
			await api.slothlet.restart();
			expect(writeOn(heir, key)).toEqual(writeOn(Object.create(makeGate()), key));
		});

		it("does the same in a run", async () => {
			const api = await boot(config, { rules: perm === "on" ? [] : null });
			const heir = Object.create(api.data.gate);
			await api.slothlet.restart();
			await full(api, async () => {
				heir.x = 2;
			});
			expect([Object.hasOwn(heir, "x"), heir.x]).toEqual([true, 2]);
			expect((await api.data.gate).x).toBe(7);
		});
	});

	describe.each(["sx", "sy", "gonly", "go"])("an accessor the run deleted: %s", (key) => {
		const expected = () =>
			plain(() => {
				const o = makeGate();
				delete o[KEYS[key]];
				return heirWrite(o, KEYS[key]);
			});

		it.each(VIA)("a run answers as the plain object without it, through %s", async (via) => {
			const api = await boot(config);
			const got = await full(api, async () => {
				await api.user.remove(via, key);
				return api.user.write(via, "gate", key);
			});
			expect(got).toEqual(expected());
			expect(await api.user.state()).toBe("untouched");
		});

		it.each(VIA)("a run nested in the one that deleted it, through %s", async (via) => {
			const api = await boot(config);
			const got = await full(api, async () => {
				await api.user.remove(via, key);
				return full(api, () => api.user.write(via, "gate", key));
			});
			expect(got).toEqual(expected());
			expect(await api.user.state()).toBe("untouched");
		});
	});

	describe.each(["cx", "fz"])("a prototype the run gave an instance: %s", (key) => {
		const expected = () =>
			plain(() => {
				const o = new Box();
				Object.setPrototypeOf(o, makeProto());
				return heirWrite(o, key);
			});

		it.each(VIA)("decides the write in the run, through %s", async (via) => {
			const api = await boot(config);
			const got = await full(api, async () => {
				await api.user.givePrototype(via);
				return api.user.write(via, "inst", key);
			});
			expect(got).toEqual(expected());
			expect(await api.user.state()).toBe("untouched");
		});

		it.each(VIA)("decides the write in a run nested in another, through %s", async (via) => {
			const api = await boot(config);
			const got = await full(api, () =>
				full(api, async () => {
					await api.user.givePrototype(via);
					return api.user.write(via, "inst", key);
				})
			);
			expect(got).toEqual(expected());
			expect(await api.user.state()).toBe("untouched");
		});
	});

	describe.each([
		["a string-keyed setter", "gate", "sx", () => makeGate()],
		["a symbol-keyed setter", "gate", "sy", () => makeGate()],
		["a class's setter", "inst", "cx", () => new Box()]
	])("a setter the instance took off a node after the run started: %s", (_, name, key, make) => {
		/** Open a run, let the instance take the setter off outside it, then write in the run. */
		const afterRemoval = async (api, via, nested) => {
			let release;
			let opened;
			const hold = new Promise((resolveHold) => (release = resolveHold));
			const isOpen = new Promise((resolveOpen) => (opened = resolveOpen));
			const write = () => api.user.write(via, name, key);
			const run = full(api, async () => {
				opened();
				await hold;
				return nested ? full(api, write) : write();
			});
			await isOpen;
			// Outside every run: a call the host makes reaches the instance.
			if (name === "inst") await api.user.removeClassSetter("self");
			else await api.user.remove("self", key);
			release();
			return run;
		};

		it.each(VIA)("the run still reports it and runs it, through %s", async (via) => {
			const api = await boot(config);
			const got = await afterRemoval(api, via, false);
			expect(got).toEqual(plain(() => heirWrite(make(), KEYS[key] ?? key)));
		});

		it.each(VIA)("a run nested in another still runs it, through %s", async (via) => {
			const api = await boot(config);
			const got = await afterRemoval(api, via, true);
			expect(got).toEqual(plain(() => heirWrite(make(), KEYS[key] ?? key)));
		});
	});

	describe.each([
		["an object", "gate", "x", () => makeGate()],
		["an array", "list", "idx", () => [1, 2, 3]]
	])("a node the run closed, %s", (_, name, key, make) => {
		const expected = () =>
			plain(() => {
				const o = Object.freeze(make());
				return heirWrite(o, key === "idx" ? "0" : key);
			});

		it.each(VIA)(
			"refuses the write and the heir holds no member, in a run that closed it through self, written through %s",
			async (via) => {
				const api = await boot(config);
				const got = await full(api, async () => {
					await api.user.freeze(name);
					return api.user.write(via, name, key);
				});
				expect(got).toEqual(expected());
			}
		);
	});

	describe("a setter the run defined on a node kept before it loaded", () => {
		const TARGETS = ["data.gate.late:write", "data.gate.**:write", "data.gate:call", "data.gate.**", "data.gate:full"];
		const places = [
			["a full run", (api, fn) => full(api, fn)],
			["a run nested in another", (api, fn) => full(api, () => full(api, fn))]
		];

		it.each(places)("with no rule it runs, in %s", async (_, run) => {
			const api = await boot(config, { loaded: false, rules: [] });
			const got = await run(api, async () => {
				await api.owner.define();
				return api.user.write("kept", "gate", "late");
			});
			expect([got.outcome, await api.owner.state_()]).toEqual(["taken", 2]);
		});

		describe.each(TARGETS)("a rule denying %s", (target) => {
			it.each(places)("refuses it in %s, and the setter does not run", async (_, run) => {
				const api = await boot(config, { loaded: false, rules: [{ caller: "user.**", target, effect: "deny" }] });
				const got = await run(api, async () => {
					await api.owner.define();
					return api.user.write("kept", "gate", "late");
				});
				expect([got.outcome, await api.owner.state_()]).toEqual(["PERMISSION_DENIED", "untouched"]);
			});
		});
	});
});
