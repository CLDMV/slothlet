/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/proxies/proxy-member-write-json.test.vitest.mjs
 *	@Date: 2026-12-18T06:51:30-08:00 (1797605490)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T19:01:43-08:00 (1797649303)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A write onto a member read from a module's Proxy shows in that node's JSON and reads, as plain JS (#1554).
 * @description
 * Fixture `api_test_1554_proxy_member_json`: `pd.mjs` exports `deep.l2` — a Proxy over the module-private target
 * `t = { a: 1, o: { k: 1 } }` — and `ctl.readd(k, v)`, which writes `t[k] = v` from the module's side. Reading
 * `api.pd.deep.l2.o` first, then assigning or defining `o` through the api (or deleting it and letting the module
 * re-add `t.o`) must leave the node's JSON and fresh reads exactly where the same steps on a plain object holding
 * the same Proxy leave them, in every mode and runtime.
 * @module tests/vitests/suites/proxies/proxy-member-write-json
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const API = resolve("api_tests/api_test_1554_proxy_member_json/api");

const matrix = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

/**
 * The plain-JS twin: the same shape and the same steps on a plain object holding the same Proxy.
 * @returns {{t: object, twin: object}} The module-private target and the twin structure.
 */
function twin() {
	const t = { a: 1, o: { k: 1 } };
	return { t, twin: { deep: { l2: new Proxy(t, {}) } } };
}

let api;
afterEach(async () => {
	await api?.shutdown?.();
	api = null;
});

describe.each(matrix)("writes onto a member of a module's Proxy node ($mode, $runtime)", ({ mode, runtime }) => {
	const load = async () => {
		api = await slothlet({ base: API, mode, runtime, silent: true });
		await api.pd;
	};

	it("an assignment through the api shows in the node's JSON", async () => {
		await load();
		const plain = twin();
		plain.twin.deep.l2.o;
		plain.twin.deep.l2.o = { k: 2 };

		await api.pd.deep.l2.o;
		api.pd.deep.l2.o = { k: 2 };

		expect(JSON.parse(JSON.stringify(api.pd.deep.l2))).toEqual(JSON.parse(JSON.stringify(plain.twin.deep.l2)));
		expect(await api.pd.deep.l2.o).toEqual(plain.twin.deep.l2.o);
	});

	it("a defineProperty through the api shows in the node's JSON", async () => {
		await load();
		const plain = twin();
		plain.twin.deep.l2.o;
		Object.defineProperty(plain.twin.deep.l2, "o", { get: () => ({ k: 3 }), enumerable: true, configurable: true });

		await api.pd.deep.l2.o;
		Object.defineProperty(api.pd.deep.l2, "o", { get: () => ({ k: 3 }), enumerable: true, configurable: true });

		expect(JSON.parse(JSON.stringify(api.pd.deep.l2))).toEqual(JSON.parse(JSON.stringify(plain.twin.deep.l2)));
		expect(await api.pd.deep.l2.o).toEqual(plain.twin.deep.l2.o);
	});

	it("after a delete, the module's re-add on its own target shows on a fresh read", async () => {
		await load();
		const plain = twin();
		plain.twin.deep.l2.o;
		delete plain.twin.deep.l2.o;
		plain.t.o = { k: 9 };

		await api.pd.deep.l2.o;
		delete api.pd.deep.l2.o;
		await api.pd.ctl.readd("o", { k: 9 });

		expect(await api.pd.deep.l2.o).toEqual(plain.twin.deep.l2.o);
	});

	it("a delete of a framework-reserved member the value holds hides it on the node, not on the value", async () => {
		await load();
		await api.pd.deep.l2f;

		delete api.pd.deep.l2f.____filePath;

		expect(await api.pd.ctl.held()).toBe(true);
		expect(await api.pd.deep.l2f).toBeDefined();
	});

	it("a delete of a member the value does not hold still runs the value's delete trap, as plain JS does", async () => {
		await load();
		await api.pd.deep.l2d;

		delete api.pd.deep.l2d.ghost;

		expect(await api.pd.ctl.traps()).toBe(1);
	});

	it("a delete of a member the value holds reaches it, and the value's delete trap runs once", async () => {
		await load();
		await api.pd.deep.l2d;

		delete api.pd.deep.l2d.x;

		expect(await api.pd.ctl.traps()).toBe(1);
		expect(await api.pd.deep.l2d.x).toBeUndefined();
	});

	it("a delete runs the value's delete trap again for a member an earlier delete removed, as plain JS does", async () => {
		await load();
		await api.pd.deep.l2d;

		delete api.pd.deep.l2d.x;
		delete api.pd.deep.l2d.x;

		expect(await api.pd.ctl.traps()).toBe(2);
	});

	it("a delete the value's delete trap refuses throws, as plain JS throws", async () => {
		await load();
		await api.pd.deep.l2r;

		expect(() => {
			delete api.pd.deep.l2r.ghost;
		}).toThrow(TypeError);
	});

	it("a delete does not ask the value's has trap, and a member the has trap hides is deleted from the value", async () => {
		await load();
		await api.pd.deep.l2h;

		delete api.pd.deep.l2h.vis;

		expect(await api.pd.ctl.hasCount()).toBe(0);
		expect(await api.pd.ctl.heldVis()).toBe(false);
	});
});
