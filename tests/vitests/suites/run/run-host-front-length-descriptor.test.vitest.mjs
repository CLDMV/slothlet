/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-host-front-length-descriptor.test.vitest.mjs
 *	@Date: 2026-12-01T21:56:35-08:00 (1796190995)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T22:11:53-08:00 (1796191913)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A descriptor the host reads off a front answers what the front reads (#981).
 * @description
 * A held front over the run's view of an array (`api.data.map.get("list")` in a run that has a tree of its own)
 * answers `length` from what it stands for — the instance's array, once the run is over — but answered its descriptor
 * from the front's own target, the run's view: after the run, and an instance push, `f.length` read 5 while
 * `Object.getOwnPropertyDescriptor(f, "length").value` read 3, so `Object.getOwnPropertyDescriptors` and a
 * descriptor-based copy of the front read it wrong. The descriptor answers what `length` reads, and the same holds
 * while the run is on, where the two already agreed.
 *
 * Every case is compared with the same steps on plain values, eager and lazy, async and live, full and partial
 * isolation.
 *
 * Fixture: `api_tests/api_test_run_host_front_values`, and `api_test_run_write_copies_extra` as the module the run
 * mounts.
 * @module tests/vitests/suites/run/run-host-front-length-descriptor
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const BASE = path.resolve("api_tests/api_test_run_host_front_values/api");
const EXTRA = path.resolve("api_tests/api_test_run_write_copies_extra/api");

const CONFIGS = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) => ["full", "partial"].map((isolation) => ({ mode, runtime, isolation })))
);

/**
 * The cases: the host's steps on `h` (`api.data`, or plain values) — `before` outside the run, `run` inside it — and
 * the host's steps after the run, on the front (or plain array) the run step kept. Each step answers what it read,
 * which is what is compared; the descriptor answers are compared whole, so the shape the instance's array holds is
 * the one the front reports.
 * @type {Record<string, {before: function(object): void, run: function(object): {front: *, answer: *}, after?: function(object, *): *}>}
 */
const CASES = {
	// In the run: the descriptor agrees with `length`, as on plain values.
	inRun: {
		before(h) {
			h.map.set("list", [1, 2, 3]);
		},
		run(h) {
			const f = h.map.get("list");
			return { front: f, answer: { length: f.length, descriptor: Object.getOwnPropertyDescriptor(f, "length") } };
		}
	},
	// After the run, the host pushes through the front: the descriptor answers what `length` reads, and
	// `Object.getOwnPropertyDescriptors` reads the same.
	hostPush: {
		before(h) {
			h.map.set("list", [1, 2, 3]);
		},
		run(h) {
			const f = h.map.get("list");
			return { front: f, answer: f.length };
		},
		after(h, f) {
			f.push(4, 5);
			return {
				length: f.length,
				descriptor: Object.getOwnPropertyDescriptor(f, "length"),
				descriptors: Object.getOwnPropertyDescriptors(f).length.value
			};
		}
	},
	// After the run, the instance's array is pushed through the instance's own `api`: the front answers the
	// instance's length, as `length` reads it.
	instancePush: {
		before(h) {
			h.map.set("list", [1, 2, 3]);
		},
		run(h) {
			const f = h.map.get("list");
			return { front: f, answer: f.length };
		},
		after(h, f) {
			h.map.get("list").push(4, 5);
			return { length: f.length, descriptor: Object.getOwnPropertyDescriptor(f, "length") };
		}
	}
};

/**
 * The same host steps on plain values.
 * @param {string} name - A case's name.
 * @returns {{answer: *, after: *}} What the steps answered.
 */
function twinOf(name) {
	const h = { map: new Map() };
	CASES[name].before(h);
	const { answer } = CASES[name].run(h);
	return {
		answer,
		after: CASES[name].after === undefined ? undefined : CASES[name].after(h, h.map.get("list"))
	};
}

describe("the plain twin of each case", () => {
	it("reads the host's steps", () => {
		expect(twinOf("inRun")).toEqual({
			answer: { length: 3, descriptor: { value: 3, writable: true, enumerable: false, configurable: false } },
			after: undefined
		});
		expect(twinOf("hostPush")).toEqual({
			answer: 3,
			after: {
				length: 5,
				descriptor: { value: 5, writable: true, enumerable: false, configurable: false },
				descriptors: 5
			}
		});
		expect(twinOf("instancePush")).toEqual({
			answer: 3,
			after: { length: 5, descriptor: { value: 5, writable: true, enumerable: false, configurable: false } }
		});
	});
});

describe.each(CONFIGS)(
	"a descriptor of a front answers what the front reads ($mode, $runtime, $isolation isolation)",
	({ mode, runtime, isolation }) => {
		const opened = [];

		afterEach(async () => {
			for (const api of opened.splice(0)) await api.slothlet.shutdown();
		});

		/**
		 * Load the fixture, with its files loaded.
		 * @returns {Promise<object>} The api.
		 */
		async function load() {
			const api = await slothlet({ base: BASE, mode, runtime, silent: true, scope: { isolation } });
			opened.push(api);
			await api.data.mapKeys();
			await api.writer.keys();
			return api;
		}

		let mounts = 0;
		/**
		 * Run `fn` after the host mounts a module, so the run has a tree of its own.
		 * @param {object} api - The api.
		 * @param {function(): *} fn - What runs after the mount.
		 * @returns {Promise<*>} What `fn` answered.
		 */
		function inOwnTree(api, fn) {
			return api.slothlet.context.run({}, async () => {
				const id = "extra" + mounts++;
				await api.slothlet.api.add(id, EXTRA, { id });
				return fn();
			});
		}

		describe.each(Object.keys(CASES))("%s", (name) => {
			it("answers what `length` reads, as the plain twin does", async () => {
				const api = await load();
				// The before-steps put the array on the instance before the run, so the run's tree copies it and the
				// host reads a front over the run's view of it.
				CASES[name].before(api.data);
				const twin = twinOf(name);
				const { front, answer } = await inOwnTree(api, () => CASES[name].run(api.data));
				expect(answer).toEqual(twin.answer);
				if (CASES[name].after !== undefined) expect(CASES[name].after(api.data, front)).toEqual(twin.after);
			});
		});
	}
);
