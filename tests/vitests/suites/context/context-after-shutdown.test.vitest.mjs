/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/context-after-shutdown.test.vitest.mjs
 *	@Date: 2026-11-28T18:31:50-08:00 (1795919510)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-28T19:13:35-08:00 (1795922015)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview `slothlet.context.get()` / `context.set()` on an instance that has shut down throw an error that says
 * so, on both runtimes, as a closed file handle does (#1063).
 *
 * @description
 * Once `shutdown()` has run, the instance's context is gone. A read or a write of it, through `api.slothlet.context`
 * or through a reference to it taken before the shutdown, is refused: it neither answers from another object nor
 * returns `undefined`. A restart gives the instance a context again.
 *
 * @module tests/vitests/suites/context/context-after-shutdown
 */
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { TEST_DIRS } from "../../setup/vitest-helper.mjs";

const SHUT_DOWN = /shut down/i;

describe.each(["async", "live"])("context after shutdown > %s runtime", (runtime) => {
	let api;
	let other;

	afterEach(async () => {
		await api?.shutdown?.().catch(() => {});
		await other?.shutdown?.().catch(() => {});
		api = null;
		other = null;
	});

	/**
	 * A loaded instance with a context.
	 * @param {object} [context] - The instance's context.
	 * @returns {Promise<object>} The api.
	 */
	function make(context = { user: "alice" }) {
		return slothlet({ mode: "eager", runtime, base: TEST_DIRS.API_TEST, context, silent: true });
	}

	it("get(key) and get() throw", async () => {
		api = await make();
		expect(api.slothlet.context.get("user")).toBe("alice");
		await api.shutdown();
		expect(() => api.slothlet.context.get("user")).toThrow(SHUT_DOWN);
		expect(() => api.slothlet.context.get()).toThrow(SHUT_DOWN);
	});

	it("set(key, value) and set(object) throw and change nothing", async () => {
		api = await make();
		await api.shutdown();
		expect(() => api.slothlet.context.set("user", "bob")).toThrow(SHUT_DOWN);
		expect(() => api.slothlet.context.set({ user: "bob" })).toThrow(SHUT_DOWN);
	});

	it("a reference to the context taken before shutdown throws when used after it", async () => {
		api = await make();
		const context = api.slothlet.context;
		const { get, set } = context;
		expect(get("user")).toBe("alice");
		await api.shutdown();
		expect(() => context.get("user")).toThrow(SHUT_DOWN);
		expect(() => context.get()).toThrow(SHUT_DOWN);
		expect(() => context.set("user", "bob")).toThrow(SHUT_DOWN);
		expect(() => get("user")).toThrow(SHUT_DOWN);
		expect(() => set({ user: "bob" })).toThrow(SHUT_DOWN);
	});

	it("a read from inside another instance's run throws", async () => {
		api = await make({ user: "b" });
		other = await make({ user: "a" });
		await api.shutdown();
		await expect(other.slothlet.context.run({ user: "a-run" }, () => api.slothlet.context.get("user"))).rejects.toThrow(SHUT_DOWN);
	});

	it("a restart after the shutdown gives the instance its context again", async () => {
		api = await make();
		await api.shutdown();
		await api.slothlet.restart();
		expect(api.slothlet.context.get("user")).toBe("alice");
		api.slothlet.context.set("user", "bob");
		expect(api.slothlet.context.get("user")).toBe("bob");
	});
});
