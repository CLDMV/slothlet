/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-snapshot-copies.test.vitest.mjs
 *	@Date: 2026-11-30T04:35:22-08:00 (1796042122)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T04:46:43-08:00 (1796042803)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Run snapshots: copies of arrays whose length is fixed, and a Map with members of its own that is unchanged between two runs.
 */
import { types } from "node:util";
import { describe, it, expect, beforeEach, vi } from "vitest";

/** @type {typeof import("#helpers/run-snapshot")} */
let rs;

beforeEach(async () => {
	vi.resetModules();
	rs = await import("#helpers/run-snapshot");
	rs.setProxyCheck((value) => types.isProxy(value));
	rs.setKindCheck((value) => (types.isMap(value) ? "map" : types.isSet(value) ? "set" : types.isDate(value) ? "date" : null));
});

describe("run snapshot copies", () => {
	it("a copy of an array whose length cannot change keeps it that way", () => {
		const list = [1, 2];
		Object.defineProperty(list, "length", { writable: false });
		const copy = rs.shallowCopy(list);
		expect(copy).toEqual([1, 2]);
		expect(Object.getOwnPropertyDescriptor(copy, "length").writable).toBe(false);
	});

	it("a Map with a member of its own, unchanged since the last run saved it, is read as saved by the next run", () => {
		const owner = {};
		const first = rs.openRunSnapshot(owner, null);
		const domain = rs.instanceDomain(owner);
		const map = new Map([["a", 1]]);
		map.extra = "kept";
		rs.checkpointDeep(domain, map);
		const second = rs.openRunSnapshot(owner, null);
		rs.checkpointDeep(domain, map);
		map.set("a", 2);
		const seen = rs.versionAt(domain, map, second.start);
		expect([...seen]).toEqual([["a", 1]]);
		expect(seen.extra).toBe("kept");
		rs.closeRunSnapshot(second);
		rs.closeRunSnapshot(first);
	});
});
