/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/unread-getter-resolution.test.vitest.mjs
 *	@Date: 2026-12-20T00:00:00-08:00 (1797753600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T00:04:02-08:00 (1797840242)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A denied module calling a function slothlet cannot name runs the unread getters of the module that
 * handed the function out, once, as their own module and not through the caller's check, and what one answers decides
 * the call (#1606). Each row runs beside the same steps with the function held as a data member, whose refusal needs
 * no getter, with the getter's run count asserted. Each twin composes in its own instance, so the record a
 * composition makes for the data member's function stands at the path the row denies, and nothing names the
 * getter's answer ahead of the getter. Every row runs under both `permissions.caller.attribution` values: what a
 * module hands out is set up to run as that module under `"precise"`, and under `"fast"` the hand-out is recorded
 * instead, so who handed a function out is decided the same way.
 *
 * @description
 * Fixture `api_test_unread_getter`: `ns` holds the getters (`go` answers the holder's function, `selfCall` calls the
 * module's own hand first, `pgo` answers a promise, `outer` answers an object whose `inner` getter answers it, `inst`
 * answers a class instance whose `code` accessor answers it, `flicker` answers one of two functions by a flip) beside
 * the hands (`hand`, `hand2`, `bound`); `nsd` holds the same function and promise as data members, beside its own
 * hands; `nsdn` holds the function as data beneath data; `nsdi` holds a class instance whose accessor answers it;
 * `user` is the module the rows deny, `user2` the second one some rows deny beside it; `other` reads what no rule
 * names; `who` calls what it is handed; `extra` is what a row merges onto the getters' mount between two calls. Both
 * denied modules put what they hold where the other reaches it — on the global object, in the record the fixture's
 * modules share — and `user2` calls what it is handed, so a row can hand a function on and read it back from a
 * module's own call. The holder's
 * functions are no member of any module's api, so a handed-out one is a function slothlet cannot name.
 *
 * @module tests/vitests/suites/permissions/unread-getter-resolution
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

const FIXTURE = path.resolve("api_tests/api_test_unread_getter");
const DENIED = "PERMISSION_DENIED";
const ATTRIBUTIONS = ["precise", "fast"];
const HELD = Symbol.for("slothlet.test.unreadGetterHeld");
const state = () => globalThis[Symbol.for("slothlet.test.unreadGetter")];

/** The twins of the main rows: the mount the row denies, the one it takes from, the hand, and the member the count reads. */
const TWINS = [
	["the getter", "ns.go", "ns", "hand", "go"],
	["the data member", "nsd.go", "nsd", "dhand", "go"]
];

describe.each(ATTRIBUTIONS)("a denied module's unread getters > $attribution attribution", (attribution) => {
	describe.each(getMatrixConfigs({}))("Config: $name", ({ config }) => {
		let api;

		afterEach(async () => {
			if (api) await api.shutdown();
			api = null;
			state().runs = {};
			state().throwing = {};
			state().flip = true;
			state().promise = null;
			state().fail = null;
			state().stashed = null;
			globalThis[HELD] = undefined;
		});

		/**
		 * Load the fixture with the permission settings given, composing the mounts named.
		 * @param {object|null} permissions - The permission settings.
		 * @param {...string} mounts - The mounts to compose, by their folder and id.
		 * @returns {Promise<object>} The composed api.
		 */
		async function load(permissions, ...mounts) {
			api = await slothlet({
				...config,
				base: path.join(FIXTURE, "base"),
				silent: true,
				permissions: { ...permissions, caller: { attribution } }
			});
			for (const mount of mounts) await api.slothlet.api.add(mount, path.join(FIXTURE, mount), { id: mount });
			return api;
		}

		/** The runs a member counted. */
		const runs = (member) => state().runs[member] ?? 0;

		it.each(TWINS)(
			"%s: the call of a function nobody can name is refused, the getter ran once, and an unrelated function of the module still runs",
			async (_twin, denied, mount, hand, member) => {
				await load({ mode: "on", policy: "allow", rules: [{ caller: "user.**", target: denied, effect: "deny" }] }, mount, "user");
				await api.user.take("kept", mount, hand);
				expect(await api.user.call("kept")).toBe(DENIED);
				expect(runs(member)).toBe(mount === "ns" ? 1 : 0);
				// Not again on the second call: the answer the getter gave decides from then on.
				expect(await api.user.call("kept")).toBe(DENIED);
				expect(runs(member)).toBe(mount === "ns" ? 1 : 0);
				// Another function of the same module, one no rule denies, still runs.
				if (mount === "ns") {
					await api.user.take("open", mount, "hand2");
					expect(await api.user.call("open")).toBe("ran2");
					expect(runs(member)).toBe(1);
				}
			}
		);

		it.each(TWINS)(
			"%s: a getter that throws refuses the call by the getter's own path, is not run again, and a read answers instead",
			async (_twin, denied, mount, hand, member) => {
				await load({ mode: "on", policy: "allow", rules: [{ caller: "user.**", target: denied, effect: "deny" }] }, mount, "other", "user");
				state().throwing.go = true;
				await api.user.take("kept", mount, hand);
				if (mount === "ns") {
					// The getter ran once, threw, and its throw names it: the hint is the unread-getter sentence, and the
					// target the getter's path.
					expect(await api.user.hint("kept")).toContain("was run to decide a function nobody could name");
					expect(await api.user.call("kept")).toBe(DENIED);
					expect(runs(member)).toBe(1);
					// Another function of the same module is refused to the caller too while the answer is unknown, and
					// the getter that threw is not run again.
					await api.user.take("kept2", mount, hand);
					expect(await api.user.call("kept2")).toBe(DENIED);
					expect(runs(member)).toBe(1);
				} else {
					expect(await api.user.call("kept")).toBe(DENIED);
					expect(runs(member)).toBe(0);
					await api.user.take("kept2", mount, hand);
					expect(await api.user.call("kept2")).toBe(DENIED);
				}
				// A read answers: the function is known now, and the refusal of what nobody could name is the ordinary
				// rule refusal on the getter's path.
				state().throwing.go = false;
				expect(await api.other.read(mount, "go")).toBe("read");
				expect(await api.user.call("kept")).toBe(DENIED);
				expect(await api.user.hint("kept")).toContain("Check permission rules");
				expect(runs(member)).toBe(mount === "ns" ? 2 : 0);
			}
		);

		it.each(TWINS)("%s: a second denied module's call is refused by the getter's own throw", async (_twin, denied, mount, hand, member) => {
			await load(
				{
					mode: "on",
					policy: "allow",
					rules: [
						{ caller: "user.**", target: denied, effect: "deny" },
						{ caller: "user2.**", target: denied, effect: "deny" }
					]
				},
				mount,
				"user",
				"user2"
			);
			state().throwing.go = true;
			await api.user.take("kept", mount, hand);
			expect(await api.user.call("kept")).toBe(DENIED);
			expect(runs(member)).toBe(mount === "ns" ? 1 : 0);
			// The throw is the getter's own record, not one caller's memory of it: the second denied module's call
			// of the same hand is refused by it, and the getter is not run again.
			await api.user2.take("kept", mount, hand);
			expect(await api.user2.call("kept")).toBe(DENIED);
			expect(runs(member)).toBe(mount === "ns" ? 1 : 0);
		});

		it.each(TWINS)("%s: a rule added between calls never lifts the getter's own throw", async (_twin, denied, mount, hand, member) => {
			await load({ mode: "on", policy: "allow", rules: [{ caller: "user.**", target: denied, effect: "deny" }] }, mount, "user");
			state().throwing.go = true;
			await api.user.take("kept", mount, hand);
			expect(await api.user.call("kept")).toBe(DENIED);
			expect(runs(member)).toBe(mount === "ns" ? 1 : 0);
			// A rule that names neither the caller nor the module moves the rule epoch alone: the throw still refuses,
			// and the getter is not run again.
			api.slothlet.permissions.rules.add({ caller: "other.**", target: "base.**", effect: "deny" });
			await api.user.take("kept2", mount, hand);
			expect(await api.user.call("kept2")).toBe(DENIED);
			expect(runs(member)).toBe(mount === "ns" ? 1 : 0);
		});

		it("a promise a getter answers is not followed, and its rejection is handled", async () => {
			await load({ mode: "on", policy: "allow", rules: [{ caller: "user.**", target: "ns.pgo", effect: "deny" }] }, "ns", "user");
			await api.user.take("kept", "ns", "hand");
			expect(await api.user.call("kept")).toBe("ran");
			expect(runs("pgo")).toBe(1);
			expect(runs("go")).toBe(0);
			// The promise the getter answered rejects: it was ours to leave alone, and its rejection is ours to mark
			// handled, so the run of the getter no reader asked for never ends the process.
			const unhandled = [];
			const onUnhandled = (reason) => unhandled.push(reason);
			process.on("unhandledRejection", onUnhandled);
			try {
				state().fail(new Error("nobody waits for the getter's promise"));
				// Node reports an unhandled rejection before the next check phase, so one turn of the event loop is the event.
				await new Promise((resolve) => setImmediate(resolve));
				expect(unhandled).toEqual([]);
			} finally {
				process.off("unhandledRejection", onUnhandled);
			}
		});

		it("a promise a data member holds behaves as data does", async () => {
			await load({ mode: "on", policy: "allow", rules: [{ caller: "user.**", target: "nsd.pgo", effect: "deny" }] }, "nsd", "user");
			await api.nsd.fill();
			// The denied module gets nothing of it; a reader the rules allow still gets the rejection.
			expect(await api.user.read("nsd", "pgo")).toBe(DENIED);
			state().fail(new Error("nobody waits for the getter's promise"));
			let said = "kept its answer";
			try {
				await api.nsd.pgo;
			} catch (error) {
				said = error?.message ?? String(error);
			}
			expect(said).toContain("nobody waits for the getter's promise");
		});

		it.each(TWINS)(
			"%s: a getter that calls the module's own hand runs no loop, and its own call runs",
			async (_twin, denied, mount, hand, member) => {
				const deniedPath = mount === "ns" ? "ns.selfCall" : denied;
				await load({ mode: "on", policy: "allow", rules: [{ caller: "user.**", target: deniedPath, effect: "deny" }] }, mount, "user");
				const taken = mount === "ns" ? "hand" : hand;
				await api.user.take("kept", mount, taken);
				expect(await api.user.call("kept")).toBe(DENIED);
				if (mount === "ns") {
					expect(runs("selfCall")).toBe(1);
					// The getter's own call of the module's hand ran once inside the run, beside the one the take made.
					expect(runs("hand")).toBe(2);
				} else {
					expect(runs(member)).toBe(0);
				}
			}
		);

		it.each(TWINS)(
			"%s: a rule added after the hand-out refuses the call, removed it lets it run, and a reload's getter counts",
			async (_twin, denied, mount, hand, member) => {
				await load({ mode: "on", policy: "allow" }, mount, "user");
				await api.user.take("kept", mount, hand);
				// No rule denies anything yet: the call runs, and no getter of the module ran to decide it.
				expect(await api.user.call("kept")).toBe("ran");
				expect(runs(member)).toBe(0);
				const id = api.slothlet.permissions.rules.add({ caller: "user.**", target: denied, effect: "deny" });
				expect(await api.user.call("kept")).toBe(DENIED);
				expect(runs(member)).toBe(mount === "ns" ? 1 : 0);
				api.slothlet.permissions.rules.remove(id);
				expect(await api.user.call("kept")).toBe("ran");
				expect(runs(member)).toBe(mount === "ns" ? 1 : 0);
				await api.slothlet.permissions.rules.add({ caller: "user.**", target: denied, effect: "deny" });
				await api.slothlet.api.reload(mount);
				await api.user.take("kept2", mount, hand);
				expect(await api.user.call("kept2")).toBe(DENIED);
				expect(runs(member)).toBe(mount === "ns" ? 2 : 0);
			}
		);

		it.each(TWINS)("%s: a merge add onto the mount between calls runs the getter no more", async (_twin, denied, mount, hand, member) => {
			await load({ mode: "on", policy: "allow", rules: [{ caller: "user.**", target: denied, effect: "deny" }] }, mount, "user");
			await api.user.take("kept", mount, hand);
			expect(await api.user.call("kept")).toBe(DENIED);
			expect(runs(member)).toBe(mount === "ns" ? 1 : 0);
			// Another module merging onto the same mount is no load of the getter's module's own registrations: the
			// getter's answer stands, and the refusal with it.
			await api.slothlet.api.add(mount, path.join(FIXTURE, "extra"), { id: "extra", collision: "merge" });
			await api.user.take("kept2", mount, hand);
			expect(await api.user.call("kept2")).toBe(DENIED);
			expect(runs(member)).toBe(mount === "ns" ? 1 : 0);
		});

		it.each(TWINS)("%s: a reload under a frozen clock counts the new getter", async (_twin, denied, mount, hand, member) => {
			api = await slothlet({
				...config,
				base: path.join(FIXTURE, "base"),
				silent: true,
				clock: { now: () => 1000 },
				permissions: {
					mode: "on",
					policy: "allow",
					caller: { attribution },
					rules: [{ caller: "user.**", target: denied, effect: "deny" }]
				}
			});
			await api.slothlet.api.add(mount, path.join(FIXTURE, mount), { id: mount });
			await api.slothlet.api.add("user", path.join(FIXTURE, "user"), { id: "user" });
			await api.user.take("kept", mount, hand);
			expect(await api.user.call("kept")).toBe(DENIED);
			expect(runs(member)).toBe(mount === "ns" ? 1 : 0);
			// The reload replaced the module's own registrations: the getter the node holds now ran once, whatever the
			// frozen clock says, and what it answers decides the call.
			await api.slothlet.api.reload(mount);
			await api.user.take("kept2", mount, hand);
			expect(await api.user.call("kept2")).toBe(DENIED);
			expect(runs(member)).toBe(mount === "ns" ? 2 : 0);
		});

		it("a getter beneath another getter runs both, and the call is refused", async () => {
			await load({ mode: "on", policy: "allow", rules: [{ caller: "user.**", target: "ns.outer.inner", effect: "deny" }] }, "ns", "user");
			await api.user.take("kept", "ns", "hand");
			expect(await api.user.call("kept")).toBe(DENIED);
			expect(runs("outer")).toBe(1);
			expect(runs("inner")).toBe(1);
		});

		it("a data member beneath data refuses the call without running anything", async () => {
			await load(
				{ mode: "on", policy: "allow", rules: [{ caller: "user.**", target: "nsdn.douter.dinner", effect: "deny" }] },
				"nsdn",
				"user"
			);
			await api.user.take("kept", "nsdn", "nhand");
			expect(await api.user.call("kept")).toBe(DENIED);
			expect(runs("inner")).toBe(0);
		});

		it("a class instance's accessor runs after the getter that answers the instance, and the call is refused", async () => {
			await load({ mode: "on", policy: "allow", rules: [{ caller: "user.**", target: "ns.inst.code", effect: "deny" }] }, "ns", "user");
			await api.user.take("kept", "ns", "hand");
			expect(await api.user.call("kept")).toBe(DENIED);
			expect(runs("inst")).toBe(1);
			expect(runs("code")).toBe(1);
		});

		it("a class instance's accessor held as data refuses the call without the resolution running anything", async () => {
			await load(
				{ mode: "on", policy: "allow", rules: [{ caller: "user.**", target: "nsdi.inst.code", effect: "deny" }] },
				"nsdi",
				"other",
				"user"
			);
			// The read that names the instance's accessor's answer is an ordinary read, allowed to `other`.
			expect(await api.other.readPath("nsdi", "inst.code")).toBe("read");
			const before = runs("code");
			await api.user.take("kept", "nsdi", "ihand");
			expect(await api.user.call("kept")).toBe(DENIED);
			expect(runs("code")).toBe(before);
		});

		it.each(TWINS)(
			"%s: a getter that answers something different each time is known by its latest answer",
			async (_twin, denied, mount, hand, member) => {
				const deniedPath = mount === "ns" ? "ns.flicker" : denied;
				await load({ mode: "on", policy: "allow", rules: [{ caller: "user.**", target: deniedPath, effect: "deny" }] }, mount, "user");
				await api.user.take("first", mount, hand);
				expect(await api.user.call("first")).toBe(DENIED);
				if (mount === "ns") {
					expect(runs("flicker")).toBe(1);
					// The flip answers the other function now: the getter is not run again, and what it holds decides no
					// more, so the call of what nobody can name runs.
					state().flip = false;
					await api.user.take("second", mount, "hand2");
					expect(await api.user.call("second")).toBe("ran2");
					expect(runs("flicker")).toBe(1);
				} else {
					state().flip = false;
					await api.user.take("second", mount, hand);
					expect(await api.user.call("second")).toBe(DENIED);
					expect(runs(member)).toBe(0);
				}
			}
		);

		it.each(TWINS)(
			"%s: a bound copy of the function is not recognised, and the getter still ran",
			async (_twin, denied, mount, hand, member) => {
				await load({ mode: "on", policy: "allow", rules: [{ caller: "user.**", target: denied, effect: "deny" }] }, mount, "user");
				const taken = mount === "ns" ? "bound" : "dbound";
				await api.user.take("kept", mount, taken);
				expect(await api.user.call("kept")).toBe("ran");
				expect(runs(member)).toBe(mount === "ns" ? 1 : 0);
			}
		);

		it.each(TWINS)(
			"%s: a function passed on as an argument is refused at the call that receives it",
			async (_twin, denied, mount, hand, member) => {
				await load({ mode: "on", policy: "allow", rules: [{ caller: "user.**", target: denied, effect: "deny" }] }, mount, "who", "user");
				await api.user.take("kept", mount, hand);
				expect(await api.user.passOn("kept")).toBe(DENIED);
				expect(runs(member)).toBe(mount === "ns" ? 1 : 0);
				expect(await api.user.passNested("kept")).toBe(DENIED);
				expect(runs(member)).toBe(mount === "ns" ? 1 : 0);
			}
		);

		it.each(TWINS)(
			"%s: a function a module that may use it stashes on the global object is refused the module the rule denies",
			async (_twin, denied, mount, hand, member) => {
				await load(
					{ mode: "on", policy: "allow", rules: [{ caller: "user2.**", target: denied, effect: "deny" }] },
					mount,
					"user",
					"user2"
				);
				await api.user.take("kept", mount, hand);
				// The module the rule allows calls it and puts its copy where another module reaches it: the call from
				// there is the second module's, and is decided for it.
				expect(await api.user.call("kept")).toBe("ran");
				await api.user.stash("kept");
				expect(await api.user2.callStashed()).toBe(DENIED);
				expect(runs(member)).toBe(mount === "ns" ? 1 : 0);
			}
		);

		it.each(TWINS)(
			"%s: the reverse — the second module stashes it, and the module the rule denies is refused",
			async (_twin, denied, mount, hand, member) => {
				await load({ mode: "on", policy: "allow", rules: [{ caller: "user.**", target: denied, effect: "deny" }] }, mount, "user", "user2");
				await api.user2.take("kept", mount, hand);
				expect(await api.user2.call("kept")).toBe("ran");
				await api.user2.stash("kept");
				expect(await api.user.callStashed()).toBe(DENIED);
				expect(runs(member)).toBe(mount === "ns" ? 1 : 0);
			}
		);

		it.each(TWINS)(
			"%s: the first module never calls it, and the stashed function is refused all the same",
			async (_twin, denied, mount, hand, member) => {
				await load(
					{ mode: "on", policy: "allow", rules: [{ caller: "user2.**", target: denied, effect: "deny" }] },
					mount,
					"user",
					"user2"
				);
				await api.user.take("kept", mount, hand);
				await api.user.stash("kept");
				expect(await api.user2.callStashed()).toBe(DENIED);
				expect(runs(member)).toBe(mount === "ns" ? 1 : 0);
			}
		);

		it.each(TWINS)(
			"%s: a function a module puts in the record the modules share is refused the denied module, like the stashed one",
			async (_twin, denied, mount, hand, member) => {
				await load(
					{ mode: "on", policy: "allow", rules: [{ caller: "user2.**", target: denied, effect: "deny" }] },
					mount,
					"user",
					"user2"
				);
				await api.user.take("kept", mount, hand);
				expect(await api.user.call("kept")).toBe("ran");
				await api.user.share("kept");
				expect(await api.user2.callShared()).toBe(DENIED);
				expect(runs(member)).toBe(mount === "ns" ? 1 : 0);
			}
		);

		it.each(TWINS)(
			"%s: a function passed on to the second module is refused at the call that receives it",
			async (_twin, denied, mount, hand, member) => {
				await load({ mode: "on", policy: "allow", rules: [{ caller: "user.**", target: denied, effect: "deny" }] }, mount, "user", "user2");
				await api.user.take("kept", mount, hand);
				expect(await api.user.passToUser2("kept")).toBe(DENIED);
				expect(runs(member)).toBe(mount === "ns" ? 1 : 0);
			}
		);
	});
});
