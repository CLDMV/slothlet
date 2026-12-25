/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_serialize_cycle/owner/owner.mjs
 *	@Date: 2026-12-21T15:56:48-08:00 (1797897408)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T08:24:05-08:00 (1797956645)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Data that holds itself, directly or through another object or an array: through the module's own
 * `toJSON`, as an exported class instance, as an own `toJSON` giving the same self-holding instance on each call, and
 * as plain exported objects, beside a plain object held twice with no cycle at all, a class instance with `#private`
 * state given by a `toJSON`, a flat result, and a result holding a `Map` that holds the result.
 * @module api_test_serialize_cycle/owner
 */

import { self } from "@cldmv/slothlet/runtime";

/** A class whose instances hold themselves, with no `toJSON` of their own. */
class SelfHolding {
	/** A member every reader may read. */
	pub = 1;
	/** A member the rules may leave out. */
	hidden = "H";
	/** The instance itself. */
	me = this;
}

/** A class whose instances hold themselves and answer a member through a `#private` field. */
class PrivateSelf {
	/** A `#private` field only the class's own code reads. */
	#s = "S";
	/** A member every reader may read. */
	pub = 1;
	/** The instance itself. */
	me = this;
	/** The `#private` field's length, read through the prototype's getter. */
	get n() {
		return this.#s.length;
	}
}

/** A class whose `toJSON` gives the same self-holding instance on each call. */
class SharedCycle {
	/**
	 * The instance the class holds, given as the serialized form on each call.
	 * @returns {object} The serialized form.
	 */
	toJSON() {
		return privateSelf;
	}
}

const privateSelf = new PrivateSelf();

/** A class whose instances serialize through a `toJSON` giving data that holds itself. */
class SelfCycle {
	/**
	 * Data holding itself, freshly made on each call.
	 * @returns {object} The serialized form.
	 */
	toJSON() {
		const out = { pub: 1, hidden: "H" };
		out.me = out;
		return out;
	}
}

/** A class whose instances serialize through a `toJSON` giving data an array of its own holds. */
class ArrayCycle {
	/**
	 * Data an array of its own holds, freshly made on each call.
	 * @returns {object} The serialized form.
	 */
	toJSON() {
		const out = { pub: 1, hidden: "H", list: [] };
		out.list.push(out);
		return out;
	}
}

/** A class whose instances serialize through a `toJSON` giving two objects that cycle through each other. */
class RingCycle {
	/**
	 * Two objects holding each other, freshly made on each call.
	 * @returns {object} The serialized form.
	 */
	toJSON() {
		const first = { pub: 1, hidden: "A" };
		const second = { pub: 2, hidden: "B" };
		first.peer = second;
		second.up = first;
		return { first, second };
	}
}

const boxed = { pub: 1, hidden: "H" };
boxed.list = [boxed];

const shared = { pub: 1, hidden: "H" };

export const cfg = Object.assign(new SelfCycle(), { name: "cfg" });
export const inst = new SelfHolding();
export const cached = Object.assign(new SharedCycle(), { name: "cached" });
export const cycled = Object.assign(new ArrayCycle(), { name: "cycled" });
export const ring = Object.assign(new RingCycle(), { name: "ring" });
export const boxedValue = boxed;
export const sharedValue = shared;
export const holder = { a: shared, b: shared };

/** A class whose instances hold `#private` state a getter and a method read. */
class Box {
	/** A `#private` field only the class's own code reads. */
	#s = "S";
	/** A member every reader may read. */
	pub = 1;
	/** A member the rules may leave out. */
	hidden = "H";
	/** The `#private` field's length, read through the prototype's getter. */
	get n() {
		return this.#s.length;
	}
	/**
	 * Grows the `#private` field.
	 * @returns {number} The field's new length.
	 */
	bump() {
		this.#s += "S";
		return this.#s.length;
	}
}

