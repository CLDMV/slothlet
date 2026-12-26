/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/getter-answer-handed-before.test.vitest.mjs
 *	@Date: 2026-12-20T08:26:22-08:00 (1797783982)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T08:39:26-08:00 (1797784766)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A function handed to a module before anything read the getter that answers it (#1469): once a module's
 * read has told slothlet the function is the getter's answer, a deny on the getter's path refuses every copy of it the
 * denied module holds, as it refuses the copies of a data member's function. A module no rule names still runs it.
 * @module tests/vitests/suites/permissions/getter-answer-handed-before
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

const FIXTURE = path.resolve("api_tests/api_test_getter_handed_before");
const WAYS = ["direct", "object", "array", "promise"];
const DENIED = "PERMISSION_DENIED";

describe.each(getMatrixConfigs({}))("getter answer: a function handed out before the read > Config: $name", ({ config }) => {
	let api;

	afterEach(async () => {
		if (api) await api.shutdown();
		api = null;
	});

	/**
	 * Load the fixture with `user` denied every way's getter and its data twin.
	 * @param {string} attribution - The attribution mode.
	 * @returns {Promise<void>}
	 */
	async function load(attribution) {
		const rules = WAYS.flatMap((way) => [way, `d${way}`]).map((key) => ({ caller: "user.**", target: `ns.${key}`, effect: "deny" }));
		api = await slothlet({
			...config,
			base: path.join(FIXTURE, "base"),
			silent: true,
			permissions: { mode: "on", policy: "allow", caller: { attribution }, rules }
		});
		for (const key of ["ns", "user", "other"]) await api.slothlet.api.add(key, path.join(FIXTURE, key), { id: key });
	}

	for (const attribution of ["precise", "fast"]) {
		it.each(WAYS)(
			`${attribution}: handed over (%s), then read by another module, every copy the denied module holds is refused`,
			async (way) => {
				await load(attribution);
				await api.user.take("before", way, "get");
				await api.other.take("before", way, "get");
				await api.user.take("data", way, "data");
				await api.other.take("data", way, "data");
				expect(await api.other.read(way)).toBe("read");
				await api.user.take("after", way, "get");
				await api.other.take("after", way, "get");

				const called = {};
				for (const label of ["before", "after", "data"])
					called[label] = { user: await api.user.call(label), other: await api.other.call(label) };
				const refused = { user: DENIED, other: "ran" };
				expect(called).toEqual({ before: refused, after: refused, data: refused });
				// Handing a kept copy on to a module that may run it answers as handing on the data twin's does.
				const passed = {};
				for (const label of ["before", "after", "data"]) passed[label] = await api.user.pass(label);
				expect(passed.before).toBe(DENIED);
				expect(passed.after).toBe(passed.data);
				if (way === "direct" || way === "promise") expect(passed.data).toBe(DENIED);
			}
		);
	}
});
