/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/lazy-loaded-deny-read.test.vitest.mjs
 *	@Date: 2026-12-18T00:00:00-08:00 (1797580800)
 *	@Author: Shinrai
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T02:26:05-08:00 (1797589565)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A deny on a member refuses the read and answers no descriptor value once the folder has loaded, in
 * lazy mode as eager does. #1494.
 *
 * @description
 * Fixture `api_test_1494_lazy_deny_read`: a namespace-object folder (`ns`), an `api.add`ed sibling module (`sib`),
 * a folder whose default export is a frozen object (`frz`), a module that exports its own Proxy (`pxy`), a nested
 * folder (`mt.sub`), and a folder of descriptor shapes (`shapes`: a plain object, a class instance, an instance
 * inside a `Map`, an object with its own prototype). `reader` reads each denied member with an await of the whole
 * chain and no load before it — so each read is the first touch of its folder, and the folder has loaded by the time
 * the read is answered — and asks each denied member's descriptor once its folder has loaded.
 *
 * Eager refuses every denied read with `PERMISSION_DENIED` and answers no descriptor value for a denied member.
 * Lazy, once the folder the read loads has loaded, answers the same: the read and the descriptor are refused
 * wherever the rule denies the member, once the folder has loaded and before. The module's own Proxy answers the
 * same routes as the plain folder does: a denied read of it runs none of its traps, and the four routes a denied
 * member can leak through — the awaited read, the descriptor's value reached into, and the container as
 * JSON.stringify and util.inspect show it — answer on the Proxy as they answer on the plain folder.
 *
 * @module tests/vitests/suites/permissions/lazy-loaded-deny-read
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

const FIXTURE = path.resolve("api_tests/api_test_1494_lazy_deny_read");

/** Denies the reader every member the probes read, on every container. */
const DENY_RULES = [
	{ caller: "reader.**", target: "ns.str", effect: "deny" },
	{ caller: "reader.**", target: "ns.box", effect: "deny" },
	{ caller: "reader.**", target: "sib.**", effect: "deny" },
	{ caller: "reader.**", target: "frz.str", effect: "deny" },
	{ caller: "reader.**", target: "frz.box", effect: "deny" },
	{ caller: "reader.**", target: "pxy.str", effect: "deny" },
	{ caller: "reader.**", target: "pxy.box", effect: "deny" },
	{ caller: "reader.**", target: "mt.sub.str", effect: "deny" },
	{ caller: "reader.**", target: "mt.sub.box", effect: "deny" },
	{ caller: "reader.**", target: "shapes.box", effect: "deny" },
	{ caller: "reader.**", target: "shapes.alone", effect: "deny" },
	{ caller: "reader.**", target: "shapes.mapped", effect: "deny" },
	{ caller: "reader.**", target: "shapes.owned", effect: "deny" }
];

/** The refusal a denied read is answered with. */
const REFUSED = { error: "PERMISSION_DENIED" };

/** What each denied route answers once the folder has loaded, on the plain folder and on the module's Proxy alike. */
const DENIED_ROUTES = {
	str: {
		read: REFUSED,
		describe: { value: "undescribed" },
		stringify: { text: false },
		inspect: { text: false }
	},
	box: {
		read: REFUSED,
		describe: { value: "gated:PERMISSION_DENIED" },
		stringify: { text: false },
		inspect: { text: false }
	}
};

/** What each denied read answers once the folder the read loads has loaded. */
const EXPECTED_READS = {
	awaitNsStr: REFUSED,
	awaitSibStr: REFUSED,
	awaitFrzStr: REFUSED,
	awaitPxyStr: REFUSED,
	awaitMtSubStr: REFUSED,
	awaitNsBox: REFUSED,
	awaitShapeBox: REFUSED,
	awaitShapeAlone: REFUSED
};

/** What each denied descriptor answers once the folder has loaded: the value inside stays behind the gate. */
const EXPECTED_DESCRIBES = {
	nsBox: { value: "gated:PERMISSION_DENIED" },
	nsStr: { value: "undescribed" },
	sibBox: { value: "gated:PERMISSION_DENIED" },
	frzBox: { value: "gated:PERMISSION_DENIED" },
	mtSubBox: { value: "gated:PERMISSION_DENIED" },
	shapeBox: { value: "gated:PERMISSION_DENIED" },
	shapeAlone: { value: "gated:PERMISSION_DENIED" },
	shapeMapped: { value: "undescribed" },
	shapeOwned: { value: "gated:PERMISSION_DENIED" }
};

describe.each(getMatrixConfigs())("lazy loaded folder: a deny on a member answers as eager does > $name", ({ config }) => {
	let api;

	afterEach(async () => {
		if (api) await api.shutdown();
		api = null;
	});

	/**
	 * Load the api with the deny rules and mount the sibling. No member is loaded from the host: every probe's read
	 * is the first touch of its folder.
	 * @returns {Promise<object>} The composed api.
	 */
	async function load() {
		api = await slothlet({ ...config, base: FIXTURE, silent: true, permissions: { policy: "allow", rules: DENY_RULES } });
		await api.slothlet.api.add("sib", path.join(FIXTURE, "sib"), { id: "sib" });
		return api;
	}

	it("refuses every denied read once the folder the read loads has loaded", async () => {
		await load();
		expect(await api.reader.readAll()).toEqual(EXPECTED_READS);
	});

	it("answers no descriptor value for a denied member once the folder has loaded", async () => {
		await load();
		expect(await api.reader.describeAll()).toEqual(EXPECTED_DESCRIBES);
	});

	it("runs none of the Proxy's traps for a denied read of it, whatever the member holds", async () => {
		await load();
		const outcome = await api.reader.pxyDeniedTrapLog();
		expect(outcome.read).toEqual(REFUSED);
		expect(outcome.log.filter((entry) => entry === "get:str" || entry === "gopd:str")).toEqual([]);
	});

	it("answers the four denied routes on the module's Proxy as the plain folder answers them", async () => {
		await load();
		expect(await api.reader.deniedFolderRoutes()).toEqual(DENIED_ROUTES);
		expect(await api.reader.deniedProxyRoutes()).toEqual(DENIED_ROUTES);
	});
});
