/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/root-accessor-descriptor-refused.test.vitest.mjs
 *	@Date: 2026-12-23T11:40:00-08:00 (1798054800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:46:42-08:00 (1798825602)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The halves of an accessor the api root holds refuse a reader the read rule refuses, from its own
 * description as from a read, whatever the root's state, and name the same functions every time and for everyone
 * (#1921).
 *
 * @description
 * A module the rules refuse a read of `acc` was handed the accessor's real getter and setter through
 * `Object.getOwnPropertyDescriptor`, and calling them ran them; a direct read was refused. What the description
 * holds decides when its halves are called, by who calls it: the refused reader is refused, the allowed reader and
 * the host run the real getter with the receiver they call it on. An accessor the root holds fixed is described
 * with the halves its target holds, and each half is decided for the reader it is handed to: a getter that refuses
 * at its call to a reader the read refuses, and the setter by the write check the assignment runs — the description
 * of a member the invariants bind reports no other halves, so a refused half is stood in rather than dropped. A
 * write-only deny refuses the write, not the read or the listing, and a reader refused the read is left the member
 * out of the listings that read no value, while `JSON.stringify` still leaves it out and `Reflect.ownKeys` still
 * answers. A non-configurable accessor names the same halves on every description, before and after the root is
 * sealed. Fixture `api_test_1921_root_accessor`: `reader` is refused `acc`, `other` is allowed it, and each reports
 * what the read, the descriptions, the listings and the two halves did.
 *
 * @module tests/vitests/suites/permissions/root-accessor-descriptor-refused
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { resolve } from "node:path";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

const FIXTURE = resolve("api_tests/api_test_1921_root_accessor");
/** The fixture's api folder, the base the instances load. */
const BASE = resolve(FIXTURE, "api");

/** The rule that refuses `reader` the read of the accessor and everything about it. */
const denyAcc = [{ caller: "reader.**", target: "acc", effect: "deny" }];

/** The root states the accessor is held in: open, sealed, frozen, and non-configurable without sealing. */
const STATES = [
	["open", (api, descriptor) => Object.defineProperty(api, "acc", descriptor)],
	[
		"sealed",
		(api, descriptor) => {
			Object.defineProperty(api, "acc", descriptor);
			Object.seal(api);
		}
	],
	[
		"frozen",
		(api, descriptor) => {
			Object.defineProperty(api, "acc", descriptor);
			Object.freeze(api);
		}
	],
	// The non-configurable state's accessor is defined by `build` while the system is off — a definition that fixes
	// a root accessor non-configurable is refused while it is on (#1793) — and the rules are added once it is on.
	["non-configurable", null]
];

/** The run kinds a read can be made in: none, a full run, a partial run, and a run inside a run. */
const RUNS = [
	["outside a run", null],
	["in a full run", "full"],
	["in a partial run", "partial"],
	["in a run inside a run", "nested"]
];

/** The half shapes an accessor can hold, as the rows name them: both halves, a getter only, a setter only. */
const HALF_SHAPES = [
	["both halves", {}],
	["a getter only", { set: undefined }],
	["a setter only", { get: undefined }]
];

/** The half shapes with both enumerabilities, as the rows name them. */
const NC_MATRIX = HALF_SHAPES.flatMap(([label, shape]) => [
	[label + ", enumerable", true, shape],
	[label + ", non-enumerable", false, shape]
]);

/** A reader its rules allow the read of `acc` but refuse the write of. */
const writeDenied = [{ caller: "reader.**", target: "acc:write", effect: "deny" }];

/** A reader its rules refuse the read of `acc` but allow the write of. */
const readDenied = [{ caller: "reader.**", target: "acc:read", effect: "deny" }];

describe.each(getMatrixConfigs({}))("a root accessor's halves refuse the reader its read refuses — $name", ({ config }) => {
	const { mode, runtime } = config;
	let api;

	afterEach(async () => {
		if (api?.shutdown) await api.shutdown();
		api = null;
	});

	/**
	 * Build the instance, define `acc` in one of the root states, and probe it with one of the fixture's modules,
	 * outside or inside a run.
	 * @param {string} state - The root state to hold the accessor in.
	 * @param {boolean} enumerable - Whether the accessor is enumerable.
	 * @param {string} reader - The fixture module to probe with.
	 * @param {string|null} [runKind] - The run kind the probe runs in.
	 * @param {object} [options] - The accessor's halves to define, when the row defines its own.
	 * @returns {Promise<{read: string, get: string, set: string, half: object}>} What the read and the halves did,
	 *   and the getter the module's description held, for the identity rows.
	 */
	const build = async (state, enumerable, options = {}, rules = denyAcc) => {
		const getter =
			"get" in options
				? options.get
				: function () {
						return "G";
					};
		const setter =
			"set" in options
				? options.set
				: function (value) {
						this._v = value;
					};
		if (state === "non-configurable") {
			// The block is present at boot with the mode off, so the read gate is on at its documented default
			// (docs/PERMISSIONS.md, Read-Level Gating: on by default whenever a permissions block is configured); a boot
			// with no section at all leaves it off, and mode("on") does not switch it. Without it the getter half could
			// not be decided for a reader the read refuses, which these rows hold it to.
			api = await slothlet({ base: BASE, mode, runtime, silent: true, api: { mutations: { freeze: true } }, permissions: { mode: "off" } });
			await api.reader;
			await api.other;
			Object.defineProperty(api, "acc", { get: getter, set: setter, configurable: false, enumerable });
			api.slothlet.permissions.control.mode("on");
			for (const rule of rules) api.slothlet.permissions.rules.add(rule);
			return;
		}
		api = await slothlet({
			base: BASE,
			mode,
			runtime,
			silent: true,
			api: { mutations: { freeze: true } },
			permissions: { mode: "on", policy: "allow", rules }
		});
		await api.reader;
		await api.other;
		STATES.find(([name]) => name === state)[1](api, { get: getter, set: setter, configurable: true, enumerable });
	};

	/** The wrapper that makes a probe run outside a run, in a full or partial one, or in a run inside a run. */
	const makeRun = (runKind) => (fn) =>
		runKind === null
			? fn()
			: runKind === "nested"
				? api.slothlet.context.scope({
						context: {},
						isolation: "full",
						fn: () => api.slothlet.context.scope({ context: {}, isolation: "full", fn })
					})
				: api.slothlet.context.scope({ context: {}, isolation: runKind, fn });

	const probe = async (state, enumerable, reader, runKind = null, options = {}, rules = denyAcc) => {
		await build(state, enumerable, options, rules);
		const run = makeRun(runKind);
		const walked = await run(() => api[reader].probe());
		const half = await run(() => api[reader].descriptorHalf());
		return { ...walked, half };
	};

	/**
	 * Build the instance and describe the accessor from the module and through the plural form, whole, so a row can
	 * assert what the state answers: the lookup, the fields, and what calling the halves did.
	 */
	const probeDescriptor = async (state, enumerable, reader, runKind = null, options = {}, rules = denyAcc) => {
		await build(state, enumerable, options, rules);
		const run = makeRun(runKind);
		const whole = await run(() => api[reader].probeWhole());
		const descriptors = await run(() => api[reader].probeDescriptors());
		return { whole, descriptors };
	};

	/** Build the instance and list the accessor the ways a listing lists it, from the module. */
	const probeListings = async (state, enumerable, reader, runKind = null, options = {}, rules = denyAcc) => {
		await build(state, enumerable, options, rules);
		const run = makeRun(runKind);
		return run(() => api[reader].probeList());
	};

	it.each(STATES)("in a %s root, the refused module's read is refused and its description refuses it as the state asks", async (state) => {
		const { whole } = await probeDescriptor(state, true, "reader");
		// The description is given in every state, and the getter it holds refuses at its call (#1921). The setter
		// is decided by the write it stands for: an open root's configurable accessor drops the half a reader the
		// write check refuses is handed none of, and one the invariants bind stands it in, refusing at its call.
		expect(whole.read).toBe("PERMISSION_DENIED");
		expect(whole.lookup).toBe("ok");
		expect(whole.getCall).toBe("PERMISSION_DENIED");
		if (state === "open") expect(whole.set).toBe("none");
		else expect(whole.setCall).toBe("PERMISSION_DENIED");
	});

	it.each(STATES)(
		"in a %s root, the refused module's non-enumerable accessor's description refuses it as the state asks",
		async (state) => {
			const { whole } = await probeDescriptor(state, false, "reader");
			expect(whole.read).toBe("PERMISSION_DENIED");
			expect(whole.lookup).toBe("ok");
			expect(whole.getCall).toBe("PERMISSION_DENIED");
			if (state === "open") expect(whole.set).toBe("none");
			else expect(whole.setCall).toBe("PERMISSION_DENIED");
		}
	);

	it.each(STATES)("in a %s root, the allowed module reads it and runs the halves its description holds", async (state) => {
		const { whole } = await probeDescriptor(state, true, "other");
		expect(whole.read).toBe("ok");
		expect(whole.lookup).toBe("ok");
		expect(whole.get).toBe("function");
		expect(whole.getCall).toBe("ran:G");
		expect(whole.set).toBe("function");
		// What the setter's write does is plain JS: it lands while the root is open or the accessor alone is fixed,
		// and throws on a sealed or frozen root, as the host's own call does (see the host's row below).
		if (state === "sealed" || state === "frozen") expect(whole.setCall).toBe("threw");
		else expect(whole.setCall).toBe("ran");
	});

	it.each(STATES)("in a %s root, the host reads it and runs the halves its own description holds", async (state) => {
		await probe(state, true, "other");
		const descriptor = Object.getOwnPropertyDescriptor(api, "acc");
		expect(typeof descriptor?.get).toBe("function");
		expect(descriptor.get.call(api)).toBe("G");
	});

	it.each(RUNS)("%s, in a sealed root, the refused module's halves refuse and the allowed module's run", async (runLabel, runKind) => {
		const refused = await probe("sealed", true, "reader", runKind);
		expect(refused.get).toBe("PERMISSION_DENIED");
		expect(refused.set).toBe("PERMISSION_DENIED");
		const allowed = await probe("sealed", true, "other", runKind);
		expect(allowed.get).toBe("ran:G");
	});

	it.each(RUNS)(
		"%s, with the accessor non-configurable, the refused module's halves refuse and the allowed module's run",
		async (runLabel, runKind) => {
			const refused = await probeDescriptor("non-configurable", true, "reader", runKind);
			expect(refused.whole.lookup).toBe("ok");
			expect(refused.whole.getCall).toBe("PERMISSION_DENIED");
			expect(refused.whole.setCall).toBe("PERMISSION_DENIED");
			const allowed = await probeDescriptor("non-configurable", true, "other", runKind);
			expect(allowed.whole.lookup).toBe("ok");
			expect(allowed.whole.getCall).toBe("ran:G");
		}
	);

	it.each(STATES)("in a %s root, a getter-only accessor's half refuses the refused module and the allowed module's runs", async (state) => {
		const refused = await probeDescriptor(state, true, "reader", null, { set: undefined });
		expect(refused.whole.lookup).toBe("ok");
		expect(refused.whole.getCall).toBe("PERMISSION_DENIED");
		const allowed = await probeDescriptor(state, true, "other", null, { set: undefined });
		expect(allowed.whole.lookup).toBe("ok");
		expect(allowed.whole.getCall).toBe("ran:G");
	});

	it.each(STATES)("in a %s root, a setter-only accessor's half refuses the refused module", async (state) => {
		const refused = await probeDescriptor(state, true, "reader", null, { get: undefined });
		expect(refused.whole.lookup).toBe("ok");
		// The half for the write is dropped where the description may, and stood in where the invariants bind it,
		// refusing at its call either way (#1921).
		if (state === "open") expect(refused.whole.set).toBe("none");
		else expect(refused.whole.setCall).toBe("PERMISSION_DENIED");
	});

	it.each(STATES)(
		"in a %s root, the refused module's descriptor of the accessor read through Object.getOwnPropertyDescriptors answers as the state asks",
		async (state) => {
			if (state === "open") {
				// A member the reader may not read is left out of the descriptor lookup (docs/PERMISSIONS.md).
				const { descriptors } = await probeDescriptor(state, true, "reader");
				expect(descriptors.lookup).toBe("ok");
				expect(descriptors.described).toBe(false);
			} else {
				const walked = await probe(state, true, "reader");
				expect(walked.get).toBe("PERMISSION_DENIED");
				expect(walked.set).toBe("PERMISSION_DENIED");
			}
		}
	);

	it.each(STATES)("in a %s root, the host's call of a half runs the real halves, the setter landing as plain JS has it", async (state) => {
		let setterSaw = null;
		let setterThis = null;
		const set = function (value) {
			setterSaw = value;
			setterThis = this;
			this._v = value;
		};
		// The row is the host's: no module describes or reads the accessor, so what a refused reader is answered
		// never reaches it (#1921).
		await build(state, true, {
			get: function () {
				return "G";
			},
			set
		});
		const descriptor = Object.getOwnPropertyDescriptor(api, "acc");
		expect(descriptor.get.call(api)).toBe("G");
		// What the setter's write does is plain JS: the same call on a plain-object twin held the same way answers
		// it — the write lands while the root is open or the accessor alone is fixed, and throws on a sealed or
		// frozen root. Either way the setter ran, with the root as this, and wrote outside the root too.
		const twin = {};
		Object.defineProperty(twin, "acc", { get: descriptor.get, set, configurable: true, enumerable: true });
		if (state === "sealed") Object.seal(twin);
		if (state === "frozen") Object.freeze(twin);
		if (state === "non-configurable")
			Object.defineProperty(twin, "acc", { get: descriptor.get, set, configurable: false, enumerable: true });
		let twinAnswer;
		try {
			twin.acc = 5;
			twinAnswer = "landed";
		} catch {
			twinAnswer = "threw";
		}
		let rootAnswer;
		try {
			descriptor.set.call(api, 5);
			rootAnswer = "landed";
		} catch {
			rootAnswer = "threw";
		}
		expect(rootAnswer).toBe(twinAnswer);
		expect(setterSaw).toBe(5);
		expect(setterThis).toBe(api);
	});

	it("a non-configurable accessor names the same getter on every description, the module's and the host's", async () => {
		const walked = await probe("non-configurable", true, "other");
		// The module's description names the same half on every read, and the host's description names the one the
		// module was given: one function for everyone, as the language requires of a non-configurable accessor.
		expect(walked.half.sameAsBefore).toBe(true);
		expect(walked.half.moduleHalf).toBeTypeOf("function");
		expect(Object.getOwnPropertyDescriptor(api, "acc").get).toBe(walked.half.moduleHalf);
	});

	it("a non-configurable accessor names the same getter before and after the root is sealed", async () => {
		api = await slothlet({
			base: BASE,
			mode,
			runtime,
			silent: true,
			api: { mutations: { freeze: true } },
			permissions: { mode: "on", policy: "allow", rules: denyAcc }
		});
		await api.reader;
		Object.defineProperty(api, "acc", {
			get: function () {
				return "G";
			},
			set: function (value) {
				this._v = value;
			},
			configurable: true,
			enumerable: true
		});
		const before = await api.reader.descriptorHalf();
		Object.seal(api);
		const after = await api.reader.descriptorHalf();
		expect(after.moduleHalf).toBeTypeOf("function");
		expect(after.moduleHalf).toBe(before.moduleHalf);
	});

	it.each(NC_MATRIX)(
		"with the accessor non-configurable, %s, the refused reader is answered halves that refuse at their call and the allowed reader and the host are answered the real halves",
		async (label, enumerable, shape) => {
			let getterRan = null;
			let setterRan = null;
			const halves = {
				get:
					"get" in shape
						? shape.get
						: function () {
								getterRan = true;
								return "G";
							},
				set:
					"set" in shape
						? shape.set
						: function (value) {
								setterRan = value;
							}
			};
			// The lookup is answered, and each half it holds refuses at its call: neither half ran (#1921).
			const refused = await probeDescriptor("non-configurable", enumerable, "reader", null, halves);
			expect(refused.whole.lookup).toBe("ok");
			if (typeof halves.get === "function") {
				expect(refused.whole.get).toBe("function");
				expect(refused.whole.getCall).toBe("PERMISSION_DENIED");
			}
			if (typeof halves.set === "function") {
				expect(refused.whole.set).toBe("function");
				expect(refused.whole.setCall).toBe("PERMISSION_DENIED");
			}
			expect(getterRan).toBeNull();
			expect(setterRan).toBeNull();
			// The allowed reader is answered the real halves, as plain JS has it, and they ran.
			const allowed = await probeDescriptor("non-configurable", enumerable, "other", null, halves);
			expect(allowed.whole.lookup).toBe("ok");
			expect(allowed.whole.read).toBe("ok");
			if (typeof halves.get === "function") {
				expect(allowed.whole.get).toBe("function");
				expect(allowed.whole.getCall).toBe("ran:G");
				expect(getterRan).toBe(true);
			}
			if (typeof halves.set === "function") {
				expect(allowed.whole.set).toBe("function");
				expect(allowed.whole.setCall).toBe("ran");
				expect(setterRan).toBe(5);
			}
			// The host is answered the same halves, as plain JS has it.
			const descriptor = Object.getOwnPropertyDescriptor(api, "acc");
			if (typeof descriptor.get === "function") expect(descriptor.get.call(api)).toBe("G");
			if (typeof descriptor.set === "function") descriptor.set.call(api, 5);
		}
	);

	it("with the accessor non-configurable, the refused reader's keys list the member, its spread is refused, Reflect.ownKeys answers, and JSON.stringify leaves it out", async () => {
		const list = await probeListings("non-configurable", true, "reader");
		// A member the target holds non-configurable is listed whatever the reader may read (a listing's own
		// invariant arm), so Object.keys answers and names it; the lookups it needs no value for answer too.
		// A spread reads the value, so it is refused.
		expect(list.keys.startsWith("ok:")).toBe(true);
		expect(list.keys.includes("acc")).toBe(true);
		expect(list.spread).toBe("PERMISSION_DENIED");
		expect(list.ownKeys.startsWith("ok:")).toBe(true);
		// JSON.stringify(self) never throws for a member the reader did not name; the member is left out
		// (docs/PERMISSIONS.md).
		expect(list.stringify.startsWith("ok:")).toBe(true);
		expect(list.stringify.includes('"acc"')).toBe(false);
	});

	it("with the accessor non-configurable, the allowed reader's listings list the member, as plain JS lists it", async () => {
		const list = await probeListings("non-configurable", true, "other");
		expect(list.keys.startsWith("ok:")).toBe(true);
		expect(list.keys.includes("acc")).toBe(true);
		expect(list.stringify.startsWith("ok:")).toBe(true);
		expect(list.stringify.includes('"acc"')).toBe(true);
	});

	it.each(HALF_SHAPES)(
		"with the accessor non-configurable, a reader allowed the read but refused the write is answered %s as its rules allow",
		async (label, shape) => {
			let setterRan = null;
			const halves = {
				get:
					"get" in shape
						? shape.get
						: function () {
								return "G";
							},
				set:
					"set" in shape
						? shape.set
						: function (value) {
								setterRan = value;
							}
			};
			const { whole } = await probeDescriptor("non-configurable", true, "reader", null, halves, writeDenied);
			// The lookup is answered in every shape: a half for the refused operation is stood in, and refuses at
			// its call (#1921); a getter-only accessor holds none, and the getter runs for the reader its read rules
			// allow.
			expect(whole.lookup).toBe("ok");
			if (typeof halves.set === "function") {
				expect(whole.set).toBe("function");
				expect(whole.setCall).toBe("PERMISSION_DENIED");
				expect(setterRan).toBeNull();
			} else {
				expect(whole.getCall).toBe("ran:G");
			}
		}
	);

	it.each(HALF_SHAPES)(
		"with the accessor non-configurable, a reader refused the read but allowed the write is answered %s with halves that refuse at their call",
		async (label, shape) => {
			const halves = {
				get:
					"get" in shape
						? shape.get
						: function () {
								return "G";
							},
				set:
					"set" in shape
						? shape.set
						: function (value) {
								this._v = value;
							}
			};
			const { whole } = await probeDescriptor("non-configurable", true, "reader", null, halves, readDenied);
			// A write needs the read (see ApiManager#assertWriteAccess), so a reader refused the read is refused both
			// halves; the description is still given, and each half it holds refuses at its call (#1921).
			expect(whole.lookup).toBe("ok");
			if (typeof halves.get === "function") expect(whole.getCall).toBe("PERMISSION_DENIED");
			if (typeof halves.set === "function") expect(whole.setCall).toBe("PERMISSION_DENIED");
		}
	);

	it("on a sealed root, a reader allowed the read but refused the write is answered the wrapped halves, the set one refusing", async () => {
		let setterRan = null;
		const { whole } = await probeDescriptor(
			"sealed",
			true,
			"reader",
			null,
			{
				get: function () {
					return "G";
				},
				set: function (value) {
					setterRan = value;
				}
			},
			writeDenied
		);
		expect(whole.lookup).toBe("ok");
		expect(whole.getCall).toBe("ran:G");
		expect(whole.setCall).toBe("PERMISSION_DENIED");
		expect(setterRan).toBeNull();
	});

	it("redefining the descriptor the sealed root reports stays a no-op, as in plain JS", async () => {
		api = await slothlet({
			base: BASE,
			mode,
			runtime,
			silent: true,
			api: { mutations: { freeze: true } },
			permissions: { mode: "on", policy: "allow", rules: denyAcc }
		});
		await api.reader;
		Object.defineProperty(api, "acc", {
			get: function () {
				return "G";
			},
			set: function (value) {
				this._v = value;
			},
			configurable: true,
			enumerable: true
		});
		Object.seal(api);
		const descriptor = Object.getOwnPropertyDescriptor(api, "acc");
		expect(() => Object.defineProperty(api, "acc", descriptor)).not.toThrow();
		expect(api.acc).toBe("G");
	});
});
