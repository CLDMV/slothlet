/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2180_way_round_read_deny/api/reader.mjs
 *	@Date: 2026-12-25T08:21:00-08:00 (1798215660)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T14:14:45-08:00 (1798236885)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * Looks at the members of `things` through `self` in each way there is, and answers what it got: the value, or the code
 * of what was thrown. Every path is relative to `self.things`.
 * @module api_test_2180_way_round_read_deny.api.reader
 */
import util from "node:util";
import { self } from "@cldmv/slothlet/runtime";

/** The value at a path, read one member at a time. */
const at = (path) => path.split(".").reduce((node, key) => node[key], self.things);

/** A value as it is told to the test. */
const told = (value) =>
	value === undefined ? "undef" : value !== null && typeof value === "object" ? "object" : typeof value === "function" ? "function" : value;

/** Run a check, answering what it gave or the code of what it threw. */
async function answer(check) {
	try {
		return told(await check());
	} catch (error) {
		return error?.code ?? error?.name ?? "threw";
	}
}

/** Every way `this` of a method reaches module code. */
const THIS = {
	direct: (p) => at(p).who(),
	later: (p) => at(p).whoLater(),
	then: (p) => at(p).whoThen(),
	timer: (p) => at(p).whoTimer(),
	returned: (p) => at(p).giveThis().secret,
	closure: (p) => at(p).keep()(),
	callback: (p) => at(p).handCb((t) => t.secret),
	callbackGetter: (p) => at(p).handGet((g) => g()),
	getter: (p) => at(p).got,
	call: (p) => at(p).who.call(at(p)),
	apply: (p) => {
		const object = at(p);
		return Reflect.apply(object.who, object, []);
	},
	bind: (p) => at(p).who.bind(at(p))(),
	afterAwait: async (p) => {
		const object = at(p);
		await null;
		return object.who();
	}
};

/** The members that lead somewhere else, left out of what a listing is compared by. */
const WAYS = ["self", "other", "parent"];
const plain = (keys) => keys.filter((key) => !WAYS.includes(key)).join();

/** Every way an object is looked at as a whole. */
const SHAPES = {
	keys: (p) => plain(Object.keys(at(p))),
	json: (p) => JSON.stringify(at(p), (key, value) => (WAYS.includes(key) ? undefined : value)),
	in: (p) => "secret" in at(p),
	hasOwn: (p) => Object.hasOwn(at(p), "secret"),
	descriptor: (p) => JSON.stringify(Object.getOwnPropertyDescriptor(at(p), "secret")) ?? "none",
	inspect: (p) => util.inspect(at(p), { depth: 0 }).includes("secret: 's'"),
	clone: (p) => Object.keys(structuredClone(at(p))).includes("secret"),
	spread: (p) => "secret" in { ...at(p) },
	childData: (p) => at(p).child.v,
	childCall: (p) => at(p).child.go(),
	childKeys: (p) => plain(Object.keys(at(p).child))
};

/** Every way a value is handed to other code. */
const HANDED = {
	now: (p) => self.things.y.take(at(p)),
	later: (p) => self.things.y.later(at(p)),
	who: (p) => self.things.y.who(at(p)),
	returned: (p) => self.things.y.back(at(p)).secret,
	same: (p) => self.things.y.back(at(p)) === at(p),
	peek: (p) => at("x.conn").peek(at(p)),
	run: (p) => self.things.y.run(() => at(p).secret),
	round: (p) => self.things.y.round(at(p)),
	beside: (p) => self.things.y.beside(at(p)),
	inherited: (p) => Object.create(at(p)).secret,
	mapKey: (p) => new Map([[at(p), 1]]).get(at(p))
};

/** Every way an object is changed. */
const CHANGES = {
	open: (p) => {
		at(p).open = "w";
	},
	secret: (p) => {
		at(p).secret = "w";
	},
	set: (p) => {
		at(p).public = "q";
	},
	define: (p) => {
		Object.defineProperty(at(p), "added", { value: 1, configurable: true });
	},
	remove: (p) => {
		delete at(p).public;
	},
	setter: (p) => {
		at(p).put = 1;
	},
	prototype: (p) => {
		Object.setPrototypeOf(at(p), { a: 1 });
	},
	close: (p) => {
		Object.preventExtensions(at(p));
	},
	nested: (p) => {
		at(p).child.v = 2;
	}
};

export const get = (path) => answer(() => at(path));
export const same = (one, two) => answer(() => at(one) === at(two));
export const has = (path, key) => answer(() => key in at(path));
export const lists = (path, key) => answer(() => Object.keys(at(path)).includes(key));
export const keys = (path) => answer(() => Object.keys(at(path)).join());
export const call = (path, method) => answer(() => at(path)[method]());
export const invoke = (path) => answer(() => at(path)());
export const described = (path, key) => answer(() => Object.getOwnPropertyDescriptor(at(path), key).value.secret);
export const describedSame = (path, key) => answer(() => Object.getOwnPropertyDescriptor(at(path), key).value === at(path)[key]);
export const destructured = (path, key) =>
	answer(() => {
		const { [key]: value } = at(path);
		return value.secret;
	});
