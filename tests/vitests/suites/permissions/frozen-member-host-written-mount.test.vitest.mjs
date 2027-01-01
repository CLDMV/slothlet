/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/frozen-member-host-written-mount.test.vitest.mjs
 *	@Date: 2026-12-30T16:12:03-08:00 (1798675923)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-30T16:31:02-08:00 (1798677062)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview A deny below a frozen member holds when the function holding it is mounted over an object the host wrote (#2391).
 *
 * @description
 * Fixture `api_test_2391_frozen`:
 * ```
 * tree.mjs     first = {}, second = {}
 * reader.mjs   read(), write(): read and write `tree.first.hns.z.o.b`
 * data.mjs     s = Object.freeze(new Svc()) with `o = { b: 1 }`, writeB(): writes `self.data.s.o.b` in a run
 * ```
 * Rules deny `reader.**` `tree.first.hns.z` and `tree.first.hns.z.**`. Mounting a function that holds a frozen
 * object over a path the host wrote (`api.tree.first.hns = { x: 1 }` before the add) used to leave the frozen
 * member's object as the value the closed node hands out, so nothing beneath it was read or written under the
 * rules: the denied caller read `z.o.b` and its write landed. Mounted at a path the host did not write, both
 * were refused. A module's write to a frozen member inside a run with full isolation used to reach the instance
 * instead of staying in the run, the same way.
 *
 * @module tests/vitests/suites/permissions/frozen-member-host-written-mount
 */

import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

const BASE = new URL("../../../../api_tests/api_test_2391_frozen/api", import.meta.url).pathname;
const PERMISSIONS = {
	policy: "allow",
	rules: [
		{ caller: "reader.**", target: "tree.first.hns.z", effect: "deny" },
		{ caller: "reader.**", target: "tree.first.hns.z.**", effect: "deny" }
	]
};

const refuse = async (call) => {
	try {
		await call();
	} catch (error) {
		return error.code ?? error.name;
	}
	return null;
};

describe.each(getMatrixConfigs({}))("frozen member mounted over a host-written object (#2391) > Config: $name", ({ config }) => {
	let api;

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	it("a denied caller cannot read or write beneath the frozen member, and the host still can", async () => {
		api = await slothlet({ ...config, base: BASE, silent: true, permissions: PERMISSIONS });
		const z = Object.freeze({ o: { b: 1 } });
		api.tree.first.hns = { x: 1 };
		await api.slothlet.api.add("tree.first.hns", { default: () => 1, z });
		expect(await refuse(() => api.reader.read())).toBe("PERMISSION_DENIED");
		expect(await refuse(() => api.reader.write())).toBe("PERMISSION_DENIED");
		expect(api.tree.first.hns.z.o.b).toBe(1);
	});

	it("mounted at a path the host did not write, the same member is refused the same way", async () => {
		api = await slothlet({
			...config,
			base: BASE,
			silent: true,
			permissions: {
				policy: "allow",
				rules: [
					{ caller: "reader2.**", target: "tree.second.hns.z", effect: "deny" },
					{ caller: "reader2.**", target: "tree.second.hns.z.**", effect: "deny" }
				]
			}
		});
		const z = Object.freeze({ o: { b: 1 } });
		await api.slothlet.api.add("tree.second.hns", { default: () => 1, z });
		expect(await refuse(() => api.reader2.read())).toBe("PERMISSION_DENIED");
		expect(await refuse(() => api.reader2.write())).toBe("PERMISSION_DENIED");
		expect(api.tree.second.hns.z.o.b).toBe(1);
	});

	it("inside a run the denied read and write are refused, and the instance keeps its value", async () => {
		api = await slothlet({ ...config, base: BASE, silent: true, permissions: PERMISSIONS });
		const z = Object.freeze({ o: { b: 1 } });
		api.tree.first.hns = { x: 1 };
		await api.slothlet.api.add("tree.first.hns", { default: () => 1, z });
		await api.slothlet.context.run.self({}, async (view) => {
			expect(await refuse(() => view.reader.read())).toBe("PERMISSION_DENIED");
			expect(await refuse(() => view.reader.write())).toBe("PERMISSION_DENIED");
		});
		expect(api.tree.first.hns.z.o.b).toBe(1);
	});

	it("a module's write to a frozen member inside a run with full isolation stays in the run", async () => {
		api = await slothlet({ ...config, base: BASE, silent: true });
		const seen = await api.slothlet.context.run.self({}, async (view) => view.data.writeB());
		expect(seen).toBe(5);
		expect(api.data.s.o.b).toBe(1);
	});
});