/** A class whose `toJSON` gives one `Box`, the same on each call. */
class BoxResult {
	/**
	 * The box the class holds.
	 * @returns {object} The serialized form.
	 */
	toJSON() {
		return box;
	}
}

/** A class whose `toJSON` gives a flat object, freshly made on each call. */
class FlatResult {
	/**
	 * A flat object with a member the rules may leave out.
	 * @returns {object} The serialized form.
	 */
	toJSON() {
		return { a: 1, hidden: "H" };
	}
}

/** A class whose `toJSON` gives an object holding a `Map` that holds the object, freshly made on each call. */
class MapResult {
	/**
	 * An object whose `Map` holds the object itself.
	 * @returns {object} The serialized form.
	 */
	toJSON() {
		const out = { pub: 1, hidden: "H" };
		out.m = new Map([
			["k", out],
			["hidden", "MH"],
			["pub", "MP"]
		]);
		return out;
	}
}

const box = new Box();

export const boxResult = Object.assign(new BoxResult(), { name: "boxResult" });
export const flat = Object.assign(new FlatResult(), { name: "flat" });
export const mapped = Object.assign(new MapResult(), { name: "mapped" });

/** A class whose `toJSON` gives members that two modules' rules each leave out some of, freshly made on each call. */
class SplitResult {
	/**
	 * Data with a member each of two readers may not read, and an object member holding a member the second may not read.
	 * @returns {object} The serialized form.
	 */
	toJSON() {
		return { a: 1, aOnly: "A", bOnly: "B", hidden: "H", deep: { x: 1, hidden: "H" } };
	}
}

/** A class whose `toJSON` gives an object holding a function of its own. */
class FunctionResult {
	/**
	 * Data with a function member.
	 * @returns {object} The serialized form.
	 */
	toJSON() {
		return {
			pub: 1,
			fn() {
				return "ran";
			}
		};
	}
}

export const split = Object.assign(new SplitResult(), { name: "split" });
export const fnResult = Object.assign(new FunctionResult(), { name: "fnResult" });

/** A plain object whose own `toJSON` gives an object holding a `Map` that holds it, freshly made on each call. */
export const ownMapped = {
	/**
	 * An object whose `Map` holds the object itself and entries of primitives.
	 * @returns {object} The serialized form.
	 */
	toJSON() {
		const out = { pub: 1, hidden: "H" };
		out.m = new Map([
			["k", out],
			["hidden", "MH"],
			["pub", "MP"]
		]);
		return out;
	}
};

/** Plain data with a member each of two readers may not read and no `toJSON` of its own, as a run reads and writes it. */
export const snap = { a: 1, aOnly: "A", bOnly: "B", hidden: "H", deep: { x: 1, hidden: "H" } };

/** Plain data with no `toJSON` of its own. */
export const plain = { a: 1, hidden: "H", deep: { x: 1, hidden: "H" } };

/**
 * Writes through what the node's `toJSON` gives, as the module that owns the data.
 * @param {string} name - The export's name.
 * @returns {{wrote: *, own: *}} What the write left on the result, and on the module's own instance.
 */
export function writeBack(name) {
	const out = self.owner[name].toJSON();
	out.pub = 7;
	return { wrote: out.pub, own: box.pub };
}

/**
 * Run a check, answering what it returned, or the code of what it threw.
 * @param {function(): *} check - The check.
 * @returns {*} Its answer, or `{ threw }`.
 */
function answer(check) {
	try {
		return check();
	} catch (error) {
		return { threw: error?.code ?? error?.name ?? "threw" };
	}
}

/**
 * Changes a value the way code changes an object it owns: defines a member, defines one that cannot be changed, gives
 * it a prototype, and freezes it.
 * @param {object} value - The object to change.
 * @returns {object} What each change answered.
 */
