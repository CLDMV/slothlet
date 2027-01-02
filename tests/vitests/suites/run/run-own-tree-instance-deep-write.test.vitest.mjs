/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-own-tree-instance-deep-write.test.vitest.mjs
 *	@Date: 2026-12-23T21:37:48-08:00 (1798090668)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-24T01:28:47-08:00 (1798104527)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview In a run with a tree of its own, a change made below a member of a class instance, or of an object the
 * host wrote, is read back in the run and leaves the module's object as it was: the run answers what the same code
 * answers on a plain object (CONTEXT-PROPAGATION.md, "What a run's snapshot covers, and what it doesn't"), a method of
 * the instance reads the run's change, a run opened in the run starts from it, and a deny rule below the member holds.
 *
 * Fixture: `api_tests/api_test_2393_instance_deep_write`. The instance is added at a member the host wrote (`held`, the
 * mount) or at a fresh path.
 */
import path from "node:path";
import v8 from "node:v8";
import vm from "node:vm";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { resolveWrapper } from "#handlers/unified-wrapper";

const ROOT = path.join(process.cwd(), "api_tests", "api_test_2393_instance_deep_write");
const BASE = path.join(ROOT, "api");
const OTHER = path.join(ROOT, "other");
const MODULE = path.join(ROOT, "module");

/** The instance's own member that is a class instance too. */
class Inner {
	n = 1;
}

/** A module's service: data members, and methods that read them. */
class Svc {
	count = 1;
	o = { b: 1, d: { e: 1 } };
	list = [1];
	inner = new Inner();
	sum() {
		return this.o.b;
	}
	deep() {
		return this.inner.n;
	}
}

v8.setFlagsFromString("--expose-gc");
const gc = vm.runInNewContext("gc");

/**
 * Collect garbage, after the jobs that may still hold something have ended.
 * @returns {Promise<void>} Resolves once collected.
 */
async function collect() {
	for (let i = 0; i < 3; i++) {
		await new Promise((done) => setImmediate(done));
		gc();
	}
}

const CONFIGS = [];
for (const mode of ["eager", "lazy"])
	for (const runtime of ["async", "live"]) for (const isolation of ["full", "partial"]) CONFIGS.push({ mode, runtime, isolation });
const SITE_CONFIGS = [];
for (const cfg of CONFIGS) for (const site of ["mount", "fresh"]) SITE_CONFIGS.push({ ...cfg, site });
const FULL_SITE_CONFIGS = SITE_CONFIGS.filter((cfg) => cfg.isolation === "full");

let api;

afterEach(async () => {
	await api?.slothlet.shutdown();
	api = null;
});

/**
 * Build an instance.
 * @param {object} cfg - The row's configuration.
 * @param {object} [permissions] - The permission settings.
 * @returns {Promise<void>} Resolves once `api.tree.first` has loaded.
 */
async function make(cfg, permissions) {
	api = await slothlet({
		base: BASE,
		mode: cfg.mode,
		runtime: cfg.runtime,
		silent: true,
		scope: { isolation: cfg.isolation },
		...(permissions ? { permissions } : {}),
		api: { collision: { mode: { initial: "merge", api: "merge-replace" } } }
	});
	await api.tree.first;
}

/**
 * Build an instance and add a service to it.
 * @param {object} cfg - The row's configuration, with `site`.
 * @param {object} [permissions] - The permission settings.
 * @param {object} [svc] - The service added.
 * @returns {Promise<{svc: object, place: string}>} The module's instance and its mount's name below `tree.first`.
 */
async function mounted(cfg, permissions, svc = new Svc()) {
	await make(cfg, permissions);
	const place = cfg.site === "mount" ? "held" : "fresh";
	if (cfg.site === "mount") api.tree.first.held = { x: 1 };
	await api.slothlet.api.add(`tree.first.${place}`, { default: () => 1, s: svc }, { id: "N" });
	return { svc, place };
}

/**
 * Expect the module's instance to be as it was built.
 * @param {Svc} svc - The instance.
 * @returns {void}
 */
function untouched(svc) {
	expect(svc).toEqual(new Svc());
	expect([Object.isFrozen(svc.o), "b" in svc.o]).toEqual([false, true]);
}

/**
 * Act on the instance through the view of a run that has a tree of its own.
 * @param {object} cfg - The row's configuration, with `site`.
 * @param {function(object): *} act - Acts on the instance as the run's view gives it.
 * @returns {Promise<*>} What `act` answered, once the module's instance is seen to be as it was.
 */
async function inOwnTree(cfg, act) {
	const { svc, place } = await mounted(cfg);
	let out;
	await api.slothlet.context.run.self({}, async (view) => {
		await view.slothlet.api.add("runOwn", OTHER);
		out = act(view.tree.first[place].s);
	});
	untouched(svc);
	return out;
}

