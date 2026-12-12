/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-write-receiver-is-kept-node.test.vitest.mjs
 *	@Date: 2026-12-12T02:00:00-08:00 (1797069600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T02:00:00-08:00 (1797069600)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A write whose receiver is another node module code kept stays in a full run.
 *
 * @description
 * `Reflect.set(a, key, value, b)` writes `b`, where `a` and `b` are nodes module code kept before the run: a data member `a`
 * lacks, a setter of `a`'s (string-keyed, symbol-keyed, or inherited from a class), and a Proxy receiver whose own
 * `defineProperty` trap writes a kept node. In a full run, alone or nested in another, `b` takes the member in the run and
 * the instance, the outer run and a sibling run hold nothing of it. Every expected value is what the same code answers on
 * plain objects. Eager and lazy; async and live.
 * @module tests/vitests/suites/context/run-write-receiver-is-kept-node
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";
import { KINDS, make, write } from "../../../../api_tests/api_test_receiver_kept_node/lib/ops.mjs";

const BASE = resolve("api_tests/api_test_receiver_kept_node/api");
const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

const instances = [];
afterEach(async () => {
	while (instances.length) await instances.pop().shutdown();
});

/**
 * Boot the fixture, load the nodes and let the module keep them.
 * @param {object} config - The mode and the runtime.
 * @returns {Promise<object>} The api.
 */
async function boot({ mode, runtime }) {
	const api = await slothlet({ base: BASE, mode, runtime, silent: true });
	instances.push(api);
	await api.data.obj;
	await api.data.other;
	await api.data.inst;
	await api.cap.keep();
	return api;
}

/**
 * Make the write in a full run (nested in another when asked) while a sibling run is open, then read what the instance, the
 * outer run and the sibling run hold.
 * @param {object} api - The api.
 * @param {string} kind - The write.
 * @param {boolean} nested - Whether the run is opened inside another.
 * @returns {Promise<object>} What the write answered and what each place holds.
 */
async function inRun(api, kind, nested) {
	const full = (fn) => api.slothlet.context.scope({ context: {}, isolation: "full", fn });
	let release;
	let opened;
	const hold = new Promise((resolveHold) => (release = resolveHold));
	const isOpen = new Promise((resolveOpen) => (opened = resolveOpen));
	const sibling = full(async () => {
		opened();
		await hold;
		return api.cap.held();
	});
	await isOpen;
	const outer = await full(async () => {
		const result = nested ? await full(() => api.cap.go(kind)) : await api.cap.go(kind);
		return { result, outer: await api.cap.held() };
	});
	release();
	return {
		result: outer.result,
		outer: outer.outer,
		sibling: await sibling,
		instance: [api.data.obj.n, api.data.other.n, api.data.inst.n]
	};
}

const NOTHING = { viaSelf: [undefined, undefined, undefined], viaKept: [undefined, undefined, undefined] };

describe.each(CONFIGS)("a write whose receiver is another kept node ($mode, $runtime)", (config) => {
	describe.each(Object.keys(KINDS))("%s", (kind) => {
		describe.each([
			{ where: "a full run", nested: false },
			{ where: "a full run nested in another", nested: true }
		])("in $where", ({ nested }) => {
			it("answers and writes as on plain objects", async () => {
				const api = await boot(config);
				const out = await inRun(api, kind, nested);
				expect(out.result).toEqual(write(kind, make()));
			});

			it("leaves the instance and a sibling run unchanged, and the run holds it", async () => {
				const api = await boot(config);
				const out = await inRun(api, kind, nested);
				const made = write(kind, make());
				const held = [made.a, made.b, made.c];
				expect(out.instance).toEqual([undefined, undefined, undefined]);
				expect(out.sibling).toEqual(NOTHING);
				// The run that made the write reads it, through `self` and through the kept nodes; a run it was nested in holds nothing.
				expect(out.outer).toEqual(nested ? NOTHING : { viaSelf: held, viaKept: held });
			});
		});
	});
});
