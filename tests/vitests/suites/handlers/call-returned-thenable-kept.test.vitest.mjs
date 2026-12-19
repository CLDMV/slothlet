/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/handlers/call-returned-thenable-kept.test.vitest.mjs
 *	@Date: 2026-12-18T05:48:00-08:00 (1797601680)
 *	@Author: Shinrai
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T22:37:29-08:00 (1797662249)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A call whose leaf returns a hand-written thenable hands the caller the object itself (#1369).
 *
 * @description
 * Fixture `api_test_1369_returned_builder`: module `q`'s leaves are plain functions returning objects that
 * carry a `then` and members of their own — a builder with chaining members and a `started` flag, a plain
 * thenable, one that rejects, one that never settles — plus the `getter` module's thenable whose `then` is
 * a getter and the native-Promise (`q/native`) and `async` controls. As in plain JS, the caller gets the
 * object the leaf returned: its own members answer, the query starts (and `then` is read and called) only
 * when somebody awaits.
 *
 * The deferral is scoped to the calls no hooks take — the ordinary path and lazy's waiting path. A call with
 * around hooks keeps the immediate reaction the around contract pins (#607: the recording views, the kind
 * preservation and the failure sources of a thenable that passes hooks), so the issue's sync-around-hook
 * repro keeps its current shape there.
 *
 * The native-Promise and `async` leaves are controls: a caller who contracted a promise keeps getting one.
 *
 * @module tests/vitests/suites/handlers/call-returned-thenable-kept
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

const FIXTURE = path.resolve("api_tests/api_test_1369_returned_builder");

describe.each(getMatrixConfigs({}))("call-returned thenable kept (#1369): Config: $name", ({ config }) => {
	let api;

	afterEach(async () => {
		if (api) await api.shutdown();
		api = null;
	});

	/**
	 * Load the fixture api.
	 * @returns {Promise<object>} The composed api.
	 */
	async function load() {
		api = await slothlet({ ...config, base: FIXTURE, silent: true });
		return api;
	}

	it("a hand-written thenable's own methods answer on what the call hands back", async () => {
		await load();
		expect(typeof api.q.own().where).toBe("function");
		expect(typeof api.q.own().then).toBe("function");
	});

	it("the thenable's then is neither read nor called during the call — plain JS order", async () => {
		await load();
		const order = [];
		const made = await (async () => {
			const held = api.getter.thenable(order);
			order.push("after-call");
			return held;
		})();
		expect(order).toEqual(["after-call", "read-then", "then"]);
		expect(await made).toBe(1);
	});

	it("the call hands back the object, and the query starts only at the await", async () => {
		await load();
		const order = [];
		const builder = api.q.rows(order);
		expect(builder.started).toBe(false);
		expect(await builder).toEqual(["r1", "r2"]);
		expect(order).toEqual(["query"]);
	});

	it("a chained builder keeps its methods and runs at the await", async () => {
		await load();
		expect(await api.q.rows().where("id", 1).limit(10)).toEqual(["r1", "r2"]);
	});

	it("await still resolves the settled value", async () => {
		await load();
		expect(await api.q.own()).toBe(1);
		expect(await api.q.value(2)).toBe(2);
	});

	it("a rejection is still delivered at the await", async () => {
		await load();
		const reason = new Error("rejected");
		await expect(api.q.rejects(reason)).rejects.toBe(reason);
	});

	it("a thenable that never calls back stays pending", async () => {
		await load();
		const outcome = await Promise.race([api.q.never(), new Promise((resolve) => setTimeout(() => resolve("pending"), 25))]);
		expect(outcome).toBe("pending");
	});

	it("control: a native Promise result is handed back as a Promise", async () => {
		await load();
		expect(api.q.native(7)).toBeInstanceOf(Promise);
		expect(await api.q.native(7)).toBe(7);
	});

	it("control: an async leaf resolves to its value", async () => {
		await load();
		expect(await api.async.leaf(3)).toBe(3);
	});

	it("a method that returns the object chains on the hand-out itself, as plain JS does", async () => {
		await load();
		const r = api.q.own();
		expect(r.where()).toBe(r);
	});

	it("the constructor is handed on unbound, so its name is the class's", async () => {
		await load();
		const r = api.q.klass();
		expect(r.constructor.name).toBe("B");
	});

	it("repeated calls handing the same thenable hand back the same view", async () => {
		await load();
		await api.thief.getThen();
		expect(api.thief.getThen()).toBe(api.thief.getThen());
	});
});

describe.each(getMatrixConfigs({ hook: { enabled: true } }))(
	"call-returned thenable kept with hooks (#1369): Config: $name",
	({ config }) => {
		let api;

		afterEach(async () => {
			if (api) await api.shutdown();
			api = null;
		});

		/**
		 * Load the fixture api.
		 * @returns {Promise<object>} The composed api.
		 */
		async function load() {
			api = await slothlet({ ...config, base: FIXTURE, silent: true });
			return api;
		}

		it("a before hook fires once, during the call", async () => {
			await load();
			const fired = [];
			api.slothlet.hook.on("q.own:before", () => fired.push("before"));
			const r = api.q.own();
			expect(fired).toEqual(["before"]);
			expect(await r).toBe(1);
			expect(fired).toEqual(["before"]);
		});

		it("an after hook fires once, at the await, with the settled value", async () => {
			await load();
			const fired = [];
			api.slothlet.hook.on("q.own:after", ({ result }) => fired.push(result));
			const r = api.q.own();
			expect(fired).toEqual([]);
			expect(await r).toBe(1);
			expect(fired).toEqual([1]);
		});

		it("an always hook fires once, at the await", async () => {
			await load();
			const fired = [];
			api.slothlet.hook.on("q.own:always", () => fired.push("always"));
			const r = api.q.own();
			expect(fired).toEqual([]);
			expect(await r).toBe(1);
			expect(fired).toEqual(["always"]);
		});

		it("a result nobody awaits fires neither its after nor its always hooks", async () => {
			await load();
			const fired = [];
			api.slothlet.hook.on("q.own:after", () => fired.push("after"));
			api.slothlet.hook.on("q.own:always", () => fired.push("always"));
			api.q.own();
			await new Promise((resolve) => setTimeout(resolve, 25));
			expect(fired).toEqual([]);
		});

		it("awaiting a chained hand-out runs its always hook once", async () => {
			await load();
			const fired = [];
			api.slothlet.hook.on("thief.chain:always", () => fired.push("always"));
			expect(await api.thief.chain().where()).toBe("chained");
			expect(fired).toEqual(["always"]);
		});

		it.todo("an around hook keeps the immediate reaction: the call hands back a Promise, as today (#1369 — the design sits with the user)");
	}
);
