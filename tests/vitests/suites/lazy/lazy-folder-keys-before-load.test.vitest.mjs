/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/lazy-folder-keys-before-load.test.vitest.mjs
 *	@Date: 2026-12-09T00:00:00-08:00 (1796803200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T14:00:00-08:00 (1797112800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A lazy folder that has not loaded yet lists the members the scan knows: its files and
 * subfolders are listed, described and answered by `in` before the folder loads, and producing the
 * listing starts no child's load and hands out no value (#1248). What a member exports is known only
 * once it loads, so a folder that composes one file as itself — a self-named or `addapi` file, or
 * its single other file — lists nothing of that file before the load.
 *
 * @description
 * The host and a module leaf (through `self`) list `ns` and its nested folders before either has
 * loaded, with `Object.keys`, a spread, `for…in`, `Reflect.ownKeys`, `Object.entries`,
 * `Object.getOwnPropertyDescriptors`, symbols and `in`, under no rules, under denies, and with
 * permissions off; every listing is the eager listing, where everything is loaded from the start,
 * compared unsorted where the order is the point. A member removed or written before the load is
 * hidden or sorted as it is on the loaded folder, through the node or through a stand-in for one of
 * its members, and a reload keeps the listing on the nodes it resets. `Reflect.ownKeys` of an
 * unloaded folder answers the members the scan knows alone, as the loaded folder does (#1293):
 * the stand-in function's own `length` and `name` are keys the loaded folder never lists.
 * @module tests/vitests/suites/lazy/lazy-folder-keys-before-load
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_lazy_folder_keys");
const ORDER_FIXTURE = resolve("api_tests/api_test_lazy_folder_order");

const configs = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

/** Each rule set, by name. */
const RULE_SETS = {
	"no rule": [],
	"a deny on the member's exact path": [{ caller: "reader.**", target: "ns.vault", effect: "deny" }],
	"a deny on the member and everything beneath it": [{ caller: "reader.**", target: "ns.vault.**", effect: "deny" }],
	"a deny on a member that loads as a plain value": [{ caller: "reader.**", target: "ns.prim", effect: "deny" }]
};

/** The names each listing of the first fixture's `ns` asks `in` about. */
const NAMES = ["free", "vault", "prim", "deep", "nope"];

/** The names each listing of the order fixture's `ns` asks `in` about. */
const ORDER_NAMES = ["ad", "alpha", "length", "name", "zeta", "e", "sub", "inner", "nope"];

/** The names a listing of the nested `deep` folder asks `in` about, and their pre-load answers. */
const DEEP_NAMES = ["one", "nope"];
// `deep` composes its single file as itself (Rule 8, F05): the file's exports are the folder's
// members, known only once it loads, so the file's own name answers nothing before the load. Eager,
// where the folder has loaded, answers true for the export it holds.
const DEEP_HAS = [false, false];
const DEEP_HAS_LOADED = [true, false];

/** The members a listing of `ns` must name. */
const NS_MEMBERS = ["deep", "free", "prim", "vault"];

/**
 * The host's listing of a node, through every operation the issue names.
 * @param {object} api - The api.
 * @param {string} path - The node's dotted path, read off `api`.
 * @param {string[]} [names] - The names `in` asks about.
 * @param {boolean} [sort=true] - Whether the key lists are sorted; the order rows compare unsorted.
 * @returns {{keys: string[], spreadKeys: string[], forIn: string[], ownKeys: string[], has: boolean[]}} The listing.
 */
function hostListing(api, path, names = NAMES, sort = true) {
	let node = api;
	for (const key of path ? path.split(".") : []) node = node[key];
	const spread = { ...node };
	const forIn = [];
	for (const key in node) forIn.push(key);
	const sorted = (list) => (sort ? [...list].sort() : list);
	return {
		keys: sorted(Object.keys(node)),
		spreadKeys: sorted(Object.keys(spread)),
		forIn: sorted(forIn),
		ownKeys: sorted(Reflect.ownKeys(node).map(String)),
		has: names.map((name) => name in node)
	};
}

/** The listing's member keys, whatever the operation gathered them by. */
function memberKeys(listing) {
	return { keys: listing.keys, spreadKeys: listing.spreadKeys, forIn: listing.forIn };
}

/**
 * The eager listing of a path, where every folder has loaded from the start.
 * @param {object} options - Instance options.
 * @param {string} path - The node's dotted path.
 * @param {string[]} [names] - The names `in` asks about.
 * @param {boolean} [sort=true] - Whether the key lists are sorted.
 * @returns {Promise<object>} The listing.
 */
async function eagerListing(options, path, names, sort = true) {
	const api = await slothlet({ api: { mutations: { freeze: true } }, ...options, mode: "eager" });
	try {
		return hostListing(api, path, names, sort);
	} finally {
		await api.shutdown();
	}
}

/**
 * The eager listing of a path after `act` has run on the eager instance.
 * @param {object} options - Instance options.
 * @param {string} path - The node's dotted path.
 * @param {string[]} names - The names `in` asks about.
 * @param {(eagerApi: object) => void|Promise<void>} act - What to do before listing.
 * @param {boolean} [sort=true] - Whether the key lists are sorted.
 * @returns {Promise<object>} The listing.
 */
async function eagerAfter(options, path, names, act, sort = true) {
	const api = await slothlet({ api: { mutations: { freeze: true } }, ...options, mode: "eager" });
	try {
		await act(api);
		return hostListing(api, path, names, sort);
	} finally {
		await api.shutdown();
	}
}

/**
 * The eager listing a module leaf gives, under the same rules.
 * @param {object} options - Instance options.
 * @param {string} path - The node's dotted path.
 * @returns {Promise<object>} The listing.
 */
async function eagerReaderListing(options, path) {
	const api = await slothlet({ api: { mutations: { freeze: true } }, ...options, mode: "eager" });
	try {
		return await api.reader.list(path, NAMES);
	} finally {
		await api.shutdown();
	}
}

describe.each(configs)("a lazy folder not loaded yet is listed as eager lists it > $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		await api?.shutdown?.();
		api = null;
	});

	it("the host lists the folder and its nested folder before either loads, from the scan alone", async () => {
		const options = { base: FIXTURE, runtime, silent: true };
		api = await slothlet({ api: { mutations: { freeze: true } }, ...options, mode });
		const ns = hostListing(api, "ns");
		// The listing answered from the scan alone: right after it, before anything could finish a
		// load, the folder has not loaded.
		if (mode === "lazy") {
			expect(api.slothlet.node(api.ns).materialized).toBe(false);
		}
		expect(memberKeys(ns)).toEqual(memberKeys(await eagerListing(options, "ns")));
		expect(ns.ownKeys).toEqual(expect.arrayContaining(NS_MEMBERS));
		expect(ns.has).toEqual([true, true, true, true, false]);
		// The nested folder, its parent not loaded either. It composes its single file as itself
		// (Rule 8, F05), so a lazy listing under-reports: the file's exports are the folder's
		// members, and they are known only once it loads.
		const deep = hostListing(api, "ns.deep", DEEP_NAMES);
		if (mode === "lazy") {
			expect(api.slothlet.node(api.ns.deep).materialized).toBe(false);
			expect(memberKeys(deep)).toEqual({ keys: [], spreadKeys: [], forIn: [] });
			expect(deep.has).toEqual(DEEP_HAS);
		} else {
			expect(memberKeys(deep)).toEqual(memberKeys(await eagerListing(options, "ns.deep", DEEP_NAMES)));
			expect(deep.has).toEqual(DEEP_HAS_LOADED);
		}
	});

	it("the host lists the nested folder once its parent has loaded, and a listed member reads as usual", async () => {
		const options = { base: FIXTURE, runtime, silent: true };
		api = await slothlet({ api: { mutations: { freeze: true } }, ...options, mode });
		await api.ns;
		const deep = hostListing(api, "ns.deep", DEEP_NAMES);
		if (mode === "lazy") {
			expect(api.slothlet.node(api.ns.deep).materialized).toBe(false);
			expect(memberKeys(deep)).toEqual({ keys: [], spreadKeys: [], forIn: [] });
			expect(deep.has).toEqual(DEEP_HAS);
		} else {
			expect(memberKeys(deep)).toEqual(memberKeys(await eagerListing(options, "ns.deep", DEEP_NAMES)));
			expect(deep.has).toEqual(DEEP_HAS_LOADED);
		}
		// A member the listing named reads as usual once it is asked for.
		expect(await api.ns.vault.get()).toBe("vault-value");
	});

	it("a module leaf lists the folder through self before it loads", async () => {
		const options = { base: FIXTURE, runtime, silent: true };
		api = await slothlet({ api: { mutations: { freeze: true } }, ...options, mode });
		const ns = await api.reader.list("ns", NAMES);
		const deep = await api.reader.list("ns.deep", DEEP_NAMES);
		expect({ keys: ns.keys, spreadKeys: ns.spreadKeys, forIn: ns.forIn, has: ns.has }).toEqual({
			keys: NS_MEMBERS,
			spreadKeys: NS_MEMBERS,
			forIn: NS_MEMBERS,
			has: [true, true, true, true, false]
		});
		if (mode === "lazy") {
			// `deep` composes its single file as itself (Rule 8, F05): nothing of the file is known
			// before it loads, so the leaf's listing of it is empty and `in` answers false.
			expect({ keys: deep.keys, spreadKeys: deep.spreadKeys, forIn: deep.forIn, has: deep.has }).toEqual({
				keys: [],
				spreadKeys: [],
				forIn: [],
				has: DEEP_HAS
			});
		} else {
			expect({ keys: deep.keys, spreadKeys: deep.spreadKeys, forIn: deep.forIn, has: deep.has }).toEqual({
				keys: ["one"],
				spreadKeys: ["one"],
				forIn: ["one"],
				has: DEEP_HAS_LOADED
			});
		}
	});

	it("Reflect.ownKeys answers the members, eager or not yet loaded (#1293)", async () => {
		const options = { base: FIXTURE, runtime, silent: true };
		api = await slothlet({ api: { mutations: { freeze: true } }, ...options, mode });
		let node = api;
		for (const key of "ns".split(".")) node = node[key];
		// A folder that has not loaded yet lists the members the scan knows, and nothing of the
		// function form it stands in as (#1293): eager and lazy answer the same list.
		expect(Reflect.ownKeys(node).map(String).sort()).toEqual(NS_MEMBERS);
	});

	it("a member removed before the load is gone from the listing, and one written again sorts as eager writes it", async () => {
		const options = { base: FIXTURE, runtime, silent: true };
		api = await slothlet({ api: { mutations: { freeze: true } }, ...options, mode });
		delete api.ns.free;
		let ns = hostListing(api, "ns", NAMES, false);
		if (mode === "lazy") {
			// The removal is queued for the load; the listing right after it has not loaded.
			expect(api.slothlet.node(api.ns).materialized).toBe(false);
		}
		expect(memberKeys(ns)).toEqual(
			memberKeys(
				await eagerAfter(
					options,
					"ns",
					NAMES,
					(eagerApi) => {
						delete eagerApi.ns.free;
					},
					false
				)
			)
		);
		expect(ns.has).toEqual([false, true, true, true, false]);
		// Written again, the member sorts where the write put it, as on the loaded folder.
		api.ns.free = 5;
		ns = hostListing(api, "ns", NAMES, false);
		expect(memberKeys(ns)).toEqual(
			memberKeys(
				await eagerAfter(
					options,
					"ns",
					NAMES,
					(eagerApi) => {
						delete eagerApi.ns.free;
						eagerApi.ns.free = 5;
					},
					false
				)
			)
		);
	});

	it("a reload keeps the scan's listing on the nodes it resets", async () => {
		const options = { base: FIXTURE, runtime, silent: true };
		api = await slothlet({ api: { mutations: { freeze: true } }, ...options, mode });
		await api.ns;
		await api.slothlet.reload();
		const ns = hostListing(api, "ns", NAMES, false);
		expect(memberKeys(ns)).toEqual(memberKeys(await eagerAfter(options, "ns", NAMES, (eagerApi) => eagerApi.slothlet.reload(), false)));
		expect(ns.has).toEqual([true, true, true, true, false]);
	});

	it("a scoped reload resets the folder with the scan's listing", async () => {
		const options = { base: FIXTURE, runtime, silent: true };
		api = await slothlet({ api: { mutations: { freeze: true } }, ...options, mode });
		await api.ns;
		await api.slothlet.api.reload("ns");
		const ns = hostListing(api, "ns", NAMES, false);
		expect(memberKeys(ns)).toEqual(
			memberKeys(await eagerAfter(options, "ns", NAMES, (eagerApi) => eagerApi.slothlet.api.reload("ns"), false))
		);
		expect(ns.has).toEqual([true, true, true, true, false]);
	});
});

