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
 * `TypeError`, a member the reader may not read is left out, and a run that changed nothing at the node serializes it
 * about as fast as outside a run. The expected values are plain JavaScript's on the same data.
 *
 * Fixture: `api_tests/api_test_run_json_walk`.
 * @module tests/vitests/suites/run/json-run-view-walk
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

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

	it("R: a run that changed nothing at a node serializes it about as fast as outside a run", { timeout: 120000 }, async () => {
		const api = await build();
		await api.user.bench("big");
		let outside = Infinity;
		let inside = Infinity;
		for (let round = 0; round < 3; round++) {
			outside = Math.min(outside, await api.user.bench("big"));
			inside = Math.min(
				inside,
				await api.slothlet.context.run({}, async () => {
					// A write elsewhere leaves the node as it was.
					await api.user.put("other", "p", 1);
					return api.user.bench("big");
				})
			);
		}
		expect(inside).toBeLessThan(outside * 6 + 50);
	});
});