describe("a change below a member of a class instance, in a run with a tree of its own", () => {
	it.each(SITE_CONFIGS)("$mode/$runtime/$isolation/$site: row 1, a write is read back, and again", async (cfg) => {
		const seen = await inOwnTree(cfg, (s) => {
			s.o.b = 5;
			return [s.o.b, s.o.b];
		});
		expect(seen).toEqual([5, 5]);
	});

	it.each(SITE_CONFIGS)("$mode/$runtime/$isolation/$site: row 2, a write two objects down is read back", async (cfg) => {
		const seen = await inOwnTree(cfg, (s) => {
			s.o.d.e = 5;
			return [s.o.d.e, s.o.d.e];
		});
		expect(seen).toEqual([5, 5]);
	});

	it.each(SITE_CONFIGS)("$mode/$runtime/$isolation/$site: row 3, a push to an array is read back", async (cfg) => {
		const seen = await inOwnTree(cfg, (s) => {
			s.list.push(2);
			return [s.list.length, s.list[0], s.list[1]];
		});
		expect(seen).toEqual([2, 1, 2]);
	});

	it.each(SITE_CONFIGS)("$mode/$runtime/$isolation/$site: row 4, a delete is read back", async (cfg) => {
		const seen = await inOwnTree(cfg, (s) => {
			delete s.o.b;
			return ["b" in s.o, s.o.b];
		});
		expect(seen).toEqual([false, undefined]);
	});

	it.each(SITE_CONFIGS)("$mode/$runtime/$isolation/$site: row 5, a frozen object is frozen in the run", async (cfg) => {
		const seen = await inOwnTree(cfg, (s) => {
			Object.freeze(s.o);
			return Object.isFrozen(s.o);
		});
		expect(seen).toBe(true);
	});

	it.each(SITE_CONFIGS)("$mode/$runtime/$isolation/$site: row 6, a method reads a write below a member", async (cfg) => {
		const seen = await inOwnTree(cfg, (s) => {
			s.o.b = 5;
			return s.sum();
		});
		expect(seen).toBe(5);
	});

	it.each(SITE_CONFIGS)("$mode/$runtime/$isolation/$site: row 7, a method reads a write on an instance below", async (cfg) => {
		const seen = await inOwnTree(cfg, (s) => {
			s.inner.n = 5;
			return [s.inner.n, s.deep()];
		});
		expect(seen).toEqual([5, 5]);
	});

	it.each(SITE_CONFIGS)("$mode/$runtime/$isolation/$site: row 8, JSON holds the write before and after a read", async (cfg) => {
		const seen = await inOwnTree(cfg, (s) => {
			s.o.b = 5;
			const before = JSON.parse(JSON.stringify(s)).o.b;
			const read = s.o.b;
			return [before, read, JSON.parse(JSON.stringify(s)).o.b];
		});
		expect(seen).toEqual([5, 5, 5]);
	});

	// CONTEXT-PROPAGATION.md, "Nested runs": an inner run under full isolation starts from what its parent's view shows.
	it.each(FULL_SITE_CONFIGS)("$mode/$runtime/$isolation/$site: row 10, a run opened in the run reads the write", async (cfg) => {
		const { svc, place } = await mounted(cfg);
		let seen;
		await api.slothlet.context.run.self({}, async (view) => {
			await view.slothlet.api.add("runOwn", OTHER);
			view.tree.first[place].s.o.b = 5;
			await api.slothlet.context.run.self({}, async (inner) => {
				seen = inner.tree.first[place].s.o.b;
			});
		});
		untouched(svc);
		expect(seen).toBe(5);
	});

	// At the mount, an inner run's own add replays the member the host wrote, which is not covered here.
	it.each(FULL_SITE_CONFIGS.filter((cfg) => cfg.site === "fresh"))(
		"$mode/$runtime/$isolation/$site: row 10, a run in the run with a tree of its own reads the write",
		async (cfg) => {
			const { svc, place } = await mounted(cfg);
			let seen;
			await api.slothlet.context.run.self({}, async (view) => {
				await view.slothlet.api.add("runOwn", OTHER);
				view.tree.first[place].s.o.b = 5;
				await api.slothlet.context.run.self({}, async (inner) => {
					await inner.slothlet.api.add("innerOwn", OTHER);
					seen = inner.tree.first[place].s.o.b;
				});
			});
			untouched(svc);
			expect(seen).toBe(5);
		}
	);

	// The same section: a change made through the inner view stays in the inner run.
	it.each(FULL_SITE_CONFIGS)("$mode/$runtime/$isolation/$site: row 11, an inner run's write stays in it", async (cfg) => {
		const { svc, place } = await mounted(cfg);
		let seen;
		await api.slothlet.context.run.self({}, async (view) => {
			await view.slothlet.api.add("runOwn", OTHER);
			view.tree.first[place].s.o.b = 5;
			await api.slothlet.context.run.self({}, async (inner) => {
				inner.tree.first[place].s.o.b = 9;
			});
			seen = view.tree.first[place].s.o.b;
		});
		untouched(svc);
		expect(seen).toBe(5);
	});

	// CONTEXT-PROPAGATION.md, "Full Isolation": once the run has a tree of its own, what it kept is written into that tree.
	it.each(FULL_SITE_CONFIGS)("$mode/$runtime/$isolation/$site: row 12, a write made before the tree is read after", async (cfg) => {
		const { svc, place } = await mounted(cfg);
		let seen;
		await api.slothlet.context.run.self({}, async (view) => {
			view.tree.first[place].s.o.b = 5;
			await view.slothlet.api.add("runOwn", OTHER);
			seen = view.tree.first[place].s.o.b;
		});
		untouched(svc);
		expect(seen).toBe(5);
	});

	it.each(FULL_SITE_CONFIGS)("$mode/$runtime/$isolation/$site: a write on an instance below, made before the tree", async (cfg) => {
		const { svc, place } = await mounted(cfg);
		let seen;
		await api.slothlet.context.run.self({}, async (view) => {
			view.tree.first[place].s.inner.n = 5;
			await view.slothlet.api.add("runOwn", OTHER);
			const s = view.tree.first[place].s;
			seen = [s.inner.n, s.deep(), JSON.parse(JSON.stringify(s)).inner.n];
		});
		untouched(svc);
		expect(seen).toEqual([5, 5, 5]);
	});

	// The same section: each caller is answered as the read gate answers it, a value the run wrote included.
	it.each(SITE_CONFIGS.flatMap((cfg) => ["allow", "deny"].map((effect) => ({ ...cfg, effect }))))(
		"$mode/$runtime/$isolation/$site: row 13, a $effect rule holds for a module after the view wrote",
		async ({ effect, ...cfg }) => {
			const place = cfg.site === "mount" ? "held" : "fresh";
			const rules = [{ caller: "reader.**", target: "tree.first.**:write", effect: "allow" }];
			for (const target of [`tree.first.${place}.s.o.**`, `tree.first.${place}.s.o.**:write`])
				rules.push({ caller: "reader.**", target, effect });
			const { svc } = await mounted(cfg, { policy: "allow", rules });
			const seen = [];
			await api.slothlet.context.run.self({}, async (view) => {
				await view.slothlet.api.add("runOwn", OTHER);
				view.tree.first[place].s.o.b = 5;
				seen.push(await view.reader.go(place));
				seen.push(await view.reader.go(place, 9));
				seen.push(view.tree.first[place].s.o.b);
			});
			untouched(svc);
			expect(seen).toEqual(effect === "deny" ? ["DENIED", "DENIED", 5] : ["5", "9", 9]);
		}
	);

	it.each(SITE_CONFIGS)("$mode/$runtime/$isolation/$site: row 14, a view of the instance read before the tree", async (cfg) => {
		const { svc, place } = await mounted(cfg);
		let seen;
		await api.slothlet.context.run.self({}, async (view) => {
			const s = view.tree.first[place].s;
			await view.slothlet.api.add("runOwn", OTHER);
			s.o.b = 5;
			seen = [s.o.b, view.tree.first[place].s.sum()];
		});
		untouched(svc);
		expect(seen).toEqual([5, 5]);
	});

	it.each(SITE_CONFIGS)("$mode/$runtime/$isolation/$site: row 15, a write on a removed member brings nothing back", async (cfg) => {
		const seen = await inOwnTree(cfg, (s) => {
			const o = s.o;
			delete s.o;
			o.b = 2;
			return ["o" in s, o.b];
		});
		expect(seen).toEqual([false, 2]);
	});
});

