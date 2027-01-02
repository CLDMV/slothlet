/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/instance-member-code-caller.test.vitest.mjs
 *	@Date: 2026-12-28T05:02:41-08:00 (1798462961)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-28T05:02:41-08:00 (1798462961)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Who the code of a member runs as, for members of a class instance, a function and an array.
 *
 * @description
 * A class instance's members run as the node the instance sits behind, at any depth below it: a deny on that node
 * refuses what they call. A member of an exported function or array runs as the function or array, and a deny on the
 * member's own path refuses it too. A member written from outside runs as its own path. Eager and lazy; async and live.
 * @module tests/vitests/suites/permissions/instance-member-code-caller
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const BASE = resolve("api_tests/api_test_instance_member_code_caller/api");

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

const instances = [];
afterEach(async () => {
	while (instances.length) await instances.pop().shutdown();
});

/**
 * Build an instance whose rules deny each of the named callers the leaf the members call.
 * @param {object} config - The mode and the runtime.
 * @param {...string} callers - The denied callers.
 * @returns {Promise<object>} The api.
 */
async function boot(config, ...callers) {
	const api = await slothlet({
		base: BASE,
		...config,
		silent: true,
		permissions: { mode: "on", policy: "allow", rules: callers.map((caller) => ({ caller, target: "hop.**", effect: "deny" })) }
	});
	instances.push(api);
	return api;
}

/**
 * What a call answers, or the code it is refused with.
 * @param {() => *} call - The call.
 * @returns {Promise<*>} The answer or the code.
 */
async function outcome(call) {
	try {
		return await call();
	} catch (error) {
		return error.code ?? error.message;
	}
}

/**
 * The same call made by the host, by a module and by the host inside a run.
 * @param {object} api - The instance.
 * @param {(root: object) => *} call - The call, on the root it is given.
 * @returns {Promise<object>} What each answered.
 */
async function callers(api, call) {
	return {
		host: await outcome(() => call(api)),
		module: await outcome(() => api.user.go(call)),
		run: await outcome(() => api.slothlet.context.run({}, async () => call(api)))
	};
}

/**
 * One answer for every caller.
 * @param {*} answer - The answer.
 * @returns {object} The answers.
 */
const all = (answer) => ({ host: answer, module: answer, run: answer });

/**
 * The members of the class instance that sit below its own members.
 */
const BELOW = [
	["a method of an object a getter returns", async (root) => (await root.k.gf).f()],
	["a method of an object a getter returns, called by path", (root) => root.k.gf.f()],
	[
		"the constructor of a class it holds",
		async (root) => {
			const Made = await root.k.Made;
			return new Made().at;
		}
	],
	[
		"a method of what a class it holds makes",
		async (root) => {
			const Held = await root.k.Held;
			return new Held().m();
		}
	],
	["a static method of a class it holds", (root) => root.k.Held.stat()],
	["a getter on an object it holds", async (root) => await (await root.k.data).dg],
	["a method of a Proxy it holds", (root) => root.k.po.f()]
];

/**
 * The members of the function and the array.
 */
const FUNCTION_MEMBERS = [
	["fnn", "fnn.now", (root) => root.fnn.now()],
	["fnn", "fnn.timer", (root) => root.fnn.timer()],
	["arrn", "arrn.0", async (root) => (await root.arrn)[0]()],
	["arrn", "arrn.1.x", async (root) => (await root.arrn)[1].x()]
];

describe.each(CONFIGS)("who a member's code runs as, $mode/$runtime", (config) => {
	describe.each(BELOW)("%s", (_name, call) => {
		it("runs as the instance's node", async () => {
			expect(await callers(await boot(config), call)).toEqual(all("k"));
		});

		it("is refused under a deny on the instance's node", async () => {
			expect(await callers(await boot(config, "k"), call)).toEqual(all("PERMISSION_DENIED"));
		});

		it("runs as the instance's node in a run opened inside a run", async () => {
			const api = await boot(config);
			const nested = () => api.slothlet.context.run({}, () => api.slothlet.context.run({}, async () => call(api)));
			expect(await outcome(nested)).toEqual("k");
		});
	});

	describe.each(FUNCTION_MEMBERS)("%s, member %s", (node, member, call) => {
		it("is named as the node it belongs to", async () => {
			expect(await callers(await boot(config), call)).toEqual(all(node));
		});

		it("is refused under a deny on the node", async () => {
			expect(await callers(await boot(config, node), call)).toEqual(all("PERMISSION_DENIED"));
		});

		it("is refused under a deny on the member", async () => {
			expect(await callers(await boot(config, member), call)).toEqual(all("PERMISSION_DENIED"));
		});
	});

	describe("a member written from outside the file", () => {
		it("defined by a module, runs as its own path", async () => {
			const call = (root) => root.plain.added();
			const free = await boot(config, "plain");
			await free.user.define(["plain"], "added");
			expect(await outcome(() => call(free))).toEqual("plain.added");

			const denied = await boot(config, "plain.added");
			await denied.user.define(["plain"], "added");
			expect(await outcome(() => call(denied))).toEqual("PERMISSION_DENIED");
		});

		it("assigned by the host, runs as its own path", async () => {
			const write = async (api) => {
				const node = await api.fnn;
				node.added = () => api.hop.who();
			};
			const free = await boot(config, "fnn");
			await write(free);
			expect(await outcome(() => free.fnn.added())).toEqual("fnn.added");

			const denied = await boot(config, "fnn.added");
			await write(denied);
			expect(await outcome(() => denied.fnn.added())).toEqual("PERMISSION_DENIED");
		});
	});
});
