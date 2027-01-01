/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-write-created-cross-mount.test.vitest.mjs
 *	@Date: 2026-12-19T13:39:56-08:00 (1797716396)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:46:38-08:00 (1798825598)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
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
 * accessor's is (PERMISSIONS.md, "Who owns what"). The judging of a member's own path answers the other way: it
 * refuses the reader at the node and lets it through on the member's path. A caller allowed only the node is
 * refused by the member's own read gate on both trees, so the half's judgment shows where the node's deny bites.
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
		// C, as the one at the object's does. The carry places the object with the owner the tree it carries from
		// records, as the placing write does, so the run answers the same owners outside it does.
		expect(await api.slothlet.context.scope({ context: {}, isolation: "partial", fn: carried })).toEqual({
			owners: ["C"],
			inner: ["C"],
			read: "1"
		});
	});
});

/**
 * A run that gets a tree of its own carries the instance's members in placed with the owner the tree records for
 * them (#1736), as the placing write does: the node module's mount owner takes nothing over, so A's writes on the
 * member answer in the run what they answer outside it.
 */
describe.each(CASES)("a run's own tree holds A to the owner the instance records — $label", ({ permissions, peerWrite }) => {
	let api;

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	async function load(extra = []) {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = await slothlet({ base: BASE, mode: "eager", runtime: "async", silent: true, permissions: permissions(extra) });
		await api.slothlet.api.add("s", path.join(FIXTURE, "s"), { id: "S" });
		await api.slothlet.api.add("p", path.join(FIXTURE, "a"), { id: "A" });
		await api.slothlet.api.add("q", path.join(FIXTURE, "c"), { id: "C" });
		return api;
	}

	const ownersOf = (apiPath) => [...(api.slothlet.owner.get(apiPath) ?? [])];

	it("refuses A's replace, added key and delete of the member C created as outside the run", async () => {
		await load();
		expect(withSuppressedSlothletErrorOutputSync(() => api.q.maker.create("obj"))).toBe("done");
		const outside = withSuppressedSlothletErrorOutputSync(() => ({
			owners: ownersOf("p.store.made"),
			key: api.p.peer.addMadeKey(),
			replace: api.p.peer.replaceMade(),
			read: api.q.maker.readMade()
		}));
		// Create again for the run: where A's write landed, the member is what it left, and C writes over it.
		expect(withSuppressedSlothletErrorOutputSync(() => api.q.maker.create("obj"))).toBe("done");
		const inside = await api.slothlet.context.scope({
			context: {},
			isolation: "full",
			fn: async () => {
				await api.slothlet.api.add("t", path.join(FIXTURE, "s"), { id: "T" });
				return withSuppressedSlothletErrorOutputSync(() => ({
					owners: ownersOf("p.store.made"),
					key: api.p.peer.addMadeKey(),
					replace: api.p.peer.replaceMade(),
					read: api.q.maker.readMade(),
					remove: api.p.peer.deleteMade(),
					ownersAfter: ownersOf("p.store.made")
				}));
			}
		});
		// The key write is answered first: where A's replace lands, the member is what A wrote, and a key on it is a
		// TypeError, as on a plain value. A member created in the run is recorded beneath it the same way: the
		// carried member's node is the creator's, not the node module's, so the owners name C alone.
		const done = peerWrite === "done";
		const refused = { owners: ["C"], key: peerWrite, replace: peerWrite, read: done ? "peer" : "1" };
		expect(outside).toEqual(refused);
		expect(inside).toEqual({ ...refused, remove: peerWrite, ownersAfter: done ? [] : ["C"] });
	});

	it("holds A to the owner of a member K created and C wrote over in the run", async () => {
		await load([{ caller: "k.**", target: "p.store.**:write", effect: "allow" }]);
		await api.slothlet.api.add("k", path.join(FIXTURE, "c"), { id: "K" });
		const inside = await api.slothlet.context.scope({
			context: {},
			isolation: "full",
			fn: async () => {
				expect(withSuppressedSlothletErrorOutputSync(() => api.k.maker.create("value"))).toBe("done");
				// C's write over what K created transfers nothing: the object it writes stands as K's member's, so the
				// member stays K's, and A deletes it in the run only where a rule lets it.
				expect(withSuppressedSlothletErrorOutputSync(() => api.q.maker.create("obj"))).toBe("done");
				await api.slothlet.api.add("t", path.join(FIXTURE, "s"), { id: "T" });
				return withSuppressedSlothletErrorOutputSync(() => ({
					owners: ownersOf("p.store.made"),
					read: api.q.maker.readMade(),
					remove: api.p.peer.deleteMade()
				}));
			}
		});
		// The read answers before the delete is answered: where the delete lands, the member is gone.
		expect(inside).toEqual({ owners: ["K"], read: "1", remove: peerWrite });
	});
});

/**
 * The record of who created a member outlives the node a later write builds over it: a write that replaces
 * transfers nothing, so the node it builds registers the member for its creator again, and a reload, the tree a
 * run gets and the name after a delete answer the creation as before.
 */
