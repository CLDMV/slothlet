/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-nested-deleted-setter-write.test.vitest.mjs
 *	@Date: 2026-12-23T00:45:53-08:00 (1798015553)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T21:33:10-08:00 (1798090390)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A write in a run opened inside another run, or in a run with a tree of its own, is decided by the
 * accessor the module's object held when the run started, as a write in a run opened on the instance is (#2259, #1823).
 *
 * @description
 * Fixture `api_test_2259_nested_setter`: the `data` module exports eight objects, each holding `store: 1` and an
 * accessor `p`, which a call into the module's file deletes, replaces or makes read-only. A write of `p = 5` is made by
 * the host (`view.data[m].p = 5`) and by the module through its own `self` (`view.data.write(m, 5)`), at depth 0 to 3, in
 * a run with a tree of its own, and through a view kept from an outer run.
 *
 * The expected answers come from a plain-JS twin of the module's values: outside a run the write is made on the object;
 * inside a run it is made on a copy of the object taken when the run started, which keeps the descriptors the object
 * held then, so a deleted accessor is a data write on the copy (the module's store keeps its value) and a setter the
 * object held then runs, whatever the module did to its object since. Under a deny on writes the module's write is
 * refused with `PERMISSION_DENIED` and changes nothing; the host's write is not rule-checked.
 *
 * Eager and lazy, async and live; permissions none, off, disabled, and on (precise and fast attribution).
 *
 * @module tests/vitests/suites/run/run-nested-deleted-setter-write
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { TORN, makeValues, reAdd, stateOf, takeDown } from "../../../../api_tests/api_test_2259_nested_setter/lib/values.mjs";
import { CLOSED, closeDown, closedState, keyOf, makeClosed } from "../../../../api_tests/api_test_2259_nested_setter/lib/closed.mjs";

const FIXTURE = path.resolve("api_tests/api_test_2259_nested_setter");
const BASE = path.join(FIXTURE, "api");
const EXTRA = path.join(FIXTURE, "extra");

const CONFIGS = [
	{ mode: "eager", runtime: "async" },
	{ mode: "lazy", runtime: "async" },
	{ mode: "eager", runtime: "live" },
	{ mode: "lazy", runtime: "live" }
];

const DENY = [{ caller: "**", target: "**:write", effect: "deny" }];
const PERMISSIONS = {
	none: { permissions: undefined, deny: false },
	off: { permissions: { mode: "off" }, deny: false },
	disabled: { permissions: { mode: "disabled" }, deny: false },
	on: { permissions: { policy: "allow", rules: DENY }, deny: true },
	"on, fast": { permissions: { policy: "allow", caller: { attribution: "fast" }, rules: DENY }, deny: true }
};
const BASIC = ["none", "on"];

const WRITERS = {
	host: (view, name) => {
		view.data[name].p = 5;
	},
	module: (view, name) => view.data.write(name, 5)
};

/**
 * What an error is called.
 * @param {*} error - The error.
 * @returns {string} Its code, or its name.
 */
function codeOf(error) {
	return error?.code ?? error?.name ?? String(error);
}

/**
 * A copy of each object taken now, as a run's snapshot of it: the descriptors it holds, its prototype and whether it is
 * closed. A setter on it writes to the object it came from.
 * @param {object} values - The values.
 * @returns {object} The copies.
 */
function snapshotOf(values) {
	const copies = {};
	for (const [name, object] of Object.entries(values)) {
		const copy = Object.create(Object.getPrototypeOf(object), Object.getOwnPropertyDescriptors(object));
		if (!Object.isExtensible(object)) Object.preventExtensions(copy);
		copies[name] = copy;
	}
	return copies;
}

/**
 * What the same writes answer on the plain-JS twin, and the state the twin's values hold after them.
 * @param {object} spec - What happened.
 * @param {boolean} spec.inRun - Whether the writes are made in a run.
 * @param {"before"|"open"|"readd"|"none"} spec.order - When the module changes its object: before the run, after it opened, deleted before and given an accessor after it opened, or never.
 * @param {string} spec.writer - `host` or `module`.
 * @param {boolean} spec.deny - Whether writes are denied.
 * @param {string[]} spec.members - The members written.
 * @returns {{results: object, state: object}} The twin's answers and state.
 */
function twin({ inRun, order, writer, deny, members }) {
	const values = makeValues();
	let seen = values;
	if (order === "before" || order === "readd") takeDown(values);
	if (inRun) seen = snapshotOf(values);
	if (order === "open") takeDown(values);
	if (order === "readd") reAdd(values);
	const results = {};
	for (const name of members) {
		if (deny && writer === "module") {
			results[name] = "PERMISSION_DENIED";
			continue;
		}
		try {
			seen[name].p = 5;
			results[name] = "ok";
		} catch (error) {
			results[name] = codeOf(error);
		}
	}
	return { results, state: stateOf(values) };
}

/**
 * A promise and the function that settles it.
 * @returns {{p: Promise<void>, go: function(): void}} The gate.
 */
function gate() {
	let go;
	const p = new Promise((resolve) => {
		go = resolve;
	});
	return { p, go };
}

const run = (api, fn) => api.slothlet.context.run.self({}, fn);
const nest = (api, depth, fn) => (depth <= 1 ? run(api, fn) : run(api, () => nest(api, depth - 1, fn)));
const add = (view, name = "extra") => view.slothlet.api.add([name], EXTRA);

/**
 * Open a run `depth` deep, let the module change its object (and give the run a tree of its own) after it opened, and
 * write in it.
 * @param {object} api - The api.
 * @param {number} depth - How many runs.
 * @param {boolean} own - Whether the run gets a tree of its own after the change.
 * @param {function(object): *} change - The module's change, made outside every run.
 * @param {function(object): Promise<*>} each - The writes.
 * @returns {Promise<*>} What the writes answered.
 */
async function afterOpen(api, depth, own, change, each) {
	const opened = gate();
	const changed = gate();
	const done = nest(api, depth, async (view) => {
		opened.go();
		await changed.p;
		if (own) await add(view);
		return each(view);
	});
	await opened.p;
	await change(api);
	changed.go();
	return done;
}

const ALL = TORN;
const THREE = ["acc", "gd", "rp"];

/**
 * The positions the writes are made in. `before`: the module changed its object before the run; `own` marks a run with a
 * tree of its own, whose `ro` member answers by #2275 until that is fixed.
 */
const POSITIONS = [
	{
		name: "outside a run",
		inRun: false,
		order: "before",
		perms: "all",
		go: async (api, each) => {
			await api.data.tear();
			return each(api);
		}
	},
	{
		name: "a run",
		inRun: true,
		order: "before",
		perms: "all",
		go: async (api, each) => {
			await api.data.tear();
			return run(api, each);
		}
	},
	{
		name: "a run in a run",
		inRun: true,
		order: "before",
		perms: "all",
		go: async (api, each) => {
			await api.data.tear();
			return nest(api, 2, each);
		}
	},
	{
		name: "a run three deep",
		inRun: true,
		order: "before",
		perms: "all",
		go: async (api, each) => {
			await api.data.tear();
			return nest(api, 3, each);
		}
	},
	{
		name: "the outer run's view written in an inner run",
		inRun: true,
		order: "before",
		perms: "all",
		go: async (api, each) => {
			await api.data.tear();
			return run(api, (outer) => run(api, () => each(outer)));
		}
	},
	{
		name: "a run with a tree of its own",
		inRun: true,
		order: "before",
		own: true,
		perms: "all",
		go: async (api, each) => {
			await api.data.tear();
			return run(api, async (view) => {
				await add(view);
				return each(view);
			});
		}
	},
	{
		name: "a run in a run with a tree of its own",
		inRun: true,
		order: "before",
		own: true,
		perms: "all",
		go: async (api, each) => {
			await api.data.tear();
			return run(api, async (outer) => {
				await add(outer);
				return run(api, (view) => each(view));
			});
		}
	},
	{
		name: "a run with a tree of its own in a run",
		inRun: true,
		order: "before",
		own: true,
		perms: "all",
		go: async (api, each) => {
			await api.data.tear();
			return run(api, () =>
				run(api, async (view) => {
					await add(view);
					return each(view);
				})
			);
		}
	},
	{
		name: "a run with a tree of its own in a run with one",
		inRun: true,
		order: "before",
		own: true,
		perms: "all",
		go: async (api, each) => {
			await api.data.tear();
			return run(api, async (outer) => {
				await add(outer);
				return run(api, async (view) => {
					await add(view, "extra2");
					return each(view);
				});
			});
		}
	},
	{
		name: "the view of a run with a tree of its own written in an inner run",
		inRun: true,
		order: "before",
		own: true,
		perms: "all",
		go: async (api, each) => {
			await api.data.tear();
			return run(api, async (outer) => {
				await add(outer);
				return run(api, () => each(outer));
			});
		}
	},
	...[1, 2, 3].map((depth) => ({
		name: `a run ${depth} deep, the module's object changed after it opened`,
		inRun: true,
		order: "open",
		perms: "basic",
		go: (api, each) => afterOpen(api, depth, false, (host) => host.data.tear(), each)
	})),
	{
		name: "a run whose module's object changed after it opened, then given a tree of its own",
		inRun: true,
		order: "open",
		// The tree is built from the module's object as it is by then: only the members it deleted answer as at the start.
		members: ["acc", "so", "gd"],
		perms: "basic",
		go: (api, each) => afterOpen(api, 1, true, (host) => host.data.tear(), each)
	},
	...[1, 2, 3].map((depth) => ({
		name: `a run ${depth} deep, the accessor given back after it opened`,
		inRun: true,
		order: "readd",
		perms: "basic",
		go: async (api, each) => {
			await api.data.tear();
			return afterOpen(api, depth, false, (host) => host.data.readd(), each);
		}
	}))
];

/**
 * The members a position's rows write: a run with a tree of its own accepts a write to a read-only member until #2275
 * is fixed, so `ro` is left out there unless the write is refused before it reaches the member.
 * @param {object} position - The position.
 * @param {string} writer - The writer.
 * @param {boolean} deny - Whether writes are denied.
 * @returns {string[]} The members.
 */
function membersOf(position, writer, deny) {
	if (position.members !== undefined) return position.members;
	return position.own === true && !(deny && writer === "module") ? ALL.filter((name) => name !== "ro") : ALL;
}

describe.each(CONFIGS)("a write in a nested run or a run with its own tree — $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	/**
	 * Load the fixture. Each member is read once, so a lazy node is loaded before the run: the rows are about the write
	 * a run decides, not about when a lazy node loads.
	 * @param {object} [permissions] - The permissions config.
	 * @returns {Promise<object>} The api.
	 */
	async function load(permissions) {
		api = await slothlet({ base: BASE, mode, runtime, silent: true, ...(permissions ? { permissions } : {}) });
		for (const name of [...ALL, "keep", "kg", "del", "plain"]) await api.data[name].store;
		return api;
	}

	describe.each(Object.entries(PERMISSIONS))("permissions %s", (_label, { permissions, deny }) => {
		describe.each(POSITIONS.filter((position) => position.perms === "all" || BASIC.includes(_label)))("$name", (position) => {
			it.each(Object.keys(WRITERS))("a %s write is decided by the accessor the module's object held at the run's start", async (writer) => {
				await load(permissions);
				const members = membersOf(position, writer, deny);
				const write = WRITERS[writer];
				const results = await position.go(api, async (view) => {
					const answers = {};
					for (const name of members) {
						try {
							await write(view, name);
							answers[name] = "ok";
						} catch (error) {
							answers[name] = codeOf(error);
						}
					}
					return answers;
				});
				const expected = twin({ inRun: position.inRun, order: position.order, writer, deny, members });
				expect(results).toEqual(expected.results);
				expect(await api.data.raw()).toEqual(expected.state);
			});
		});
	});
});