export function exercise(value) {
	return {
		define: answer(() => Object.defineProperty(value, "z", { value: 1, enumerable: true, configurable: true }) && value.z),
		defineFixed: answer(() => Object.defineProperty(value, "z2", { value: 2 }) && value.z2),
		proto: answer(() => Reflect.setPrototypeOf(value, { injected: 1 }) && value.injected),
		freeze: answer(() => Object.isFrozen(Object.freeze(value))),
		after: answer(() => Reflect.ownKeys(value))
	};
}

/**
 * Changes what the node's `toJSON` gives, as the module that owns the data.
 * @param {string} name - The export's name.
 * @returns {object} What each change answered.
 */
export function ownWrites(name) {
	return exercise(self.owner[name].toJSON());
}

/** A hook a module registers, for a getter of the data to run while it is serialized. */
let hook = null;

/**
 * Register the hook a getter of the data runs.
 * @param {function(): void} fn - The hook.
 * @returns {boolean} `true`.
 */
export const setHook = (fn) => {
	hook = fn;
	return true;
};

/** Data whose getter runs the hook a module registered, beside members the rules may leave out. */
export const hooked = {
	a: 1,
	hidden: "H",
	/**
	 * A getter that runs the registered hook.
	 * @returns {number} A plain answer.
	 */
	get g() {
		hook?.();
		return 1;
	}
};

/** A counter of the getter's runs, read through its own export. */
let countedRuns = 0;

/** Data with a getter the rules may leave out, beside members every reader may read. */
export const counted = {
	pub: 1,
	hidden: "H",
	/**
	 * A getter that counts its own runs.
	 * @returns {string} A plain answer.
	 */
	get g() {
		countedRuns++;
		return "G";
	}
};

/**
 * How often the counted getter has run.
 * @returns {number} The count.
 */
export const countedRunsOf = () => countedRuns;

/** How often the module's own Proxy's `get` trap has run. */
let pxRuns = 0;

/**
 * How often the module's own Proxy's `get` trap has run.
 * @returns {number} The count.
 */
export const pxRunsOf = () => pxRuns;

/** A module's own Proxy whose `get` answers a key its own descriptor describes as a function. */
const px = new Proxy(
	{ secret() {}, b: 2 },
	{
		/**
		 * Answers the key the module's own code names, whatever the value under it is, and counts its runs.
		 * @param {object} t - The target.
		 * @param {string|symbol} k - The key.
		 * @param {object} r - The receiver.
		 * @returns {*} What the key answers.
		 */
		get: (t, k, r) => {
			pxRuns++;
			return k === "secret" ? "SECRET" : Reflect.get(t, k, r);
		}
	}
);

/** An array `Proxy` whose `get` answers index 0 whatever `has` says about it, as plain JavaScript's JSON reads it. */
const virt = new Proxy(["X"], {
	/**
	 * Answers index 0 with the member, and nothing else differently.
	 * @param {object} t - The target.
	 * @param {string|symbol} k - The key.
	 * @param {object} r - The receiver.
	 * @returns {*} What the key answers.
	 */
	get: (t, k, r) => (k === "0" ? "SECRET" : Reflect.get(t, k, r)),
	/**
	 * Reports no member of the target, so `in` and a check by `has` find none.
	 * @returns {boolean} `false`.
	 */
	has: () => false
});

/** An object holding the array `Proxy` whose `get` and `has` disagree. */
export const virtual = { virt };

/** An object holding the module's own Proxy, as a node holds a member. */
export const pxnode = { a: 1, p: px };

/** A module's own Proxy whose target holds a getter its `get` trap passes through, beside data. */
export const pxgetter = {
	p: new Proxy(
		{
			get g() {
				return "G";
			},
			b: 2
		},
		{
			/**
			 * Answers the target's own member, the getter included.
			 * @param {object} t - The target.
			 * @param {string|symbol} k - The key.
			 * @param {object} r - The receiver.
			 * @returns {*} What the key answers.
			 */
			get: (t, k, r) => Reflect.get(t, k, r)
		}
	)
};

/** A plain object holding the module's own Proxy as a member of its own. */
export const pxwrap = { inner: px };