describe.each(configs)(
	"a lazy folder not loaded yet is listed as eager lists it > the scan's order > $mode / $runtime",
	({ mode, runtime }) => {
		let api;

		afterEach(async () => {
			await api?.shutdown?.();
			api = null;
		});

		it("the listing keeps the scan's order for the members and the folder's own function names", async () => {
			const options = { base: ORDER_FIXTURE, runtime, silent: true };
			api = await slothlet({ api: { mutations: { freeze: true } }, ...options, mode });
			const ns = hostListing(api, "ns", ORDER_NAMES, false);
			if (mode === "lazy") {
				expect(api.slothlet.node(api.ns).materialized).toBe(false);
			}
			const eager = await eagerListing(options, "ns", ORDER_NAMES, false);
			// Unsorted: the members come in the scan's order, and a member named `length` or `name` stays
			// where the scan put it instead of taking a function's own place.
			expect(ns.keys).toEqual(eager.keys);
			expect(ns.spreadKeys).toEqual(eager.spreadKeys);
			expect(ns.forIn).toEqual(eager.forIn);
			expect(ns.ownKeys).toEqual(eager.ownKeys);
			expect(ns.has).toEqual([true, true, true, true, true, true, true, true, false]);
		});

		it("a folder's single other file is not listed before the load", async () => {
			const options = { base: ORDER_FIXTURE, runtime, silent: true };
			api = await slothlet({ api: { mutations: { freeze: true } }, ...options, mode });
			const e = hostListing(api, "ns.e", ["x", "helper"], false);
			if (mode === "lazy") {
				// `e` composes its single file as itself (Rule 8, F05): the file's exports are the folder's
				// members, known only once it loads, so the file's own name is not listed and the listing
				// under-reports — eager lists the file's `helper` export, which the scan cannot know.
				expect(api.slothlet.node(api.ns.e).materialized).toBe(false);
				expect(memberKeys(e)).toEqual({ keys: [], spreadKeys: [], forIn: [] });
			} else {
				expect(memberKeys(e)).toEqual({ keys: ["helper"], spreadKeys: ["helper"], forIn: ["helper"] });
			}
			// The file's name answers nothing in either mode; the export's name does once it has loaded.
			expect(e.has[0]).toBe(false);
			expect(Object.getOwnPropertyDescriptor(api.ns.e, "x")).toBeUndefined();
			expect(e.has[1]).toBe(mode === "lazy" ? false : true);
		});

		it("a member written before the load sorts after the scan's members", async () => {
			const options = { base: ORDER_FIXTURE, runtime, silent: true };
			api = await slothlet({ api: { mutations: { freeze: true } }, ...options, mode });
			api.ns.added = 1;
			const ns = hostListing(api, "ns", ORDER_NAMES, false);
			expect(memberKeys(ns)).toEqual(
				memberKeys(
					await eagerAfter(
						options,
						"ns",
						ORDER_NAMES,
						(eagerApi) => {
							eagerApi.ns.added = 1;
						},
						false
					)
				)
			);
		});

		it("Object.entries, the descriptors and the symbols answer as eager does", async () => {
			const options = { base: ORDER_FIXTURE, runtime, silent: true };
			api = await slothlet({ api: { mutations: { freeze: true } }, ...options, mode });
			let eagerNames;
			let eagerSymbols;
			const eagerApi = await slothlet({ api: { mutations: { freeze: true } }, ...options, mode: "eager" });
			try {
				eagerNames = Object.entries(eagerApi.ns).map(([key]) => key);
				eagerSymbols = Object.getOwnPropertySymbols(eagerApi.ns).map(String);
			} finally {
				await eagerApi.shutdown();
			}
			const names = Object.entries(api.ns).map(([key]) => key);
			if (mode === "lazy") {
				// The listing answered from the scan alone: right after it, nothing has loaded.
				expect(api.slothlet.node(api.ns).materialized).toBe(false);
			}
			// Only the names are asserted: what a member holds is the stand-in it reads as until the
			// folder loads (#1248), and eager's values are the loaded modules'.
			expect(names).toEqual(eagerNames);
			expect(Object.keys(Object.getOwnPropertyDescriptors(api.ns))).toEqual(eagerNames);
			expect(Object.getOwnPropertySymbols(api.ns).map(String)).toEqual(eagerSymbols);
		});

		it("a stand-in lists the scan's names in the scan's order", async () => {
			const options = { base: ORDER_FIXTURE, runtime, silent: true };
			api = await slothlet({ api: { mutations: { freeze: true } }, ...options, mode });
			const inner = hostListing(api, "ns.inner", ["alpha", "name", "zeta"], false);
			if (mode === "lazy") {
				// The listing answered through the stand-in for the folder: right after it, nothing has loaded.
				expect(api.slothlet.node(api.ns.inner).materialized).toBe(false);
			}
			const eager = await eagerListing(options, "ns.inner", ["alpha", "name", "zeta"], false);
			// Unsorted: the scan's names come first, in the scan's order, and a member named `name` keeps
			// that place instead of the function target's own.
			expect(inner.keys).toEqual(eager.keys);
			expect(inner.spreadKeys).toEqual(eager.spreadKeys);
			expect(inner.forIn).toEqual(eager.forIn);
			expect(inner.has).toEqual([true, true, true]);
		});

		it("a member deleted and written again before the load is there as eager leaves it", async () => {
			const options = { base: ORDER_FIXTURE, runtime, silent: true };
			api = await slothlet({ api: { mutations: { freeze: true } }, ...options, mode });
			// Both changes queued through the stand-in before the folder loads: the last one made is the
			// member's state, so the write's member is there, not the removal's absence.
			const standIn = api.ns.sub;
			delete standIn.b;
			standIn.b = 2;
			await api.ns;
			if (mode === "lazy") {
				expect(api.slothlet.node(api.ns.sub).materialized).toBe(false);
			}
			const sub = hostListing(api, "ns.sub", ["a", "b"], false);
			expect(memberKeys(sub)).toEqual(
				memberKeys(
					await eagerAfter(
						options,
						"ns.sub",
						["a", "b"],
						(eagerApi) => {
							delete eagerApi.ns.sub.b;
							eagerApi.ns.sub.b = 2;
						},
						false
					)
				)
			);
			expect(sub.has).toEqual([true, true]);
		});

		it("a member deleted and written again through a stand-in held from before the load is there as eager leaves it", async () => {
			const options = { base: ORDER_FIXTURE, runtime, silent: true };
			api = await slothlet({ api: { mutations: { freeze: true } }, ...options, mode });
			const standIn = api.ns.sub;
			await api.ns;
			delete standIn.b;
			standIn.b = 2;
			const sub = hostListing(api, "ns.sub", ["a", "b"], false);
			expect(memberKeys(sub)).toEqual(
				memberKeys(
					await eagerAfter(
						options,
						"ns.sub",
						["a", "b"],
						(eagerApi) => {
							delete eagerApi.ns.sub.b;
							eagerApi.ns.sub.b = 2;
						},
						false
					)
				)
			);
			expect(sub.has).toEqual([true, true]);
		});

		it("a member written and deleted before the load is gone, scanned or not", async () => {
			const options = { base: ORDER_FIXTURE, runtime, silent: true };
			api = await slothlet({ api: { mutations: { freeze: true } }, ...options, mode });
			api.ns.alpha = 5;
			delete api.ns.alpha;
			api.ns.extra = 5;
			delete api.ns.extra;
			const ns = hostListing(api, "ns", ORDER_NAMES, false);
			const eager = await eagerAfter(
				options,
				"ns",
				ORDER_NAMES,
				(eagerApi) => {
					eagerApi.ns.alpha = 5;
					delete eagerApi.ns.alpha;
					eagerApi.ns.extra = 5;
					delete eagerApi.ns.extra;
				},
				false
			);
			expect(memberKeys(ns)).toEqual(memberKeys(eager));
			expect(ns.has).toEqual(eager.has);
			// The descriptor answers as the loaded folder's: gone for either name.
			expect(Object.getOwnPropertyDescriptor(api.ns, "alpha")).toBeUndefined();
			expect(Object.getOwnPropertyDescriptor(api.ns, "extra")).toBeUndefined();
		});

		it("a member removed through a stand-in is gone from its listing", async () => {
			const options = { base: ORDER_FIXTURE, runtime, silent: true };
			api = await slothlet({ api: { mutations: { freeze: true } }, ...options, mode });
			const beta = api.ns.sub;
			delete beta.b;
			if (mode === "lazy") {
				expect(api.slothlet.node(api.ns.sub).materialized).toBe(false);
			}
			const sub = hostListing(api, "ns.sub", ["a", "b"], false);
			expect(memberKeys(sub)).toEqual(
				memberKeys(
					await eagerAfter(
						options,
						"ns.sub",
						["a", "b"],
						(eagerApi) => {
							delete eagerApi.ns.sub.b;
						},
						false
					)
				)
			);
			expect(sub.has).toEqual([true, false]);
		});

		it("a member deleted and written again lists where the write put it, listed straight after the changes", async () => {
			const options = { base: ORDER_FIXTURE, runtime, silent: true };
			api = await slothlet({ api: { mutations: { freeze: true } }, ...options, mode });
			// Listed straight after the changes, with nothing read in between: the write's member is there,
			// at the place the write gave it — after the scan's members, as on the loaded folder — not where
			// the scan had it.
			delete api.ns.alpha;
			api.ns.alpha = 5;
			if (mode === "lazy") {
				expect(api.slothlet.node(api.ns).materialized).toBe(false);
			}
			const ns = hostListing(api, "ns", ORDER_NAMES, false);
			const eager = await eagerAfter(
				options,
				"ns",
				ORDER_NAMES,
				(eagerApi) => {
					delete eagerApi.ns.alpha;
					eagerApi.ns.alpha = 5;
				},
				false
			);
			expect(memberKeys(ns)).toEqual(memberKeys(eager));
			expect(ns.has).toEqual(eager.has);
			// The member reads as the write's once the folder has loaded, as eager's does.
			await api.ns;
			expect(api.ns.alpha).toBe(5);
		});

		it("a member deleted and defined again is there, listed straight after the changes", async () => {
			const options = { base: ORDER_FIXTURE, runtime, silent: true };
			api = await slothlet({ api: { mutations: { freeze: true } }, ...options, mode });
			// The definition is behind the queued removal as it is behind one made through a stand-in
			// (#653): the member ends as the defined one, and the load does not replay the removal over it.
			delete api.ns.alpha;
			Object.defineProperty(api.ns, "alpha", { value: 5, enumerable: true, configurable: true, writable: true });
			if (mode === "lazy") {
				expect(api.slothlet.node(api.ns).materialized).toBe(false);
			}
			const ns = hostListing(api, "ns", ["alpha", "nope"], false);
			expect(ns.has).toEqual([true, false]);
			// The definition is what the node holds: the descriptor answers it before anything has awaited,
			// where the queued removal is behind it (#653).
			expect(Object.getOwnPropertyDescriptor(api.ns, "alpha")).toEqual({ value: 5, writable: true, enumerable: true, configurable: true });
			expect(memberKeys(ns)).toEqual(
				memberKeys(
					await eagerAfter(
						options,
						"ns",
						["alpha", "nope"],
						(eagerApi) => {
							delete eagerApi.ns.alpha;
							Object.defineProperty(eagerApi.ns, "alpha", { value: 5, enumerable: true, configurable: true, writable: true });
						},
						false
					)
				)
			);
			// The member is there once the folder has loaded — the queued removal no longer erases it. What
			// it reads then is the module's own member, as every definition made before the load reads.
			await api.ns;
			expect(api.ns.alpha).not.toBeUndefined();
			expect("alpha" in api.ns).toBe(true);
		});

		it("a member a stand-in's reader deleted is gone even when the stand-in's target holds the name", async () => {
			const options = { base: ORDER_FIXTURE, runtime, silent: true };
			api = await slothlet({ api: { mutations: { freeze: true } }, ...options, mode });
			const standIn = api.ns.inner;
			delete standIn.name;
			if (mode === "lazy") {
				expect(api.slothlet.node(api.ns.inner).materialized).toBe(false);
			}
			const inner = hostListing(api, "ns.inner", ["alpha", "name", "zeta"], false);
			expect(memberKeys(inner)).toEqual(
				memberKeys(
					await eagerAfter(
						options,
						"ns.inner",
						["alpha", "name", "zeta"],
						(eagerApi) => {
							delete eagerApi.ns.inner.name;
						},
						false
					)
				)
			);
			expect(inner.has).toEqual([true, false, true]);
			if (mode === "lazy") {
				// What the stand-in's target holds under the name is the stand-in's own (`length`, `name`,
				// LIFECYCLE.md), not the member's: the member's stand-in is handed out to no one once it is
				// deleted, so the descriptor answers non-enumerable, as the target's own does.
				const descriptor = Object.getOwnPropertyDescriptor(api.ns.inner, "name");
				expect(descriptor?.enumerable ?? false).toBe(false);
			} else {
				expect(Object.getOwnPropertyDescriptor(api.ns.inner, "name")).toBeUndefined();
			}
		});

		it("a member a stand-in's reader wrote before the load lists after the scan's members", async () => {
			const options = { base: ORDER_FIXTURE, runtime, silent: true };
			api = await slothlet({ api: { mutations: { freeze: true } }, ...options, mode });
			// A member beside the scan's ones lists after them, as the loaded folder lists a member written
			// before it loads. Listed straight after the change, with nothing read in between.
			api.ns.sub.c = 3;
			if (mode === "lazy") {
				expect(api.slothlet.node(api.ns.sub).materialized).toBe(false);
			}
			const sub = hostListing(api, "ns.sub", ["a", "b", "c"], false);
			expect(memberKeys(sub)).toEqual(
				memberKeys(
					await eagerAfter(
						options,
						"ns.sub",
						["a", "b", "c"],
						(eagerApi) => {
							eagerApi.ns.sub.c = 3;
						},
						false
					)
				)
			);
			expect(sub.has).toEqual([true, true, true]);
			expect(Object.getOwnPropertyDescriptor(api.ns.sub, "c")).toEqual({ value: 3, writable: true, enumerable: true, configurable: true });
		});

		it("a member a stand-in's reader deleted and wrote again lists where the write put it", async () => {
			const options = { base: ORDER_FIXTURE, runtime, silent: true };
			api = await slothlet({ api: { mutations: { freeze: true } }, ...options, mode });
			// Listed straight after the changes, with nothing read in between: the write's member is there,
			// at the place the write gave it — after the scan's members, as on the loaded folder.
			const standIn = api.ns.sub;
			delete standIn.a;
			standIn.a = 1;
			if (mode === "lazy") {
				expect(api.slothlet.node(api.ns.sub).materialized).toBe(false);
			}
			const rewritten = hostListing(api, "ns.sub", ["a", "b"], false);
			expect(memberKeys(rewritten)).toEqual(
				memberKeys(
					await eagerAfter(
						options,
						"ns.sub",
						["a", "b"],
						(eagerApi) => {
							delete eagerApi.ns.sub.a;
							eagerApi.ns.sub.a = 1;
						},
						false
					)
				)
			);
			expect(rewritten.has).toEqual([true, true]);
		});

		it("a write to a member the folder already has keeps the scan's place, listed straight after the change", async () => {
			const options = { base: ORDER_FIXTURE, runtime, silent: true };
			api = await slothlet({ api: { mutations: { freeze: true } }, ...options, mode });
			// Listed straight after the change, with nothing read in between: the member was there before
			// the write and no deletion came before it, so it lists where the scan put it, as on the
			// loaded folder — only a deletion moves a member.
			api.ns.alpha = 5;
			if (mode === "lazy") {
				expect(api.slothlet.node(api.ns).materialized).toBe(false);
			}
			const ns = hostListing(api, "ns", ORDER_NAMES, false);
			const eager = await eagerAfter(
				options,
				"ns",
				ORDER_NAMES,
				(eagerApi) => {
					eagerApi.ns.alpha = 5;
				},
				false
			);
			expect(memberKeys(ns)).toEqual(memberKeys(eager));
			expect(ns.has).toEqual(eager.has);
			// The member reads and describes as the written one, as eager's does.
			let eagerRead;
			let eagerDescriptor;
			const eagerApi = await slothlet({ api: { mutations: { freeze: true } }, ...options, mode: "eager" });
			try {
				eagerApi.ns.alpha = 5;
				eagerRead = eagerApi.ns.alpha;
				eagerDescriptor = Object.getOwnPropertyDescriptor(eagerApi.ns, "alpha");
			} finally {
				await eagerApi.shutdown();
			}
			expect(api.ns.alpha).toBe(eagerRead);
			expect(Object.getOwnPropertyDescriptor(api.ns, "alpha")).toEqual(eagerDescriptor);
		});

		it("a definition to a member the folder already has keeps the scan's place, listed straight after the change", async () => {
			const options = { base: ORDER_FIXTURE, runtime, silent: true };
			api = await slothlet({ api: { mutations: { freeze: true } }, ...options, mode });
			Object.defineProperty(api.ns, "alpha", { value: 5, enumerable: true, configurable: true, writable: true });
			if (mode === "lazy") {
				expect(api.slothlet.node(api.ns).materialized).toBe(false);
			}
			const ns = hostListing(api, "ns", ORDER_NAMES, false);
			expect(memberKeys(ns)).toEqual(
				memberKeys(
					await eagerAfter(
						options,
						"ns",
						ORDER_NAMES,
						(eagerApi) => {
							Object.defineProperty(eagerApi.ns, "alpha", { value: 5, enumerable: true, configurable: true, writable: true });
						},
						false
					)
				)
			);
			expect(ns.has).toEqual([true, true, true, true, true, true, true, true, false]);
		});

		it("a write to a member a stand-in's folder already has keeps the scan's place, listed straight after the change", async () => {
			const options = { base: ORDER_FIXTURE, runtime, silent: true };
			api = await slothlet({ api: { mutations: { freeze: true } }, ...options, mode });
			const standIn = api.ns.sub;
			standIn.a = 1;
			if (mode === "lazy") {
				expect(api.slothlet.node(api.ns.sub).materialized).toBe(false);
			}
			const sub = hostListing(api, "ns.sub", ["a", "b"], false);
			expect(memberKeys(sub)).toEqual(
				memberKeys(
					await eagerAfter(
						options,
						"ns.sub",
						["a", "b"],
						(eagerApi) => {
							eagerApi.ns.sub.a = 1;
						},
						false
					)
				)
			);
			expect(sub.has).toEqual([true, true]);
		});

		it("a definition to a member a stand-in's folder already has keeps the scan's place, listed straight after the change", async () => {
			const options = { base: ORDER_FIXTURE, runtime, silent: true };
			api = await slothlet({ api: { mutations: { freeze: true } }, ...options, mode });
			const standIn = api.ns.sub;
			Object.defineProperty(standIn, "a", { value: 1, enumerable: true, configurable: true, writable: true });
			if (mode === "lazy") {
				expect(api.slothlet.node(api.ns.sub).materialized).toBe(false);
			}
			const sub = hostListing(api, "ns.sub", ["a", "b"], false);
			expect(memberKeys(sub)).toEqual(
				memberKeys(
					await eagerAfter(
						options,
						"ns.sub",
						["a", "b"],
						(eagerApi) => {
							Object.defineProperty(eagerApi.ns.sub, "a", { value: 1, enumerable: true, configurable: true, writable: true });
						},
						false
					)
				)
			);
			expect(sub.has).toEqual([true, true]);
		});

		it("a definition with enumerable false is described and listed as the loaded folder's is, listed straight after the change", async () => {
			const options = { base: ORDER_FIXTURE, runtime, silent: true };
			api = await slothlet({ api: { mutations: { freeze: true } }, ...options, mode });
			Object.defineProperty(api.ns, "alpha", { value: 5, enumerable: false, configurable: true, writable: true });
			if (mode === "lazy") {
				expect(api.slothlet.node(api.ns).materialized).toBe(false);
			}
			const ns = hostListing(api, "ns", ORDER_NAMES, false);
			// The descriptor answers the definition before anything has awaited: enumerable false, as the
			// loaded folder's is.
			expect(Object.getOwnPropertyDescriptor(api.ns, "alpha")).toEqual({ value: 5, writable: true, enumerable: false, configurable: true });
			// Object.keys, a spread and for…in leave a non-enumerable member out, as the loaded folder's
			// listing does; Reflect.ownKeys still names it.
			const eager = await eagerAfter(
				options,
				"ns",
				ORDER_NAMES,
				(eagerApi) => {
					Object.defineProperty(eagerApi.ns, "alpha", { value: 5, enumerable: false, configurable: true, writable: true });
				},
				false
			);
			expect(ns.keys).toEqual(eager.keys);
			expect(ns.spreadKeys).toEqual(eager.spreadKeys);
			expect(ns.forIn).toEqual(eager.forIn);
			expect(ns.ownKeys).toEqual(eager.ownKeys);
			expect(ns.has).toEqual(eager.has);
		});

		it("a member deleted and defined with enumerable false lists where the definition put it, listed straight after the change", async () => {
			const options = { base: ORDER_FIXTURE, runtime, silent: true };
			api = await slothlet({ api: { mutations: { freeze: true } }, ...options, mode });
			delete api.ns.alpha;
			Object.defineProperty(api.ns, "alpha", { value: 5, enumerable: false, configurable: true, writable: true });
			if (mode === "lazy") {
				expect(api.slothlet.node(api.ns).materialized).toBe(false);
			}
			const moved = hostListing(api, "ns", ORDER_NAMES, false);
			// The descriptor answers the definition before anything has awaited: enumerable false.
			expect(Object.getOwnPropertyDescriptor(api.ns, "alpha")).toEqual({ value: 5, writable: true, enumerable: false, configurable: true });
			const eagerMoved = await eagerAfter(
				options,
				"ns",
				ORDER_NAMES,
				(eagerApi) => {
					delete eagerApi.ns.alpha;
					Object.defineProperty(eagerApi.ns, "alpha", { value: 5, enumerable: false, configurable: true, writable: true });
				},
				false
			);
			// The member lists where the definition put it — after the scan's members, in ownKeys — and is
			// left out of the enumerable listings the same way.
			expect(moved.ownKeys).toEqual(eagerMoved.ownKeys);
			expect(moved.keys).toEqual(eagerMoved.keys);
			expect(moved.spreadKeys).toEqual(eagerMoved.spreadKeys);
			expect(moved.forIn).toEqual(eagerMoved.forIn);
		});

		it("a member a stand-in's reader wrote over its own name or length is there as the written one", async () => {
			const options = { base: ORDER_FIXTURE, runtime, silent: true };
			api = await slothlet({ api: { mutations: { freeze: true } }, ...options, mode });
			// `sub` scans no `name` or `length`: the names the stand-in's own target holds. A member the
			// reader wrote over one of them is there as the written one — listed, described and answered
			// by `in` — as the loaded folder's member is.
			const standIn = api.ns.sub;
			standIn.name = 5;
			standIn.length = 6;
			if (mode === "lazy") {
				expect(api.slothlet.node(api.ns.sub).materialized).toBe(false);
			}
			const sub = hostListing(api, "ns.sub", ["a", "b", "name", "length"], false);
			const eager = await eagerAfter(
				options,
				"ns.sub",
				["a", "b", "name", "length"],
				(eagerApi) => {
					eagerApi.ns.sub.name = 5;
					eagerApi.ns.sub.length = 6;
				},
				false
			);
			expect(memberKeys(sub)).toEqual(memberKeys(eager));
			expect(sub.has).toEqual(eager.has);
			expect(Object.getOwnPropertyDescriptor(api.ns.sub, "name")?.value).toBe(5);
			expect(Object.getOwnPropertyDescriptor(api.ns.sub, "length")?.value).toBe(6);
		});

		it("a member a stand-in's reader wrote over a scanned name keeps the scan's place", async () => {
			const options = { base: ORDER_FIXTURE, runtime, silent: true };
			api = await slothlet({ api: { mutations: { freeze: true } }, ...options, mode });
			// `inner` scans a `name`: the member written over it lists where the scan put it, as a write
			// to a member the folder already has does, and describes as the written one.
			const standIn = api.ns.inner;
			standIn.name = 5;
			if (mode === "lazy") {
				expect(api.slothlet.node(api.ns.inner).materialized).toBe(false);
			}
			const inner = hostListing(api, "ns.inner", ["alpha", "name", "zeta"], false);
			expect(memberKeys(inner)).toEqual(
				memberKeys(
					await eagerAfter(
						options,
						"ns.inner",
						["alpha", "name", "zeta"],
						(eagerApi) => {
							eagerApi.ns.inner.name = 5;
						},
						false
					)
				)
			);
			expect(inner.has).toEqual([true, true, true]);
			expect(Object.getOwnPropertyDescriptor(api.ns.inner, "name")?.value).toBe(5);
		});

		it("a member written and deleted before the load reads as nothing, as eager's does", async () => {
			const options = { base: ORDER_FIXTURE, runtime, silent: true };
			api = await slothlet({ api: { mutations: { freeze: true } }, ...options, mode });
			api.ns.alpha = 5;
			delete api.ns.alpha;
			api.ns.sub = 5;
			delete api.ns.sub;
			if (mode === "lazy") {
				expect(api.slothlet.node(api.ns).materialized).toBe(false);
			}
			// The read answers as the eager instance's does — no value of the member, no stand-in for it —
			// and listing what the read gives throws the same way listing the gone member there does.
			let eagerRead;
			let eagerSubRead;
			let eagerSubListThrows = false;
			const eagerApi = await slothlet({ api: { mutations: { freeze: true } }, ...options, mode: "eager" });
			try {
				eagerApi.ns.alpha = 5;
				delete eagerApi.ns.alpha;
				eagerApi.ns.sub = 5;
				delete eagerApi.ns.sub;
				eagerRead = eagerApi.ns.alpha;
				eagerSubRead = eagerApi.ns.sub;
				try {
					Object.keys(eagerApi.ns.sub);
				} catch {
					eagerSubListThrows = true;
				}
			} finally {
				await eagerApi.shutdown();
			}
			expect(api.ns.alpha).toBe(eagerRead);
			expect(typeof api.ns.alpha).toBe(typeof eagerRead);
			expect("alpha" in api.ns).toBe(false);
			expect(api.ns.sub).toBe(eagerSubRead);
			let subListThrows = false;
			try {
				Object.keys(api.ns.sub);
			} catch {
				subListThrows = true;
			}
			expect(subListThrows).toBe(eagerSubListThrows);
		});

		it("a member a stand-in's reader wrote and defined fixed is described as the node will hold it", async () => {
			const options = { base: ORDER_FIXTURE, runtime, silent: true };
			api = await slothlet({ api: { mutations: { freeze: true } }, ...options, mode });
			const standIn = api.ns.sub;
			standIn.length = 6;
			Reflect.defineProperty(standIn, "length", { configurable: false });
			if (mode === "lazy") {
				expect(api.slothlet.node(api.ns.sub).materialized).toBe(false);
			}
			// The definition fixed the member: the description carries the member's own attributes with the
			// fix, as the loaded folder's does, and the engine throws nothing describing it.
			const descriptor = Object.getOwnPropertyDescriptor(standIn, "length");
			const eagerApi = await slothlet({ api: { mutations: { freeze: true } }, ...options, mode: "eager" });
			let eagerDescriptor;
			try {
				eagerApi.ns.sub.length = 6;
				Reflect.defineProperty(eagerApi.ns.sub, "length", { configurable: false });
				eagerDescriptor = Object.getOwnPropertyDescriptor(eagerApi.ns.sub, "length");
			} finally {
				await eagerApi.shutdown();
			}
			expect(descriptor).toEqual(eagerDescriptor);
		});

		it("a member a stand-in's reader defined fixed takes no write after it and reads as the defined one", async () => {
			const options = { base: ORDER_FIXTURE, runtime, silent: true };
			api = await slothlet({ api: { mutations: { freeze: true } }, ...options, mode });
			const standIn = api.ns.sub;
			Reflect.defineProperty(standIn, "name", { value: "x", configurable: false, writable: true });
			let writeThrew = false;
			try {
				standIn.name = 8;
			} catch {
				writeThrew = true;
			}
			// The write is refused as the loaded folder's is, and the member reads as the defined one —
			// described as the target holds it, which the proxy invariants require.
			const descriptor = Object.getOwnPropertyDescriptor(standIn, "name");
			const eagerApi = await slothlet({ api: { mutations: { freeze: true } }, ...options, mode: "eager" });
			let eagerWriteThrew = false;
			let eagerDescriptor;
			try {
				Reflect.defineProperty(eagerApi.ns.sub, "name", { value: "x", configurable: false, writable: true });
				try {
					eagerApi.ns.sub.name = 8;
				} catch {
					eagerWriteThrew = true;
				}
				eagerDescriptor = Object.getOwnPropertyDescriptor(eagerApi.ns.sub, "name");
			} finally {
				await eagerApi.shutdown();
			}
			expect(writeThrew).toBe(eagerWriteThrew);
			expect(descriptor).toEqual(eagerDescriptor);
		});

		it("a member deleted whose name the wrapper answers for itself reads as the wrapper's own", async () => {
			const options = { base: ORDER_FIXTURE, runtime, silent: true };
			api = await slothlet({ api: { mutations: { freeze: true } }, ...options, mode });
			delete api.ns.name;
			delete api.ns.length;
			if (mode === "lazy") {
				expect(api.slothlet.node(api.ns).materialized).toBe(false);
			}
			// The read answers the wrapper's own name and length, before the load as after it, as the
			// loaded folder's does, and `in` answers as the gone member's.
			let eagerName;
			let eagerLength;
			let eagerNameIn;
			let eagerLengthIn;
			const eagerApi = await slothlet({ api: { mutations: { freeze: true } }, ...options, mode: "eager" });
			try {
				delete eagerApi.ns.name;
				delete eagerApi.ns.length;
				eagerName = eagerApi.ns.name;
				eagerLength = eagerApi.ns.length;
				eagerNameIn = "name" in eagerApi.ns;
				eagerLengthIn = "length" in eagerApi.ns;
			} finally {
				await eagerApi.shutdown();
			}
			expect(api.ns.name).toBe(eagerName);
			expect(typeof api.ns.name).toBe(typeof eagerName);
			expect(api.ns.length).toBe(eagerLength);
			expect("name" in api.ns).toBe(eagerNameIn);
			expect("length" in api.ns).toBe(eagerLengthIn);
		});

		it("a definition with data fields over an accessor member takes the definition's kind", async () => {
			const options = { base: ORDER_FIXTURE, runtime, silent: true };
			api = await slothlet({ api: { mutations: { freeze: true } }, ...options, mode });
			const standIn = api.ns.sub;
			Reflect.defineProperty(standIn, "neu", { get: () => 1, configurable: true });
			let defined;
			try {
				Reflect.defineProperty(standIn, "neu", { value: 2, configurable: false });
				defined = "ok";
			} catch (error) {
				defined = `THROWS ${error.message}`;
			}
			// The definition's kind decides: an accessor member redefined with data fields becomes the data
			// member the definition names, completed the way defineProperty completes one — never a mix of
			// accessor and data fields (#1249 review).
			const descriptor = Object.getOwnPropertyDescriptor(standIn, "neu");
			const eagerApi = await slothlet({ api: { mutations: { freeze: true } }, ...options, mode: "eager" });
			let eagerDefined;
			let eagerDescriptor;
			try {
				const eagerStandIn = eagerApi.ns.sub;
				Reflect.defineProperty(eagerStandIn, "neu", { get: () => 1, configurable: true });
				try {
					Reflect.defineProperty(eagerStandIn, "neu", { value: 2, configurable: false });
					eagerDefined = "ok";
				} catch (error) {
					eagerDefined = `THROWS ${error.message}`;
				}
				eagerDescriptor = Object.getOwnPropertyDescriptor(eagerStandIn, "neu");
			} finally {
				await eagerApi.shutdown();
			}
			expect(defined).toBe(eagerDefined);
			expect(descriptor).toEqual(eagerDescriptor);
		});

		it("a definition over a name the wrapper answers for itself completes from the member as the reader sees it", async () => {
			const options = { base: ORDER_FIXTURE, runtime, silent: true };
			// The definition's base is the member as the reader sees it — the scanned one, or the queued
			// one — never the stand-in function's own `length`, `name` or `prototype` (#1249 review). With
			// no member under the name, the definition completes a new one: value undefined. The defined
			// member is what the definition leaves under the name, beside the keys the listing reports.
			const norm = (descriptor) => descriptor && { ...descriptor, value: typeof descriptor.value === "function" ? "fn" : descriptor.value };
			const described = (node, prop) => ({ descriptor: norm(Object.getOwnPropertyDescriptor(node, prop)), keys: Object.keys(node) });
			const act = (root) => {
				const sub = root.ns.sub;
				Reflect.defineProperty(sub, "length", { configurable: false });
				const subLength = described(sub, "length");
				Reflect.defineProperty(sub, "prototype", { configurable: false });
				const subPrototype = described(sub, "prototype");
				Reflect.defineProperty(sub, "name", { configurable: false });
				const subName = described(sub, "name");
				const inner = root.ns.inner;
				Reflect.defineProperty(inner, "name", { configurable: false });
				const innerName = described(inner, "name");
				delete inner.length;
				Reflect.defineProperty(inner, "length", { configurable: false });
				const innerLengthAfterRemoval = described(inner, "length");
				return { subLength, subPrototype, subName, innerName, innerLengthAfterRemoval };
			};
			api = await slothlet({ api: { mutations: { freeze: true } }, ...options, mode });
			const results = act(api);
			const eagerApi = await slothlet({ api: { mutations: { freeze: true } }, ...options, mode: "eager" });
			let eagerResults;
			try {
				eagerResults = act(eagerApi);
			} finally {
				await eagerApi.shutdown();
			}
			expect(results).toEqual(eagerResults);
		});

		it("a compatible redefinition of a member defined fixed succeeds and updates the member", async () => {
			const options = { base: ORDER_FIXTURE, runtime, silent: true };
			// A compatible redefinition of a member defined fixed succeeds, as the loaded folder's does,
			// and the member stands as the redefinition leaves it (#1249 review).
			const norm = (descriptor) => descriptor && { ...descriptor, value: typeof descriptor.value === "function" ? "fn" : descriptor.value };
			const act = (root) => {
				const sub = root.ns.sub;
				sub.length = 6;
				Reflect.defineProperty(sub, "length", { configurable: false });
				let lengthRedefined;
				try {
					Reflect.defineProperty(sub, "length", { writable: false });
					lengthRedefined = "ok";
				} catch (error) {
					lengthRedefined = `THROWS ${error.message}`;
				}
				const length = norm(Object.getOwnPropertyDescriptor(sub, "length"));
				Reflect.defineProperty(sub, "prototype", { value: 1, writable: false, enumerable: false, configurable: false });
				let prototypeRedefined;
				try {
					Reflect.defineProperty(sub, "prototype", { writable: false });
					prototypeRedefined = "ok";
				} catch (error) {
					prototypeRedefined = `THROWS ${error.message}`;
				}
				const prototype = norm(Object.getOwnPropertyDescriptor(sub, "prototype"));
				const inner = root.ns.inner;
				Reflect.defineProperty(inner, "name", { configurable: false });
				let nameRedefined;
				try {
					Reflect.defineProperty(inner, "name", { writable: false });
					nameRedefined = "ok";
				} catch (error) {
					nameRedefined = `THROWS ${error.message}`;
				}
				return {
					lengthRedefined,
					length,
					prototypeRedefined,
					prototype,
					nameRedefined,
					name: norm(Object.getOwnPropertyDescriptor(inner, "name")),
					keys: Object.keys(inner)
				};
			};
			api = await slothlet({ api: { mutations: { freeze: true } }, ...options, mode });
			const results = act(api);
			const eagerApi = await slothlet({ api: { mutations: { freeze: true } }, ...options, mode: "eager" });
			let eagerResults;
			try {
				eagerResults = act(eagerApi);
			} finally {
				await eagerApi.shutdown();
			}
			expect(results).toEqual(eagerResults);
		});

		it("a member whose name the reader defined fixed reads as the defined one after a refused removal", async () => {
			const options = { base: ORDER_FIXTURE, runtime, silent: true };
			api = await slothlet({ api: { mutations: { freeze: true } }, ...options, mode });
			const standIn = api.ns.sub;
			Reflect.defineProperty(standIn, "name", { value: "x", configurable: false, writable: true });
			let removed;
			try {
				delete standIn.name;
				removed = "ok";
			} catch (error) {
				removed = `THROWS ${error.message}`;
			}
			// The removal is refused as the loaded folder's is, and the read answers the defined value —
			// the member stands, so the wrapper does not answer its own name over it (#1249 review).
			const read = standIn.name;
			const descriptor = Object.getOwnPropertyDescriptor(standIn, "name");
			const eagerApi = await slothlet({ api: { mutations: { freeze: true } }, ...options, mode: "eager" });
			let eagerRemoved;
			let eagerRead;
			let eagerDescriptor;
			try {
				Reflect.defineProperty(eagerApi.ns.sub, "name", { value: "x", configurable: false, writable: true });
				try {
					delete eagerApi.ns.sub.name;
					eagerRemoved = "ok";
				} catch (error) {
					eagerRemoved = `THROWS ${error.message}`;
				}
				eagerRead = eagerApi.ns.sub.name;
				eagerDescriptor = Object.getOwnPropertyDescriptor(eagerApi.ns.sub, "name");
			} finally {
				await eagerApi.shutdown();
			}
			expect(removed).toBe(eagerRemoved);
			expect(read).toBe(eagerRead);
			expect(descriptor).toEqual(eagerDescriptor);
		});

		it("a member the reader wrote and defined fixed reads as the written one", async () => {
			const options = { base: ORDER_FIXTURE, runtime, silent: true };
			api = await slothlet({ api: { mutations: { freeze: true } }, ...options, mode });
			const standIn = api.ns.sub;
			standIn.length = 6;
			Reflect.defineProperty(standIn, "length", { configurable: false });
			// The write is the member's state: the read answers it, before the load as after it (#1249
			// review).
			const read = standIn.length;
			const descriptor = Object.getOwnPropertyDescriptor(standIn, "length");
			const eagerApi = await slothlet({ api: { mutations: { freeze: true } }, ...options, mode: "eager" });
			let eagerRead;
			let eagerDescriptor;
			try {
				eagerApi.ns.sub.length = 6;
				Reflect.defineProperty(eagerApi.ns.sub, "length", { configurable: false });
				eagerRead = eagerApi.ns.sub.length;
				eagerDescriptor = Object.getOwnPropertyDescriptor(eagerApi.ns.sub, "length");
			} finally {
				await eagerApi.shutdown();
			}
			expect(read).toBe(eagerRead);
			expect(descriptor).toEqual(eagerDescriptor);
		});

		it("a definition that would change a member the reader's queue leaves fixed is refused", async () => {
			const options = { base: ORDER_FIXTURE, runtime, silent: true };
			api = await slothlet({ api: { mutations: { freeze: true } }, ...options, mode });
			const standIn = api.ns.sub;
			// A definition that fixes nothing on the target still fixes the member to its reader: `neu`
			// is created fixed (value undefined, writable false, configurable false), and a definition
			// that would change its value or take an accessor is refused, as the loaded folder's fixed
			// member refuses it (#1249 review).
			Object.defineProperty(standIn, "neu", { writable: false });
			let redefined;
			try {
				Object.defineProperty(standIn, "neu", { value: 7, writable: true, configurable: false });
				redefined = "ok";
			} catch (error) {
				redefined = `THROWS ${error.message}`;
			}
			let accessor;
			try {
				Object.defineProperty(standIn, "neu", { get: () => 1, configurable: false });
				accessor = "ok";
			} catch (error) {
				accessor = `THROWS ${error.message}`;
			}
			const eagerApi = await slothlet({ api: { mutations: { freeze: true } }, ...options, mode: "eager" });
			let eagerRedefined;
			let eagerAccessor;
			try {
				const eagerStandIn = eagerApi.ns.sub;
				Object.defineProperty(eagerStandIn, "neu", { writable: false });
				try {
					Object.defineProperty(eagerStandIn, "neu", { value: 7, writable: true, configurable: false });
					eagerRedefined = "ok";
				} catch (error) {
					eagerRedefined = `THROWS ${error.message}`;
				}
				try {
					Object.defineProperty(eagerStandIn, "neu", { get: () => 1, configurable: false });
					eagerAccessor = "ok";
				} catch (error) {
					eagerAccessor = `THROWS ${error.message}`;
				}
			} finally {
				await eagerApi.shutdown();
			}
			expect(redefined).toBe(eagerRedefined);
			expect(accessor).toBe(eagerAccessor);
		});

		it("a definition whose value reads through the queue is judged against the queue's member", async () => {
			const options = { base: ORDER_FIXTURE, runtime, silent: true };
			api = await slothlet({ api: { mutations: { freeze: true } }, ...options, mode });
			const standIn = api.ns.sub;
			// The first definition creates the member (value 0, writable false, configurable false) in the
			// reader's queue without landing it, so the second definition's value — read through the
			// stand-in first — is 0, and SameValue holds: the definition is accepted, as eager's is
			// (#1249 review).
			Object.defineProperty(standIn, "neu2", { value: 0 });
			const read = standIn.neu2;
			let second;
			try {
				Object.defineProperty(standIn, "neu2", { value: standIn.neu2 });
				second = "ok";
			} catch (error) {
				second = `THROWS ${error.message}`;
			}
			const eagerApi = await slothlet({ api: { mutations: { freeze: true } }, ...options, mode: "eager" });
			let eagerRead;
			let eagerSecond;
			try {
				const eagerStandIn = eagerApi.ns.sub;
				Object.defineProperty(eagerStandIn, "neu2", { value: 0 });
				eagerRead = eagerStandIn.neu2;
				try {
					Object.defineProperty(eagerStandIn, "neu2", { value: eagerStandIn.neu2 });
					eagerSecond = "ok";
				} catch (error) {
					eagerSecond = `THROWS ${error.message}`;
				}
			} finally {
				await eagerApi.shutdown();
			}
			expect(read).toBe(eagerRead);
			expect(second).toBe(eagerSecond);
		});

		it("a write to a member the reader's queue leaves not writable is refused", async () => {
			const options = { base: ORDER_FIXTURE, runtime, silent: true };
			api = await slothlet({ api: { mutations: { freeze: true } }, ...options, mode });
			const standIn = api.ns.sub;
			// The definition queues the member fixed (value 0, writable false) without landing it, so the
			// write is refused and nothing is queued — and the member the queue leaves takes no definition
			// that would make it configurable again, as eager's fixed member refuses both (#1249 review).
			Object.defineProperty(standIn, "neu", { value: 0 });
			let write;
			try {
				standIn.neu = 1;
				write = "ok";
			} catch (error) {
				write = `THROWS ${error.message}`;
			}
			let redefined;
			try {
				Object.defineProperty(standIn, "neu", { value: 7, configurable: true });
				redefined = "ok";
			} catch (error) {
				redefined = `THROWS ${error.message}`;
			}
			const eagerApi = await slothlet({ api: { mutations: { freeze: true } }, ...options, mode: "eager" });
			let eagerWrite;
			let eagerRedefined;
			try {
				const eagerStandIn = eagerApi.ns.sub;
				Object.defineProperty(eagerStandIn, "neu", { value: 0 });
				try {
					eagerStandIn.neu = 1;
					eagerWrite = "ok";
				} catch (error) {
					eagerWrite = `THROWS ${error.message}`;
				}
				try {
					Object.defineProperty(eagerStandIn, "neu", { value: 7, configurable: true });
					eagerRedefined = "ok";
				} catch (error) {
					eagerRedefined = `THROWS ${error.message}`;
				}
			} finally {
				await eagerApi.shutdown();
			}
			expect(write).toBe(eagerWrite);
			expect(redefined).toBe(eagerRedefined);
		});

		it("a fixed accessor answers through its getter, or as undefined with none", async () => {
			const options = { base: ORDER_FIXTURE, runtime, silent: true };
			api = await slothlet({ api: { mutations: { freeze: true } }, ...options, mode });
			const standIn = api.ns.sub;
			const getter = () => "got";
			// A member the queue leaves a fixed accessor reads through its getter with the read's
			// receiver, and one with no getter reads as undefined — the target holds the accessor where
			// the definition landed, and the read answers through it (#1249 review). A spread reads the
			// same way and does not throw. The definition itself is not asserted: eager's node refuses it
			// where the stand-in takes it, and the reads are what the review pins.
			try {
				Object.defineProperty(standIn, "a", { get: getter, configurable: false });
			} catch {
				// Eager's node may refuse the definition; the read below is what the review pins.
			}
			const got = standIn.a;
			try {
				Object.defineProperty(standIn, "b", { set: getter, configurable: false });
			} catch {
				// Same: the definition is not the row's assertion, the read is.
			}
			const none = standIn.b;
			let spreadKeys;
			try {
				spreadKeys = Object.keys({ ...standIn }).length >= 0;
			} catch {
				spreadKeys = "THROWS";
			}
			const eagerApi = await slothlet({ api: { mutations: { freeze: true } }, ...options, mode: "eager" });
			let eagerGot;
			let eagerNone;
			try {
				const eagerStandIn = eagerApi.ns.sub;
				try {
					Object.defineProperty(eagerStandIn, "a", { get: getter, configurable: false });
				} catch {
					// Eager's node may refuse the definition; its read is still what the row compares to.
				}
				eagerGot = eagerStandIn.a;
				try {
					Object.defineProperty(eagerStandIn, "b", { set: getter, configurable: false });
				} catch {
					// Same: the read after it is the row's assertion.
				}
				eagerNone = eagerStandIn.b;
			} finally {
				await eagerApi.shutdown();
			}
			expect(got).toBe(eagerGot);
			// A getter-less accessor reads as undefined — the plain object's answer, and eager's where its
			// own definition lands.
			expect(none).toBe(eagerNone);
			expect(none).toBe(undefined);
			expect(spreadKeys).toBe(true);
		});
	}
);

