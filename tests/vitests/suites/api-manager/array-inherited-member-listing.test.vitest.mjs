/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/api-manager/array-inherited-member-listing.test.vitest.mjs
 *	@Date: 2026-12-12T12:21:48-08:00 (1797106908)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T12:38:47-08:00 (1797107927)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Listing an Array subclass's keys never runs a getter its class holds and never lists an inherited
 * member as its own (#1395). The listing leaves out the node cached for a member the array inherits, decided by
 * descriptors alone; a member the array holds itself stays listed. Each shape is made twice by the same factory, one
 * for the api and a twin, and the listings and the getter runs of the api's are compared with the twin's.
 */

import path from "node:path";
import { mkdir, writeFile, rm } from "node:fs/promises";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

/**
 * One factory per shape; `tag` names the counter the getters count into.
 * @type {Record<string, function(string): *>}
 */
const make = {
	counting: (tag) => {
		class L extends Array {
			get tags() {
				globalThis.__listRuns[tag] = (globalThis.__listRuns[tag] ?? 0) + 1;
				return { t: 1 };
			}
		}
		return L.of(1, 2);
	},
	countingBase: (tag) => {
		class B extends Array {
			get tags() {
				globalThis.__listRuns[tag] = (globalThis.__listRuns[tag] ?? 0) + 1;
				return { t: 1 };
			}
		}
		class D extends B {}
		return D.of(1, 2);
	},
	throwing: () => {
		class L extends Array {
			get tags() {
				throw new Error("boom");
			}
		}
		return L.of(1, 2);
	},
	fresh: () => {
		class L extends Array {
			get tags() {
				return { t: Math.random() };
			}
		}
		return L.of(1, 2);
	},
	same: () => {
		const shared = { t: 1 };
		class L extends Array {
			get tags() {
				return shared;
			}
		}
		return L.of(1, 2);
	},
	method: () => {
		class L extends Array {
			size2() {
				return this.length;
			}
		}
		return L.of(1, 2);
	},
	data: () => {
		class L extends Array {}
		L.prototype.dobj = { x: 1 };
		return L.of(1, 2);
	},
	shadow: () => {
		class L extends Array {
			size2() {
				return this.length;
			}
		}
		const list = L.of(1, 2);
		list.size2 = function own() {
			return -1;
		};
		return list;
	}
};

/** What each shape reads once before the listings. */
const READ = {
	counting: "tags",
	countingBase: "tags",
	throwing: null,
	fresh: "tags",
	same: "tags",
	method: "size2",
	data: "dobj",
	shadow: "size2"
};

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime, name: `${mode} ${runtime}` })));

/**
 * Every kind of listing of a value. A print is left out: an array prints through its own hook (#1372).
 * @param {*} value - The array.
 * @returns {object} What each listing gave, or what it threw.
 */
function listings(value) {
	const run = (ask) => {
		try {
			return ask();
		} catch (error) {
			return { threw: error?.message };
		}
	};
	return {
		keys: run(() => Object.keys(value)),
		ownKeys: run(() => Reflect.ownKeys(value).map(String)),
		names: run(() => Object.getOwnPropertyNames(value)),
		forIn: run(() => {
			const seen = [];
			for (const key in value) seen.push(key);
			return seen;
		}),
		spread: run(() => Object.keys({ ...value })),
		entries: run(() => Object.entries(value).map(([key]) => key)),
		json: run(() => Object.keys(JSON.parse(JSON.stringify(value))))
	};
}

describe.each(CONFIGS)("listing an Array subclass (#1395) > $name", ({ mode, runtime }) => {
	let base;
	let api;

	beforeAll(async () => {
		globalThis.__listRuns = {};
		base = path.join("tmp", "array-inherited-member-listing", `${mode}-${runtime}-${process.pid}-${Date.now()}`);
		await mkdir(path.join(base, "v"), { recursive: true });
		for (const name of Object.keys(make)) {
			await writeFile(path.join(base, "v", `${name}.mjs`), `export default (${make[name].toString()})("node-${name}");\n`, "utf8");
		}
		api = await slothlet({ base, mode, runtime, silent: true });
		await api.v;
		for (const name of Object.keys(make)) await api.v[name];
	});

	afterAll(async () => {
		await api?.shutdown?.();
		delete globalThis.__listRuns;
		await rm(base, { recursive: true, force: true });
	});

	for (const name of Object.keys(make)) {
		it(`${name}: lists what its twin lists and runs a getter as often`, () => {
			const node = api.v[name];
			const twin = make[name](`twin-${name}`);
			if (READ[name] !== null) {
				void node[READ[name]];
				void twin[READ[name]];
			}
			expect(listings(node)).toEqual(listings(twin));
			expect(globalThis.__listRuns[`node-${name}`] ?? 0).toBe(globalThis.__listRuns[`twin-${name}`] ?? 0);
		});
	}
});
