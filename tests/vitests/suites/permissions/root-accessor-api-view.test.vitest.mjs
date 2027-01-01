/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/root-accessor-api-view.test.vitest.mjs
 *	@Date: 2026-12-25T09:00:00-08:00 (1798218000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:46:42-08:00 (1798825602)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The `api` that `self.slothlet.diag.api()` hands a module answers for a root accessor as `self` does;
 * describing a root accessor announces no denial, the call of a half does; and a definition that fixes a root accessor
 * non-configurable is refused while the permission system is on whether it names a getter or a setter (#1921, #1793).
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { resolve } from "node:path";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

/** The fixture's api folder, the base the instances load. */
const BASE = resolve("api_tests/api_test_1921_root_accessor/api");

/** Everything allowed to `reader`, then what a row takes away. */
const readerRules = (...denies) => [
	{ caller: "reader.**", target: "**", effect: "allow" },
	...denies.map((target) => ({ caller: "reader.**", target, effect: "deny" }))
];

/** The ways the host holds the root and its accessor. */
const STATES = [
	["open", () => {}],
	["closed to new members", (api) => Object.preventExtensions(api)],
	["sealed", (api) => Object.seal(api)],
	["frozen", (api) => Object.freeze(api)],
	["fixed in two steps", (api) => Object.defineProperty(api, "acc", { configurable: false })]
];

describe.each(getMatrixConfigs({}))("a root accessor through the api of diag.api() — $name", ({ config }) => {
	let api;
	let ran;

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	/**
	 * Load the instance, define the accessor under `key`, and put the root in the state given.
	 * @param {object[]} rules - The permission rules.
	 * @param {function(object): void} [hold] - Puts the root in its state.
	 * @param {string|symbol} [key] - The accessor's key.
	 * @returns {Promise<object>} The composed api.
	 */
	async function load(rules, hold = () => {}, key = "acc") {
		ran = { get: 0, set: 0 };
		api = await slothlet({
			base: BASE,
			silent: true,
			diagnostics: true,
			api: { mutations: { freeze: true } },
			...config,
			permissions: { policy: "deny", rules }
		});
		await api.slothlet.api.add("reader", resolve(BASE, "reader.mjs"), { id: "R" });
		Object.defineProperty(api, key, {
			get: () => {
				ran.get++;
				return "G";
			},
			set: () => {
				ran.set++;
			},
			enumerable: true,
			configurable: true
		});
		hold(api);
		return api;
	}

	describe.each(STATES)("on a root %s", (state, hold) => {
		it("a reader refused the member runs neither half from that api, as from self", async () => {
			await load(readerRules("acc"), hold);
			const self = await api.reader.halvesOf("self");
			const diag = await api.reader.halvesOf("diag");
			expect(diag).toEqual(self);
			expect([diag.get, diag.set]).not.toContain("ran");
			expect(ran).toEqual({ get: 0, set: 0 });
		});

		it("a reader refused only the write lists the member there and runs only the getter", async () => {
			await load(readerRules("acc:write"), hold);
			const self = await api.reader.listingOf("self");
			const diag = await api.reader.listingOf("diag");
			expect(diag).toEqual(self);
			expect([diag.keys, diag.spread, diag.forIn, diag.hasOwn]).toEqual(["true", "true", "true", "true"]);
			const halves = await api.reader.halvesOf("diag");
			expect(halves.get).toBe("ran");
			expect(halves.set).not.toBe("ran");
			expect(await api.reader.assignThroughDiag()).toBe("PERMISSION_DENIED");
			expect(ran.set).toBe(0);
		});

		it("describing and listing announce no denial of a write nobody made", async () => {
			await load(readerRules("acc:write"), hold);
			const denied = [];
			api.slothlet.lifecycle.on("permission:denied", (payload) => denied.push(String(payload.target)));
			await api.reader.listingOf("self");
			await api.reader.listingOf("diag");
			expect(denied.filter((target) => target.startsWith("acc"))).toEqual([]);
		});
	});

	it.each([
		["sealed", (held) => Object.seal(held)],
		["frozen", (held) => Object.freeze(held)]
	])("the description of a %s root's accessor given back is taken, as in plain JavaScript", async (state, hold) => {
		await load([...readerRules(), { caller: "reader.**", target: "acc:write", effect: "allow" }], hold);
		const held = Object.getOwnPropertyDescriptor(api, "acc");
		expect(await api.reader.defineAsDescribed("self")).toBe("ok");
		expect(await api.reader.defineAsDescribed("diag")).toBe("ok");
		expect(Object.getOwnPropertyDescriptor(api, "acc")).toEqual(held);
	});

	it.each(["on", "off", "disabled"])(
		"the description of an accessor fixed in two steps, given back through diag.api(), is taken with permissions %s",
		async (mode) => {
			ran = { get: 0, set: 0 };
			const rules = [...readerRules(), { caller: "reader.**", target: "acc:write", effect: "allow" }];
			const permissions = mode === "on" ? { policy: "deny", rules } : { mode };
			api = await slothlet({ base: BASE, silent: true, diagnostics: true, api: { mutations: { freeze: true } }, ...config, permissions });
			await api.slothlet.api.add("reader", resolve(BASE, "reader.mjs"), { id: "R" });
			Object.defineProperty(api, "acc", { get: () => "G", set: () => {}, enumerable: true, configurable: true });
			Object.defineProperty(api, "acc", { configurable: false });
			const held = Object.getOwnPropertyDescriptor(api, "acc");
			expect(await api.reader.defineAsDescribed("diag")).toBe("ok");
			expect(Object.getOwnPropertyDescriptor(api, "acc")).toEqual(held);
		}
	);

	describe("in a run, a module refused an accessor runs neither half of it", () => {
		/** `reader` holds everything; `other` everything but `acc`. */
		const rules = [
			...readerRules(),
			{ caller: "reader.**", target: "acc:write", effect: "allow" },
			{ caller: "other.**", target: "**", effect: "allow" },
			{ caller: "other.**", target: "acc", effect: "deny" }
		];

		/**
		 * Load the instance with `other` mounted too.
		 * @param {function(object): void} [hold] - Puts the root in its state.
		 * @returns {Promise<object>} The composed api.
		 */
		async function loadBoth(hold) {
			await load(rules, hold);
			await api.slothlet.api.add("other", resolve(BASE, "other.mjs"), { id: "O" });
			return api;
		}

		/** Assert that `other` ran neither half, by its description or by a write. */
		function expectRefused(other) {
			expect(other.get).toBe("PERMISSION_DENIED");
			expect(other.set).not.toBe("ran");
		}

		describe.each(STATES.slice(0, 2))("on a root %s", (state, hold) => {
			it.each([[["full"]], [["full", "full"]]])("after the description was given back in %j runs", async (isolations) => {
				await loadBoth(hold);
				const held = Object.getOwnPropertyDescriptor(api, "acc");
				const answer = await api.reader.giveBackInRun(isolations, held.get);
				expect(answer.given).toBe("ok");
				expectRefused(answer.other);
				expect(answer.writes.direct).not.toBe("ran");
				// A write through an object that inherits from `self` is refused as the direct one is.
				expect(answer.writes.inherited).toBe(answer.writes.direct);
				// The module allowed both is handed the getter itself, and runs both halves.
				expect(answer.same).toBe(true);
				expect(answer.mine).toEqual({ get: "ran", set: "ran" });
				expect(ran).toEqual({ get: 1, set: 1 });
				expect(Object.getOwnPropertyDescriptor(api, "acc")).toEqual(held);
			});
		});

		it("on a root fixed in two steps, in a run that has a tree of its own", async () => {
			await loadBoth(STATES[4][1]);
			const other = await api.slothlet.context.scope({
				context: {},
				isolation: "full",
				fn: async () => {
					await api.slothlet.api.add("added", resolve(BASE, "other.mjs"), { id: "A" });
					return api.other.halves();
				}
			});
			expectRefused(other);
			expect(ran).toEqual({ get: 0, set: 0 });
		});

		it("a write through an object that inherits from a handed view is refused for an accessor the run defined", async () => {
			await loadBoth();
			const writes = await api.slothlet.context.run.self({}, async (view) => {
				await view.reader.defineOwnAccessor(
					"acc",
					() => "again",
					() => {
						ran.set++;
					}
				);
				return view.other.writesThrough(view);
			});
			expect(writes).toEqual({ direct: "PERMISSION_DENIED", inherited: "PERMISSION_DENIED" });
			expect(ran.set).toBe(0);
		});

		it("a module's own accessor is described in a run as outside one, and takes its description back", async () => {
			await loadBoth();
			const answer = await api.reader.defineOwnBoth();
			expect(answer.inside).toEqual(answer.outside);
			// The `get` is the function named; the `set` is one that checks the write and then runs the function named.
			expect(answer.inside).toEqual({ getter: true, setter: false, landed: 1, given: "ok", landedAfter: 2 });
		});
	});

	describe.each(["preventExtensions", "seal", "freeze"])("after the host's %s of a full run's self", (closing) => {
		/** `reader` holds everything; `other` everything but `acc` and `own`. */
		const rules = [
			...readerRules(),
			{ caller: "reader.**", target: "acc:write", effect: "allow" },
			{ caller: "other.**", target: "**", effect: "allow" },
			{ caller: "other.**", target: "acc", effect: "deny" },
			{ caller: "other.**", target: "own", effect: "deny" }
		];

		/** Load the instance with `other` mounted too. @returns {Promise<void>} */
		async function loadBoth() {
			await load(rules);
			await api.slothlet.api.add("other", resolve(BASE, "other.mjs"), { id: "O" });
		}

		/** Describe `acc` as the host does in the run, close the run's `self`, and ask both modules what they run. */
		async function closeAndAsk(view, then = (ask) => ask(view)) {
			Object.getOwnPropertyDescriptor(view, "acc");
			Object[closing](view);
			expect(Object.isExtensible(view)).toBe(false);
			return then(async (held) => ({ other: await held.other.halves(), mine: await held.reader.halvesOf("self") }));
		}

		it.each([
			["the run itself", (view) => closeAndAsk(view)],
			["a run opened in the closed one", (view) => closeAndAsk(view, (ask) => api.slothlet.context.run.self({}, (inner) => ask(inner)))],
			[
				"the run, once it has a tree of its own",
				async (view) => {
					await api.slothlet.api.add("added", resolve(BASE, "other.mjs"), { id: "A" });
					return closeAndAsk(view);
				}
			]
		])("a module refused the accessor runs neither half in %s", async (where, run) => {
			await loadBoth();
			const answer = await api.slothlet.context.run.self({}, run);
			expect(answer.other.get).toBe("PERMISSION_DENIED");
			expect(answer.other.set).not.toBe("ran");
			expect(answer.mine).toEqual({ get: "ran", set: "ran" });
			expect(ran).toEqual({ get: 1, set: 1 });
		});

		/**
		 * Have `reader` define `own` in a full run, close the run's `self`, and ask `other` to write and describe it.
		 * @param {boolean} redefine - Whether `reader` defines it again once the `self` is closed.
		 * @returns {Promise<{write: string, halves: {get: string, set: string}, landed: number}>} What `other` was answered,
		 *   and how often the setter then held ran for it.
		 */
		async function askOwn(redefine) {
			await loadBoth();
			let landed = 0;
			const get = () => "own";
			const set = () => {
				landed++;
			};
			return api.slothlet.context.run.self({}, async (view) => {
				await view.reader.defineOwnAccessor("own", get, set);
				Object.getOwnPropertyDescriptor(view, "own");
				Object[closing](view);
				expect(Object.isExtensible(view)).toBe(false);
				if (redefine) {
					await view.reader.defineOwnAccessor(
						"own",
						() => "again",
						() => {
							landed++;
						}
					);
				}
				const write = await view.other.writeOwn();
				const halves = await view.other.ownHalves();
				return { write, halves, landed };
			});
		}

		/**
		 * Have `reader` define `own` in a full run and close the run's `self`, then, in a run opened in the closed one,
		 * define it again and ask `other` to write and describe it.
		 * @param {boolean} [tree=false] - Whether the closed run has a tree of its own.
		 * @returns {Promise<{write: string, halves: {get: string, set: string}, landed: number}>} As {@link askOwn} answers.
		 */
		async function askOwnNested(tree = false) {
			await loadBoth();
			let landed = 0;
			const set = () => {
				landed++;
			};
			return api.slothlet.context.run.self({}, async (view) => {
				await view.reader.defineOwnAccessor("own", () => "own", set);
				if (tree) await api.slothlet.api.add("added", resolve(BASE, "other.mjs"), { id: "A" });
				Object[closing](view);
				return api.slothlet.context.run.self({}, async (inner) => {
					await inner.reader.defineOwnAccessor("own", () => "again", set);
					const write = await inner.other.writeOwn();
					const halves = await inner.other.ownHalves();
					return { write, halves, landed };
				});
			});
		}

		/**
		 * Have `reader` define `own` in a run opened in a full run, close the outer run's `self`, and ask `other` in the
		 * inner one, after the host has described the accessor there.
		 * @returns {Promise<{write: string, halves: {get: string, set: string}, landed: number}>} As {@link askOwn} answers.
		 */
		async function askDefinedBeforeClosing() {
			await loadBoth();
			let landed = 0;
			const set = () => {
				landed++;
			};
			return api.slothlet.context.run.self({}, (view) =>
				api.slothlet.context.run.self({}, async (inner) => {
					await inner.reader.defineOwnAccessor("own", () => "own", set);
					Object[closing](view);
					Object.getOwnPropertyDescriptor(inner, "own");
					const write = await inner.other.writeOwn();
					const halves = await inner.other.ownHalves();
					return { write, halves, landed };
				})
			);
		}

		/** Assert that `other` ran neither half. */
		function expectOwnRefused(answer) {
			expect(answer.write).not.toBe("ran");
			expect(answer.halves.get).toBe("PERMISSION_DENIED");
			expect(answer.halves.set).not.toBe("ran");
			expect(answer.landed).toBe(0);
		}

		it("a module refused a module's own accessor runs neither half, by a write or by its description", async () => {
			expectOwnRefused(await askOwn(false));
		});

		// Sealing and freezing fix the member, so only a closing to new members leaves one to define again.
		it.runIf(closing === "preventExtensions")("nor once that accessor is defined again after the closing", async () => {
			expectOwnRefused(await askOwn(true));
		});

		it.runIf(closing === "preventExtensions")("nor once it is defined again in a run opened in the closed one", async () => {
			expectOwnRefused(await askOwnNested());
		});

		it.runIf(closing === "preventExtensions")("nor in one opened in a closed run that has a tree of its own", async () => {
			expectOwnRefused(await askOwnNested(true));
		});

		it("nor where a run opened before the closing defined the accessor", async () => {
			expectOwnRefused(await askDefinedBeforeClosing());
		});
	});

	it("the call of a refused half announces the denial", async () => {
		await load(readerRules("acc:write"), (held) => Object.seal(held));
		const denied = [];
		api.slothlet.lifecycle.on("permission:denied", (payload) => denied.push(String(payload.target)));
		expect((await api.reader.halvesOf("self")).set).toBe("PERMISSION_DENIED");
		expect(denied.filter((target) => target.startsWith("acc"))).toEqual(["acc:write"]);
	});

	it("one description on an open root decides each half once", async () => {
		let asked = 0;
		const condition = () => {
			asked++;
			return true;
		};
		await load([
			{ caller: "reader.**", target: "**", effect: "allow" },
			{ caller: "reader.**", target: "acc", effect: "deny", condition }
		]);
		asked = 0;
		await api.reader.hasOwnAcc();
		// Once for the getter, and once for the setter: `reader` is of the base module, which owns the root, so its write
		// is held to the read of the member, and the rule that takes the read away refuses the write too.
		expect(asked).toBe(2);
	});

	it("a reader refused the read lists the member of a sealed root without announcing anything", async () => {
		await load(readerRules("acc"), (held) => Object.seal(held));
		const denied = [];
		api.slothlet.lifecycle.on("permission:denied", (payload) => denied.push(String(payload.target)));
		const described = await api.reader.halvesOf("self");
		expect([described.get, described.set]).not.toContain("ran");
		denied.length = 0;
		await api.reader.describeOnly();
		expect(denied.filter((target) => target.startsWith("acc"))).toEqual([]);
	});

	it("an api kept before the root is sealed answers as self does after it", async () => {
		await load(readerRules("acc"));
		await api.reader.keepDiagApi();
		Object.freeze(api);
		expect(await api.reader.halvesOf("kept")).toEqual(await api.reader.halvesOf("self"));
		expect(await api.reader.listingOf("kept")).toEqual(await api.reader.listingOf("self"));
		expect(ran).toEqual({ get: 0, set: 0 });
	});

	it.each(["full", "partial"])("a refused write in a %s run nested in another answers the write check's code", async (isolation) => {
		await load(readerRules("acc:write"));
		expect(await api.reader.assignInNestedRun(isolation)).toBe("PERMISSION_DENIED");
		expect(ran.set).toBe(0);
	});

	it.each(["full", "partial"])("in a %s run the api of diag.api() still refuses", async (isolation) => {
		await load(readerRules("acc"), (held) => Object.seal(held));
		const halves = await api.slothlet.context.scope({ context: {}, isolation, fn: () => api.reader.halvesOf("diag") });
		expect([halves.get, halves.set]).not.toContain("ran");
		expect(ran).toEqual({ get: 0, set: 0 });
	});

	it("a symbol-keyed accessor of a sealed root is answered the same way", async () => {
		await load(readerRules("Symbol(sym-acc)"), (held) => Object.seal(held), Symbol.for("sym-acc"));
		const halves = await api.reader.halvesOf("diag", "sym-acc");
		expect(halves).toEqual(await api.reader.halvesOf("self", "sym-acc"));
		// The read is refused by the symbol's name. A write under a symbol key is judged as a write at the root, which the
		// reader holds, so the setter runs: once through each surface.
		expect(halves.get).toBe("PERMISSION_DENIED");
		expect(ran).toEqual({ get: 0, set: 2 });
	});

	it.each(["off", "disabled"])(
		"with permissions %s a module defines a fixed accessor through that api, as in plain JavaScript",
		async (mode) => {
			api = await slothlet({
				base: BASE,
				silent: true,
				diagnostics: true,
				api: { mutations: { freeze: true } },
				...config,
				permissions: { mode }
			});
			await api.slothlet.api.add("reader", resolve(BASE, "reader.mjs"), { id: "R" });
			const answer = { defined: "ok", listed: true, own: true };
			expect(await api.reader.defineFixedThroughDiag({ get: () => "G", set: () => {} })).toEqual(answer);
			expect(Object.getOwnPropertyDescriptor(api, "pinned").configurable).toBe(false);
		}
	);

	describe("a definition that fixes a root accessor is refused with permissions on", () => {
		const getter = () => "G";

		it.each([
			["a getter, configurable: false", { get: getter, configurable: false }],
			["a getter, configurable omitted", { get: getter }],
			["a setter, configurable: false", { set: () => {}, configurable: false }]
		])("%s", async (label, descriptor) => {
			api = await slothlet({ base: BASE, silent: true, api: { mutations: { freeze: true } }, ...config, permissions: { policy: "allow" } });
			expect(() => Object.defineProperty(api, "fixedAcc", descriptor)).toThrow(
				expect.objectContaining({ code: "PERMISSION_MEMBER_FIXED_ACCESSOR" })
			);
			expect(Object.hasOwn(api, "fixedAcc")).toBe(false);
		});

		it("naming the getter again while fixing an existing accessor is refused", async () => {
			api = await slothlet({ base: BASE, silent: true, api: { mutations: { freeze: true } }, ...config, permissions: { policy: "allow" } });
			Object.defineProperty(api, "acc", { get: getter, configurable: true });
			expect(() => Object.defineProperty(api, "acc", { get: getter, configurable: false })).toThrow(
				expect.objectContaining({ code: "PERMISSION_MEMBER_FIXED_ACCESSOR" })
			);
		});

		it("configurable: false alone on an existing getter-only accessor still works", async () => {
			api = await slothlet({ base: BASE, silent: true, api: { mutations: { freeze: true } }, ...config, permissions: { policy: "allow" } });
			Object.defineProperty(api, "acc", { get: getter, configurable: true });
			Object.defineProperty(api, "acc", { configurable: false });
			expect(Object.getOwnPropertyDescriptor(api, "acc").get).toBe(getter);
		});
	});
});
