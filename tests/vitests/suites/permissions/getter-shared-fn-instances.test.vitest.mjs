/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/getter-shared-fn-instances.test.vitest.mjs
 *	@Date: 2026-12-20T00:00:00-08:00 (1797753600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T16:51:40-08:00 (1797814300)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A function two instances share, handed out by one of them before anything read the getter that answers
 * it (#1469): once the denying instance's own read has told slothlet the function is the getter's answer, the kept copy
 * the denied module holds is refused, whatever another instance did with the same function first, and after that
 * instance shuts down or reloads. The same steps through the data member are the reference.
 * @module tests/vitests/suites/permissions/getter-shared-fn-instances
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

const FIXTURE = path.resolve("api_tests/api_test_getter_shared_fn");
const DENIED = "PERMISSION_DENIED";

/** The twins: the getter's module and members, and the data member's. */
const TWINS = [
	["the getter", "ns", "g", "hand"],
	["the data member", "nsd", "dg", "dhand"]
];

describe.each(getMatrixConfigs({}))("a shared function handed out before the read > Config: $name", ({ config }) => {
	const open = [];

	afterEach(async () => {
		for (const api of open.splice(0)) await api.shutdown();
	});

	/**
	 * Load one instance of the fixture.
	 * @param {object} [permissions={}] - The permission settings.
	 * @returns {Promise<object>} The composed api.
	 */
	async function load(permissions = {}) {
		const api = await slothlet({ ...config, base: path.join(FIXTURE, "base"), silent: true, permissions });
		for (const key of ["ns", "nsd", "user", "other"]) await api.slothlet.api.add(key, path.join(FIXTURE, key), { id: key });
		open.push(api);
		return api;
	}

	/**
	 * The instance with the deny, and the one without, each loaded fresh.
	 * @param {string} target - The member the deny names.
	 * @param {string} [attribution] - The attribution mode, when the row sets one.
	 * @returns {Promise<{denying: object, other: object}>} Both instances.
	 */
	async function pair(mount, member, attribution) {
		const permissions = { mode: "on", policy: "allow", rules: [{ caller: "user.**", target: `${mount}.${member}`, effect: "deny" }] };
		if (attribution) permissions.caller = { attribution };
		const denying = await load(permissions);
		const other = await load();
		return { denying, other };
	}

	/**
	 * What the denied module's kept copy answers, after the sequence the row gives: the other instance reads the
	 * member, the denied module takes the hand-out, the denying instance's own module reads the member, and the
	 * denied module calls what it kept.
	 * @param {object} row - The row: the member, the deny target, the hand's kind and whether it wraps the function.
	 * @param {(other: object, denying: object) => Promise<void>} [steps] - Extra steps between the read and the call.
	 * @param {string} [attribution] - The attribution mode.
	 * @returns {Promise<string>} What the call answered, or the code of what it threw.
	 */
	async function keptAnswer({ mount, member, hand, inside }, steps, attribution) {
		const { denying, other } = await pair(mount, member, attribution);
		await other.other.read(mount, member);
		await denying.user.take("kept", inside === true, mount, hand);
		await denying.other.read(mount, member);
		if (steps) await steps(other, denying);
		return denying.user.call("kept");
	}

	for (const [twinLabel, mount, member, hand] of TWINS) {
		const row = { mount, member, hand };

		it(`${twinLabel}: the instance without rules reads it first, and the denied module's kept copy is refused`, async () => {
			const answer = await keptAnswer(row);
			expect(answer).toBe(DENIED);
		});

		it(`${twinLabel}: the instance without rules reads it after the denied module's own read too, and the kept copy is refused`, async () => {
			const answer = await keptAnswer(row, async (other) => {
				await other.other.read(member);
			});
			expect(answer).toBe(DENIED);
		});

		it(`${twinLabel}: the instance without rules shuts down before the call, and the kept copy is refused`, async () => {
			const answer = await keptAnswer(row, async (other) => {
				await other.shutdown();
				open.splice(open.indexOf(other), 1);
			});
			expect(answer).toBe(DENIED);
		});

		it(`${twinLabel}: the instance without rules reloads before the call, and the kept copy is refused`, async () => {
			const answer = await keptAnswer(row, async (other) => {
				await other.slothlet.reload();
			});
			expect(answer).toBe(DENIED);
		});

		it(`${twinLabel}: handed inside an object, the kept copy is refused`, async () => {
			const answer = await keptAnswer({ ...row, inside: true });
			expect(answer).toBe(DENIED);
		});
	}

	it("the data member: the kept copy is refused under fast attribution as it is under precise", async () => {
		const answer = await keptAnswer({ mount: "nsd", member: "dg", hand: "dhand" }, null, "fast");
		expect(answer).toBe(DENIED);
	});

	it("the getter: the kept copy is refused under fast attribution as it is under precise", async () => {
		const answer = await keptAnswer({ mount: "ns", member: "g", hand: "hand" }, null, "fast");
		expect(answer).toBe(DENIED);
	});

	it.each(TWINS)("through %s, the module without rules still runs the copy it keeps", async (_twin, mount, member, hand) => {
		const { denying, other } = await pair(mount, member);
		await other.user.take("kept", false, mount, hand);
		expect(await other.user.call("kept")).toBe("ran");
		await denying.other.read(mount, member);
		expect(await other.user.call("kept")).toBe("ran");
	});

	it.each(TWINS)(
		"through %s, the denying instance's module that no rule names runs the copy it keeps",
		async (_twin, mount, member, hand) => {
			const { denying } = await pair(mount, member);
			await denying.other.take("kept", false, mount, hand);
			await denying.other.read(mount, member);
			expect(await denying.other.call("kept")).toBe("ran");
		}
	);
});
