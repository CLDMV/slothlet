/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/proxy-member-host-written-mount.test.vitest.mjs
 *	@Date: 2026-12-30T16:00:00-08:00 (1798675200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-30T16:00:00-08:00 (1798675200)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview A deny beneath a Proxy member holds when the function holding it is mounted over an object the host wrote (#2392).
 *
 * @description
 * Fixture `api_test_2392_proxy`:
 * ```
 * tree.mjs     first = {}, second = {}
 * reader.mjs   read(), write(), del(): read, write and delete `tree.first.hns.z.o.b`
 * reader2.mjs  read(), write(): the same at `tree.second.hns.z.o.b`
 * ```
 * Rules deny `reader.**` `tree.first.hns.z` and `tree.first.hns.z.**`. Mounting a function that holds a Proxy
 * over a path the host wrote (`api.tree.first.hns = { x: 1 }` before the add) used to store the Proxy itself as
 * the member's value: no node can front a user's Proxy, so the denied caller read beneath it, and only writes
 * and deletes were refused. The build never puts a Proxy on the tree - the member becomes a copy of what the
 * Proxy holds - so the merge over a host-written path now copies the member the same way the build's adoption
 * does, and the rules decide beneath it at both paths.
 *
 * @module tests/vitests/suites/permissions/proxy-member-host-written-mount
 */

import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

const BASE = new URL("../../../../api_tests/api_test_2392_proxy/api", import.meta.url).pathname;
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

describe.each(getMatrixConfigs({}))("Proxy member mounted over a host-written object (#2392) > Config: $name", ({ config }) => {
	let api;

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	it("a denied caller cannot read beneath the Proxy member, and the host still can", async () => {
		api = await slothlet({ ...config, base: BASE, silent: true, permissions: PERMISSIONS });
		const z = new Proxy({ a: 1, o: { b: 1 } }, {});
		api.tree.first.hns = { x: 1 };
		await api.slothlet.api.add("tree.first.hns", { default: () => 1, z });
		expect(await refuse(() => api.reader.read())).toBe("PERMISSION_DENIED");
		expect(api.tree.first.hns.z.o.b).toBe(1);
	});

	it("writes and deletes beneath it are refused, and the host still can", async () => {
		api = await slothlet({ ...config, base: BASE, silent: true, permissions: PERMISSIONS });
		const z = new Proxy({ a: 1, o: { b: 1 } }, {});
		api.tree.first.hns = { x: 1 };
		await api.slothlet.api.add("tree.first.hns", { default: () => 1, z });
		expect(await refuse(() => api.reader.write())).toBe("PERMISSION_DENIED");
		expect(await refuse(() => api.reader.del())).toBe("PERMISSION_DENIED");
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
		const z = new Proxy({ a: 1, o: { b: 1 } }, {});
		await api.slothlet.api.add("tree.second.hns", { default: () => 1, z });
		expect(await refuse(() => api.reader2.read())).toBe("PERMISSION_DENIED");
		expect(await refuse(() => api.reader2.write())).toBe("PERMISSION_DENIED");
		expect(api.tree.second.hns.z.o.b).toBe(1);
	});

	it("inside a run the denied read is refused, and the instance keeps its value", async () => {
		api = await slothlet({ ...config, base: BASE, silent: true, permissions: PERMISSIONS });
		const z = new Proxy({ a: 1, o: { b: 1 } }, {});
		api.tree.first.hns = { x: 1 };
		await api.slothlet.api.add("tree.first.hns", { default: () => 1, z });
		await api.slothlet.context.run.self({}, async (view) => {
			expect(await refuse(() => view.reader.read())).toBe("PERMISSION_DENIED");
		});
		expect(api.tree.first.hns.z.o.b).toBe(1);
	});
});