describe("a collection between the changes a run makes below a member of a class instance", () => {
	it.each(SITE_CONFIGS)("$mode/$runtime/$isolation/$site: between two writes, and before the read", async (cfg) => {
		const { svc, place } = await mounted(cfg);
		let seen;
		await api.slothlet.context.run.self({}, async (view) => {
			await view.slothlet.api.add("runOwn", OTHER);
			view.tree.first[place].s.o.b = 5;
			await collect();
			view.tree.first[place].s.o.d.e = 6;
			await collect();
			const s = view.tree.first[place].s;
			seen = [s.o.b, s.o.d.e, JSON.parse(JSON.stringify(s)).o.d.e];
		});
		untouched(svc);
		expect(seen).toEqual([5, 6, 6]);
	});

	it.each(SITE_CONFIGS)("$mode/$runtime/$isolation/$site: a write on a member kept across a read and a collection", async (cfg) => {
		const { svc, place } = await mounted(cfg);
		let seen;
		await api.slothlet.context.run.self({}, async (view) => {
			await view.slothlet.api.add("runOwn", OTHER);
			const s = view.tree.first[place].s;
			const d = s.o.d;
			void s.o;
			await collect();
			d.e = 5;
			seen = s.o.d.e;
		});
		untouched(svc);
		expect(seen).toBe(5);
	});

	it.each(SITE_CONFIGS)("$mode/$runtime/$isolation/$site: the same for a member a descriptor handed out", async (cfg) => {
		const { svc, place } = await mounted(cfg);
		let seen;
		await api.slothlet.context.run.self({}, async (view) => {
			await view.slothlet.api.add("runOwn", OTHER);
			const s = view.tree.first[place].s;
			const d = Object.getOwnPropertyDescriptor(s.o, "d").value;
			void s.o;
			await collect();
			d.e = 5;
			seen = s.o.d.e;
		});
		untouched(svc);
		expect(seen).toBe(5);
	});

	it.each(SITE_CONFIGS)("$mode/$runtime/$isolation/$site: the same in a module's code", async (cfg) => {
		const { svc, place } = await mounted(cfg);
		let seen;
		await api.slothlet.context.run.self({}, async (view) => {
			await view.slothlet.api.add("runOwn", OTHER);
			seen = await view.reader.keep(place, collect);
		});
		untouched(svc);
		expect(seen).toBe(5);
	});
});

