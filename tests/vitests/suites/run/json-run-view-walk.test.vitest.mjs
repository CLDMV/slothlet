/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/json-run-view-walk.test.vitest.mjs
 *	@Date: 2026-12-13T20:11:54-08:00 (1797221514)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T05:11:59-08:00 (1797772319)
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
 * `TypeError`, a member the reader may not read is left out, and a result one reader keeps is never refilled by the
 * next reader's, the next run's or the next call's walk (#1441). A run that changed nothing at the node answers it
 * without reading a member of it, and one that wrote at it is answered once per member, counted by the walk itself.
 * A Proxy member whose keys exist only in its traps, and an own `__proto__` key, serialize as plain JS does. The
 * expected values are plain JavaScript's on the same data.
 *
 * Fixture: `api_tests/api_test_run_json_walk`.
 * @module tests/vitests/suites/run/json-run-view-walk
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { ____jsonWalkReads } from "#helpers/json-walk-reads";

const BASE = path.resolve("api_tests/api_test_run_json_walk/api");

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

	it("R: what a node's toJSON answers inherits from Object.prototype, written at or not", { timeout: 120000 }, async () => {
		const api = await build();
		const outside = await api.user.shapeProto("obj");
		const untouched = await api.slothlet.context.run({}, async () => {
			await api.user.put("mix", "z", 1);
			return api.user.shapeProto("obj");
		});
		const written = await api.slothlet.context.run({}, async () => {
			await api.user.put("obj", "z", 1);
			return api.user.shapeProto("obj");
		});
		expect([outside, untouched, written]).toEqual([true, true, true]);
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

	// The members one serialization answers for, counted by the walk itself: no timing.
	const reads = async (fn) => {
		const before = ____jsonWalkReads();
		const result = await fn();
		return { result, reads: ____jsonWalkReads() - before };
	};
	const entries = (count) => Object.fromEntries(Array.from({ length: count }, (_, index) => [`k${index}`, index]));

	it("R: a node the run changed nothing at or below reads no member of it", { timeout: 120000 }, async () => {
		const api = await build();
		const got = await api.slothlet.context.run({}, async () => {
			// A write elsewhere leaves the node as it was.
			await api.user.put("other", "p", 1);
			return reads(() => api.user.dump("big"));
		});
		expect(got.reads).toBe(0);
		expect(got.result).toBe(JSON.stringify(entries(1000)));
	});

	it("R: a node the run wrote a member of is answered once per member, the one it wrote included", { timeout: 120000 }, async () => {
		const api = await build();
		const got = await api.slothlet.context.run({}, async () => {
			await api.user.put("big", "added", 1);
			return reads(() => api.user.dump("big"));
		});
		expect(got.reads).toBe(1001);
		expect(got.result).toBe(JSON.stringify({ ...entries(1000), added: 1 }));
	});

	it("R: a node the module kept is answered the same, untouched and written", { timeout: 120000 }, async () => {
		const api = await build();
		await api.user.keep("big");
		const plain = entries(1000);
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

	// A result one reader keeps (#1441): a fresh result on every call, so what one call answered is never the next
	// reader's, the next run's or the next call's walk.
	it("R: a kept result across two readers, one denied a member, keeps its own answer", { timeout: 120000 }, async () => {
		const api = await slothlet({
			base: BASE,
			mode,
			runtime,
			silent: true,
			permissions: { policy: "allow", rules: [{ caller: "guest.**", target: "data.shared.secret", effect: "deny" }] }
		});
		opened.push(api);
		const kept = await api.slothlet.context.run({}, () => api.guest.touch("g", 1));
		await api.slothlet.context.run({}, () => api.user.touch("z", 1));
		expect(JSON.stringify(kept)).toBe(JSON.stringify({ x: 7, g: 1 }));
	});

	it("R: a kept result across two runs keeps its own answer", { timeout: 120000 }, async () => {
		const api = await build();
		const kept = await api.slothlet.context.run({}, () => api.user.touch("g", 1));
		await api.slothlet.context.run({}, () => api.user.touch("z", 1));
		expect(JSON.stringify(kept)).toBe(JSON.stringify({ x: 7, secret: "s", g: 1 }));
	});

	it("R: a kept result across two calls in one run keeps its own answer", { timeout: 120000 }, async () => {
		const api = await build();
		const kept = await api.slothlet.context.run({}, () => api.user.twice("g", "z"));
		expect(JSON.stringify(kept)).toBe(JSON.stringify({ x: 7, secret: "s", g: 1 }));
	});

	it("R: a kept result through a JSON.stringify replacer keeps its own answer", { timeout: 120000 }, async () => {
		const api = await build();
		const kept = await api.slothlet.context.run({}, () => api.user.replaced("g", "z"));
		expect(JSON.stringify(kept)).toBe(JSON.stringify({ x: 7, secret: "s", g: 1 }));
	});

	it("R: a Proxy member whose keys exist only in its traps serializes as plain JS does", { timeout: 120000 }, async () => {
		const api = await build();
		const got = await api.slothlet.context.run({}, async () => {
			const untouched = await api.user.dump("trapped");
			await api.user.put("trapped", "z", 1);
			return [untouched, await api.user.dump("trapped")];
		});
		const trapped = new Proxy(
			{},
			{ ownKeys: () => ["g"], getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }), get: () => 5 }
		);
		expect(got[0]).toBe(JSON.stringify({ p: trapped }));
		expect(got[1]).toBe(JSON.stringify({ p: trapped, z: 1 }));
	});

	it("R: a node with an own __proto__ key serializes the key as plain JS does", { timeout: 120000 }, async () => {
		const api = await build();
		const got = await api.slothlet.context.run({}, () => api.user.dump("proto"));
		expect(got).toBe(JSON.stringify(JSON.parse('{"__proto__":{"x":1},"a":1}')));
	});
});
