/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-write-created-on-other-node.test.vitest.mjs
 *	@Date: 2026-12-19T12:41:59-08:00 (1797712919)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T14:16:21-08:00 (1797718581)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module sharing another module's mount point adds a member to that module's node with the proper
 * permissions, or with permissions off: the add goes through and the member is recorded as the adding module's own
 * (#1552). Only modules mounted at one point are covered here.
 *
 * Two modules are mounted at one point, `p`: `A` (`a/store.mjs` → `p.store.*`, `a/peer.mjs` → `p.peer.*`) and `B`
 * (`b/maker.mjs` → `p.maker.*`). `B` creates `p.store.made` on `A`'s node `p.store`. With permissions off, under
 * `policy: "allow"`, and under `policy: "deny"` with a rule granting `B` `p.store.**:write`, the create succeeds, the
 * ownership record for `p.store.made` names `B`, and `B` reads, replaces and deletes it.
 *
 * Fixture: `api_tests/api_test_write_created` — `a/`, `b/`; the base module is `api_test_self_write_reach/api`.
 */
import { describe, it, expect, afterEach } from "vitest";
import path from "node:path";
import slothlet from "@cldmv/slothlet";
import { TEST_DIRS, withSuppressedSlothletErrorOutputSync } from "../../setup/vitest-helper.mjs";

const FIXTURE = TEST_DIRS.API_TEST_WRITE_CREATED;
const BASE = path.join(TEST_DIRS.API_TEST_SELF_WRITE_REACH, "api");

const CONFIGS = [
	{ mode: "eager", runtime: "async" },
	{ mode: "lazy", runtime: "async" },
	{ mode: "eager", runtime: "live" },
	{ mode: "lazy", runtime: "live" }
];

/** What `B`'s read of the member gives for each kind it creates. */
const READ_BACK = { value: "1", fn: "made", obj: "1" };

/**
 * The cases the add goes through in, with what `A`'s replace of `B`'s member answers in each, and what `B`'s read
 * of a function member answers: the read calls it, and a write rule grants no call.
 */
const CASES = [
	{ label: "permissions off", permissions: { mode: "off" }, peerReplace: "done", fnRead: "made" },
	{ label: "policy allow", permissions: { policy: "allow", rules: [] }, peerReplace: "done", fnRead: "made" },
	{
		label: "policy deny with a write rule for B on p.store",
		permissions: { policy: "deny", rules: [{ caller: "p.maker.**", target: "p.store.**:write", effect: "allow" }] },
		peerReplace: "PERMISSION_DENIED",
		fnRead: "PERMISSION_DENIED"
	}
];

describe.each(CONFIGS)(
	"a module sharing the mount point adding a member to another module's node — $mode / $runtime",
	({ mode, runtime }) => {
		let api;

		afterEach(async () => {
			if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
			api = null;
		});

		/**
		 * Load the base module and mount `A` then `B` at `p`.
		 * @param {object} permissions - The permissions config.
		 * @returns {Promise<object>} The composed api.
		 */
		async function load(permissions) {
			if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
			api = await slothlet({ base: BASE, mode, runtime, silent: true, permissions });
			await api.slothlet.api.add("p", path.join(FIXTURE, "a"), { id: "A" });
			await api.slothlet.api.add("p", path.join(FIXTURE, "b"), { id: "B" });
			return api;
		}

		/**
		 * The modules the ownership record names for a path.
		 * @param {string} apiPath - The api path.
		 * @returns {string[]} The moduleIDs, in the order recorded.
		 */
		const ownersOf = (apiPath) => [...(api.slothlet.owner.get(apiPath) ?? [])];

		describe.each(CASES)("$label", ({ permissions, peerReplace, fnRead }) => {
			it("lets B create a member on A's node, owned by B, and B reads, replaces and deletes it", async () => {
				for (const kind of ["value", "fn", "obj"]) {
					await load(permissions);
					const created = withSuppressedSlothletErrorOutputSync(() => api.p.maker.create("node", kind));
					const owners = ownersOf("p.store.made");
					const outcomes = withSuppressedSlothletErrorOutputSync(() => ({
						read: api.p.maker.readMade("node"),
						replace: api.p.maker.replaceMade("node"),
						readAgain: api.p.maker.readMade("node"),
						remove: api.p.maker.deleteMade("node")
					}));
					expect({ kind, created, owners, ...outcomes }).toEqual({
						kind,
						created: "done",
						owners: ["B"],
						read: kind === "fn" ? fnRead : READ_BACK[kind],
						replace: "done",
						readAgain: "2",
						remove: "done"
					});
					expect(api.p.store.made).toBeUndefined();
				}
			});

			it("answers A's replace of the member B created on A's node as the case decides, and the record still names B", async () => {
				for (const kind of ["value", "fn", "obj"]) {
					await load(permissions);
					expect(withSuppressedSlothletErrorOutputSync(() => api.p.maker.create("node", kind))).toBe("done");
					expect({ kind, peerReplace: withSuppressedSlothletErrorOutputSync(() => api.p.peer.replaceMade("node")) }).toEqual({
						kind,
						peerReplace
					});
					expect(ownersOf("p.store.made")).toEqual(["B"]);
				}
			});
		});
	}
);