/** A service whose member can't be assigned. */
class Fixed {
	constructor() {
		Object.defineProperty(this, "o", { value: { b: 1 }, writable: false, enumerable: true, configurable: true });
	}
}

/**
 * Change a member below, assign the member above it, and report both.
 * @param {object} s - The service.
 * @returns {Array<*>} The assignment's error name or "assigned", and the member below afterwards.
 */
function changeThenAssign(s) {
	s.o.b = 5;
	let outcome = "assigned";
	try {
		s.o = { b: 9 };
	} catch (error) {
		outcome = error.name;
	}
	return [outcome, s.o.b];
}

/** A service whose member can't be deleted. */
class Unremovable {
	constructor() {
		Object.defineProperty(this, "o", { value: { b: 1 }, writable: true, enumerable: true, configurable: false });
	}
}

/**
 * Change a member below, then report whether the member above it takes a write and whether it can be deleted.
 * @param {object} s - The service.
 * @returns {Array<boolean>} The description's `writable`, and what deleting the member answers.
 */
function changeThenDescribe(s) {
	s.o.b = 5;
	return [Object.getOwnPropertyDescriptor(s, "o").writable, Reflect.deleteProperty(s, "o")];
}

/** Services whose member above a change takes an assignment or refuses it. */
const ABOVE = {
	"a writable member": () => new Svc(),
	"a member that is not writable": () => new Fixed(),
	"a member that is not configurable": () => new Unremovable()
};

describe("an assignment to the member above a change, in a run with a tree of its own", () => {
	it.each(SITE_CONFIGS.flatMap((cfg) => Object.keys(ABOVE).map((above) => ({ ...cfg, above }))))(
		"$mode/$runtime/$isolation/$site: $above answers as in plain JavaScript",
		async ({ above, ...cfg }) => {
			const { svc, place } = await mounted(cfg, undefined, ABOVE[above]());
			let seen;
			await api.slothlet.context.run.self({}, async (view) => {
				await view.slothlet.api.add("runOwn", OTHER);
				seen = changeThenAssign(view.tree.first[place].s);
			});
			expect(svc.o.b).toBe(1);
			expect(seen).toEqual(changeThenAssign(ABOVE[above]()));
		}
	);
});

describe("the member above a change, in a run with a tree of its own", () => {
	it.each(SITE_CONFIGS.flatMap((cfg) => Object.keys(ABOVE).map((above) => ({ ...cfg, above }))))(
		"$mode/$runtime/$isolation/$site: $above is described and deleted as in plain JavaScript",
		async ({ above, ...cfg }) => {
			const { svc, place } = await mounted(cfg, undefined, ABOVE[above]());
			let seen;
			await api.slothlet.context.run.self({}, async (view) => {
				await view.slothlet.api.add("runOwn", OTHER);
				seen = changeThenDescribe(view.tree.first[place].s);
			});
			expect(svc.o.b).toBe(1);
			expect(seen).toEqual(changeThenDescribe(ABOVE[above]()));
		}
	);
});