describe.each(CASES)("the creation survives a write over the member — $label", ({ permissions, peerWrite, fnRead }) => {
	let api;

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	async function load(extra = []) {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = await slothlet({ base: BASE, mode: "eager", runtime: "async", silent: true, permissions: permissions(extra) });
		await api.slothlet.api.add("s", path.join(FIXTURE, "s"), { id: "S" });
		await api.slothlet.api.add("p", path.join(FIXTURE, "a"), { id: "A" });
		await api.slothlet.api.add("q", path.join(FIXTURE, "c"), { id: "C" });
		return api;
	}

	const ownersOf = (apiPath) => [...(api.slothlet.owner.get(apiPath) ?? [])];

	it("keeps the member C's across a reload after C wrote a function over the object it created", async () => {
		await load();
		expect(withSuppressedSlothletErrorOutputSync(() => api.q.maker.create("obj"))).toBe("done");
		expect(withSuppressedSlothletErrorOutputSync(() => api.q.maker.create("fn"))).toBe("done");
		await api.slothlet.reload();
		expect({
			owners: ownersOf("p.store.made"),
			read: api.q.maker.readMade(),
			replace: withSuppressedSlothletErrorOutputSync(() => api.p.peer.replaceMade())
		}).toEqual({ owners: ["C"], read: fnRead, replace: peerWrite });
	});

	it("carries the member into the tree the run gets as C's after C wrote over it", async () => {
		await load();
		expect(withSuppressedSlothletErrorOutputSync(() => api.q.maker.create("obj"))).toBe("done");
		expect(withSuppressedSlothletErrorOutputSync(() => api.q.maker.create("fn"))).toBe("done");
		const carried = await api.slothlet.context.scope({
			context: {},
			isolation: "full",
			fn: async () => {
				await api.slothlet.api.add("t", path.join(FIXTURE, "s"), { id: "T" });
				return withSuppressedSlothletErrorOutputSync(() => ({ owners: ownersOf("p.store.made"), read: api.q.maker.readMade() }));
			}
		});
		expect(carried).toEqual({ owners: ["C"], read: fnRead });
	});

	it("frees the name once C deletes it: A creates the member on its own node", async () => {
		await load();
		expect(withSuppressedSlothletErrorOutputSync(() => api.q.maker.create("obj"))).toBe("done");
		expect(withSuppressedSlothletErrorOutputSync(() => api.q.maker.create("fn"))).toBe("done");
		expect(withSuppressedSlothletErrorOutputSync(() => api.q.maker.deleteMade())).toBe("done");
		expect(
			withSuppressedSlothletErrorOutputSync(() => ({
				// A's write where nothing stands creates the member.
				created: api.p.peer.replaceMade(),
				owners: ownersOf("p.store.made"),
				made: api.p.store.made
			}))
		).toEqual({ created: "done", owners: ["A"], made: "peer" });
	});
});

/**
 * An object a module let by a rule writes over the member keeps the member the creator's too: the node it builds
 * registers the member for the creator again, so the record names C after a reload, as it does without the write.
 */
describe.each(CASES.slice(1))("the creation survives the node module writing an object over it — $label", ({ permissions }) => {
	let api;

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	async function load(extra = []) {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = await slothlet({ base: BASE, mode: "eager", runtime: "async", silent: true, permissions: permissions(extra) });
		await api.slothlet.api.add("s", path.join(FIXTURE, "s"), { id: "S" });
		await api.slothlet.api.add("p", path.join(FIXTURE, "a"), { id: "A" });
		await api.slothlet.api.add("q", path.join(FIXTURE, "c"), { id: "C" });
		return api;
	}

	const ownersOf = (apiPath) => [...(api.slothlet.owner.get(apiPath) ?? [])];

	it("keeps the record across a reload, and the member with it", async () => {
		await load(A_WRITES);
		expect(withSuppressedSlothletErrorOutputSync(() => api.q.maker.create("obj"))).toBe("done");
		expect(withSuppressedSlothletErrorOutputSync(() => api.p.peer.replaceMadeWithNode())).toBe("done");
		await api.slothlet.reload();
		expect({
			owners: ownersOf("p.store.made"),
			read: withSuppressedSlothletErrorOutputSync(() => api.q.maker.readMade())
		}).toEqual({ owners: ["C"], read: "1" });
	});
});

/**
 * A member created and deleted in a run answers the tree the run gets as a member created and deleted outside it
 * answers: the replayed delete forgets the record the replayed create made, so nothing is left for a member that
 * ends deleted, and a member created anew is the one that created it.
 */
