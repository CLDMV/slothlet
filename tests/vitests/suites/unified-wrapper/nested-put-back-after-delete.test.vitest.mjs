/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/unified-wrapper/nested-put-back-after-delete.test.vitest.mjs
 *	@Date: 2026-12-20T03:21:21-08:00 (1797765681)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T12:24:03-08:00 (1797884643)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A delete by code retires the node it takes off, and putting a retired node back is refused (#1795).
 *
 * @description
 * Fixture `api_test_1790_nested_put_back`: `r/box.mjs` exports the nested shapes (`box.h` two below the root,
 * `box.mid.leaf` three below it), and `r/act.mjs` holds, deletes, restores and stores fresh values as module code does.
 *
 * A delete by code follows `api.remove()`'s steps: the node is retired, a reference held to it reads as after
 * `remove()` — its data members keep answering, a function taken from it earlier is invalidated and its call throws
 * `TypeError: <path> is invalidated` — and the api path reads undefined. Putting the retired node back — by
 * assignment, `Object.defineProperty`, at the root, nested, under another key, or into an array — is refused with
 * `RETIRED_NODE_PUT_BACK`; nothing is stored and the key stays absent. A fresh value at the key works, and a node
 * placed at another key before the delete stays live there (move then delete); a delete first and a move after is
 * refused. `api.remove()` retires the module's nodes a delete already took off the tree.
 *
 * @module tests/vitests/suites/unified-wrapper/nested-put-back-after-delete
 */

import { describe, it, expect, afterEach } from "vitest";
import path from "node:path";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";
import { resolveWrapper } from "#handlers/unified-wrapper";
import { leafFileRegistryCount } from "#handlers/frame-placement";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../../../../api_tests/api_test_1790_nested_put_back");
const BOX_FILE = path.join(ROOT, "r", "box.mjs");

/** The code the refusal throws. */
const REFUSED = "RETIRED_NODE_PUT_BACK";

/** A read the retired node's data answers, or the language's own refusal, captured as the rows compare them. */
const attempt = (step) => {
	try {
		return { ok: true, value: step() };
	} catch (error) {
		return { ok: false, code: error?.code ?? (error instanceof TypeError ? "TypeError" : String(error)), msg: String(error?.message) };
	}
};

describe.each(getMatrixConfigs())("a delete retires the node it takes off ($name)", ({ config }) => {
	let api;

	afterEach(async () => {
		if (api) await api.shutdown();
		api = null;
	});

	/**
	 * Build the instance and load every node the rows read and write, so a delete lands on a loaded node in
	 * lazy mode the way it lands in eager mode.
	 * @returns {Promise<object>} The api.
	 */
	async function make() {
		api = await slothlet({ ...config, base: ROOT, silent: true });
		await api.r;
		await api.r.box;
		await api.r.box.h;
		await api.r.box.mid.leaf;
		await api.r.act;
		return api;
	}

	it("a member two below the root: the held reference reads as after remove()", async () => {
		await make();
		const kept = api.r.box.h;
		delete api.r.box.h;
		expect(api.r.box.h).toBeUndefined();
		expect(attempt(() => kept.t)).toEqual({ ok: true, value: 7 });
	});

	it("a member three below the root: the held reference reads as after remove()", async () => {
		await make();
		const kept = api.r.box.mid.leaf;
		delete api.r.box.mid.leaf;
		expect(api.r.box.mid.leaf).toBeUndefined();
		expect(attempt(() => kept.t)).toEqual({ ok: true, value: 7 });
	});

	it("a member at the root: the held reference reads as after remove()", async () => {
		await make();
		const kept = api.r;
		delete api.r;
		expect(api.r).toBeUndefined();
		expect(attempt(() => kept.box.h.t)).toEqual({ ok: true, value: 7 });
	});

	it("a plain value the code wrote: the data keeps answering, the function taken from it is invalidated", async () => {
		await make();
		const o = { p: 1, f: () => "f", deep: { x: 5 } };
		api.r.hosted = o;
		const held = api.r.hosted;
		const heldFn = api.r.hosted.f;
		const heldDeep = api.r.hosted.deep;
		delete api.r.hosted;
		expect(attempt(() => held.p)).toEqual({ ok: true, value: 1 });
		expect(attempt(() => heldDeep.x)).toEqual({ ok: true, value: 5 });
		const call = attempt(() => heldFn());
		expect(call.ok).toBe(false);
		expect(call.code).toBe("TypeError");
		expect(call.msg).toContain("is invalidated");
	});

	it("an array element the code wrote: the held element reads as after remove()", async () => {
		await make();
		api.r.list = [{ e: 1 }, { e: 2 }];
		const held = api.r.list[0];
		delete api.r.list;
		expect(attempt(() => held.e)).toEqual({ ok: true, value: 1 });
	});

	it("a module function taken from the member is invalidated, as after remove()", async () => {
		await make();
		const fn = api.r.act.keep;
		delete api.r.act;
		const call = attempt(() => fn());
		expect(call.ok).toBe(false);
		expect(call.code).toBe("TypeError");
		expect(call.msg).toContain("is invalidated");
	});
});

describe.each(getMatrixConfigs())("a put-back of a retired node is refused ($name)", ({ config }) => {
	let api;

	afterEach(async () => {
		if (api) await api.shutdown();
		api = null;
	});

	/**
	 * Build the instance and load every node the rows read and write, so a delete lands on a loaded node in
	 * lazy mode the way it lands in eager mode.
	 * @returns {Promise<object>} The api.
	 */
	async function make() {
		api = await slothlet({ ...config, base: ROOT, silent: true });
		await api.r;
		await api.r.box;
		await api.r.box.h;
		await api.r.box.mid.leaf;
		await api.r.act;
		return api;
	}

	it("a member two below the root put back by assignment is refused", async () => {
		await make();
		const kept = api.r.box.h;
		delete api.r.box.h;
		expect(attempt(() => (api.r.box.h = kept))).toMatchObject({ ok: false, code: REFUSED });
		expect(api.r.box.h).toBeUndefined();
	});

	it("a member three below the root put back by assignment is refused", async () => {
		await make();
		const kept = api.r.box.mid.leaf;
		delete api.r.box.mid.leaf;
		expect(attempt(() => (api.r.box.mid.leaf = kept))).toMatchObject({ ok: false, code: REFUSED });
		expect(api.r.box.mid.leaf).toBeUndefined();
	});

	it("a member at the root put back by assignment is refused", async () => {
		await make();
		const kept = api.r;
		delete api.r;
		expect(attempt(() => (api.r = kept))).toMatchObject({ ok: false, code: REFUSED });
		expect(api.r).toBeUndefined();
	});

	it("a retired node put back under another key is refused", async () => {
		await make();
		const kept = api.r.box.h;
		delete api.r.box.h;
		expect(attempt(() => (api.r.box.mid.h2 = kept))).toMatchObject({ ok: false, code: REFUSED });
		expect(api.r.box.mid.h2).toBeUndefined();
	});

	it("a retired node put back with Object.defineProperty is refused", async () => {
		await make();
		const kept = api.r.box.h;
		delete api.r.box.h;
		const answer = attempt(() =>
			Reflect.defineProperty(api.r.box, "h", { __proto__: null, value: kept, writable: true, enumerable: true, configurable: true })
		);
		expect(answer.ok).toBe(false);
		expect(answer.code).toBe(REFUSED);
		expect(api.r.box.h).toBeUndefined();
	});

	it("a retired node put back into an array is refused", async () => {
		await make();
		const kept = api.r.box.h;
		delete api.r.box.h;
		api.r.list = [];
		expect(attempt(() => (api.r.list[0] = kept))).toMatchObject({ ok: false, code: REFUSED });
		expect(api.r.list[0]).toBeUndefined();
	});

	it("module code's put-back is refused", async () => {
		await make();
		await api.r.act.keep();
		await api.r.act.del();
		expect(attempt(() => api.r.act.restore())).toMatchObject({ ok: false, code: REFUSED });
		expect(api.r.box.h).toBeUndefined();
	});

	it("a put-back across a reload is refused", async () => {
		await make();
		const kept = api.r.box.h;
		delete api.r.box.h;
		await api.slothlet.api.reload("r");
		await api.r.box;
		expect(attempt(() => (api.r.box.h = kept))).toMatchObject({ ok: false, code: REFUSED });
		expect(api.r.box.h).toBeUndefined();
	});

	it("a fresh value at the key works", async () => {
		await make();
		delete api.r.box.h;
		api.r.box.h = { t: 9 };
		expect(api.r.box.h.t).toBe(9);
	});

	it("module code's fresh value works", async () => {
		await make();
		await api.r.act.del();
		await api.r.act.restoreDifferent();
		expect(api.r.box.h.t).toBe(9);
		expect(api.r.box.mid.leaf.t).toBe(9);
	});

	it("move then delete keeps the node live at the key it was placed at", async () => {
		await make();
		const kept = api.r.box.h;
		api.r.box.mid.leaf2 = api.r.box.h;
		delete api.r.box.h;
		expect(api.r.box.h).toBeUndefined();
		expect(api.r.box.mid.leaf2).toBe(kept);
		expect(api.r.box.mid.leaf2.t).toBe(7);
	});

	it("delete then move is refused", async () => {
		await make();
		const kept = api.r.box.h;
		delete api.r.box.h;
		expect(attempt(() => (api.r.box.mid.leaf2 = kept))).toMatchObject({ ok: false, code: REFUSED });
		expect(api.r.box.mid.leaf2).toBeUndefined();
	});

	it("a delete and a refused put-back announce no impl:* events", async () => {
		await make();
		const seen = [];
		for (const kind of ["impl:created", "impl:changed", "impl:removed", "impl:collision"]) {
			api.slothlet.lifecycle.on(kind, () => {
				seen.push(kind);
			});
		}
		const kept = api.r.box.h;
		delete api.r.box.h;
		attempt(() => (api.r.box.h = kept));
		expect(seen).toEqual([]);
	});
});

describe.each(getMatrixConfigs())("the removal retires what the delete took off ($name)", ({ config }) => {
	let api;

	afterEach(async () => {
		if (api) await api.shutdown();
		api = null;
	});

	/**
	 * Build the instance and load every node the rows read and write, so a delete lands on a loaded node in
	 * lazy mode the way it lands in eager mode.
	 * @returns {Promise<object>} The api.
	 */
	async function make() {
		api = await slothlet({ ...config, base: ROOT, silent: true });
		await api.r;
		await api.r.box;
		await api.r.box.h;
		await api.r.box.mid.leaf;
		await api.r.act;
		return api;
	}

	it("a module node a delete took off is retired by remove()", async () => {
		await make();
		const kept = api.r.box;
		delete api.r.box;
		await api.slothlet.api.remove("r");
		expect(attempt(() => kept.h)).toEqual({ ok: true, value: undefined });
	});

	it("a node held at another key the delete left live is retired by remove()", async () => {
		await make();
		const kept = api.r.box.h;
		api.r.box.mid.leaf2 = api.r.box.h;
		delete api.r.box.h;
		expect(api.r.box.mid.leaf2.t).toBe(7);
		await api.slothlet.api.remove("r");
		expect(attempt(() => kept.t)).toEqual({ ok: true, value: 7 });
	});

	it("a lazy put-back after a delete is refused, and does not overflow (#1816)", async () => {
		if (config.mode !== "lazy") return;
		api = await slothlet({ ...config, base: ROOT, silent: true });
		await api.r;
		const kept = api.r.box.h;
		delete api.r.box.h;
		expect(attempt(() => (api.r.box.h = kept))).toMatchObject({ ok: false, code: REFUSED });
	});
});

describe.each(getMatrixConfigs())("a put-back of a fresh value keeps the member's standing ($name)", ({ config }) => {
	let api;

	afterEach(async () => {
		if (api) await api.shutdown();
		api = null;
	});

	/**
	 * The instance behind the api.
	 * @param {object} built - The api proxy.
	 * @returns {object} The Slothlet instance.
	 */
	function instanceOf(built) {
		const wrapper = resolveWrapper(built.r);
		if (!wrapper) throw new Error("resolveWrapper(api.r) returned null");
		return wrapper.____slothlet;
	}

	it("a deny under the member holds before the delete, and the held reference reads as after remove() after it", async () => {
		api = await slothlet({
			...config,
			base: ROOT,
			silent: true,
			permissions: {
				policy: "allow",
				rules: [{ caller: "reader.**", target: "r.box.h.t", effect: "deny" }]
			}
		});
		await api.r;
		await api.r.box;
		await api.r.box.h;
		await api.slothlet.api.add("reader", path.join(ROOT, "reader"), { id: "reader" });
		await api.reader.probe;
		// The host reads as it does; the reader module's read is the one the deny covers.
		expect(api.r.box.h.t).toBe(7);
		const denied = async () => {
			try {
				await api.reader.probe.t();
				return false;
			} catch (error) {
				return error?.code === "PERMISSION_DENIED" || /PERMISSION_DENIED/.test(String(error?.message));
			}
		};
		expect(await denied()).toBe(true);
		const kept = api.r.box.h;
		delete api.r.box.h;
		// The member is gone from the tree; the held reference reads as after remove().
		expect(attempt(() => kept.t)).toEqual({ ok: true, value: 7 });
		expect(api.r.box.h).toBeUndefined();
	});

	it("the member's file standing goes with the delete and does not come back", async () => {
		api = await slothlet({ ...config, base: ROOT, silent: true, permissions: { policy: "allow" } });
		await api.r;
		await api.r.box;
		await api.r.box.h;
		const sl = instanceOf(api);
		const before = leafFileRegistryCount(sl, BOX_FILE);
		expect(before).toBeGreaterThan(0);
		const kept = api.r.box.h;
		delete api.r.box.h;
		const taken = leafFileRegistryCount(sl, BOX_FILE);
		expect(taken).toBeLessThan(before);
		expect(attempt(() => (api.r.box.h = kept))).toMatchObject({ ok: false, code: REFUSED });
		expect(leafFileRegistryCount(sl, BOX_FILE)).toBe(taken);
	});
});

describe.each(getMatrixConfigs())("deletes and fresh stores at a key stay bounded ($name)", ({ config }) => {
	let api;

	afterEach(async () => {
		if (api) await api.shutdown();
		api = null;
	});

	it("10,000 delete and fresh-store cycles leave the registries at a fixed bound", async () => {
		api = await slothlet({ ...config, base: ROOT, silent: true });
		await api.r;
		await api.r.box;
		const sl = resolveWrapper(api.r)?.____slothlet;
		const baseline = leafFileRegistryCount(sl, BOX_FILE);
		expect(baseline).toBeGreaterThan(0);
		const fresh = () => ({ t: 1 });
		for (let index = 0; index < 10000; index++) {
			api.r.cycle = fresh();
			delete api.r.cycle;
		}
		const boxWrapper = resolveWrapper(api.r.box);
		const userAssigned = boxWrapper?.____slothletInternal.userAssignedKeys?.size ?? 0;
		expect(userAssigned).toBeLessThanOrEqual(2);
		// The cycles are bounded by the baseline: a plain fresh store registers nothing
		// against the node's file, and a delete releases what its take-off registered.
		expect(leafFileRegistryCount(sl, BOX_FILE)).toBe(baseline);
		await api.shutdown();
	});
});
