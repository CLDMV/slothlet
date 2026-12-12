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

/*
 * What each closing answers (freeze, seal and preventExtensions answer alike, in async and live runtime):
 *
 * | node                              | when                | who    | at the call                  | what the load does             | after                                   |
 * | --------------------------------- | ------------------- | ------ | ---------------------------- | ------------------------------ | --------------------------------------- |
 * | w, plug, wsub (api structure)     | eager; lazy, loaded | host   | API_STRUCTURE_CLOSE_REFUSED  | nothing to load                | open, callable                          |
 * | w, plug, wsub (api structure)     | eager; lazy, loaded | module | API_STRUCTURE_CLOSE_REFUSED  | nothing to load                | open, callable                          |
 * | w, plug, wsub (api structure)     | lazy, not loaded    | host   | LAZY_WRITE_REFUSED           | loads                          | open, callable                          |
 * | w, plug, wsub (api structure)     | lazy, not loaded    | module | true (queued)                | rejects with LAZY_WRITE_REFUSED| open, callable                          |
 * | late (mounted under, then closed) | any                 | any    | API_STRUCTURE_CLOSE_REFUSED  | nothing to load                | open, callable, `ext` listed            |
 * | solo (one function)               | eager; lazy, loaded | any    | closed (node / true)         | nothing to load                | closed: a new member refused, callable  |
 * | solo (one function)               | lazy, not loaded    | host   | the function (queued)        | applies it                     | closed: a new member refused, callable  |
 * | solo (one function)               | lazy, not loaded    | module | true (queued)                | applies it                     | closed: a new member refused, callable  |
 */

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
				async (name, who, close) => {
					await load();
					if (loaded) await api.ns[name]();
					const seen = await close(`ns.${name}`);
					if (!loaded && mode === "lazy") {
						// Before the load (the one row of the table below that differs): the host's closing is refused at the call with
						// LAZY_WRITE_REFUSED; a module's is accepted as queued (it answers true) and the load rejects with LAZY_WRITE_REFUSED.
						expect(seen).toBe(who === "the host" ? "LAZY_WRITE_REFUSED" : true);
						if (who === "a module") await expect(Promise.resolve(api.ns[name])).rejects.toMatchObject({ code: "LAZY_WRITE_REFUSED" });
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

			it.each(who)("%s: a folder holding only solo.mjs is that function, which closes", async (who, close) => {
				await load();
				if (loaded) await api.ns.solo();
				const seen = await close("ns.solo");
				if (!loaded && mode === "lazy") {
					// Before the load the node is not known to be data: the closing is accepted as queued (the host gets the function
					// back, a module true), and the load applies it to the function it turns out to be.
					expect(who === "the host" ? typeof seen : seen).toBe(who === "the host" ? "function" : true);
					await api.ns.solo;
				} else expect(seen).not.toBe(REFUSED);
				// The function is closed as a plain function is: a new member is refused and the call works.
				expect(Object.isExtensible(api.ns.solo)).toBe(false);
				expect(Reflect.set(api.ns.solo, "extra", 1)).toBe(false);
				expect(Object.keys(api.ns.solo)).not.toContain("extra");
				expect(await api.ns.solo()).toBe("solo");
			});
		});
	});
});