describe.each(CASES)("a member created and deleted in a run, once the run has a tree — $label", ({ permissions }) => {
	let api;

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	async function load() {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = await slothlet({ base: BASE, mode: "eager", runtime: "async", silent: true, permissions: permissions() });
		await api.slothlet.api.add("s", path.join(FIXTURE, "s"), { id: "S" });
		await api.slothlet.api.add("p", path.join(FIXTURE, "a"), { id: "A" });
		await api.slothlet.api.add("q", path.join(FIXTURE, "c"), { id: "C" });
		return api;
	}

	const ownersOf = (apiPath) => [...(api.slothlet.owner.get(apiPath) ?? [])];

	it("leaves nothing recorded for the member that ends deleted", async () => {
		await load();
		const inside = await api.slothlet.context.scope({
			context: {},
			isolation: "full",
			fn: async () => {
				expect(withSuppressedSlothletErrorOutputSync(() => api.q.maker.create("value"))).toBe("done");
				expect(withSuppressedSlothletErrorOutputSync(() => api.q.maker.deleteMade())).toBe("done");
				await api.slothlet.api.add("t", path.join(FIXTURE, "s"), { id: "T" });
				return withSuppressedSlothletErrorOutputSync(() => ({ owners: ownersOf("p.store.made"), made: api.p.store.made }));
			}
		});
		expect(inside).toEqual({ owners: [], made: undefined });
	});

	it("answers the member A created anew in the run as A's", async () => {
		await load();
		const inside = await api.slothlet.context.scope({
			context: {},
			isolation: "full",
			fn: async () => {
				expect(withSuppressedSlothletErrorOutputSync(() => api.q.maker.create("value"))).toBe("done");
				expect(withSuppressedSlothletErrorOutputSync(() => api.q.maker.deleteMade())).toBe("done");
				// A's write where nothing stands creates the member, as outside the run.
				expect(withSuppressedSlothletErrorOutputSync(() => api.p.peer.replaceMade())).toBe("done");
				await api.slothlet.api.add("t", path.join(FIXTURE, "s"), { id: "T" });
				return withSuppressedSlothletErrorOutputSync(() => ({ owners: ownersOf("p.store.made"), read: api.q.maker.readMade() }));
			}
		});
		// C's record went with C's delete, so the member A created is A's, as outside the run.
		expect(inside).toEqual({ owners: ["A"], read: "peer" });
	});
});

/**
 * A full reload keeps a member created on a removed module's node, as it keeps one a module added there: the
 * write that keeps it builds the parent the reloaded tree lacks, as an add builds one, and the owner is recorded
 * for the member that stands, not for a path nothing stands at.
 */
describe("a member created on a removed module's node is kept across a full reload", () => {
	let api;

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	async function load() {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = await slothlet({ base: BASE, mode: "eager", runtime: "async", silent: true, permissions: CASES[1].permissions() });
		await api.slothlet.api.add("s", path.join(FIXTURE, "s"), { id: "S" });
		await api.slothlet.api.add("p", path.join(FIXTURE, "a"), { id: "A" });
		await api.slothlet.api.add("q", path.join(FIXTURE, "c"), { id: "C" });
		return api;
	}

	const ownersOf = (apiPath) => [...(api.slothlet.owner.get(apiPath) ?? [])];
	// The member's value as the host reads it: a path the tree does not hold (its module is gone) reads as undefined.
	const madeOf = () => {
		try {
			return api.p.store.made;
		} catch {
			return undefined;
		}
	};

	it("answers the member added at the same path the same", async () => {
		await load();
		// The twin: the member a module adds at the path, as an add mounts it.
		await api.slothlet.api.add("p.store.made", () => "made", { id: "C" });
		expect(ownersOf("p.store.made")).toEqual(["C"]);
		await api.slothlet.api.remove("A");
		await api.slothlet.reload();
		expect({ call: withSuppressedSlothletErrorOutputSync(() => api.p.store.made()), owners: ownersOf("p.store.made") }).toEqual({
			call: "made",
			owners: ["C"]
		});
		await api.slothlet.api.add("p", path.join(FIXTURE, "a"), { id: "A" });
		expect({
			call: withSuppressedSlothletErrorOutputSync(() => api.p.store.made()),
			owners: ownersOf("p.store.made"),
			replace: withSuppressedSlothletErrorOutputSync(() => api.p.peer.replaceMade()),
			remove: withSuppressedSlothletErrorOutputSync(() => api.p.peer.deleteMade())
		}).toEqual({ call: "made", owners: ["C"], replace: "LOOSE_SET_NOT_OWNED", remove: "LOOSE_SET_NOT_OWNED" });
	});

	it("keeps the member C created on A's node across the same reload", async () => {
		await load();
		expect(withSuppressedSlothletErrorOutputSync(() => api.q.maker.create("value"))).toBe("done");
		await api.slothlet.api.remove("A");
		await api.slothlet.reload();
		expect({ made: madeOf(), owners: ownersOf("p.store.made") }).toEqual({ made: 1, owners: ["C"] });
		await api.slothlet.api.add("p", path.join(FIXTURE, "a"), { id: "A" });
		expect({
			made: api.p.store.made,
			owners: ownersOf("p.store.made"),
			replace: withSuppressedSlothletErrorOutputSync(() => api.p.peer.replaceMade()),
			remove: withSuppressedSlothletErrorOutputSync(() => api.p.peer.deleteMade())
		}).toEqual({ made: 1, owners: ["C"], replace: "LOOSE_SET_NOT_OWNED", remove: "LOOSE_SET_NOT_OWNED" });
	});
});

