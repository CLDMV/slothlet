/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-lazy-unloaded-scan-names.test.vitest.mjs
 *	@Date: 2026-12-27T23:35:59-08:00 (1798443359)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-28T02:02:40-08:00 (1798452160)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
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

const SCAN = resolve(API_TEST_BASE, "api_test_2379_scan_names");

describe.each([{ runtime: "async" }, { runtime: "live" }])(
	"a deny reaches beneath the target by what the scan lists, never by the paths it guesses (#2379) — $runtime",
	({ runtime }) => {
		/** The api of the row in flight. @type {object|null} */
		let api = null;

		afterEach(async () => {
			if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
			api = null;
		});

		/**
		 * Boot the scan fixture in the mode asked, with the permissions asked.
		 * @param {string} mode - The instance's mode ("eager" or "lazy").
		 * @param {object} permissions - The permissions config.
		 * @returns {Promise<object>} The api.
		 */
		const boot = async (mode, permissions) => (api = await slothlet({ base: SCAN, mode, runtime, silent: true, permissions }));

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
		 * One case in three states: eager, lazy before the node has loaded, and lazy after the path is awaited —
		 * the answer lazy gives once the node has loaded is held to eager's.
		 * @param {object} permissions - The permissions config the case runs under.
		 * @param {string} op - The caller module's export the case runs.
		 * @param {string} eager - The outcome eager gives.
		 * @param {string} before - The outcome lazy gives before the node has loaded.
		 * @param {string} awaitPath - The api path to load before the last leg.
		 * @returns {Promise<void>}
		 */
		const caseStates = async (permissions, op, eager, before, awaitPath) => {
			await withSuppressedSlothletErrorOutput(async () => {
				expect(await outcome(await boot("eager", permissions), op)).toBe(eager);
				expect(await outcome(await boot("lazy", permissions), op)).toBe(before);
				const settled = await boot("lazy", permissions);
				let node = settled;
				for (const segment of awaitPath.split(".")) node = await node[segment];
				expect(await outcome(settled, op)).toBe(eager);
			});
		};

		it("a deny naming a plain folder's own path does not refuse the delete of its parent (deny ns.deep)", async () => {
			// A folder of plain files is an object node eager's walk does not check, so the deny on the folder's own
			// path reaches nothing eager would refuse, and the delete of the folder above it goes through (B1).
			// Awaiting the parent leaves the folder itself still unloaded, and the delete takes it over — the
			// folder scope holds that until the folder has loaded too, so the last leg awaits it as the refusal
			// names, and then answers as eager does.
			await caseStates(
				{ policy: "allow", rules: [{ caller: "mod.**", target: "ns.deep", effect: "deny" }] },
				"delNs",
				"done",
				"done",
				"ns.deep"
			);
		});

		it("a deny naming a listed file waits for the load even when no member of that name exists (deny e.two)", async () => {
			// The scan lists the file, not the members it brings: the name may be one of theirs, so the delete waits
			// for the load, and answers as eager does — the file brings `first` and `second`, no member `two`.
			await caseStates(
				{ policy: "allow", rules: [{ caller: "mod.**", target: "e.two", effect: "deny" }] },
				"delE",
				"done",
				"PERMISSION_DENIED",
				"e.two"
			);
		});

		it("the same hold on a file that exports nothing (deny e.nil)", async () => {
			await caseStates(
				{ policy: "allow", rules: [{ caller: "mod.**", target: "e.nil", effect: "deny" }] },
				"delE",
				"done",
				"PERMISSION_DENIED",
				"e.nil"
			);
		});

		it("a deny over every member of the folder waits for the load, which answers as eager does (deny e.*)", async () => {
			// The deny matches the names the scan lists (`two`, `nil`, `obj`), so the delete waits (B1). The files'
			// exports sit inside the files' own nodes (`e.two.first`, `e.obj.v`), which eager's walk walks into and
			// does not check at their own paths, so no member it checks matches `e.*`: eager's answer, which the
			// load repeats, is done.
			await caseStates(
				{ policy: "allow", rules: [{ caller: "mod.**", target: "e.*", effect: "deny" }] },
				"delE",
				"done",
				"PERMISSION_DENIED",
				"e.two"
			);
		});

		it("a deny on a file that exports one object waits for the load, which answers as eager does (deny e.obj)", async () => {
			// `obj.mjs` exports one object, so `e.obj` is that object, and the scanned name is doubt before the
			// load, which waits the delete. Eager's walk checks the data member at its own path, so the deny on it
			// refuses there, and the load repeats that answer.
			await caseStates(
				{ policy: "allow", rules: [{ caller: "mod.**", target: "e.obj", effect: "deny" }] },
				"delE",
				"PERMISSION_DENIED",
				"PERMISSION_DENIED",
				"e.obj"
			);
		});

		it("a deny naming the folder's sole file waits for the load (deny ns.solo.x)", async () => {
			// The sole file composes the folder, so its own name is not a member the folder holds — eager answers
			// done, and the unloaded delete waits for the load to say so.
			await caseStates(
				{ policy: "allow", rules: [{ caller: "mod.**", target: "ns.solo.x", effect: "deny" }] },
				"delSolo",
				"done",
				"PERMISSION_DENIED",
				"ns.solo.x"
			);
		});

		it("a deny naming a member the sole file brings refuses the delete as eager does (deny ns.solo.label)", async () => {
			await caseStates(
				{ policy: "allow", rules: [{ caller: "mod.**", target: "ns.solo.label", effect: "deny" }] },
				"delSolo",
				"PERMISSION_DENIED",
				"PERMISSION_DENIED",
				"ns.solo.x"
			);
		});

		it("a deny beneath the sole file's member refuses the write that replaces it (deny ns.solo.cfg.secret)", async () => {
			// `cfg` is not a name the scan lists — the sole file's exports are its members, known only once it loads
			// — so the write takes the node over unseen and waits, where the member a scan name brings would refuse
			// outright; the load settles it to eager's refusal.
			await caseStates(
				{ policy: "allow", rules: [{ caller: "mod.**", target: "ns.solo.cfg.secret", effect: "deny" }] },
				"putSoloCfg",
				"PERMISSION_DENIED",
				"PERMISSION_DENIED",
				"ns.solo.x"
			);
		});

		it("the same hold on the delete of that member (deny ns.solo.cfg.secret)", async () => {
			await caseStates(
				{ policy: "allow", rules: [{ caller: "mod.**", target: "ns.solo.cfg.secret", effect: "deny" }] },
				"delSoloCfg",
				"PERMISSION_DENIED",
				"PERMISSION_DENIED",
				"ns.solo.x"
			);
		});

		it("a new member on the folder that is its own file is a creation the deny beside it does not hold (self.ns.solo.fresh)", async () => {
			// A name the scan does not list is a member coming into being, which takes over nothing: the deny names
			// `ns.solo.label`, a member the sole file brings, and nothing beneath the member written — so the write
			// answers as eager does in every state, done, as eager and next answer it.
			await caseStates(
				{ policy: "allow", rules: [{ caller: "mod.**", target: "ns.solo.label", effect: "deny" }] },
				"putSoloFresh",
				"done",
				"done",
				"ns.solo.x"
			);
		});

		it("a new member on a folder of several files is a creation, not a takeover (self.math.n)", async () => {
			// `math` holds more than one file, so nothing of it composes the folder: a name the scan does not list is
			// a member coming into being, and the write answers as eager does in every state.
			await caseStates(
				{ policy: "allow", rules: [{ caller: "mod.**", target: "math.pi", effect: "deny" }] },
				"putMathN",
				"done",
				"done",
				"math"
			);
		});

		it("a policy deny holds a write to a member the sole file brings (self.ns.solo.label)", async () => {
			await caseStates({ policy: "deny", rules: [] }, "putSoloLabel", "PERMISSION_DENIED", "PERMISSION_DENIED", "ns.solo.x");
		});

		it("the member a file brings by another spelling is still its takeover (self.task.autoIP)", async () => {
			// `auto-ip.mjs` brings `autoIP` while the scan lists `autoIp`: the write's name differs from the listed
			// one only in the case of a letter, so it takes the file's node over the same way, and the deny naming
			// the member refuses it as eager does (B6).
			await caseStates(
				{ policy: "allow", rules: [{ caller: "mod.**", target: "task.autoIP", effect: "deny" }] },
				"putTaskAutoIP",
				"PERMISSION_DENIED",
				"PERMISSION_DENIED",
				"task.autoIp"
			);
		});

		it("the delete naming the member by its export spelling waits for the load (deny task.autoIP)", async () => {
			// The scan lists `autoIp`, the deny names `autoIP`: the matcher misses the listed name, the folded one
			// does not, so the delete waits for the load — which brings the member and refuses as eager does (B6).
			await caseStates(
				{ policy: "allow", rules: [{ caller: "mod.**", target: "task.autoIP", effect: "deny" }] },
				"delTask",
				"PERMISSION_DENIED",
				"PERMISSION_DENIED",
				"task.autoIp"
			);
		});

		it("a deny the scan cannot match at any listed name does not refuse the delete of the root of it (deny ns.deep.zz.label)", async () => {
			// `zz` is no name the scan lists at any level, so the walk never reaches a doubt and the delete of `ns`
			// goes through, as eager does.
			await caseStates(
				{ policy: "allow", rules: [{ caller: "mod.**", target: "ns.deep.zz.label", effect: "deny" }] },
				"delNs",
				"done",
				"done",
				"ns"
			);
		});

		it("a star-star deny past the folder's own name does not refuse the delete (deny ns.deeper**)", async () => {
			// `deeper**` cannot take the dot after `deep`: the reach answers no, and the walk is never asked.
			await caseStates(
				{ policy: "allow", rules: [{ caller: "mod.**", target: "ns.deeper**", effect: "deny" }] },
				"delDeep",
				"done",
				"done",
				"ns.deep"
			);
		});

		it("the same deny does not refuse the replace either (self.ns.deep = {})", async () => {
			await caseStates(
				{ policy: "allow", rules: [{ caller: "mod.**", target: "ns.deeper**", effect: "deny" }] },
				"putDeepEmpty",
				"done",
				"done",
				"ns.deep"
			);
		});

		it("a star-star deny naming a member the folder does not hold does not refuse the delete (deny ns.deeper**.x)", async () => {
			await caseStates(
				{ policy: "allow", rules: [{ caller: "mod.**", target: "ns.deeper**.x", effect: "deny" }] },
				"delDeep",
				"done",
				"done",
				"ns.deep"
			);
		});

		it("a star-star deny on the leaf file does not refuse its delete (deny ns.leafy**)", async () => {
			await caseStates(
				{ policy: "allow", rules: [{ caller: "mod.**", target: "ns.leafy**", effect: "deny" }] },
				"delLeaf",
				"done",
				"done",
				"ns.leaf"
			);
		});

		it("a star-star deny inside the folder does not refuse the delete (deny ns.deep.innerx**)", async () => {
			await caseStates(
				{ policy: "allow", rules: [{ caller: "mod.**", target: "ns.deep.innerx**", effect: "deny" }] },
				"delDeep",
				"done",
				"done",
				"ns.deep"
			);
		});

		it("a star-star deny beside the folder's letters waits for the load, which answers as eager does (deny ns.dee**r)", async () => {
			// `dee**r` matches `deep.inner` the way the matcher reads it, and `inner` is a name the scan lists, so the
			// delete waits (B1). Eager's walk does not check the object member `inner`, and its `run` member the
			// matcher misses, so eager's answer, which the load repeats, is done.
			await caseStates(
				{ policy: "allow", rules: [{ caller: "mod.**", target: "ns.dee**r", effect: "deny" }] },
				"delDeep",
				"done",
				"PERMISSION_DENIED",
				"ns.deep"
			);
		});

		it("a star-star deny beneath the leaf waits for the load even when no member carries it (deny ns.leaf.subx**)", async () => {
			await caseStates(
				{ policy: "allow", rules: [{ caller: "mod.**", target: "ns.leaf.subx**", effect: "deny" }] },
				"delLeaf",
				"done",
				"PERMISSION_DENIED",
				"ns.leaf"
			);
		});

		it("a deny on the leaf file's own path refuses the delete as eager does (deny ns.leaf)", async () => {
			// The deny on the file's own path holds the reads beneath it (`ns.leaf.label`): the delete takes them
			// over, so eager refuses, and the scanned name is doubt before the load, which waits the same way.
			await caseStates(
				{ policy: "allow", rules: [{ caller: "mod.**", target: "ns.leaf", effect: "deny" }] },
				"delNs",
				"PERMISSION_DENIED",
				"PERMISSION_DENIED",
				"ns.leaf"
			);
		});

		it("a deny over every name at the level refuses the delete through the member it names (deny ns.*)", async () => {
			// The sole file composes `ns.solo`, a function member the eager walk checks at its own path, so the
			// delete of the level above is refused in every state.
			await caseStates(
				{ policy: "allow", rules: [{ caller: "mod.**", target: "ns.*", effect: "deny" }] },
				"delNs",
				"PERMISSION_DENIED",
				"PERMISSION_DENIED",
				"ns"
			);
		});

		it("a deny naming a member one level up refuses the delete from above as eager does (deny ns.deep.run)", async () => {
			// `run` is a name the scan lists one level down and a function member the eager walk checks: the delete
			// of the folder above is refused in every state.
			await caseStates(
				{ policy: "allow", rules: [{ caller: "mod.**", target: "ns.deep.run", effect: "deny" }] },
				"delNs",
				"PERMISSION_DENIED",
				"PERMISSION_DENIED",
				"ns.deep"
			);
		});

		it("a question mark on the dot reaches the member it names (deny ns.deep?inner.label)", async () => {
			await caseStates(
				{ policy: "allow", rules: [{ caller: "mod.**", target: "ns.deep?inner.label", effect: "deny" }] },
				"delDeep",
				"PERMISSION_DENIED",
				"PERMISSION_DENIED",
				"ns.deep"
			);
		});

		it("a question mark on the dot twice reaches the member too (deny ns.deep?inner?label)", async () => {
			await caseStates(
				{ policy: "allow", rules: [{ caller: "mod.**", target: "ns.deep?inner?label", effect: "deny" }] },
				"delDeep",
				"PERMISSION_DENIED",
				"PERMISSION_DENIED",
				"ns.deep"
			);
		});

		it("a question mark on the first dot reaches the member from the folder above (deny ns?deep.inner.label)", async () => {
			await caseStates(
				{ policy: "allow", rules: [{ caller: "mod.**", target: "ns?deep.inner.label", effect: "deny" }] },
				"delNs",
				"PERMISSION_DENIED",
				"PERMISSION_DENIED",
				"ns.deep"
			);
		});

		it("a deny beside the member written does not hold the write (deny ns.leaf.sub.x, self.ns.leaf.nu)", async () => {
			// Nothing beneath the member written can be refused by the deny: it names a member beside `nu`, and the
			// write answers as eager does in every state, done — a member that does not exist yet takes over nothing.
			await caseStates(
				{ policy: "allow", rules: [{ caller: "mod.**", target: "ns.leaf.sub.x", effect: "deny" }] },
				"putLeafNu",
				"done",
				"done",
				"ns.leaf"
			);
		});

		it("the same hold on a definition beside the denied member (deny ns.leaf.sub.x, defineProperty)", async () => {
			await caseStates(
				{ policy: "allow", rules: [{ caller: "mod.**", target: "ns.leaf.sub.x", effect: "deny" }] },
				"putLeafNuDefine",
				"done",
				"done",
				"ns.leaf"
			);
		});

		it("a deny on the member's own file path does not hold the write beside it (deny ns.leaf.sub)", async () => {
			await caseStates(
				{ policy: "allow", rules: [{ caller: "mod.**", target: "ns.leaf.sub", effect: "deny" }] },
				"putLeafNu",
				"done",
				"done",
				"ns.leaf"
			);
		});

		it("a deny naming no member of the file does not hold the write beside it (deny ns.leaf.zz)", async () => {
			await caseStates(
				{ policy: "allow", rules: [{ caller: "mod.**", target: "ns.leaf.zz", effect: "deny" }] },
				"putLeafNu",
				"done",
				"done",
				"ns.leaf"
			);
		});

		it("a deny beneath a member the file brings does not hold the write of another (deny ns.leaf.sub.x, self.ns.leaf.sub.y)", async () => {
			await caseStates(
				{ policy: "allow", rules: [{ caller: "mod.**", target: "ns.leaf.sub.x", effect: "deny" }] },
				"putLeafSubY",
				"done",
				"done",
				"ns.leaf.sub"
			);
		});

		it("a deny on one member of a plain folder does not hold the write or delete of another (deny ns.multi.one.x)", async () => {
			await caseStates(
				{ policy: "allow", rules: [{ caller: "mod.**", target: "ns.multi.one.x", effect: "deny" }] },
				"putMultiTwo",
				"done",
				"done",
				"ns.multi"
			);
		});

		it("the same hold on the delete of the other member (deny ns.multi.one.x, delete self.ns.multi.two)", async () => {
			await caseStates(
				{ policy: "allow", rules: [{ caller: "mod.**", target: "ns.multi.one.x", effect: "deny" }] },
				"delMultiTwo",
				"done",
				"done",
				"ns.multi"
			);
		});

		it("a deny on a member of a loaded-tree folder does not hold the write beside it (deny ns.deep.inner.label)", async () => {
			await caseStates(
				{ policy: "allow", rules: [{ caller: "mod.**", target: "ns.deep.inner.label", effect: "deny" }] },
				"putDeepInnerNu",
				"done",
				"done",
				"ns.deep"
			);
		});

		it("a deny on a member the self-named file brings does not hold the write beside it (deny ns.selfn.label)", async () => {
			await caseStates(
				{ policy: "allow", rules: [{ caller: "mod.**", target: "ns.selfn.label", effect: "deny" }] },
				"putSelfnNu",
				"done",
				"done",
				"ns.selfn"
			);
		});

		it("a deny beneath the self-named file's other file does not hold the write beside it (deny ns.selfn.b.v)", async () => {
			await caseStates(
				{ policy: "allow", rules: [{ caller: "mod.**", target: "ns.selfn.b.v", effect: "deny" }] },
				"putSelfnNu",
				"done",
				"done",
				"ns.selfn"
			);
		});

		it("a deny on a member the sole file brings does not hold the write beside it (deny ns.one.label)", async () => {
			await caseStates(
				{ policy: "allow", rules: [{ caller: "mod.**", target: "ns.one.label", effect: "deny" }] },
				"putOneNu",
				"done",
				"done",
				"ns.one"
			);
		});

		it("policy deny holds an allowed write on a member the self-named file may bring to the load (allow ns.selfn.nu:full)", async () => {
			// The write waits for the load all the same: whether `nu` is one of the self-named file's own is the
			// file's to answer, so the read it is held to is in doubt — the refusal names the file the scan lists,
			// whose load answers for the folder — and after the await the write is done, as eager does it at once.
			await withSuppressedSlothletErrorOutput(async () => {
				const outcomeWith = async (instance) => {
					try {
						await instance.mod.putSelfnNu();
						return { result: "done", error: null };
					} catch (error) {
						return { result: error?.code ?? String(error), error };
					}
				};
				const permissions = { policy: "deny", rules: [{ caller: "mod.**", target: "ns.selfn.nu", effect: "allow", level: "full" }] };
				expect((await outcomeWith(await boot("eager", permissions))).result).toBe("done");
				const early = await boot("lazy", permissions);
				const earlyRun = await outcomeWith(early);
				expect(earlyRun.result).toBe("PERMISSION_DENIED");
				expect(earlyRun.error?.details?.paths).toEqual(["ns.selfn.b"]);
				expect(String(earlyRun.error?.hint)).toContain("Await");
				const settled = await boot("lazy", permissions);
				let node = settled;
				for (const segment of "ns.selfn.b".split(".")) node = await node[segment];
				await expect(outcomeWith(settled).then((r) => r.result)).resolves.toBe("done");
			});
		});

		it("policy deny alone waits a new member on the sole folder's node for the load, which answers as eager does (self.ns.one.nu)", async () => {
			// No rule names the write and the policy alone refuses the read of `ns.one.nu`: whether `nu` is new —
			// which eager accepts on the node the writer's module owns the place of — or one the sole file brings —
			// which eager refuses — is the file's to answer, so the write waits for the load and the refusal names
			// it. Awaiting the file, the write is done, as eager does it at once.
			await withSuppressedSlothletErrorOutput(async () => {
				const permissions = { policy: "deny", rules: [] };
				const outcomeWith = async (instance) => {
					try {
						await instance.mod.putOneNu();
						return { result: "done", error: null };
					} catch (error) {
						return { result: error?.code ?? String(error), error };
					}
				};
				expect((await outcomeWith(await boot("eager", permissions))).result).toBe("done");
				const earlyRun = await outcomeWith(await boot("lazy", permissions));
				expect(earlyRun.result).toBe("PERMISSION_DENIED");
				expect(earlyRun.error?.details?.paths).toEqual(["ns.one.x"]);
				const settled = await boot("lazy", permissions);
				let node = settled;
				for (const segment of "ns.one.x".split(".")) node = await node[segment];
				await expect(outcomeWith(settled).then((r) => r.result)).resolves.toBe("done");
			});
		});

		it("policy deny alone waits a new member on the self-named folder's node for the load, which answers as eager does (self.ns.selfn.nu)", async () => {
			// The self-named file's exports join the folder's own, and `b.mjs` stands beside it: whether `nu` is one
			// of theirs or new is the load's to answer, so the write waits and the refusal names what to await —
			// after which it is done, as eager does it at once.
			await withSuppressedSlothletErrorOutput(async () => {
				const permissions = { policy: "deny", rules: [] };
				const outcomeWith = async (instance) => {
					try {
						await instance.mod.putSelfnNu();
						return { result: "done", error: null };
					} catch (error) {
						return { result: error?.code ?? String(error), error };
					}
				};
				expect((await outcomeWith(await boot("eager", permissions))).result).toBe("done");
				const earlyRun = await outcomeWith(await boot("lazy", permissions));
				expect(earlyRun.result).toBe("PERMISSION_DENIED");
				expect(earlyRun.error?.details?.paths).toEqual(["ns.selfn.b"]);
				const settled = await boot("lazy", permissions);
				let node = settled;
				for (const segment of "ns.selfn.b".split(".")) node = await node[segment];
				await expect(outcomeWith(settled).then((r) => r.result)).resolves.toBe("done");
			});
		});

		it("the same wait on a new member defined, not assigned (defineProperty on self.ns.one)", async () => {
			await withSuppressedSlothletErrorOutput(async () => {
				const permissions = { policy: "deny", rules: [] };
				const outcomeWith = async (instance) => {
					try {
						await instance.mod.putOneNuDefine();
						return { result: "done", error: null };
					} catch (error) {
						return { result: error?.code ?? String(error), error };
					}
				};
				expect((await outcomeWith(await boot("eager", permissions))).result).toBe("done");
				const earlyRun = await outcomeWith(await boot("lazy", permissions));
				expect(earlyRun.result).toBe("PERMISSION_DENIED");
				expect(earlyRun.error?.details?.paths).toEqual(["ns.one.x"]);
				const settled = await boot("lazy", permissions);
				let node = settled;
				for (const segment of "ns.one.x".split(".")) node = await node[segment];
				await expect(outcomeWith(settled).then((r) => r.result)).resolves.toBe("done");
			});
		});

		it("the same wait on a new member defined on the self-named folder (defineProperty on self.ns.selfn)", async () => {
			await withSuppressedSlothletErrorOutput(async () => {
				const permissions = { policy: "deny", rules: [] };
				const outcomeWith = async (instance) => {
					try {
						await instance.mod.putSelfnNuDefine();
						return { result: "done", error: null };
					} catch (error) {
						return { result: error?.code ?? String(error), error };
					}
				};
				expect((await outcomeWith(await boot("eager", permissions))).result).toBe("done");
				const earlyRun = await outcomeWith(await boot("lazy", permissions));
				expect(earlyRun.result).toBe("PERMISSION_DENIED");
				expect(earlyRun.error?.details?.paths).toEqual(["ns.selfn.b"]);
				const settled = await boot("lazy", permissions);
				let node = settled;
				for (const segment of "ns.selfn.b".split(".")) node = await node[segment];
				await expect(outcomeWith(settled).then((r) => r.result)).resolves.toBe("done");
			});
		});

		it("policy deny holds an allowed write on a sole folder's new member to its read (allow ns.one.nu:full)", async () => {
			// Whether `nu` is one of the sole file's own is the file's to answer, so the read the write is held to
			// is in doubt and the write waits for the load, the refusal naming the file — after which it is done,
			// as eager does it at once.
			await caseStates(
				{ policy: "deny", rules: [{ caller: "mod.**", target: "ns.one.nu", effect: "allow", level: "full" }] },
				"putOneNu",
				"done",
				"PERMISSION_DENIED",
				"ns.one.x"
			);
		});

		it("a write on a member the host wrote before a reload is held to the deny after it (self.math.label)", async () => {
			// The node loads, the host writes a member of it, the reload unloads it again — and the module's write to
			// that member is refused, the value it wrote standing, the same answer eager gives (#2379).
			await withSuppressedSlothletErrorOutput(async () => {
				const settled = await boot("lazy", { policy: "deny", rules: [] });
				await settled.math;
				settled.math.host = "host";
				await settled.slothlet.reload(".");
				await expect(outcome(settled, "putMathLabel")).resolves.toBe("PERMISSION_DENIED");
				expect(await settled.math.label).toBe("math");
			});
		});

		it("an allow on the member holds the write after a reload to the load, which answers done (allow math.label)", async () => {
			// The allow grants the read of the member written, so after the reload the write waits for the file it
			// names, and after the await it is done — as eager does it at once.
			await withSuppressedSlothletErrorOutput(async () => {
				const permissions = { policy: "deny", rules: [{ caller: "mod.**", target: "math.label", effect: "allow" }] };
				const outcomeWith = async (instance) => {
					try {
						await instance.mod.putMathLabel();
						return { result: "done", error: null };
					} catch (error) {
						return { result: error?.code ?? String(error), error };
					}
				};
				const settled = await boot("lazy", permissions);
				await settled.math;
				settled.math.host = "host";
				await settled.slothlet.reload(".");
				const refused = await outcomeWith(settled);
				expect(refused.result).toBe("PERMISSION_DENIED");
				expect(refused.error?.details?.paths).toEqual(["math.label"]);
				expect(String(refused.error?.hint)).toContain("Await");
				let node = settled;
				for (const segment of "math.label".split(".")) node = await node[segment];
				await expect(outcomeWith(settled).then((r) => r.result)).resolves.toBe("done");
			});
		});
	}
);
