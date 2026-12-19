/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-write-created-cross-mount.test.vitest.mjs
 *	@Date: 2026-12-19T13:39:56-08:00 (1797716396)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T14:05:17-08:00 (1797717917)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module mounted at one point creating a member on the node of a module mounted at another point,
 * through a write rule granting it or with permissions off: the member is the creating module's (#1736).
 *
 * `A` is mounted at `p` (`a/store.mjs` → `p.store.*`, `a/peer.mjs` → `p.peer.*`), `C` at `q` (`c/maker.mjs` →
 * `q.maker.*`), and `S` at `s` (`s/secret.mjs` → `s.secret.get`, `s.secret.held`). `C` creates `p.store.made` on `A`'s
 * node. The ownership record names `C`; a function `C` stores there runs as `C` when called, so what the rules refuse
 * `C` stays refused, what they allow `A` alone stays refused; `C` replaces and deletes it; `A` replaces or deletes it
 * only where a rule lets it, or with permissions off, where ownership refuses nothing. An explicit deny on `C` still
 * refuses the create. A reload keeps the member and its record.
 *
 * Fixture: `api_tests/api_test_write_created_cross` — `a/`, `c/`, `s/`; the base module is `api_test_self_write_reach/api`.
 */
import { describe, it, expect, afterEach } from "vitest";
import path from "node:path";
import slothlet from "@cldmv/slothlet";
import { TEST_DIRS, withSuppressedSlothletErrorOutputSync } from "../../setup/vitest-helper.mjs";

const FIXTURE = path.resolve(TEST_DIRS.API_TEST_WRITE_CREATED, "..", "api_test_write_created_cross");
const BASE = path.join(TEST_DIRS.API_TEST_SELF_WRITE_REACH, "api");

const CONFIGS = [
	{ mode: "eager", runtime: "async" },
	{ mode: "lazy", runtime: "async" },
	{ mode: "eager", runtime: "live" },
	{ mode: "lazy", runtime: "live" }
];

/** The rule granting `C` writes on `A`'s node. */
const GRANT = { caller: "q.**", target: "p.store.**:write", effect: "allow" };

/** Rules letting `A` write the member `C` created, and what an object member holds (replacing it takes those away). */
const A_WRITES = [
	{ caller: "p.**", target: "p.store.made:write", effect: "allow" },
	{ caller: "p.**", target: "p.store.made.**:write", effect: "allow" }
];

/** What `C`'s read of the member gives for each plain kind it creates. */
const READ_BACK = { value: "1", fn: "made", obj: "1" };

/**
 * The cases the create goes through in. `rules` are added to the case's rules for `S`'s functions: a deny on
 * `s.secret.get` for `C`, and, under `policy: "deny"`, an allow on `s.secret.**` for `A` only. `reach` is what calling
 * the stored function gives (it runs as `C`), `fnRead` what `C`'s read of a function member gives, and `peerWrite` what
 * `A`'s replace and delete answer without a rule letting it.
 */
const CASES = [
	{
		label: "permissions off",
		permissions: () => ({ mode: "off" }),
		reach: "get=get held=held",
		fnRead: "made",
		peerWrite: "done"
	},
	{
		label: "policy allow with a write rule for C on p.store",
		permissions: (extra = []) => ({
			policy: "allow",
			rules: [
				GRANT,
				{ caller: "q.**", target: "s.secret.get", effect: "deny" },
				{ caller: "q.**", target: "s.secret.held", effect: "deny" },
				...extra
			]
		}),
		reach: "get=PERMISSION_DENIED held=PERMISSION_DENIED",
		fnRead: "made",
		peerWrite: "LOOSE_SET_NOT_OWNED"
	},
	{
		label: "policy deny with a write rule for C on p.store",
		permissions: (extra = []) => ({
			policy: "deny",
			rules: [
				GRANT,
				{ caller: "p.**", target: "s.secret.**", effect: "allow" },
				{ caller: "q.**", target: "s.secret.get", effect: "deny" },
				...extra
			]
		}),
		reach: "get=PERMISSION_DENIED held=PERMISSION_DENIED",
		fnRead: "PERMISSION_DENIED",
		peerWrite: "LOOSE_SET_NOT_OWNED"
	}
];

