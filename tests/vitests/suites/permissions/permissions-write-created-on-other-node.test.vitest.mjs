/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-write-created-on-other-node.test.vitest.mjs
 *	@Date: 2026-12-19T12:41:59-08:00 (1797712919)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T14:12:00-08:00 (1798236720)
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
		 * Load a twin row's api: the same options as {@link load} with the collision override on, so the per-call
		 * collision mode a twin's replace-add passes is honored. Twin rows only; the loader does not touch the
		 * module-level api, so a deep row's twin side can hold a second instance beside the row's own.
		 * @param {object} [permissions] - The permissions config.
		 * @returns {Promise<object>} The composed api, mounted with `A` and `B` at `p`.
		 */
		async function loadTwin(permissions) {
			const twin = await slothlet({ base: BASE, mode, runtime, silent: true, permissions, api: { collision: { override: true } } });
			await twin.slothlet.api.add("p", path.join(FIXTURE, "a"), { id: "A" });
			await twin.slothlet.api.add("p", path.join(FIXTURE, "b"), { id: "B" });
			return twin;
		}

		/**
		 * The modules the ownership record names for a path.
		 * @param {string} apiPath - The api path.
		 * @returns {string[]} The moduleIDs, in the order recorded.
		 */
		const ownersOf = (apiPath) => [...(api.slothlet.owner.get(apiPath) ?? [])];

		describe.each(CASES)("$label", ({ permissions, peerReplace, fnRead }) => {
			/** What B's read of a member it created answers: a function member's read calls it, and the deny case refuses the call. */
			const readBack = (kind) => (kind === "fn" ? fnRead : READ_BACK[kind]);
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

			it("keeps the member B created on A's node when A is removed, before and across reloads, and takes it away with B", async () => {
				for (const kind of ["value", "fn", "obj"]) {
					await load(permissions);
					expect(withSuppressedSlothletErrorOutputSync(() => api.p.maker.create("node", kind))).toBe("done");
					// Before any reload: the member stands on the tree that lost its holder module, and the record names B
					// (#1741) — the check that decides whether the removal's walk or the reload loses it. In lazy mode the
					// removal runs before the folder has been read, so the keep does not depend on the node having been
					// materialized.
					if (mode !== "lazy") {
						expect(api.p.store.made).toBeDefined();
						expect(ownersOf("p.store.made")).toEqual(["B"]);
					}
					await api.slothlet.api.remove("A");
					// The container p.store stays — a member of B's still mounted lives under it (#1741) — and holds ONLY
					// B's member: A's own members went with A.
					expect(api.p.store.made).toBeDefined();
					expect(ownersOf("p.store.made")).toEqual(["B"]);
					expect(Object.keys(api.p.store)).toEqual(["made"]);
					expect("data" in api.p.store).toBe(false);
					expect("plain" in api.p.store).toBe(false);
					expect("tag" in api.p.store).toBe(false);
					expect("label" in api.p.store).toBe(false);
					expect(api.p.store.data).toBeUndefined();
					// A function member is dropped by JSON, so the JSON read answers per kind.
					expect(JSON.stringify(api.p.store)).toBe(kind === "fn" ? "{}" : JSON.stringify({ made: kind === "value" ? 1 : { v: 1 } }));
					for (let round = 0; round < 3; round++) {
						await api.slothlet.reload();
						expect(api.p.store.made).toBeDefined();
						expect(ownersOf("p.store.made")).toEqual(["B"]);
					}
					// Removing B takes the member it created — and the container that held only it — away, and it stays
					// gone across a reload. The mount point held nothing else, so it goes with them.
					await api.slothlet.api.remove("B");
					expect(api.p).toBeUndefined();
					expect(ownersOf("p.store.made")).toEqual([]);
					await api.slothlet.reload();
					expect(api.p).toBeUndefined();
					expect(ownersOf("p.store.made")).toEqual([]);
				}
				// The same end state when B is removed first: B's member goes with B, A's members stand, and removing A
				// then takes the container, and the mount point it emptied, with it.
				await load(permissions);
				expect(withSuppressedSlothletErrorOutputSync(() => api.p.maker.create("node", "obj"))).toBe("done");
				await api.slothlet.api.remove("B");
				expect(api.p.store.made).toBeUndefined();
				expect(api.p.store.data).toBeDefined();
				expect(await api.slothlet.api.remove("A")).toBe(true);
				expect(api.p).toBeUndefined();
				expect(ownersOf("p.store.made")).toEqual([]);
			});

			it.each([
				["two levels", "a.b"],
				["three levels", "a.b.c"]
			])(
				"keeps B's created member under A's own containers when A is removed and prunes A's members at each level, then takes the kept containers with B — %s (#1741)",
				async (_label, at) => {
					await load(permissions);
					expect(withSuppressedSlothletErrorOutputSync(() => api.p.maker.create("node", "obj"))).toBe("done");
					expect(withSuppressedSlothletErrorOutputSync(() => api.p.maker.createDeep(at, "value"))).toBe("done");
					await api.slothlet.api.remove("A");
					// The containers A owned stay — they hold B's created member below — and hold only what is still
					// alive: A's own members beside it went with A, at every level (#1741). The twin makes the same steps
					// through `api.add` / `api.remove` with B's id, and the answers must match.
					const keys = (x) => Object.keys(x).sort();
					const shape = (x) => ({
						store: keys(x.p.store),
						a: keys(x.p.store.a),
						b: keys(x.p.store.a.b),
						c: at === "a.b.c" ? keys(x.p.store.a.b.c) : undefined,
						made: [...x.slothlet.owner.get(`p.store.${at}.made`)],
						// A key-ordered stringify: the two trees may hold their keys in different orders.
						json: JSON.stringify(x.p.store, ["made", "a", "b", "c", "v"])
					});
					const twin = await loadTwin(permissions);
					try {
						await twin.slothlet.api.add("p.store.made", { exports: { default: { v: 1 } } }, { id: "B" });
						await twin.slothlet.api.add(`p.store.${at}.made`, { exports: { default: 1 } }, { id: "B" });
						await twin.slothlet.api.remove("A");
						expect(shape(api)).toEqual(shape(twin));
					} finally {
						await twin.slothlet.shutdown();
					}
					expect(shape(api)).toEqual({
						store: ["a", "made"],
						a: ["b"],
						b: at === "a.b.c" ? ["c"] : ["made"],
						c: at === "a.b.c" ? ["made"] : undefined,
						made: ["B"],
						json: JSON.stringify({ made: { v: 1 }, a: { b: at === "a.b.c" ? { c: { made: 1 } } : { made: 1 } } }, [
							"made",
							"a",
							"b",
							"c",
							"v"
						])
					});
					// Removing B then takes its member, and the kept containers that held only it, away — the mount point
					// held nothing else and goes with them.
					await api.slothlet.api.remove("B");
					expect(api.p).toBeUndefined();
					expect(ownersOf(`p.store.${at}.made`)).toEqual([]);
				}
			);

			it.each([
				["by id", "A", true],
				["by path", "p.store", false]
			])(
				"keeps B's members under A's containers when A is removed %s, across a reload, and A's re-add (#1741)",
				async (_label, target, keeps) => {
					await load(permissions);
					expect(withSuppressedSlothletErrorOutputSync(() => api.p.maker.create("node", "obj"))).toBe("done");
					expect(withSuppressedSlothletErrorOutputSync(() => api.p.maker.createDeep("a.b", "value"))).toBe("done");
					await api.slothlet.api.remove(target);
					if (keeps) {
						// By id the removal keeps B's created members under A's containers and prunes A's own members
						// beside them (#1741).
						expect(api.p.store.a.b.made).toBeDefined();
						expect(ownersOf("p.store.a.b.made")).toEqual(["B"]);
						expect(api.p.store.a.b.side).toBeUndefined();
					} else {
						// By path the removal takes the whole subtree at the path — a single-path removal is a whole-subtree
						// removal by design — so B's created member under it goes with it.
						expect(api.p.store).toBeUndefined();
						expect(ownersOf("p.store.a.b.made")).toEqual([]);
					}
					await api.slothlet.reload();
					// The reload settles the removal the same way.
					if (keeps) {
						expect(api.p.store.a.b.made).toBeDefined();
						expect(ownersOf("p.store.a.b.made")).toEqual(["B"]);
						expect(api.p.store.a.b.side).toBeUndefined();
					} else {
						expect(api.p.store).toBeUndefined();
						expect(ownersOf("p.store.a.b.made")).toEqual([]);
					}
					// A added again brings its own members back; by id B's kept member stands beside them, by path it
					// stays gone.
					await api.slothlet.api.add("p", path.join(FIXTURE, "a"), { id: "A" });
					expect(api.p.store.data).toBeDefined();
					expect(api.p.store.a.side).toBeDefined();
					if (keeps) {
						expect(api.p.store.a.b.made).toBeDefined();
						expect(ownersOf("p.store.a.b.made")).toEqual(["B"]);
					} else {
						expect(api.p.store.a.b.made).toBeUndefined();
					}
				}
			);

			it("puts the creation back beneath the adds made over it, in the order the adds keep, in the run's own tree too", async () => {
				await load(permissions);
				expect(withSuppressedSlothletErrorOutputSync(() => api.p.maker.create("node", "obj"))).toBe("done");
				await api.slothlet.api.add("p.store.made", path.join(FIXTURE, "b"), { id: "K1" });
				await api.slothlet.api.add("p.store.made", path.join(FIXTURE, "b"), { id: "K2" });
				expect(ownersOf("p.store.made")).toEqual(["B", "K1", "K2"]);
				await api.slothlet.reload();
				// The reload puts B's creation back beneath the contributions made over it, so the order the adds keep
				// answers as it did before (#1741) — not creator above the first add's.
				expect(ownersOf("p.store.made")).toEqual(["B", "K1", "K2"]);
				// A full-isolation run's own tree answers the same order.
				const inRun = await api.slothlet.context.scope({ context: {}, isolation: "full", fn: () => ownersOf("p.store.made") });
				expect(inRun).toEqual(["B", "K1", "K2"]);
			});

			it("leaves no record behind when a run creates and deletes the member, and answers a new create as B's", async () => {
				for (const kind of ["value", "fn", "obj"]) {
					await load(permissions);
					await api.slothlet.context.scope({
						context: {},
						isolation: "partial",
						fn: async () => {
							expect(withSuppressedSlothletErrorOutputSync(() => api.p.maker.create("node", kind))).toBe("done");
							expect(withSuppressedSlothletErrorOutputSync(() => api.p.maker.deleteMade("node"))).toBe("done");
						}
					});
					// The create and the delete are both the run's: nothing is recorded for the member, and the path it
					// stood at answers no owner after the run (#1741).
					expect(api.p.store.made).toBeUndefined();
					expect(ownersOf("p.store.made")).toEqual([]);
					// Created anew, it is B's, and A's replace of it is refused as it is outside the run.
					expect(withSuppressedSlothletErrorOutputSync(() => api.p.maker.create("node", kind))).toBe("done");
					expect(ownersOf("p.store.made")).toEqual(["B"]);
					expect(withSuppressedSlothletErrorOutputSync(() => api.p.peer.replaceMade("node"))).toBe(peerReplace);
					expect(ownersOf("p.store.made")).toEqual(["B"]);
				}
			});

			// A full-isolation run keeps the writes its module code makes through `self`; they answer in the run and
			// die with it (CONTEXT-PROPAGATION.md). The rows here take each scenario three ways: no tree (the run
			// never gets one — the instance answers unchanged after), and with a tree of its own, made by an api.add
			// inside the run before the writes and after them — where the member and owner answer as the twin's, the
			// same steps made through `api.slothlet.api.add` with the creator's own id (#1736).
			const RUN_KINDS = [
				["function", "fn"],
				["object", "obj"],
				["plain value", "value"]
			];
			/** The value each kind creates, as the twin's `api.add` makes it. */
			const RUN_VALUES = { value: 1, fn: () => "made", obj: { v: 1 } };
			/**
			 * Capture what the member at `p.store.made` answers inside the run: its read and the owners recorded.
			 * @param {object} api - The composed api.
			 * @returns {Promise<{read: string, owners: string[]}>} The read and the owners.
			 */
			const inRunState = async (api) => ({
				read: api.p.maker.readMade("node"),
				owners: [...(api.slothlet.owner.get("p.store.made") ?? [])]
			});
			/**
			 * The twin of a run scenario: the same steps made through `api.add` / `api.remove` with the creator's own
			 * id, in a run that has a tree of its own (the first add inside it gives it one).
			 * @param {object} api - The composed api.
			 * @param {string} kind - The kind created, a key of RUN_VALUES.
			 * @param {("delete"|"createAgain"|"replace")[]} steps - The steps after the first create.
			 * @returns {Promise<Array<{read: string, owners: string[]}>>} What each step left.
			 */
			const twin = async (api, kind, steps) => {
				const seen = [];
				// The twin's value goes in as a synthetic leaf's default export: a bare number is not content
				// `api.add` takes, and this shape mounts the same value for every kind.
				const leaf = () => ({ exports: { default: RUN_VALUES[kind] } });
				await api.slothlet.api.add("p.helper", path.join(FIXTURE, "b"), { id: "H" });
				await api.slothlet.api.add("p.store.made", leaf(), { id: "B" });
				seen.push(await inRunState(api));
				for (const step of steps) {
					if (step === "delete") await api.slothlet.api.remove("p.store.made", "B");
					else if (step === "createAgain") await api.slothlet.api.add("p.store.made", leaf(), { id: "B" });
					// The replace places the function kind, as the module's own replace does.
					else
						await api.slothlet.api.add(
							"p.store.made",
							{ exports: { default: RUN_VALUES.fn } },
							{ id: "B", collision: { mode: "replace" } }
						);
					seen.push(await inRunState(api));
				}
				return seen;
			};

			it.each(RUN_KINDS)(
				"full run, no tree, create and delete the member: the run keeps its writes, the instance is unchanged (%s)",
				async (_label, kind) => {
					await load(permissions);
					const seen = await api.slothlet.context.scope({
						context: {},
						isolation: "full",
						fn: async () => {
							expect(withSuppressedSlothletErrorOutputSync(() => api.p.maker.create("node", kind))).toBe("done");
							expect(api.p.maker.readMade("node")).toBe(readBack(kind));
							expect(withSuppressedSlothletErrorOutputSync(() => api.p.maker.deleteMade("node"))).toBe("done");
							return api.p.maker.readMade("node");
						}
					});
					// Inside the run the member reads as the last write left it: there after the create, gone after the
					// delete. The instance was never touched: no member, no owner recorded, the same after a reload.
					expect(seen).toBe("undefined");
					expect(api.p.store.made).toBeUndefined();
					expect(ownersOf("p.store.made")).toEqual([]);
					await api.slothlet.reload();
					expect(api.p.store.made).toBeUndefined();
					expect(ownersOf("p.store.made")).toEqual([]);
				}
			);

			it.each(RUN_KINDS)(
				"full run with its own tree before the writes, create and delete the member: as the twin's (%s)",
				async (_label, kind) => {
					api = await loadTwin(permissions);
					const own = await api.slothlet.context.scope({
						context: {},
						isolation: "full",
						fn: async () => {
							// The add gives the run a tree of its own; the writes land there.
							await api.slothlet.api.add("p.helper", path.join(FIXTURE, "b"), { id: "H" });
							expect(withSuppressedSlothletErrorOutputSync(() => api.p.maker.create("node", kind))).toBe("done");
							const afterCreate = await inRunState(api);
							expect(withSuppressedSlothletErrorOutputSync(() => api.p.maker.deleteMade("node"))).toBe("done");
							return [afterCreate, await inRunState(api)];
						}
					});
					expect(own).toEqual(await api.slothlet.context.scope({ context: {}, isolation: "full", fn: () => twin(api, kind, ["delete"]) }));
					expect(api.p.store.made).toBeUndefined();
					expect(ownersOf("p.store.made")).toEqual([]);
				}
			);

			it.each(RUN_KINDS)(
				"full run with its own tree made after the writes, create and delete the member: the replay carries them as the twin's (%s)",
				async (_label, kind) => {
					api = await loadTwin(permissions);
					const own = await api.slothlet.context.scope({
						context: {},
						isolation: "full",
						fn: async () => {
							expect(withSuppressedSlothletErrorOutputSync(() => api.p.maker.create("node", kind))).toBe("done");
							expect(withSuppressedSlothletErrorOutputSync(() => api.p.maker.deleteMade("node"))).toBe("done");
							// The add gives the run its tree now: the replay carries the kept create and its delete, so
							// the member stays gone and no owner is recorded for it (#1736).
							await api.slothlet.api.add("p.helper", path.join(FIXTURE, "b"), { id: "H" });
							return inRunState(api);
						}
					});
					// The answer after the replay is the twin's after its own delete — the steps before the tree are
					// the run's kept ones, not states the twin's run-tree registry answers for.
					const twinStates = await api.slothlet.context.scope({ context: {}, isolation: "full", fn: () => twin(api, kind, ["delete"]) });
					expect(own).toEqual(twinStates[twinStates.length - 1]);
					expect(api.p.store.made).toBeUndefined();
					expect(ownersOf("p.store.made")).toEqual([]);
				}
			);

			it.each(RUN_KINDS)(
				"full run, no tree, create, delete and create the member again: the run keeps its writes, the instance is unchanged (%s)",
				async (_label, kind) => {
					await load(permissions);
					const seen = await api.slothlet.context.scope({
						context: {},
						isolation: "full",
						fn: async () => {
							expect(withSuppressedSlothletErrorOutputSync(() => api.p.maker.create("node", kind))).toBe("done");
							expect(withSuppressedSlothletErrorOutputSync(() => api.p.maker.deleteMade("node"))).toBe("done");
							expect(withSuppressedSlothletErrorOutputSync(() => api.p.maker.create("node", kind))).toBe("done");
							return api.p.maker.readMade("node");
						}
					});
					// The second create reads back inside the run as the creator's own; the instance was never touched.
					expect(seen).toBe(readBack(kind));
					expect(api.p.store.made).toBeUndefined();
					expect(ownersOf("p.store.made")).toEqual([]);
					await api.slothlet.reload();
					expect(api.p.store.made).toBeUndefined();
					expect(ownersOf("p.store.made")).toEqual([]);
				}
			);

			it.each(RUN_KINDS)(
				"full run with its own tree, create, delete and create the member again: the new create's record stands as the twin's (%s)",
				async (_label, kind) => {
					api = await loadTwin(permissions);
					const own = await api.slothlet.context.scope({
						context: {},
						isolation: "full",
						fn: async () => {
							await api.slothlet.api.add("p.helper", path.join(FIXTURE, "b"), { id: "H" });
							expect(withSuppressedSlothletErrorOutputSync(() => api.p.maker.create("node", kind))).toBe("done");
							const afterCreate = await inRunState(api);
							expect(withSuppressedSlothletErrorOutputSync(() => api.p.maker.deleteMade("node"))).toBe("done");
							const afterDelete = await inRunState(api);
							expect(withSuppressedSlothletErrorOutputSync(() => api.p.maker.create("node", kind))).toBe("done");
							return [afterCreate, afterDelete, await inRunState(api)];
						}
					});
					// The delete in the run takes the first create's record with it, and the second create records the
					// creator again — as the twin's add, remove and add do (#1741).
					expect(own).toEqual(
						await api.slothlet.context.scope({ context: {}, isolation: "full", fn: () => twin(api, kind, ["delete", "createAgain"]) })
					);
					expect(api.p.store.made).toBeUndefined();
					expect(ownersOf("p.store.made")).toEqual([]);
				}
			);

			it.each(RUN_KINDS)(
				"full run, no tree, create and replace the member with another kind: the run keeps its writes, the instance is unchanged (%s)",
				async (_label, kind) => {
					await load(permissions);
					const seen = await api.slothlet.context.scope({
						context: {},
						isolation: "full",
						fn: async () => {
							expect(withSuppressedSlothletErrorOutputSync(() => api.p.maker.create("node", kind))).toBe("done");
							expect(withSuppressedSlothletErrorOutputSync(() => api.p.maker.create("node", "fn"))).toBe("done");
							return api.p.maker.readMade("node");
						}
					});
					// The replace is a write over what the run's create placed; the run's own final write reads back.
					expect(seen).toBe(readBack("fn"));
					expect(api.p.store.made).toBeUndefined();
					expect(ownersOf("p.store.made")).toEqual([]);
					await api.slothlet.reload();
					expect(api.p.store.made).toBeUndefined();
					expect(ownersOf("p.store.made")).toEqual([]);
				}
			);

			it.each(RUN_KINDS)(
				"full run with its own tree, create and replace the member with another kind: as the twin's (%s)",
				async (_label, kind) => {
					api = await loadTwin(permissions);
					const own = await api.slothlet.context.scope({
						context: {},
						isolation: "full",
						fn: async () => {
							await api.slothlet.api.add("p.helper", path.join(FIXTURE, "b"), { id: "H" });
							expect(withSuppressedSlothletErrorOutputSync(() => api.p.maker.create("node", kind))).toBe("done");
							const afterCreate = await inRunState(api);
							expect(withSuppressedSlothletErrorOutputSync(() => api.p.maker.create("node", "fn"))).toBe("done");
							return [afterCreate, await inRunState(api)];
						}
					});
					expect(own).toEqual(await api.slothlet.context.scope({ context: {}, isolation: "full", fn: () => twin(api, kind, ["replace"]) }));
					expect(api.p.store.made).toBeUndefined();
					expect(ownersOf("p.store.made")).toEqual([]);
				}
			);

			it("still forgets the record when a run deletes a member a create before the run left recorded", async () => {
				await load(permissions);
				expect(withSuppressedSlothletErrorOutputSync(() => api.p.maker.create("node", "obj"))).toBe("done");
				expect(ownersOf("p.store.made")).toEqual(["B"]);
				await api.slothlet.context.scope({
					context: {},
					isolation: "partial",
					fn: async () => {
						expect(withSuppressedSlothletErrorOutputSync(() => api.p.maker.deleteMade("node"))).toBe("done");
					}
				});
				expect(api.p.store.made).toBeUndefined();
				expect(ownersOf("p.store.made")).toEqual([]);
			});

			it.each(RUN_KINDS)(
				"partial run with a tree made after the delete: the member created anew answers as the twin's and the instance keeps the delete (%s)",
				async (_label, kind) => {
					api = await loadTwin(permissions);
					const own = await api.slothlet.context.scope({
						context: {},
						isolation: "partial",
						fn: async () => {
							expect(withSuppressedSlothletErrorOutputSync(() => api.p.maker.create("node", kind))).toBe("done");
							expect(withSuppressedSlothletErrorOutputSync(() => api.p.maker.deleteMade("node"))).toBe("done");
							// The run gets its tree now. The replay of the changes the run kept must name no owner for
							// the member the delete removed, or B's create anew would answer A's (#1736).
							await api.slothlet.api.add("p.helper", path.join(FIXTURE, "b"), { id: "H" });
							expect(withSuppressedSlothletErrorOutputSync(() => api.p.maker.create("node", kind))).toBe("done");
							return api.p.maker.readMade("node");
						}
					});
					// In the run the member created anew answers as the twin's — the same steps made through `api.add` /
					// `api.remove` with B's id in a partial run that gets its tree at the same point (#1736).
					const twinStates = await api.slothlet.context.scope({
						context: {},
						isolation: "partial",
						fn: async () => {
							const leaf = () => ({ exports: { default: RUN_VALUES[kind] } });
							await api.slothlet.api.add("p.store.made", leaf(), { id: "B" });
							await api.slothlet.api.remove("p.store.made", "B");
							await api.slothlet.api.add("p.helper", path.join(FIXTURE, "b"), { id: "H" });
							await api.slothlet.api.add("p.store.made", leaf(), { id: "B" });
							return api.p.maker.readMade("node");
						}
					});
					expect(own).toBe(twinStates);
					// The first create and its delete land on the instance and persist; the re-create inside the run's
					// own tree dies with the run: the instance keeps the delete.
					expect(api.p.store.made).toBeUndefined();
					expect(ownersOf("p.store.made")).toEqual([]);
				}
			);

			it("registers nothing for a module removed before its construction events land", async () => {
				await load(permissions);
				await api.slothlet.api.add("m", path.join(FIXTURE, "b"), { id: "M" });
				expect(api.m.maker).toBeDefined();
				await api.slothlet.api.remove("M");
				// The removal takes the module's members and their records, and the construction events its add made
				// register no owner for a path nothing stands at, across a reload (#1741).
				expect(api.m).toBeUndefined();
				expect(ownersOf("m.maker")).toEqual([]);
				await api.slothlet.reload();
				expect(api.m).toBeUndefined();
				expect(ownersOf("m.maker")).toEqual([]);
			});

			it("keeps A's members B wrote over when B is removed, by id and by path, across reloads (#1854)", async () => {
				for (const by of ["id", "path"]) {
					await load(permissions);
					expect(withSuppressedSlothletErrorOutputSync(() => api.p.kit.defineOwnAccessor())).toBe("ok");
					for (const [target, kind] of [
						["tag", "value"],
						["label", "fn"],
						["plain", "obj"],
						["acc", "accessor"]
					]) {
						expect(withSuppressedSlothletErrorOutputSync(() => api.p.maker.writeOver(`p.store.${target}`, kind))).toBe("done");
					}
					await api.slothlet.reload();
					for (const target of ["tag", "label", "plain", "acc"]) expect(api.p?.store?.[target]).toBeDefined();
					if (by === "id") await api.slothlet.api.remove("B");
					else await api.slothlet.api.remove("p.maker");
					await api.slothlet.reload();
					// Removing a writer never takes away a member another module still holds: what B wrote over A's
					// members stands, or is restored to A, as #1854 decides — this row asserts the member EXISTS and
					// never whose value stands in it (#1854).
					for (const target of ["tag", "label", "plain", "acc"]) expect(api.p?.store?.[target]).toBeDefined();
				}
			});
		});
	}
);