describe.each(CONFIGS)(
	"writes the module's object does not change, and the other ways of writing — $mode / $runtime",
	({ mode, runtime }) => {
		let api;

		afterEach(async () => {
			if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
			api = null;
		});

		/**
		 * Load the fixture, every member read once.
		 * @param {object} [permissions] - The permissions config.
		 * @returns {Promise<object>} The api.
		 */
		async function load(permissions) {
			api = await slothlet({ base: BASE, mode, runtime, silent: true, ...(permissions ? { permissions } : {}) });
			for (const name of [...ALL, "keep", "kg", "del", "plain"]) await api.data[name].store;
			return api;
		}

		/**
		 * Write `p = 5` to each member through `view` and report what it answered.
		 * @param {object} view - The view.
		 * @param {string[]} members - The members.
		 * @param {function(object, string): *} write - The writer.
		 * @returns {Promise<object>} The answers.
		 */
		async function each(view, members, write) {
			const answers = {};
			for (const name of members) {
				try {
					await write(view, name);
					answers[name] = "ok";
				} catch (error) {
					answers[name] = codeOf(error);
				}
			}
			return answers;
		}

		describe.each(BASIC)("permissions %s", (label) => {
			const { permissions, deny } = PERMISSIONS[label];

			describe.each(Object.keys(WRITERS))("a %s write", (writer) => {
				const write = WRITERS[writer];

				it.each([0, 1, 2, 3])("a member the module never changed is written as before, %i runs deep", async (depth) => {
					await load(permissions);
					const members = ["keep", "kg", "plain"];
					const results = await (depth === 0 ? each(api, members, write) : nest(api, depth, (view) => each(view, members, write)));
					// The twin: the members are as the module made them, and a run writes a copy of each.
					const values = makeValues();
					const seen = depth === 0 ? values : snapshotOf(values);
					const expected = {};
					for (const name of members) {
						if (deny && writer === "module") {
							expected[name] = "PERMISSION_DENIED";
							continue;
						}
						try {
							seen[name].p = 5;
							expected[name] = "ok";
						} catch (error) {
							expected[name] = codeOf(error);
						}
					}
					expect(results).toEqual(expected);
					expect(await api.data.raw()).toEqual(stateOf(values));
				});

				it("a member the module never changed is written as before in a run with a tree of its own", async () => {
					await load(permissions);
					const members = ["keep", "kg", "plain"];
					const results = await run(api, async (view) => {
						await add(view);
						return each(view, members, write);
					});
					const values = makeValues();
					const seen = snapshotOf(values);
					const expected = {};
					for (const name of members) {
						if (deny && writer === "module") {
							expected[name] = "PERMISSION_DENIED";
							continue;
						}
						try {
							seen[name].p = 5;
							expected[name] = "ok";
						} catch (error) {
							expected[name] = codeOf(error);
						}
					}
					expect(results).toEqual(expected);
					expect(await api.data.raw()).toEqual(stateOf(values));
				});

				it("a prototype an outer run gave the members does not decide the write in an inner run", async () => {
					await load(permissions);
					await api.data.tear();
					const results = await run(api, (outer) => {
						for (const name of THREE) Object.setPrototypeOf(outer.data[name], { z: 1 });
						return run(api, (view) => each(view, THREE, write));
					});
					// The twin: a prototype never decides a member the object held itself.
					const expected = twin({ inRun: true, order: "before", writer, deny, members: THREE });
					expect(results).toEqual(expected.results);
					expect(await api.data.raw()).toEqual(expected.state);
				});

				it("an accessor an outer run defined after an inner run opened is not seen by the inner run", async () => {
					await load(permissions);
					await api.data.tear();
					let stored = 0;
					const results = await run(api, async (outer) => {
						const opened = gate();
						const defined = gate();
						const inner = run(api, async (view) => {
							opened.go();
							await defined.p;
							return each(view, ["acc", "gd"], write);
						});
						await opened.p;
						for (const name of ["acc", "gd"]) {
							Object.defineProperty(outer.data[name], "p", {
								get: () => stored,
								set: (value) => {
									stored = value;
								},
								configurable: true,
								enumerable: true
							});
						}
						defined.go();
						return inner;
					});
					const expected = twin({ inRun: true, order: "before", writer, deny, members: ["acc", "gd"] });
					expect(results).toEqual(expected.results);
					expect(await api.data.raw()).toEqual(expected.state);
					expect(stored).toBe(0);
				});

				it("a write after a reload in a run with a tree of its own stays off the instance", async () => {
					await load(permissions);
					await api.data.tear();
					await run(api, async (view) => {
						await add(view);
						await view.slothlet.api.reload("data");
						return each(view, THREE, write);
					});
					// The write is made on the run's tree, whatever the reload left there: the instance's module keeps what the
					// teardown left, as the same writes on the twin leave the twin's values.
					const torn = makeValues();
					takeDown(torn);
					expect(await api.data.raw()).toEqual(stateOf(torn));
				});
			});

			it("a runtime accessor the host defined on a node decides a write in a run three deep", async () => {
				await load(permissions);
				let stored = 0;
				Object.defineProperty(api.data.plain, "q", {
					get: () => stored,
					set: (value) => {
						stored = value;
					},
					configurable: true,
					enumerable: true
				});
				await nest(api, 3, (view) => {
					view.data.plain.q = 5;
				});
				expect(stored).toBe(5);
			});

			it("an accessor an outer run defined decides a write in an inner run", async () => {
				await load(permissions);
				let stored = 0;
				await run(api, (outer) => {
					Object.defineProperty(outer.data.plain, "q", {
						get: () => stored,
						set: (value) => {
							stored = value;
						},
						configurable: true,
						enumerable: true
					});
					return run(api, (view) => {
						view.data.plain.q = 5;
					});
				});
				expect(stored).toBe(5);
			});
		});

		describe.each(BASIC)("permissions %s", (label) => {
			const { permissions, deny } = PERMISSIONS[label];
			const ways = {
				"Reflect.set by the host": (view, name) => {
					if (!Reflect.set(view.data[name], "p", 5)) throw new TypeError("refused");
				},
				"a host write from a timer": (view, name) =>
					new Promise((resolve, reject) => {
						setTimeout(() => {
							try {
								view.data[name].p = 5;
								resolve();
							} catch (error) {
								reject(error);
							}
						}, 2);
					}),
				"Reflect.set by the module": async (view, name) => {
					if (!(await view.data.reflect(name, 5))) throw new TypeError("refused");
				},
				"a module write from a timer": (view, name) => view.data.later(name, 5),
				"a write by another module": (view, name) => view.other.write(name, 5)
			};

			describe.each(Object.entries(ways))("%s", (way, write) => {
				it.each([1, 2, 3])("is decided by the accessor the module's object held at the run's start, %i deep", async (depth) => {
					await load(permissions);
					await api.data.tear();
					const results = await nest(api, depth, (view) => each(view, THREE, write));
					const moduleWrites = way.includes("module");
					const expected = twin({ inRun: true, order: "before", writer: moduleWrites ? "module" : "host", deny, members: THREE });
					expect(results).toEqual(expected.results);
					expect(await api.data.raw()).toEqual(expected.state);
				});
			});

			it.runIf(deny)("a write in a run with a tree of its own to a read-only member is refused under the deny", async () => {
				await load(permissions);
				await api.data.tear();
				const results = await run(api, async (view) => {
					await add(view);
					return each(view, ["ro"], WRITERS.module);
				});
				expect(results).toEqual({ ro: "PERMISSION_DENIED" });
			});

			it.fails("a write in a run with a tree of its own to a read-only member is refused as on a plain object (#2275)", async () => {
				await load(permissions);
				await api.data.tear();
				const results = await run(api, async (view) => {
					await add(view);
					return each(view, ["ro"], WRITERS.host);
				});
				expect(results).toEqual({ ro: "TypeError" });
			});
		});

		describe.each(BASIC)("permissions %s", (label) => {
			const { permissions, deny } = PERMISSIONS[label];
			const calls = {
				"no call into the module's file": () => null,
				"a call into the module's file made in the run": (view) => view.data.peek(),
				"a call into the module's file made by the host": () => api.data.peek()
			};

			describe.each(Object.keys(WRITERS))("a %s write", (writer) => {
				const write = WRITERS[writer];

				describe.each(Object.entries(calls))("after %s", (_name, call) => {
					it.each([0, 1, 2, 3])("to an accessor the module's file deleted while it loads is a data write, %i runs deep", async (depth) => {
						await load(permissions);
						const opened = gate();
						const called = gate();
						const answer = (view) => each(view, ["del"], write);
						const pending =
							depth === 0
								? Promise.resolve()
								: nest(api, depth, async (view) => {
										opened.go();
										await called.p;
										await call(view);
										return answer(view);
									});
						let results;
						if (depth === 0) {
							await call(api);
							results = await answer(api);
						} else {
							await opened.p;
							called.go();
							results = await pending;
						}
						const values = makeValues();
						const seen = depth === 0 ? values : snapshotOf(values);
						const expected = {};
						if (deny && writer === "module") expected.del = "PERMISSION_DENIED";
						else {
							seen.del.p = 5;
							expected.del = "ok";
						}
						expect(results).toEqual(expected);
						expect(await api.data.raw()).toEqual(stateOf(values));
					});

					it("to an accessor the module's file deleted while it loads is a data write in a run with a tree of its own", async () => {
						await load(permissions);
						const results = await run(api, async (view) => {
							await add(view);
							await call(view);
							return each(view, ["del"], write);
						});
						const values = makeValues();
						const expected = { del: deny && writer === "module" ? "PERMISSION_DENIED" : "ok" };
						if (expected.del === "ok") snapshotOf(values).del.p = 5;
						expect(results).toEqual(expected);
						expect(await api.data.raw()).toEqual(stateOf(values));
					});
				});
			});
		});

		describe("a write in a partial scope", () => {
			it.each(Object.keys(WRITERS))("a %s write lands on the module's object, as it does outside a run", async (writer) => {
				await load();
				await api.data.tear();
				const write = WRITERS[writer];
				const results = await api.slothlet.context.scope({ context: {}, isolation: "partial", fn: () => each(api, THREE, write) });
				const expected = twin({ inRun: false, order: "before", writer, deny: false, members: THREE });
				expect(results).toEqual(expected.results);
				expect(await api.data.raw()).toEqual(expected.state);
			});
		});
	}
);

