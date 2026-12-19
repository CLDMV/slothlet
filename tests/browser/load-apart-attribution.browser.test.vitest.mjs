/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/browser/load-apart-attribution.browser.test.vitest.mjs
 *	@Date: 2026-12-08T10:30:00-08:00 (1796754600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-14T14:53:24+00:00 (1797260004)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A call's own attribution while a load runs apart from it, in a real browser.
 *
 * @description
 * Fixture `api_test_load_apart_browser`. Nothing reinstates the context field for a load's own `await`s here, so the
 * walk reads the family's record of the loads apart running as well — and that record says a load of the family is in
 * flight, not whose code is running on the stack. Module `x` is denied the vault; module `y` is not. While the load of
 * `y`'s node is in flight in the same family, `x`'s own code reads the vault: a read one of its calls schedules on a
 * promise job is resolved as `x`'s own and refused naming `x`; a call that resumes after its `await` resumes as its own
 * module, `x`, and is refused naming `x` as well, whether the load is still in flight or has ended — never as the load's
 * definer, which the record's flight would answer for code the stack places on another module, and never as the host,
 * which the policy would admit.
 *
 * @module tests/browser/load-apart-attribution.browser
 */

import { describe, it, expect } from "vitest";
import { apartManifest, apartRel } from "virtual:browser-fixture-manifest";

describe("browser: attribution while a load runs apart", () => {
	const BASE = new URL("/" + apartRel + "/", location.origin).href;

	/**
	 * Boot the fixture: lazy and live, with `x` denied the vault. `y`'s module may read it — so a definer answer for
	 * `x`'s code would admit the read, and the rows hold the walk to `x`'s own resolution instead.
	 * @returns {Promise<object>} The api.
	 */
	const boot = async () => {
		const mod = await import("@cldmv/slothlet");
		const slothlet = mod.default ?? mod.slothlet;
		return slothlet({
			base: BASE,
			loader: { platform: "browser", files: apartManifest, resolve: ({ path }) => new URL(path, BASE).href },
			mode: "lazy",
			runtime: "live",
			permissions: { policy: "allow", rules: [{ caller: "x.**", target: "vault.**", effect: "deny" }] }
		});
	};

	/**
	 * Start `x`'s call, then `y`'s load, so the read runs while the load is in flight: `x`'s call is suspended on its
	 * own `await` (settling 60ms or 120ms in) before the load starts, and the load is in flight until 150ms in.
	 * @param {object} api - The api.
	 * @param {function(): Promise<object>} call - The route of `x` to call.
	 * @returns {Promise<{read: Promise<object>, load: Promise<string>}>} The call's promise and the load's.
	 */
	const during = async (api, call) => {
		// The fixture's call tells us when it has run to its own `await`, so the load starts after that, not after a guessed pause.
		const suspended = new Promise((resolve) => {
			globalThis[Symbol.for("slothlet.test.apart.suspended")] = resolve;
		});
		const read = call();
		await suspended;
		delete globalThis[Symbol.for("slothlet.test.apart.suspended")];
		// Reading a member starts the load; the read itself waits for it, so the flight is live from here.
		const load = api.y.value;
		return { read, load };
	};

	it("a read a suspended call schedules on a promise job runs as its module while another node's load runs apart, and never as the load's definer", async () => {
		const api = await boot();
		try {
			await api.vault;
			const { read, load } = await during(api, () => api.x.micro());
			const settled = await read;
			// The identity the walk resolved inside the job is the module's own — never the load's definer's.
			expect(settled.identity).toBe("base_slothlet:x.micro");
			// Refused, naming `x` — the definer answer would admit the read, so the refusal names the module the walk
			// resolved the code as.
			expect(settled.denied).toBe("PERMISSION_DENIED(x.micro)");
			// The load delivered: the flight was real.
			expect(await load).toBe("loaded");
		} finally {
			await api.shutdown();
		}
	});

	it("a call that resumes after its own await is its module's while another node's load runs apart, and never the load's definer's", async () => {
		const api = await boot();
		try {
			await api.vault;
			const { read, load } = await during(api, () => api.x.direct());
			const settled = await read;
			// The load keeps its store to itself, so the call resumes as `x`'s (#1393). Never the load's definer's, whose
			// answer would name `y`.
			expect(settled.identity).toBe("base_slothlet:x.direct");
			// The read is refused as `x`'s — not admitted as the host's, which the policy would allow.
			expect(settled.denied).toBe("PERMISSION_DENIED(x.direct)");
			// The load delivered: the flight was real.
			expect(await load).toBe("loaded");
		} finally {
			await api.shutdown();
		}
	});
});
