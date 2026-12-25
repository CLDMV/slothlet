/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-arg-module-write.test.vitest.mjs
 *	@Date: 2026-12-18T00:00:00-08:00 (1797580800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T03:48:27-08:00 (1798199307)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What a module's write to an object the host passed in through `api` inside a run does to the host's
 * object (#1368).
 * @description
 * The usual request shape: the host passes an object to one module, a second module reads it back and writes to it.
 * Outside a run the write reaches the host's object. Inside `api.slothlet.context.run()` the write is lost — the
 * host's object keeps the value it had — while passing the same object through the run's own view (`run.self`) keeps
 * the write, as plain JS does.
 *
 * Fixture: `api_tests/api_test_1368_run_arg_write`.
 * @module tests/vitests/suites/run/run-arg-module-write
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const BASE = path.resolve("api_tests/api_test_1368_run_arg_write/api");

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

describe.each(CONFIGS)("a module's write to an object the host passed in through api ($mode, $runtime)", ({ mode, runtime }) => {
	const opened = [];

	afterEach(async () => {
		for (const api of opened.splice(0)) await api.slothlet.shutdown();
	});

	/**
	 * Load the fixture api.
	 * @returns {Promise<object>} The api.
	 */
	async function load() {
		const api = await slothlet({ base: BASE, mode, runtime, silent: true });
		opened.push(api);
		return api;
	}

	it("shows on the instance after the run", async () => {
		const api = await load();
		const req = { n: 1 };
		await api.slothlet.context.run({}, async () => {
			await api.data.keep(req);
			await api.user.change();
		});
		expect(req.n).toBe(5);
	});

	it("a hand-in inside a nested run shows on the instance after both runs", async () => {
		const api = await load();
		const req = { n: 1 };
		await api.slothlet.context.run({}, async () => {
			await api.slothlet.context.run({}, async () => {
				await api.data.keep(req);
			});
			await api.user.change();
		});
		expect(req.n).toBe(5);
	});

	it("the module reads the handed object back as itself", async () => {
		const api = await load();
		const req = { n: 1 };
		await api.slothlet.context.run({}, async () => {
			await api.data.keep(req);
			expect(await api.user.same(req)).toBe(true);
		});
	});

	it("an object kept before the run is the run's to write, not the host's", async () => {
		const api = await load();
		const req = { n: 1 };
		await api.data.keep(req);
		await api.slothlet.context.run({}, async () => {
			await api.user.change();
		});
		expect(req.n).toBe(1);
	});

	it("the nested run reads the handed object back as itself while it is open", async () => {
		const api = await load();
		const req = { n: 1 };
		await api.slothlet.context.run({}, async () => {
			await api.slothlet.context.run({}, async () => {
				await api.data.keep(req);
				expect(await api.user.same(req)).toBe(true);
			});
		});
	});

	it("a later sibling run does not see an earlier run's handed object as itself", async () => {
		const api = await load();
		const req = { n: 1 };
		await api.slothlet.context.run({}, async () => {
			await api.data.keep(req);
		});
		await api.slothlet.context.run({}, async () => {
			await api.user.change();
		});
		expect(req.n).toBe(1);
	});

	it("the host reads the handed object back as itself through the api during the run", async () => {
		const api = await load();
		const req = { n: 1 };
		await api.slothlet.context.run({}, async () => {
			await api.data.keep(req);
			expect(await api.data.getKept()).toBe(req);
		});
	});

	it("an object a nested run's module hands to a leaf is the enclosing run's to write", async () => {
		const api = await load();
		await api.slothlet.context.run({}, async () => {
			await api.slothlet.context.run({}, async () => {
				await api.user.hand();
			});
			await api.user.change();
		});
		expect(await api.data.readN()).toBe(5);
	});

	it("a plain call outside a run writes through (control)", async () => {
		const api = await load();
		const req = { n: 1 };
		await api.data.keep(req);
		await api.user.change();
		expect(req.n).toBe(5);
	});

	it("passing the object through the run's own view writes through (control)", async () => {
		const api = await load();
		const req = { n: 1 };
		await api.slothlet.context.run.self({}, async (view) => {
			await view.data.keep(req);
			await api.user.change();
		});
		expect(req.n).toBe(5);
	});
});
