/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_getter_twin/guest/probe.mjs
 *	@Date: 2026-12-12T14:19:11-08:00 (1797113951)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T14:19:11-08:00 (1797113951)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module that reads a member of another module by every route and reports each outcome, so the
 * answers for two members of the same shape can be compared.
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * Run a step and report its outcome.
 * @param {function(): *} step - The step.
 * @returns {*} The step's result, or the code of the error it was refused with.
 */
function attempt(step) {
	try {
		return step();
	} catch (error) {
		return error?.code ?? error?.name ?? String(error);
	}
}

/**
 * The value at a dotted path of `self`.
 * @param {string} path - The path.
 * @returns {*} The value.
 */
function at(path) {
	let node = self;
	for (const part of path.split(".")) node = node[part];
	return node;
}

/**
 * A value as plain data: a function is marked, an object lists its keys in order with each member's own outcome.
 * @param {*} value - The value.
 * @param {number} [depth] - How deep it is.
 * @returns {*} The plain form.
 */
function norm(value, depth = 0) {
	if (typeof value === "function") return "[fn]";
	if (value === undefined) return "[undefined]";
	if (value === null || typeof value !== "object") return value;
	if (depth > 5) return "[deep]";
	if (Array.isArray(value)) {
		const out = [];
		for (let i = 0; i < value.length; i++) out.push(attempt(() => norm(value[i], depth + 1)));
		return out;
	}
	const out = {};
	for (const key of Object.keys(value).sort()) out[key] = attempt(() => norm(value[key], depth + 1));
	return out;
}

/**
 * A member below an object by its dotted path, read one segment at a time.
 * @param {object} object - The object.
 * @param {string} name - The member's path below it.
 * @returns {*} The value.
 */
function below(object, name) {
	let value = object;
	for (const part of name.split(".")) value = value[part];
	return value;
}

/**
 * Call a member below an object by its dotted path, as a method of the object it is read off.
 * @param {object} object - The object.
 * @param {string} name - The member's path below it.
 * @returns {*} What it returned.
 */
function callBelow(object, name) {
	const parts = name.split(".");
	const last = parts.pop();
	return below(object, parts.join("."))[last]();
}

/**
 * Read every route of an object.
 * @param {function(): object} head - Reads the object.
 * @param {Array<string>} names - Member paths below it to read one by one.
 * @param {Array<string>} calls - Member paths below it to call.
 * @returns {object} The outcome of each route.
 */
function everyRoute(head, names, calls) {
	const out = {};
	out.read = attempt(() => norm(head()));
	out.keys = attempt(() => Object.keys(head()).sort());
	out.values = attempt(() => Object.values(head()).map((value) => norm(value)));
	out.entries = attempt(() => Object.entries(head()).map(([key, value]) => [key, norm(value)]));
	out.spread = attempt(() => norm({ ...head() }));
	out.assign = attempt(() => norm(Object.assign({}, head())));
	out.fromEntries = attempt(() => norm(Object.fromEntries(Object.entries(head()))));
	out.json = attempt(() => JSON.stringify(head()));
	out.ownKeys = attempt(() => Reflect.ownKeys(head()).map(String).sort());
	out.forIn = attempt(() => {
		const seen = [];
		for (const key in head()) seen.push(key);
		return seen.sort();
	});
	out.has = attempt(() => ["s", "fn", "sub", "inner", "zz"].map((key) => key in head()));
	out.hasOwn = attempt(() => ["s", "fn", "sub", "inner", "zz"].map((key) => Object.hasOwn(head(), key)));
	out.heir = attempt(() => {
		const heir = Object.create(head());
		return [heir.s, norm(heir.sub)];
	});
	out.descriptors = attempt(() => {
		const all = Object.getOwnPropertyDescriptors(head());
		return Object.keys(all)
			.sort()
			.map((key) => [key, all[key].enumerable, all[key].writable, "value" in all[key] ? norm(all[key].value) : "[accessor]"]);
	});
	out.describe = {};
	for (const key of ["s", "fn", "sub", "inner"]) {
		out.describe[key] = attempt(() => {
			const described = Object.getOwnPropertyDescriptor(head(), key);
			return described === undefined ? "[none]" : [described.enumerable, described.writable, "value" in described ? norm(described.value) : "[accessor]"];
		});
	}
	out.names = {};
	for (const name of names) out.names[name] = attempt(() => norm(below(head(), name)));
	out.calls = {};
	for (const name of calls) out.calls[name] = attempt(() => callBelow(head(), name));
	return out;
}

