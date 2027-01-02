/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_listing_hide/reader.mjs
 *	@Date: 2026-12-26T10:14:48-08:00 (1798308888)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:37:43-08:00 (1798825063)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The reader whose listing calls and direct reads are permission-gated (#2454).
 * @module api_test_listing_hide/reader
 */

import util from "node:util";
import { self } from "@cldmv/slothlet/runtime";

export const keysRoot = () => Object.keys(self);
export const keysData = () => Object.keys(self.data);
export const keysNested = () => Object.keys(self.data.nested);
export const jsonSelf = () => JSON.stringify(self);
export const jsonData = () => JSON.stringify(self.data);
export const jsonNested = () => JSON.stringify(self.data.nested);
export const keysSlothlet = () => Object.keys(self.slothlet);
export const readSlothletEnv = () => self.slothlet.env.PATH;
export const readSlothletVersion = () => self.slothlet.version;
export const keysEnv = () => Object.keys(self.slothlet.env);
export const jsonEnv = () => JSON.stringify(self.slothlet.env);
export const readEnvPath = () => self.slothlet.env.PATH;
export const readEnvHome = () => self.slothlet.env.HOME;
export const keysPlain = () => Object.keys(self.data.plain);
export const jsonPlain = () => JSON.stringify(self.data.plain);

/** Each way of listing or probing an object, by name. `has` and `desc` are asked about the given names. */
const OPS = {
	keys: (o) => Object.keys(o),
	forin: (o) => {
		const keys = [];
		for (const key in o) keys.push(key);
		return keys;
	},
	ownKeys: (o) => Reflect.ownKeys(o).map(String),
	spread: (o) => Object.keys({ ...o }),
	entries: (o) => Object.entries(o).map(([key]) => key),
	json: (o) => JSON.stringify(o),
	inspect: (o) => util.inspect(o, { depth: 0, breakLength: Infinity }),
	has: (o, names) => names.filter((name) => name in o),
	desc: (o, names) => names.filter((name) => Object.getOwnPropertyDescriptor(o, name) !== undefined)
};

/**
 * Runs one listing operation on the object at a dotted path of `self`.
 * @param {string} path - Dotted path under `self`, empty for `self`.
 * @param {string} name - The operation.
 * @param {string[]} [names] - The names `has` and `desc` are asked about.
 * @returns {unknown} The answer, or `THROWS <code>`.
 */
export const op = (path, name, names = []) => {
	try {
		const target = path === "" ? self : path.split(".").reduce((o, key) => o[key], self);
		return OPS[name](target, names);
	} catch (error) {
		return `THROWS ${error.code}`;
	}
};

/** The handler the event uses subscribe and remove. */
const listener = () => {};

/** One call of each member a built-in allow opens. */
const BUILTIN_USES = {
	same: () => self.slothlet.same(self.data, self.data),
	node: () => typeof self.slothlet.node(self.reader),
	caller: () => typeof self.slothlet.metadata.caller(),
	self: () => typeof self.slothlet.metadata.self(),
	list: () => typeof self.slothlet.hook.list(),
	hookOn: () => typeof self.slothlet.hook.on("data.fn:before", listener),
	on: () => typeof self.slothlet.event.on("listing-hide:on", listener),
	once: () => typeof self.slothlet.event.once("listing-hide:once", listener),
	off: () => typeof self.slothlet.event.off("listing-hide:on", listener),
	emit: () => typeof self.slothlet.event.emit("listing-hide:emit", 1)
};

/**
 * Uses each member a built-in allow opens.
 * @returns {Record<string, unknown>} The answer of each use, or `THROWS <code>`.
 */
export const uses = () =>
	Object.fromEntries(
		Object.entries(BUILTIN_USES).map(([name, use]) => {
			try {
				return [name, use()];
			} catch (error) {
				return [name, `THROWS ${error.code}`];
			}
		})
	);
