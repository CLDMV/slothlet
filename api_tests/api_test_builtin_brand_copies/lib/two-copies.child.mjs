/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_builtin_brand_copies/lib/two-copies.child.mjs
 *	@Date: 2026-11-30T21:15:55-08:00 (1796102155)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T21:33:27-08:00 (1796103207)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Child process of the two-copies suite: one instance of each current copy, data nodes called across,
 * a reader refused, then teardown in a given order.
 *
 * @description
 * Argument: `{ copyB, fixtureA, fixtureB, mode, runtime, attribution, load, teardown }`; `load` and `teardown` are
 * `"AB"` or `"BA"`. The first copy in `load` is imported first, so it creates the registry. Prints one result line.
 * @module api_test_builtin_brand_copies/lib/two-copies.child
 */

import { snapshot, state, mountKeeping, finish, args, attempt, plainAnswers } from "./probe.mjs";

const { copyB, fixtureA, fixtureB, mode, runtime, attribution, load, teardown } = args();
const taken = snapshot();
const plain = await plainAnswers(fixtureA);
const importers = { A: () => import("@cldmv/slothlet"), B: () => import(copyB) };
const fixtures = { A: fixtureA, B: fixtureB };
const copies = {};
for (const name of load) copies[name] = (await importers[name]()).default;
const api = {};
const readerErrors = {};
for (const name of load) {
	const mounted = await mountKeeping(copies[name], fixtures[name], { mode, runtime, attribution });
	api[name] = mounted.api;
	readerErrors[name] = mounted.readerError;
}
const installed = state(taken);

const host = {};
for (const name of ["A", "B"]) {
	host[name] = {
		get: await attempt(() => Map.prototype.get.call(api[name].owner.map, "a")),
		size: await attempt(() => Reflect.get(Map.prototype, "size", api[name].owner.map)),
		at: await attempt(() => Uint8Array.prototype.at.call(api[name].owner.bytes, 0)),
		time: await attempt(() => Date.prototype.getTime.call(api[name].owner.date))
	};
}
const across = {
	aReadsB: await attempt(() => api.A.owner.getFrom(api.B.owner.map, "a")),
	bReadsA: await attempt(() => api.B.owner.getFrom(api.A.owner.map, "a"))
};
const reader = {};
for (const name of ["A", "B"]) {
	const failed = readerErrors[name] ? { error: `reader not mounted (${readerErrors[name]})` } : null;
	reader[name] = {
		own: failed ?? (await api[name].reader.ownSet()),
		brand: failed ?? (await api[name].reader.brandSet()),
		get: failed ?? (await api[name].reader.brandGet()),
		peek: await api[name].owner.peek()
	};
}
const steps = [];
for (const name of teardown) {
	await api[name].slothlet.shutdown();
	steps.push(state(taken));
}
finish({ plain, installed, host, across, reader, readerErrors, steps });
