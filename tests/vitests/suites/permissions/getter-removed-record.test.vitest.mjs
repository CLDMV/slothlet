/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/getter-removed-record.test.vitest.mjs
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
 * @fileoverview A record of what a removed module's getter answered decides no more (#1469): when the module that
 * held the getter goes away — removed, reloaded without the member, or replaced — its answer's record stops answering
 * for the function, so the deny on the module that answers it now holds, as the deny on the data member's path does.
 * @module tests/vitests/suites/permissions/getter-removed-record
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

const FIXTURE = path.resolve("api_tests/api_test_getter_removed_record");
const DENIED = "PERMISSION_DENIED";
const state = () => globalThis[Symbol.for("slothlet.test.removedRecord")];

/** The twins: the getter's mounts and members, and the data member's. */
const TWINS = [
	["the getter", "ns", "ns2", "g", "hand"],
	["the data member", "nsd", "ns2d", "dg", "dhand"]
];

describe.each(getMatrixConfigs({}))("a record of a removed module's getter > Config: $name", ({ config }) => {
	let api;

	afterEach(async () => {
		if (api) await api.shutdown();
		api = null;
		state().withGetter = true;
		state().withData = true;
	});

	/**
	 * Load the fixture with `user` denied the member's path on the answering mount.
	 * @param {string} source - The mount whose member is read first.
	 * @param {string} answering - The mount added after the source goes away.
	 * @param {string} member - The member the deny names.
	 * @returns {Promise<object>} The composed api.
	 */
	async function load(source, answering, member) {
		api = await slothlet({
			...config,
			base: path.join(FIXTURE, "base"),
			silent: true,
			permissions: { mode: "on", policy: "allow", rules: [{ caller: "user.**", target: `${answering}.${member}`, effect: "deny" }] }
		});
		await api.slothlet.api.add(source, path.join(FIXTURE, source), { id: source });
		await api.slothlet.api.add("user", path.join(FIXTURE, "user"), { id: "user" });
		await api.slothlet.api.add("other", path.join(FIXTURE, "other"), { id: "other" });
		return api;
	}

	/**
	 * Take what a mount hands out and call it, as `user` does.
	 * @param {string} mount - The mount.
	 * @param {string} hand - The member that hands the function out.
	 * @returns {Promise<string>} What the call answered, or the code of what it threw.
	 */
	async function keptAnswer(mount, hand) {
		await api.user.take("kept", mount, hand);
		return api.user.call("kept");
	}

	for (const [twinLabel, source, answering, member, hand] of TWINS) {
		it(`${twinLabel}: after the module holding the read getter is removed, the deny on the module that answers the function now holds`, async () => {
			await load(source, answering, member);
			expect(await api.user.read(source, member)).toBe("read");
			await api.slothlet.api.remove(source);
			await api.slothlet.api.add(answering, path.join(FIXTURE, answering), { id: answering });
			expect(await api.other.read(answering, member)).toBe("read");
			expect(await keptAnswer(answering, hand)).toBe(DENIED);
		});

		it(`${twinLabel}: after the module reloads without the member, the deny on the module that answers the function now holds`, async () => {
			await load(source, answering, member);
			expect(await api.user.read(source, member)).toBe("read");
			const flag = source === "ns" ? "withGetter" : "withData";
			state()[flag] = false;
			await api.slothlet.api.reload(source);
			state()[flag] = true;
			await api.slothlet.api.add(answering, path.join(FIXTURE, answering), { id: answering });
			expect(await api.other.read(answering, member)).toBe("read");
			expect(await keptAnswer(answering, hand)).toBe(DENIED);
		});

		it(`${twinLabel}: after the answering module's own mount is replaced, the earlier record decides no more`, async () => {
			await load(source, answering, member);
			expect(await api.user.read(source, member)).toBe("read");
			await api.slothlet.api.remove(source);
			await api.slothlet.api.add(answering, path.join(FIXTURE, answering), { id: answering });
			await api.slothlet.api.add(answering, path.join(FIXTURE, answering), { id: `${answering}-again`, collision: { force: true } });
			expect(await api.other.read(answering, member)).toBe("read");
			expect(await keptAnswer(answering, hand)).toBe(DENIED);
		});
	}
});