describe.each(CONFIGS)("a hidden or symbol accessor deleted before its object was closed — $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	const writers = {
		host: (view, name) => {
			view.closed[name][keyOf(name)] = 5;
		},
		module: (view, name) => view.closed.write(name, 5)
	};

	describe.each(BASIC)("permissions %s", (label) => {
		const { permissions, deny } = PERMISSIONS[label];

		describe.each(Object.keys(writers))("a %s write", (writer) => {
			it.each([
				["before the run", 1],
				["before the run", 2],
				["before the run", 3],
				["after the run opened", 1],
				["after the run opened", 2],
				["after the run opened", 3]
			])("is decided by the object as it was at the run's start, changed %s, %i deep", async (when, depth) => {
				api = await slothlet({ base: BASE, mode, runtime, silent: true, ...(permissions ? { permissions } : {}) });
				for (const name of CLOSED) await api.closed[name].store;
				const each = async (view) => {
					const answers = {};
					for (const name of CLOSED) {
						try {
							await writers[writer](view, name);
							answers[name] = "ok";
						} catch (error) {
							answers[name] = codeOf(error);
						}
					}
					return answers;
				};
				let results;
				if (when === "before the run") {
					await api.closed.tear();
					results = await nest(api, depth, each);
				} else results = await afterOpen(api, depth, false, (host) => host.closed.tear(), each);

				const values = makeClosed();
				if (when === "before the run") closeDown(values);
				const seen = snapshotOf(values);
				if (when !== "before the run") closeDown(values);
				const expected = {};
				for (const name of CLOSED) {
					if (deny && writer === "module") {
						expected[name] = "PERMISSION_DENIED";
						continue;
					}
					try {
						seen[name][keyOf(name)] = 5;
						expected[name] = "ok";
					} catch (error) {
						expected[name] = codeOf(error);
					}
				}
				expect(results).toEqual(expected);
				expect(await api.closed.raw()).toEqual(closedState(values));
			});
		});
	});
});

