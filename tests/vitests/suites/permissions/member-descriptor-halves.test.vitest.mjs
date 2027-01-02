/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/member-descriptor-halves.test.vitest.mjs
 *	@Date: 2026-12-28T06:36:24+00:00 (1798439784)
 *	@Author: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T17:05:10-08:00 (1798851910)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What a getter or setter half a definition names, a copy carries or a run's record holds becomes
 * (#1470).
 *
 * @description
 * Fixture `api_test_1470_member_descriptor`: `shop` holds the accessor `total`, `obj` is a plain object with a live
 * member, `inst` a class instance, `arr` an array, `prox` the module's own Proxy, and `deep.fn` an exported function
 * holding the accessor `tag`. The rules refuse `user` the accessors `shop.total` and `deep.fn.tag` and allow
 * `other` everything.
 *
 * A definition names a half: one the node's own descriptions handed out for the same node and member defines the
 * half the node holds, and one of another node or member stays itself — so a copy answers whoever runs it, and a
 * module's own object, a plain assigned object, the module's Proxy, a fronted node and a run's record each take the
 * definition as it was written. Every half a description of a member holds decides at its call, for whoever runs it
 * and for the module that took it, so a reader the rules refuse is refused at the call of what it is handed, in and
 * outside a run.
 *
 * @module tests/vitests/suites/permissions/member-descriptor-halves
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { resolve } from "node:path";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

const FIXTURE = resolve("api_tests/api_test_1470_member_descriptor");
/** The fixture's api folder, the base the instances load. */
const BASE = resolve(FIXTURE, "api");

/** The rules that refuse `user` the two accessors and allow every module's writes, and leave `other` everything. */
const denyRules = [
	{ caller: "user.**", target: "shop.total", effect: "deny" },
	{ caller: "user.**", target: "deep.fn.tag", effect: "deny" },
	{ caller: "*.**", target: "**:write", effect: "allow" }
];

/** The extra rules that refuse a holder module the accessor it holds a copy of. @param {...string} names - The holder modules. @returns {Array<object>} The rules. */
const denyHolder = (...names) => names.map((name) => ({ caller: `${name}.**`, target: "shop.total", effect: "deny" }));

/** The rules a row that needs no fixture deny takes instead: every module's writes are allowed, nothing is refused. @type {Array<object>} */
const noDenyRules = [{ caller: "*.**", target: "**:write", effect: "allow" }];

/** The raw object a fixture module held under its global symbol, so a probe reads what the module's own holds. @param {string} name - The module's symbol name. @returns {*} The raw value. */
const rawOf = (name) => globalThis[Symbol.for(`t2482.${name}`)];

describe.each(getMatrixConfigs({}))(
	"what a half a definition names, a copy carries or a run's record holds becomes — $name",
	({ config }) => {
		const { mode, runtime } = config;
		let api;

		afterEach(async () => {
			if (api?.shutdown) await api.shutdown();
			api = null;
		});

		/** The view at a path of the api. @param {string} path - The dot path, `""` for the root. @returns {*} The view. */
		const at = (path) => (path === "" ? api : path.split(".").reduce((holder, key) => holder[key], api));
		/** What a probe's answer prints as. @param {Function} probe - The probe. @returns {string} Its answer, the code it was refused with, or `"undef"`. */
		const tried = (probe) => {
			try {
				const answer = probe();
				return answer === undefined ? "undef" : answer !== null && typeof answer === "object" ? "object" : String(answer);
			} catch (error) {
				return error?.code === "PERMISSION_DENIED" ? "DENIED" : (error?.code ?? `${error?.name}: ${String(error?.message).slice(0, 60)}`);
			}
		};
		/** Read a member as the host. @param {string} path - The dot path. @param {string} key - The member. @returns {string} What the read answered. */
		const rd = (path, key) => tried(() => at(path)[key]);
		/** Write a member as the host. @param {string} path - The dot path. @param {string} key - The member. @param {*} value - The value. @returns {string} What the write answered. */
		const wr = (path, key, value) =>
			tried(() => {
				at(path)[key] = value;
				return "ran";
			});
		/** Describe a member as the host and run the getter it holds. @param {string} path - The dot path. @param {string} key - The member. @returns {string} What the description's getter answered. */
		const dg = (path, key) =>
			tried(() => {
				const descriptor = Object.getOwnPropertyDescriptor(at(path), key);
				if (descriptor === undefined) return "nodesc";
				return descriptor.get === undefined ? "data" : String(descriptor.get());
			});
		/** The read and the description's getter of a member, as the host, `other` and `user` each make them. @param {string} path - The dot path. @param {string} key - The member. @returns {Promise<string>} The cells, host, `other`, `user`. */
		const who = async (path, key = "cp") =>
			[
				rd(path, key),
				await api.other.call("rd", path, key),
				await api.user.call("rd", path, key),
				"desc",
				dg(path, key),
				await api.other.call("dg", path, key),
				await api.user.call("dg", path, key)
			].join(" ");
		/** Build the instance with the base rules and the given extra ones. @param {Array<object>} [extra] - The extra rules. @param {string} [pm] - The permission mode. @param {Array<object>} [base] - The rules that stand for the fixture's own denies, when a row needs them left out. @returns {Promise<object>} The instance. */
		const build = async (extra = [], pm = "on", base = denyRules) => {
			api = await slothlet({
				base: BASE,
				mode,
				runtime,
				silent: true,
				api: { mutations: { freeze: true } },
				permissions: { mode: pm, policy: "allow", rules: [...base, ...extra] }
			});
			await api.user;
			await api.other;
			await api.shop;
			await api.obj;
			await api.inst;
			await api.prox;
			await api.tp;
			await api.arr;
			await api.deep.fn;
			return api;
		};
		/** The object the host holds for `obj`'s live member, so the raw shape is probed. @returns {object} The live object. */
		const liveObject = () => {
			const live = { k: 1 };
			api.obj.live = live;
			return live;
		};

		it("a fresh getter the host defines is held as written, on the module's plain object and its live member", async () => {
			await build();
			const live = liveObject();
			const getter = () => api.shop.total;
			Object.defineProperty(api.obj, "cp", { get: getter, enumerable: true, configurable: true });
			Object.defineProperty(api.obj.live, "cp", { get: getter, enumerable: true, configurable: true });
			expect(Object.getOwnPropertyDescriptor(rawOf("obj"), "cp").get).toBe(getter);
			expect(tried(() => rawOf("obj").cp)).toBe("7");
			expect(Object.getOwnPropertyDescriptor(live, "cp").get).toBe(getter);
			expect(tried(() => live.cp)).toBe("7");
			expect(rd("obj", "cp")).toBe("7");
			expect(rd("obj.live", "cp")).toBe("7");
		});

		it("a fresh getter the host defines is held as written with the permission system off and disabled", async () => {
			await build([], "off");
			const live = liveObject();
			const getter = () => api.shop.total;
			Object.defineProperty(api.obj.live, "cp", { get: getter, enumerable: true, configurable: true });
			expect(Object.getOwnPropertyDescriptor(live, "cp").get).toBe(getter);
			expect(tried(() => live.cp)).toBe("7");
			await api.shutdown();
			await build([], "disabled");
			const disabledLive = liveObject();
			Object.defineProperty(api.obj.live, "cp", { get: getter, enumerable: true, configurable: true });
			expect(Object.getOwnPropertyDescriptor(disabledLive, "cp").get).toBe(getter);
			expect(tried(() => disabledLive.cp)).toBe("7");
		});

		it("a fresh getter the host defines inside a full run is held as written", async () => {
			await build();
			const live = liveObject();
			const getter = () => api.shop.total;
			await api.slothlet.context.scope({
				context: {},
				isolation: "full",
				fn: () => {
					Object.defineProperty(api.obj.live, "cp", { get: getter, enumerable: true, configurable: true });
					return "ok";
				}
			});
			expect(Object.getOwnPropertyDescriptor(live, "cp").get).toBe(getter);
			expect(tried(() => live.cp)).toBe("7");
			expect(rd("obj.live", "cp")).toBe("7");
		});

		it("a fresh getter the host defines on the module's own object is held as written", async () => {
			await build();
			const getter = () => api.shop.total;
			Object.defineProperty(api.shop, "cp", { get: getter, enumerable: true, configurable: true });
			expect(Object.getOwnPropertyDescriptor(rawOf("shop"), "cp").get).toBe(getter);
			expect(tried(() => rawOf("shop").cp)).toBe("7");
			expect(rd("shop", "cp")).toBe("7");
		});

		it("the module's own object holding its own description back at the same key keeps the member as the node holds it", async () => {
			await build();
			expect(await api.user.adoptShopSelf()).toBe("defined");
			expect(rd("shop", "total")).toBe("7");
			expect(await api.other.call("rd", "shop", "total")).toBe("7");
			expect(await api.user.call("rd", "shop", "total")).toBe("DENIED");
			expect(dg("shop", "total")).toBe("7");
			expect(await api.other.call("dg", "shop", "total")).toBe("7");
		});

		it("a definition handed to the module's Proxy and to a node standing for another node is held as written", async () => {
			await build();
			const getter = () => api.shop.total;
			Object.defineProperty(api.prox, "z", { get: getter, enumerable: true, configurable: true });
			expect(Object.getOwnPropertyDescriptor(rawOf("prox"), "z").get).toBe(getter);
			expect(rd("prox", "z")).toBe("7");
			api.obj.n = api.shop;
			Object.defineProperty(api.obj.n, "z", { get: getter, enumerable: true, configurable: true });
			expect(Object.getOwnPropertyDescriptor(rawOf("shop"), "z").get).toBe(getter);
			expect(rd("shop", "z")).toBe("7");
			expect(rd("obj.n", "z")).toBe("7");
		});

		it("a fresh getter another module defines through `self` is held as written, and reads as its own read", async () => {
			await build(denyHolder("obj"));
			const row = await api.slothlet.context.scope({ context: {}, isolation: "full", fn: () => api.other.call("deff", "obj") });
			expect(row).toBe("true 7");
		});

		it("a copy the host makes onto the module's plain object runs for whoever runs it", async () => {
			await build(denyHolder("obj"));
			liveObject();
			Object.defineProperty(api.obj.live, "cp", Object.getOwnPropertyDescriptor(api.shop, "total"));
			expect(await who("obj.live")).toBe("7 7 DENIED desc 7 7 DENIED");
		});

		it("a copy the host makes onto a class instance runs for whoever runs it", async () => {
			await build(denyHolder("inst"));
			Object.defineProperty(api.inst, "cp", Object.getOwnPropertyDescriptor(api.shop, "total"));
			expect(await who("inst")).toBe("7 7 DENIED desc 7 7 DENIED");
		});

		it("a fresh getter the host defines on a class instance, an array and an exported function is held where the node holds it", async () => {
			await build();
			const getter = () => api.shop.total;
			Object.defineProperty(api.inst, "cp", { get: getter, enumerable: true, configurable: true });
			expect(typeof Object.getOwnPropertyDescriptor(rawOf("inst"), "cp")?.get).toBe("function");
			expect(Object.getOwnPropertyDescriptor(rawOf("inst"), "cp").get).not.toBe(getter);
			expect(rd("inst", "cp")).toBe("7");
			Object.defineProperty(api.arr, "cp", { get: getter, enumerable: true, configurable: true });
			expect(rd("arr", "cp")).toBe("7");
			Object.defineProperty(api.deep.fn, "cp", { get: getter, enumerable: true, configurable: true });
			expect(Object.getOwnPropertyDescriptor(rawOf("fn"), "cp")).toBeUndefined();
			expect(rd("deep.fn", "cp")).toBe("7");
		});

		it("a copy another module makes through `self` runs for whoever runs it", async () => {
			await build();
			expect(await api.other.call("copy", "shop", "total", "user", "cp")).toBe("ok");
			expect(await who("user")).toBe("7 7 DENIED desc 7 7 DENIED");
		});

		it("a copy another module makes in a full run takes the assignment the run makes it, and refuses `user`'s", async () => {
			await build();
			await api.slothlet.context.scope({
				context: {},
				isolation: "full",
				fn: async () => {
					expect(await api.other.call("copy", "shop", "total", "user", "cp")).toBe("ok");
					expect(await api.other.call("wr", "user", "cp", 22)).toBe("ran");
					expect(await api.other.call("rd", "shop", "total")).toBe("22");
					expect(await api.user.call("wr", "user", "cp", 23)).toBe("DENIED");
					return "ok";
				}
			});
		});

		/**
		 * What a full run sees after `other` assigned a copied accessor that writes `this.x`, and what the node holds after it.
		 * @param {string} path - The node that holds the copy.
		 * @returns {Promise<Array<string>>} The assignment, the accessor and `x` in the run, then `x` on the node.
		 */
		const assignedInRun = async (path) => {
			const inRun = await api.slothlet.context.run({}, async () => [
				await api.other.call("wr", path, "v", 9),
				await api.other.call("rd", path, "v"),
				await api.other.call("rd", path, "x")
			]);
			return [...inRun, rd(path, "x")];
		};

		it.each([
			[
				"the host copied to a plain object",
				"dial",
				() => void Object.defineProperty(api.dial, "v", Object.getOwnPropertyDescriptor(api.meter, "v"))
			],
			[
				"the host copied with all of the node's descriptions",
				"dial",
				() => {
					const { v } = Object.getOwnPropertyDescriptors(api.meter);
					Object.defineProperties(api.dial, { v });
				}
			],
			[
				"the host copied to a class instance",
				"inst",
				() => void Object.defineProperty(api.inst, "v", Object.getOwnPropertyDescriptor(api.meter, "v"))
			],
			[
				"another module copied to a plain object",
				"dial",
				async () => expect(await api.other.call("copy", "meter", "v", "dial", "v")).toBe("ok")
			]
		])("an assignment in a full run through an accessor %s stays in the run", async (_, path, copy) => {
			await build();
			await api.meter;
			await api.dial;
			const before = rd(path, "x");
			await copy();
			expect(await assignedInRun(path)).toEqual(["ran", "9", "9", before]);
		});

		it("an assignment in a full run through an accessor the host copied in that run stays in the run", async () => {
			await build();
			await api.meter;
			await api.dial;
			await api.slothlet.context.run({}, async () => {
				Object.defineProperty(api.dial, "v", Object.getOwnPropertyDescriptor(api.meter, "v"));
				await api.other.call("wr", "dial", "v", 9);
			});
			expect(rd("dial", "x")).toBe("100");
		});

		it("an object that inherits from a node holding a copied accessor assigns and reads it in a full run", async () => {
			await build();
			await api.meter;
			await api.dial;
			Object.defineProperty(api.dial, "v", Object.getOwnPropertyDescriptor(api.meter, "v"));
			expect(await api.slothlet.context.run({}, () => api.other.call("inherit", "dial", "v", 9))).toBe("9");
			expect(rd("dial", "x")).toBe("100");
		});

		it("a copy on a node the host seals still describes as an accessor and runs for whoever runs it", async () => {
			await build();
			Object.defineProperty(api.user, "cp", Object.getOwnPropertyDescriptor(api.shop, "total"));
			Object.seal(api.user);
			Object.preventExtensions(api.user);
			expect(dg("user", "cp")).toBe("7");
			expect(await who("user")).toBe("7 7 DENIED desc 7 7 DENIED");
		});

		it("a copy on a node the host freezes still describes as an accessor and runs for whoever runs it", async () => {
			await build();
			Object.defineProperty(api.user, "cp", Object.getOwnPropertyDescriptor(api.shop, "total"));
			Object.freeze(api.user);
			expect(dg("user", "cp")).toBe("7");
			expect(await who("user")).toBe("7 7 DENIED desc 7 7 DENIED");
		});

		it("a node the host closed before a full run hands its half out as the member reads", async () => {
			for (const closeIt of [Object.seal, Object.freeze, Object.preventExtensions]) {
				await api?.shutdown();
				await build();
				closeIt(api.shop);
				await api.slothlet.context.scope({
					context: {},
					isolation: "full",
					fn: async () => {
						expect(rd("shop", "total")).toBe("7");
						expect(dg("shop", "total")).toBe("7");
						expect(await api.other.call("dg", "shop", "total")).toBe("7");
						expect(await api.user.call("rd", "shop", "total")).toBe("DENIED");
						expect(await api.user.call("dg", "shop", "total")).toBe("DENIED");
					}
				});
			}
		});

		it("a member a closer is denied later answers whoever runs it, the closer refused", async () => {
			await build();
			Object.defineProperty(api.user, "f", { get: () => 1, enumerable: true, configurable: true });
			expect(await api.other.call("close", "user")).toBe("ok");
			api.slothlet.permissions.rules.add({ caller: "other.**", target: "user.f", effect: "deny" });
			expect(dg("user", "f")).toBe("1");
			expect(await api.other.call("dg", "user", "f")).toBe("DENIED");
			expect(await api.user.call("dg", "user", "f")).toBe("1");
			expect(rd("user", "f")).toBe("1");
			expect(await api.other.call("rd", "user", "f")).toBe("DENIED");
			expect(await api.user.call("rd", "user", "f")).toBe("1");
		});

		it("a mixed accessor the host defines reads refused in a run, as outside one", async () => {
			await build();
			Object.defineProperty(api.obj, "cp", {
				get: Object.getOwnPropertyDescriptor(api.shop, "total").get,
				set() {},
				enumerable: true,
				configurable: true
			});
			expect(await who("obj")).toBe("7 7 DENIED desc 7 7 DENIED");
			await api.slothlet.context.scope({
				context: {},
				isolation: "full",
				fn: async () => expect(await who("obj")).toBe("7 7 DENIED desc 7 7 DENIED")
			});
		});

		it("a copied getter beside a fresh setter runs for whoever runs it, on the node's live member", async () => {
			await build(denyHolder("obj"));
			liveObject();
			const copied = Object.getOwnPropertyDescriptor(api.shop, "total");
			Object.defineProperty(api.obj.live, "cp", { get: copied.get, set() {}, enumerable: true, configurable: true });
			expect(await who("obj.live")).toBe("7 7 DENIED desc 7 7 DENIED");
		});

		it("a copied getter beside a fresh setter runs for whoever runs it, in a full and a partial run", async () => {
			await build(denyHolder("obj"));
			liveObject();
			const copied = Object.getOwnPropertyDescriptor(api.shop, "total");
			Object.defineProperty(api.obj.live, "cp", { get: copied.get, set() {}, enumerable: true, configurable: true });
			await api.slothlet.context.scope({
				context: {},
				isolation: "full",
				fn: async () => expect(await who("obj.live")).toBe("7 7 DENIED desc 7 7 DENIED")
			});
			await api.slothlet.context.scope({
				context: {},
				isolation: "partial",
				fn: async () => expect(await who("obj.live")).toBe("7 7 DENIED desc 7 7 DENIED")
			});
			await api.slothlet.context.scope({
				context: {},
				isolation: "full",
				fn: () =>
					api.slothlet.context.scope({
						context: {},
						isolation: "full",
						fn: async () => expect(await who("obj.live")).toBe("7 7 DENIED desc 7 7 DENIED")
					})
			});
		});

		it("a plain object holding that accessor and assigned to the node reads for whoever runs it", async () => {
			await build(denyHolder("obj"));
			const copied = Object.getOwnPropertyDescriptor(api.shop, "total");
			const holder = {};
			Object.defineProperty(holder, "cp", { get: copied.get, set() {}, enumerable: true, configurable: true });
			api.obj.m = holder;
			expect(await who("obj.m")).toBe("7 7 DENIED desc 7 7 DENIED");
		});

		it("a mixed accessor a module makes on a plain object at a node's member runs its copy for whoever runs it", async () => {
			await build(denyHolder("obj"));
			expect(await api.other.mixedM()).toBe("stored");
			expect(await who("obj.m")).toBe("7 7 DENIED desc 7 7 DENIED");
			await api.slothlet.context.scope({
				context: {},
				isolation: "full",
				fn: async () => expect(await who("obj.m")).toBe("7 7 DENIED desc 7 7 DENIED")
			});
			await api.slothlet.context.scope({
				context: {},
				isolation: "partial",
				fn: async () => expect(await who("obj.m")).toBe("7 7 DENIED desc 7 7 DENIED")
			});
		});

		it("a fresh getter beside a copied setter a module makes on a plain object runs the copy for whoever assigns", async () => {
			await build(denyHolder("obj"));
			expect(await api.other.mixedSetM()).toBe("stored");
			expect(wr("obj.m", "cp", 9)).toBe("ran");
			expect(await api.other.call("wr", "obj.m", "cp", 9)).toBe("ran");
			expect(await api.user.call("wr", "obj.m", "cp", 9)).toBe("DENIED");
			await api.slothlet.context.scope({
				context: {},
				isolation: "partial",
				fn: async () => {
					expect(await api.other.call("wr", "obj.m", "cp", 9)).toBe("ran");
					expect(await api.user.call("wr", "obj.m", "cp", 9)).toBe("DENIED");
				}
			});
			// In a full run the assignment through the copy is kept as the run's own data: nothing is thrown and the
			// member's own value stays, and a reader the rules allow runs the copy's setter. Reading the copy itself
			// back inside the run answers the run's own data for `other` and `user`, not the member's own value.
			await api.slothlet.context.scope({
				context: {},
				isolation: "full",
				fn: async () => {
					expect(await api.user.call("wr", "obj.m", "cp", 22)).toBe("ran");
					expect(rd("shop", "total")).toBe("9");
				}
			});
			expect(rd("shop", "total")).toBe("9");
			await api.slothlet.context.scope({
				context: {},
				isolation: "full",
				fn: async () => {
					expect(await api.other.call("wr", "obj.m", "cp", 22)).toBe("ran");
					expect(await api.other.call("rd", "obj.m", "cp")).toBe("22");
					expect(await api.user.call("rd", "obj.m", "cp")).toBe("22");
					expect(rd("shop", "total")).toBe("9");
				}
			});
			await api.slothlet.context.scope({
				context: {},
				isolation: "full",
				fn: async () => {
					expect(wr("obj.m", "cp", 31)).toBe("ran");
					expect(rd("shop", "total")).toBe("31");
				}
			});
			expect(rd("shop", "total")).toBe("31");
		});

		it("a fresh getter beside a copied setter runs as the node's module, the copy for whoever assigns", async () => {
			await build(denyHolder("obj"));
			liveObject();
			const copied = Object.getOwnPropertyDescriptor(api.shop, "total");
			Object.defineProperty(api.obj.live, "fp", {
				get: () => api.shop.total,
				set: copied.set,
				enumerable: true,
				configurable: true
			});
			// The fresh half runs as the node's module: `obj` is denied the member, so every reader is refused.
			expect(rd("obj.live", "fp")).toBe("DENIED");
			expect(await api.other.call("rd", "obj.live", "fp")).toBe("DENIED");
			expect(await api.user.call("rd", "obj.live", "fp")).toBe("DENIED");
			// The copied half asks for whoever runs it: the write it stands for is `shop.total`'s, and `user` is
			// denied that, so `user`'s assign is refused where the host's and an allowed module's run.
			expect(wr("obj.live", "fp", 9)).toBe("ran");
			expect(await api.other.call("wr", "obj.live", "fp", 9)).toBe("ran");
			expect(await api.user.call("wr", "obj.live", "fp", 9)).toBe("DENIED");
			await api.slothlet.context.scope({
				context: {},
				isolation: "full",
				fn: async () => expect(rd("obj.live", "fp")).toBe("DENIED")
			});
			await api.slothlet.context.scope({
				context: {},
				isolation: "partial",
				fn: async () => expect(rd("obj.live", "fp")).toBe("DENIED")
			});
			await api.slothlet.context.scope({
				context: {},
				isolation: "full",
				fn: () =>
					api.slothlet.context.scope({
						context: {},
						isolation: "full",
						fn: async () => expect(rd("obj.live", "fp")).toBe("DENIED")
					})
			});
		});

		it("a fresh getter beside a copied setter a user not denied runs the copy for whoever assigns", async () => {
			await build(denyHolder("obj"), "on", noDenyRules);
			liveObject();
			const copied = Object.getOwnPropertyDescriptor(api.shop, "total");
			Object.defineProperty(api.obj.live, "fp", {
				get: () => api.shop.total,
				set: copied.set,
				enumerable: true,
				configurable: true
			});
			// The fresh half still runs as the node's module: `obj` is denied the member, so every reader is refused.
			expect(rd("obj.live", "fp")).toBe("DENIED");
			expect(await api.other.call("rd", "obj.live", "fp")).toBe("DENIED");
			expect(await api.user.call("rd", "obj.live", "fp")).toBe("DENIED");
			// With no rule refusing `user` the write the copy stands for, the copy runs for whoever assigns.
			expect(wr("obj.live", "fp", 9)).toBe("ran");
			expect(await api.other.call("wr", "obj.live", "fp", 9)).toBe("ran");
			expect(await api.user.call("wr", "obj.live", "fp", 9)).toBe("ran");
		});

		it("a member the view that closed the node in a full run holds answers whoever runs it, the closer refused", async () => {
			await build();
			Object.defineProperty(api.user, "f", { get: () => 1, enumerable: true, configurable: true });
			await api.slothlet.context.scope({
				context: {},
				isolation: "full",
				fn: async () => {
					expect(await api.other.call("close", "user")).toBe("ok");
					api.slothlet.permissions.rules.add({ caller: "other.**", target: "user.f", effect: "deny" });
					expect(dg("user", "f")).toBe("1");
					expect(await api.other.call("dg", "user", "f")).toBe("DENIED");
					expect(await api.user.call("dg", "user", "f")).toBe("1");
					expect(rd("user", "f")).toBe("1");
					expect(await api.other.call("rd", "user", "f")).toBe("DENIED");
					expect(await api.user.call("rd", "user", "f")).toBe("1");
				}
			});
		});

		it("a member the view that closed the node in a partial run holds answers whoever runs it, the closer refused", async () => {
			await build();
			Object.defineProperty(api.user, "f", { get: () => 1, enumerable: true, configurable: true });
			await api.slothlet.context.scope({
				context: {},
				isolation: "partial",
				fn: async () => {
					expect(await api.other.call("close", "user")).toBe("ok");
					api.slothlet.permissions.rules.add({ caller: "other.**", target: "user.f", effect: "deny" });
					expect(dg("user", "f")).toBe("1");
					expect(await api.other.call("dg", "user", "f")).toBe("DENIED");
					expect(await api.user.call("dg", "user", "f")).toBe("1");
				}
			});
		});

		it("a definition that gives the own description back and fixes the member non-configurable keeps the half the node holds, the fixer refused after", async () => {
			await build();
			Object.defineProperty(api.user, "f", { get: () => 1, enumerable: true, configurable: true });
			await api.slothlet.context.scope({
				context: {},
				isolation: "full",
				fn: async () => {
					expect(await api.other.descBackF()).toBe("fixed");
					api.slothlet.permissions.rules.add({ caller: "other.**", target: "user.f", effect: "deny" });
					expect(rd("user", "f")).toBe("1");
					expect(await api.other.call("rd", "user", "f")).toBe("DENIED");
					expect(await api.user.call("rd", "user", "f")).toBe("1");
					expect(dg("user", "f")).toBe("1");
					expect(await api.other.call("dg", "user", "f")).toBe("DENIED");
					expect(await api.user.call("dg", "user", "f")).toBe("1");
				}
			});
		});

		it("a copy whose taker is removed is held to whoever runs it, as a take by the host is", async () => {
			await build();
			expect(await api.other.call("copy", "shop", "total", "user", "cp")).toBe("ok");
			await api.slothlet.api.remove("other");
			expect(rd("user", "cp")).toBe("7");
			expect(dg("user", "cp")).toBe("7");
			expect(await api.user.call("rd", "user", "cp")).toBe("DENIED");
			expect(await api.user.call("dg", "user", "cp")).toBe("DENIED");
		});

		it("an exported function's own accessor is described as the node holds it", async () => {
			await build();
			expect(rd("deep.fn", "tag")).toBe("T");
			expect(await api.other.call("rd", "deep.fn", "tag")).toBe("T");
			expect(await api.user.call("rd", "deep.fn", "tag")).toBe("DENIED");
			expect(dg("deep.fn", "tag")).toBe("T");
			expect(await api.other.call("dg", "deep.fn", "tag")).toBe("T");
			expect(await api.user.call("dg", "deep.fn", "tag")).toBe("DENIED");
		});

		it("a copy another module makes in a partial run reads the same in a nested run and after it", async () => {
			await build();
			const nested = await api.slothlet.context.scope({
				context: {},
				isolation: "partial",
				fn: async () => {
					expect(await api.other.call("copy", "shop", "total", "user", "cp")).toBe("ok");
					expect(await who("user")).toBe("7 7 DENIED desc 7 7 DENIED");
					return api.slothlet.context.scope({
						context: {},
						isolation: "partial",
						fn: async () => who("user")
					});
				}
			});
			expect(nested).toBe("7 7 DENIED desc 7 7 DENIED");
			expect(await who("user")).toBe("7 7 DENIED desc 7 7 DENIED");
		});

		it("a reload of a node holding a fresh and a copied half keeps both", async () => {
			await build();
			Object.defineProperty(api.obj, "cp", Object.getOwnPropertyDescriptor(api.shop, "total"));
			Object.defineProperty(api.obj, "f", { get: () => 1, enumerable: true, configurable: true });
			const heldBefore = Object.getOwnPropertyDescriptor(api.obj, "cp");
			const freshBefore = Object.getOwnPropertyDescriptor(api.obj, "f");
			await api.slothlet.api.reload("obj");
			await api.obj.ping();
			expect(await who("obj")).toBe("7 7 DENIED desc 7 7 DENIED");
			expect(rd("obj", "f")).toBe("1");
			// One function for both halves: the reload keeps each half the same function it held — the copied one and
			// the fresh one — so the description and the read run one function apiece.
			const heldAfter = Object.getOwnPropertyDescriptor(api.obj, "cp");
			expect(heldAfter.get).toBe(heldBefore.get);
			expect(heldAfter.set).toBe(heldBefore.set);
			const freshAfter = Object.getOwnPropertyDescriptor(api.obj, "f");
			expect(freshAfter.get).toBe(freshBefore.get);
		});

		it("a copy held through a `self` view runs for whoever runs it", async () => {
			await build(denyHolder("obj"));
			expect(await api.other.storeViewHolder()).toBe("stored");
			expect(await who("obj.holder")).toBe("7 7 DENIED desc 7 7 DENIED");
		});

		it("an own half given back inside a full run is described to its reader as the member is", async () => {
			await build();
			await api.slothlet.context.scope({
				context: {},
				isolation: "full",
				fn: async () => {
					api.shop.giveBack(api.shop.ownDescriptor());
					expect(dg("shop", "total")).toBe("7");
					expect(await api.user.call("dg", "shop", "total")).toBe("DENIED");
					return "ok";
				}
			});
		});

		it("an accessor deleted off the module's object while a full run is open is described to its reader as the member is", async () => {
			await build();
			await api.slothlet.context.scope({
				context: {},
				isolation: "full",
				fn: async () => {
					delete rawOf("shop").total;
					expect(dg("shop", "total")).toBe("7");
					expect(await api.user.call("dg", "shop", "total")).toBe("DENIED");
					return "ok";
				}
			});
		});

		it("the shell of a node closed with preventExtensions only hands the half with no taker", async () => {
			await build();
			Object.defineProperty(api.user, "cp", Object.getOwnPropertyDescriptor(api.shop, "total"));
			Object.preventExtensions(api.user);
			expect(dg("user", "cp")).toBe("7");
			expect(await api.user.call("dg", "user", "cp")).toBe("DENIED");
			// Whoever runs the half the closed shell hands out is answered by it: it holds no taker, so the runner's
			// own rules decide — the host's and an allowed module's runs are answered, the taker's read is not.
			const taken = api.user.takeOwnHalf("cp");
			expect(await api.other.runGivenGet(taken)).toBe("ran:7");
		});

		it("a copy whose taker a rule denies later is refused to whoever runs it", async () => {
			await build();
			expect(await api.other.call("copy", "shop", "total", "user", "cp")).toBe("ok");
			api.slothlet.permissions.rules.add({ caller: "other.**", target: "shop.total", effect: "deny" });
			expect(await who("user")).toBe("DENIED DENIED DENIED desc DENIED DENIED DENIED");
		});

		it("a half of another node a definition names stays itself and asks the node it stands for", async () => {
			await build();
			api.obj.n = api.shop;
			Object.defineProperty(api.obj, "x", Object.getOwnPropertyDescriptor(api.obj.n, "total"));
			expect(dg("obj", "x")).toBe("7");
			expect(await api.other.call("dg", "obj", "x")).toBe("7");
			expect(await api.user.call("dg", "obj", "x")).toBe("DENIED");
		});

		it("a copy whose taker is reloaded keeps answering whoever runs it", async () => {
			await build();
			expect(await api.other.call("copy", "shop", "total", "user", "cp")).toBe("ok");
			await api.slothlet.api.reload("other");
			await api.other.probe();
			expect(await who("user")).toBe("7 7 DENIED desc 7 7 DENIED");
		});

		it("a reload of the node holding a copy keeps the copy answering whoever runs it", async () => {
			await build();
			expect(await api.other.call("copy", "shop", "total", "user", "cp")).toBe("ok");
			await api.slothlet.api.reload("user");
			await api.user.probe();
			expect(await who("user")).toBe("7 7 DENIED desc 7 7 DENIED");
		});

		it("a copy onto a class's prototype is read as the member's rules hold", async () => {
			await build(denyHolder("inst"));
			const prototype = api.inst.constructor.prototype;
			Object.defineProperty(prototype, "cp", Object.getOwnPropertyDescriptor(api.shop, "total"));
			expect(tried(() => prototype.cp)).toBe("7");
			expect(await api.other.call("rd", "inst.constructor.prototype", "cp")).toBe("7");
			expect(await api.user.call("rd", "inst.constructor.prototype", "cp")).toBe("DENIED");
		});

		it("a copy onto a class's static member is read as the member's rules hold", async () => {
			await build();
			Object.defineProperty(api.inst.constructor, "stat", Object.getOwnPropertyDescriptor(api.shop, "total"));
			expect(rd("inst.constructor", "stat")).toBe("7");
			expect(await api.other.call("rd", "inst.constructor", "stat")).toBe("7");
			expect(await api.user.call("rd", "inst.constructor", "stat")).toBe("DENIED");
			expect(dg("inst.constructor", "stat")).toBe("7");
			expect(await api.other.call("dg", "inst.constructor", "stat")).toBe("7");
			expect(await api.user.call("dg", "inst.constructor", "stat")).toBe("DENIED");
		});

		it("a member of the module's own Proxy is read through its `get` trap alone, whoever reads", async () => {
			await build();
			const seen = globalThis[Symbol.for("t2482.tpTrap")];
			seen.length = 0;
			expect(rd("tp", "a")).toBe("1");
			expect(seen.join(",")).toBe("get:a");
			seen.length = 0;
			expect(await api.other.call("rd", "tp", "a")).toBe("1");
			expect(await api.user.call("rd", "tp", "a")).toBe("1");
			expect(seen.join(",")).toBe("get:a,get:a");
		});

		it("a copy the host puts on a plain object and on a Proxy with and without a trap answers whoever runs it, the holder denied", async () => {
			await build(denyHolder("obj", "prox", "tp"), "on", [{ caller: "*.**", target: "**:write", effect: "allow" }]);
			const copied = Object.getOwnPropertyDescriptor(api.shop, "total");
			for (const path of ["obj", "prox", "tp"]) Object.defineProperty(api[path], "cp", copied);
			for (const path of ["obj", "prox", "tp"]) {
				expect(rd(path, "cp")).toBe("7");
				expect(await api.other.call("rd", path, "cp")).toBe("7");
				expect(await api.user.call("rd", path, "cp")).toBe("7");
				expect(dg(path, "cp")).toBe("7");
				expect(await api.other.call("dg", path, "cp")).toBe("7");
				expect(await api.user.call("dg", path, "cp")).toBe("7");
			}
			const seen = globalThis[Symbol.for("t2482.tpTrap")];
			seen.length = 0;
			expect(rd("tp", "cp")).toBe("7");
			expect(seen.join(",")).toBe("get:cp");
			for (const path of ["obj", "prox", "tp"]) {
				expect(wr(path, "cp", 9)).toBe("ran");
				expect(await api.other.call("wr", path, "cp", 9)).toBe("ran");
				expect(await api.user.call("wr", path, "cp", 9)).toBe("ran");
			}
			expect(rd("shop", "total")).toBe("9");
		});

		it("a copy on a Proxy answers through it a reader denied at the member's own path", async () => {
			await build();
			const copied = Object.getOwnPropertyDescriptor(api.shop, "total");
			for (const path of ["obj", "prox", "tp"]) Object.defineProperty(api[path], "cp", copied);
			expect(rd("obj", "cp")).toBe("7");
			expect(await api.other.call("rd", "obj", "cp")).toBe("7");
			expect(await api.user.call("rd", "obj", "cp")).toBe("DENIED");
			for (const path of ["prox", "tp"]) {
				expect(rd(path, "cp")).toBe("7");
				expect(await api.other.call("rd", path, "cp")).toBe("7");
				expect(await api.user.call("rd", path, "cp")).toBe("7");
				expect(dg(path, "cp")).toBe("7");
				expect(await api.other.call("dg", path, "cp")).toBe("7");
				expect(await api.user.call("dg", path, "cp")).toBe("7");
			}
			expect(wr("obj", "cp", 5)).toBe("ran");
			expect(await api.other.call("wr", "obj", "cp", 5)).toBe("ran");
			expect(await api.user.call("wr", "obj", "cp", 5)).toBe("DENIED");
			for (const path of ["prox", "tp"]) {
				expect(wr(path, "cp", 5)).toBe("ran");
				expect(await api.other.call("wr", path, "cp", 5)).toBe("ran");
				expect(await api.user.call("wr", path, "cp", 5)).toBe("ran");
			}
		});

		it("a copy a denied user takes stays refused for everyone", async () => {
			await build(denyHolder("user"));
			await api.user.takeTotal();
			const taken = globalThis[Symbol.for("t2482.userDesc")];
			for (const path of ["obj", "prox", "tp"]) Object.defineProperty(api[path], "cp", taken);
			for (const path of ["obj", "prox", "tp"]) {
				expect(rd(path, "cp")).toBe("DENIED");
				expect(await api.other.call("rd", path, "cp")).toBe("DENIED");
				expect(await api.user.call("rd", path, "cp")).toBe("DENIED");
			}
		});

		it("a fixed copy the host puts on a plain object is taken, read and written", async () => {
			await build();
			const fixed = { ...Object.getOwnPropertyDescriptor(api.shop, "total"), configurable: false };
			Object.defineProperty(api.obj, "cp", fixed);
			expect(rd("obj", "cp")).toBe("7");
			expect(await api.other.call("rd", "obj", "cp")).toBe("7");
			expect(await api.user.call("rd", "obj", "cp")).toBe("DENIED");
			expect(dg("obj", "cp")).toBe("7");
			expect(await api.other.call("dg", "obj", "cp")).toBe("7");
			expect(await api.user.call("dg", "obj", "cp")).toBe("DENIED");
			expect(wr("obj", "cp", 9)).toBe("ran");
			expect(await api.other.call("wr", "obj", "cp", 9)).toBe("ran");
			expect(await api.user.call("wr", "obj", "cp", 9)).toBe("DENIED");
			expect(rd("shop", "total")).toBe("9");
		});

		it("a fixed copy another module takes on a plain object is taken, read and written off its take", async () => {
			await build();
			await api.other.takeTotal();
			const fixed = { ...globalThis[Symbol.for("t2482.otherDesc")], configurable: false };
			Object.defineProperty(api.obj, "cp", fixed);
			expect(rd("obj", "cp")).toBe("7");
			expect(await api.other.call("rd", "obj", "cp")).toBe("7");
			expect(await api.user.call("rd", "obj", "cp")).toBe("DENIED");
			expect(dg("obj", "cp")).toBe("7");
			expect(await api.other.call("dg", "obj", "cp")).toBe("7");
			expect(await api.user.call("dg", "obj", "cp")).toBe("DENIED");
		});

		it("a fixed copy the host puts on a module's own Proxy with and without a trap is read and written for whoever runs it, the holder denied", async () => {
			await build(denyHolder("prox", "tp"));
			const fixed = { ...Object.getOwnPropertyDescriptor(api.shop, "total"), configurable: false };
			for (const path of ["prox", "tp"]) Object.defineProperty(api[path], "cp", fixed);
			for (const path of ["prox", "tp"]) {
				expect(rd(path, "cp")).toBe("7");
				expect(await api.other.call("rd", path, "cp")).toBe("7");
				expect(await api.user.call("rd", path, "cp")).toBe("7");
				expect(dg(path, "cp")).toBe("7");
				expect(await api.other.call("dg", path, "cp")).toBe("7");
				expect(await api.user.call("dg", path, "cp")).toBe("DENIED");
			}
			for (const path of ["prox", "tp"]) {
				expect(wr(path, "cp", 9)).toBe("ran");
				expect(await api.other.call("wr", path, "cp", 9)).toBe("ran");
				expect(await api.user.call("wr", path, "cp", 9)).toBe("ran");
			}
			expect(rd("shop", "total")).toBe("9");
		});

		it("a fixed copy the host puts on a module's own Proxy with and without a trap is read and written for whoever runs it", async () => {
			await build();
			const fixed = { ...Object.getOwnPropertyDescriptor(api.shop, "total"), configurable: false };
			for (const path of ["prox", "tp"]) Object.defineProperty(api[path], "cp", fixed);
			for (const path of ["prox", "tp"]) {
				expect(rd(path, "cp")).toBe("7");
				expect(await api.other.call("rd", path, "cp")).toBe("7");
				expect(await api.user.call("rd", path, "cp")).toBe("7");
				expect(dg(path, "cp")).toBe("7");
				expect(await api.other.call("dg", path, "cp")).toBe("7");
				expect(await api.user.call("dg", path, "cp")).toBe("DENIED");
			}
			for (const path of ["prox", "tp"]) {
				expect(wr(path, "cp", 9)).toBe("ran");
				expect(await api.other.call("wr", path, "cp", 9)).toBe("ran");
				expect(await api.user.call("wr", path, "cp", 9)).toBe("ran");
			}
			expect(rd("shop", "total")).toBe("9");
		});

		it("a fixed copy another module takes is decided by its take, and answers whoever runs it once it is removed", async () => {
			await build(denyHolder("prox", "tp"));
			await api.other.takeTotal();
			const fixed = { ...globalThis[Symbol.for("t2482.otherDesc")], configurable: false };
			for (const path of ["prox", "tp"]) Object.defineProperty(api[path], "cp", fixed);
			for (const path of ["prox", "tp"]) {
				expect(rd(path, "cp")).toBe("7");
				expect(await api.other.call("rd", path, "cp")).toBe("7");
				expect(await api.user.call("rd", path, "cp")).toBe("7");
			}
			await api.slothlet.api.remove("other");
			for (const path of ["prox", "tp"]) {
				expect(rd(path, "cp")).toBe("7");
				expect(await api.user.call("rd", path, "cp")).toBe("7");
			}
		});

		it("a fixed copy a denied user takes refuses everyone", async () => {
			await build();
			await api.user.takeTotal();
			const fixed = { ...globalThis[Symbol.for("t2482.userDesc")], configurable: false };
			for (const path of ["prox", "tp"]) Object.defineProperty(api[path], "cp", fixed);
			for (const path of ["prox", "tp"]) {
				expect(rd(path, "cp")).toBe("DENIED");
				expect(await api.other.call("rd", path, "cp")).toBe("DENIED");
				expect(await api.user.call("rd", path, "cp")).toBe("DENIED");
			}
		});

		it("the host locks the accessor with its own description and the refused module is refused by read, getter and setter", async () => {
			await build();
			const described = Object.getOwnPropertyDescriptor(api.shop, "total");
			expect(tried(() => Object.defineProperty(api.shop, "total", { ...described, configurable: false }))).toBe("object");
			expect(rd("shop", "total")).toBe("7");
			expect(await api.user.call("rd", "shop", "total")).toBe("DENIED");
			expect(await api.user.call("dg", "shop", "total")).toBe("DENIED");
			expect(await api.user.call("ds", "shop", "total")).toBe("DENIED");
		});

		it("the host locks the accessor it copied onto a plain object it assigned and the refused module is refused the same ways", async () => {
			await build();
			api.held = {};
			Object.defineProperty(api.held, "total", Object.getOwnPropertyDescriptor(api.shop, "total"));
			const described = Object.getOwnPropertyDescriptor(api.held, "total");
			expect(tried(() => Object.defineProperty(api.held, "total", { ...described, configurable: false }))).toBe("object");
			expect(rd("held", "total")).toBe("7");
			expect(await api.user.call("rd", "held", "total")).toBe("DENIED");
			expect(await api.user.call("dg", "held", "total")).toBe("DENIED");
			expect(await api.user.call("ds", "held", "total")).toBe("DENIED");
		});

		it("a copy a module makes onto a node it seals in a full run is read through the run's view", async () => {
			await build(denyHolder("obj"));
			await api.slothlet.context.scope({
				context: {},
				isolation: "full",
				fn: async () => {
					expect(await api.other.call("copy", "shop", "total", "obj", "cp")).toBe("ok");
					expect(await api.other.call("close", "obj")).toBe("ok");
					expect(rd("obj", "cp")).toBe("undef");
					expect(dg("obj", "cp")).toBe("nodesc");
					expect(await api.other.call("rd", "obj", "cp")).toBe("7");
					expect(await api.other.call("dg", "obj", "cp")).toBe("7");
					expect(await api.user.call("rd", "obj", "cp")).toBe("DENIED");
					expect(await api.user.call("dg", "obj", "cp")).toBe("DENIED");
					return "ok";
				}
			});
		});

		it("one checking half held as both halves of a copy is decided for whoever runs it", async () => {
			await build(denyHolder("obj"));
			const described = Object.getOwnPropertyDescriptor(api.shop, "total");
			const holder = {};
			Object.defineProperty(holder, "cp", { get: described.get, set: described.get, enumerable: true, configurable: true });
			api.obj.both = holder;
			expect(rd("obj.both", "cp")).toBe("7");
			expect(await who("obj.both", "cp")).toBe("7 7 DENIED desc 7 7 DENIED");
			expect(wr("obj.both", "cp", 9)).toBe("ran");
			expect(await api.other.call("wr", "obj.both", "cp", 9)).toBe("ran");
			expect(await api.user.call("wr", "obj.both", "cp", 9)).toBe("DENIED");
		});

		it("halves `user` keeps from an open node are held to whoever runs them, in and out of runs", async () => {
			await build();
			const kept = Symbol.for("t2482.userKept");
			const hostRuns = () => [tried(() => String(globalThis[kept].get())), tried(() => (globalThis[kept].set(9), "ran"))];
			globalThis[kept] = null;
			expect(await api.user.keepTotalHalves()).toBe("kept");
			expect(hostRuns()).toEqual(["DENIED", "DENIED"]);
			await api.slothlet.context.scope({
				context: {},
				isolation: "partial",
				fn: async () => {
					expect(await api.user.keepTotalHalves()).toBe("kept");
				}
			});
			expect(hostRuns()).toEqual(["DENIED", "DENIED"]);
			await api.slothlet.context.scope({
				context: {},
				isolation: "full",
				fn: async () => {
					expect(await api.user.keepTotalHalves()).toBe("kept");
				}
			});
			expect(hostRuns()).toEqual(["DENIED", "DENIED"]);
			expect(rd("shop", "total")).toBe("7");
		});

		it("halves `user` keeps from a node the run closed are decided for whoever runs them", async () => {
			await build();
			const kept = Symbol.for("t2482.userKept");
			const hostRuns = () => [tried(() => String(globalThis[kept].get())), tried(() => (globalThis[kept].set(9), "ran"))];
			globalThis[kept] = null;
			await api.slothlet.context.scope({
				context: {},
				isolation: "full",
				fn: async () => {
					Object.seal(api.shop);
					expect(await api.user.keepTotalHalves()).toBe("kept");
					return "ok";
				}
			});
			// The set runs for the host and the write it makes lands on the member's own value, on the node and on
			// the module's own object alike.
			expect(hostRuns()).toEqual(["7", "ran"]);
			expect(rd("shop", "total")).toBe("9");
		});

		it("a getter a module copied onto another node answers that node's own number and boolean, not the node holding it", async () => {
			await build();
			await api.meter;
			await api.dial;
			expect(await api.other.call("copy", "meter", "v", "dial", "v")).toBe("ok");
			expect(await api.other.call("copy", "meter", "lit", "dial", "lit")).toBe("ok");
			expect(api.dial.v).toBe(100);
			expect(api.dial.lit).toBe(false);
			expect(await api.other.call("rd", "dial", "v")).toBe("100");
			expect(await api.other.call("rd", "dial", "lit")).toBe("false");
			await api.slothlet.context.scope({
				context: {},
				isolation: "full",
				fn: async () => {
					expect(api.dial.v).toBe(100);
					expect(api.dial.lit).toBe(false);
				}
			});
		});

		it.each([
			["the host", async (key) => void Object.defineProperty(api.dial, key, Object.getOwnPropertyDescriptor(api.meter, key))],
			["another module", async (key) => expect(await api.other.call("copy", "meter", key, "dial", key)).toBe("ok")]
		])("a getter %s copied onto another node works with that node's own values", async (_, copy) => {
			await build();
			await api.meter;
			await api.dial;
			await copy("label");
			await copy("same");
			const reads = () => [api.dial.label, api.dial.same, api.meter.label, api.meter.same];
			expect(reads()).toEqual(["off", true, "on", false]);
			expect(await api.other.call("rd", "dial", "label")).toBe("off");
			for (const isolation of ["partial", "full"])
				await api.slothlet.context.scope({
					context: {},
					isolation,
					fn: async () => {
						expect(reads()).toEqual(["off", true, "on", false]);
						expect(await api.other.call("rd", "dial", "same")).toBe("true");
					}
				});
		});

		it("a getter another module copied onto a class instance reads the instance's own field", async () => {
			await build();
			await api.meter;
			expect(await api.other.call("copy", "meter", "first", "inst", "first")).toBe("ok");
			expect(rd("inst", "first")).toBe("1");
			expect(await api.other.call("rd", "inst", "first")).toBe("1");
		});

		it("a getter the host copied onto another node refuses a reader the source member is denied to, in and outside a run", async () => {
			await build([{ caller: "user.**", target: "meter.v", effect: "deny" }]);
			await api.meter;
			await api.dial;
			Object.defineProperty(api.dial, "v", Object.getOwnPropertyDescriptor(api.meter, "v"));
			const reads = async () => [rd("dial", "v"), await api.other.call("rd", "dial", "v"), await api.user.call("rd", "dial", "v")];
			expect(await reads()).toEqual(["100", "100", "DENIED"]);
			await api.slothlet.context.scope({
				context: {},
				isolation: "full",
				fn: async () => {
					expect(await reads()).toEqual(["100", "100", "DENIED"]);
				}
			});
		});
	}
);
