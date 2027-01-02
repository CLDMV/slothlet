/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-inner-run-two-keys.test.vitest.mjs
 *	@Date: 2026-12-23T19:57:26-08:00 (1798084646)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T19:57:26-08:00 (1798084646)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview In a run opened in another run, one object held at two keys stays one object: a write, a definition, a
 * deletion and a push made through either key are read at both, and an object the outer run made stays as it was there.
 *
 * Expected answers are plain JavaScript's: the same steps on a plain object, a run opened in another working on a copy.
 *
 * Fixture: `api_tests/api_test_run_stored_node_reference`.
 * @module tests/vitests/suites/context/run-inner-run-two-keys
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const FIXTURE = path.resolve(import.meta.dirname, "../../../../api_tests/api_test_run_stored_node_reference");
const BASE = path.join(FIXTURE, "api");
const EXT = path.join(FIXTURE, "mods", "ext");

const CONFIGS = [];
for (const mode of ["eager", "lazy"]) {
	for (const runtime of ["async", "live"]) {
		for (const permissions of ["none", "on"]) CONFIGS.push({ mode, runtime, permissions });
	}
}

// Where the second key is: how it is stored, and how it is read.
const PLACES = {
	"a root key": { store: (v) => (v.u = v.t), get: (v) => v.u },
	"a key below a node": { store: (v) => (v.data.u = v.t), get: (v) => v.data.u },
	"a member of an object the run made": {
		store: (v) => {
			v.h = { z: 1 };
			v.h.in = v.t;
		},
		get: (v) => v.h.in
	},
	"an element of an array the run made": {
		store: (v) => {
			v.h = [1];
			v.h.push(v.t);
		},
		get: (v) => v.h[1]
	}
};

const CHANGES = {
	write: (o, i) => {
		o.n = i;
	},
	define: (o, i) => {
		Object.defineProperty(o, `z${i}`, { value: i, enumerable: true, configurable: true, writable: true });
	},
	delete: (o, i) => {
		delete o[i === 1 ? "d" : "n"];
	},
	push: (o, i) => {
		o.list.push(i);
	}
};

const make = () => ({ n: 0, d: 0, list: [0] });

/**
 * Change the object through the second key and then through the first, reading it at both after each.
 * @param {object} v - The run's view, or the plain world.
 * @param {{get: Function}} place - The second key.
 * @param {Function} change - The change.
 * @returns {string[]} The object as each key read it.
 */
function changeBoth(v, place, change) {
	const seen = [];
	change(place.get(v), 1);
	seen.push(JSON.stringify(v.t), JSON.stringify(place.get(v)));
	change(v.t, 2);
	seen.push(JSON.stringify(v.t), JSON.stringify(place.get(v)));
	return seen;
}

/**
 * What plain JavaScript answers.
 * @param {{store: Function, get: Function}} place - The second key.
 * @param {Function} change - The change.
 * @returns {string[]} The object as each key read it.
 */
function plain(place, change) {
	const world = { data: {}, t: make() };
	place.store(world);
	return changeBoth(world, place, change);
}

describe.each(CONFIGS)("one object at two keys in a nested run ($mode, $runtime, permissions $permissions)", (config) => {
	let api;

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	const boot = async () => {
		api = await slothlet({
			base: BASE,
			mode: config.mode,
			runtime: config.runtime,
			silent: true,
			...(config.permissions === "on" ? { permissions: { mode: "on", policy: "allow", rules: [] } } : {})
		});
		await api.data.raw();
	};
	const full = (body) => api.slothlet.context.run.self({}, body);

	describe.each(Object.keys(PLACES))("the second key is %s", (where) => {
		const place = PLACES[where];

		describe.each(Object.keys(CHANGES))("%s", (kind) => {
			it.each(["no mount", "the outer run mounted", "the inner run mounted"])("an object the inner run made, %s", async (tree) => {
				await boot();
				const got = await full(async (outer) => {
					if (tree === "the outer run mounted") await outer.slothlet.api.add("e0", EXT);
					return full(async (inner) => {
						if (tree === "the inner run mounted") await inner.slothlet.api.add("e0", EXT);
						inner.t = make();
						place.store(inner);
						return changeBoth(inner, place, CHANGES[kind]);
					});
				});
				expect(got).toEqual(plain(place, CHANGES[kind]));
			});

			it.each(["no mount", "the outer run mounted"])("an object the outer run made, %s", async (tree) => {
				await boot();
				const got = await full(async (outer) => {
					if (tree === "the outer run mounted") await outer.slothlet.api.add("e0", EXT);
					outer.t = make();
					const inside = await full(async (inner) => {
						place.store(inner);
						return changeBoth(inner, place, CHANGES[kind]);
					});
					return { inside, outside: JSON.stringify(outer.t) };
				});
				expect(got).toEqual({ inside: plain(place, CHANGES[kind]), outside: JSON.stringify(make()) });
			});
		});
	});

	it("a value read back after a later write through the first key", async () => {
		await boot();
		const got = await full(() =>
			full((inner) => {
				inner.t = { n: 1 };
				inner.u = inner.t;
				inner.u.n = 5;
				const first = inner.t.n;
				inner.t.n = 6;
				return [first, inner.t.n, inner.u.n];
			})
		);
		expect(got).toEqual([5, 6, 6]);
	});
});