describe.each(CONFIGS)("what stands beside and after a created member — $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	/**
	 * Load the base module and mount `S` at `s`, `A` at `p` and `C` at `q`, with permissions off and the collision
	 * override on, so a per-call collision mode is honored.
	 * @returns {Promise<object>} The composed api.
	 */
	async function load() {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = await slothlet({ base: BASE, mode, runtime, silent: true, permissions: { mode: "off" }, api: { collision: { override: true } } });
		await api.slothlet.api.add("s", path.join(FIXTURE, "s"), { id: "S" });
		await api.slothlet.api.add("p", path.join(FIXTURE, "a"), { id: "A" });
		await api.slothlet.api.add("q", path.join(FIXTURE, "c"), { id: "C" });
		return api;
	}

	it("leaves the node module's own member as it is when a full reload puts back an object holding the same name", async () => {
		await load();
		expect(api.q.maker.create("obj")).toBe("done");
		for (let round = 0; round < 2; round++) {
			await api.slothlet.reload();
			expect({ own: api.p.store.v, made: api.p.store.made.v, stray: api.p.made }).toEqual({ own: "A-v", made: 1, stray: undefined });
		}
	});

	it("keeps a created class instance and its method when its last field is removed", async () => {
		await load();
		expect(api.q.maker.createInstance()).toBe("done");
		await api.slothlet.api.remove("p.store.inst.v");
		expect(api.p.store.inst).toBeDefined();
		expect(api.p.store.inst.hello()).toBe("boxed");
	});

	it("never answers an internal marker for an accessor another module's add over it was removed from", async () => {
		for (const reload of [false, true]) {
			await load();
			expect(api.q.maker.createAccessor()).toBe("done");
			await api.slothlet.api.add("p.store.made", { exports: { default: 1 } }, { id: "K", collision: { mode: "replace" } });
			if (reload) await api.slothlet.reload();
			await api.slothlet.api.remove("K");
			expect({ reload, kind: typeof api.p.store.made }).not.toEqual({ reload, kind: "symbol" });
		}
	});

	/**
	 * Add `K` over the member at `p.store.made`.
	 * @param {string|object} source - What `K` adds: a file path or a synthetic module.
	 * @param {"merge"|"replace"} mode - The collision mode of the add.
	 * @returns {Promise<void>}
	 */
	const addOver = (source, mode) => api.slothlet.api.add("p.store.made", source, { id: "K", collision: { mode } });

	it("keeps what a created object holds when a full reload rebuilds another module's merge over it", async () => {
		await load();
		expect(api.q.maker.create("obj")).toBe("done");
		await addOver({ exports: { v: "K-v", extra: 1 } }, "merge");
		// Nothing reads the member before the reload: a read here settles what the reload is being asked about.
		await api.slothlet.reload();
		expect({ v: api.p.store.made.v, extra: api.p.store.made.extra }).toEqual({ v: 1, extra: 1 });
	});

	it("answers another module's freshly loaded member after a full reload where its add replaced a created value", async () => {
		await load();
		expect(api.q.maker.create("value")).toBe("done");
		await addOver(path.join(FIXTURE, "k", "made.mjs"), "replace");
		const before = api.p.store.made.v;
		expect(before).toMatch(/^K-v-load/);
		await api.slothlet.reload();
		const after = api.p.store.made.v;
		expect(after).toBe(`K-v-load${globalThis.__createdCrossKLoads}`);
		expect(after).not.toBe(before);
	});

	it("gives a created function back when another module's add over it is removed", async () => {
		await load();
		expect(api.q.maker.create("fn")).toBe("done");
		await addOver({ exports: { default: 1 } }, "replace");
		expect(api.p.store.made).toBe(1);
		await api.slothlet.api.remove("K");
		expect(typeof api.p.store.made).toBe("function");
		expect(api.p.store.made()).toBe("made");
	});

	it.each([5, "abc"])("keeps the value C wrote over the object it created across two full reloads — %j", async (value) => {
		await load();
		expect(api.q.maker.create("obj")).toBe("done");
		expect(api.q.maker.overwriteMade(value)).toBe("done");
		for (let round = 0; round < 2; round++) {
			await api.slothlet.reload();
			expect(api.p.store.made).toBe(value);
		}
	});
});

/**
 * Permissions for the rows where a module replaces an object: `C` is granted the create at `p.store.made` and nothing
 * beneath it, so who may set a member of the object is ownership's answer.
 */
const REPLACED = [
	{ label: "permissions off", off: true, permissions: { mode: "off" } },
	{
		label: "policy allow",
		permissions: { policy: "allow", rules: [{ caller: "q.**", target: "p.store.made:write", effect: "allow" }] }
	},
	{
		label: "policy deny, owner granted",
		permissions: { policy: "deny", owner: true, rules: [{ caller: "q.**", target: "p.store.made:write", effect: "allow" }] }
	}
];

/** The loads a replacing module goes through before it writes. */
const AFTER_ADD = [
	{ label: "as added", load: async () => {} },
	{ label: "after a reload of K", load: (api) => api.slothlet.api.reload("K") },
	{ label: "after a full reload", load: (api) => api.slothlet.reload() }
];

