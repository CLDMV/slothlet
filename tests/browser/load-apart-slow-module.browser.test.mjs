/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/browser/load-apart-slow-module.browser.test.mjs
 *	@Date: 2026-12-11T19:40:00-08:00 (1797046800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-11T19:40:00-08:00 (1797046800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A host's call of a module still loading, resumed while another node's load runs apart, in a real browser.
 *
 * @description
 * Fixture `api_test_load_apart_slow_x_browser`: the module `x` loads over a top-level `await`, so the host's call of
 * `x.direct()` waits for that load. Module `x` is denied the vault; module `y` is not. While `y`'s load runs apart the
 * host's call is applied and resumes after its own `await`: it is the call's own, entered from the host, and never the
 * code of the load that happens to be the active flow when the call is applied. The read it makes is refused as its own,
 * and its identity is never `y`'s, whose allow the definer answer would carry.
 *
 * @module tests/browser/load-apart-slow-module.browser
 */

import { describe, it, expect } from "vitest";
import { apartSlowXManifest, apartSlowXRel } from "virtual:browser-fixture-manifest";

describe("browser: a host call of a module still loading, while another node's load runs apart", () => {
	const BASE = new URL("/" + apartSlowXRel + "/", location.origin).href;

	it("resumes as its own call and is refused the vault, never read as the load's definer", async () => {
		const mod = await import("@cldmv/slothlet");
		const slothlet = mod.default ?? mod.slothlet;
		const api = await slothlet({
			base: BASE,
			loader: { platform: "browser", files: apartSlowXManifest, resolve: ({ path }) => new URL(path, BASE).href },
			mode: "lazy",
			runtime: "live",
			permissions: { policy: "allow", rules: [{ caller: "x.**", target: "vault.**", effect: "deny" }] }
		});
		try {
			await api.vault;
			const read = api.x.direct();
			await new Promise((resolve) => setTimeout(resolve, 10));
			const load = api.y.value;
			const settled = await read;
			// The load of `y` has been in flight the whole time: it waits on nothing a timer could be told apart from.
			globalThis.__loadApartSlowXReleaseY();
			// The call is `x`'s own: its identity is `x`'s and the vault read is refused, never `y`'s, whose allow the load's
			// definer answer would carry.
			expect(settled.identity).toBe("base_slothlet:x.direct");
			expect(settled.denied).toBe("PERMISSION_DENIED(x.direct)");
			expect(await load).toBe("loaded");
		} finally {
			await api.shutdown();
		}
	});
});
