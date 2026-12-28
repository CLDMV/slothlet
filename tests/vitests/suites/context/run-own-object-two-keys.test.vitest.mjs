/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-own-object-two-keys.test.vitest.mjs
 *	@Date: 2026-12-27T15:33:05-08:00 (1798414385)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T15:33:05-08:00 (1798414385)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview In a run opened in another run, one object held at two keys stays one object: a nested write, a push, a
 * definition and a deletion made through either key are read at both, and so are a freeze and a prototype. What an inner
 * run changes on an object a run above it made stays in the inner run (#1970), and an inner run's view of the object
 * handed to a run above reads what the inner run changed. An object that is not on the api is shared by every run that is
 * handed it, as by any other code.
 *
 * Expected answers are plain JavaScript's: the same steps on a plain object, a run opened in another working on a copy.
 *
 * Fixtures: `api_tests/api_test_run_own_object`, and the mounted module of `api_tests/api_test_run_stored_node_reference`.
 * @module tests/vitests/suites/context/run-own-object-two-keys
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const BASE = path.resolve(import.meta.dirname, "../../../../api_tests/api_test_run_own_object/api");
const EXT = path.resolve(import.meta.dirname, "../../../../api_tests/api_test_run_stored_node_reference/mods/ext");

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
	"a nested write": (o, i) => {
		o.in.n = i;
	},
	"a push": (o, i) => {
		o.list.push(i);
	},
	"a definition": (o, i) => {
		Object.defineProperty(o.in, `z${i}`, { value: i, enumerable: true, configurable: true, writable: true });
	},
	"a deletion": (o, i) => {
		delete o.in[i === 1 ? "d" : "n"];
	}
};

const TREES = ["nothing mounted", "the inner run mounted", "the outer run mounted"];
// For an object the outer run made, the module is mounted by the outer run or by none.
const OUTER_TREES = TREES.filter((tree) => tree !== "the inner run mounted");

const make = () => ({ in: { n: 0, d: 0 }, list: [0] });
const json = (value) => JSON.stringify(value);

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
	seen.push(json(v.t), json(place.get(v)));
	change(v.t, 2);
	seen.push(json(v.t), json(place.get(v)));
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

class Held {
	constructor() {
		this.in = { n: 1 };
	}
}

// The object an inner run changes, and the part of it that is changed.
const SHAPES = {
	"a plain object": { make: () => ({ in: { n: 1 } }), part: (o) => o.in },
	"an array": { make: () => [{ n: 1 }], part: (o) => o[0] },
	"a class instance": { make: () => new Held(), part: (o) => o.in }
};

const HANDOVERS = ["by assignment", "by define", "by return value"];

/** An object as both keys read it when nothing changed it. */
const untouched = () => [json(make()), json(make())];

