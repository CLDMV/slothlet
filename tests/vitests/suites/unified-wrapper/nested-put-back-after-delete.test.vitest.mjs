/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/unified-wrapper/nested-put-back-after-delete.test.vitest.mjs
 *	@Date: 2026-12-20T03:21:21-08:00 (1797765681)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T03:33:42-08:00 (1797766422)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A member below the root that a delete took off reads whole again when it is put back (#1790).
 *
 * @description
 * Fixture `api_test_1790_nested_put_back`: `r/box.mjs` exports the nested shapes (`box.h` two below the root,
 * `box.mid.leaf` three below it), and `r/act.mjs` holds, deletes and puts the members back as module code does.
 *
 * A delete by code takes the node off the tree without wiping it, so the object put back — the same one the
 * delete took off, held since — reads exactly as it did, members included, as plain JavaScript reads it. This
 * is what a put-back at the root already reads as: the root's delete takes the member off without touching the
 * node it held. A different object put back reads as the new one. Module code's put-back reads the same way,
 * and so does one made after a reload.
 *
 * The take-off still releases the member's permission standing (#1236): while it is off the tree its file
 * references are out of the index, and a put-back restores them, so a deny under the member holds before and
 * after. Nested writes, deletes and put-backs announce no `impl:*` events, as [LIFECYCLE.md](../../../../docs/LIFECYCLE.md)
 * reads for them.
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

describe.each(getMatrixConfigs())("a member put back after a delete ($name)", ({ config }) => {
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

	it("a member two below the root put back reads as it did", async () => {
		await make();
		const kept = api.r.box.h;
		delete api.r.box.h;
		api.r.box.h = kept;
		expect(api.r.box.h).toBe(kept);
		expect(api.r.box.h.t).toBe(7);
	});

	it("a member three below the root put back reads as it did", async () => {
		await make();
		const kept = api.r.box.mid.leaf;
		delete api.r.box.mid.leaf;
		api.r.box.mid.leaf = kept;
		expect(api.r.box.mid.leaf).toBe(kept);
		expect(api.r.box.mid.leaf.t).toBe(7);
	});

	it("a member at the root put back reads as it did", async () => {
		await make();
		const kept = api.r;
		delete api.r;
		api.r = kept;
		expect(api.r).toBe(kept);
		expect(api.r.box.h.t).toBe(7);
	});

	it("a different object put back reads as the new one", async () => {
		await make();
		delete api.r.box.h;
		api.r.box.h = { t: 9 };
		expect(api.r.box.h.t).toBe(9);
	});

	it("module code's put-back reads as it did", async () => {
		await make();
		await api.r.act.keep();
		await api.r.act.del();
		await api.r.act.restore();
		expect(api.r.box.h.t).toBe(7);
		expect(api.r.box.mid.leaf.t).toBe(7);
	});

	it("module code's put-back of a different object reads as the new one", async () => {
		await make();
		await api.r.act.del();
		await api.r.act.restoreDifferent();
		expect(api.r.box.h.t).toBe(9);
	});

	it("a put-back across a reload reads as it did", async () => {
		await make();
		const kept = api.r.box.h;
		delete api.r.box.h;
		await api.slothlet.api.reload("r");
		await api.r.box;
		api.r.box.h = kept;
		expect(api.r.box.h).toBe(kept);
		expect(api.r.box.h.t).toBe(7);
	});

	it("a delete and a put-back announce no impl:* events", async () => {
		await make();
		const seen = [];
		for (const kind of ["impl:created", "impl:changed", "impl:removed", "impl:collision"]) {
			api.slothlet.lifecycle.on(kind, () => {
				seen.push(kind);
			});
		}
		const kept = api.r.box.h;
		delete api.r.box.h;
		api.r.box.h = kept;
		expect(seen).toEqual([]);
	});
});

describe.each(getMatrixConfigs())("a put-back restores the member's standing ($name)", ({ config }) => {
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

	it("a deny under the member holds before and after the put-back", async () => {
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
		api.r.box.h = kept;
		expect(await denied()).toBe(true);
	});

	it("the member's file standing goes with the delete and comes back with the put-back", async () => {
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
		api.r.box.h = kept;
		expect(leafFileRegistryCount(sl, BOX_FILE)).toBe(before);
	});
});
