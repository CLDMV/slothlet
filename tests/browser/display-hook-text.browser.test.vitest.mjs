/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/browser/display-hook-text.browser.test.vitest.mjs
 *	@Date: 2026-12-23T21:20:53-08:00 (1798089653)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-24T05:44:54+00:00 (1798091094)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A node's `util.inspect` hook in a browser, which has no print of its own.
 *
 * @description
 * A module that calls the hook is answered a string, never an object, with and without a deny on a member. The host's
 * own call is answered as before: the node's value.
 *
 * @module tests/browser/display-hook-text.browser
 */

import { describe, it, expect } from "vitest";

const FIXTURE = "api_tests/api_test_browser_inspect";
const INSPECT = Symbol.for("nodejs.util.inspect.custom");
const MANIFEST = {
	files: [{ path: "reader.mjs", name: "reader", full: "reader.mjs" }],
	directories: [
		{
			name: "vault",
			path: "vault",
			children: {
				files: ["fn", "inst", "plain"].map((name) => ({ path: `vault/${name}.mjs`, name, full: `${name}.mjs` })),
				directories: []
			}
		}
	]
};

const NODES = ["plain", "fn", "inst"];
const POLICIES = [
	["no deny", []],
	["a deny on a member", NODES.map((name) => ({ caller: "reader.**", target: `vault.${name}.pub`, effect: "deny" }))]
];
const configs = ["eager", "lazy"].flatMap((mode) => POLICIES.map(([label, rules]) => ({ mode, label, rules })));

describe.each(configs)("a display hook in a browser ($mode, $label)", ({ mode, rules }) => {
	/**
	 * A browser-mode api with every node loaded.
	 * @returns {Promise<object>} The api.
	 */
	const boot = async () => {
		const mod = await import("@cldmv/slothlet");
		const slothlet = mod.default ?? mod.slothlet;
		const BASE = new URL(`/${FIXTURE}/`, location.origin).href;
		const api = await slothlet({
			base: BASE,
			loader: { platform: "browser", files: MANIFEST, resolve: ({ path }) => new URL(path, BASE).href },
			mode,
			silent: true,
			permissions: { mode: "on", policy: "allow", rules }
		});
		await api.reader;
		for (const name of NODES) await api.vault[name];
		return api;
	};

	it.each(NODES)("a module's call of the hook of %s is answered a string", async (name) => {
		const api = await boot();
		try {
			const { kind, text } = await api.reader.ask(name);
			expect(kind).toBe("string");
			expect(text).not.toContain("SECRET");
		} finally {
			await api.shutdown();
		}
	});

	it("the host's own call of the hook is answered the value", async () => {
		const api = await boot();
		try {
			const answer = api.vault.plain[INSPECT](2, {});
			expect(typeof answer).toBe("object");
			expect(answer.pub).toBe("SECRET");
		} finally {
			await api.shutdown();
		}
	});
});
