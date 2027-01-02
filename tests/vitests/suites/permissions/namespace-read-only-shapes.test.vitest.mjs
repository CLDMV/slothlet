/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/namespace-read-only-shapes.test.vitest.mjs
 *	@Date: 2026-12-22T00:00:00-08:00 (1797926400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T00:00:00-08:00 (1797926400)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The read-only namespace (#2034) answers as plain JS for what it hands out, and refuses a setter call.
 *
 * @description
 * The host's objects reach every reader through `slothlet.diag.reference`, behind the namespace's route proxies. Each
 * row reads them from the host and from a module, and compares with the same steps on the plain objects:
 * - `new` through a class or a constructor function: the instance is `instanceof` it, inherits the prototype it hands
 *   out, takes its own writes and shadows a method on itself;
 * - a class's `prototype` is described read-only and a function's writable; extending a generator function throws a
 *   TypeError; a frozen array's `length` is described read-only;
 * - an inheritor of `slothlet.env` is refused a variable it holds (read-only) and takes a name it doesn't hold.
 * A setter is the assignment: every way of calling it from a description is refused with `SLOTHLET_NAMESPACE_READ_ONLY`,
 * as the assignment is, and the host's setter never runs; the getter stays readable. A root `api.add` whose folder holds
 * a `slothlet` folder is refused with the same error and places nothing. A rule added while a module lists the namespace
 * is answered at once. Every permissions mode, eager and lazy, async and live.
 *
 * The host's class instances, custom prototypes, getters that return objects and accessors on prototypes (Rework 4):
 * - a getter taken from a description hands out what a read hands out, so a write through it is refused;
 * - every prototype a host instance or class hands out is behind the namespace (a change through it is refused), the
 *   same object a class's `prototype` hands out, so `instanceof` and prototype identity answer as plain JS; the
 *   language's own prototypes are handed out as they are;
 * - an accessor of a host class's prototype runs for the reader's own objects (an instance, a subclass's instance, an
 *   `Object.create` of the prototype) as plain JS runs it;
 * - what a host function or constructor returns is handed out as it returns it, and a method that changes its own
 *   object is refused through the namespace;
 * - a function's `prototype` and an array's `length` the host freezes after they were read are described read-only.
 *
 * @module tests/vitests/suites/permissions/namespace-read-only-shapes
 */

import { describe, it, expect, afterEach } from "vitest";
import path from "node:path";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";
import {
	constructs,
	forms,
	setterCalls,
	inheritsEnv,
	getterWrites,
	prototypeWrites,
	hierarchy,
	ownObjects,
	returnsAndMethods,
	frozenLater
} from "../../../../api_tests/api_test_namespace_read_only_shapes/lib/shapes.mjs";

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../api_tests/api_test_namespace_read_only_shapes");

const MODES = ["on", "off", "disabled"];

const REFUSED = { threw: "SLOTHLET_NAMESPACE_READ_ONLY" };

/**
 * The host's reference: a class, a constructor function, generator functions, a frozen array and an accessor, with
 * the value its setter last took.
 * @returns {{ reference: object, level: function(): number }} The reference, and a reader of the setter's value.
 */
const makeReference = () => {
	let level = 1;
	class Foo {
		constructor() {
			this.own = 1;
		}
		m() {
			return 2;
		}
	}
	function Bar() {
		this.own = 1;
	}
	Bar.prototype.m = function () {
		return 2;
	};
	class Base {
		bm() {
			return "b";
		}
		static sb() {
			return "sb";
		}
	}
	class Sub extends Base {
		sm() {
			return "s";
		}
	}
	class Acc {
		constructor() {
			this._level = 1;
		}
		get level() {
			return this._level;
		}
		set level(value) {
			this._level = value;
		}
	}
	class Acc2 extends Acc {}
	class Store {
		constructor() {
			this._list = [];
			this._box = {};
		}
		get list() {
			return this._list;
		}
		get box() {
			return this._box;
		}
		getList() {
			return this._list;
		}
		getBox() {
			return this._box;
		}
	}
	const hostProto = { hp: 1 };
	const objWithProto = Object.create(hostProto);
	objWithProto.own = 1;
	const inner = { a: 0 };
	const singleton = { s: 0 };
	function Sing() {
		return singleton;
	}
	const reference = {
		Foo,
		Bar,
		Base,
		Sub,
		inst: new Sub(),
		objWithProto,
		Acc,
		Acc2,
		Store,
		Sing,
		counter: {
			n: 0,
			inc() {
				this.n++;
				return this.n;
			}
		},
		list: [1, 2],
		ff: function ff() {},
		fl: [1, 2],
		get inner() {
			return inner;
		},
		getInner() {
			return inner;
		},
		gen: function* () {},
		agen: async function* () {},
		frozenList: Object.freeze([1, 2, 3]),
		get level() {
			return level;
		},
		set level(value) {
			level = value;
		}
	};
	// What a change could reach on the host's side: each object's own keys and values.
	const watched = { "Sub.prototype": Sub.prototype, "Base.prototype": Base.prototype, Base, hostProto, inner };
	const state = () =>
		JSON.stringify(Object.entries(watched).map(([name, value]) => [name, Reflect.ownKeys(value).map(String), Object.entries(value)]));
	return { reference, level: () => level, state };
};

describe.each(getMatrixConfigs())("Namespace read-only > what it hands out answers as plain JS > $name", ({ config }) => {
	let api;

	afterEach(async () => {
		if (api) await api.shutdown();
		api = null;
	});

	const load = async (mode, reference, extra = {}) => {
		api = await slothlet({
			...config,
			base: path.join(DIR, "base"),
			diagnostics: true,
			reference,
			permissions: mode === "on" ? { mode: "on", policy: "allow" } : { mode },
			...extra
		});
		return api;
	};

	describe.each(MODES)("permissions %s", (mode) => {
		it.each(["Foo", "Bar"])("new through %s inherits the prototype it hands out, for the host and a module", async (name) => {
			const { reference } = makeReference();
			await load(mode, reference);
			const plain = constructs(reference[name]);
			expect(plain.instanceOf).toBe(true);
			expect(constructs(api.slothlet.diag.reference[name])).toEqual(plain);
			expect(await api.reader.construct(name)).toEqual(plain);
		});

		it("describes a frozen array's length read-only and refuses extending a generator, as plain JS", async () => {
			const { reference } = makeReference();
			await load(mode, reference);
			const plain = forms(reference);
			expect(plain.extendsGenerator).toEqual({ threw: "TypeError" });
			expect(forms(api.slothlet.diag.reference)).toEqual(plain);
			expect(await api.reader.shapes()).toEqual(plain);
		});

		it("refuses every call of an accessor's setter taken from a description, and the getter stays readable", async () => {
			const { reference, level } = makeReference();
			await load(mode, reference);
			const expected = {
				description: REFUSED,
				otherReceiver: REFUSED,
				lookupSetter: REFUSED,
				descriptions: REFUSED,
				reflectApply: REFUSED,
				assignment: REFUSED,
				getter: 1
			};
			expect(setterCalls(api.slothlet.diag.reference)).toEqual(expected);
			expect(await api.reader.setters()).toEqual(expected);
			expect(level()).toBe(1);
		});

		it("hands out what a getter taken from a description returns as a read does, so a write through it is refused", async () => {
			const { reference, state } = makeReference();
			await load(mode, reference);
			const before = state();
			const refused = {
				read: REFUSED,
				description: REFUSED,
				otherReceiver: REFUSED,
				lookupGetter: REFUSED,
				descriptions: REFUSED,
				inheritor: REFUSED
			};
			expect(getterWrites(api.slothlet.diag.reference)).toEqual(refused);
			expect(await api.reader.hostShapes("getterWrites")).toEqual(refused);
			expect(await api.slothlet.context.run.self({}, (view) => getterWrites(view.slothlet.diag.reference))).toEqual(refused);
			expect(state()).toBe(before);
		});

		it("refuses a change through every prototype the host's instances and classes hand out", async () => {
			const { reference, state } = makeReference();
			await load(mode, reference);
			const before = state();
			const refused = {
				instance: REFUSED,
				dunderProto: REFUSED,
				parentClass: REFUSED,
				parentPrototype: REFUSED,
				customPrototype: REFUSED,
				twoUp: REFUSED,
				definition: REFUSED,
				method: REFUSED
			};
			expect(prototypeWrites(api.slothlet.diag.reference)).toEqual(refused);
			expect(await api.reader.hostShapes("prototypeWrites")).toEqual(refused);
			expect(await api.slothlet.context.run.self({}, (view) => prototypeWrites(view.slothlet.diag.reference))).toEqual(refused);
			expect(await api.reader.hostShapesInRun("prototypeWrites")).toEqual(refused);
			expect(state()).toBe(before);
		});

		it("answers instanceof and prototype identity as plain JS for the host's instances and class hierarchy", async () => {
			const { reference } = makeReference();
			await load(mode, reference);
			const plain = hierarchy(reference);
			expect(Object.values(plain).every((answer) => answer !== false && typeof answer !== "object")).toBe(true);
			expect(hierarchy(api.slothlet.diag.reference)).toEqual(plain);
			expect(await api.reader.hostShapes("hierarchy")).toEqual(plain);
			expect(await api.slothlet.context.run.self({}, (view) => hierarchy(view.slothlet.diag.reference))).toEqual(plain);
		});

		it("runs an accessor of a host class's prototype for the reader's own objects as plain JS", async () => {
			const { reference } = makeReference();
			await load(mode, reference);
			const plain = ownObjects(reference);
			expect(plain).toEqual({
				instanceSetter: [3, 3],
				subclassSetter: [4, 4],
				hostSubclassSetter: [5, 5],
				inheritorSetter: 6,
				getterArray: 1,
				getterObject: 1,
				describedSetter: 7,
				describedGetter: 1
			});
			expect(ownObjects(api.slothlet.diag.reference)).toEqual(plain);
			expect(await api.reader.hostShapes("ownObjects")).toEqual(plain);
			expect(await api.slothlet.context.run.self({}, (view) => ownObjects(view.slothlet.diag.reference))).toEqual(plain);
		});

		it("hands out what a host function or constructor returns as returned, and refuses a method that changes its own object", async () => {
			const { reference } = makeReference();
			await load(mode, reference);
			const expected = { returned: "landed", constructed: "landed", ownChange: REFUSED };
			expect(returnsAndMethods(api.slothlet.diag.reference)).toEqual(expected);
			expect(await api.reader.hostShapes("returnsAndMethods")).toEqual(expected);
			expect(reference.counter.n).toBe(0);
		});

		it("describes a function's prototype and an array's length read-only once the host freezes them after they were read", async () => {
			const { reference } = makeReference();
			await load(mode, reference);
			const readers = [() => frozenLater(api.slothlet.diag.reference), () => api.reader.hostShapes("frozenLater")];
			// A run's view describes every member of a function configurable (its target holds none of them), so only the
			// array's answers are compared there; none of them throws.
			const inRuns = [
				() => api.slothlet.context.run.self({}, (view) => frozenLater(view.slothlet.diag.reference)),
				() => api.reader.hostShapesInRun("frozenLater")
			];
			for (const read of [...readers, ...inRuns]) await read();
			Object.freeze(reference.ff);
			Object.freeze(reference.fl);
			const plain = frozenLater(reference);
			expect(plain.prototype).toEqual({ writable: false, configurable: false });
			expect(plain.length).toEqual({ writable: false, configurable: false });
			for (const read of readers) expect(await read()).toEqual(plain);
			for (const read of inRuns) {
				const { length, lengthRead, keys } = await read();
				expect({ length, lengthRead, keys }).toEqual({ length: plain.length, lengthRead: plain.lengthRead, keys: plain.keys });
			}
		});

		it("refuses an inheritor of slothlet.env a variable it holds and lets it take a name it doesn't hold", async () => {
			await load(mode, {});
			const held = Object.keys(api.slothlet.env)[0];
			const plain = inheritsEnv(Object.freeze({ ...api.slothlet.env }), held);
			expect(plain).toEqual({ held: { threw: "TypeError" }, absent: true });
			expect(inheritsEnv(api.slothlet.env, held)).toEqual(plain);
			expect(await api.reader.inherit(held)).toEqual(plain);
		});

		it("refuses a root api.add whose folder holds a slothlet folder, and places nothing of it", async () => {
			await load(mode, {});
			await expect(api.slothlet.api.add("", path.join(DIR, "withns"))).rejects.toMatchObject({ code: "SLOTHLET_NAMESPACE_READ_ONLY" });
			expect("other" in api).toBe(false);
			expect(api.slothlet.x).toBeUndefined();
			expect(typeof api.slothlet.version).toBe("string");
		});
	});

	it("answers a rule added while a module lists the namespace at once", async () => {
		let added = false;
		const reference = {
			a: 1,
			get trap() {
				if (!added && api) {
					added = true;
					api.slothlet.permissions.rules.add({ caller: "reader.**", target: "slothlet.diag.reference.zz", effect: "deny" });
				}
				return 1;
			},
			zz: 2
		};
		await load("on", reference, {
			permissions: {
				mode: "on",
				policy: "allow",
				rules: [{ caller: "reader.**", target: "slothlet.permissions.rules.add", effect: "allow" }]
			}
		});
		expect(await api.reader.listing()).toEqual({ entries: ["trap"], has: false, read: { threw: "PERMISSION_DENIED" } });
		expect(added).toBe(true);
	});
});
