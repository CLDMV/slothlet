/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/lazy-unloaded-takeover-targets-2379.test.vitest.mjs
 *	@Date: 2026-12-27T10:12:23-08:00 (1798395143)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T13:11:21-08:00 (1798405881)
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
 * as eager does. The targets the first fix answered only for a folder take the same hold here: a file, a member
 * beneath one, two levels down, and a loaded parent with an unloaded child.
 *
 * Fixtures: `api_tests/api_test_2379_lazy_takeover_targets` — `ns/leaf.mjs` (a file), `ns/deep/` holding `inner.mjs`
 * and `run.mjs`, `ns/spare.mjs` (a private member of the module's own), `ext/ext.mjs` with its own folder `ext/box/`,
 * `mod/` the caller; `api_tests/api_test_2379_lazy_private_member/foreign` — the module `api.add` mounts, whose
 * `box/` holds private members of its own (`inner.mjs`'s `__x` and `__fn`, `p.mjs`'s `__s`) beside public ones, and
 * `plain/` which holds none; `api_tests/api_test_2379_pattern_reach` — `ns/leaf.mjs` holding `sub`, `ns/deep/inner.mjs`
 * holding `a.b.c`, for the patterns the start-up scan answers from. Eager is the reference for every row: the same
 * rules in eager mode give the answers the lazy rows are held to.
 */
import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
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
			// sets (this row under an allow policy, the next three under the others the first round rows use).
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
				expect(String(error?.hint)).toContain("foreign.box");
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
