/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/versioning/versioning-alias-mount.test.vitest.mjs
 *	@Date: 2026-12-06T23:18:02-08:00 (1796627882)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:47:52-08:00 (1798825672)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview A versioned add at a path that already holds a node answers through its version path (#1188).
 *
 * @description
 * A versioned add mounts a version dispatcher at its logical path. When another node already sits at that path, an
 * alias to a mounted node for one, the dispatcher is merged into it and written on both views of the api. The second
 * write met the member the first had put there and merged it into itself, which emptied it: the member was listed
 * under the version path but calling it threw. The same add at a path nothing holds answered.
 *
 * @module tests/vitests/suites/versioning/versioning-alias-mount
 */

import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs, TEST_DIRS } from "../../setup/vitest-helper.mjs";

describe.each(getMatrixConfigs())("Versioning > a versioned add at an occupied or aliased path (#1188) > $name", ({ config }) => {
	let api;

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	const make = async () => {
		api = await slothlet({ ...config, base: TEST_DIRS.API_TEST, silent: true });
		await api.slothlet.api.add("victim", { v: { read: () => "victim" } }, { id: "victim" });
		await api.slothlet.api.add("guest", { x: { hold: () => "guest" } }, { id: "guest" });
		api.guest.x.ref = api.victim.v;
		await api.slothlet.api.add("victim.direct", { planted: { ok: () => "p" } }, { id: "direct", version: { tag: "v1" } });
		await api.slothlet.api.add("guest.x.ref", { planted: { ok: () => "p" } }, { id: "inj", version: { tag: "v1" } });
	};

	const expectAnswers = async () => {
		expect(await api.v1.victim.direct.planted.ok()).toBe("p");
		expect(Object.keys(api.v1.guest.x.ref.planted)).toEqual(["ok"]);
		expect(await api.v1.guest.x.ref.planted.ok()).toBe("p");
		expect(await api.victim.v.read()).toBe("victim");
	};

	it("answers through the version path of an alias, as it does at a plain path", async () => {
		await make();
		await expectAnswers();
	});

	it("keeps answering after a reload", async () => {
		await make();
		await api.slothlet.reload();
		await expectAnswers();
	});

	it("answers when the path holds a mounted node rather than an alias", async () => {
		api = await slothlet({ ...config, base: TEST_DIRS.API_TEST, silent: true });
		await api.slothlet.api.add("victim", { v: { read: () => "victim" } }, { id: "victim" });
		await api.slothlet.api.add("victim.v", { planted: { ok: () => "p" } }, { id: "inj", version: { tag: "v1" } });
		expect(await api.v1.victim.v.planted.ok()).toBe("p");
		expect(await api.victim.v.read()).toBe("victim");
	});
});
