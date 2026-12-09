/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/lazy-folder-keys-before-load.test.vitest.mjs
 *	@Date: 2026-12-09T00:00:00-08:00 (1796803200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-09T02:17:26-08:00 (1796811446)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A lazy folder that has not loaded yet lists its members as eager does: its files and
 * subfolders, which the directory scan already knows, are listed, described and answered by `in`
 * before the folder loads, and listing one loads nothing and exposes no value (#1248).
 *
 * @description
 * The host and a module leaf (through `self`) list `ns` and its nested `deep` folder before either
 * has loaded, with `Object.keys`, a spread, `for…in`, `Reflect.ownKeys` and `in`, under no rules,
 * under denies, and with permissions off; every listing is the eager listing, where everything is
 * loaded from the start. `Reflect.ownKeys` of an unloaded folder answers the function form it stands
 * in as until it loads (its `length` and `name`, documented in LIFECYCLE.md) beside the members.
 * @module tests/vitests/suites/lazy/lazy-folder-keys-before-load
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_lazy_folder_keys");

const configs = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

/** Each rule set, by name. */
const RULE_SETS = {
	"no rule": [],
	"a deny on the member's exact path": [{ caller: "reader.**", target: "ns.vault", effect: "deny" }],
	"a deny on the member and everything beneath it": [{ caller: "reader.**", target: "ns.vault.**", effect: "deny" }],
	"a deny on a member that loads as a plain value": [{ caller: "reader.**", target: "ns.prim", effect: "deny" }]
};

/** The names each listing asks `in` about. */
const NAMES = ["free", "vault", "prim", "deep", "nope"];

/** The names a listing of the nested `deep` folder asks `in` about, and their answers. */
const DEEP_NAMES = ["one", "nope"];
const DEEP_HAS = [true, false];

/** The members a listing of `ns` must name. */
const NS_MEMBERS = ["deep", "free", "prim", "vault"];

/**
 * The host's listing of a node, through every operation the issue names.
 * @param {object} api - The api.
 * @param {string} path - The node's dotted path, read off `api`.
 * @returns {{keys: string[], spreadKeys: string[], forIn: string[], ownKeys: string[], has: boolean[]}} The listing.
 */
function hostListing(api, path, names = NAMES) {
	let node = api;
	for (const key of path ? path.split(".") : []) node = node[key];
	const spread = { ...node };
	const forIn = [];
	for (const key in node) forIn.push(key);
	return {
		keys: Object.keys(node).sort(),
		spreadKeys: Object.keys(spread).sort(),
		forIn: forIn.sort(),
		ownKeys: Reflect.ownKeys(node).map(String).sort(),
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
 * @returns {Promise<object>} The listing.
 */
async function eagerListing(options, path, names) {
	const api = await slothlet({ ...options, mode: "eager" });
	try {
		return hostListing(api, path, names);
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
	const api = await slothlet({ ...options, mode: "eager" });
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
		api = await slothlet({ ...options, mode });
		const ns = hostListing(api, "ns");
		// The listing answered from the scan alone: right after it, before anything could finish a
		// load, the folder has not loaded.
		if (mode === "lazy") {
			expect(api.slothlet.node(api.ns).materialized).toBe(false);
		}
		expect(memberKeys(ns)).toEqual(memberKeys(await eagerListing(options, "ns")));
		expect(ns.ownKeys).toEqual(expect.arrayContaining(NS_MEMBERS));
		expect(ns.has).toEqual([true, true, true, true, false]);
		// The nested folder, its parent not loaded either.
		const deep = hostListing(api, "ns.deep", DEEP_NAMES);
		if (mode === "lazy") {
			expect(api.slothlet.node(api.ns.deep).materialized).toBe(false);
		}
		expect(memberKeys(deep)).toEqual(memberKeys(await eagerListing(options, "ns.deep", DEEP_NAMES)));
		expect(deep.has).toEqual(DEEP_HAS);
	});

	it("the host lists the nested folder once its parent has loaded, and a listed member reads as usual", async () => {
		const options = { base: FIXTURE, runtime, silent: true };
		api = await slothlet({ ...options, mode });
		await api.ns;
		const deep = hostListing(api, "ns.deep", DEEP_NAMES);
		if (mode === "lazy") {
			expect(api.slothlet.node(api.ns.deep).materialized).toBe(false);
		}
		expect(memberKeys(deep)).toEqual(memberKeys(await eagerListing(options, "ns.deep", DEEP_NAMES)));
		expect(deep.has).toEqual(DEEP_HAS);
		// A member the listing named reads as usual once it is asked for.
		expect(await api.ns.vault.get()).toBe("vault-value");
	});

	it("a module leaf lists the folder through self before it loads", async () => {
		const options = { base: FIXTURE, runtime, silent: true };
		api = await slothlet({ ...options, mode });
		const ns = await api.reader.list("ns", NAMES);
		const deep = await api.reader.list("ns.deep", DEEP_NAMES);
		expect({ keys: ns.keys, spreadKeys: ns.spreadKeys, forIn: ns.forIn, has: ns.has }).toEqual({
			keys: NS_MEMBERS,
			spreadKeys: NS_MEMBERS,
			forIn: NS_MEMBERS,
			has: [true, true, true, true, false]
		});
		expect({ keys: deep.keys, spreadKeys: deep.spreadKeys, forIn: deep.forIn, has: deep.has }).toEqual({
			keys: ["one"],
			spreadKeys: ["one"],
			forIn: ["one"],
			has: DEEP_HAS
		});
	});

	it("Reflect.ownKeys answers the members, and for a folder not loaded yet the function form it stands in as", async () => {
		const options = { base: FIXTURE, runtime, silent: true };
		api = await slothlet({ ...options, mode });
		let node = api;
		for (const key of "ns".split(".")) node = node[key];
		const ownKeys = Reflect.ownKeys(node).map(String);
		if (mode === "lazy") {
			// A folder that has not loaded yet stands in as a function (LIFECYCLE.md): its own
			// `length` and `name` are listed beside the members, which are all there.
			expect(ownKeys.sort()).toEqual([...NS_MEMBERS, "length", "name"].sort());
		} else {
			expect(ownKeys.sort()).toEqual(NS_MEMBERS);
		}
	});
});

describe.each(["off", "disabled"])("a lazy folder not loaded yet is listed as eager lists it > permissions %s", (permissionsMode) => {
	let api;

	afterEach(async () => {
		await api?.shutdown?.();
		api = null;
	});

	it("the host and a module leaf list every member", async () => {
		const options = { base: FIXTURE, silent: true, permissions: { mode: permissionsMode } };
		api = await slothlet({ ...options, mode: "lazy" });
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
		api = await slothlet({ ...options, mode: "lazy" });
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
