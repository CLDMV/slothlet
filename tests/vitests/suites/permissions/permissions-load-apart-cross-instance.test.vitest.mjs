/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-load-apart-cross-instance.test.vitest.mjs
 *	@Date: 2026-12-08T06:30:00-08:00 (1796740200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-08T06:30:00-08:00 (1796740200)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A check of one instance asked while another instance's lazy load is in flight.
 *
 * @description
 * Fixture `api_test_permissions`. The capability checks are the process's: a compile under one instance's tag is
 * asked of every instance holding the permission system on, and the check that answers reads its own instance's
 * identity from the stack. The live walk reads a load apart (a lazy node's load run apart from every flow) from the
 * manager's active flow, so the load whose code is compiling is the one it finds — and its definer is that
 * instance's node. Answering another instance's check with it read that node as the asking instance's code, and the
 * compile was refused as an unopened `capability:code` for the definer's path instead of being left to the instance
 * its file's tag names. A load apart of another family is not this store's load: the walk takes a load of the
 * family it resolves for, and this instance's own call — parked at an `await` the test holds — stays its own
 * throughout.
 *
 * @module tests/vitests/suites/permissions/permissions-load-apart-cross-instance
 */
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs, TEST_DIRS } from "../../setup/vitest-helper.mjs";

const BASE = TEST_DIRS.API_TEST_PERMISSIONS;

describe.each(getMatrixConfigs({ mode: "lazy", runtime: "live" }))(
	"Permissions > Load Apart > another instance's load in flight > $name",
	({ config }) => {
		const instances = [];

		afterEach(async () => {
			for (const inst of instances) {
				if (inst) await inst.shutdown();
			}
			instances.length = 0;
		});

		it("a compile under another instance's tag is left to that instance, not read as this one's", async () => {
			// Instance A: callers → admin denied, everything else allowed. Its call parks at the gate the test
			// holds, so A has a suspended call of its own while B's load runs.
			const apiA = await slothlet({
				...config,
				base: BASE,
				permissions: {
					policy: "allow",
					rules: [{ caller: "callers.**", target: "admin.**", effect: "deny" }]
				}
			});
			instances.push(apiA);

			let releaseGate;
			const gate = new Promise((resolve) => (releaseGate = resolve));
			const parked = apiA.callers.untrustedCaller.gatedDbWrite(gate);
			await new Promise((resolve) => setTimeout(resolve, 25));

			// Instance B loads the same tree while A's call is parked: the compile of B's leaf files runs inside
			// B's load-apart flow, and every instance's check is asked for it. A's check must not answer with the
			// definer of B's load — B's import fails as an unopened `capability:code` for 'callers' when it does.
			const apiB = await slothlet({ ...config, base: BASE, permissions: { policy: "allow", rules: [] } });
			instances.push(apiB);
			await expect(apiB.callers.untrustedCaller.callAdmin()).resolves.toEqual({
				ok: true,
				module: "admin",
				action: "create",
				name: "hacker"
			});

			// A's own call resumes as itself: the write it parked on goes through.
			releaseGate();
			await expect(parked).resolves.toEqual({
				ok: true,
				result: { ok: true, module: "db.write", action: "insert", data: { data: "gated" } }
			});
		});
	}
);
