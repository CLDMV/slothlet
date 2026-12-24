/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-write-created-cross-mount.test.vitest.mjs
 *	@Date: 2026-12-19T13:39:56-08:00 (1797716396)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-24T02:32:55-08:00 (1798108375)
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
 * node, by assignment or definition, as a value, a function, an object (its members recorded beneath it), an object
 * holding a function, an accessor, or under a symbol key. The ownership record names `C`; a function `C` stores there
 * runs as `C` when called, so what the rules refuse `C` stays refused, what they allow `A` alone stays refused, and an
 * accessor's halves do the same for whoever calls them; `C` replaces and deletes it; `A` replaces or deletes it only
 * where a rule lets it, or with permissions off, where ownership refuses nothing; under `policy: "deny"` the owner
 * grant answers the same. An explicit deny on `C` still refuses the create. A reload keeps the member and its record,
 * full or scoped, by id or by path, and removing `C` (by its mount point, its moduleID, or the member's path scoped to
 * it) removes the member, its record and the records beneath it, leaving the node module's own entries. A key `C` adds
 * inside a value `A` holds (an element of `p.store.list`, a key of `p.store.data`) stays part of that value: nobody is
 * recorded for it, and `A` sets and deletes it. Inside a run with full or partial isolation, and inside a run inside a
 * run, the member is `C`'s as outside, before and after the run has a tree of its own.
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
 * the stored function gives (it runs as `C`), `fnRead` what `C`'s read of a function member gives, `peerWrite` what
 * `A`'s replace and delete answer without a rule letting it, `symbolWrite` what `A`'s replace of the symbol-keyed
 * member answers, and `accessorRead` / `accessorWrite` what `C`'s read of, and replace of, the accessor it created
 * answer. `fnRead` is decided at the member's path under `policy: "deny"` — the owner grant answers it where it is
 * on and the policy refuses it where it is not. An accessor's read and write are decided at the node that holds it
 * (PERMISSIONS.md, "Who owns what"), like any accessor's, so a rule letting `C` write the member does not let `C`
 * call the node: under `policy: "deny"` both answer the policy, with the owner grant or not.
 */