describe.each(CONFIGS)("a module creating a member on the node of a module mounted elsewhere — $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	/**
	 * Load the base module and mount `S` at `s`, `A` at `p` and `C` at `q`.
	 * @param {object} permissions - The permissions config.
	 * @returns {Promise<object>} The composed api.
	 */
	async function load(permissions) {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = await slothlet({ base: BASE, mode, runtime, silent: true, permissions });
		await api.slothlet.api.add("s", path.join(FIXTURE, "s"), { id: "S" });
		await api.slothlet.api.add("p", path.join(FIXTURE, "a"), { id: "A" });
		await api.slothlet.api.add("q", path.join(FIXTURE, "c"), { id: "C" });
		return api;
	}

	/**
	 * The modules the ownership record names for a path.
	 * @param {string} apiPath - The api path.
	 * @returns {string[]} The moduleIDs, in the order recorded.
	 */
	const ownersOf = (apiPath) => [...(api.slothlet.owner.get(apiPath) ?? [])];

	/**
	 * Call the stored function as the host does, reporting what it gave or the error code it was refused with.
	 * @returns {string} The outcome.
	 */
	const hostCall = () => {
		try {
			return String(api.p.store.made());
		} catch (error) {
			return error?.code ?? String(error);
		}
	};

	describe.each(CASES)("$label", ({ permissions, reach, fnRead, peerWrite }) => {
		it("records the member C creates on A's node as C's, and C reads, replaces and deletes it", async () => {
			for (const route of ["assign", "define"]) {
				for (const kind of ["value", "fn", "obj"]) {
					await load(permissions());
					const created = withSuppressedSlothletErrorOutputSync(() => api.q.maker.create(kind, route));
					const owners = ownersOf("p.store.made");
					const outcomes = withSuppressedSlothletErrorOutputSync(() => ({
						read: api.q.maker.readMade(),
						replace: api.q.maker.replaceMade(),
						readAgain: api.q.maker.readMade(),
						remove: api.q.maker.deleteMade()
					}));
					expect({ route, kind, created, owners, ...outcomes }).toEqual({
						route,
						kind,
						created: "done",
						owners: ["C"],
						read: kind === "fn" ? fnRead : READ_BACK[kind],
						replace: "done",
						readAgain: "2",
						remove: "done"
					});
					expect(api.p.store.made).toBeUndefined();
					expect(ownersOf("p.store.made")).toEqual([]);
				}
			}
		});

		it("runs a function C stores on A's node as C when it is called", async () => {
			for (const route of ["assign", "define"]) {
				await load(permissions());
				expect(withSuppressedSlothletErrorOutputSync(() => api.q.maker.create("reach", route))).toBe("done");
				expect({ route, owners: ownersOf("p.store.made"), called: withSuppressedSlothletErrorOutputSync(hostCall) }).toEqual({
					route,
					owners: ["C"],
					called: reach
				});
			}
		});

		it("answers A's replace and delete of the member C created as ownership decides, and the record still names C", async () => {
			for (const kind of ["value", "fn", "obj"]) {
				await load(permissions());
				expect(withSuppressedSlothletErrorOutputSync(() => api.q.maker.create(kind))).toBe("done");
				const replace = withSuppressedSlothletErrorOutputSync(() => api.p.peer.replaceMade());
				const owners = ownersOf("p.store.made");
				const remove = withSuppressedSlothletErrorOutputSync(() => api.p.peer.deleteMade());
				expect({ kind, replace, owners, remove }).toEqual({
					kind,
					replace: peerWrite,
					owners: ["C"],
					remove: peerWrite
				});
			}
		});

		it("keeps the member and its record across a full reload and a scoped reload", async () => {
			for (const reload of ["full", "A", "C"]) {
				await load(permissions());
				expect(withSuppressedSlothletErrorOutputSync(() => api.q.maker.create("value"))).toBe("done");
				if (reload === "full") await api.slothlet.reload();
				else await api.slothlet.api.reload(reload);
				const owners = ownersOf("p.store.made");
				const outcomes = withSuppressedSlothletErrorOutputSync(() => ({
					read: api.q.maker.readMade(),
					peerReplace: api.p.peer.replaceMade(),
					replace: api.q.maker.replaceMade(),
					readAgain: api.q.maker.readMade()
				}));
				expect({ reload, owners, ...outcomes }).toEqual({
					reload,
					owners: ["C"],
					read: "1",
					peerReplace: peerWrite,
					replace: "done",
					readAgain: "2"
				});
			}
		});
	});

	describe.each(CASES.slice(1))("$label, with a rule letting A write the member", ({ permissions }) => {
		it("lets A replace and delete the member C created", async () => {
			for (const kind of ["value", "fn", "obj"]) {
				await load(permissions(A_WRITES));
				expect(withSuppressedSlothletErrorOutputSync(() => api.q.maker.create(kind))).toBe("done");
				expect(ownersOf("p.store.made")).toEqual(["C"]);
				const outcomes = withSuppressedSlothletErrorOutputSync(() => ({
					replace: api.p.peer.replaceMade(),
					remove: api.p.peer.deleteMade()
				}));
				expect({ kind, ...outcomes }).toEqual({ kind, replace: "done", remove: "done" });
				expect(api.p.store.made).toBeUndefined();
			}
		});
	});

	describe.each(CASES.slice(1))("$label, with an explicit deny on C's write", ({ permissions }) => {
		it("refuses the create, and records nothing", async () => {
			for (const route of ["assign", "define"]) {
				for (const kind of ["value", "fn", "obj"]) {
					await load(permissions([{ caller: "q.**", target: "p.store.made:write", effect: "deny" }]));
					const created = withSuppressedSlothletErrorOutputSync(() => api.q.maker.create(kind, route));
					expect({ route, kind, created, owners: ownersOf("p.store.made") }).toEqual({
						route,
						kind,
						created: "PERMISSION_DENIED",
						owners: []
					});
					expect(api.p.store.made).toBeUndefined();
				}
			}
		});
	});
});
