/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/lazy-stored-stand-in-call.test.vitest.mjs
 *	@Date: 2026-12-26T21:23:31-08:00 (1798349011)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-26T21:39:33-08:00 (1798349973)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A call through a key a module stored before the folder behind it loaded is decided as the same call is
 * once the folder has loaded: `PERMISSION_DENIED` when a rule denies the node it stands for, on both runtimes, and
 * again when the call is repeated. While the folder was unloaded the call was refused at once (a call to a node that
 * has not loaded is decided when it is made); once it loads, the stored stand-in answers the call through the node,
 * and naming the call's frame must not read the stand-in — the gate of that read names the frame again, and the two
 * answered each other until the stack ran out (`RangeError: Maximum call stack size exceeded`).
 *
 * ```
 * api_tests/api_test_2370_stored_stand_in/api/
 * ├── data/data.mjs → tool()
 * └── w/w.mjs       → store()  (self.t = self.data.tool, before data loads)
 *                     load()   (self.data.tool(), loads data)
 *                     call()   (self.t(), the stored key)
 * api_tests/api_test_2370_stored_stand_in_flat/api/
 * ├── tool.mjs      → tool()
 * └── w.mjs         → store() / load() / call(), the same sequence with the files at the base root
 * ```
 * @module tests/vitests/suites/permissions/lazy-stored-stand-in-call
 */

import { describe, it, expect, afterEach } from "vitest";
import path from "node:path";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";

const BASE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../api_tests/api_test_2370_stored_stand_in/api");
const BASE_FLAT = path.resolve(
	path.dirname(fileURLToPath(import.meta.url)),
	"../../../../api_tests/api_test_2370_stored_stand_in_flat/api"
);

const DENY = (target) => [{ caller: "t", target, effect: "deny" }];

/**
 * The outcome of a call of the stored key: what it returned, or the code it was refused with — a failure
 * with no code (an engine `TypeError`, say) as `name: message`, so a wrong answer never reads as a code.
 * @param {object} api - The api.
 * @returns {Promise<string>} `"ran"` when the call went through, else the error's code or `name: message`.
 */
async function outcome(api) {
	try {
		return await api.w.call();
	} catch (error) {
		return error.code ?? `${error.name}: ${String(error.message).slice(0, 80)}`;
	}
}

for (const runtime of ["async", "live"]) {
	describe(`a call through a key stored before its folder loads (${runtime})`, () => {
		/** @type {any} */
		let api = null;
		afterEach(async () => {
			await api?.shutdown();
			api = null;
		});

		const load = (base, rules) =>
			slothlet({ base, runtime, mode: "lazy", silent: true, permissions: { mode: "on", policy: "allow", rules } });

		it("is refused as the loaded call is, once the folder has loaded", async () => {
			api = await load(BASE, DENY("data.tool:call"));
			await api.w.store();
			await api.w.load();
			expect(await outcome(api)).toBe("PERMISSION_DENIED");
		});

		it("is refused the same way when repeated", async () => {
			api = await load(BASE, DENY("data.tool:call"));
			await api.w.store();
			await api.w.load();
			expect(await outcome(api)).toBe("PERMISSION_DENIED");
			expect(await outcome(api)).toBe("PERMISSION_DENIED");
		});

		it("runs when no rule denies the node it stands for", async () => {
			api = await load(BASE, []);
			await api.w.store();
			await api.w.load();
			expect(await outcome(api)).toBe("ran");
		});

		it("is refused before the folder loads, as a call to a node that has not loaded is", async () => {
			api = await load(BASE, DENY("data.tool:call"));
			await api.w.store();
			expect(await outcome(api)).toBe("PERMISSION_DENIED");
		});

		it("is refused the same way with the files at the base root, after the load", async () => {
			api = await load(BASE_FLAT, DENY("tool:call"));
			await api.w.store();
			await api.w.load();
			expect(await outcome(api)).toBe("PERMISSION_DENIED");
		});
	});
}

for (const runtime of ["async", "live"]) {
	describe(`a call through a key stored before its folder loads > eager equivalence (${runtime})`, () => {
		/** @type {any} */
		let api = null;
		afterEach(async () => {
			await api?.shutdown();
			api = null;
		});

		it("is refused as eager refuses the same call", async () => {
			api = await slothlet({
				base: BASE,
				runtime,
				mode: "eager",
				silent: true,
				permissions: { mode: "on", policy: "allow", rules: DENY("data.tool:call") }
			});
			await api.w.store();
			await api.w.load();
			await expect((async () => api.w.call())()).rejects.toMatchObject({ code: "PERMISSION_DENIED" });
		});
	});
}
