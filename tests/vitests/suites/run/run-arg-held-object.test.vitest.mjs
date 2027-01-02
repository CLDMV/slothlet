/**
 * @fileoverview An object the instance held when a run started stays the run's snapshot of it when it is handed to a
 * call in the run through `api` (#1368).
 * @module tests/vitests/suites/run/run-arg-held-object
 */

import path from "node:path";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.resolve("api_tests/api_test_1368_run_held_object");
const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

describe.each(CONFIGS)("an object the instance held at the run's start, handed in through api ($mode, $runtime)", ({ mode, runtime }) => {
	let api, run, outside, stop;

	beforeEach(async () => {
		api = await slothlet({ base: path.join(ROOT, "api"), mode, runtime, silent: true });
		run = (fn) => api.slothlet.context.run({}, fn);
		// Runs a function in the flow that was there before the run.
		const jobs = [];
		let wake = () => {};
		let ended = false;
		const loop = (async () => {
			while (!ended) {
				await new Promise((resolve) => (wake = resolve));
				for (const job of jobs.splice(0)) job.done(await job.fn());
			}
		})();
		outside = (fn) => new Promise((done) => (jobs.push({ fn, done }), wake()));
		stop = () => ((ended = true), wake(), loop);
	});

	afterEach(async () => {
		await stop();
		await api.slothlet.shutdown();
	});

	const change = (n, from = "getKept") => api.user.change(from, n);
	const read = (from = "getKept") => api.user.read(from);

	it("the run reads what it wrote after handing the object in again", async () => {
		const req = { n: 1 };
		await api.data.keep(req);
		await run(async () => {
			await change(7);
			await api.math.take(req);
			expect(await read()).toBe(7);
		});
		expect(req.n).toBe(1);
	});

	it("the run reads what it wrote after a nested run handed the object in", async () => {
		const req = { n: 1 };
		await api.data.keep(req);
		await run(async () => {
			await change(7);
			await run(() => api.math.take(req));
			expect(await read()).toBe(7);
		});
	});

	it("a change made outside the run after the hand-in is not read", async () => {
		const req = { n: 1 };
		await api.data.keep(req);
		await run(async () => {
			expect(await read()).toBe(1);
			await api.math.take(req);
			await outside(() => change(9));
			expect(await read()).toBe(1);
		});
	});

	it("a change made outside the run after a nested run's hand-in is not read", async () => {
		const req = { n: 1 };
		await api.data.keep(req);
		await run(async () => {
			expect(await read()).toBe(1);
			await run(() => api.math.take(req));
			await outside(() => change(9));
			expect(await read()).toBe(1);
		});
	});

	it("the run's change after the hand-in stays in the run", async () => {
		const req = { n: 1 };
		await api.data.keep(req);
		await run(async () => {
			await api.math.take(req);
			await change(5);
		});
		expect(req.n).toBe(1);
	});

	it("a nested run's change after the hand-in stays in the nested run", async () => {
		const req = { n: 1 };
		await api.data.keep(req);
		await run(async () => {
			await run(async () => {
				await api.math.take(req);
				await change(5);
			});
			expect(await read()).toBe(1);
		});
		expect(req.n).toBe(1);
	});

	it("a Map handed in again keeps the run's write, and the write stays in the run", async () => {
		const map = new Map([["n", 1]]);
		await api.data.keep(map);
		await run(async () => {
			await api.user.mapSet(7);
			await api.math.take(map);
			expect(await api.user.mapGet()).toBe(7);
		});
		expect(map.get("n")).toBe(1);
	});

	it("a Map handed in before the run's first read stays the run's", async () => {
		const map = new Map([["n", 1]]);
		await api.data.keep(map);
		await run(async () => {
			await api.math.take(map);
			await api.user.mapSet(5);
		});
		expect(map.get("n")).toBe(1);
	});

	it.each(["getOwn", "getOwnLater"])("a module's own object the host got from %s before the run stays the run's", async (from) => {
		const own = await api.data[from]();
		await run(async () => {
			await api.math.take(own);
			await change(5, "getOwn");
		});
		expect(await api.data.readOwn()).toBe(1);
	});

	it.each(["getOwn", "getOwnLater"])("a module's own object the host got from %s in the run stays the run's", async (from) => {
		await run(async () => {
			await api.math.take(await api.data[from]());
			await change(5, "getOwn");
		});
		expect(await api.data.readOwn()).toBe(1);
	});

	it("a module's own object it hands on in a run with a tree of its own stays the run's", async () => {
		await run(async () => {
			await api.slothlet.api.add("extra", path.join(ROOT, "extra"));
			await run(() => api.data.handOwn());
			await change(5, "getOwn");
		});
		expect(await api.data.readOwn()).toBe(1);
	});

	it("an object another run handed in before this run started stays this run's", async () => {
		const req = { n: 1 };
		await run(async () => {
			await api.data.keep(req);
			await outside(() =>
				run(async () => {
					await api.math.take(req);
					await change(5);
				})
			);
		});
		expect(req.n).toBe(1);
	});

	it("an object handed in after this run started, which the run wrote, keeps the run's write", async () => {
		const req = { n: 1 };
		await run(async () => {
			await outside(() => api.data.keep(req));
			await change(7);
			await api.math.take(req);
			expect(await read()).toBe(7);
		});
	});

	it("an object handed in inside another object before the run stays the run's", async () => {
		const req = { n: 1 };
		await api.data.keep({ req });
		await run(async () => {
			await api.math.take(req);
			await api.user.changeInner(5);
		});
		expect(req.n).toBe(1);
	});

	it("an object a module took out of another object before the run stays the run's", async () => {
		const req = { n: 1 };
		await api.data.keepInner({ req });
		await run(async () => {
			await api.math.take(req);
			await change(5);
		});
		expect(req.n).toBe(1);
	});

	it("an object the host took out of what a call returned stays the run's", async () => {
		await run(async () => {
			await api.math.take((await api.data.getState()).own);
			await change(5, "getOwn");
		});
		expect(await api.data.readOwn()).toBe(1);
	});
});
