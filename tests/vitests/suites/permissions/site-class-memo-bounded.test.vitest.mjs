/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/site-class-memo-bounded.test.vitest.mjs
 *	@Date: 2026-12-20T13:13:48-08:00 (1797801228)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T13:47:35-08:00 (1797803255)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The classes of code at a site that a host call remembers do not pile up as an instance is reloaded (#1524).
 *
 * @description
 * A host call into a leaf a rule keeps from some module is told by the scripts on the stack, and the class of the code at each
 * site is remembered for the instance. An instance that has been reloaded, or shut down, keeps nothing: twenty more reloads leave
 * the same number of instances remembered as one.
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import slothlet from "@cldmv/slothlet";
import { siteClassInstances } from "#handlers/frame-placement";

const ROOT = path.join(process.cwd(), "tmp", "site-class-memo-bounded");

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(path.join(ROOT, "api", "probe"), { recursive: true });
	for (const name of ["leaf", "peer"])
		writeFileSync(
			path.join(ROOT, "api", "probe", `${name}.mjs`),
			["/**", ' * @returns {string} "ok".', " */", `export default function ${name}() {`, '\treturn "ok";', "}", ""].join("\n")
		);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

describe.each(["async", "live"])("site classes kept per instance > %s", (runtime) => {
	it("twenty more reloads leave no more instances remembered than one", async () => {
		const api = await slothlet({
			base: path.join(ROOT, "api"),
			runtime,
			silent: true,
			permissions: { mode: "on", policy: "allow", rules: [{ caller: "guest.**", target: "probe.leaf", effect: "deny" }] }
		});
		try {
			expect(api.probe.leaf()).toBe("ok");
			await api.slothlet.reload();
			await api.probe;
			expect(api.probe.leaf()).toBe("ok");
			const afterOne = siteClassInstances();
			for (let count = 0; count < 20; count++) {
				await api.slothlet.reload();
				await api.probe;
				api.probe.leaf();
			}
			expect(siteClassInstances()).toBeLessThanOrEqual(afterOne);
		} finally {
			await api.shutdown();
		}
	});

	it("a shut-down instance keeps none", async () => {
		const before = siteClassInstances();
		const api = await slothlet({
			base: path.join(ROOT, "api"),
			runtime,
			silent: true,
			permissions: { mode: "on", policy: "allow", rules: [{ caller: "guest.**", target: "probe.leaf", effect: "deny" }] }
		});
		api.probe.leaf();
		await api.shutdown();
		expect(siteClassInstances()).toBeLessThanOrEqual(before);
	});
});
