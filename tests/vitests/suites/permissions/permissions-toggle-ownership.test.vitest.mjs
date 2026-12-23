/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-toggle-ownership.test.vitest.mjs
 *	@Date: 2026-10-26T06:10:18-07:00 (1793020218)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-28T04:32:43-08:00 (1795869163)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The permission system's three modes, and what a module does while it is off (#625).
 *
 * `mode: "on"` applies every rule. `mode: "off"` (no `permissions` config, `enabled: false`, or `control.mode("off")`)
 * refuses no write on ownership or by a `:write` rule, but the built-in write rules still keep module code off the
 * framework's own namespace, root functions, and keys on api nodes, wherever the module reached them. `mode:
 * "disabled"` checks nothing; `slothlet`, `shutdown` and `destroy` stay reserved names on `self` even then.
 *
 * Ownership is recorded in every mode: a member a module places through the api a framework payload hands it is that
 * module's, so once the host enables the system it is held to the module's ownership, not run with the host's. A view
 * a module read while the system was off is the view it reads after, and holds a change made with no standing once the
 * system is on.
 *
 * Fixture: `api_tests/api_test_self_write_reach` — `base/`, `victim/`, `guest/`.
 */
import { describe, it, expect, afterEach } from "vitest";
import slothletInstance from "@cldmv/slothlet";

/**
 * Create an instance with `permissions.provenance` pinned off (#597, #682). These cases run this file's own code
 * inside module calls; under vitest vite transforms it, so it cannot be verified as the host's own source and
 * provenance would refuse it. Host code inside module calls with provenance on is covered under Node's own loader by
 * provenance-host-code.
 * @param {object} config - The instance's configuration.
 * @returns {Promise<object>} The api.
 */
const slothlet = (config) =>
	slothletInstance(config?.permissions ? { ...config, permissions: { caller: { provenance: false }, ...config.permissions } } : config);
import {
	TEST_DIRS,
	withSuppressedSlothletErrorOutput,
	withSuppressedSlothletErrorOutputSync,
	apiPart
} from "../../setup/vitest-helper.mjs";

const FIXTURE = TEST_DIRS.API_TEST_SELF_WRITE_REACH;
const PROBE = "slothlet.test.i625.toggle";

const CONFIGS = [
	{ mode: "eager", runtime: "async" },
	{ mode: "lazy", runtime: "async" },
	{ mode: "eager", runtime: "live" },
	{ mode: "lazy", runtime: "live" }
];

/**
 * Run `change`, reporting `"done"` or the error code it was refused with.
 * @param {function(): *} change - The change.
 * @returns {string} The outcome.
 */
const outcome = (change) => {
	try {
		change();
		return "done";
	} catch (error) {
		return error?.code ?? String(error);
	}
};

describe.each(CONFIGS)("ownership across a permission toggle (#625) — $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		delete globalThis[Symbol.for(PROBE)];
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	/**
	 * Load the base module and mount `victim` and `guest`.
	 * @param {object} [options] - Further slothlet options.
	 * @returns {Promise<object>} The composed api.
	 */
	async function load(options = {}) {
		api = await slothlet({ base: apiPart(FIXTURE), mode, runtime, silent: true, diagnostics: true, ...options });
		await api.slothlet.api.add("victim", apiPart(FIXTURE, "victim"), { id: "victim" });
		for (const name of ["guest", "other"]) await api.slothlet.api.add(name, apiPart(FIXTURE, "guest"), { id: name });
		return api;
	}

	it("records a member a module places through self as the module's, and holds it once enabled", async () => {
		await load({ permissions: { mode: false } });
		globalThis[Symbol.for(PROBE)] = (self) => {
			/**
			 * Write into the victim's subtree.
			 * @returns {string} The outcome.
			 */
			const writeVictim = () =>
				outcome(() => {
					self.victim.v.flag = "planted";
				});
			self.plantedTop = writeVictim;
		};
		await api.guest.x.runWithSelf(PROBE);
		api.slothlet.permissions.control.mode("on");
		const report = await withSuppressedSlothletErrorOutput(async () => ({
			top: await api.plantedTop()
		}));
		expect(report).toEqual({ top: "LOOSE_SET_NOT_OWNED" });
		expect(api.victim.v.flag).toBeUndefined();
	});

	// Known to fail (#2281): the function runs as the host, and the write lands.
	it.fails("records a member a module places through the api the host hands it as the module's, and holds it once enabled", async () => {
		await load({ permissions: { mode: false } });
		await api.guest.x.plantThrough(api);
		api.slothlet.permissions.control.mode("on");
		expect(await withSuppressedSlothletErrorOutput(async () => api.plantedRoot())).toBe("LOOSE_SET_NOT_OWNED");
		expect(api.victim.v.flag).toBeUndefined();
	});

	it.each([
		["captured references off", false],
		["captured references on", true]
	])("holds a later change through a view a module read while the system was off, once it is on (%s)", async (_label, capture) => {
		await load({ permissions: { caller: { capture } } });
		api.slothlet.permissions.control.mode("off");
		await api.guest.x.keepVictimFrozenMembers();
		api.slothlet.permissions.control.mode("on");
		const later = await api.guest.x.keepVictimFrozenMembers();
		const report = withSuppressedSlothletErrorOutputSync(() => later());
		// The closure the module handed back runs as that module (#597), held to its ownership.
		expect(report).toEqual(Object.fromEntries(Object.keys(report).map((key) => [key, "LOOSE_SET_NOT_OWNED"])));
		expect(api.victim.v.shelf[0].planted).toBeUndefined();
	});

	// Known to fail (#2280): the write lands.
	(runtime === "live" ? it.fails : it.skip)(
		"refuses a change through the api the host hands a module from code it cannot attribute, with the system off",
		async () => {
			await load({ permissions: { mode: false } });
			await api.slothlet.api.add("twin", apiPart(FIXTURE, "twin"), { id: "twin" });
			/**
			 * A promise and the function that resolves it.
			 * @returns {[Promise<void>, function(): void]} The gate and its release.
			 */
			const gate = () => {
				let release;
				const promise = new Promise((resolve) => (release = resolve));
				return [promise, release];
			};
			const turn = () => new Promise((resolve) => setTimeout(resolve, 0));
			const [plantGate, releasePlant] = gate();
			const [peerGate, releasePeer] = gate();
			// twin.plant resumes in resume.mjs, which twin.peer imports too, while both are suspended.
			const planting = api.twin.plant(plantGate, api);
			await turn();
			const waiting = api.twin.peer.wait(peerGate);
			await turn();
			releasePlant();
			const outcome = await withSuppressedSlothletErrorOutput(() => planting);
			releasePeer();
			expect(await waiting).toBe("waited");
			expect(outcome).toBe("LOOSE_SET_UNATTRIBUTED");
			expect(api.plantedTwin).toBeUndefined();
		}
	);

	describe.each([
		["no permissions config", {}, "off"],
		["mode: off", { permissions: { mode: "off" } }, "off"],
		["enabled: false", { permissions: { mode: false } }, "off"],
		["the system on", { permissions: { policy: "allow" } }, "on"],
		["mode: disabled", { permissions: { mode: "disabled" } }, "disabled"]
	])("with %s", (_label, options, systemMode) => {
		// The namespace refuses every change to it, in every mode (#2034).
		const framework = "SLOTHLET_NAMESPACE_READ_ONLY";

		it("reports its mode", async () => {
			await load(options);
			expect(api.slothlet.permissions.control.mode()).toBe(systemMode);
		});

		it("keeps a module off the permission system's namespace", async () => {
			await load(options);
			globalThis[Symbol.for(PROBE)] = (self) => ({
				addRule: outcome(() => {
					self.slothlet.permissions.rules.add = () => "swallowed";
				}),
				control: outcome(() => {
					self.slothlet.permissions.control = { enable() {}, disable() {} };
				}),
				defined: outcome(() =>
					Object.defineProperty(self.slothlet.permissions.rules, "remove", { value: () => "gone", configurable: true })
				),
				removed: outcome(() => {
					if (!delete self.slothlet.permissions.rules.remove) throw new Error("NOT_DELETED");
				}),
				namespace: outcome(() => {
					self.slothlet.permissions = {};
				})
			});
			const report = await withSuppressedSlothletErrorOutput(() => api.guest.x.runWithSelf(PROBE));
			expect(report).toEqual(Object.fromEntries(Object.keys(report).map((key) => [key, framework])));
			if (framework !== "done") {
				expect(typeof api.slothlet.permissions.rules.add({ caller: "guest.**", target: "victim.**", effect: "deny" })).toBe("string");
			}
		});

		it("keeps a module off the rest of the framework namespace", async () => {
			await load(options);
			globalThis[Symbol.for(PROBE)] = (self) => ({
				member: outcome(() => {
					self.slothlet.metadata.planted = 1;
				}),
				placed: outcome(() => {
					self.slothlet.leak = function leak() {
						return this;
					};
				}),
				prototype: outcome(() => Object.setPrototypeOf(self.slothlet.context, {})),
				closed: outcome(() => Object.preventExtensions(self.slothlet.metadata))
			});
			const report = await withSuppressedSlothletErrorOutput(() => api.guest.x.runWithSelf(PROBE));
			expect(report).toEqual(Object.fromEntries(Object.keys(report).map((key) => [key, framework])));
			expect(api.slothlet.metadata.planted).toBe(framework === "done" ? 1 : undefined);
		});

		it("keeps the namespace a module stored on its own node from another module, as reached directly", async () => {
			await load(options);
			globalThis[Symbol.for(PROBE)] = (self) =>
				outcome(() => {
					self.guest.x.ns = self.slothlet;
				});
			expect(await api.guest.x.runWithSelf(PROBE)).toBe("done");
			globalThis[Symbol.for(PROBE)] = (self) => {
				// Read from the other module's node: allowed only where that module's node may be read and written.
				const ns = self.guest.x.ns;
				return {
					addRule: outcome(() => {
						ns.permissions.rules.add = () => "swallowed";
					}),
					member: outcome(() => {
						ns.metadata.stored = 1;
					})
				};
			};
			const report = await withSuppressedSlothletErrorOutput(() => api.other.x.runWithSelf(PROBE));
			expect(report).toEqual({ addRule: framework, member: framework });
			if (framework !== "done") {
				expect(typeof api.slothlet.permissions.rules.add({ caller: "a.**", target: "b.**", effect: "deny" })).toBe("string");
			}
		});

		it("keeps the framework's keys on a node from a module's view of it kept and used later, unless disabled", async () => {
			await load(options);
			globalThis[Symbol.for(PROBE)] = (self) => {
				const v = self.victim.v;
				return () => outcome(() => Object.defineProperty(v, "____filePath", { value: "/elsewhere", configurable: true }));
			};
			const later = await api.guest.x.runWithSelf(PROBE);
			// The closure runs as the module that made it (#597), so the built-in rule refuses it in both modes that keep it.
			const expected = { on: "PERMISSION_DENIED", off: "PERMISSION_DENIED", disabled: "done" }[systemMode];
			expect(withSuppressedSlothletErrorOutputSync(() => later())).toBe(expected);
		});

		it("lands a module's write into another module's subtree unless the system is on", async () => {
			await load(options);
			globalThis[Symbol.for(PROBE)] = (self) => {
				const v = self.victim.v;
				return {
					assign: outcome(() => {
						v.landed = 1;
					}),
					define: outcome(() => Object.defineProperty(v, "defined", { value: 2, configurable: true, writable: true, enumerable: true })),
					frozenElement: outcome(() => {
						v.shelf[0].landed = 3;
					}),
					frozenInner: outcome(() => {
						v.sealedBox.inner.landed = 4;
					}),
					frozenDeep: outcome(() => {
						v.deepShelf[0].inner.landed = 5;
					})
				};
			};
			const report = await withSuppressedSlothletErrorOutput(() => api.guest.x.runWithSelf(PROBE));
			const on = systemMode === "on";
			expect(report).toEqual(Object.fromEntries(Object.keys(report).map((key) => [key, on ? "LOOSE_SET_NOT_OWNED" : "done"])));
			const v = api.victim.v;
			expect([v.landed, v.defined, v.shelf[0].landed, v.sealedBox.inner.landed, v.deepShelf[0].inner.landed]).toEqual(
				on ? [undefined, undefined, undefined, undefined, undefined] : [1, 2, 3, 4, 5]
			);
		});

		it("refuses defining, deleting, or assigning the framework's reserved names through self and the api the host hands over", async () => {
			await load(options);
			const root = api;
			globalThis[Symbol.for(PROBE)] = (self) => {
				const report = {};
				for (const name of ["slothlet", "shutdown", "destroy"]) {
					report[`${name}Assign`] = outcome(() => {
						self[name] = () => "planted";
					});
					report[`${name}Define`] = outcome(() => Object.defineProperty(self, name, { value: () => "planted", configurable: true }));
					report[`${name}Delete`] = outcome(() => {
						delete self[name];
					});
					report[`${name}RootDefine`] = outcome(() => Object.defineProperty(root, name, { value: () => "planted", configurable: true }));
					report[`${name}RootDelete`] = outcome(() => {
						delete root[name];
					});
				}
				return report;
			};
			const report = await withSuppressedSlothletErrorOutput(() => api.guest.x.runWithSelf(PROBE));
			// The namespace refuses every change to it, in every mode; for shutdown and destroy the built-in write rules refuse a module first, and disabled, the reserved name does.
			const code = systemMode === "disabled" ? "API_PATH_INVALID" : "PERMISSION_DENIED";
			expect(report).toEqual(
				Object.fromEntries(Object.keys(report).map((key) => [key, key.startsWith("slothlet") ? "SLOTHLET_NAMESPACE_READ_ONLY" : code]))
			);
			expect(typeof api.shutdown).toBe("function");
			expect(typeof api.destroy).toBe("function");
			expect(typeof api.slothlet.permissions.rules.add).toBe("function");
		});

		it("keeps the framework namespace inside an isolated scope a module opens", async () => {
			await load(options);
			const hostRule = api.slothlet.permissions.rules.add({ caller: "guest.**", target: "guest.**:write", effect: "deny" });
			globalThis[Symbol.for(PROBE)] = (self) =>
				self.slothlet.context.scope({
					context: {},
					isolation: "full",
					fn: () => ({
						report: {
							addRule: outcome(() => {
								self.slothlet.permissions.rules.add = () => "swallowed";
							}),
							member: outcome(() => {
								self.slothlet.metadata.inScope = 1;
							}),
							slothlet: outcome(() => {
								self.slothlet = { fake: 1 };
							}),
							shutdown: outcome(() => {
								self.shutdown = 1;
							})
						},
						viewed: self.slothlet.permissions.rules.remove !== api.slothlet.permissions.rules.remove,
						removeRule: self.slothlet.permissions.rules.remove
					})
				});
			const { report, viewed, removeRule } = await withSuppressedSlothletErrorOutput(() => api.guest.x.runWithSelf(PROBE));
			expect(report).toEqual({
				addRule: "SLOTHLET_NAMESPACE_READ_ONLY",
				member: "SLOTHLET_NAMESPACE_READ_ONLY",
				slothlet: "SLOTHLET_NAMESPACE_READ_ONLY",
				shutdown: systemMode === "disabled" ? "API_PATH_INVALID" : "PERMISSION_DENIED"
			});
			expect(viewed).toBe(true);
			// Kept from the scope and called later, outside any call, it still runs as the module: no host rule goes.
			expect(withSuppressedSlothletErrorOutputSync(() => outcome(() => removeRule(hostRule)))).toBe("PERMISSION_RULE_INVALID");
			expect(api.slothlet.permissions.rules.remove(hostRule)).toBe(true);
		});

		it.runIf(systemMode !== "on")("keeps a module's writes inside an isolated scope in the scope, through a descriptor too", async () => {
			await load(options);
			globalThis[Symbol.for(PROBE)] = (self) =>
				self.slothlet.context.scope({
					context: {},
					isolation: "full",
					fn: () => ({
						read: outcome(() => {
							self.victim.v.inScope = 1;
						}),
						descriptor: outcome(() => {
							Object.getOwnPropertyDescriptor(self, "victim").value.v.viaDescriptor = 1;
						}),
						seen: [self.victim.v.inScope, self.victim.v.viaDescriptor],
						close: outcome(() => Object.preventExtensions(self.guest)),
						afterClose: typeof self.slothlet.permissions
					})
				});
			const report = await withSuppressedSlothletErrorOutput(() => api.guest.x.runWithSelf(PROBE));
			expect(report.read).toBe("done");
			expect(report.descriptor).toBe("done");
			expect(report.seen).toEqual([1, 1]);
			// Closing works as in plain JS: it closes only the scope's view, never the instance's node.
			expect(report.close).toBe("done");
			expect(report.afterClose).toBe("object");
			expect([api.victim.v.inScope, api.victim.v.viaDescriptor]).toEqual([undefined, undefined]);
			expect(Object.isExtensible(api.guest)).toBe(true);
		});
	});

	it.each([
		["on, from disabled", { permissions: { mode: "disabled" } }, "on", "on"],
		["off, from on", { permissions: {} }, "off", "off"],
		["on, from off", { permissions: { mode: "off" } }, "on", "on"]
	])("keeps the mode the host moved the system to across a reload (%s)", async (_label, options, move, expected) => {
		await load(options);
		api.slothlet.permissions.control.mode(move);
		await api.slothlet.reload();
		expect(api.slothlet.permissions.control.mode()).toBe(expected);
	});

	it("refuses an unknown mode in the config", async () => {
		await expect(slothlet({ base: apiPart(FIXTURE), mode, runtime, silent: true, permissions: { mode: "partial" } })).rejects.toMatchObject(
			{
				code: "INVALID_CONFIG"
			}
		);
	});

	it("turns a disabled system on and off from the host, the namespace kept from module code", async () => {
		await load({ permissions: { mode: "disabled" } });
		api.slothlet.permissions.control.mode("on");
		expect(api.slothlet.permissions.control.mode()).toBe("on");
		api.slothlet.permissions.control.mode("off");
		expect(api.slothlet.permissions.control.mode()).toBe("off");
		globalThis[Symbol.for(PROBE)] = (self) =>
			outcome(() => {
				self.slothlet.metadata.planted = 1;
			});
		expect(await withSuppressedSlothletErrorOutput(() => api.guest.x.runWithSelf(PROBE))).toBe("SLOTHLET_NAMESPACE_READ_ONLY");
	});
});
