/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/unified-wrapper/sealed-array-delete-keeps-node.test.vitest.mjs
 *	@Date: 2026-12-20T00:00:00-08:00 (1797753600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T00:00:00-08:00 (1797753600)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A named member deleted from a non-extensible array keeps its node whole (#1795).
 *
 * @description
 * Fixture `api_test_1795_sealed_array_delete`: `box/box.mjs` exports `items` (an array to seal and take a
 * named member from), `people` (an array of objects for the position rows) and `other` (a node to put a held
 * member on), and `act/act.mjs` holds, seals, deletes, reads and puts the member back as module code does.
 *
 * The early branch of the delete trap for a non-extensible array answers as the ordinary branch does since
 * #1790: the member's node is taken off the tree without being wiped, so a reference held to it keeps
 * answering as the object does — its own members included — and a put-back on another node reads it whole.
 * A non-extensible array takes no member back, so the put-back on it throws as plain JavaScript throws. A
 * position's wrapper stays only a cache of an element that may have moved (#602), so nothing changes there.
 * The other deletes that take a member on a path of their own — length writes, `pop`, `splice`,
 * `Reflect.deleteProperty`, a run's delete applied to the host — keep what plain JavaScript keeps.
 *
 * @module tests/vitests/suites/unified-wrapper/sealed-array-delete-keeps-node
 */

import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { self } from "@cldmv/slothlet/runtime";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

const ROOT = new URL("../../../../api_tests/api_test_1795_sealed_array_delete", import.meta.url).pathname;

describe.each(getMatrixConfigs())("a named member deleted from a non-extensible array keeps reading ($name)", ({ config }) => {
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
		await api.box;
		await api.box.items;
		await api.box.people;
		await api.box.other;
		await api.act;
		return api;
	}

	it("the member a delete took off the sealed array reads as it did, members included", async () => {
		await make();
		const items = api.box.items;
		items.meta = { note: "kept", inner: { t: 1 } };
		const held = items.meta;
		Object.preventExtensions(items);
		expect(delete items.meta).toBe(true);
		expect(items.meta).toBeUndefined();
		expect(held.note).toBe("kept");
		expect(held.inner.t).toBe(1);
	});

	it("a position element a delete takes out of the sealed array answers as before", async () => {
		await make();
		const people = api.box.people;
		const first = people[0];
		Object.preventExtensions(people);
		expect(delete people[0]).toBe(true);
		expect(people[0]).toBeUndefined();
		expect(people[1].id).toBe("b");
		expect(people.length).toBe(2);
		expect(first.id).toBe("a");
	});

	it("putting the held member back on the non-extensible array throws as plain JS does", async () => {
		await make();
		const items = api.box.items;
		items.meta = { note: "kept" };
		const held = items.meta;
		Object.preventExtensions(items);
		delete items.meta;
		expect(() => {
			items.meta = held;
		}).toThrow(TypeError);
		const plain = [1, 2, 3];
		plain.meta = { note: "kept" };
		Object.preventExtensions(plain);
		delete plain.meta;
		expect(() => {
			plain.meta = held;
		}).toThrow(TypeError);
	});

	it("the held member put on another node reads whole", async () => {
		await make();
		const items = api.box.items;
		items.meta = { note: "kept", inner: { t: 1 } };
		const held = items.meta;
		Object.preventExtensions(items);
		delete items.meta;
		api.box.other.held = held;
		expect(api.box.other.held).toBe(held);
		expect(api.box.other.held.note).toBe("kept");
		expect(api.box.other.held.inner.t).toBe(1);
	});

	it("Reflect.deleteProperty takes a named member the same way", async () => {
		await make();
		const items = api.box.items;
		items.meta = { note: "kept" };
		const held = items.meta;
		Object.preventExtensions(items);
		expect(Reflect.deleteProperty(items, "meta")).toBe(true);
		expect(items.meta).toBeUndefined();
		expect(held.note).toBe("kept");
	});

	it("module code's held member reads after its delete, and its put-back on another node reads whole", async () => {
		await make();
		await api.act.keep();
		await api.act.seal();
		await api.act.del();
		expect(await api.act.read()).toBe("kept");
		await api.act.putOnOther();
		expect(api.box.other.held.note).toBe("kept");
	});

	it("a member the host holds reads after module code deletes it", async () => {
		await make();
		const items = api.box.items;
		items.meta = { note: "kept" };
		const held = items.meta;
		await api.act.seal();
		await api.act.del();
		expect(items.meta).toBeUndefined();
		expect(held.note).toBe("kept");
		api.box.other.held = held;
		expect(api.box.other.held.note).toBe("kept");
	});

	it("a scope's delete of a sealed array's member applied to the host keeps the held member", async () => {
		await make();
		const items = api.box.items;
		items.meta = { note: "kept" };
		const held = items.meta;
		await api.slothlet.context.scope({
			context: {},
			isolation: "partial",
			fn: async () => {
				Object.preventExtensions(self.box.items);
				delete self.box.items.meta;
			}
		});
		expect(items.meta).toBeUndefined();
		expect(held.note).toBe("kept");
	});
});

describe.each(getMatrixConfigs())("the other deletes that take a member keep what plain JS keeps ($name)", ({ config }) => {
	let api;

	afterEach(async () => {
		if (api) await api.shutdown();
		api = null;
	});

	/** Build the instance with every node the rows read and write loaded. @returns {Promise<object>} */
	async function make() {
		api = await slothlet({ ...config, base: ROOT, silent: true });
		await api.box;
		await api.box.items;
		await api.box.people;
		return api;
	}

	it("a length write leaves a named member and its element node as they were", async () => {
		await make();
		const items = api.box.items;
		items.named = { note: "kept" };
		const held = items.named;
		const first = items[0];
		items.length = 0;
		expect(items.length).toBe(0);
		expect(items.named?.note).toBe("kept");
		expect(held.note).toBe("kept");
		expect(first).toBe(1);
	});

	it("pop leaves a named member and its element node as they were", async () => {
		await make();
		const items = api.box.items;
		items.tag = { note: "kept" };
		const held = items.tag;
		const last = items[2];
		items.pop();
		expect(items.length).toBe(2);
		expect(items.tag?.note).toBe("kept");
		expect(held.note).toBe("kept");
		expect(last).toBe(3);
	});

	it("splice leaves a named member and its element node as they were", async () => {
		await make();
		const items = api.box.items;
		items.tag = { note: "kept" };
		const held = items.tag;
		const second = items[1];
		items.splice(0, 1);
		expect(items.tag?.note).toBe("kept");
		expect(held.note).toBe("kept");
		expect(second).toBe(2);
		expect(items[0]).toBe(2);
	});

	it("pop off a sealed array leaves a named member and its element node as they were", async () => {
		await make();
		const people = api.box.people;
		const second = people[1];
		people.meta = { note: "kept" };
		const held = people.meta;
		Object.preventExtensions(people);
		people.pop();
		expect(people.length).toBe(1);
		expect(people.meta?.note).toBe("kept");
		expect(held.note).toBe("kept");
		expect(second.id).toBe("b");
	});

	it("a run's delete leaves the member the host held as it was", async () => {
		await make();
		const items = api.box.items;
		items.tag = { note: "kept" };
		const held = items.tag;
		await api.slothlet.context.run({}, async () => {
			delete self.box.items.tag;
		});
		expect(held.note).toBe("kept");
		expect(items.tag?.note).toBe("kept");
	});
});