/** The ways a run that has a tree of its own ends; each gets the instance's api and what the run does with its view. */
const ENDS = {
	returns: (instance, act) => instance.slothlet.context.run.self({}, act),
	throws: (instance, act) =>
		expect(
			instance.slothlet.context.run.self({}, (view) =>
				act(view).then(() => {
					throw new Error("thrown");
				})
			)
		).rejects.toThrow("thrown"),
	"a rejected promise": (instance, act) =>
		expect(
			instance.slothlet.context.run.self({}, async (view) => {
				await act(view);
				return Promise.reject(new Error("rejected"));
			})
		).rejects.toThrow("rejected"),
	nested: (instance, act) => instance.slothlet.context.run.self({}, () => instance.slothlet.context.run.self({}, act)),
	scope: (instance, act) => instance.slothlet.context.scope({ context: {}, self: true, fn: act })
};

describe("what a run's tree noted is dropped with the tree", () => {
	it.each(CONFIGS.flatMap((cfg) => Object.keys(ENDS).map((end) => ({ ...cfg, end }))))(
		"$mode/$runtime/$isolation: a run that ends as $end",
		async ({ end, ...cfg }) => {
			const { place } = await mounted({ ...cfg, site: "fresh" });
			const instance = resolveWrapper(api.tree.first).____slothlet;
			let during;
			await ENDS[end](api, async (view) => {
				await view.slothlet.api.add(`runOwn`, OTHER);
				view.tree.first[place].s.o.b = 5;
				during = instance._runParentTreeCount();
			});
			await collect();
			expect([during > 0, instance._runParentTreeCount()]).toEqual([true, 0]);
		}
	);

	// A node the instance keeps after the run keeps none of what the run held below it.
	it.each(FULL_SITE_CONFIGS)("$mode/$runtime/$isolation/$site: what was held for a change below goes with the tree", async (cfg) => {
		const { place } = await mounted(cfg);
		const instance = resolveWrapper(api.tree.first).____slothlet;
		const noted = [];
		const note = instance._noteRunHeld;
		instance._noteRunHeld = (parent, key, value) => (noted.push({ parent, key }), note.call(instance, parent, key, value));
		const held = () => noted.filter(({ parent, key }) => Object.hasOwn(parent, key)).length;
		let during;
		await api.slothlet.context.run.self({}, async (view) => {
			await view.slothlet.api.add("runOwn", OTHER);
			view.tree.first[place].s.o.d.e = 5;
			during = held();
		});
		await collect();
		expect([during > 0, held()]).toEqual([true, 0]);
	});

	// The async runtime only: what this row is about is what the tree noted.
	it.each(CONFIGS.filter((cfg) => cfg.runtime === "async"))("$mode/$runtime/$isolation: a shutdown while a run is open", async (cfg) => {
		const { place } = await mounted({ ...cfg, site: "fresh" });
		const instance = resolveWrapper(api.tree.first).____slothlet;
		let started;
		const open = new Promise((done) => (started = done));
		let finish;
		const held = new Promise((done) => (finish = done));
		const running = api.slothlet.context.run.self({}, async (view) => {
			await view.slothlet.api.add("runOwn", OTHER);
			view.tree.first[place].s.o.b = 5;
			started();
			await held;
		});
		await open;
		expect(instance._runParentTreeCount()).toBeGreaterThan(0);
		await api.slothlet.shutdown();
		api = null;
		finish();
		await running;
		expect(instance._runParentTreeCount()).toBe(0);
	});

	// CONTEXT-PROPAGATION.md, "After the run": "A view of a run that got a tree of its own (or borrowed a top key) answers
	// the path as the host reads it now: the run's own copy is torn down with the run." The host reads the module's value.
	it.each(FULL_SITE_CONFIGS)("$mode/$runtime/$isolation/$site: a node kept past its run reads as the host does", async (cfg) => {
		const { svc, place } = await mounted(cfg);
		let kept;
		let raw;
		await api.slothlet.context.run.self({}, async (view) => {
			await view.slothlet.api.add("runOwn", OTHER);
			view.tree.first[place].s.o.b = 5;
			kept = view.tree.first[place].s;
			raw = Object.getOwnPropertyDescriptor(kept, "o").value;
		});
		await collect();
		expect([kept.o.b, raw.b, api.tree.first[place].s.o.b]).toEqual([1, 1, 1]);
		untouched(svc);
	});
});

/** An instance held inside another. */
class Plain {
	n = 1;
}

/** The same with a `toJSON` of its own. */
class OwnJson {
	n = 1;
	toJSON() {
		return { n: this.n };
	}
}

/** An instance that holds another. */
class Holder {
	constructor(inner) {
		this.inner = inner;
	}
}