const CASES = [
	{
		label: "permissions off",
		permissions: () => ({ mode: "off" }),
		reach: "get=get held=held",
		secretGet: "get",
		fnRead: "made",
		peerWrite: "done",
		symbolWrite: "done",
		accessorRead: "made:get:unset",
		accessorWrite: "done"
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
		secretGet: "PERMISSION_DENIED",
		fnRead: "made",
		peerWrite: "LOOSE_SET_NOT_OWNED",
		// A symbol member has no path of its own for the record to name, so the refusal a string-keyed member gets
		// is the one the record cannot give yet (#1736): the write is held to the node's path, and the node's owner
		// writes.
		symbolWrite: "done",
		accessorRead: "made:PERMISSION_DENIED:unset",
		accessorWrite: "done"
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
		secretGet: "PERMISSION_DENIED",
		fnRead: "PERMISSION_DENIED",
		peerWrite: "LOOSE_SET_NOT_OWNED",
		symbolWrite: "PERMISSION_DENIED",
		accessorRead: "PERMISSION_DENIED",
		accessorWrite: "PERMISSION_DENIED"
	},
	{
		label: "policy deny with a write rule for C on p.store, owner granted",
		permissions: (extra = []) => ({
			policy: "deny",
			owner: true,
			rules: [
				GRANT,
				{ caller: "p.**", target: "s.secret.**", effect: "allow" },
				{ caller: "q.**", target: "s.secret.get", effect: "deny" },
				...extra
			]
		}),
		reach: "get=PERMISSION_DENIED held=PERMISSION_DENIED",
		secretGet: "PERMISSION_DENIED",
		fnRead: "made",
		peerWrite: "LOOSE_SET_NOT_OWNED",
		symbolWrite: "done",
		accessorRead: "PERMISSION_DENIED",
		accessorWrite: "PERMISSION_DENIED"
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

	describe.each(CASES)("$label", ({ permissions, reach, secretGet, fnRead, peerWrite, symbolWrite, accessorRead, accessorWrite }) => {
		it("records the member C creates on A's node as C's, and C reads, replaces and deletes it", async () => {
			for (const route of ["assign", "define"]) {
				for (const kind of ["value", "fn", "obj"]) {
					await load(permissions());
					const created = withSuppressedSlothletErrorOutputSync(() => api.q.maker.create(kind, route));
					const owners = ownersOf("p.store.made");
					// Each answer its own expect, so a failure names the field that differs.
					expect(created).toBe("done");
					expect(owners).toEqual(["C"]);
					expect(api.q.maker.readMade()).toBe(kind === "fn" ? fnRead : READ_BACK[kind]);
					expect(api.q.maker.replaceMade()).toBe("done");
					expect(api.q.maker.readMade()).toBe("2");
					expect(api.q.maker.deleteMade()).toBe("done");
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

		it("runs a function an object C creates holds as C when it is called", async () => {
			await load(permissions());
			expect(withSuppressedSlothletErrorOutputSync(() => api.q.maker.create("objfn"))).toBe("done");
			expect(ownersOf("p.store.made")).toEqual(["C"]);
			expect(withSuppressedSlothletErrorOutputSync(() => api.p.store.made.run())).toBe(`run=${secretGet}`);
		});

		it("holds a member C creates under a symbol key on A's node to the node's path, which the record cannot name (#1736)", async () => {
			for (const route of ["assign", "define"]) {
				await load(permissions());
				expect(withSuppressedSlothletErrorOutputSync(() => api.q.maker.createSymbolic(route))).toBe("done");
				expect(api.q.maker.readSymbolic()).toBe("1");
				// A symbol member has no path of its own for the record to name: the write is matched against the
				// node's path, so the write rules and the write-side read answer it, and the refusal a string-keyed
				// member gets is the one the record cannot give yet (#1736) — the node's owner writes it, and under
				// `policy: "deny"` without the owner grant the policy refuses that read.
				expect(withSuppressedSlothletErrorOutputSync(() => api.p.peer.replaceSymbolic())).toBe(symbolWrite);
				if (symbolWrite !== "done") expect(api.q.maker.readSymbolic()).toBe("1");
			}
		});

		it("describes C's accessor with halves that run as C, whoever calls them", async () => {
			await load(permissions());
			expect(withSuppressedSlothletErrorOutputSync(() => api.q.maker.createAccessor())).toBe("done");
			expect(ownersOf("p.store.made")).toEqual(["C"]);
			// C's read is judged at the node that holds the accessor, as every accessor's is: the owner grant of the
			// member does not reach it, and the policy answers it where it is on. The get half runs as C: the module
			// at s answers what C's rules decide for C.
			expect(api.q.maker.readMade()).toBe(accessorRead);
			// The host's read runs the same half, as C.
			expect(String(api.p.store.made)).toBe(`made:${secretGet}:unset`);
			// A's write of the member answers as ownership decides, and where it lands the set half runs as C.
			expect(withSuppressedSlothletErrorOutputSync(() => api.p.peer.replaceMade())).toBe(peerWrite);
			if (peerWrite === "done") expect(api.q.maker.accessorHeldValue()).toBe("peer");
			// C's write runs the set half the same way, judged at the node, and the state it wrote is C's own.
			expect(withSuppressedSlothletErrorOutputSync(() => api.q.maker.replaceMade())).toBe(accessorWrite);
			if (accessorWrite === "done") {
				expect(api.q.maker.accessorHeldValue()).toBe("2");
				expect(api.q.maker.readMade()).toBe(`made:${secretGet}:2`);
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

		it("keeps the member and its record across a full reload and a scoped reload, by id and by path", async () => {
			for (const reload of ["full", "A", "C", "p", "q"]) {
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

	describe.each(CASES)("$label, removing C", ({ permissions }) => {
		/**
		 * Remove `C` one way.
		 * @param {string} how - `"mount"` (its mount point), `"id"` (its moduleID) or `"scoped"` (the member, scoped to it).
		 * @returns {Promise<*>} What the removal answered.
		 */
		const removeC = (how) =>
			how === "mount"
				? api.slothlet.api.remove("q")
				: how === "id"
					? api.slothlet.api.remove("C")
					: api.slothlet.api.remove("p.store.made", "C");

		it("removes the member C created on A's node, and keeps A's own members", async () => {
			for (const how of ["mount", "id", "scoped"]) {
				for (const kind of ["value", "fn", "obj"]) {
					await load(permissions());
					expect(withSuppressedSlothletErrorOutputSync(() => api.q.maker.create(kind))).toBe("done");
					const removed = await removeC(how);
					expect({ how, kind, removed, made: api.p.store.made, owners: ownersOf("p.store.made"), x: api.p.store.x }).toEqual({
						how,
						kind,
						removed: true,
						made: undefined,
						owners: [],
						x: 1
					});
					expect(ownersOf("p.store.made.v")).toEqual([]);
					expect(typeof api.p.peer.replaceMade).toBe("function");
					expect(typeof api.q?.maker?.create).toBe(how === "scoped" ? "function" : "undefined");
				}
			}
		});

		it("removing C takes its record at the member and beneath it, and leaves the node module's entries", async () => {
			await load(permissions());
			expect(withSuppressedSlothletErrorOutputSync(() => api.q.maker.create("obj"))).toBe("done");
			// C's object member's own key is recorded beneath the member, and the node's registration above it.
			expect(ownersOf("p.store.made.v")).toEqual(["C"]);
			expect(withSuppressedSlothletErrorOutputSync(() => api.p.peer.createOwnMade())).toBe("done");
			expect(ownersOf("p.store.made2")).toEqual(["A"]);
			const removed = await removeC("id");
			expect({
				removed,
				made: api.p.store.made,
				made2: api.p.store.made2,
				storeOwners: ownersOf("p.store"),
				madeVOwners: ownersOf("p.store.made.v")
			}).toEqual({ removed: true, made: undefined, made2: "peer", storeOwners: ["A"], madeVOwners: [] });
		});

		it("keeps the member removed across a full reload after the removal", async () => {
			for (const how of ["mount", "id", "scoped"]) {
				await load(permissions());
				expect(withSuppressedSlothletErrorOutputSync(() => api.q.maker.create("value"))).toBe("done");
				await removeC(how);
				await api.slothlet.reload();
				expect({ how, made: api.p.store.made, owners: ownersOf("p.store.made"), x: api.p.store.x }).toEqual({
					how,
					made: undefined,
					owners: [],
					x: 1
				});
			}
		});

		it("removes the member C created on A's node when C's mount point is removed scoped to C", async () => {
			for (const kind of ["value", "fn", "obj"]) {
				await load(permissions());
				expect(withSuppressedSlothletErrorOutputSync(() => api.q.maker.create(kind))).toBe("done");
				const removed = await api.slothlet.api.remove("q", "C");
				expect({ kind, removed, made: api.p.store.made, owners: ownersOf("p.store.made"), x: api.p.store.x }).toEqual({
					kind,
					removed: true,
					made: undefined,
					owners: [],
					x: 1
				});
				expect(ownersOf("p.store.made.v")).toEqual([]);
				expect(typeof api.p.peer.replaceMade).toBe("function");
				expect(typeof api.q?.maker?.create).toBe("undefined");
			}
		});

		it("removes the member a full reload kept", async () => {
			for (const how of ["mount", "id", "scoped"]) {
				await load(permissions());
				expect(withSuppressedSlothletErrorOutputSync(() => api.q.maker.create("value"))).toBe("done");
				await api.slothlet.reload();
				expect(ownersOf("p.store.made")).toEqual(["C"]);
				expect(await removeC(how)).toBe(true);
				expect({ how, made: api.p.store.made, owners: ownersOf("p.store.made"), x: api.p.store.x }).toEqual({
					how,
					made: undefined,
					owners: [],
					x: 1
				});
			}
		});
	});

	describe.each(CASES.slice(0, 2))("$label, adding inside a value A holds", ({ permissions, peerWrite }) => {
		it("keeps an element C pushes onto A's array part of A's array: nobody is recorded, and A pops and sets it", async () => {
			await load(permissions());
			const outcomes = withSuppressedSlothletErrorOutputSync(() => ({
				push: api.q.maker.pushList(),
				owners: ownersOf("p.store.list.1"),
				pop: api.p.peer.popList(),
				pushAgain: api.q.maker.pushList(),
				set: api.p.peer.setListAt(1)
			}));
			expect(outcomes).toEqual({ push: "done", owners: [], pop: "2", pushAgain: "done", set: "done" });
			expect([...api.p.store.list]).toEqual([1, "peer"]);
		});

		it("keeps a key C adds to A's data object part of A's object: nobody is recorded, and A sets and deletes it", async () => {
			await load(permissions());
			const outcomes = withSuppressedSlothletErrorOutputSync(() => ({
				add: api.q.maker.addExtra(),
				owners: ownersOf("p.store.data.extra"),
				set: api.p.peer.setExtra(),
				value: api.p.store.data.extra,
				remove: api.p.peer.deleteExtra()
			}));
			expect(outcomes).toEqual({ add: "done", owners: [], set: "done", value: "peer", remove: "done" });
			expect(api.p.store.data.extra).toBeUndefined();
		});

		it("still records the member C creates on A's node as C's", async () => {
			await load(permissions());
			const outcomes = withSuppressedSlothletErrorOutputSync(() => ({
				push: api.q.maker.pushList(),
				add: api.q.maker.addExtra(),
				create: api.q.maker.create("value"),
				owners: ownersOf("p.store.made"),
				replace: api.p.peer.replaceMade()
			}));
			expect(outcomes).toEqual({ push: "done", add: "done", create: "done", owners: ["C"], replace: peerWrite });
		});
	});

	describe.each(CASES)("$label, in a run", ({ permissions, peerWrite }) => {
		/**
		 * What C's create and A's replace answer in a run, the owners the run reads, and the same once the run has a tree of
		 * its own.
		 * @returns {object} The outcomes.
		 */
		const inRun = async () => {
			const before = withSuppressedSlothletErrorOutputSync(() => ({
				create: api.q.maker.create("value"),
				owners: ownersOf("p.store.made"),
				createOwn: api.q.maker.createOwn(),
				ownOwners: ownersOf("q.maker.made"),
				replace: api.p.peer.replaceMade(),
				read: api.q.maker.readMade()
			}));
			await api.slothlet.api.add("t", path.join(FIXTURE, "s"), { id: "T" });
			const after = withSuppressedSlothletErrorOutputSync(() => ({
				owners: ownersOf("p.store.made"),
				ownOwners: ownersOf("q.maker.made"),
				replace: api.p.peer.replaceMade(),
				read: api.q.maker.readMade()
			}));
			return { before, after };
		};

		it.each(["full", "partial"])("answers in a run with %s isolation as outside it", async (isolation) => {
			await load(permissions());
			const result = await api.slothlet.context.scope({ context: {}, isolation, fn: inRun });
			const read = peerWrite === "done" ? "peer" : "1";
			expect(result).toEqual({
				before: { create: "done", owners: ["C"], createOwn: "done", ownOwners: ["C"], replace: peerWrite, read },
				after: { owners: ["C"], ownOwners: ["C"], replace: peerWrite, read }
			});
			// A full-isolation run keeps what it wrote, the record with it; a partial run's module code writes the instance.
			expect({ made: api.p.store.made, owners: ownersOf("p.store.made"), ownOwners: ownersOf("q.maker.made") }).toEqual(
				isolation === "full"
					? { made: undefined, owners: [], ownOwners: [] }
					: { made: peerWrite === "done" ? "peer" : 1, owners: ["C"], ownOwners: ["C"] }
			);
		});

		it("answers in a run inside a run as outside it", async () => {
			await load(permissions());
			const result = await api.slothlet.context.scope({
				context: {},
				isolation: "full",
				fn: () =>
					api.slothlet.context.scope({
						context: {},
						isolation: "full",
						fn: () =>
							withSuppressedSlothletErrorOutputSync(() => ({
								create: api.q.maker.create("value"),
								owners: ownersOf("p.store.made"),
								read: api.q.maker.readMade()
							}))
					})
			});
			expect(result).toEqual({ create: "done", owners: ["C"], read: "1" });
			// A full-isolation run keeps nothing it wrote once it closes, the inner one included.
			expect({ made: api.p.store.made, owners: ownersOf("p.store.made") }).toEqual({ made: undefined, owners: [] });
		});

		it("keeps the record of a member C created outside when a full-isolation run deletes it", async () => {
			await load(permissions());
			expect(withSuppressedSlothletErrorOutputSync(() => api.q.maker.create("value"))).toBe("done");
			const inside = await api.slothlet.context.scope({
				context: {},
				isolation: "full",
				fn: () => withSuppressedSlothletErrorOutputSync(() => ({ remove: api.q.maker.deleteMade(), owners: ownersOf("p.store.made") }))
			});
			expect(inside).toEqual({ remove: "done", owners: [] });
			expect({
				made: api.p.store.made,
				owners: ownersOf("p.store.made"),
				replace: withSuppressedSlothletErrorOutputSync(() => api.p.peer.replaceMade())
			}).toEqual({
				made: 1,
				owners: ["C"],
				replace: peerWrite
			});
		});

		it.each([
			["outside a run", null, false],
			["in a run with partial isolation", "partial", false],
			["in a run with full isolation that has no tree of its own", "full", false],
			["in a run with full isolation that has a tree of its own", "full", true]
		])("lets A create the member on its own node once C deleted the one it created, %s", async (_label, isolation, ownTree) => {
			await load(permissions());
			expect(withSuppressedSlothletErrorOutputSync(() => api.q.maker.create("value"))).toBe("done");
			const steps = async () => {
				if (ownTree) await api.slothlet.api.add("t", path.join(FIXTURE, "s"), { id: "T" });
				return withSuppressedSlothletErrorOutputSync(() => {
					const remove = api.q.maker.deleteMade();
					const owners = ownersOf("p.store.made");
					const create = api.p.peer.replaceMade();
					return { remove, owners, create, read: api.q.maker.readMade() };
				});
			};
			const outcomes = isolation === null ? await steps() : await api.slothlet.context.scope({ context: {}, isolation, fn: steps });
			expect(outcomes).toEqual({ remove: "done", owners: [], create: "done", read: "peer" });
		});
	});
});

/**
 * The accessor a module creates on another module's node is read at the rules of the node that holds it, as every
 * accessor's is (PERMISSIONS.md, "Who owns what"). The member-path judging this round replaces answered the other
 * way: next refused the reader at the node, and let it through on the member's path. A caller allowed only the node
 * is refused by the member's own read gate on both trees, so the half's judgment shows where the node's deny bites.
 */
describe("an accessor created on another module's node is read at the rules of the node that holds it", () => {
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
		api = await slothlet({ base: BASE, mode: "eager", runtime: "async", silent: true, permissions });
		await api.slothlet.api.add("s", path.join(FIXTURE, "s"), { id: "S" });
		await api.slothlet.api.add("p", path.join(FIXTURE, "a"), { id: "A" });
		await api.slothlet.api.add("q", path.join(FIXTURE, "c"), { id: "C" });
	}

	const ownersOf = (apiPath) => [...(api.slothlet.owner.get(apiPath) ?? [])];

	it("refuses the node's refuser the read, and still answers its creator", async () => {
		await load({ policy: "allow", rules: [GRANT, { caller: "p.**", target: "p.store", effect: "deny" }] });
		expect(withSuppressedSlothletErrorOutputSync(() => api.q.maker.createAccessor())).toBe("done");
		expect(ownersOf("p.store.made")).toEqual(["C"]);
		// A's rules deny it the call of p.store: the read is answered there, and the member's record does not move
		// the judgment to the member's path.
		expect(api.p.peer.readMade()).toBe("PERMISSION_DENIED");
		// C has no deny on the node: its own read is answered at the node too, and the get half runs as C.
		expect(api.q.maker.readMade()).toBe("made:get:unset");
	});
});

/**
 * An accessor a module created before a run is carried into the tree the run gets as the accessor it is, with the
 * creator the instance recorded for it: the owner answers inside the run as outside it.
 */
describe("the creator of an accessor created before a run is carried into the run's tree", () => {
	let api;

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	async function load() {
		api = await slothlet({ base: BASE, mode: "eager", runtime: "async", silent: true, permissions: { mode: "off" } });
		await api.slothlet.api.add("s", path.join(FIXTURE, "s"), { id: "S" });
		await api.slothlet.api.add("p", path.join(FIXTURE, "a"), { id: "A" });
		await api.slothlet.api.add("q", path.join(FIXTURE, "c"), { id: "C" });
	}

	const ownersOf = (apiPath) => [...(api.slothlet.owner.get(apiPath) ?? [])];

	it("answers the creator inside the run as outside it", async () => {
		await load();
		expect(withSuppressedSlothletErrorOutputSync(() => api.q.maker.createAccessor())).toBe("done");
		const inRun = async () => {
			const owners = ownersOf("p.store.made");
			const read = api.q.maker.readMade();
			await api.slothlet.api.add("t", path.join(FIXTURE, "s"), { id: "T" });
			const carried = ownersOf("p.store.made");
			return { owners, read, carried };
		};
		const outcomes = await api.slothlet.context.scope({ context: {}, isolation: "full", fn: inRun });
		expect(outcomes).toEqual({ owners: ["C"], read: "made:get:unset", carried: ["C"] });
	});
});

/**
 * The record of who created a member answers the latest entry in the member's history that is a creation
 * (OwnershipManager#creatorOf): a later registration stands above the creation without taking it away, and a delete
 * forgets the record, so a member created anew answers its new creator. The answer is read where it is used: the
 * changes a partial run carries into the tree it gets name the creator the instance recorded.
 */
describe("who created a member stays answered across what happens to it", () => {
	let api;

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	async function load() {
		api = await slothlet({ base: BASE, mode: "eager", runtime: "async", silent: true, permissions: { mode: "off" } });
		await api.slothlet.api.add("s", path.join(FIXTURE, "s"), { id: "S" });
		await api.slothlet.api.add("p", path.join(FIXTURE, "a"), { id: "A" });
		await api.slothlet.api.add("q", path.join(FIXTURE, "c"), { id: "C" });
	}

	const ownersOf = (apiPath) => [...(api.slothlet.owner.get(apiPath) ?? [])];

	/**
	 * Carry the instance's changes into the tree a partial run gets, and read the owners the run answers.
	 * @returns {Promise<object>} The owners of the member and of a member created inside it, in the run.
	 */
	const carried = async () => {
		await api.slothlet.api.add("t", path.join(FIXTURE, "s"), { id: "T" });
		return { owners: ownersOf("p.store.made"), inner: ownersOf("p.store.made.v"), read: api.q.maker.readMade() };
	};

	it("answers the creator of a member another module later replaced", async () => {
		await load();
		expect(withSuppressedSlothletErrorOutputSync(() => api.q.maker.create("value"))).toBe("done");
		expect(withSuppressedSlothletErrorOutputSync(() => api.p.peer.replaceMade())).toBe("done");
		// Replacing transfers nothing: the creation stands above what A wrote, and the record still names C.
		expect(await api.slothlet.context.scope({ context: {}, isolation: "partial", fn: carried })).toEqual({
			owners: ["C"],
			inner: [],
			read: "peer"
		});
	});

	it("answers the module that created the member anew after it was removed", async () => {
		await load();
		expect(withSuppressedSlothletErrorOutputSync(() => api.q.maker.create("value"))).toBe("done");
		expect(withSuppressedSlothletErrorOutputSync(() => api.q.maker.deleteMade())).toBe("done");
		expect(withSuppressedSlothletErrorOutputSync(() => api.p.peer.recreateMade())).toBe("done");
		// The delete forgot the record, so the member created anew is A's, not C's again.
		expect(await api.slothlet.context.scope({ context: {}, isolation: "partial", fn: carried })).toEqual({
			owners: ["A"],
			inner: [],
			read: "peer2"
		});
	});

	it("answers the creator of a member created inside a member created above it", async () => {
		await load();
		expect(withSuppressedSlothletErrorOutputSync(() => api.q.maker.create("obj"))).toBe("done");
		// The member created with the object carries as its creator's too: the record at the member's own path names
		// C, as the one at the object's does. The run's answer for the object itself carries one entry more than the
		// placing path outside a run records (the carry's node registration names the node's mount owner, A, beneath
		// C's created entry, where outside a run the placing write adopts the creator before it registers) — C stays
		// the current owner, so the words hold; the extra entry is reported, not picked here.
		expect(await api.slothlet.context.scope({ context: {}, isolation: "partial", fn: carried })).toEqual({
			owners: ["A", "C"],
			inner: ["C"],
			read: "1"
		});
	});
});
