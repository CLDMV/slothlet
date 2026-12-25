/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/core/prototype-builtin-value-in-a-run.test.vitest.mjs
 *	@Date: 2026-12-25T13:57:08-08:00 (1798235828)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T13:57:08-08:00 (1798235828)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A built-in data object at a function root's `prototype` works in a run, and a write to it stays there.
 * `Map.prototype.get.call(entries, "k")` answers as on the value (docs/BUILTINS.md), and what a run writes stays in the
 * run (docs/CONTEXT-PROPAGATION.md).
 * @module tests/vitests/suites/core/prototype-builtin-value-in-a-run
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "prototype-builtin-value-in-a-run");
const EXTRA = path.join(ROOT, "extra");
const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

class Counter {
	n = 1;
	m() {
		return "m" + this.n;
	}
}

/** What the host puts, what a read of it answers, and what it answers once a module has written. */
const KINDS = {
	Map: {
		make: () => new Map([["k", 1]]),
		read: (v) => [v.get("k"), Map.prototype.get.call(v, "k"), v.size],
		first: [1, 1, 1],
		second: [2, 2, 1]
	},
	Set: {
		make: () => new Set(["k"]),
		read: (v) => [v.has("k"), Set.prototype.has.call(v, "k"), v.size],
		first: [true, true, 1],
		second: [true, true, 2]
	},
	Date: {
		make: () => new Date(5),
		read: (v) => [v.getTime(), Date.prototype.getTime.call(v)],
		first: [5, 5],
		second: [9, 9]
	}
};
const INSTANCE = {
	make: () => new Counter(),
	read: (v) => [v.n, v.m()],
	first: [1, "m1"],
	second: [2, "m2"]
};

beforeAll(() => {
	mkdirSync(EXTRA, { recursive: true });
	writeFileSync(path.join(EXTRA, "leaf.mjs"), `export const leaf = () => 1;\n`);
	for (const runtime of ["async", "live"]) {
		mkdirSync(path.join(ROOT, runtime, "mod"), { recursive: true });
		writeFileSync(path.join(ROOT, runtime, "root.mjs"), `export default function root() { return "root"; }\n`);
		writeFileSync(
			path.join(ROOT, runtime, "mod", "ok.mjs"),
			`import { self } from "@cldmv/slothlet/runtime/${runtime}";
const R = (f) => { try { return f(); } catch (error) { return error?.code ?? error?.name + ": " + error?.message; } };
const use = (v) => {
	if (typeof v.getTime === "function") return [v.getTime(), Date.prototype.getTime.call(v)];
	if (typeof v.add === "function") return [v.has("k"), Set.prototype.has.call(v, "k"), v.size];
	if (typeof v.get === "function") return [v.get("k"), Map.prototype.get.call(v, "k"), v.size];
	return [v.n, v.m()];
};
export const read = () => R(() => use(self.prototype));
export const holder = () => ({ get now() { return R(() => use(self.prototype)); } });
export const box = { get now() { return R(() => use(self.prototype)); } };
export const write = () => R(() => {
	const v = self.prototype;
	if (typeof v.getTime === "function") v.setTime(9);
	else if (typeof v.add === "function") v.add("w");
	else if (typeof v.get === "function") v.set("k", 2);
	else v.n = 2;
	return "wrote";
});
`
		);
	}
});
afterAll(() => rmSync(ROOT, { recursive: true, force: true }));

/**
 * Where a row's calls are made. `early` runs in the run before it gets a tree of its own; `fn` gets what its module calls
 * go through: the run's own view, or the api.
 */
const OWN_TREES = {
	"a run with its own tree": (api, fn, early) =>
		api.slothlet.context.run({}, async () => {
			early?.();
			await api.slothlet.api.add("extra", EXTRA);
			return fn(api);
		}),
	"a run with its own tree, through its own view": (api, fn, early) =>
		api.slothlet.context.run.self({}, async (view) => {
			early?.();
			await api.slothlet.api.add("extra", EXTRA);
			return fn(view);
		})
};
const SHARED = {
	"a run": (api, fn) => api.slothlet.context.run({}, () => fn(api)),
	"a nested run": (api, fn) => api.slothlet.context.run({}, () => api.slothlet.context.run({}, () => fn(api))),
	"a run through its own view": (api, fn) => api.slothlet.context.run.self({}, (view) => fn(view))
};
const ALL = { ...SHARED, ...OWN_TREES };

/** The three ways a module reads: each gets the holder taken before the run, and what module calls go through. */
const WAYS = {
	"a module function": (target) => target.mod.ok.read(),
	"a holder kept from before the run": (_, holder) => holder.now,
	"a getter on an exported object": (target) => target.mod.ok.box.now
};

/**
 * One row: the host puts the value, a module reads it in the place, and with `write` writes it and reads it again.
 */
const row = async ({ mode, runtime }, kind, place, way, { when = "before the run", write = false } = {}) => {
	const api = await slothlet({ base: path.join(ROOT, runtime), mode, runtime, silent: true });
	try {
		const raw = kind.make();
		const put = () => {
			api.prototype = raw;
		};
		if (when === "before the run") put();
		const holder = await api.mod.ok.holder();
		await ALL[place](
			api,
			async (target) => {
				if (when === "after the run got its tree") put();
				expect(await WAYS[way](target, holder)).toEqual(kind.first);
				if (!write) return;
				expect(await target.mod.ok.write()).toBe("wrote");
				expect(await WAYS[way](target, holder)).toEqual(kind.second);
				expect(kind.read(raw)).toEqual(kind.first);
			},
			when === "in the run before it got its tree" ? put : undefined
		);
		expect(kind.read(raw)).toEqual(kind.first);
	} finally {
		await api.shutdown();
	}
};

const TIMES = ["before the run", "in the run before it got its tree", "after the run got its tree"];
const BUILTINS = Object.keys(KINDS);

describe.each(CONFIGS)("$mode $runtime", (config) => {
	describe.each(BUILTINS)("a %s at the root's prototype", (name) => {
		const kind = KINDS[name];
		describe.each(Object.keys(OWN_TREES))("in %s", (place) => {
			it.each(TIMES)("is read by a module function, the host putting it %s", async (when) => {
				await row(config, kind, place, "a module function", { when });
			});
			it.each(TIMES)("is read by a holder kept from before the run, the host putting it %s", async (when) => {
				await row(config, kind, place, "a holder kept from before the run", { when });
			});
			it.each([TIMES[0], TIMES[2]])("is read by a getter on an exported object, the host putting it %s", async (when) => {
				await row(config, kind, place, "a getter on an exported object", { when });
			});
		});
		describe.each(Object.keys(SHARED))("in %s", (place) => {
			it.each(Object.keys(WAYS))("is read by %s", async (way) => {
				await row(config, kind, place, way);
			});
		});
		describe.each(Object.keys(ALL))("written in %s", (place) => {
			it.each(Object.keys(WAYS))("keeps the write in the run, read by %s", async (way) => {
				await row(config, kind, place, way, { write: true });
			});
		});
	});
	describe.each(Object.keys(SHARED))("a class instance, in a run without a tree of its own (%s)", (place) => {
		it.each(["a module function", "a getter on an exported object"])("is read and written by %s", async (way) => {
			await row(config, INSTANCE, place, way, { write: true });
		});
	});
});
