/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_builtin_brand_copies/lib/count-to-zero.child.mjs
 *	@Date: 2026-11-30T21:15:55-08:00 (1796102155)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T21:33:26-08:00 (1796103206)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Child process of the count-to-zero suite: instances of two copies come and go; the brand state is
 * recorded after every step.
 *
 * @description
 * Argument: `{ copyB, fixtureA, fixtureB, mode, runtime }`. Run with `--conditions=slothlet-dev --expose-gc`.
 * Prints one result line ({@link finish}).
 * @module api_test_builtin_brand_copies/lib/count-to-zero.child
 */

import path from "node:path";
import { snapshot, state, mount, finish, args, attempt } from "./probe.mjs";

const { copyB, fixtureA, fixtureB, mode, runtime } = args();
const taken = snapshot();
const before = state(taken);
const A = (await import("@cldmv/slothlet")).default;
const B = (await import(copyB)).default;
const afterImport = state(taken);
// The owner alone: what is counted is instances, and a reader's runtime import is not needed for it.
const options = { mode, runtime, reader: false };

/**
 * Every order of a list.
 * @param {string[]} list - The list.
 * @returns {string[][]} Its permutations.
 */
function orders(list) {
	if (list.length <= 1) return [list];
	return list.flatMap((item, i) => orders([...list.slice(0, i), ...list.slice(i + 1)]).map((rest) => [item, ...rest]));
}

const shutdownOrders = {};
for (const order of orders(["a1", "a2", "b1"])) {
	const live = { a1: await mount(A, fixtureA, options), a2: await mount(A, fixtureA, options), b1: await mount(B, fixtureB, options) };
	const steps = [state(taken)];
	for (const name of order) {
		await live[name].slothlet.shutdown();
		steps.push(state(taken));
	}
	shutdownOrders[order.join(",")] = steps;
}

const lifecycle = {};
{
	const api = await mount(A, fixtureA, options);
	lifecycle.loaded = state(taken);
	await api.slothlet.reload();
	lifecycle.reloaded = state(taken);
	await api.slothlet.restart();
	lifecycle.restarted = state(taken);
	await api.slothlet.shutdown();
	lifecycle.shutDown = state(taken);
}

const failed = {};
failed.outcome = await attempt(() => A({ base: path.join(fixtureA, "no-such-folder"), mode, runtime, silent: true }));
failed.after = state(taken);
{
	const api = await mount(A, fixtureA, options);
	failed.outcomeWhileUp = await attempt(() => B({ base: path.join(fixtureB, "no-such-folder"), mode, runtime, silent: true }));
	failed.whileUp = state(taken);
	await api.slothlet.shutdown();
	failed.end = state(taken);
}

const dropped = {};
await (async () => {
	await mount(A, fixtureA, options);
	dropped.loaded = state(taken);
})();
for (let i = 0; i < 40; i++) {
	globalThis.gc();
	await new Promise((resolve) => setTimeout(resolve, 25));
	if (state(taken).installed === false) break;
}
dropped.collected = state(taken);

finish({ before, afterImport, shutdownOrders, lifecycle, failed, dropped });
