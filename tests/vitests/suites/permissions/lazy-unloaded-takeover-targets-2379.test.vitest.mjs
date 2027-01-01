/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/lazy-unloaded-takeover-targets-2379.test.vitest.mjs
 *	@Date: 2026-12-27T10:12:23-08:00 (1798395143)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-28T02:02:04-08:00 (1798452124)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Every target a takeover of an unloaded node can name, against eager's answer (#2379).
 *
 * Deleting or replacing a node that has not loaded yet is held to the reads it takes over (`docs/PERMISSIONS.md`), and
 * the answer a write gets must be eager's whenever eager's answer does not depend on what the file lists: the owner's
 * own folder, allows that cover the whole folder, no rule that could apply beneath, and the permission system off all
 * answer as eager does before the load. Where the answer does depend on it, the write is refused until the node has
 * loaded — a deny whose pattern reaches beneath the node through the start-up scan, a `deny` policy that leaves
 * something beneath uncovered, and a takeover of another module's node, which may hold a private member of that
 * module beneath it — and the refusal of the last kind names the path to `await`, after which the same write answers
 * as eager does. The same hold answers for every shape of target the start-up scan decides from: a file, a
 * member beneath one, two levels down, and a loaded parent with an unloaded child.
 *
 * Fixtures: `api_tests/api_test_2379_lazy_takeover_targets` — `ns/leaf.mjs` (a file), `ns/deep/` holding `inner.mjs`
 * and `run.mjs`, `ns/spare.mjs` (a private member of the module's own), `ext/ext.mjs` with its own folder `ext/box/`,
 * `mod/` the caller; `api_tests/api_test_2379_lazy_private_member/foreign` — the module `api.add` mounts, whose
 * `box/` holds private members of its own (`inner.mjs`'s `__x` and `__fn`, `p.mjs`'s `__s`) beside public ones, and
 * `plain/` which holds none; `api_tests/api_test_2379_pattern_reach` — `ns/leaf.mjs` holding `sub`, `ns/deep/inner.mjs`
 * holding `a.b.c`, for the patterns the start-up scan answers from. Eager is the reference for every row: the same
 * rules in eager mode give the answers the lazy rows are held to.
 */
import { describe, it, expect, afterEach, beforeAll, afterAll } from "vitest";
import { resolve } from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import slothletInstance from "@cldmv/slothlet";
import { API_TEST_BASE, withSuppressedSlothletErrorOutput } from "../../setup/vitest-helper.mjs";

/**
 * Create an instance with `permissions.provenance` pinned off (#597, #682): these cases run this file's own code
 * inside module calls, which vitest's runner transforms, so provenance would refuse it.
 * @param {object} config - The instance's configuration.
 * @returns {Promise<object>} The api.
 */
const slothlet = (config) =>
	slothletInstance(config?.permissions ? { ...config, permissions: { caller: { provenance: false }, ...config.permissions } } : config);

const BASE = resolve(API_TEST_BASE, "api_test_2379_lazy_takeover_targets");
// The module `api.add` mounts is the `foreign/` folder itself: a mount whose root holds one entry composes that
// entry eagerly, and the rows here need the mount's own folders to be nodes that have not loaded.
const FOREIGN = resolve(API_TEST_BASE, "api_test_2379_lazy_private_member", "foreign");
const REACH = resolve(API_TEST_BASE, "api_test_2379_pattern_reach");
const ISSUE = resolve(API_TEST_BASE, "api_test_2379_issue_example");
// The module the last describe mounts, whose folders hold public members only: the delete's refusal is the
// unloaded-privacy ask alone, nothing eager's own read of the loaded members would refuse.
const WIDE = resolve(API_TEST_BASE, "api_test_2379_lazy_takeover_wide");

describe.each([{ runtime: "async" }, { runtime: "live" }])(
	"a takeover of an unloaded node answers as eager does, per target (#2379) — $runtime",
	({ runtime }) => {
		/** The api of the row in flight. @type {object|null} */
		let api = null;

		afterEach(async () => {
			if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
			api = null;
		});

		/**
		 * Boot the fixture in the mode asked, with the rules asked.
		 * @param {string} mode - The instance's mode ("eager" or "lazy").
		 * @param {object} [permissions] - The permissions config; omitted when the system is off.
		 * @returns {Promise<object>} The api.
		 */
		const boot = async (mode, permissions) => {
			api = await slothlet(
				permissions ? { base: BASE, mode, runtime, silent: true, permissions } : { base: BASE, mode, runtime, silent: true }
			);
			return api;
		};

		/**
		 * Run one of the caller module's changes, reporting `"done"` or the error code it was refused with.
		 * @param {object} instance - The api.
		 * @param {string} op - The caller module's export to run.
		 * @param {string} [mount="mod"] - The module the export is run on.
		 * @returns {Promise<string>} The outcome.
		 */
		const outcome = async (instance, op, mount = "mod") => {
			try {
				await instance[mount][op]();
				return "done";
			} catch (error) {
				return error?.code ?? String(error);
			}
		};

		/**
		 * Load the node a write takes over, by its api path, before the write runs: a refusal holds until the node the
		 * write names has loaded, and after that await the answer is eager's.
		 * @param {object} instance - The api.
		 * @param {string} awaitPath - The api path to load ("ns.deep").
		 * @returns {Promise<void>}
		 */
		const loadPath = async (instance, awaitPath) => {
			let node = instance;
			for (const segment of awaitPath.split(".")) node = await node[segment];
		};

		/**
		 * One case in three states: eager, lazy before the node has loaded, and lazy after `await api.ns`.
		 * @param {object} permissions - The permissions config the case runs under.
		 * @param {string} op - The caller module's export the case runs.
		 * @param {string} eager - The outcome eager gives; the answer lazy is held to once the node has loaded.
		 * @param {string} before - The outcome lazy gives before the node has loaded.
		 * @param {string} [awaitPath="ns"] - The api path to load before the last leg.
		 * @returns {Promise<void>}
		 */
		const caseStates = async (permissions, op, eager, before, awaitPath = "ns") => {
			await withSuppressedSlothletErrorOutput(async () => {
				expect(await outcome(await boot("eager", permissions), op)).toBe(eager);
				expect(await outcome(await boot("lazy", permissions), op)).toBe(before);
				const loaded = await boot("lazy", permissions);
				await loadPath(loaded, awaitPath);
				expect(await outcome(loaded, op)).toBe(eager);
			});
		};

		it("a file target is held to the rule beneath it (deny ns.leaf.label)", async () => {
			await caseStates(
				{ mode: "on", policy: "allow", rules: [{ caller: "mod.**", target: "ns.leaf.label", effect: "deny" }] },
				"delLeaf",
				"PERMISSION_DENIED",
				"PERMISSION_DENIED",
				"ns.leaf"
			);
		});

		it("a target two levels down is held to the rule beneath it (deny ns.deep.inner.label)", async () => {
			await caseStates(
				{ mode: "on", policy: "allow", rules: [{ caller: "mod.**", target: "ns.deep.inner.label", effect: "deny" }] },
				"delInner",
				"PERMISSION_DENIED",
				"PERMISSION_DENIED",
				"ns.deep.inner"
			);
		});

		it("a loaded parent with an unloaded child is held to the rule beneath the child", async () => {
			await withSuppressedSlothletErrorOutput(async () => {
				const permissions = { mode: "on", policy: "allow", rules: [{ caller: "mod.**", target: "ns.deep.inner.label", effect: "deny" }] };
				expect(await outcome(await boot("eager", permissions), "delNs")).toBe("PERMISSION_DENIED");
				const loaded = await boot("lazy", permissions);
				await loaded.ns;
				expect(await outcome(loaded, "delNs")).toBe("PERMISSION_DENIED");
			});
		});

		it("an allow policy with allows covering the whole folder answers as eager does (deny policy with allows)", async () => {
			await caseStates(
				{
					mode: "on",
					policy: "deny",
					rules: [
						{ caller: "mod.**", target: "ns.deep", effect: "allow" },
						{ caller: "mod.**", target: "ns.deep.**", effect: "allow" }
					]
				},
				"delDeep",
				"done",
				"done",
				"ns.deep"
			);
		});

		it("a deny policy leaves what no allow covers refused, as eager does (control)", async () => {
			await caseStates(
				{
					mode: "on",
					policy: "deny",
					rules: [
						{ caller: "mod.**", target: "ns.deep", effect: "allow" },
						{ caller: "mod.**", target: "ns.deep.**", effect: "allow" }
					]
				},
				"delLeaf",
				"PERMISSION_DENIED",
				"PERMISSION_DENIED",
				"ns.leaf"
			);
		});

		it("a module's own folder is answered as eager does under the owner grant", async () => {
			await withSuppressedSlothletErrorOutput(async () => {
				const permissions = { mode: "on", policy: "deny", owner: true };
				expect(await outcome(await boot("eager", permissions), "delOwnBox", "ext")).toBe("done");
				expect(await outcome(await boot("lazy", permissions), "delOwnBox", "ext")).toBe("done");
				const loaded = await boot("lazy", permissions);
				await loaded.ext;
				expect(await outcome(loaded, "delOwnBox", "ext")).toBe("done");
			});
		});

		it("another module of the initial load answers as eager does under the owner grant (control)", async () => {
			// The initial load's modules share one owner, so the grant covers ext.box for mod as it covers ext's own
			// folder; eager answers the same, and the row holds lazy to it.
			await caseStates({ mode: "on", policy: "deny", owner: true }, "delExtBox", "done", "done", "ext");
		});

		it("an explicit deny beneath the folder refuses the owner too, as eager does", async () => {
			await withSuppressedSlothletErrorOutput(async () => {
				const permissions = {
					mode: "on",
					policy: "deny",
					owner: true,
					rules: [{ caller: "**", target: "ext.box.inner.label", effect: "deny" }]
				};
				const eager = await boot("eager", permissions);
				expect(await outcome(eager, "delOwnBox", "ext")).toBe("PERMISSION_DENIED");
				const before = await boot("lazy", permissions);
				await before.ext;
				expect(await outcome(before, "delOwnBox", "ext")).toBe("PERMISSION_DENIED");
				const loaded = await boot("lazy", permissions);
				await loaded.ext;
				expect(await outcome(loaded, "delOwnBox", "ext")).toBe("PERMISSION_DENIED");
			});
		});

		/**
		 * One case in three states over the module composed by `api.add`, whose folder holds private members of its
		 * own: eager, lazy before the node has loaded, and lazy after it has. The caller module runs one of its own
		 * changes against the foreign module's nodes, which take the private members beneath them over.
		 * @param {object} permissions - The permissions config the case runs under.
		 * @param {string} op - The caller module's export the case runs.
		 * @param {string} eager - The outcome eager gives; the answer lazy is held to once the node has loaded.
		 * @param {string} before - The outcome lazy gives before the node has loaded.
		 * @param {string} [awaitPath="foreign.box"] - The api path to load before the last leg.
		 * @returns {Promise<void>}
		 */
		const caseStatesForeign = async (permissions, op, eager, before, awaitPath = "foreign.box") => {
			await withSuppressedSlothletErrorOutput(async () => {
				const build = async (mode) => {
					const instance = await boot(mode, permissions);
					await instance.slothlet.api.add("foreign", FOREIGN, { id: "foreign" });
					return instance;
				};
				expect(await outcome(await build("eager"), op)).toBe(eager);
				expect(await outcome(await build("lazy"), op)).toBe(before);
				const loaded = await build("lazy");
				await loadPath(loaded, awaitPath);
				expect(await outcome(loaded, op)).toBe(eager);
			});
		};

		/**
		 * One case in three states over the module composed by `api.add`, where the foreign module has first written a
		 * private member of its own onto its own unloaded folder at runtime (`foreign.writeLate` queues it through the
		 * stand-in): eager, where the member sits on the loaded folder; lazy before the node has loaded, where it is
		 * queued; and lazy after the folder has loaded, where the queued member has landed.
		 * @param {object} permissions - The permissions config the case runs under.
		 * @param {string} op - The caller module's export the case runs.
		 * @param {string} eager - The outcome eager gives; the answer lazy is held to once the node has loaded.
		 * @returns {Promise<void>}
		 */
		const caseStatesForeignLate = async (permissions, op, eager) => {
			await withSuppressedSlothletErrorOutput(async () => {
				const build = async (mode) => {
					const instance = await boot(mode, permissions);
					await instance.slothlet.api.add("foreign", FOREIGN, { id: "foreign" });
					await instance.foreign.writeLate();
					return instance;
				};
				expect(await outcome(await build("eager"), op)).toBe(eager);
				expect(await outcome(await build("lazy"), op)).toBe("PERMISSION_DENIED");
				const loaded = await build("lazy");
				await loadPath(loaded, "foreign.box");
				expect(await outcome(loaded, op)).toBe(eager);
			});
		};

		it("a write to another module's private member's own path is refused before the node has loaded, as eager does", async () => {
			// Module privacy is absolute: no rule and no owner grant reaches it (#260), and it decides a write to a
			// private member's own path in every state, the load included, so the write check's own privacy decision
			// refuses it before the node has loaded exactly as it refuses it after.
			await caseStatesForeign(
				{ mode: "on", policy: "allow" },
				"delForeignX",
				"PERMISSION_DENIED",
				"PERMISSION_DENIED",
				"foreign.box.inner"
			);
		});

		it("the module's own private member's own path answers as eager does in every state (control)", async () => {
			// ns/spare.mjs exports a private `__own`; the module that owns it deletes it off the unloaded file's node
			// as eager does, in every state.
			await caseStates({ mode: "on", policy: "allow" }, "delOwnPrivate", "done", "done", "ns.spare");
		});

		it("a takeover of another module's folder holding a private callable is refused in every state, as eager does", async () => {
			// The added subtree's leaves are known before the load: the write is held to every path the ownership
			// registry records beneath the node, so a private member's own path is privacy-refused before the node has
			// loaded exactly as it is after, and as eager refuses it.
			await caseStatesForeign(
				{
					mode: "on",
					policy: "deny",
					owner: true,
					rules: [{ caller: "**", target: "**", effect: "allow" }]
				},
				"delForeignBox",
				"PERMISSION_DENIED",
				"PERMISSION_DENIED"
			);
		});

		it("a takeover of another module's unloaded folder is refused until awaited, under an allow policy", async () => {
			// Whether a private member of the foreign module sits beneath its folder is the file's to answer, so the
			// takeover waits for the load under an allow policy with no rule of its own: after `await api.foreign.box`
			// the same delete answers as eager does, refused at the private callable the folder holds.
			await caseStatesForeign({ mode: "on", policy: "allow" }, "delForeignBox", "PERMISSION_DENIED", "PERMISSION_DENIED");
		});

		it("a takeover of another module's unloaded file is refused until awaited, under an allow policy", async () => {
			// One await of the path the refusal names loads the unloaded folder above the file and the file itself, and
			// the same delete then answers as eager does, refused at `foreign.box.p.__s`.
			await caseStatesForeign({ mode: "on", policy: "allow" }, "delForeignP", "PERMISSION_DENIED", "PERMISSION_DENIED", "foreign.box.p");
		});

		it("a full write grant does not let a module delete another's unloaded folder without an await", async () => {
			await caseStatesForeign(
				{ mode: "on", policy: "allow", rules: [{ caller: "mod.**", target: "foreign.**:write", effect: "allow" }] },
				"delForeignBox",
				"PERMISSION_DENIED",
				"PERMISSION_DENIED"
			);
		});

		it("folder scope holds the unloaded takeover to the same question", async () => {
			await caseStatesForeign(
				{ mode: "on", policy: "allow", private: { scope: "folder" } },
				"delForeignBox",
				"PERMISSION_DENIED",
				"PERMISSION_DENIED"
			);
		});

		it("after the awaited load the takeover answers as eager does when nothing private sits beneath", async () => {
			// foreign/plain holds no private member, so eager lets the delete through; before the load the takeover is
			// refused like any other of another module's nodes, and after the await it answers as eager does.
			await caseStatesForeign({ mode: "on", policy: "allow" }, "delForeignPlain", "done", "PERMISSION_DENIED", "foreign.plain");
		});

		it("a member another module wrote onto its own unloaded folder at runtime keeps the delete refused", async () => {
			// foreign.writeLate queues `self.foreign.box.__late` through the stand-in; eager refuses the delete at the
			// member the folder holds, and the unloaded takeover is refused until awaited for it too, all four rule
			// sets (this row under an allow policy, the next three under a deny policy with the owner grant and a full
			// allow, a full write grant, and folder scope).
			await caseStatesForeignLate({ mode: "on", policy: "allow" }, "delForeignBox", "PERMISSION_DENIED");
		});

		it("a member another module wrote onto its own unloaded folder at runtime keeps the replace refused", async () => {
			await caseStatesForeignLate({ mode: "on", policy: "allow" }, "repForeignBox", "PERMISSION_DENIED");
		});

		it("a runtime-written member refuses the takeover under a deny policy with the owner grant and a full allow", async () => {
			await caseStatesForeignLate(
				{
					mode: "on",
					policy: "deny",
					owner: true,
					rules: [{ caller: "**", target: "**", effect: "allow" }]
				},
				"delForeignBox",
				"PERMISSION_DENIED"
			);
		});

		it("a runtime-written member refuses the takeover under a full write grant", async () => {
			await caseStatesForeignLate(
				{ mode: "on", policy: "allow", rules: [{ caller: "mod.**", target: "foreign.**:write", effect: "allow" }] },
				"delForeignBox",
				"PERMISSION_DENIED"
			);
		});

		it("a runtime-written member refuses the takeover under folder scope", async () => {
			await caseStatesForeignLate({ mode: "on", policy: "allow", private: { scope: "folder" } }, "delForeignBox", "PERMISSION_DENIED");
		});

		it("the refusal of another module's unloaded folder names the path to await", async () => {
			// The message says the node has not loaded and names it, so a caller with a correct rule set is not sent to
			// look for a wrong one: the hint carries the path, and awaiting it once — the folder above included — is
			// enough for the next try to answer as eager does.
			await withSuppressedSlothletErrorOutput(async () => {
				const instance = await boot("lazy", { mode: "on", policy: "allow" });
				await instance.slothlet.api.add("foreign", FOREIGN, { id: "foreign" });
				let error = null;
				try {
					await instance.mod.delForeignBox();
				} catch (caught) {
					error = caught;
				}
				expect(error?.code).toBe("PERMISSION_DENIED");
				expect(error?.details?.paths).toEqual(["foreign.box.inner", "foreign.box.p", "foreign.box.spare"]);
				expect(String(error?.hint)).toContain("foreign.box.inner, foreign.box.p, foreign.box.spare");
				expect(String(error?.hint)).toContain("has not loaded");
				await instance.foreign.box;
				expect(await outcome(instance, "delForeignBox")).toBe("PERMISSION_DENIED");
			});
		});

		it("a call-only deny does not refuse the takeover, as eager does", async () => {
			await caseStates(
				{ mode: "on", policy: "allow", rules: [{ caller: "mod.**", target: "ns.deep.run:call", effect: "deny" }] },
				"delDeep",
				"done",
				"done",
				"ns.deep"
			);
		});

		it("a call-only deny still refuses the call itself (control)", async () => {
			await caseStates(
				{ mode: "on", policy: "allow", rules: [{ caller: "mod.**", target: "ns.deep.run:call", effect: "deny" }] },
				"callRun",
				"PERMISSION_DENIED",
				"PERMISSION_DENIED",
				"ns.deep.run"
			);
		});

		it("a deny whose condition does not hold now does not refuse the takeover", async () => {
			await caseStates(
				{
					mode: "on",
					policy: "allow",
					rules: [{ caller: "mod.**", target: "ns.deep.inner.label", effect: "deny", condition: { lock: true } }]
				},
				"delDeep",
				"done",
				"done",
				"ns.deep"
			);
		});

		it("an allow whose condition does not hold now does not lift a deny policy", async () => {
			await caseStates(
				{
					mode: "on",
					policy: "deny",
					rules: [{ caller: "mod.**", target: "ns.deep.**", effect: "allow", condition: { lock: true } }]
				},
				"delDeep",
				"PERMISSION_DENIED",
				"PERMISSION_DENIED",
				"ns.deep"
			);
		});

		it("a more specific allow beats a deny that reaches beneath, as eager does", async () => {
			await caseStates(
				{
					mode: "on",
					policy: "allow",
					rules: [
						{ caller: "mod.**", target: "ns.**", effect: "deny" },
						{ caller: "mod.**", target: "ns.deep", effect: "allow" },
						{ caller: "mod.**", target: "ns.deep.**", effect: "allow" }
					]
				},
				"delDeep",
				"done",
				"done",
				"ns.deep"
			);
		});

		it("the broad deny still refuses what no specific allow covers (control)", async () => {
			await caseStates(
				{
					mode: "on",
					policy: "allow",
					rules: [
						{ caller: "mod.**", target: "ns.**", effect: "deny" },
						{ caller: "mod.**", target: "ns.deep", effect: "allow" },
						{ caller: "mod.**", target: "ns.deep.**", effect: "allow" }
					]
				},
				"delLeaf",
				"PERMISSION_DENIED",
				"PERMISSION_DENIED",
				"ns.leaf"
			);
		});

		it("a member the host removed stops taking refusals from the start-up scan", async () => {
			await withSuppressedSlothletErrorOutput(async () => {
				const permissions = { mode: "on", policy: "allow", rules: [{ caller: "mod.**", target: "ns.deep.inner.label", effect: "deny" }] };
				const eager = await boot("eager", permissions);
				delete eager.ns.deep;
				expect(await outcome(eager, "replaceDeep")).toBe("done");
				const instance = await boot("lazy", permissions);
				await instance.ns;
				delete instance.ns.deep;
				expect(await outcome(instance, "replaceDeep")).toBe("done");
			});
		});

		it("a deny naming a member the file does not export refuses until the node has loaded, then answers as eager does", async () => {
			await caseStates(
				{ mode: "on", policy: "allow", rules: [{ caller: "mod.**", target: "ns.deep.inner.nothere", effect: "deny" }] },
				"delDeep",
				"done",
				"PERMISSION_DENIED",
				"ns.deep"
			);
		});

		it("a deny policy with allows on exactly the members that exist refuses until the node has loaded", async () => {
			await caseStates(
				{
					mode: "on",
					policy: "deny",
					// "Exactly the members that exist": every node the tree holds, folder nodes included — the write takes
					// over the target node itself, whose own access the write check asks too, as eager's walk does.
					rules: [
						{ caller: "mod.**", target: "ns.deep", effect: "allow" },
						{ caller: "mod.**", target: "ns.deep.inner", effect: "allow" },
						{ caller: "mod.**", target: "ns.deep.inner.label", effect: "allow" },
						{ caller: "mod.**", target: "ns.deep.inner.other", effect: "allow" },
						{ caller: "mod.**", target: "ns.deep.run", effect: "allow" }
					]
				},
				"delDeep",
				"done",
				"PERMISSION_DENIED",
				"ns.deep"
			);
		});

		it("the permission system off answers as eager does", async () => {
			await caseStates(undefined, "delDeep", "done", "done");
		});
	}
);

describe.each([{ runtime: "async" }, { runtime: "live" }])(
	"a takeover of an unloaded node is decided from the patterns the start-up scan answers from (#2379) — $runtime",
	({ runtime }) => {
		/** The api of the row in flight. @type {object|null} */
		let api = null;

		afterEach(async () => {
			if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
			api = null;
		});

		/**
		 * Boot the pattern fixture in the mode asked, with the rules asked.
		 * @param {string} mode - The instance's mode ("eager" or "lazy").
		 * @param {string} policy - The permissions policy ("allow" or "deny").
		 * @param {object[]} rules - The rules the case runs under.
		 * @returns {Promise<object>} The api.
		 */
		const boot = async (mode, policy, rules) =>
			(api = await slothlet({ base: REACH, mode, runtime, silent: true, permissions: { mode: "on", policy, rules } }));

		/**
		 * Run one of the caller module's changes, reporting `"done"` or the error code it was refused with.
		 * @param {object} instance - The api.
		 * @param {string} op - The caller module's export to run.
		 * @returns {Promise<string>} The outcome.
		 */
		const outcome = async (instance, op) => {
			try {
				await instance.mod[op]();
				return "done";
			} catch (error) {
				return error?.code ?? String(error);
			}
		};

		/**
		 * One case in three states: eager, lazy before the node has loaded, and lazy after the path is awaited.
		 * @param {string} policy - The permissions policy ("allow" or "deny").
		 * @param {object[]} rules - The rules the case runs under.
		 * @param {string} op - The caller module's export the case runs.
		 * @param {string} eager - The outcome eager gives; the answer lazy is held to once the node has loaded.
		 * @param {string} before - The outcome lazy gives before the node has loaded.
		 * @param {string} awaitPath - The api path to load before the last leg.
		 * @returns {Promise<void>}
		 */
		const caseStates = async (policy, rules, op, eager, before, awaitPath) => {
			await withSuppressedSlothletErrorOutput(async () => {
				expect(await outcome(await boot("eager", policy, rules), op)).toBe(eager);
				expect(await outcome(await boot("lazy", policy, rules), op)).toBe(before);
				const loaded = await boot("lazy", policy, rules);
				let node = loaded;
				for (const segment of awaitPath.split(".")) node = await node[segment];
				expect(await outcome(loaded, op)).toBe(eager);
			});
		};

		it("a deny with a partial wildcard on the caller's side reaches beneath (ns.d*.inner.label)", async () => {
			await caseStates(
				"allow",
				[{ caller: "mod.**", target: "ns.d*.inner.label", effect: "deny" }],
				"delDeep",
				"PERMISSION_DENIED",
				"PERMISSION_DENIED",
				"ns.deep"
			);
		});

		it("a deny with a partial wildcard on the first segment reaches beneath (n*.deep.inner.label)", async () => {
			await caseStates(
				"allow",
				[{ caller: "mod.**", target: "n*.deep.inner.label", effect: "deny" }],
				"delDeep",
				"PERMISSION_DENIED",
				"PERMISSION_DENIED",
				"ns.deep"
			);
		});

		it("a deny with a partial wildcard on the last literal reaches beneath (ns.*p.inner.label)", async () => {
			await caseStates(
				"allow",
				[{ caller: "mod.**", target: "ns.*p.inner.label", effect: "deny" }],
				"delDeep",
				"PERMISSION_DENIED",
				"PERMISSION_DENIED",
				"ns.deep"
			);
		});

		it("a deny whose `**` spans the folder and the file reaches beneath (ns.d**.label)", async () => {
			await caseStates(
				"allow",
				[{ caller: "mod.**", target: "ns.d**.label", effect: "deny" }],
				"delDeep",
				"PERMISSION_DENIED",
				"PERMISSION_DENIED",
				"ns.deep"
			);
		});

		it("a deny naming a member three levels down reaches beneath (ns.d*.*.a.b.c)", async () => {
			await caseStates(
				"allow",
				[{ caller: "mod.**", target: "ns.d*.*.a.b.c", effect: "deny" }],
				"delDeep",
				"PERMISSION_DENIED",
				"PERMISSION_DENIED",
				"ns.deep"
			);
		});

		it("a deny policy is not lifted by allows that stop a level short of what the file holds", async () => {
			// The file holds inner.a.b.c, three levels beneath the folder; the allows name one and two levels only, so
			// what the write takes over is not covered, as eager's walk refuses at a.b.c.
			await caseStates(
				"deny",
				[
					{ caller: "mod.**", target: "ns.deep", effect: "allow" },
					{ caller: "mod.**", target: "ns.deep.*", effect: "allow" },
					{ caller: "mod.**", target: "ns.deep.*.*", effect: "allow" }
				],
				"delDeep",
				"PERMISSION_DENIED",
				"PERMISSION_DENIED",
				"ns.deep"
			);
		});

		it("a deny over the whole subtree is not lifted by allows that match the probe spelling", async () => {
			// The deny `ns.deep.**` covers the folder and everything beneath it; the allows name one and two levels, and
			// none of them covers the subtree, as eager refuses the write at inner.label.
			await caseStates(
				"deny",
				[
					{ caller: "mod.**", target: "ns.deep.**", effect: "deny" },
					{ caller: "mod.**", target: "ns.deep", effect: "allow" },
					{ caller: "mod.**", target: "ns.deep.*", effect: "allow" },
					{ caller: "mod.**", target: "ns.deep.*.*", effect: "allow" }
				],
				"delDeep",
				"PERMISSION_DENIED",
				"PERMISSION_DENIED",
				"ns.deep"
			);
		});

		it("a deny over everything beneath the mount is not lifted by those allows either", async () => {
			await caseStates(
				"deny",
				[
					{ caller: "mod.**", target: "ns.**", effect: "deny" },
					{ caller: "mod.**", target: "ns.deep", effect: "allow" },
					{ caller: "mod.**", target: "ns.deep.*", effect: "allow" },
					{ caller: "mod.**", target: "ns.deep.*.*", effect: "allow" }
				],
				"delDeep",
				"PERMISSION_DENIED",
				"PERMISSION_DENIED",
				"ns.deep"
			);
		});

		it("an allow that names the deny's own path is not a cover (deny ns.**.label, allow ns.deep.label)", async () => {
			// The deny names inner.label, which the file holds; the allow names deep.label, which it does not, so no
			// allow covers the subtree and the write is refused, as eager's walk refuses at inner.label.
			await caseStates(
				"allow",
				[
					{ caller: "mod.**", target: "ns.**.label", effect: "deny" },
					{ caller: "mod.**", target: "ns.deep.label", effect: "allow" }
				],
				"delDeep",
				"PERMISSION_DENIED",
				"PERMISSION_DENIED",
				"ns.deep"
			);
		});

		it("an allow beside the deny's path is not a cover (deny **.c, allow ns.deep.c)", async () => {
			await caseStates(
				"allow",
				[
					{ caller: "mod.**", target: "**.c", effect: "deny" },
					{ caller: "mod.**", target: "ns.deep.c", effect: "allow" }
				],
				"delDeep",
				"PERMISSION_DENIED",
				"PERMISSION_DENIED",
				"ns.deep"
			);
		});

		it("a deny negated whole reaches beneath whatever it excepts", async () => {
			// `!ns.{*,*.*,*.*.*}` denies everything under ns but one, two and three levels; inner.label is four, so the
			// walk refuses there, and the write is refused before the load too.
			await caseStates(
				"allow",
				[{ caller: "mod.**", target: "!ns.{*,*.*,*.*.*}", effect: "deny" }],
				"delDeep",
				"PERMISSION_DENIED",
				"PERMISSION_DENIED",
				"ns.deep"
			);
		});

		it("a deny naming a folder the scan knows is not there does not refuse the mount's takeover", async () => {
			// There is no ns/zz/ for the deny to reach: the start-up scan knows it, so `delete self.ns` answers as
			// eager does, in every state.
			await caseStates("allow", [{ caller: "mod.**", target: "ns.zz.inner.label", effect: "deny" }], "delNs", "done", "done", "ns");
		});

		it("a member beneath an unloaded file is a takeover, not a creation (deny ns.leaf.sub.x)", async () => {
			// leaf.mjs holds sub, and whether it does is the file's to answer: the delete is refused until leaf has
			// loaded, and after the await it answers as eager does, refused at sub.x.
			await caseStates(
				"allow",
				[{ caller: "mod.**", target: "ns.leaf.sub.x", effect: "deny" }],
				"delLeafSub",
				"PERMISSION_DENIED",
				"PERMISSION_DENIED",
				"ns.leaf.sub"
			);
		});

		it("a member beneath an unloaded file three levels down is a takeover too (deny ns.deep.inner.a.b.c)", async () => {
			await caseStates(
				"allow",
				[{ caller: "mod.**", target: "ns.deep.inner.a.b.c", effect: "deny" }],
				"delDeepInnerA",
				"PERMISSION_DENIED",
				"PERMISSION_DENIED",
				"ns.deep.inner.a"
			);
		});
	}
);

describe.each([{ runtime: "async" }, { runtime: "live" }])(
	"a takeover the start-up scan cannot settle is refused until the load, and the refusal names every path (#2379) — $runtime",
	({ runtime }) => {
		/** The api of the row in flight. @type {object|null} */
		let api = null;

		afterEach(async () => {
			if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
			api = null;
		});

		/**
		 * Boot the fixture in the mode asked, with the rules asked, and the foreign module mounted when the row runs
		 * against it.
		 * @param {string} mode - The instance's mode ("eager" or "lazy").
		 * @param {object} [permissions] - The permissions config; omitted when the system is off.
		 * @param {boolean} [foreign=false] - Whether `api.add` mounts the foreign module first.
		 * @returns {Promise<object>} The api.
		 */
		const boot = async (mode, permissions, foreign = false) => {
			api = await slothlet(
				permissions
					? { base: BASE, mode, runtime, silent: true, api: { mutations: { freeze: true } }, permissions }
					: { base: BASE, mode, runtime, silent: true, api: { mutations: { freeze: true } } }
			);
			if (foreign) await api.slothlet.api.add("foreign", FOREIGN, { id: "foreign" });
			return api;
		};

		/**
		 * Run one of the caller module's changes, reporting `"done"` or the error code it was refused with, and the
		 * refusal itself with it.
		 * @param {object} instance - The api.
		 * @param {string} op - The caller module's export to run.
		 * @param {string} [mount="mod"] - The module the export is run on.
		 * @returns {Promise<{result: string, error: object|null}>} The outcome and the refusal, when there was one.
		 */
		const runOp = async (instance, op, mount = "mod") => {
			try {
				await instance[mount][op]();
				return { result: "done", error: null };
			} catch (error) {
				return { result: error?.code ?? String(error), error };
			}
		};

		/**
		 * Load the node at an api path, by the path the refusal named.
		 * @param {object} instance - The api.
		 * @param {string} awaitPath - The api path to load ("ns.deep").
		 * @returns {Promise<void>}
		 */
		const loadPath = async (instance, awaitPath) => {
			let node = instance;
			for (const segment of awaitPath.split(".")) node = await node[segment];
		};

		/**
		 * One case in three states: eager, lazy before the nodes have loaded, and lazy after every path the refusal
		 * named has been awaited — following the message literally is enough for the next try to answer as eager
		 * does. A refusal whose answer waits for the load carries the await hint and names the paths
		 * (`error.details.paths`); one a rule gives carries neither, as eager's denial does not.
		 * @param {object} permissions - The permissions config the case runs under.
		 * @param {string} op - The caller module's export the case runs.
		 * @param {object} states - The case's answers.
		 * @param {string} states.eager - The outcome eager gives; the answer lazy is held to once the nodes have loaded.
		 * @param {string} states.before - The outcome lazy gives before the nodes have loaded.
		 * @param {string[]|null} [states.paths=null] - The paths the refusal names; null when its answer does not wait
		 *   for the load (a rule's own refusal, or no refusal at all).
		 * @param {(instance: object) => void} [states.hostWrite] - A write the host makes before the caller module
		 *   runs, onto a node that has not loaded yet.
		 * @param {boolean} [states.foreign=false] - Whether the case runs against the module `api.add` mounts.
		 * @param {string} [states.mount="mod"] - The module the export is run on.
		 * @returns {Promise<void>}
		 */
		const caseStates = async (permissions, op, { eager, before, paths = null, hostWrite = null, foreign = false, mount = "mod" }) => {
			await withSuppressedSlothletErrorOutput(async () => {
				const build = async (mode) => {
					const instance = await boot(mode, permissions, foreign);
					if (hostWrite) hostWrite(instance);
					return instance;
				};
				expect((await runOp(await build("eager"), op, mount)).result).toBe(eager);
				const early = await build("lazy");
				const earlyRun = await runOp(early, op, mount);
				expect(earlyRun.result).toBe(before);
				if (paths !== null) {
					expect(earlyRun.error?.code).toBe("PERMISSION_DENIED");
					expect(earlyRun.error?.details?.paths).toEqual(paths);
					expect(String(earlyRun.error?.hint)).toContain("Await");
				} else if (before === "PERMISSION_DENIED") {
					expect(earlyRun.error?.details?.paths).toBeUndefined();
				}
				const settled = await build("lazy");
				const firstRun = await runOp(settled, op, mount);
				for (const awaitPath of firstRun.error?.details?.paths ?? []) await loadPath(settled, awaitPath);
				expect((await runOp(settled, op, mount)).result).toBe(eager);
			});
		};

		it("a folder whose only file is a generic-named one is held to the rule beneath it (deny gen.label)", async () => {
			// gen/index.mjs exports label, and the scan leaves it out of the names the folder lists, so the deny
			// reaches beneath through the file the folder composes: the delete is refused before the load, the
			// refusal naming the folder itself, and after the await it answers as eager does.
			await caseStates({ mode: "on", policy: "allow", rules: [{ caller: "mod.**", target: "gen.label", effect: "deny" }] }, "delGen", {
				eager: "PERMISSION_DENIED",
				before: "PERMISSION_DENIED",
				paths: ["gen"]
			});
		});

		it("a file beside a folder of the same name is held to the rule beneath it (deny ns.dual.label)", async () => {
			// ns/dual.mjs exports label and ns/dual/ holds inner.mjs; the file's exports join the folder's own, so
			// the deny reaches beneath it: the delete is refused before the load, the refusal naming the folder's
			// file entry, and after the await it answers as eager does.
			await caseStates({ mode: "on", policy: "allow", rules: [{ caller: "mod.**", target: "ns.dual.label", effect: "deny" }] }, "delDual", {
				eager: "PERMISSION_DENIED",
				before: "PERMISSION_DENIED",
				paths: ["ns.dual.inner"]
			});
		});

		it("a deny on the exact path written refuses the write before the load, as eager does (replace ns.dual.label)", async () => {
			// The rule names the path the write lands on itself, so no load decides it: the refusal is eager's own,
			// with no await hint and no paths named, in every state.
			await caseStates(
				{ mode: "on", policy: "allow", rules: [{ caller: "mod.**", target: "ns.dual.label", effect: "deny" }] },
				"repDualLabel",
				{ eager: "PERMISSION_DENIED", before: "PERMISSION_DENIED" }
			);
		});

		it("a member the host wrote onto the unloaded node keeps the delete refused, as eager does", async () => {
			// The host writes api.ns.deep.late while ns.deep has not loaded; the change waits on the node the load
			// replays it onto, so the deny on ns.deep.late reaches beneath the node as certainly as it does once the
			// member is there, and the delete is refused in every state as eager refuses it.
			await caseStates({ mode: "on", policy: "allow", rules: [{ caller: "mod.**", target: "ns.deep.late", effect: "deny" }] }, "delDeep", {
				eager: "PERMISSION_DENIED",
				before: "PERMISSION_DENIED",
				hostWrite: (instance) => (instance.ns.deep.late = () => "late")
			});
		});

		it("a deny naming a member no file exports waits for the load instead of claiming a rule (deny ns.deep.inner.nothere)", async () => {
			// No rule refuses the delete — the answer depends on what the files hold — so the refusal is the wait
			// kind, with the hint and every path the members' load decides it from named; after those have been
			// awaited the delete answers as eager does.
			await caseStates(
				{ mode: "on", policy: "allow", rules: [{ caller: "mod.**", target: "ns.deep.inner.nothere", effect: "deny" }] },
				"delDeep",
				{ eager: "done", before: "PERMISSION_DENIED", paths: ["ns.deep.inner", "ns.deep.run"] }
			);
		});

		it("a deny with `**` in the middle waits for the load instead of claiming a rule (deny ns.**.nothere)", async () => {
			await caseStates({ mode: "on", policy: "allow", rules: [{ caller: "mod.**", target: "ns.**.nothere", effect: "deny" }] }, "delDeep", {
				eager: "done",
				before: "PERMISSION_DENIED",
				paths: ["ns.deep.inner", "ns.deep.run"]
			});
		});

		it("a deny policy with allows on exactly the members that exist waits for the load (delete ns.deep)", async () => {
			await caseStates(
				{
					mode: "on",
					policy: "deny",
					rules: [
						{ caller: "mod.**", target: "ns.deep", effect: "allow" },
						{ caller: "mod.**", target: "ns.deep.inner", effect: "allow" },
						{ caller: "mod.**", target: "ns.deep.inner.label", effect: "allow" },
						{ caller: "mod.**", target: "ns.deep.inner.other", effect: "allow" },
						{ caller: "mod.**", target: "ns.deep.run", effect: "allow" }
					]
				},
				"delDeep",
				{ eager: "done", before: "PERMISSION_DENIED", paths: ["ns.deep.inner", "ns.deep.run"] }
			);
		});

		it("a deny beneath one member of the folder names every path the delete waits for (deny ns.one.label, delete ns)", async () => {
			// Deleting ns takes over every member of it, and the deny reaches beneath one of them, so the refusal
			// names every file the folder holds and every file its subfolders hold — awaiting each one loads the
			// folder and its whole subtree, and the delete then answers as eager does.
			await caseStates({ mode: "on", policy: "allow", rules: [{ caller: "mod.**", target: "ns.one.label", effect: "deny" }] }, "delNs", {
				eager: "done",
				before: "PERMISSION_DENIED",
				paths: ["ns.leaf", "ns.one", "ns.spare", "ns.deep.inner", "ns.deep.run", "ns.dual.inner"]
			});
		});

		it("an allow naming exactly the member being added answers after the load (policy deny, allow ns.leaf.nu)", async () => {
			// Whether leaf.mjs holds nu is the file's to answer, so the add waits for the load, the refusal naming
			// the file; after the await the add answers as eager does.
			await caseStates(
				{
					mode: "on",
					policy: "deny",
					rules: [
						{ caller: "mod.**", target: "ns.leaf", effect: "allow" },
						{ caller: "mod.**", target: "ns.leaf.nu", effect: "allow" }
					]
				},
				"addLeafNu",
				{ eager: "done", before: "PERMISSION_DENIED", paths: ["ns.leaf"] }
			);
		});

		it("a partial-wildcard deny that cannot match the target does not refuse it (deny ns.x**.label)", async () => {
			// `x**` matches a segment starting with x and spans the ones after it; deep is not one, so no rule
			// refuses the delete, in every state as eager answers it.
			await caseStates(
				{ mode: "on", policy: "allow", owner: true, rules: [{ caller: "mod.**", target: "ns.x**.label", effect: "deny" }] },
				"delDeep",
				{ eager: "done", before: "done" }
			);
		});

		it("adding a member to another module's unloaded folder answers as eager does (self.foreign.pl.nu)", async () => {
			// A member the folder does not list is one coming into being, which takes over nothing: the add is judged
			// as the writer's own new member in every state, as eager judges it.
			await caseStates({ mode: "on", policy: "allow" }, "addForeignPlNu", { eager: "done", before: "done", foreign: true });
		});

		it("a member a self-named file brings to another module waits for the load on its delete (delete self.foreign.selfn.cfg)", async () => {
			// `foreign/selfn/selfn.mjs` is the folder's self-named file, so its exports join the folder's own: `cfg`
			// may be one of theirs, and whether it holds a private member is the file's to answer, so the delete
			// waits for the load — after which it answers as eager does, refused: the private member beneath it.
			await caseStates({ mode: "on", policy: "allow" }, "delForeignSelfnCfg", {
				eager: "PERMISSION_DENIED",
				before: "PERMISSION_DENIED",
				paths: ["foreign.selfn.b"],
				foreign: true
			});
		});

		it("a member a self-named file brings to another module waits for the load on its write too (self.foreign.selfn.cfg)", async () => {
			await caseStates({ mode: "on", policy: "allow" }, "putForeignSelfnCfg", {
				eager: "PERMISSION_DENIED",
				before: "PERMISSION_DENIED",
				paths: ["foreign.selfn.b"],
				foreign: true
			});
		});

		it("adding a member beneath another module's unloaded file waits for the load (self.foreign.pl.a.nu)", async () => {
			// Whether pl/a.mjs holds nu is the file's to answer, so the add waits for the load, the refusal naming
			// the file itself — not the member, which may not exist — and after the await it answers as eager does.
			await caseStates({ mode: "on", policy: "allow" }, "addForeignPlANu", {
				eager: "done",
				before: "PERMISSION_DENIED",
				paths: ["foreign.pl.a"],
				foreign: true
			});
		});

		it("freezing another module's unloaded folder waits for the load, and the refusal names the paths (Object.freeze)", async () => {
			// The freeze takes the folder over, and whether a private member of the foreign module sits beneath is
			// the file's to answer: the freeze is refused until the load, the refusal naming the file, and after the
			// await it answers as eager does.
			await caseStates({ mode: "on", policy: "allow" }, "freezeForeignPl", {
				eager: "done",
				before: "PERMISSION_DENIED",
				paths: ["foreign.pl.a"],
				foreign: true
			});
		});

		it("a takeover with nested subfolders names every path to await, and following the message is enough (delete self.foreign.nest)", async () => {
			// foreign/nest/ holds s1/, s1/t/ and s2/, each with files of its own: one await of the folder is not
			// enough, so the refusal names every file the tree holds, and awaiting each one — the folders above
			// loading on the way — leaves the delete answering as eager does.
			await caseStates({ mode: "on", policy: "allow" }, "delForeignNest", {
				eager: "done",
				before: "PERMISSION_DENIED",
				paths: ["foreign.nest.s1.a", "foreign.nest.s1.t.b", "foreign.nest.s2.c"],
				foreign: true
			});
		});
	}
);

describe.each([{ runtime: "async" }, { runtime: "live" }])(
	"a takeover of an unloaded folder is held to the folder-scope privacy the files decide (#2379) — $runtime",
	({ runtime }) => {
		/** The api of the row in flight. @type {object|null} */
		let api = null;

		afterEach(async () => {
			if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
			api = null;
		});

		/**
		 * Boot the issue fixture in the mode asked, with the permissions asked: the instance base is the fixture's
		 * `base/` and the module `api.add` mounts is its `ext/` beside it, and the caller module `ext.tool` is loaded
		 * before the row runs, as the example does.
		 * @param {string} mode - The instance's mode ("eager" or "lazy").
		 * @param {object} permissions - The permissions config.
		 * @returns {Promise<object>} The api.
		 */
		const boot = async (mode, permissions) => {
			api = await slothlet({
				base: resolve(ISSUE, "base"),
				mode,
				runtime,
				silent: true,
				api: { collision: { override: true } },
				permissions
			});
			await api.slothlet.api.add("ext", resolve(ISSUE, "ext"), { id: "ext" });
			await api.ext.tool;
			return api;
		};

		/**
		 * One case in three states: eager, lazy before the folder has loaded, and lazy after every path the refusal
		 * named has been awaited — following the message literally is enough for the next try to answer as eager
		 * does.
		 * @param {object} permissions - The permissions config the case runs under.
		 * @param {string} op - The caller module's export the case runs.
		 * @param {object} states - The case's answers.
		 * @param {string} states.eager - The outcome eager gives; the answer lazy is held to once the folder has loaded.
		 * @param {string} states.before - The outcome lazy gives before the folder has loaded.
		 * @param {string[]|null} [states.paths=null] - The paths the refusal names; null when its answer does not wait
		 *   for the load.
		 * @returns {Promise<void>}
		 */
		const caseStates = async (permissions, op, { eager, before, paths = null }) => {
			await withSuppressedSlothletErrorOutput(async () => {
				const runOp = async (instance) => {
					try {
						await instance.ext.tool[op]();
						return { result: "done", error: null };
					} catch (error) {
						return { result: error?.code ?? String(error), error };
					}
				};
				expect((await runOp(await boot("eager", permissions))).result).toBe(eager);
				const early = await boot("lazy", permissions);
				const earlyRun = await runOp(early);
				expect(earlyRun.result).toBe(before);
				if (paths !== null) {
					expect(earlyRun.error?.code).toBe("PERMISSION_DENIED");
					expect(earlyRun.error?.details?.paths).toEqual(paths);
					expect(String(earlyRun.error?.hint)).toContain("Await");
				}
				const settled = await boot("lazy", permissions);
				const firstRun = await runOp(settled);
				for (const awaitPath of firstRun.error?.details?.paths ?? []) {
					let node = settled;
					for (const segment of awaitPath.split(".")) node = await node[segment];
				}
				expect((await runOp(settled)).result).toBe(eager);
			});
		};

		it("a delete of an unloaded folder holding another folder's private member waits for the load under folder scope", async () => {
			// tool.mjs may not read `__key` under this scope, so it may not take the folder that holds it away either:
			// whether a private member of another folder sits beneath is the files' to answer, so the delete waits for
			// the load, the refusal naming every file the folder's tree holds, and after those have been awaited it
			// answers as eager does, refused at the private member.
			await caseStates({ policy: "allow", rules: [], private: { scope: "folder" } }, "drop", {
				eager: "PERMISSION_DENIED",
				before: "PERMISSION_DENIED",
				paths: ["ext.other.a", "ext.other.inner.box", "ext.other.inner.q"]
			});
		});

		it("a replace of an unloaded folder holding another folder's private member waits for the load under folder scope", async () => {
			await caseStates({ policy: "allow", rules: [], private: { scope: "folder" } }, "set", {
				eager: "PERMISSION_DENIED",
				before: "PERMISSION_DENIED",
				paths: ["ext.other.a", "ext.other.inner.box", "ext.other.inner.q"]
			});
		});

		it("with the private scope off the same delete answers as eager does (control)", async () => {
			// Under module scope the folder's files are the caller module's own, so nothing private of another module
			// can sit beneath: the delete is judged as eager judges it, in every state.
			await caseStates({ policy: "allow", rules: [] }, "drop", { eager: "done", before: "done" });
		});

		it("with the private scope off the same replace answers as eager does (control)", async () => {
			await caseStates({ policy: "allow", rules: [] }, "set", { eager: "done", before: "done" });
		});
	}
);

describe.each([{ runtime: "async" }, { runtime: "live" }])(
	"the reach matcher, the rule order, the negated deny, the message, and the host's member (#2379) — $runtime",
	({ runtime }) => {
		/** The api of the row in flight. @type {object|null} */
		let api = null;

		afterEach(async () => {
			if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
			api = null;
		});

		/**
		 * Boot the fixture in the mode asked, with the rules asked, and the foreign module mounted — itself loaded,
		 * its own folders not — when the row runs against it.
		 * @param {string} mode - The instance's mode ("eager" or "lazy").
		 * @param {object} permissions - The permissions config.
		 * @param {boolean} [foreign=false] - Whether `api.add` mounts the foreign module, and the mount itself is
		 *   awaited so its folders are the nodes that have not loaded.
		 * @returns {Promise<object>} The api.
		 */
		const boot = async (mode, permissions, foreign = false) => {
			api = await slothlet({ base: BASE, mode, runtime, silent: true, permissions });
			if (foreign) {
				await api.slothlet.api.add("foreign", WIDE, { id: "foreign" });
				await api.foreign;
			}
			return api;
		};

		/**
		 * Run one of a module's changes, reporting what it came to and the error it was refused with.
		 * @param {object} instance - The api.
		 * @param {string} op - The module's export to run.
		 * @param {string} [mount="mod"] - The module the export is run on.
		 * @returns {Promise<{result: string, error: object|null}>} The outcome.
		 */
		const runOp = async (instance, op, mount = "mod") => {
			try {
				const result = await instance[mount][op]();
				return { result: result === undefined ? "done" : String(result), error: null };
			} catch (error) {
				return { result: error?.code ?? String(error), error };
			}
		};

		/**
		 * One case in three states: eager, lazy before the nodes have loaded, and lazy after every path the refusal
		 * named has been awaited — following the message literally is enough for the next try to answer as eager
		 * does. When the answer does not wait (`paths` null), the before leg expects eager's answer outright.
		 * @param {object} permissions - The permissions config the case runs under.
		 * @param {string} op - The module's export the case runs.
		 * @param {string} eager - The outcome eager gives; the answer lazy is held to once the nodes have loaded.
		 * @param {string} before - The outcome lazy gives before the nodes have loaded.
		 * @param {string[]|null} [paths=null] - The paths the refusal names; null when its answer does not wait.
		 * @param {string} [mount="mod"] - The module the export is run on.
		 * @param {boolean} [foreign=false] - Whether the case runs against the foreign module, mounted and awaited.
		 * @returns {Promise<void>}
		 */
		const caseStates = async (permissions, op, eager, before, paths = null, mount = "mod", foreign = false) => {
			await withSuppressedSlothletErrorOutput(async () => {
				expect((await runOp(await boot("eager", permissions, foreign), op, mount)).result).toBe(eager);
				const early = await boot("lazy", permissions, foreign);
				const earlyRun = await runOp(early, op, mount);
				expect(earlyRun.result).toBe(before);
				if (paths !== null) {
					expect(earlyRun.error?.code).toBe("PERMISSION_DENIED");
					expect(earlyRun.error?.details?.paths).toEqual(paths);
					expect(String(earlyRun.error?.hint)).toContain("Await");
				}
				const settled = await boot("lazy", permissions, foreign);
				const firstRun = await runOp(settled, op, mount);
				for (const awaitPath of firstRun.error?.details?.paths ?? []) {
					let node = settled;
					for (const segment of awaitPath.split(".")) node = await node[segment];
				}
				expect((await runOp(settled, op, mount)).result).toBe(eager);
			});
		};

		it("a deny beside a star-star on the pattern reaches the prototype member it names", async () => {
			// `**Secret` matches a run of whole segments joined by a dot, as the compiled matcher reads it: the write
			// to the prototype's method is refused in every state — the write's own answer, nothing to await — and the
			// method stands.
			await caseStates(
				{ policy: "allow", rules: [{ caller: "mod.**", target: "shapes2.**Secret:write", effect: "deny" }] },
				"writeProtoSecret",
				"PERMISSION_DENIED",
				"PERMISSION_DENIED"
			);
			const after = await runOp(api, "readHiSecret");
			expect(after.result).toBe("clean");
		});

		it("a deny with a star beside a question mark reaches the prototype member it names (p*?hi**)", async () => {
			// `p*?hi**` matches the prototype's member the way the matcher reads it: the write is refused in every
			// state, the write's own answer, nothing to await.
			await caseStates(
				{ policy: "allow", rules: [{ caller: "mod.**", target: "shapes2.Foo.p*?hi**:write", effect: "deny" }] },
				"writeProtoSecret",
				"PERMISSION_DENIED",
				"PERMISSION_DENIED"
			);
		});

		it("the same hold on the scoped exclusion beside the question mark (!(zz)?hi**)", async () => {
			await caseStates(
				{ policy: "allow", rules: [{ caller: "mod.**", target: "shapes2.Foo.!(zz)?hi**:write", effect: "deny" }] },
				"writeProtoSecret",
				"PERMISSION_DENIED",
				"PERMISSION_DENIED"
			);
		});

		it("the same hold on the brace list beside the question mark ({p,q}*?hi**)", async () => {
			await caseStates(
				{ policy: "allow", rules: [{ caller: "mod.**", target: "shapes2.Foo.{p,q}*?hi**:write", effect: "deny" }] },
				"writeProtoSecret",
				"PERMISSION_DENIED",
				"PERMISSION_DENIED"
			);
		});

		it("a deny whose question mark takes the dot names the member without a star-star (p*?hiSecret)", async () => {
			// The `?` takes the dot between the prototype and the member, so the deny reaches the write the same way
			// the `**` shapes do, in every state.
			await caseStates(
				{ policy: "allow", rules: [{ caller: "mod.**", target: "shapes2.Foo.p*?hiSecret:write", effect: "deny" }] },
				"writeProtoSecret",
				"PERMISSION_DENIED",
				"PERMISSION_DENIED"
			);
		});

		it("a deny with the question mark on the dot alone reaches it too (prototype?hiSecret)", async () => {
			await caseStates(
				{ policy: "allow", rules: [{ caller: "mod.**", target: "shapes2.Foo.prototype?hiSecret:write", effect: "deny" }] },
				"writeProtoSecret",
				"PERMISSION_DENIED",
				"PERMISSION_DENIED"
			);
		});

		it("the same deny reaches the write made through a function the module hands out", async () => {
			// Eager refuses the write at the member's own path. Before the load the write through the handed-out
			// prototype neither goes through nor is refused, so the row pins that answer instead of eager's, which
			// the write's own ask answers once the module has loaded.
			await withSuppressedSlothletErrorOutput(async () => {
				expect(
					(
						await runOp(
							await boot("eager", { policy: "allow", rules: [{ caller: "mod.**", target: "shapes2.**Secret:write", effect: "deny" }] }),
							"writeGivenProtoSecret"
						)
					).result
				).toBe("PERMISSION_DENIED");
				const early = await boot("lazy", {
					policy: "allow",
					rules: [{ caller: "mod.**", target: "shapes2.**Secret:write", effect: "deny" }]
				});
				expect((await runOp(early, "writeGivenProtoSecret")).result).toBe("clean");
			});
		});

		it("an unloaded delete a star-star deny cannot match on the target itself still waits for the load", async () => {
			// `**label` matches the joined run the file's members make beneath the folder, so the delete of the
			// unloaded folder waits for the load, and answers as eager does after it.
			await caseStates(
				{ policy: "allow", rules: [{ caller: "mod.**", target: "ns.**label", effect: "deny" }] },
				"delDeep",
				"PERMISSION_DENIED",
				"PERMISSION_DENIED",
				["ns.deep.inner", "ns.deep.run"]
			);
		});

		it("rules of equal specificity answer in registration order, the last one first", async () => {
			// Two rules of the same shape: the later registration wins the tie, as the read gate orders one decision,
			// so the allow the host registered after the deny answers and the delete is judged as eager judges it.
			await caseStates(
				{
					policy: "allow",
					rules: [
						{ caller: "mod.**", target: "ns.deep.**", effect: "deny" },
						{ caller: "mod.**", target: "ns.deep.**", effect: "allow" }
					]
				},
				"delDeep",
				"done",
				"done"
			);
		});

		it("rules of equal specificity answer in registration order under a deny default too", async () => {
			await caseStates(
				{
					mode: "on",
					policy: "deny",
					rules: [
						{ caller: "mod.**", target: "ns.deep.**", effect: "deny" },
						{ caller: "mod.**", target: "ns.deep.**", effect: "allow" }
					]
				},
				"delDeep",
				"done",
				"done"
			);
		});

		it("a deny negated whole does not reach what its pattern covers", async () => {
			// `!ns.**` denies what is NOT beneath ns, so nothing beneath the unloaded folder answers to it: the delete
			// is judged as eager judges it, in every state.
			await caseStates({ policy: "allow", rules: [{ caller: "mod.**", target: "!ns.**", effect: "deny" }] }, "delDeep", "done", "done");
		});

		it("a deny negated whole over a brace list does not reach what the list covers", async () => {
			await caseStates(
				{
					policy: "allow",
					rules: [{ caller: "mod.**", target: "!{ns,ns.**,mod.**,slothlet.**}", effect: "deny" }]
				},
				"delDeep",
				"done",
				"done"
			);
		});

		it("a delete of a loaded folder whose subfolders have not loaded names every path in one go", async () => {
			// The takeover reaches every unloaded folder beneath the loaded one, so the refusal names the leaves of
			// all of them at once — nested folders included — and after those have been awaited the delete answers as
			// eager does.
			await caseStates(
				{ policy: "allow", rules: [] },
				"delForeign",
				"done",
				"PERMISSION_DENIED",
				["foreign.adda.b", "foreign.defs.a", "foreign.defs.b", "foreign.nest.s1.a", "foreign.nest.s1.t.b", "foreign.nest.s2.c"],
				"mod",
				true
			);
		});

		it("a member the host wrote onto the unloaded node does not hide the members its file brings", async () => {
			// The host's write queues on the node while it waits; the file's own members are still what the deny
			// reads, so the delete waits for the load and is refused as eager refuses it — after the named paths
			// have been awaited too, the answer stays eager's own.
			await withSuppressedSlothletErrorOutput(async () => {
				const rules = { policy: "allow", rules: [{ caller: "mod.**", target: "ns.deep.inner.label", effect: "deny" }] };
				const eager = await boot("eager", rules);
				api.ns.deep.other = 1;
				expect((await runOp(eager, "delDeep")).result).toBe("PERMISSION_DENIED");
				const early = await boot("lazy", rules);
				api.ns.deep.other = 1;
				const earlyRun = await runOp(early, "delDeep");
				expect(earlyRun.result).toBe("PERMISSION_DENIED");
				const settled = await boot("lazy", rules);
				api.ns.deep.other = 1;
				const firstRun = await runOp(settled, "delDeep");
				for (const awaitPath of firstRun.error?.details?.paths ?? []) {
					let node = settled;
					for (const segment of awaitPath.split(".")) node = await node[segment];
				}
				expect((await runOp(settled, "delDeep")).result).toBe("PERMISSION_DENIED");
			});
		});

		it("a member the host wrote onto an unloaded file does not hide the members its file brings", async () => {
			// The host's write queues on the file while it waits; a level whose members are unknown never answers a
			// sure no for a segment none of the written members matches — the file's own are still unknown — so the
			// delete waits for the load before it goes through, and answers as eager does after.
			await withSuppressedSlothletErrorOutput(async () => {
				const rules = { policy: "allow", rules: [{ caller: "mod.**", target: "ns.leaf.sub.x", effect: "deny" }] };
				const eager = await boot("eager", rules);
				api.ns.leaf.other = 1;
				expect((await runOp(eager, "delLeaf")).result).toBe("done");
				const early = await boot("lazy", rules);
				api.ns.leaf.other = 1;
				const earlyRun = await runOp(early, "delLeaf");
				expect(earlyRun.result).toBe("PERMISSION_DENIED");
				expect(earlyRun.error?.details?.paths).toEqual(["ns.leaf"]);
				const settled = await boot("lazy", rules);
				api.ns.leaf.other = 1;
				const firstRun = await runOp(settled, "delLeaf");
				for (const awaitPath of firstRun.error?.details?.paths ?? []) {
					let node = settled;
					for (const segment of awaitPath.split(".")) node = await node[segment];
				}
				expect((await runOp(settled, "delLeaf")).result).toBe("done");
			});
		});

		it("a deny beside a star-star reaches the static member it names", async () => {
			// `**Static` matches hiStatic, a plain value on the class: the read is refused in every state, as eager's
			// own read of it is.
			await caseStates(
				{ policy: "allow", rules: [{ caller: "mod.**", target: "shapes2.**Static", effect: "deny" }] },
				"readStatic",
				"PERMISSION_DENIED",
				"PERMISSION_DENIED"
			);
		});

		it("a deny with a question mark and a star-star in one segment reaches beneath the run it names", async () => {
			// `F???o**` matches a run the question marks carry into: the dot after `Foo` is one a `?` matches, so the
			// deny reaches beneath o.Foo and outranks the broad allow, and the write is refused in every state.
			const { resolveWrapper } = await import("#handlers/unified-wrapper");
			await withSuppressedSlothletErrorOutput(async () => {
				const rules = {
					policy: "allow",
					rules: [
						{ caller: "mod.**", target: "o.**:write", effect: "allow" },
						{ caller: "mod.**", target: "o.F???o**:write", effect: "deny" }
					]
				};
				const api2 = await boot("eager", rules);
				const manager = resolveWrapper(api2.mod).____slothlet.handlers.permissionManager;
				expect(manager.writeSubtree("mod.op", "o.Foo")).toBe("deny");
				await caseStates(rules, "writeFooOX", "PERMISSION_DENIED", "PERMISSION_DENIED");
			});
		});

		it("a question mark and a star-star in one segment reach what sits at the path too", async () => {
			// `???**` matches whatever the three slots take and whatever follows, the dot included: the deny reaches
			// a member two segments under the root, and the write is refused in every state.
			const { resolveWrapper } = await import("#handlers/unified-wrapper");
			await withSuppressedSlothletErrorOutput(async () => {
				const api2 = await boot("eager", {
					policy: "allow",
					rules: [{ caller: "mod.**", target: "api.???**:write", effect: "deny" }]
				});
				const manager = resolveWrapper(api2.mod).____slothlet.handlers.permissionManager;
				expect(manager.writeSubtree("mod.op", "api.db")).toBe("deny");
			});
		});

		it("a star-star beside letters with two segments after it reaches the member beneath", async () => {
			// `ns.d**.inner.label` spans the run and names what sits beneath it: the deny reaches the delete of the
			// folder two levels down, as eager answers it, and the walk over the scan asks one state twice on the way.
			await caseStates(
				{ policy: "allow", rules: [{ caller: "mod.**", target: "ns.d**.inner.label", effect: "deny" }] },
				"delInner",
				"PERMISSION_DENIED",
				"PERMISSION_DENIED"
			);
		});

		it("a delete of a member a self-named file brings is held to the rule beneath it", async () => {
			// `geno/obj.mjs` names itself after its export, so what the file joins the folder with is unknown until
			// the load: the delete of `geno.obj` is a takeover, held to the deny beneath it, waiting for the load,
			// and answering as eager does after.
			await caseStates(
				{ policy: "allow", rules: [{ caller: "mod.**", target: "geno.obj.x", effect: "deny" }] },
				"delGenoObj",
				"PERMISSION_DENIED",
				"PERMISSION_DENIED",
				["geno.obj"]
			);
		});
	}
);

describe.each([{ runtime: "async" }, { runtime: "live" }])(
	"a write on a member the node's file brings is refused before the load (#2379) — $runtime",
	({ runtime }) => {
		// These rows test #2379's unloaded-write gate: a write, a definition or a delete at a member the
		// node's file brings is refused before the load, and the member stands. The fixture is self-created
		// under tmp/, so the block carries its own files and needs no repo fixture.
		const ROOT = resolve(process.cwd(), "tmp", "unloaded-node-writes-for-2379");
		const BASE = resolve(ROOT, "api");
		// The writer is its own module of the same base, so its write to `math.pi` is not the owner's: the folder
		// sits inside the base, and the boot brings it as `api.writer`.
		const WRITER = resolve(BASE, "writer");

		/** The api under test. @type {object|null} */
		let api = null;

		beforeAll(() => {
			rmSync(ROOT, { recursive: true, force: true });
			mkdirSync(resolve(BASE, "math"), { recursive: true });
			mkdirSync(WRITER, { recursive: true });
			writeFileSync(resolve(BASE, "math", "pi.mjs"), "export const pi = 3;\n");
			writeFileSync(resolve(WRITER, "writer.mjs"), WRITER_CODE(["writeExisting", "defineExisting", "deleteExisting"]));
		});

		afterAll(() => {
			rmSync(ROOT, { recursive: true, force: true });
		});

		afterEach(async () => {
			if (api?.slothlet.shutdown) await api.slothlet.shutdown();
			api = null;
		});

		/**
		 * The writer module's code, as its own file: every function answers what the write it makes came to.
		 * @param {string[]} names - The functions the file carries.
		 * @returns {string} The file's source.
		 */
		function WRITER_CODE(names) {
			const members = {
				writeExisting: [
					"export async function writeExisting() {",
					"\ttry {",
					'\t\tself.math.pi = "mod";',
					"\t\treturn `done: ${self.math.pi}`;",
					"\t} catch (error) {",
					'\t\treturn `refused: ${error.code ?? error.name}: ${error.message}${error.hint ? ` — ${error.hint}` : ""}`;',
					"\t}",
					"}"
				],
				defineExisting: [
					"export function defineExisting() {",
					"\ttry {",
					'\t\tObject.defineProperty(self.math, "pi", { value: "mod", configurable: true });',
					"\t\treturn `done: ${self.math.pi}`;",
					"\t} catch (error) {",
					'\t\treturn `refused: ${error.code ?? error.name}: ${error.message}${error.hint ? ` — ${error.hint}` : ""}`;',
					"\t}",
					"}"
				],
				deleteExisting: [
					"export function deleteExisting() {",
					"\ttry {",
					"\t\tdelete self.math.pi;",
					"\t\treturn `done: ${String(self.math.pi)}`;",
					"\t} catch (error) {",
					'\t\treturn `refused: ${error.code ?? error.name}: ${error.message}${error.hint ? ` — ${error.hint}` : ""}`;',
					"\t}",
					"}"
				]
			};
			return ['import { self } from "@cldmv/slothlet/runtime";', ...names.flatMap((name) => members[name]), ""].join("\n");
		}

		/**
		 * Boot with the given permissions and answer what the writer module's op came to.
		 * @param {string} op - The writer module's export to run.
		 * @param {object} permissions - The permissions config.
		 * @returns {Promise<string>} The writer's answer.
		 */
		async function writeOutcome(op, permissions) {
			api = await slothletInstance({ base: BASE, mode: "lazy", runtime, silent: true, permissions });
			return api.writer[op]();
		}

		it("a write at a member the node's file brings is refused before the load, and the member stands", async () => {
			// `pi` is what the file brings: the write takes over the read of it, which is the load's to answer,
			// so the write waits for the load — refused with the paths to await — and the member stands.
			await withSuppressedSlothletErrorOutput(async () => {
				const outcome = await writeOutcome("writeExisting", { mode: "on", policy: "deny", rules: [] });
				expect(outcome).toMatch(/^refused: PERMISSION_DENIED/);
				expect(await api.math.pi).toBe(3);
			});
		});

		it("a definition over a member the node's file brings is refused before the load, and the member stands", async () => {
			await withSuppressedSlothletErrorOutput(async () => {
				const outcome = await writeOutcome("defineExisting", { mode: "on", policy: "deny", rules: [] });
				expect(outcome).toMatch(/^refused: PERMISSION_DENIED/);
				expect(await api.math.pi).toBe(3);
			});
		});

		it("a delete of a member the node's file brings is refused before the load, and the member stands", async () => {
			await withSuppressedSlothletErrorOutput(async () => {
				const outcome = await writeOutcome("deleteExisting", { mode: "on", policy: "deny", rules: [] });
				expect(outcome).toMatch(/^refused: PERMISSION_DENIED/);
				expect(await api.math.pi).toBe(3);
			});
		});
	}
);
