/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-instance-second-key.test.vitest.mjs
 *	@Date: 2026-12-27T15:33:05-08:00 (1798414385)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T15:33:05-08:00 (1798414385)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A node of the instance a run stores under a key meets the key's write and read rules as well as its own, as
 * it does outside a run.
 *
 * Fixture: `api_tests/api_test_run_second_key`.
 * @module tests/vitests/suites/context/run-instance-second-key
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const BASE = path.resolve(import.meta.dirname, "../../../../api_tests/api_test_run_second_key/api");

const CONFIGS = [
	{ mode: "eager", runtime: "async" },
	{ mode: "lazy", runtime: "live" }
];

const booted = [];

describe.each(CONFIGS)("a node of the instance at a root key ($mode, $runtime)", (config) => {
	afterEach(async () => {
		for (const api of booted.splice(0)) await api.slothlet.shutdown();
	});

	const boot = async (denied) => {
		const api = await slothlet({
			base: BASE,
			mode: config.mode,
			runtime: config.runtime,
			silent: true,
			permissions: {
				mode: "on",
				policy: "allow",
				rules: [
					{ caller: "writer.**", target: "**:write", effect: "allow" },
					{ caller: "writer.**", target: denied, effect: "deny" }
				]
			}
		});
		booted.push(api);
		await api.data.ready();
		return api;
	};
	const full = (api, body) => api.slothlet.context.run.self({}, body);
	const store = (view) => {
		view.x = view.data.box;
	};
	const attempt = async (call) => {
		try {
			await call();
			return "made";
		} catch (error) {
			return error.code ?? String(error);
		}
	};
	const WHERE = {
		"outside a run": async (api, body) => {
			store(api);
			return body(api);
		},
		"in a run": (api, body) =>
			full(api, (view) => {
				store(view);
				return body(view);
			}),
		"in a nested run": (api, body) =>
			full(api, (outer) => {
				store(outer);
				return full(api, body);
			}),
		"in a run, stored before it": (api, body) => {
			store(api);
			return full(api, body);
		}
	};

	describe.each(Object.keys(WHERE))("%s", (where) => {
		it.each(["write", "define", "remove"])("refuses %s at x when x is denied", async (change) => {
			const got = await WHERE[where](await boot("x.**:write"), async (view) => [
				await attempt(() => view.writer[change]("x")),
				JSON.stringify(view.x),
				JSON.stringify(view.data.box)
			]);
			const same = JSON.stringify({ n: 1, inner: { n: 1 } });
			expect(got).toEqual(["PERMISSION_DENIED", same, same]);
		});

		it("answers a read at x when x is denied for reading", async () => {
			const got = await WHERE[where](await boot("x.**:read"), (view) => attempt(() => view.writer.read("x")));
			expect(got).toBe("PERMISSION_DENIED");
		});
	});
});