describe.each(CONFIGS)("a module that replaced an object owns its members — $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	describe.each(REPLACED)("$label", ({ off, permissions }) => {
		const refused = off ? "done" : "LOOSE_SET_NOT_OWNED";
		const ownersOfV = () => [...(api.slothlet.owner.get("p.store.made.v") ?? [])];

		it.each(AFTER_ADD)("lets K set a member the object C created held, and refuses C — $label", async ({ load }) => {
			// A per-call collision mode is honoured only where the instance lets a call override its own.
			api = await slothlet({ base: BASE, mode, runtime, silent: true, permissions, api: { collision: { override: true } } });
			await api.slothlet.api.add("p", path.join(FIXTURE, "a"), { id: "A" });
			await api.slothlet.api.add("q", path.join(FIXTURE, "c"), { id: "C" });
			expect(api.q.maker.create("obj")).toBe("done");
			await api.slothlet.api.add("p.store.made", path.join(FIXTURE, "k", "own.mjs"), { id: "K", collision: { mode: "replace" } });
			await load(api);
			expect(await api.p.store.made.setV()).toBe("done");
			expect(api.p.store.made.v).toBe("K-set");
			expect(withSuppressedSlothletErrorOutputSync(() => api.q.maker.setMadeV())).toBe(refused);
			expect(api.p.store.made.v).toBe(off ? 3 : "K-set");
			const held = api.p.store.made.setV;
			await api.slothlet.api.remove("K");
			// The object C created is not on record, so nothing comes back; what K set goes with K.
			expect(api.p.store.made?.v).toBeUndefined();
			expect(ownersOfV()).not.toContain("K");
			expect(api.q.maker.create("obj")).toBe("done");
			expect(api.p.store.made.v).toBe(1);
			expect(api.q.maker.setMadeV()).toBe("done");
			expect(api.p.store.made.v).toBe(3);
			if (!off) {
				await withSuppressedSlothletErrorOutputSync(async () => {
					try {
						await held();
					} catch {
						// A removed module's call may be refused outright.
					}
				});
				expect(api.p.store.made.v).toBe(3);
			}
		});

		it.each(AFTER_ADD)("lets K set a member the object Z loaded held, and refuses Z — $label", async ({ load }) => {
			// A per-call collision mode is honoured only where the instance lets a call override its own.
			api = await slothlet({ base: BASE, mode, runtime, silent: true, permissions, api: { collision: { override: true } } });
			await api.slothlet.api.add("z", path.join(FIXTURE, "z"), { id: "Z" });
			await api.slothlet.api.add("z.box.data", path.join(FIXTURE, "k", "own.mjs"), { id: "K", collision: { mode: "replace" } });
			await load(api);
			expect(await api.z.box.data.setBoxV()).toBe("done");
			expect(api.z.box.data.v).toBe("K-set");
			expect(withSuppressedSlothletErrorOutputSync(() => api.z.poke.setV())).toBe(refused);
			expect(api.z.box.data.v).toBe(off ? 3 : "K-set");
			await api.slothlet.api.remove("K");
			expect(api.z.box.data.v).toBe(1);
			expect(api.z.poke.setV()).toBe("done");
			expect(api.z.box.data.v).toBe(3);
		});
	});
});

/** `C` is granted the create at `p.store.made` and `D` everything on `A`'s node; `C` creates on each kind of holder. */
const STACKED_RULES = [
	{ caller: "q.**", target: "p.store.made:write", effect: "allow" },
	{ caller: "d.**", target: "p.**:write", effect: "allow" },
	{ caller: "d.**", target: "z.**:write", effect: "allow" },
	{ caller: "q.**", target: "h.kinds.*.made:write", effect: "allow" },
	{ caller: "q.**", target: "h.kinds.plain.fn.made:write", effect: "allow" },
	{ caller: "q.**", target: "h.kinds.leaf.two:write", effect: "allow" }
];

/** The member of `A`'s node the rows are about. */
const MADE = "p.store.made";