/**
 * Read every route of an object by its path.
 * @param {string} path - The object's path.
 * @param {Array<string>} names - Member paths below it to read one by one.
 * @param {Array<string>} calls - Member paths below it to call.
 * @returns {object} The outcome of each route.
 */
export function battery(path, names, calls) {
	return everyRoute(() => at(path), names, calls);
}

let kept = null;

/**
 * Keep what another module kept from its own read and handed on.
 * @returns {string} Whether it worked.
 */
export function keepFromPeer() {
	return attempt(() => {
		kept = self.peer.stash.hand();
		return "kept";
	});
}

/**
 * Read every route of the object kept from another module.
 * @param {Array<string>} names - Member paths below it to read one by one.
 * @param {Array<string>} calls - Member paths below it to call.
 * @returns {object} The outcome of each route.
 */
export function keptBattery(names, calls) {
	return everyRoute(() => kept, names, calls);
}

/**
 * Write a member of the object at a path and read it back.
 * @param {string} path - The object's path.
 * @param {string} key - The member.
 * @param {*} value - What to write.
 * @returns {*} What the member reads as afterwards, or the code of the refusal.
 */
export function put(path, key, value) {
	return attempt(() => {
		at(path)[key] = value;
		return at(path)[key];
	});
}

/**
 * Read every route of a list by its path.
 * @param {string} path - The list's path.
 * @returns {object} The outcome of each route.
 */
export function listBattery(path) {
	const head = at.bind(null, path);
	const out = {};
	out.read = attempt(() => norm(head()));
	out.length = attempt(() => head().length);
	out.keys = attempt(() => Object.keys(head()));
	out.map = attempt(() => head().map((item) => item.name));
	out.mapSafe = attempt(() => head().map((item) => attempt(() => item.name)));
	out.filter = attempt(() => head().filter((item) => item.name !== "b").map((item) => item.name));
	out.slice = attempt(() => head().slice(0, 2).map((item) => item.name));
	out.forEach = attempt(() => {
		const seen = [];
		head().forEach((item) => seen.push(item.name));
		return seen;
	});
	out.forOf = attempt(() => {
		const seen = [];
		for (const item of head()) seen.push(attempt(() => item.name));
		return seen;
	});
	out.from = attempt(() => Array.from(head(), (item) => attempt(() => item.name)));
	out.find = attempt(() => head().find((item) => attempt(() => item.name) === "c")?.name);
	out.entries = attempt(() => [...head().entries()].map(([index, item]) => [index, attempt(() => item.name)]));
	out.json = attempt(() => JSON.stringify(head()));
	out.spread = attempt(() => norm([...head()]));
	out.elements = {};
	for (let i = 0; i < 3; i++) {
		out.elements[i] = attempt(() => head()[i].name);
		out.elements[`call${i}`] = attempt(() => head()[i].fn?.());
	}
	return out;
}

/**
 * Read a function member and hand it to another module, which runs it.
 * @param {string} path - The function's path.
 * @returns {*} What the other module reports.
 */
export function handOn(path) {
	return attempt(() => {
		const fn = at(path);
		return self.peer.stash.run(fn);
	});
}

/**
 * Read a member by its path.
 * @param {string} path - The path.
 * @returns {*} The value as plain data, or the code of the refusal.
 */
export function read(path) {
	return attempt(() => norm(at(path)));
}