/** An array holding the module's own Proxy as an element. */
export const pxarr = [px];

/** A class whose `toJSON` gives an object holding the module's own Proxy. */
class ProxyResult {
	/**
	 * Data with a member the module's own Proxy answers.
	 * @returns {object} The serialized form.
	 */
	toJSON() {
		return { a: 1, p: px };
	}
}

/** The `toJSON` result holding the module's own Proxy. */
export const cfg2 = Object.assign(new ProxyResult(), { name: "cfg2" });

/** A class whose `toJSON` gives a `Map` holding the module's own Proxy as an entry. */
class ProxyMapResult {
	/**
	 * A `Map` entry the module's own Proxy answers.
	 * @returns {object} The serialized form.
	 */
	toJSON() {
		return { m: new Map([["k", px]]) };
	}
}

/** The `toJSON` result holding the module's own Proxy as a `Map` entry. */
export const cfg3 = Object.assign(new ProxyMapResult(), { name: "cfg3" });

/** A class whose `toJSON` gives data with a method that returns the object itself. */
class MethodResult {
	/**
	 * Data with a method that gives back what it was called on.
	 * @returns {object} The serialized form.
	 */
	toJSON() {
		return {
			a: 1,
			hidden: "H",
			/**
			 * Gives back the object it was called on.
			 * @returns {object} The object itself.
			 */
			me() {
				return this;
			}
		};
	}
}

/** The `toJSON` result with the self-returning method. */
export const mt = Object.assign(new MethodResult(), { name: "mt" });

/** Plain data a run may write a method of its own at. */
export const hosted = { a: 1, hidden: "H" };

/** Data with a getter of its own the rules may leave out. */
export const acc = {
	pub: 1,
	hidden: "H",
	/**
	 * A getter of the data's own.
	 * @returns {string} A plain answer.
	 */
	get g() {
		return "G";
	}
};

/** A class whose instances read a member through a getter on the class's prototype. */
class ProtoAccessor {
	/** A member every reader may read. */
	pub = 1;
	/** A member the rules may leave out. */
	hidden = "H";
	/**
	 * A getter on the class's prototype.
	 * @returns {string} A plain answer.
	 */
	get g() {
		return "G";
	}
}

/** The instance reading its member through the class's prototype getter. */
export const accInh = new ProtoAccessor();

/**
 * A plain array of data objects: an index and a member inside an element are the refusals a reader may be held to
 * when the array is handed out as its node.
 */
export const list = [
	{ pub: 1, secret: "S" },
	{ pub: 2, secret: "T" },
	{ pub: 3, secret: "U" }
];

/** A module's own Proxy a node stores, with members of its own the rules may leave out. */
export const stored = {
	px: new Proxy(
		{ pub: 1, secret: "S", hidden: "H" },
		{
			/**
			 * Answers what the value under it holds.
			 * @param {object} t - The target.
			 * @param {string|symbol} k - The key.
			 * @param {object} r - The receiver.
			 * @returns {*} What the key answers.
			 */
			get: (t, k, r) => Reflect.get(t, k, r)
		}
	)
};

/**
 * What each write beneath a leaf answers, as the module that owns the data: a member of what the node's leaf fronts,
 * a new member on the node that holds the leaf, the leaf replaced, and a member on a function node.
 * @returns {object} What each write answered.
 */
export function writeBeneath() {
	return {
		leaf: answer(() => (self.owner.pxnode.p.b = 3)),
		holder: answer(() => (self.owner.pxnode.nx = 1)),
		fn: answer(() => (self.owner.writeBack.tagged = "t"))
	};
}

/**
 * Replaces the node's leaf.
 * @returns {object} What the write answered.
 */
export function replaceLeaf() {
	return answer(() => (self.owner.pxnode.p = { replaced: true }));
}

/** The plain array held twice by a holder of its own. */
export const twice = { one: list, two: list };