export const laps = (path, key, count) =>
	answer(() => {
		let object = at(path);
		for (let i = 0; i < count; i++) object = object[key];
		return object === at(path)[key];
	});
export const thisWay = (way, path) => answer(() => THIS[way](path));
/** Every way of looking at an object that shows its values, each as text. */
const LOOKS = {
	json: (o) => JSON.stringify(o),
	keys: (o) => Object.keys(o).join(),
	entries: (o) => Object.entries(o).join(),
	values: (o) => Object.values(o).join(),
	spread: (o) => Object.entries({ ...o }).join(),
	assign: (o) => Object.entries(Object.assign({}, o)).join(),
	inspect: (o) => util.inspect(o),
	clone: (o) => JSON.stringify(structuredClone(o))
};
export const looks = async (path) => {
	const shown = {};
	for (const [name, look] of Object.entries(LOOKS)) shown[name] = await answer(() => look(at(path)));
	return shown;
};
export const shape = (kind, path) => answer(() => SHAPES[kind](path));
export const hand = (kind, path) => answer(() => HANDED[kind](path));
export const isCalled = (path) => answer(() => at("x.conn").is(at(path)));
export const otherIsConn = (path) => answer(() => self.things.y.isConn(at(path)));
export const change = (kind, path) =>
	answer(() => {
		CHANGES[kind](path);
		return "ok";
	});
export const changeThenGet = (kind, path, read) =>
	answer(() => {
		CHANGES[kind](path);
		return at(read);
	});
export const writeThenRead = (write, read, value) =>
	answer(() => {
		at(write).public = value;
		return at(read).public;
	});
export const type = (path) => answer(() => typeof at(path));
export const isArray = (path) => answer(() => Array.isArray(at(path)));
export const mapped = (path) => answer(() => at(path).map(() => 1).length);
export const isSealed = (path) => answer(() => Object.isSealed(at(path)));
export const names = (path, key) => answer(() => at(path).name === at(path)[key].name);

/** What is asked of an object, one after another in the same run. */
const STEPS = {
	get: (p) => at(p),
	keys: (p) => Object.keys(at(p)).join(),
	frozen: (p) => Object.isFrozen(at(p)),
	sealed: (p) => Object.isSealed(at(p)),
	extensible: (p) => Object.isExtensible(at(p)),
	call: (p) => at(p)(),
	has: (p) => {
		const cut = p.lastIndexOf(".");
		return p.slice(cut + 1) in at(p.slice(0, cut));
	},
	write: (p) => (at(p).public += "w") && "ok",
	fix: (p) => Object.defineProperty(at(p), "public", { value: "q", writable: false, configurable: false }) && "ok",
	freeze: (p) => Object.freeze(at(p)) && "ok",
	seal: (p) => Object.seal(at(p)) && "ok",
	preventExtensions: (p) => Object.preventExtensions(at(p)) && "ok"
};
const inTurn = async (steps) => {
	const given = [];
	for (const [step, path] of steps) given.push(await answer(() => STEPS[step](path)));
	return given;
};
export const turn = (...steps) => inTurn(steps);
export const secondTurn = (...steps) => inTurn(steps);

/** A value kept from one ask to the next. */
let held;
export const hold = (path) =>
	answer(() => {
		held = at(path);
		return "held";
	});
export const heldRead = (key) => answer(() => held[key]);
export const heldClose = () => answer(() => Object.preventExtensions(held) && "ok");
/** What is asked of the value kept, one after another. */
const HELD_STEPS = {
	get: (key) => held[key],
	describe: (key) => Object.getOwnPropertyDescriptor(held, key).value,
	keys: () => Object.keys(held).join(),
	frozen: () => Object.isFrozen(held),
	absent: (key) => Object.getOwnPropertyDescriptor(held, key) === undefined
};
const heldInTurn = async (steps) => {
	const given = [];
	for (const [step, key] of steps) given.push(await answer(() => HELD_STEPS[step](key)));
	return given;
};
export const heldTurn = (...steps) => heldInTurn(steps);
export const heldSecondTurn = (...steps) => heldInTurn(steps);
export const second = (path) => answer(() => at(path));
export const third = (path) => answer(() => at(path));

/** What a description of a member gives: the value, and how the member is held. */
export const member = (path, key) => answer(() => Object.getOwnPropertyDescriptor(at(path), key)?.value);
export const flags = (path, key) =>
	answer(() => {
		const { writable, configurable } = Object.getOwnPropertyDescriptor(at(path), key);
		return `${writable},${configurable}`;
	});

/** Every answer about one member of an object. */
export const look = async (path, key) => ({
	listed: await answer(() => Object.keys(at(path)).includes(key)),
	read: await answer(() => at(path)[key]),
	described: await answer(() => Object.getOwnPropertyDescriptor(at(path), key) !== undefined),
	describedData: await answer(() => Object.getOwnPropertyDescriptor(at(path), key)?.value?.v),
	data: await answer(() => at(path)[key].v),
	call: await answer(() => at(path)[key].open()),
	json: await answer(() =>
		JSON.stringify(at(path), (name, value) =>
			name !== "" && name !== key && value && typeof value === "object" ? undefined : value
		).includes(`"${key}"`)
	)
});
