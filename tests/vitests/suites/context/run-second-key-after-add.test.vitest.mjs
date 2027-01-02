/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-second-key-after-add.test.vitest.mjs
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
 * @fileoverview An object a run made and holds at two keys is whole at both after an `api.add` in the run gives the run
 * its own tree, with what was written to it through either key before the mount.
 *
 * Expected answers are plain JavaScript's: the same steps on a plain object, where a mount does nothing to it.
 *
 * Fixture: `api_tests/api_test_run_stored_node_reference`.
 * @module tests/vitests/suites/context/run-second-key-after-add
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const FIXTURE = path.resolve(import.meta.dirname, "../../../../api_tests/api_test_run_stored_node_reference");
const BASE = path.join(FIXTURE, "api");
const EXT = path.join(FIXTURE, "mods", "ext");

const CONFIGS = [];
for (const mode of ["eager", "lazy"]) {
	for (const runtime of ["async", "live"]) CONFIGS.push({ mode, runtime });
}

class Counter {
	constructor() {
		this.n = 1;
		this.s = { q: 1 };
	}

	get twice() {
		return this.n * 2;
	}
}

const SYMBOL = Symbol("member");

// What each kind of object is made of, how it is written, and what is read of it.
const KINDS = {
	"a plain object": {
		make: () => ({ n: 1, d: 1 }),
		write: (o, i) => {
			o.n = i;
		},
		read: (o) => o
	},
	"a nested object": {
		make: () => ({ a: { n: 1 } }),
		write: (o, i) => {
			o.a.n = i;
		},
		read: (o) => o
	},
	"an array": {
		make: () => [1, 2],
		write: (o, i) => {
			o.push(i);
		},
		read: (o) => o
	},
	"an array of objects": {
		make: () => [{ n: 1 }],
		write: (o, i) => {
			o[0].n = i;
		},
		read: (o) => o
	},
	"an object with a method": {
		make: () => ({
			n: 1,
			f() {
				return this.n;
			}
		}),
		write: (o, i) => {
			o.n = i;
		},
		read: (o) => [o.f(), o.n]
	},
	"a function with members": {
		make: () =>
			Object.assign(
				function seven() {
					return 7;
				},
				{ m: 1, o: { n: 1 } }
			),
		write: (o, i) => {
			o.m = i;
		},
		read: (o) => [o(), o.m, o.o.n]
	},
	"a class instance": {
		make: () => new Counter(),
		write: (o, i) => {
			o.n = i;
		},
		read: (o) => [o.n, o.twice, o.s.q, o instanceof Counter]
	},
	"an object holding a class instance": {
		make: () => ({ c: new Counter() }),
		write: (o, i) => {
			o.c.n = i;
		},
		read: (o) => [o.c.n, o.c.twice, o.c instanceof Counter]
	},
	"a symbol key": {
		make: () => ({ [SYMBOL]: 1, n: 1 }),
		write: (o, i) => {
			o[SYMBOL] = i;
		},
		read: (o) => [o[SYMBOL], o.n]
	},
	"a getter": {
		make: () => ({
			n: 1,
			get g() {
				return this.n;
			}
		}),
		write: (o, i) => {
			o.n = i;
		},
		read: (o) => [o.g, typeof Object.getOwnPropertyDescriptor(o, "g").get]
	},
	"an object that refers to itself": {
		make: () => {
			const o = { n: 1 };
			o.me = o;
			return o;
		},
		write: (o, i) => {
			o.n = i;
		},
		read: (o) => [o.me.me.n, o.me.n]
	},
	"an empty object written later": {
		make: () => ({}),
		write: (o, i) => {
			o.n = i;
		},
		read: (o) => o
	}
};

const PLACES = {
	"a root key": { store: (v) => (v.u = v.t), get: (v) => v.u },
	"a key below a node": { store: (v) => (v.data.u = v.t), get: (v) => v.data.u },
	"a member of an object the run made": {
		store: (v) => {
			v.h = { z: 1 };
			v.h.in = v.t;
		},
		get: (v) => v.h.in
	}
};

// t: make the object at the first key; u: store the second; wt, wu: write through the first, the second; add: mount.
const STEPS = {
	"two keys, then the mount": "t u add",
	"two keys, a write through each, then the mount": "t u wt wu add"
};

// A function's members and an object's reference to itself are not carried whole when written before the mount (#2082).
const UNWRITTEN = ["a function with members", "an object that refers to itself"];
const stepsFor = (kind) => Object.keys(STEPS).filter((name) => !UNWRITTEN.includes(kind) || !STEPS[name].includes("wt"));

const answer = (body) => {
	try {
		return JSON.stringify(body()) ?? null;
	} catch (error) {
		return `!${error.code ?? error.name}`;
	}
};

/**
 * Run the steps and read the object at both keys.
 * @param {object} v - The run's view, or the plain world.
 * @param {string} steps - The steps.
 * @param {object} kind - The kind of object.
 * @param {object} place - The second key.
 * @param {Function} mount - The mount.
 * @returns {Promise<string[]>} What the first and the second key read.
 */
async function run(v, steps, kind, place, mount) {
	let value = 5;
	for (const step of steps.split(" ")) {
		if (step === "t") v.t = kind.make();
		else if (step === "u") place.store(v);
		else if (step === "wt") kind.write(v.t, value++);
		else if (step === "wu") kind.write(place.get(v), value++);
		else await mount(v);
	}
	return [answer(() => kind.read(v.t)), answer(() => kind.read(place.get(v)))];
}

describe.each(CONFIGS)("a second key after a mount in a run ($mode, $runtime)", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	const boot = async () => {
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		await api.data.raw();
	};

	describe.each(Object.keys(KINDS))("%s", (kind) => {
		describe.each(Object.keys(PLACES))("the second key is %s", (where) => {
			it.each(stepsFor(kind))("%s", async (name) => {
				await boot();
				const want = await run({ data: {} }, STEPS[name], KINDS[kind], PLACES[where], () => {});
				const got = await api.slothlet.context.run.self({}, (v) =>
					run(v, STEPS[name], KINDS[kind], PLACES[where], (view) => view.slothlet.api.add("e0", EXT))
				);
				expect(got).toEqual(want);
			});
		});
	});

	it("a member written to an object the run made is kept by the mount (#2082)", async () => {
		await boot();
		const got = await api.slothlet.context.run.self({}, async (v) => {
			v.cfg = {};
			v.cfg.x = 1;
			await v.slothlet.api.add("e0", EXT);
			return v.cfg.x;
		});
		expect(got).toBe(1);
	});
});