describe.each(CONFIGS)("an object two files export, changed through one of them — $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		// The object the two files export lives as long as the process: it is put back as it was made.
		if (api) await api.both.n.restore();
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	const writers = {
		host: (view) => {
			view.both.m.me = 5;
		},
		module: (view) => view.closed.writeShared(5)
	};

	describe.each(BASIC)("permissions %s", (label) => {
		const { permissions, deny } = PERMISSIONS[label];

		describe.each(Object.keys(writers))("a %s write", (writer) => {
			it.each(["remove", "store", "lock", "swap"].flatMap((change) => [1, 2, 3].map((depth) => [change, depth])))(
				"is decided by the object as it was at the run's start, after `%s` on the other file, %i deep",
				async (change, depth) => {
					api = await slothlet({ base: BASE, mode, runtime, silent: true, ...(permissions ? { permissions } : {}) });
					await api.both.m.held;
					await api.both.n.held;
					let result;
					await afterOpen(
						api,
						depth,
						false,
						(host) => host.both.n[change](),
						async (view) => {
							try {
								await writers[writer](view);
								result = "ok";
							} catch (error) {
								result = codeOf(error);
							}
						}
					);
					// The twin: the setter the object held at the start runs; under a deny the module's write is refused.
					const denied = deny && writer === "module";
					expect(result).toBe(denied ? "PERMISSION_DENIED" : "ok");
					expect(await api.both.n.raw()).toBe(denied ? 1 : 15);
				}
			);
		});
	});
});
