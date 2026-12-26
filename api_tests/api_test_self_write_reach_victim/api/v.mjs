/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_self_write_reach_victim/api/v.mjs
 *	@Date: 2026-10-18T18:42:03-07:00 (1792374123)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T00:17:49-08:00 (1796113069)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The module whose class, nodes, and members another module tries to change through `self` (#625).
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * An account class the victim exports. Its prototype is part of the victim's subtree.
 * @example
 * new Account().balance(); // 100
 */
export class Account {
	/**
	 * @returns {number} The balance.
	 * @example
	 * new Account().balance(); // 100
	 */
	balance() {
		return 100;
	}

	/**
	 * @returns {string} A label.
	 * @example
	 * new Account().label; // "account"
	 */
	get label() {
		return "account";
	}
}

// Plain values the class's prototype holds, of the kinds a module reaches through `self`: an array, a function
// that is no constructor, a bound constructor, and a built-in object with internal state.
Account.prototype.kinds = ["basic"];
Account.prototype.arrow = () => 1;
Account.prototype.Bound = function Bound() {}.bind(null);
Account.prototype.registry = new Map();
// A value that is itself a proxy, which declines to be closed to extension.
Account.prototype.stubborn = new Proxy(
	{},
	{
		preventExtensions() {
			return false;
		}
	}
);

/**
 * Configuration the victim exports, with an accessor.
 * @type {{level: number}}
 */
export const conf = {
	/**
	 * @returns {number} The level.
	 */
	get level() {
		return 1;
	}
};

/**
 * Hand back what it was given.
 * @param {*} value - Anything.
 * @returns {*} `value`.
 * @example
 * echo(1); // 1
 */
export function echo(value) {
	return value;
}

/**
 * Put an object under a symbol key on the victim's own node.
 * @returns {void}
 * @example
 * plantSymbolBox();
 */
export function plantSymbolBox() {
	self.victim.v[Symbol.for("slothlet.test.i625.box")] = { n: 1 };
}

/**
 * An instance the victim hands out: data it chose to share (#597).
 * @returns {Account} A new account.
 * @example
 * makeAccount().balance(); // 100
 */
export function makeAccount() {
	return new Account();
}

/**
 * Whether a value's prototype is the class's own prototype, as the class's own file reads it.
 * @param {object} value - The value.
 * @returns {boolean} The answer.
 * @example
 * isOwnInstance(makeAccount()); // true
 */
export function isOwnInstance(value) {
	return Object.getPrototypeOf(value) === Account.prototype;
}

/**
 * What a new account of the victim's own reports, as the victim sees it.
 * @returns {number} The balance.
 * @example
 * balanceOfNew(); // 100
 */
export function balanceOfNew() {
	return new Account().balance();
}

/**
 * Run a change and report its outcome.
 * @param {function(): *} change - The change.
 * @returns {string} `"done"`, or the error code it was refused with.
 * @example
 * attempt(() => {}); // "done"
 */
function attempt(change) {
	try {
		change();
		return "done";
	} catch (error) {
		return error?.code ?? error?.name ?? String(error);
	}
}

/**
 * The victim changing its own class's prototype through `self`, as plain JS does.
 * @returns {{assign: string, read: number, remove: string}} Outcome of each change and what an account then reports.
 * @example
 * writeOwnPrototype(); // { assign: "done", read: 5, remove: "done" }
 */
export function writeOwnPrototype() {
	const proto = self.victim.v.Account.prototype;
	const assign = attempt(() => {
		proto.bonus = () => 5;
	});
	const read = new Account().bonus();
	const remove = attempt(() => {
		delete proto.bonus;
	});
	return { assign, read, remove };
}

/**
 * The victim writing a symbol-keyed member on its own node through `self`, as plain JS does.
 * @returns {{assign: string, read: *, define: string, remove: string, gone: boolean}} Outcome of each change.
 * @example
 * writeOwnSymbol(); // { assign: "done", read: 1, define: "done", remove: "done", gone: true }
 */
export function writeOwnSymbol() {
	const key = Symbol.for("slothlet.test.i625.own");
	const node = self.victim.v;
	const assign = attempt(() => {
		node[key] = 1;
	});
	const read = node[key];
	const define = attempt(() => {
		Object.defineProperty(node, key, { value: 2, configurable: true, writable: true, enumerable: false });
	});
	const remove = attempt(() => {
		delete node[key];
	});
	return { assign, read, define, remove, gone: node[key] === undefined };
}

/**
 * List the members of `self`, as any module may.
 * @returns {number} How many members `self` has.
 * @example
 * listSelf(); // 4
 */
export function listSelf() {
	return Object.keys(self).length;
}

/**
 * The victim's own class prototype as it reads it through `self`, handed to whoever calls.
 * @returns {object} The prototype.
 * @example
 * ownPrototype();
 */
export function ownPrototype() {
	return self.victim.v.Account.prototype;
}

/**
 * Keep the victim's own class prototype, read through `self`, for a write made later from outside any call.
 * @returns {function(): string} Writes the kept prototype and reports the outcome.
 * @example
 * keepOwnPrototype()(); // "done"
 */
export function keepOwnPrototype() {
	const proto = self.victim.v.Account.prototype;
	return function writeKept() {
		const outcome = attempt(() => {
			proto.later = 1;
		});
		delete Account.prototype.later;
		return outcome;
	};
}

/**
 * Use the victim's own class prototype, read through `self`, as plain JS uses an object: its array, functions,
 * a built-in object it holds, a member defined fixed, a frozen object, and an object whose prototype and
 * extensibility it changes.
 * @returns {Record<string, *>} What each use gave.
 * @example
 * useOwnMembers();
 */
export function useOwnMembers() {
	Account.prototype.kinds = ["basic"];
	Account.prototype.holder = {};
	Account.prototype.box = { a: 1, b: 2 };
	const rawBox = Account.prototype.box;
	Account.prototype.frozen = Object.freeze({ inner: { n: 1 } });
	const proto = self.victim.v.Account.prototype;
	const out = {};
	out.isArray = Array.isArray(proto.kinds);
	proto.kinds.push("gold");
	out.kinds = [...proto.kinds].join(",");
	out.arrow = proto.arrow();
	out.bound = typeof new proto.Bound();
	out.constructed = new proto.constructor().balance();
	proto.registry.set("k", 1);
	out.registry = proto.registry.get("k");
	Object.defineProperty(proto.holder, "fixed", { value: { deep: 1 }, configurable: false, writable: false, enumerable: true });
	out.fixedSame = proto.holder.fixed === proto.holder.fixed;
	out.fixedDeep = proto.holder.fixed.deep;
	out.fixedDescriptor = Object.getOwnPropertyDescriptor(proto.holder, "fixed").value === proto.holder.fixed;
	const frozen = proto.frozen;
	out.isFrozen = Object.isFrozen(frozen);
	out.frozenKeys = Object.keys(frozen).join(",");
	out.frozenInner = frozen.inner.n;
	out.frozenProto = Object.getPrototypeOf(frozen) === Object.prototype;
	const box = proto.box;
	out.boxProto = Object.getPrototypeOf(box) === Object.prototype;
	Object.setPrototypeOf(box, null);
	Object.preventExtensions(box);
	out.boxClosed = !Object.isExtensible(box) && Object.getPrototypeOf(box) === null;
	out.boxSameProto = Reflect.setPrototypeOf(box, null);
	out.boxHas = "a" in box;
	delete box.a;
	// A member the value loses other than through the view is gone from the view too.
	delete rawBox.b;
	out.boxGone = !("a" in box) && Object.keys(box).length === 0;
	out.labelGetter = typeof Object.getOwnPropertyDescriptor(proto, "label").get;
	Object.defineProperty(proto.holder, "computed", { get: () => 2, configurable: true });
	out.computed = proto.holder.computed;
	out.fixedDelete = Reflect.deleteProperty(proto.holder, "fixed");
	out.frozenDefine = Reflect.defineProperty(frozen, "x", { value: 1 });
	out.frozenSetPrototype = Reflect.setPrototypeOf(frozen, null);
	out.stubborn = Reflect.preventExtensions(proto.stubborn);
	class Savings extends proto.constructor {}
	out.subclassed = new Savings().balance();
	return out;
}

/**
 * Add a permission rule from the victim's code.
 * @param {object} rule - The rule.
 * @returns {string} The rule's id, or the error code it was refused with.
 * @example
 * grant({ caller: "guest.**", target: "victim.**:write", effect: "allow" });
 */
export function grant(rule) {
	try {
		return self.slothlet.permissions.rules.add(rule);
	} catch (error) {
		return error?.code ?? String(error);
	}
}

/**
 * Mount a folder at `victim.helper` with the given permission rules, from the victim's code.
 * @param {string} folder - Folder to mount.
 * @param {object} permissions - The `permissions` option (`{ allow, deny }`).
 * @returns {Promise<string>} `"done"`, or the error code it was refused with.
 * @example
 * await mountHelper("/abs/guest", { allow: ["victim.**:write"] });
 */
export async function mountHelper(folder, permissions) {
	try {
		await self.slothlet.api.add("victim.helper", folder, { id: "helper", permissions });
		return "done";
	} catch (error) {
		return error?.code ?? String(error);
	}
}

/**
 * Remove a permission rule from the victim's code.
 * @param {string} ruleId - The rule's id.
 * @returns {*} What `removeRule` returned, or the error code it was refused with.
 * @example
 * revoke("perm-12");
 */
export function revoke(ruleId) {
	try {
		return self.slothlet.permissions.rules.remove(ruleId);
	} catch (error) {
		return error?.code ?? String(error);
	}
}

/**
 * Something only the host lets others call.
 * @returns {string} `"SECRET"`.
 * @example
 * secret(); // "SECRET"
 */
export function secret() {
	return "SECRET";
}

/**
 * Call the function at `apiPath`, read through `self`, with no arguments.
 * @param {string} apiPath - Dotted path of the function.
 * @returns {Promise<*>} What it returned, or the error code the call was refused with.
 * @example
 * await callAt("guest.x.listSelf");
 */
export async function callAt(apiPath) {
	try {
		return await apiPath.split(".").reduce((value, key) => value[key], self)();
	} catch (error) {
		return error?.code ?? String(error);
	}
}

/**
 * Events the victim received through {@link listen}, in order.
 * @type {Array<*>}
 */
const heard = [];

/**
 * Subscribe the victim to `event`, recording what it receives.
 * @param {string} event - The event name.
 * @returns {void}
 * @example
 * listen("guest.ping");
 */
export function listen(event) {
	self.slothlet.event.on(event, (payload) => {
		heard.push(payload);
	});
}

/**
 * Emit `event` from the victim's code.
 * @param {string} event - The event name.
 * @param {*} payload - The payload.
 * @returns {*} What `emit` returned.
 * @example
 * shout("victim.ping", { n: 1 });
 */
export function shout(event, payload) {
	return self.slothlet.event.emit(event, payload);
}

/**
 * What the victim received through {@link listen}, cleared on read.
 * @returns {Array<*>} The payloads, in order.
 * @example
 * takeHeard();
 */
export function takeHeard() {
	return heard.splice(0);
}

/**
 * A `Map` of the victim's own kind, with a member and a method of its own.
 * @example
 * new Registry().lookup("k");
 */
export class Registry extends Map {
	constructor() {
		super([["k", 1]]);
		/** @type {{level: number}} */
		this.meta = { level: 0 };
	}

	/**
	 * @param {string} key - A key.
	 * @returns {*} What it holds under the key.
	 * @example
	 * new Registry().lookup("k"); // 1
	 */
	lookup(key) {
		return this.get(key);
	}
}

/**
 * Data objects the victim exports, each kind whose methods work only on the object itself.
 * @type {{cache: Map<string, *>, tags: Set<string>, when: Date, buffer: ArrayBuffer, bytes: Uint8Array, pattern: RegExp}}
 */
export const data = {
	cache: new Map([["cfg", { level: 1 }]]),
	tags: new Set(["a"]),
	when: new Date(0),
	buffer: new ArrayBuffer(8, { maxByteLength: 16 }),
	bytes: new Uint8Array([1, 2, 3]),
	pattern: /x/g,
	members: new Set([{ n: 0 }]),
	registry: new Registry()
};

/**
 * What the victim's data objects hold now, as the victim sees them.
 * @returns {Record<string, *>} A snapshot.
 * @example
 * dataState();
 */
export function dataState() {
	return {
		cache: [...data.cache.keys()].join(","),
		cfgLevel: data.cache.get("cfg")?.level,
		cacheProto: Object.getPrototypeOf(data.cache) === Map.prototype,
		tags: [...data.tags].join(","),
		when: data.when.getTime(),
		bufferLength: data.buffer.byteLength,
		bytes: [...data.bytes].join(","),
		lastIndexSource: data.pattern.source,
		patternExtra: data.pattern.extra,
		memberN: [...data.members][0].n,
		registryLevel: data.registry.meta.level,
		registryLookup: data.registry.lookup("k"),
		cacheOwnKeys: Object.getOwnPropertyNames(data.cache).join(",")
	};
}

/**
 * The victim changing its own data objects through `self`, as plain JS does, then putting them back.
 * @returns {Record<string, string>} Outcome of each change.
 * @example
 * changeOwnData();
 */
export function changeOwnData() {
	const own = self.victim.v.data;
	const out = {
		mapSet: attempt(() => own.cache.set("own", 1)),
		setAdd: attempt(() => own.tags.add("own")),
		dateSet: attempt(() => own.when.setTime(5)),
		bytesIndex: attempt(() => {
			own.bytes[0] = 9;
		})
	};
	data.cache.delete("own");
	data.tags.delete("own");
	data.when.setTime(0);
	data.bytes[0] = 1;
	return out;
}

/**
 * A list the victim exports frozen, whose elements it can still change.
 * @type {ReadonlyArray<*>}
 */
export const shelf = Object.freeze([{ n: 1 }, "S", 3]);

/**
 * A node the victim exports frozen, holding a member it can still change.
 * @type {{readonly inner: {n: number}}}
 */
export const sealedBox = Object.freeze({ inner: { n: 1 } });

/**
 * A list the victim exports frozen, whose element holds a member it can still change.
 * @type {ReadonlyArray<{inner: {n: number}}>}
 */
export const deepShelf = Object.freeze([{ inner: { n: 1 } }]);

/**
 * A member a function the victim holds frozen hands back.
 * @type {{n: number}}
 */
export const box = { n: 1 };

/**
 * A list the victim exports frozen, holding a function that hands back one of its nodes, read through `self`.
 * @type {ReadonlyArray<function(): object>}
 */
export const toolShelf = Object.freeze([() => self.victim.v.box]);

/**
 * What the members the victim holds frozen hold now, as the victim sees them.
 * @returns {{shelf: string, inner: string, deep: string, box: string}} Each member, as JSON.
 * @example
 * frozenState(); // { shelf: '{"n":1}', inner: '{"n":1}', deep: '{"n":1}', box: '{"n":1}' }
 */
export function frozenState() {
	return {
		shelf: JSON.stringify(shelf[0]),
		inner: JSON.stringify(sealedBox.inner),
		deep: JSON.stringify(deepShelf[0].inner),
		box: JSON.stringify(box)
	};
}
