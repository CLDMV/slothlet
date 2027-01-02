/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/handlers/call-returned-thenable-outcome.test.vitest.mjs
 *	@Date: 2026-12-25T10:30:19-08:00 (1798223419)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T10:30:19-08:00 (1798223419)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Every settlement of a handed-back thenable answers what the call's hooks made of it, and the
 * hand-out's members and shape are the object's own (#1369).
 *
 * @module tests/vitests/suites/handlers/call-returned-thenable-outcome
 */

import path from "node:path";
import util from "node:util";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

const FIXTURE = path.resolve("api_tests/api_test_1369_returned_builder");

/** The around hook that passes the call through, and none. */
const AROUND = [
	["no around hook", () => {}],
	["an around hook", (api, leaf) => api.slothlet.hook.on(`o.${leaf}:around`, ({ next }) => next())]
];

/**
 * How an await of a promise-like ended.
 * @param {object} made - The thenable.
 * @returns {Promise<Array<*>>} `["value", value]` or `["threw", message]`.
 */
const ended = async (made) => {
	try {
		return ["value", await made];
	} catch (error) {
		return ["threw", error.message];
	}
};

describe.each(getMatrixConfigs({ hook: { enabled: true } }))("call-returned thenable outcome (#1369): Config: $name", ({ config }) => {
	let api;

	afterEach(async () => {
		if (api) await api.shutdown();
		api = null;
	});

	/**
	 * Load the fixture api.
	 * @param {object} [extra] - Config to add.
	 * @returns {Promise<object>} The composed api.
	 */
	async function load(extra) {
		api = await slothlet({ ...config, ...extra, base: FIXTURE, silent: true });
		return api;
	}

	describe.each(AROUND)("with %s", (_name, around) => {
		/**
		 * Load, and put an after hook that drops the secret on a leaf.
		 * @param {string} leaf - The leaf of `o`.
		 * @returns {Promise<void>}
		 */
		async function dropping(leaf) {
			await load();
			api.slothlet.hook.on(`o.${leaf}:after`, ({ result }) => ({ user: result.user }));
			around(api, leaf);
		}

		it("a second await gives what the after hook made of the result", async () => {
			await dropping("row");
			const made = api.o.row();
			expect(await made).toEqual({ user: "u" });
			expect(await made).toEqual({ user: "u" });
		});

		it("Promise.all of one hand-out twice gives the replacement twice", async () => {
			await dropping("row");
			const made = api.o.row();
			expect(await Promise.all([made, made])).toEqual([{ user: "u" }, { user: "u" }]);
		});

		it("two then calls get the replacement", async () => {
			await dropping("row");
			const made = api.o.row();
			const got = [];
			made.then((value) => got.push(value));
			made.then((value) => got.push(value));
			expect(got).toEqual([{ user: "u" }, { user: "u" }]);
		});

		it("a hook that refuses by throwing refuses every await", async () => {
			await load();
			api.slothlet.hook.on("o.row:after", () => {
				throw new Error("refused");
			});
			around(api, "row");
			const made = api.o.row();
			expect(await ended(made)).toEqual(["threw", "refused"]);
			expect(await ended(made)).toEqual(["threw", "refused"]);
		});

		it("errors suppress: a recovered rejection is recovered at every await", async () => {
			await load({ hook: { enabled: true, errors: "suppress" } });
			api.slothlet.hook.on("o.rejecting:after", () => {});
			around(api, "rejecting");
			const made = api.o.rejecting(new Error("no"));
			expect(await ended(made)).toEqual(["value", undefined]);
			expect(await ended(made)).toEqual(["value", undefined]);
		});

		it("a then that throws on its second call still gives the replacement", async () => {
			await dropping("thenOnce");
			const made = api.o.thenOnce();
			expect(await ended(made)).toEqual(["value", { user: "u" }]);
			expect(await ended(made)).toEqual(["value", { user: "u" }]);
		});

		it("a then getter that throws on its second read still gives the replacement", async () => {
			await dropping("getterOnce");
			const made = api.o.getterOnce();
			expect(await ended(made)).toEqual(["value", { user: "u" }]);
			expect(await ended(made)).toEqual(["value", { user: "u" }]);
		});

		it("a then that calls back and then throws calls the caller back once per call", async () => {
			await dropping("resolvesAndThrows");
			const made = api.o.resolvesAndThrows();
			const got = [];
			for (let at = 0; at < 2; at++) {
				expect(() => made.then((value) => got.push(value))).toThrow("after resolve");
			}
			expect(got).toEqual([{ user: "u" }, { user: "u" }]);
		});

		it("with no hook changing it, each await gives what the object's then gives", async () => {
			await load();
			api.slothlet.hook.on("o.counting:after", () => {});
			around(api, "counting");
			const made = api.o.counting();
			expect([await made, await made]).toEqual([1, 2]);
		});
	});

	it("an object whose then getter answers no function settles with what the after hook made of it", async () => {
		await load();
		api.slothlet.hook.on("o.odd:after", () => "R");
		const made = api.o.odd();
		expect(await made).toBe("R");
		expect(await made).toBe("R");
	});

	it("an accessor can be defined on a hand-out", async () => {
		await load();
		const made = api.o.open();
		Object.defineProperty(made, "x", { get: () => 4, configurable: true });
		expect(made.x).toBe(4);
		expect(Object.getOwnPropertyDescriptor(made, "x").get()).toBe(4);
	});

	it("an accessor of a sealed hand-out keeps its own get", async () => {
		await load();
		const made = api.o.open();
		Object.seal(made);
		const own = Object.getOwnPropertyDescriptor(made, "me");
		expect(() => Object.defineProperty(made, "me", own)).not.toThrow();
		expect(own.get.call(made)).toBe(made);
	});

	it("inspecting a hand-out shows the object", async () => {
		await load();
		expect(util.inspect(api.o.open())).toBe(
			util.inspect((await import("../../../../api_tests/api_test_1369_returned_builder/o.mjs")).open())
		);
	});

	it("a method of a class written as a function runs on the object", async () => {
		await load();
		const made = api.o.queue();
		expect(made.push(1)).toBe(made);
		expect(made.size()).toBe(1);
		expect(await made).toBe(1);
	});

	it("writing to an object that inherits from a hand-out writes into that object", async () => {
		await load();
		const made = api.o.open();
		const child = Object.create(made);
		child.a = 77;
		expect(Object.hasOwn(child, "a")).toBe(true);
		expect(made.a).toBe(1);
		expect(child.me).toBe(child);
	});

	it("listing the keys of a hand-out runs no after hook", async () => {
		await load();
		let ran = 0;
		api.slothlet.hook.on("o.open:after", () => {
			ran++;
		});
		const made = api.o.open();
		made.then = 1;
		Object.freeze(made);
		expect(Object.keys(made)).toEqual(["a", "me", "then"]);
		expect(ran).toBe(0);
	});
});