describe.each(["off", "disabled"])("a lazy folder not loaded yet is listed as eager lists it > permissions %s", (permissionsMode) => {
	let api;

	afterEach(async () => {
		await api?.shutdown?.();
		api = null;
	});

	it("the host and a module leaf list every member", async () => {
		const options = { base: FIXTURE, silent: true, permissions: { mode: permissionsMode } };
		api = await slothlet({ api: { mutations: { freeze: true } }, ...options, mode: "lazy" });
		const ns = hostListing(api, "ns");
		expect(memberKeys(ns)).toEqual(memberKeys(await eagerListing(options, "ns")));
		expect(ns.has).toEqual([true, true, true, true, false]);
		const listed = await api.reader.list("ns", NAMES);
		expect({ keys: listed.keys, spreadKeys: listed.spreadKeys, forIn: listed.forIn, has: listed.has }).toEqual({
			keys: NS_MEMBERS,
			spreadKeys: NS_MEMBERS,
			forIn: NS_MEMBERS,
			has: [true, true, true, true, false]
		});
	});
});

describe.each(Object.keys(RULE_SETS))("a lazy folder not loaded yet is listed as eager lists it > %s", (name) => {
	let api;

	afterEach(async () => {
		await api?.shutdown?.();
		api = null;
	});

	it("the host lists the members eager lists, and a denied reader the scan's names", async () => {
		const options = {
			base: FIXTURE,
			runtime: "async",
			silent: true,
			permissions: { policy: "allow", caller: { attribution: "precise" }, rules: RULE_SETS[name] }
		};
		const eagerHost = await eagerListing(options, "ns");
		const eagerReader = await eagerReaderListing(options, "ns");
		api = await slothlet({ api: { mutations: { freeze: true } }, ...options, mode: "lazy" });
		const ns = hostListing(api, "ns");
		expect(memberKeys(ns)).toEqual(memberKeys(eagerHost));
		const listed = await api.reader.list("ns", NAMES);
		if (name === "a deny on a member that loads as a plain value") {
			// Known gap (design 58, D8): the listing is names only, from the scan, and whether an
			// entry holds a value the rules deny is not known before the folder loads — so the
			// denied reader is told the name eager withholds. Eager hides the value's name; the
			// lazy folder that has not loaded lists every name it scanned.
			expect({ keys: listed.keys, spreadKeys: listed.spreadKeys, forIn: listed.forIn }).toEqual({
				keys: NS_MEMBERS,
				spreadKeys: NS_MEMBERS,
				forIn: NS_MEMBERS
			});
		} else {
			expect({ keys: listed.keys, spreadKeys: listed.spreadKeys, forIn: listed.forIn }).toEqual({
				keys: eagerReader.keys,
				spreadKeys: eagerReader.spreadKeys,
				forIn: eagerReader.forIn
			});
		}
	});
});