const HELD_CONFIGS = SITE_CONFIGS.flatMap((cfg) =>
	[1, 2].flatMap((levels) => [Plain, OwnJson].map((Type) => ({ ...cfg, levels, type: Type.name, Type })))
);

/**
 * The instance `levels` members below another.
 * @param {object} holder - The outer instance, or the run's view of it.
 * @param {number} levels - How many members down.
 * @returns {object} The inner one.
 */
function below(holder, levels) {
	return levels === 1 ? holder.inner : holder.inner.inner;
}

describe("an instance held inside another instance, in a run with a tree of its own", () => {
	it.each(HELD_CONFIGS)(
		"$mode/$runtime/$isolation/$site/$type, $levels down: JSON of the outer one shows the run's write",
		async ({ levels, Type, ...cfg }) => {
			await make(cfg);
			const place = cfg.site === "mount" ? "held" : "fresh";
			if (cfg.site === "mount") api.tree.first.held = { x: 1 };
			const outer = new Holder(levels === 1 ? new Type() : new Holder(new Type()));
			await api.slothlet.api.add(`tree.first.${place}`, { default: () => 1, s: outer }, { id: "N" });
			let seen;
			await api.slothlet.context.run.self({}, async (view) => {
				await view.slothlet.api.add("runOwn", OTHER);
				const s = view.tree.first[place].s;
				below(s, levels).n = 5;
				seen = below(JSON.parse(JSON.stringify(s)), levels).n;
			});
			expect(below(outer, levels).n).toBe(1);
			expect(seen).toBe(5);
		}
	);
});

describe("a change below a member of an object the host wrote, in a run with a tree of its own", () => {
	it.each(CONFIGS)("$mode/$runtime/$isolation: row 19, a push to an array is read back", async (cfg) => {
		await make(cfg);
		const plain = { arr: [1] };
		api.tree.first.plain = plain;
		let seen;
		await api.slothlet.context.run.self({}, async (view) => {
			await view.slothlet.api.add("runOwn", OTHER);
			view.tree.first.plain.arr.push(2);
			const arr = view.tree.first.plain.arr;
			seen = [arr.length, arr[0], arr[1]];
		});
		expect(plain).toEqual({ arr: [1] });
		expect(api.tree.first.plain.arr.length).toBe(1);
		expect(seen).toEqual([2, 1, 2]);
	});
});

/** What each written member reads, directly and in JSON. */
const MEMBERS = {
	n: { read: (inst) => inst.n, write: (inst) => (inst.n = 9), written: 9 },
	o: { read: (inst) => inst.o.a, write: (inst) => (inst.o.a = 9), written: 9 },
	list: { read: (inst) => [...inst.list], write: (inst) => inst.list.push(9), written: [1, 9] }
};

/**
 * Build an instance and add the file whose class instance is written to.
 * @param {object} cfg - The row's configuration.
 * @param {object} [permissions] - The permission settings.
 * @returns {Promise<void>} Resolves once mounted.
 */
async function mountedFile(cfg, permissions) {
	await make(cfg, permissions);
	await api.slothlet.api.add("tree.first.fr", MODULE, { id: "M" });
	await api.tree.first.fr;
}

/**
 * The instance, as a view or the host reaches it.
 * @param {object} root - The view, or the host's api.
 * @returns {Promise<object>} The instance.
 */
async function fileInstance(root) {
	await root.tree.first.fr;
	return await root.tree.first.fr.inst;
}

/**
 * Write, reload the module, and read the member directly and out of the instance's JSON.
 * @param {object} view - The run's view.
 * @param {object} row - The row: `member`, `by` ("path" or "id"), `writer` ("host" or "module").
 * @returns {Promise<Array<*>>} The member read, and as the JSON has it.
 */
async function writeAndReload(view, { member, by = "id", writer = "host" }) {
	const { read, write } = MEMBERS[member];
	if (writer === "module") await view.reader.write(member);
	else write(await fileInstance(view));
	await view.slothlet.api.reload(by === "id" ? "M" : "tree.first.fr");
	const inst = await fileInstance(view);
	return [read(inst), read(JSON.parse(JSON.stringify(inst)))];
}

const RELOAD_ROWS = [];
for (const mode of ["eager", "lazy"])
	for (const runtime of ["async", "live"])
		for (const by of ["path", "id"])
			for (const writer of ["host", "module"])
				for (const member of ["n", "o"]) RELOAD_ROWS.push({ mode, runtime, isolation: "full", by, writer, member });