describe.each(CONFIGS)("a created member under other modules' adds and removes — $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	/**
	 * Load `A` at `p`, the holder kinds at `h`, `C` at `q` and a second writer `D` at `d`.
	 * @param {object} [permissions] - The permissions config.
	 * @returns {Promise<object>} The composed api.
	 */
	async function load(permissions = { policy: "allow", rules: STACKED_RULES }) {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = await slothlet({ base: BASE, mode, runtime, silent: true, permissions, api: { collision: { override: true } } });
		await api.slothlet.api.add("s", path.join(FIXTURE, "s"), { id: "S" });
		await api.slothlet.api.add("p", path.join(FIXTURE, "a"), { id: "A" });
		await api.slothlet.api.add("h", path.join(FIXTURE, "h"), { id: "H" });
		await api.slothlet.api.add("q", path.join(FIXTURE, "c"), { id: "C" });
		await api.slothlet.api.add("d", path.join(FIXTURE, "c"), { id: "D" });
		return api;
	}

	const quiet = (step) => withSuppressedSlothletErrorOutputSync(step);
	const ownersOf = (apiPath) => [...(api.slothlet.owner.get(apiPath) ?? [])];
	const node = () => api.p.store.made;
	const create = () => expect(quiet(() => api.q.maker.makeAt("p.store", "made", "big"))).toBe("done");
	const over = (id, file = "setter.mjs", collisionMode = "replace") =>
		api.slothlet.api.add(MADE, path.join(FIXTURE, "k", file), { id, collision: { mode: collisionMode } });
	const writeC = (key = "v") => quiet(() => api.q.maker.makeAt(MADE, key, "value"));
	// `A`'s answer through a reference: what it gave, or the error it raised.
	const run = (step) => {
		try {
			return String(step());
		} catch (error) {
			return error?.code ?? error?.name ?? String(error);
		}
	};

	it.each([
		["a number", 7],
		["a function", () => "K"]
	])("keeps the member the replacing module set when the creator is removed, by id and by path — %s", async (_label, value) => {
		for (const byPath of [false, true]) {
			await load();
			create();
			await over("K");
			expect(node().putK(MADE, "v", value)).toBe("done");
			// Read first: the member is materialized before the removal.
			expect(typeof node().v).toBe(typeof value);
			await (byPath ? api.slothlet.api.remove(MADE, "C") : api.slothlet.api.remove("C"));
			expect({ byPath, kind: typeof node().v, owners: ownersOf(`${MADE}.v`) }).toEqual({ byPath, kind: typeof value, owners: ["K"] });
			expect(node().putK(MADE, "v", 8)).toBe("done");
		}
		// The same over an object a module added.
		await load();
		await api.slothlet.api.add(MADE, { exports: { default: { v: 1 } } }, { id: "C2" });
		await over("K");
		expect(node().putK(MADE, "v", value)).toBe("done");
		await api.slothlet.api.remove("C2");
		expect({ kind: typeof node().v, owners: ownersOf(`${MADE}.v`) }).toEqual({ kind: typeof value, owners: ["K"] });
	});

	it.each([
		["a function", () => "K"],
		["an array", [2]],
		["an object", { n: 2 }]
	])("keeps the member the replacing module's only when nothing read it before the creator is removed — %s", async (_label, value) => {
		for (const byPath of [false, true]) {
			await load();
			create();
			await over("K");
			expect(node().putK(MADE, "v", value)).toBe("done");
			await (byPath ? api.slothlet.api.remove(MADE, "C") : api.slothlet.api.remove("C"));
			// Two reads: what the first one builds is `K`'s.
			expect(typeof node().v).toBe(typeof value);
			expect({ byPath, kind: typeof node().v, owners: ownersOf(`${MADE}.v`) }).toEqual({ byPath, kind: typeof value, owners: ["K"] });
			if (byPath) expect(writeC()).toBe("LOOSE_SET_NOT_OWNED");
			expect(node().putK(MADE, "v", 8)).toBe("done");
		}
	});

	it.each([
		["a number", 7],
		["a function", () => "host"],
		["an object", { n: 2 }]
	])("keeps the member the host wrote on the replacing module's node when the creator is removed — %s", async (_label, value) => {
		for (const byPath of [false, true])
			for (const read of [false, true]) {
				await load();
				create();
				await over("K");
				node().v = value;
				if (read) expect(typeof node().v).toBe(typeof value);
				await (byPath ? api.slothlet.api.remove(MADE, "C") : api.slothlet.api.remove("C"));
				expect({ byPath, read, kind: typeof node().v, owners: ownersOf(`${MADE}.v`) }).toEqual({
					byPath,
					read,
					kind: typeof value,
					owners: []
				});
				if (byPath) expect(writeC()).toBe("LOOSE_SET_NOT_OWNED");
			}
	});

	it.each([
		["a number", 7],
		["a function", () => "L"],
		["an object", { n: 2 }]
	])("keeps the member a module merged onto the replacing one wrote when the creator is removed — %s", async (_label, value) => {
		for (const byPath of [false, true])
			for (const withK of [false, true])
				for (const read of [false, true]) {
					await load();
					create();
					await over("K");
					await over("L", "setter.mjs", "merge");
					if (!withK) await api.slothlet.api.remove("K");
					expect(node().putK(MADE, "v", value)).toBe("done");
					const [owner] = ownersOf(`${MADE}.v`).filter((id) => id !== "C");
					if (read) expect(typeof node().v).toBe(typeof value);
					await (byPath ? api.slothlet.api.remove(MADE, "C") : api.slothlet.api.remove("C"));
					expect({ byPath, withK, read, kind: typeof node().v, owners: ownersOf(`${MADE}.v`) }).toEqual({
						byPath,
						withK,
						read,
						kind: typeof value,
						owners: [owner]
					});
					if (byPath) expect(writeC()).toBe("LOOSE_SET_NOT_OWNED");
				}
	});

	it.each([
		["a number", 7],
		["a function", () => "L"],
		["an object", { n: 2 }]
	])(
		"keeps the member written on the second replacing module's node when the module both replaced is removed — %s",
		async (_label, value) => {
			// By id only: a removal by path and id takes the value with it whether or not a module was added over it.
			for (const early of [false, true])
				for (const host of [false, true])
					for (const read of [false, true]) {
						await load();
						await api.slothlet.api.add(MADE, { exports: { default: { v: 1 } } }, { id: "C2" });
						await over("K");
						await over("L");
						if (!early) await api.slothlet.api.remove("K");
						if (host) node().v = value;
						else expect(node().putK(MADE, "v", value)).toBe("done");
						if (early) await api.slothlet.api.remove("K");
						if (read) expect(typeof node().v).toBe(typeof value);
						await api.slothlet.api.remove("C2");
						expect({ early, host, read, kind: typeof node().v }).toEqual({ early, host, read, kind: typeof value });
						expect(ownersOf(`${MADE}.v`)).not.toContain("C2");
					}
		}
	);

	it.each([
		["a function", () => "K"],
		["an array", [2]],
		["an object", { n: 2 }]
	])("keeps what the replacing module set across its reload and a full reload — %s", async (_label, value) => {
		for (const reload of ["K", "full"]) {
			await load();
			create();
			await over("K");
			expect(node().putK(MADE, "v", value)).toBe("done");
			// Read first: a reload of its setter keeps a member set at runtime only once it has been materialized.
			expect(typeof node().v).toBe(typeof value);
			await (reload === "full" ? api.slothlet.reload() : api.slothlet.api.reload("K"));
			// `C`'s record stays listed beneath `K`'s, hidden: it owns nothing.
			expect({ reload, kind: typeof node().v, owners: ownersOf(`${MADE}.v`).sort() }).toEqual({
				reload,
				kind: typeof value,
				owners: ["C", "K"]
			});
			expect(writeC()).toBe("LOOSE_SET_NOT_OWNED");
			await api.slothlet.api.remove("K");
			expect(node()?.v).toBeUndefined();
		}
	});

	it("lets the replacing module add a key to the object it exports", async () => {
		await load();
		create();
		await over("K", "nested.mjs");
		expect(node().addW()).toBe("done");
	});

	it("lets the second of two replacing modules write once the first is removed", async () => {
		await load();
		create();
		await over("K");
		await over("L");
		await api.slothlet.api.remove("K");
		expect(node().putK(MADE, "v", "L")).toBe("done");
	});

	it("brings nothing of the created object back under the first replacing module after a full reload", async () => {
		await load();
		create();
		await over("K");
		await over("L");
		await api.slothlet.reload();
		await api.slothlet.api.remove("L");
		expect(Object.keys(node()).sort()).toEqual(["extra", "putK"]);
	});

	it("refuses the creator the second replacing module's member after full reloads", async () => {
		await load();
		create();
		await over("K");
		await over("L");
		expect(node().putK(MADE, "v", { by: "L" })).toBe("done");
		for (const reload of ["full", "full", "L", "K"]) {
			await (reload === "full" ? api.slothlet.reload() : api.slothlet.api.reload(reload));
			expect({ reload, write: writeC(), by: node().v?.by }).toEqual({ reload, write: "LOOSE_SET_NOT_OWNED", by: "L" });
		}
	});

	it.each([
		["set as a value", "setter.mjs", () => node().putK(MADE, "v", "K!")],
		["set as an object", "setter.mjs", () => node().putK(MADE, "v", { n: 1 })],
		["exported", "valued.mjs", () => "done"],
		["exported and written again", "valued.mjs", () => node().putKv(5)]
	])("refuses the creator the replacing module's member in a run with its own tree — %s", async (_label, file, set) => {
		for (const nested of [false, true]) {
			await load();
			create();
			await over("K", file);
			expect(set()).toBe("done");
			expect(writeC()).toBe("LOOSE_SET_NOT_OWNED");
			const scope = (fn) => api.slothlet.context.scope({ context: {}, isolation: "full", fn });
			const body = async () => {
				await api.slothlet.api.add("t", path.join(FIXTURE, "s"), { id: "T" });
				return { write: writeC(), owners: ownersOf(`${MADE}.v`) };
			};
			const inside = await (nested ? scope(() => scope(body)) : scope(body));
			expect({ nested, ...inside }).toEqual({ nested, write: "LOOSE_SET_NOT_OWNED", owners: ["K"] });
		}
	});

	it("leaves the merged module's members when the creator is removed by path or by id", async () => {
		for (const [creator, byPath] of [
			["C", false],
			["C", true],
			["C2", false],
			["C2", true]
		]) {
			await load();
			if (creator === "C") create();
			else await api.slothlet.api.add(MADE, { exports: { default: { only: 1 } } }, { id: "C2" });
			await over("K", "valued.mjs", "merge");
			await (byPath ? api.slothlet.api.remove(MADE, creator) : api.slothlet.api.remove(creator));
			expect({ creator, byPath, f: node()?.f }).toEqual({ creator, byPath, f: "K-f" });
		}
	});

	it("records nothing for what is not there once both replacing modules are removed, in either order", async () => {
		for (const [reload, order] of [
			[false, ["L", "K"]],
			[true, ["L", "K"]],
			[false, ["K", "L"]],
			[true, ["K", "L"]]
		]) {
			await load();
			create();
			await over("K");
			await over("L");
			if (reload) await api.slothlet.reload();
			for (const id of order) await api.slothlet.api.remove(id);
			expect({ reload, order, v: node()?.v, owners: ownersOf(`${MADE}.v`) }).toEqual({ reload, order, v: undefined, owners: [] });
		}
	});

	it("records a member another module sets on the replacing module's node as that module's", async () => {
		for (const reload of [false, true]) {
			await load();
			create();
			await over("K");
			expect(quiet(() => api.d.maker.makeAt(MADE, "z", "value"))).toBe("done");
			if (reload) await api.slothlet.reload();
			expect({ reload, owners: ownersOf(`${MADE}.z`), write: writeC("z") }).toEqual({
				reload,
				owners: ["D"],
				write: "LOOSE_SET_NOT_OWNED"
			});
		}
	});

	it("records a member the creator writes again on the replacing module's node as the creator's", async () => {
		await load({ policy: "allow", rules: [...STACKED_RULES, { caller: "q.**", target: `${MADE}.v:write`, effect: "allow" }] });
		create();
		await over("K");
		expect(quiet(() => api.d.maker.makeAt(MADE, "z", "value"))).toBe("done");
		expect(writeC()).toBe("done");
		expect({ owners: ownersOf(`${MADE}.v`), write: quiet(() => node().putK(MADE, "v", "K!")) }).toEqual({
			owners: ["C"],
			write: "LOOSE_SET_NOT_OWNED"
		});
		await api.slothlet.api.remove("K");
		expect({ v: node().v, owners: ownersOf(`${MADE}.v`) }).toEqual({ v: 1, owners: ["C"] });
	});

	it("forgets the created members the tree no longer holds once the replacing module is removed", async () => {
		for (const byPath of [false, true]) {
			await load();
			create();
			await over("K");
			expect(quiet(() => api.d.maker.makeAt(MADE, "z", "value"))).toBe("done");
			await (byPath ? api.slothlet.api.remove(MADE, "K") : api.slothlet.api.remove("K"));
			expect({ byPath, z: node().z, zOwners: ownersOf(`${MADE}.z`), v: node().v, vOwners: ownersOf(`${MADE}.v`) }).toEqual({
				byPath,
				z: 1,
				zOwners: ["D"],
				v: undefined,
				vOwners: []
			});
		}
	});

	it("frees the name a member created and deleted on the replacing module's node had", async () => {
		await load();
		await api.slothlet.api.add("z", path.join(FIXTURE, "z"), { id: "Z" });
		await api.slothlet.api.add("z.box.data", path.join(FIXTURE, "k", "own.mjs"), { id: "K", collision: { mode: "replace" } });
		expect(quiet(() => api.d.maker.makeAt("z.box.data", "v", "value"))).toBe("done");
		expect(quiet(() => api.d.maker.deleteAt("z.box.data", "v"))).toBe("done");
		// What `Z` loaded stays on record, hidden; nothing of `D`'s does.
		expect({ owners: ownersOf("z.box.data.v"), write: await api.z.box.data.setBoxV() }).toEqual({ owners: ["Z"], write: "done" });
	});

	it.each(["map", "set", "date"])("keeps a created %s when a field it was given is removed by path", async (shape) => {
		await load({ mode: "off" });
		expect(api.q.maker.makeAt("p.store", "made", shape)).toBe("done");
		expect(api.q.maker.makeAt(MADE, "f", "value")).toBe("done");
		// A field of the instance is part of its value: nothing is recorded for it, and the removal answers false.
		expect(await api.slothlet.api.remove(`${MADE}.f`)).toBe(false);
		expect(node()?.constructor?.name?.toLowerCase()).toBe(shape);
	});

	it("makes a member created on a function the creator's, the first and the second", async () => {
		for (const then of ["remove", "reload", "full", "partial"]) {
			await load();
			const inRun = then === "full" || then === "partial";
			const createBoth = () => ({
				first: quiet(() => api.q.maker.makeAt("h.kinds.leaf", "made", "value")),
				second: quiet(() => api.q.maker.makeAt("h.kinds.leaf", "two", "value")),
				owners: [ownersOf("h.kinds.leaf.made"), ownersOf("h.kinds.leaf.two")],
				peer: quiet(() => api.h.peer.put("h.kinds.leaf", "made", 2))
			});
			const made = inRun ? await api.slothlet.context.scope({ context: {}, isolation: then, fn: createBoth }) : createBoth();
			expect({ then, ...made }).toEqual({ then, first: "done", second: "done", owners: [["C"], ["C"]], peer: "LOOSE_SET_NOT_OWNED" });
			if (then === "remove") {
				await api.slothlet.api.remove("C");
				expect([api.h.kinds.leaf.made, api.h.kinds.leaf.two]).toEqual([undefined, undefined]);
			}
			if (then === "reload") {
				await api.slothlet.reload();
				expect({ made: api.h.kinds.leaf.made, owners: ownersOf("h.kinds.leaf.made") }).toEqual({ made: 1, owners: ["C"] });
			}
		}
	});

	it("leaves a member created on a function inside a data object the object's module's", async () => {
		await load();
		expect(quiet(() => api.q.maker.makeAt("h.kinds.plain.fn", "made", "value"))).toBe("done");
		expect({ owners: ownersOf("h.kinds.plain.fn.made"), write: api.h.peer.put("h.kinds.plain.fn", "made", 2) }).toEqual({
			owners: [],
			write: "done"
		});
	});

	it.each(["leaf", "Cls"])("no longer reaches the removed module's code through the holder that stays — %s", async (holder) => {
		for (const added of [false, true]) {
			await load();
			if (added) await api.slothlet.api.add(`h.kinds.${holder}.made`, { exports: { default: 1 } }, { id: "C2" });
			else expect(quiet(() => api.q.maker.makeAt(`h.kinds.${holder}`, "made", "value"))).toBe("done");
			const answer = (held) => (holder === "leaf" ? held() : new held().hi());
			const kept = api.h.kinds[holder];
			expect(run(() => answer(kept))).toBe(holder === "leaf" ? "leaf" : "hi");
			await api.slothlet.api.remove("H");
			expect(Number(api.h.kinds[holder].made)).toBe(1);
			for (const held of [kept, api.h.kinds[holder]]) expect(["leaf", "hi"]).not.toContain(quiet(() => run(() => answer(held))));
		}
	});
});
