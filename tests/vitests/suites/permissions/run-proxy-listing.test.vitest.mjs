/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/run-proxy-listing.test.vitest.mjs
 *	@Date: 2026-12-27T19:39:09-08:00 (1798429149)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T19:39:09-08:00 (1798429149)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A Proxy a full run stored is listed and serialised in the run as one the host assigned outside a run is,
 * under a deny on a member of it (#2528).
 *
 * Fixture: `api_tests/api_test_run_proxy_listing`.
 */
import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const BASE = path.resolve(import.meta.dirname, "../../../../api_tests/api_test_run_proxy_listing/api");

const CONFIGS = [
	{ mode: "eager", runtime: "async" },
	{ mode: "lazy", runtime: "async" },
	{ mode: "eager", runtime: "live" },
	{ mode: "lazy", runtime: "live" }
];

const data = () => ({ k: 1, deep: { x: 1, z: { y: 2 } } });

// Where the value is stored, the value, the path of the Proxy and the member of it the deny is on.
const SHAPES = [
	{ name: "a Proxy over an object", slot: "rooty", make: () => new Proxy(data(), {}), at: "rooty", member: "deep" },
	{
		name: "a Proxy with traps",
		slot: "rooty",
		make: () =>
			new Proxy(data(), {
				ownKeys: (target) => Reflect.ownKeys(target),
				get: (target, key, receiver) => Reflect.get(target, key, receiver),
				getOwnPropertyDescriptor: (target, key) => Reflect.getOwnPropertyDescriptor(target, key)
			}),
		at: "rooty",
		member: "deep"
	},
	{
		name: "a Proxy over a function",
		slot: "rooty",
		make: () =>
			new Proxy(
				Object.assign(function held() {}, data()),
				{}
			),
		at: "rooty",
		member: "deep"
	},
	// A Proxy inside a plain object is not held as it is: the deny covers what is beneath the member.
	{ name: "a Proxy inside a plain object", slot: "rooty", make: () => ({ p: new Proxy(data(), {}) }), at: "rooty.p", member: "deep" }
];

/**
 * Assign a value at a dotted path of an api or a run's view.
 * @param {object} root - The api or view.
 * @param {string} dotted - The path.
 * @param {*} value - The value.
 */
function assign(root, dotted, value) {
	const names = dotted.split(".");
	const last = names.pop();
	names.reduce((held, key) => held[key], root)[last] = value;
}

describe.each(CONFIGS)("a Proxy a full run stored — $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	/**
	 * Load the fixture with one deny for the caller `other`.
	 * @param {string} target - The target the deny is for.
	 * @returns {Promise<void>}
	 */
	async function load(target) {
		api = await slothlet({
			base: BASE,
			mode,
			runtime,
			silent: true,
			scope: { isolation: "full" },
			permissions: { mode: "on", policy: "allow", rules: [{ caller: "other.**", target, effect: "deny" }] }
		});
		await api.other.ready();
		await api.mod.ready();
	}

	/**
	 * What the caller `other` makes of the Proxy and of its member.
	 * @param {object} reader - The api, or the run's view.
	 * @param {{at: string, member: string}} shape - The shape.
	 * @returns {Promise<object>} The answers.
	 */
	async function observe(reader, { at, member }) {
		return {
			proxy: JSON.parse(await reader.other.observe(at, member)),
			member: JSON.parse(await reader.other.observe(`${at}.${member}`, "z"))
		};
	}

	it.each(SHAPES)("answers for $name under a deny on its member as it does outside a run", async (shape) => {
		const target = `${shape.at}.${shape.member}`;
		await load(target);
		const inside = await api.slothlet.context.run.self({}, async (view) => {
			assign(view, shape.slot, shape.make());
			return observe(view, shape);
		});
		await api.slothlet.shutdown();
		await load(target);
		assign(api, shape.slot, shape.make());
		expect(inside).toEqual(await observe(api, shape));
	});
});
