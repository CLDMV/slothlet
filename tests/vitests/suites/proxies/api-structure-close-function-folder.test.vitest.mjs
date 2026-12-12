/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/proxies/api-structure-close-function-folder.test.vitest.mjs
 *	@Date: 2026-12-12T09:53:53-08:00 (1797098033)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T11:00:24-08:00 (1797102024)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A folder that is a function: `ns/solo/` holding only `solo.mjs` is that function and closes as a function
 * does; `ns/w/` holding `w.mjs` and another file is api structure, which can also be called, and its closing is refused,
 * loaded or not, from the host and from module code, as freeze, seal and preventExtensions. A lazy folder that has not loaded
 * is refused whichever of the two it turns out to be.
 * @module tests/vitests/suites/proxies/api-structure-close-function-folder
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_structure_close_fnfolder");
const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
const KINDS = ["freeze", "seal", "preventExtensions"];
const REFUSED = "API_STRUCTURE_CLOSE_REFUSED";
const EXTRA = resolve("api_tests/api_test_structure_close_mount/extra");

/**
 * The code of what a change throws, or what it returns.
 * @param {Function} change - The change.
 * @returns {Promise<*>} The answer.
 */
const answer = async (change) => {
	try {
		return await change();
	} catch (error) {
		return error.code ?? `${error.constructor.name}: ${error.message}`;
	}
};

describe.each(CONFIGS)("a folder that is a function ($mode, $runtime)", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
	});

	const load = async () => (api = await slothlet({ base: FIXTURE, mode, runtime, silent: true }));

	describe.each([
		["before it loads", false],
		["after it loads", true]
	])("%s", (_when, loaded) => {
		describe.each(KINDS)("%s", (kind) => {
			const who = [
				["the host", (path) => answer(() => Object[kind](path.split(".").reduce((node, key) => node[key], api)))],
				["a module", (path) => answer(() => api.leaves.closer.close(path, kind))]
			];

			it.each(["w", "plug", "wsub"].flatMap((name) => who.map(([label, close]) => [name, label, close])))(
				"folder %s, closed by %s: a function folder with another file, an addapi file or a subfolder is api structure, and the closing is refused",
				async (name, _label, close) => {
					await load();
					if (loaded) await api.ns[name]();
					const seen = await close(`ns.${name}`);
					if (!loaded && mode === "lazy") {
						// Below a folder that has not loaded the closing is queued, or refused at the call; the load refuses it.
						expect([REFUSED, "LAZY_WRITE_REFUSED", true]).toContain(seen);
						if (seen === true) await expect(Promise.resolve(api.ns[name])).rejects.toMatchObject({ code: "LAZY_WRITE_REFUSED" });
					} else expect(seen).toBe(REFUSED);
					expect(Object.isExtensible(api.ns[name])).toBe(true);
					expect(await api.ns[name]()).toBe(name);
				}
			);

			it.each(who)(
				"%s: a folder holding only a function that something was mounted under is api structure, and the closing is refused",
				async (_name, close) => {
					await load();
					if (loaded) await api.ns.late();
					await api.slothlet.api.add("ns.late.ext", EXTRA);
					if (loaded) await api.ns.late();
					expect(await close("ns.late")).toBe(REFUSED);
					expect(Object.isExtensible(api.ns.late)).toBe(true);
					expect(await api.ns.late()).toBe("late");
					expect(Object.keys(api.ns.late)).toContain("ext");
				}
			);

			it.each(who)("%s: a folder holding only solo.mjs is that function, which closes once it has loaded", async (_name, close) => {
				await load();
				if (loaded) await api.ns.solo();
				const seen = await close("ns.solo");
				if (!loaded && mode === "lazy") {
					// A node that has not loaded is not known to be data: the closing is queued (or refused at the call), and the
					// load applies it to the function it turns out to be.
					expect([REFUSED, "LAZY_WRITE_REFUSED", true]).toContain(seen);
					await Promise.resolve(api.ns.solo).catch(() => {});
					expect(Object.isExtensible(api.ns.solo)).toBe(seen === true ? false : true);
				} else {
					expect(seen).not.toBe(REFUSED);
					expect(Object.isExtensible(api.ns.solo)).toBe(false);
				}
				expect(await api.ns.solo()).toBe("solo");
			});
		});
	});
});
