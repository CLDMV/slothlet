/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/json-run-view-walk.test.vitest.mjs
 *	@Date: 2026-12-14T00:00:00-0800
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-14T00:00:00-0800
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview `JSON.stringify` of a node in a run follows the JSON algorithm over what the run reads (#1367).
 *
 * @description
 * A `toJSON` the run wrote is the node's answer, a class instance member serializes through its prototype's `toJSON`,
 * a nested run shows what the run it was opened in wrote as well as its own, a node holding itself throws a
 * `TypeError`, a member the reader may not read is left out, and a run that changed nothing at the node reads no member
 * through its view, counted by the walk (the time it takes is a benchmark: `tests/performance/json-run-view.mjs`). The expected values are plain JavaScript's on the same data.
 *
 * Fixture: `api_tests/api_test_run_json_walk`.
 * @module tests/vitests/suites/run/json-run-view-walk
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { ____jsonWalkReads } from "#helpers/json-walk-reads";

const BASE = path.resolve("api_tests/api_test_run_json_walk/api");
// Cyclic and deep data, which the rows that need it build a fixture of their own for (trees of tens of thousands of nodes are
// timed by `tests/performance/json-run-view.mjs`: a test worker's heap is too small to build them).
const CYCLE = path.resolve("api_tests/api_test_run_json_walk_cycle/api");
const CHAIN = path.resolve("api_tests/api_test_run_json_walk_chain/api");

const CONFIGS = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) => [false, true].map((denied) => ({ mode, runtime, denied })))
);

class Box {
	v = 1;
	toJSON() {
		return { box: 1 };
	}
}