describe.each(CONFIGS)("one object at two keys in nested runs ($mode, $runtime, permissions $permissions)", (config) => {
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
		await api.data.ready();
		await api.user.read({ a: 0 });
	};
	const full = (body) => api.slothlet.context.run.self({}, body);
	const mount = (view) => view.slothlet.api.add("e0", EXT);

	describe.each(Object.keys(PLACES))("the second key is %s", (where) => {
		const place = PLACES[where];

		describe.each(Object.keys(CHANGES))("%s", (kind) => {
			const change = CHANGES[kind];

			it.each(TREES)("an object the inner run made, %s", async (tree) => {
				await boot();
				const got = await full(async (outer) => {
					if (tree === "the outer run mounted") await mount(outer);
					return full(async (inner) => {
						if (tree === "the inner run mounted") await mount(inner);
						inner.t = make();
						place.store(inner);
						return changeBoth(inner, place, change);
					});
				});
				expect(got).toEqual(plain(place, change));
			});

			it.each(OUTER_TREES)("an object the outer run made, %s", async (tree) => {
				await boot();
				const got = await full(async (outer) => {
					if (tree === "the outer run mounted") await mount(outer);
					outer.t = make();
					const inside = await full(async (inner) => {
						place.store(inner);
						return changeBoth(inner, place, change);
					});
					return { inside, outside: json(outer.t) };
				});
				expect(got).toEqual({ inside: plain(place, change), outside: json(make()) });
			});

			it("mounted after the second key took it", async () => {
				await boot();
				const got = await full(() =>
					full(async (inner) => {
						inner.t = make();
						place.store(inner);
						await mount(inner);
						return changeBoth(inner, place, change);
					})
				);
				expect(got).toEqual(plain(place, change));
			});

			it("three runs deep, the object made by the first", async () => {
				await boot();
				const got = await full(async (first) => {
					first.t = make();
					const below = await full(async (second) => {
						place.store(second);
						const third = await full((run) => changeBoth(run, place, change));
						return { third, second: [json(second.t), json(place.get(second))] };
					});
					return { ...below, first: json(first.t) };
				});
				expect(got).toEqual({ third: plain(place, change), second: untouched(), first: json(make()) });
			});

			it("three runs deep, the object made by the third", async () => {
				await boot();
				const got = await full(() =>
					full(() =>
						full((third) => {
							third.t = make();
							place.store(third);
							return changeBoth(third, place, change);
						})
					)
				);
				expect(got).toEqual(plain(place, change));
			});
		});

		it("a freeze through the second key", async () => {
			await boot();
			const got = await full(() =>
				full((inner) => {
					inner.t = make();
					place.store(inner);
					Object.freeze(place.get(inner));
					return [Object.isFrozen(inner.t), Object.isFrozen(place.get(inner))];
				})
			);
			expect(got).toEqual([true, true]);
		});

		it("a freeze through the second key of the outer run's object", async () => {
			await boot();
			const got = await full(async (outer) => {
				outer.t = make();
				const inside = await full((inner) => {
					place.store(inner);
					Object.freeze(place.get(inner));
					return [Object.isFrozen(inner.t), Object.isFrozen(place.get(inner))];
				});
				return [...inside, Object.isFrozen(outer.t)];
			});
			expect(got).toEqual([true, true, false]);
		});

		it("a prototype given through the second key", async () => {
			await boot();
			const got = await full(() =>
				full((inner) => {
					inner.t = make();
					place.store(inner);
					Object.setPrototypeOf(place.get(inner), { given: 1 });
					return [inner.t.given, place.get(inner).given];
				})
			);
			expect(got).toEqual([1, 1]);
		});

		it("a prototype given through the second key of the outer run's object", async () => {
			await boot();
			const got = await full(async (outer) => {
				outer.t = make();
				const inside = await full((inner) => {
					place.store(inner);
					Object.setPrototypeOf(place.get(inner), { given: 1 });
					return [inner.t.given, place.get(inner).given];
				});
				return [...inside, outer.t.given];
			});
			expect(got).toEqual([1, 1, undefined]);
		});
	});

	describe.each(Object.keys(SHAPES))("%s an inner run changes", (name) => {
		const shape = SHAPES[name];

		it.each(["the outer run's view", "the inner run's view"])(
			"is a reference under a key of the inner run, handed to it as %s",
			async (from) => {
				await boot();
				const got = await full(async (outer) => {
					outer.t = shape.make();
					const inside = await full((inner) => {
						inner.got = from === "the outer run's view" ? outer.t : inner.t;
						shape.part(inner.got).n = 5;
						return [shape.part(inner.got).n, shape.part(inner.t).n];
					});
					return [...inside, shape.part(outer.t).n];
				});
				expect(got).toEqual([5, 5, 1]);
			}
		);
	});

	/**
	 * In a run of its own, do something and hand the run's view of `res` or of another member to a run above.
	 * @param {object} target - The view of the run above.
	 * @param {string} how - The way it is handed over.
	 * @param {Function} body - Changes the inner run's view and answers the view to hand over.
	 * @returns {Promise<void>} Settles when the inner run has ended.
	 */
	const handOverFrom = async (target, how, body) => {
		const got = await full((w) => {
			const view = body(w);
			if (how === "by assignment") target.got = view;
			if (how === "by define") Object.defineProperty(target, "got", { value: view, writable: true, enumerable: true, configurable: true });
			return view;
		});
		if (how === "by return value") target.got = got;
	};
	const makeRes = (w) => {
		w.res = { n: 1, in: { n: 1 }, list: [1] };
		w.res.in.n = 5;
		w.res.list.push(2);
		return w.res;
	};
	const readGot = (view) => [view.got.in.n, JSON.stringify(view.got.list)];

	describe.each(HANDOVERS)("an object the inner run made, handed to the run above %s", (how) => {
		it("reads what the inner run left in it, and is no member of the run above", async () => {
			await boot();
			const got = await full(async (outer) => {
				await handOverFrom(outer, how, makeRes);
				return [...readGot(outer), "res" in outer];
			});
			expect(got).toEqual([5, "[1,2]", false]);
		});

		it("takes the outer run's writes, and is still no member of the run above", async () => {
			await boot();
			const got = await full(async (outer) => {
				await handOverFrom(outer, how, makeRes);
				outer.got.in.n = 7;
				outer.got.list.push(3);
				return [...readGot(outer), "res" in outer];
			});
			expect(got).toEqual([7, "[1,2,3]", false]);
		});

		it("leaves the run above its own member of the same name", async () => {
			await boot();
			const got = await full(async (outer) => {
				outer.res = { in: { n: 0 }, list: [] };
				await handOverFrom(outer, how, makeRes);
				const before = [...readGot(outer), outer.res.in.n];
				outer.got.in.n = 7;
				return [...before, outer.got.in.n, outer.res.in.n, JSON.stringify(outer.res.list)];
			});
			expect(got).toEqual([5, "[1,2]", 0, 7, 0, "[]"]);
		});
	});

	// Where the outer run's key is: how it is stored and read, and the leaf that writes it through `self`.
	const KEYS = {
		"at the root": { store: (v, o) => (v.h = o), get: (v) => v.h, leaf: "atRoot" },
		"on a node": { store: (v, o) => (v.data.h = o), get: (v) => v.data.h, leaf: "belowNode", ownObject: true }
	};
	const WRITES = {
		"through the inner run's view": (w, key) => {
			key.get(w).a = 3;
		},
		"through a leaf that writes it on self": (w, key) => w.user[key.leaf](3),
		"through a leaf that is handed it": (w, key) => w.user.change(key.get(w), 3)
	};

	describe.each(Object.keys(KEYS))("a key the outer run stored %s", (where) => {
		const key = KEYS[where];

		it("keeps the outer run's value when the inner run writes it (#1970)", async () => {
			await boot();
			const got = await full(async (outer) => {
				const o = { a: 1 };
				key.store(outer, o);
				key.get(outer).a = 2;
				const inner = await full((w) => {
					key.get(w).a = 3;
					return key.get(w).a;
				});
				return { inner, outer: key.get(outer).a, object: key.ownObject ? o.a : undefined };
			});
			expect(got).toEqual({ inner: 3, outer: 2, object: key.ownObject ? 2 : undefined });
		});

		it.each(Object.keys(WRITES))("an inner run's write %s stays in the inner run", async (through) => {
			await boot();
			const got = await full(async (outer) => {
				const o = { a: 1 };
				key.store(outer, o);
				const inner = await full(async (w) => {
					await WRITES[through](w, key);
					return key.get(w).a;
				});
				return [inner, key.get(outer).a, o.a];
			});
			expect(got).toEqual([3, 1, 1]);
		});
	});

	it("an object that is not on the api, handed to a leaf by the inner run, shows its change everywhere", async () => {
		await boot();
		const got = await full(async (outer) => {
			const plainObject = { a: 1 };
			const inner = await full(async (w) => {
				await w.user.change(plainObject, 3);
				return w.user.read(plainObject);
			});
			return [inner, await outer.user.read(plainObject), plainObject.a];
		});
		expect(got).toEqual([3, 3, 3]);
	});

	it("the app's object, handed to a leaf in the outer run and then in the inner run, shows the leaf's write everywhere", async () => {
		await boot();
		const app = { a: 1 };
		const got = await full(async (outer) => {
			await outer.user.read(app);
			const inner = await full(async (w) => {
				await w.user.change(app, 7);
				return w.user.read(app);
			});
			return [inner, await outer.user.read(app), app.a];
		});
		expect(got).toEqual([7, 7, 7]);
	});
});