// RELOAD.md, "Runtime writes are kept in both modes".
describe("a write on a file module's class instance, kept across a reload a run makes", () => {
	it.each(RELOAD_ROWS)("$mode/$runtime, $writer writes $member, reload by $by", async (row) => {
		await mountedFile(row);
		let seen;
		await api.slothlet.context.run.self({}, async (view) => {
			seen = await writeAndReload(view, row);
		});
		expect(seen).toEqual([9, 9]);
	});

	const SHAPES = [];
	for (const mode of ["eager", "lazy"]) for (const member of ["n", "o", "list"]) SHAPES.push({ mode, runtime: "async", member });

	it.each(SHAPES)("$mode/$runtime, $member: a run with a tree of its own", async (row) => {
		await mountedFile({ ...row, isolation: "full" });
		let seen;
		await api.slothlet.context.run.self({}, async (view) => {
			await view.slothlet.api.add("runOwn", OTHER);
			seen = await writeAndReload(view, row);
		});
		expect(seen).toEqual([MEMBERS[row.member].written, MEMBERS[row.member].written]);
	});

	it.each(SHAPES)("$mode/$runtime, $member: a nested run", async (row) => {
		await mountedFile({ ...row, isolation: "full" });
		let seen;
		await api.slothlet.context.run.self({}, async () => {
			await api.slothlet.context.run.self({}, async (inner) => {
				seen = await writeAndReload(inner, row);
			});
		});
		expect(seen).toEqual([MEMBERS[row.member].written, MEMBERS[row.member].written]);
	});

	it.each(SHAPES)("$mode/$runtime, $member: a partial run", async (row) => {
		await mountedFile({ ...row, isolation: "partial" });
		let seen;
		await api.slothlet.context.run.self({}, async (view) => {
			seen = await writeAndReload(view, row);
		});
		expect(seen).toEqual([MEMBERS[row.member].written, MEMBERS[row.member].written]);
	});

	it.each(SHAPES.filter((row) => row.member === "list"))("$mode/$runtime, $member: a full run", async (row) => {
		await mountedFile({ ...row, isolation: "full" });
		let seen;
		await api.slothlet.context.run.self({}, async (view) => {
			seen = await writeAndReload(view, row);
		});
		expect(seen).toEqual([
			[1, 9],
			[1, 9]
		]);
	});

	// CONTEXT-PROPAGATION.md: what the host writes through `api` in a run is made in the run's copy too.
	it("lazy/async/partial: the host writes after the run has its own tree", async () => {
		await mountedFile({ mode: "lazy", runtime: "async", isolation: "partial" });
		let seen;
		await api.slothlet.context.run.self({}, async (view) => {
			await view.slothlet.api.add("runOwn", OTHER);
			(await fileInstance(api)).n = 9;
			await view.slothlet.api.reload("M");
			seen = JSON.parse(JSON.stringify(await fileInstance(view))).n;
		});
		expect(seen).toBe(9);
	});

	it.each(["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime, isolation: "full" }))))(
		"$mode/$runtime: a deny on the member written below stays after the reload",
		async (cfg) => {
			const rules = [
				{ caller: "reader.**", target: "tree.first.fr.inst.o", effect: "deny" },
				{ caller: "reader.**", target: "tree.first.fr.inst.o.**", effect: "deny" }
			];
			await mountedFile(cfg, { policy: "allow", rules });
			let before;
			let after;
			await api.slothlet.context.run.self({}, async (view) => {
				before = await view.reader.see();
				(await fileInstance(view)).o.a = 9;
				await view.slothlet.api.reload("M");
				after = await view.reader.see();
			});
			expect([before[0], after[0]]).toEqual(["DENIED", "DENIED"]);
			expect([before[1], after[1]].filter((json) => json.includes('"a"'))).toEqual([]);
		}
	);
});

// The same section: a write made through a member kept from before is read back, as on a plain object.
const KEPT = {
	"an object read before a write above it": {
		act: (s) => {
			const d = s.o.d;
			s.o.b = 4;
			d.e = 5;
			return [s.o.b, s.o.d.e, d.e, JSON.parse(JSON.stringify(s)).o];
		},
		plain: [4, 5, 5, { b: 4, d: { e: 5 } }]
	},
	"a second write through it": {
		act: (s) => {
			const d = s.o.d;
			s.o.b = 4;
			d.e = 5;
			d.e = 6;
			return [s.o.d.e, d.e, JSON.parse(JSON.stringify(s)).o];
		},
		plain: [6, 6, { b: 4, d: { e: 6 } }]
	},
	"two references": {
		act: (s) => {
			const a = s.o,
				c = s.o;
			a.b = 5;
			c.d.e = 6;
			return [s.o.b, s.o.d.e, JSON.parse(JSON.stringify(s)).o];
		},
		plain: [5, 6, { b: 5, d: { e: 6 } }]
	},
	"a delete through it": {
		act: (s) => {
			const a = s.o;
			s.o.b = 4;
			delete a.d;
			return ["d" in s.o, JSON.parse(JSON.stringify(s)).o];
		},
		plain: [false, { b: 4 }]
	},
	"a definition through it": {
		act: (s) => {
			const a = s.o;
			s.o.b = 4;
			Object.defineProperty(a, "z", { value: 9, writable: true, enumerable: true, configurable: true });
			return [s.o.z, s.o.b];
		},
		plain: [9, 4]
	},
	"a prototype set through it": {
		act: (s) => {
			const a = s.o;
			s.o.b = 4;
			Object.setPrototypeOf(a, { inh: 5 });
			return [s.o.inh, s.o.b];
		},
		plain: [5, 4]
	},
	"extensions prevented through it": {
		act: (s) => {
			const a = s.o;
			s.o.b = 4;
			Object.preventExtensions(a);
			return [Object.isExtensible(s.o), s.o.b];
		},
		plain: [false, 4]
	},
	"the member replaced since it was read": {
		act: (s) => {
			const d = s.o.d;
			s.o.d = { e: 9 };
			d.e = 5;
			return [s.o.d.e, d.e];
		},
		plain: [9, 5]
	}
};

/** Where the acting code runs: the run with the tree, a run in it, or one with a tree of its own too. */
const IN = {
	own: (view, place, act) => act(view.tree.first[place].s),
	nested: (view, place, act) => api.slothlet.context.run.self({}, (inner) => act(inner.tree.first[place].s)),
	"nested own": (view, place, act) =>
		api.slothlet.context.run.self({}, async (inner) => {
			await inner.slothlet.api.add("innerOwn", OTHER);
			return act(inner.tree.first[place].s);
		})
};
const KEPT_ROWS = [];
for (const cfg of SITE_CONFIGS)
	for (const name of Object.keys(KEPT))
		for (const where of cfg.isolation === "full" ? Object.keys(IN) : ["own"]) KEPT_ROWS.push({ ...cfg, name, where });

describe("a change through a member kept from before a write above it, in a run with a tree of its own", () => {
	it.each(KEPT_ROWS)("$mode/$runtime/$isolation/$site, $where: $name", async ({ name, where, ...cfg }) => {
		const { svc, place } = await mounted(cfg);
		let seen;
		await api.slothlet.context.run.self({}, async (view) => {
			await view.slothlet.api.add("runOwn", OTHER);
			seen = await IN[where](view, place, KEPT[name].act);
		});
		untouched(svc);
		expect(seen).toEqual(KEPT[name].plain);
	});
});

// RELOAD.md, "Runtime writes are kept in both modes": whoever asks for the reload.
describe("a reload a denied module asks for in a run", () => {
	it.each(["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime, isolation: "full" }))))(
		"$mode/$runtime: the run's write below a member it is denied is kept",
		async (cfg) => {
			const rules = [
				{ caller: "reader.**", target: "tree.first.fr.inst.o", effect: "deny" },
				{ caller: "reader.**", target: "tree.first.fr.inst.o.**", effect: "deny" }
			];
			await mountedFile(cfg, { policy: "allow", rules });
			let seen;
			await api.slothlet.context.run.self({}, async (view) => {
				(await fileInstance(view)).o.a = 9;
				await view.reader.reload();
				const inst = await fileInstance(view);
				seen = [inst.o.a, JSON.parse(JSON.stringify(inst)).o.a];
			});
			expect(seen).toEqual([9, 9]);
		}
	);
});

/** How each member of a host-added service is written and read. */
const HOST_ADDED = {
	count: { read: (s) => s.count, write: (s) => (s.count = 9) },
	"o.b": { read: (s) => s.o.b, write: (s) => (s.o.b = 9) }
};

describe("a write on a host-added class instance, in JSON after a reload a run makes", () => {
	const ROWS = [];
	for (const mode of ["eager", "lazy"])
		for (const runtime of ["async", "live"])
			for (const member of Object.keys(HOST_ADDED)) ROWS.push({ mode, runtime, isolation: "full", member });

	it.each(ROWS)("$mode/$runtime, $member: directly and in JSON, after one reload and two", async (cfg) => {
		const { read, write } = HOST_ADDED[cfg.member];
		const svc = new Svc();
		await make(cfg);
		await api.slothlet.api.add("tree.first.fr", { inst: svc }, { id: "M" });
		await api.tree.first.fr;
		const seen = [];
		await api.slothlet.context.run.self({}, async (view) => {
			write(await fileInstance(view));
			for (let reloads = 0; reloads < 2; reloads++) {
				await view.slothlet.api.reload("M");
				const inst = await fileInstance(view);
				seen.push(read(inst), read(JSON.parse(JSON.stringify(inst))));
			}
		});
		untouched(svc);
		expect(seen).toEqual([9, 9, 9, 9]);
	});
});