describe.each(CONFIGS)("JSON.stringify of a node in a run ($mode, $runtime, deny $denied)", ({ mode, runtime, denied }) => {
	const opened = [];

	afterEach(async () => {
		for (const api of opened.splice(0)) await api.shutdown();
	});

	// An instance of the big fixture, for the rows that need a tree of that size.
	const buildBig = async (base) => {
		const api = await slothlet({
			base,
			mode,
			runtime,
			silent: true,
			...(denied ? { permissions: { policy: "allow", rules: [{ caller: "user.**", target: "data.obj.secret", effect: "deny" }] } } : {})
		});
		opened.push(api);
		return api;
	};

	const build = async () => {
		const api = await slothlet({
			base: BASE,
			mode,
			runtime,
			silent: true,
			...(denied ? { permissions: { policy: "allow", rules: [{ caller: "user.**", target: "data.obj.secret", effect: "deny" }] } } : {})
		});
		opened.push(api);
		await api.user.dump("obj");
		return api;
	};

	/** The plain twin of the object the rows write. */
	const twin = () => {
		const obj = { x: 7, deep: { a: 1 } };
		if (!denied) obj.secret = "s";
		return obj;
	};

	it("R: a toJSON the run wrote is the node's answer, for JSON and for a call", { timeout: 120000 }, async () => {
		const api = await build();
		const got = await api.slothlet.context.run({}, () => api.user.own());
		const plain = { x: 7, toJSON: () => "mine" };
		expect(got).toEqual([JSON.stringify(plain), plain.toJSON()]);
	});

	it("R: a class instance member serializes through its prototype's toJSON", { timeout: 120000 }, async () => {
		const api = await build();
		const got = await api.slothlet.context.run({}, async () => {
			await api.user.put("mix", "z", 1);
			return api.user.dump("mix");
		});
		expect(got).toBe(JSON.stringify({ n: 1, i: new Box(), z: 1 }));
	});

	it("R: a nested run shows what the run it was opened in wrote and its own", { timeout: 120000 }, async () => {
		const api = await build();
		const got = await api.slothlet.context.run({}, async () => {
			await api.user.put("obj", "z", 1);
			return api.slothlet.context.run({}, async () => {
				await api.user.put("obj", "w", 2);
				return api.user.dump("obj");
			});
		});
		expect(got).toBe(JSON.stringify({ ...twin(), z: 1, w: 2 }));
	});

	it("R: a write and a member the reader may not read", { timeout: 120000 }, async () => {
		const api = await build();
		const got = await api.slothlet.context.run({}, async () => {
			await api.user.put("obj", "z", 1);
			await api.user.put("obj.deep", "b", 2);
			return api.user.dump("obj");
		});
		const want = twin();
		want.z = 1;
		want.deep.b = 2;
		expect(got).toBe(JSON.stringify(want));
	});

	it("R: a node that holds itself throws a TypeError, as plain JS does", { timeout: 120000 }, async () => {
		const api = await build();
		const got = await api.slothlet.context.run({}, () => api.user.loop());
		const plain = {};
		plain.self = plain;
		let want = "none";
		try {
			JSON.stringify(plain);
		} catch (error) {
			want = error instanceof TypeError ? "TypeError" : "other";
		}
		expect(got).toBe(want);
		expect(got).toBe("TypeError");
	});

	// The members the walk of the run's view reads for one serialization, counted by the walk itself: no timing.
	const reads = async (fn) => {
		const before = ____jsonWalkReads();
		const result = await fn();
		return { result, reads: ____jsonWalkReads() - before };
	};
	const names = (count) => Array.from({ length: count }, (_, index) => `k${index}`);

	it("R: a node the run changed nothing at or below reads no member through the view", { timeout: 120000 }, async () => {
		const api = await build();
		const got = await api.slothlet.context.run({}, async () => {
			// A write elsewhere leaves the node as it was.
			await api.user.put("other", "p", 1);
			return reads(() => api.user.dump("big"));
		});
		expect(got.reads).toBe(0);
		expect(got.result).toBe(JSON.stringify(Object.fromEntries(names(1000).map((name, index) => [name, index]))));
	});

	it("R: a node the run wrote a member of reads each member once, the one it wrote included", { timeout: 120000 }, async () => {
		const api = await build();
		const got = await api.slothlet.context.run({}, async () => {
			await api.user.put("big", "added", 1);
			return reads(() => api.user.dump("big"));
		});
		expect(got.reads).toBe(1001);
		expect(got.result).toBe(JSON.stringify({ ...Object.fromEntries(names(1000).map((name, index) => [name, index])), added: 1 }));
	});

	it("R: a node the module kept reads the same, untouched and written", { timeout: 120000 }, async () => {
		const api = await build();
		await api.user.keep("big");
		const plain = Object.fromEntries(names(1000).map((name, index) => [name, index]));
		const untouched = await api.slothlet.context.run({}, async () => {
			await api.user.put("other", "p", 1);
			return reads(() => api.user.dumpKept());
		});
		expect(untouched.reads).toBe(0);
		expect(untouched.result).toBe(JSON.stringify(plain));
		const written = await api.slothlet.context.run({}, async () => {
			await api.user.put("big", "added", 1);
			return reads(() => api.user.dumpKept());
		});
		expect(written.reads).toBe(1001);
		expect(written.result).toBe(JSON.stringify({ ...plain, added: 1 }));
	});

	// What a JSON walk does with a cycle and a deep chain is what plain JS does with the same data, in a run that wrote
	// nothing at it and in one that did.
	const outcome = (fn) => {
		try {
			return fn();
		} catch (error) {
			return `threw ${error?.name}`;
		}
	};
	const settled = async (fn) => {
		try {
			return await fn();
		} catch (error) {
			return `threw ${error?.name}`;
		}
	};

	it("R: a node that holds itself, written, throws a TypeError as plain JS does", { timeout: 120000 }, async () => {
		const api = await buildBig(CYCLE);
		const got = await api.slothlet.context.run({}, async () => {
			await api.user.put("cyc", "z", 1);
			return settled(() => api.user.dump("cyc"));
		});
		const plain = { z: 1 };
		plain.self = plain;
		expect(outcome(() => JSON.stringify(plain))).toBe("threw TypeError");
		expect(got).toBe("threw TypeError");
	});

	// Outside a run the node's own serializer answers a node loaded holding itself with a RangeError, not plain JS's TypeError
	// (see #1513's probe notes); a run that changed nothing at it answers what the node answers outside the run.
	it("R: a node that holds itself, untouched, answers what it answers outside a run", { timeout: 120000 }, async () => {
		const api = await buildBig(CYCLE);
		const outside = await settled(() => api.user.dump("cyc"));
		const got = await api.slothlet.context.run({}, async () => {
			await api.user.put("other", "p", 1);
			return settled(() => api.user.dump("cyc"));
		});
		expect(got).toBe(outside);
	});

	it.each(["untouched", "written"])("R: a deep chain, %s, answers as plain JS does", { timeout: 120000 }, async (state) => {
		const api = await buildBig(CHAIN);
		const got = await api.slothlet.context.run({}, async () => {
			if (state === "written") await api.user.put("chain", "z", 1);
			return settled(() => api.user.dump("chain"));
		});
		let plain = { end: 1 };
		for (let level = 0; level < Number(process.env.CHAIN_DEPTH ?? 1000); level++) plain = { n: plain };
		if (state === "written") plain.z = 1;
		expect(got).toBe(outcome(() => JSON.stringify(plain)));
	});
});
