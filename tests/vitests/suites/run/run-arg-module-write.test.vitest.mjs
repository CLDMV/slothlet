/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-arg-module-write.test.vitest.mjs
 *	@Date: 2026-12-18T00:00:00-08:00 (1797580800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T03:48:27-08:00 (1798199307)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What a module's write to an object the host passed in through `api` inside a run does to the host's
 * object (#1368).
 * @description
 * The usual request shape: the host passes an object to one module, a second module reads it back and writes to it.
 * Outside a run the write reaches the host's object. Inside `api.slothlet.context.run()` the write is lost — the
 * host's object keeps the value it had — while passing the same object through the run's own view (`run.self`) keeps
 * the write, as plain JS does.
 *
 * Fixture: `api_tests/api_test_1368_run_arg_write`.
 * @module tests/vitests/suites/run/run-arg-module-write
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const BASE = path.resolve("api_tests/api_test_1368_run_arg_write/api");

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

describe.each(CONFIGS)("a module's write to an object the host passed in through api ($mode, $runtime)", ({ mode, runtime }) => {
	const opened = [];

	afterEach(async () => {
		for (const api of opened.splice(0)) await api.slothlet.shutdown();
	});

	/**
	 * Load the fixture api.
	 * @returns {Promise<object>} The api.
	 */
	async function load() {
		const api = await slothlet({ base: BASE, mode, runtime, silent: true });
		opened.push(api);
		return api;
	}

	it("shows on the instance after the run", async () => {
		const api = await load();
		const req = { n: 1 };
		await api.slothlet.context.run({}, async () => {
			await api.data.keep(req);
			await api.user.change();
		});
		expect(req.n).toBe(5);
	});

	it("a hand-in inside a nested run shows on the instance after both runs", async () => {
		const api = await load();
		const req = { n: 1 };
		await api.slothlet.context.run({}, async () => {
			await api.slothlet.context.run({}, async () => {
				await api.data.keep(req);
			});
			await api.user.change();
		});
		expect(req.n).toBe(5);
	});

	it("the module reads the handed object back as itself", async () => {
		const api = await load();
		const req = { n: 1 };
		await api.slothlet.context.run({}, async () => {
			await api.data.keep(req);
			expect(await api.user.same(req)).toBe(true);
		});
	});

	it("an object kept before the run is the run's to write, not the host's", async () => {
		const api = await load();
		const req = { n: 1 };
		await api.data.keep(req);
		await api.slothlet.context.run({}, async () => {
			await api.user.change();
		});
		expect(req.n).toBe(1);
	});

	it("the nested run reads the handed object back as itself while it is open", async () => {
		const api = await load();
		const req = { n: 1 };
		await api.slothlet.context.run({}, async () => {
			await api.slothlet.context.run({}, async () => {
				await api.data.keep(req);
				expect(await api.user.same(req)).toBe(true);
			});
		});
	});

	it("a later sibling run does not see an earlier run's handed object as itself", async () => {
		const api = await load();
		const req = { n: 1 };
		await api.slothlet.context.run({}, async () => {
			await api.data.keep(req);
		});
		await api.slothlet.context.run({}, async () => {
			await api.user.change();
		});
		expect(req.n).toBe(1);
	});

	it("the host reads the handed object back as itself through the api during the run", async () => {
		const api = await load();
		const req = { n: 1 };
		await api.slothlet.context.run({}, async () => {
			await api.data.keep(req);
			expect(await api.data.getKept()).toBe(req);
		});
	});

	it("an object a nested run's module hands to a leaf is the enclosing run's to write", async () => {
		const api = await load();
		await api.slothlet.context.run({}, async () => {
			await api.slothlet.context.run({}, async () => {
				await api.user.hand();
			});
			await api.user.change();
		});
		expect(await api.data.readN()).toBe(5);
	});

	it("a plain call outside a run writes through (control)", async () => {
		const api = await load();
		const req = { n: 1 };
		await api.data.keep(req);
		await api.user.change();
		expect(req.n).toBe(5);
	});

	it("passing the object through the run's own view writes through (control)", async () => {
		const api = await load();
		const req = { n: 1 };
		await api.slothlet.context.run.self({}, async (view) => {
			await view.data.keep(req);
			await api.user.change();
		});
		expect(req.n).toBe(5);
	});
});

/**
 * A flow opened outside every run, which the code outside a run acts from while the run is open.
 * @returns {{do: function(function(): *): Promise<*>, end: function(): Promise<void>}} The flow.
 */
function outsideFlow() {
	const jobs = [];
	let wake;
	let stop = false;
	const loop = (async () => {
		while (!stop) {
			await new Promise((resolve) => {
				wake = resolve;
			});
			while (jobs.length) await jobs.shift()();
		}
	})();
	return {
		do: (fn) =>
			new Promise((resolve, reject) => {
				jobs.push(() => Promise.resolve().then(fn).then(resolve, reject));
				wake();
			}),
		end: async () => {
			stop = true;
			wake();
			await loop;
		}
	};
}

/** The ways an object is handed into a call inside a run: through `api`, through the run's view, through a module's `self`. */
const WAYS = [
	{ way: "api", open: "run", pass: (api, value) => api.data.take(value) },
	{ way: "the run's view", open: "self", pass: (api, value, view) => view.data.take(value) },
	{ way: "a module's self", open: "run", held: true, pass: (api) => api.user.pass() }
];

describe.each(CONFIGS)("what a run changed comes with an object it hands in ($mode, $runtime)", ({ mode, runtime }) => {
	const opened = [];
	const flows = [];

	afterEach(async () => {
		for (const flow of flows.splice(0)) await flow.end();
		for (const api of opened.splice(0)) await api.slothlet.shutdown();
	});

	/**
	 * Load the fixture api with an object the module keeps and a flow outside the runs.
	 * @param {*} kept - The object the module keeps, which the caller holds too.
	 * @param {object} [options] - More configuration.
	 * @returns {Promise<object>} The api, the run's steps and the outside flow.
	 */
	async function setup(kept, options = {}) {
		const api = await slothlet({ base: BASE, mode, runtime, silent: true, ...options });
		opened.push(api);
		await api.data.keep(kept);
		await api.user.hold(kept);
		const flow = outsideFlow();
		flows.push(flow);
		return {
			api,
			outside: flow.do,
			act: (fn) => api.user.act(fn),
			open: (how, body) =>
				how === "self" ? api.slothlet.context.run.self({}, (view) => body(view)) : api.slothlet.context.run({}, () => body(api))
		};
	}

	describe.each(WAYS)("through $way", ({ open, pass }) => {
		it("the run's earlier write reaches the object, and both share it from then on", async () => {
			const req = { n: 1 };
			const { api, act, outside, open: openRun } = await setup(req);
			const seen = [];
			await openRun(open, async (view) => {
				await act((k) => {
					k.n = 7;
				});
				await pass(api, req, view);
				seen.push(req.n, await act((k) => k.n));
				await outside(() => {
					req.n = 9;
				});
				seen.push(await act((k) => k.n));
				await act((k) => {
					k.n = 11;
				});
				seen.push(req.n);
			});
			expect(seen).toEqual([7, 7, 9, 11]);
		});

		it("what the run added and deleted goes over, and what only the caller changed stays", async () => {
			const req = { n: 1, m: 1, gone: 1, inner: { a: 1, b: 1 } };
			const { api, act, outside, open: openRun } = await setup(req);
			let run;
			await openRun(open, async (view) => {
				await act((k) => {
					k.added = 2;
					delete k.gone;
					k.inner.a = 7;
				});
				await outside(() => {
					req.m = 2;
					req.inner.b = 2;
				});
				await pass(api, req, view);
				run = await act((k) => JSON.stringify(k));
			});
			expect(req).toEqual({ n: 1, m: 2, added: 2, inner: { a: 7, b: 2 } });
			expect(JSON.parse(run)).toEqual(req);
		});

		it("a Map keeps the run's changes and the caller's other entries", async () => {
			const req = new Map([
				["n", 1],
				["gone", 1]
			]);
			const { api, act, outside, open: openRun } = await setup(req);
			let run;
			await openRun(open, async (view) => {
				await act((k) => {
					k.set("n", 7);
					k.set("added", 1);
					k.delete("gone");
				});
				await outside(() => req.set("z", 1));
				await pass(api, req, view);
				run = await act((k) => [...k]);
			});
			const expected = [
				["n", 7],
				["z", 1],
				["added", 1]
			];
			expect([...req]).toEqual(expected);
			expect(run).toEqual(expected);
		});

		it("a Set keeps the run's changes and the caller's other members", async () => {
			const req = new Set([1]);
			const { api, act, outside, open: openRun } = await setup(req);
			let run;
			await openRun(open, async (view) => {
				await act((k) => {
					k.add(2);
					k.delete(1);
				});
				await outside(() => req.add(3));
				await pass(api, req, view);
				run = await act((k) => [...k]);
			});
			expect([...req]).toEqual([3, 2]);
			expect(run).toEqual([3, 2]);
		});

		it("a Date and a Map held inside the object keep the run's changes", async () => {
			const req = { when: new Date(1), map: new Map([["n", 1]]) };
			const { api, act, open: openRun } = await setup(req);
			let run;
			await openRun(open, async (view) => {
				await act((k) => {
					k.when.setTime(7);
					k.map.set("n", 7);
				});
				await pass(api, req, view);
				run = await act((k) => [k.when.getTime(), k.map.get("n")]);
			});
			expect([req.when.getTime(), req.map.get("n")]).toEqual([7, 7]);
			expect(run).toEqual([7, 7]);
		});

		it.each([
			["read-only", { writable: false }, { value: 1, writable: false, enumerable: true, configurable: true }],
			["non-configurable", { configurable: false }, { value: 1, writable: true, enumerable: true, configurable: false }],
			["an accessor", { get: () => 3 }, { enumerable: true, configurable: true }]
		])("a property the caller made %s since stays as the caller made it", async (kind, made, expected) => {
			const req = { n: 1, m: 1 };
			const { api, act, outside, open: openRun } = await setup(req);
			let run;
			await openRun(open, async (view) => {
				await act((k) => {
					k.n = 7;
					k.m = 7;
				});
				await outside(() => Object.defineProperty(req, "n", made));
				await pass(api, req, view);
				run = await act((k) => [k.n, k.m]);
			});
			expect(Object.getOwnPropertyDescriptor(req, "n")).toMatchObject(expected);
			expect(req.n).toBe(made.get ? 3 : 1);
			expect(req.m).toBe(7);
			expect(run).toEqual([req.n, 7]);
		});

		it("an outer flow handing the object in leaves an open inner run its own change", async () => {
			const req = { n: 1 };
			const { api, act, open: openRun } = await setup(req);
			const seen = [];
			await openRun(open, async (view) => {
				const outer = outsideFlow();
				flows.push(outer);
				await api.slothlet.context.run({}, async () => {
					await act((k) => {
						k.n = 7;
					});
					await outer.do(() => pass(api, req, view));
					seen.push(req.n, await act((k) => k.n));
				});
				seen.push(await act((k) => k.n));
			});
			expect(seen).toEqual([1, 7, 1]);
		});

		it("a hand-in from an inner run brings both runs' changes, the inner one's last", async () => {
			const req = { n: 1, m: 1 };
			const { api, act, open: openRun } = await setup(req);
			const seen = [];
			await openRun(open, async () => {
				await act((k) => {
					k.n = 7;
					k.m = 7;
				});
				// Opened the same way, so the call is the inner run's: the outer run's view would make it for the outer run.
				await openRun(open, async (inner) => {
					await act((k) => {
						k.n = 8;
					});
					await pass(api, req, inner);
				});
				seen.push(req.n, req.m, await act((k) => k.n));
			});
			expect(seen).toEqual([8, 7, 8]);
		});
	});

	it("what the caller changed before the run's first write to the object is what the run writes on", async () => {
		const req = [1];
		const { api, act, outside, open: openRun } = await setup(req);
		let run;
		await openRun("run", async () => {
			await outside(() => req.push(3));
			await act((k) => k.push(2));
			await api.data.take(req);
			run = await act((k) => k.join());
		});
		expect([req.join(), run]).toEqual(["1,3,2", "1,3,2"]);
	});

	it("a refused call hands nothing over", async () => {
		const req = { n: 1 };
		const {
			api,
			act,
			open: openRun
		} = await setup(req, {
			permissions: { policy: "allow", rules: [{ caller: "user.**", target: "data.deny", effect: "deny" }] }
		});
		const seen = [];
		await openRun("run", async () => {
			await act((k) => {
				k.n = 7;
			});
			seen.push(await api.user.passDenied(), req.n, await act((k) => k.n));
		});
		expect(seen).toEqual(["PERMISSION_DENIED", 1, 7]);
	});

	it("a function the run wrote is handed its argument as itself", async () => {
		const req = { n: 1 };
		const { api } = await setup(req);
		let same;
		await api.slothlet.context.run.self({}, async (view) => {
			let held;
			view.data.extra = (value) => {
				held = value;
			};
			view.data.extra(req);
			same = held === req;
		});
		expect(same).toBe(true);
	});
});

// What a thing keeps that the run and the caller both changed: the run's value. These rows depend on that answer.
describe.each(CONFIGS)("the run and the caller changed the same thing before the hand-in ($mode, $runtime)", ({ mode, runtime }) => {
	const opened = [];
	const flows = [];

	afterEach(async () => {
		for (const flow of flows.splice(0)) await flow.end();
		for (const api of opened.splice(0)) await api.slothlet.shutdown();
	});

	/**
	 * Change the kept object in a run, then outside it, hand it in, and read it on both sides.
	 * @param {*} kept - The object.
	 * @param {function(*): void} inRun - What the run does.
	 * @param {function(*): void} outRun - What the caller does.
	 * @param {function(*): *} read - What to read.
	 * @returns {Promise<Array<*>>} What the caller reads and what the run reads.
	 */
	async function both(kept, inRun, outRun, read) {
		const api = await slothlet({ base: BASE, mode, runtime, silent: true });
		opened.push(api);
		await api.data.keep(kept);
		const flow = outsideFlow();
		flows.push(flow);
		let seen;
		await api.slothlet.context.run({}, async () => {
			await api.user.act(inRun);
			await flow.do(() => outRun(kept));
			await api.data.take(kept);
			seen = [read(kept), await api.user.act(read)];
		});
		return seen;
	}

	it("a field", async () => {
		const run = (k) => {
			k.n = 7;
		};
		const caller = (k) => {
			k.n = 9;
		};
		expect(await both({ n: 1 }, run, caller, (k) => k.n)).toEqual([7, 7]);
	});

	it("an array each side pushed one item to", async () => {
		expect(
			await both(
				[1],
				(k) => k.push(2),
				(k) => k.push(3),
				(k) => k.join()
			)
		).toEqual(["1,2", "1,2"]);
	});

	it("a Map key", async () => {
		expect(
			await both(
				new Map([["n", 1]]),
				(k) => k.set("n", 7),
				(k) => k.set("n", 9),
				(k) => k.get("n")
			)
		).toEqual([7, 7]);
	});

	it("a Date", async () => {
		expect(
			await both(
				new Date(1),
				(k) => k.setTime(7),
				(k) => k.setTime(9),
				(k) => k.getTime()
			)
		).toEqual([7, 7]);
	});

	it("a member the run changed and the caller deleted", async () => {
		const run = (k) => {
			k.n = 7;
		};
		const caller = (k) => {
			delete k.n;
		};
		expect(await both({ n: 1 }, run, caller, (k) => k.n)).toEqual([7, 7]);
	});
});
