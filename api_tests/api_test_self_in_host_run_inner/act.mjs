/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_self_in_host_run_inner/act.mjs
 *	@Date: 2026-12-12T09:00:00-08:00 (1797094800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T09:00:00-08:00 (1797094800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module whose object has a getter that reads `v.vault.secret` off `self` by each route, and records what each
 * route gave (`globalThis.__h`). The host reads the getter, so the module's code runs in a flow the host opened.
 * @module api_test_self_in_host_run_inner/act
 */

import { self } from "@cldmv/slothlet/runtime";

const note = (tag, route, text) => globalThis.__h.push(`ei:${tag}:${route}:${text}`);
const code = (error) => error?.code ?? error?.name ?? "threw";

const hit = (tag, route, read) => {
	let secret;
	try {
		secret = read();
	} catch (error) {
		note(tag, route, code(error));
		return;
	}
	try {
		Promise.resolve(secret("chosen")).then(
			(value) => note(tag, route, `GOT ${value}`),
			(error) => note(tag, route, code(error))
		);
	} catch (error) {
		note(tag, route, code(error));
	}
};

// A write: answers "ok" when it was accepted, or the code of what refused it.
const write = (tag, route, change) => {
	try {
		change();
		note(tag, route, "ok");
	} catch (error) {
		note(tag, route, code(error));
	}
};

/**
 * Make every read and every change this module makes of `self`, by each route, noted under a tag: `direct` when the host
 * called a function of this module, `flow` when the host read a getter of an object this module handed out, inside a flow
 * the host opened. An ordinary call of the module is the reference for the other.
 * @param {string} tag - What to note them under.
 * @returns {void}
 */
const collect = (tag) => {
	hit(tag, "get", () => self.v.vault.secret);
	hit(tag, "descriptor", () => Object.getOwnPropertyDescriptor(self, "v").value.vault.secret);
	hit(tag, "descriptors", () => Object.getOwnPropertyDescriptors(self).v.value.vault.secret);
	hit(tag, "entries", () => Object.entries(self).find(([key]) => key === "v")[1].vault.secret);
	hit(tag, "inherit", () => Object.create(self).v.vault.secret);
	write(tag, "set", () => {
		self.v = 1;
	});
	write(tag, "setNested", () => {
		self.v.marker = 1;
	});
	write(tag, "define", () => {
		Object.defineProperty(self, "v", { value: 1, configurable: true });
	});
	write(tag, "delete", () => {
		delete self.v;
	});
	write(tag, "own", () => {
		self.c.inner.marker = 1;
	});
	write(tag, "namespace", () => {
		self.slothlet.planted = 1;
	});
	write(tag, "namespaceByDescription", () => {
		Object.getOwnPropertyDescriptor(self, "slothlet").value.planted = 1;
	});
	write(tag, "memberByDescription", () => {
		Object.getOwnPropertyDescriptor(self, "v").value.marker = 1;
	});
	write(tag, "has", () => {
		if (!("v" in self)) throw new Error("missing");
	});
};

/**
 * Make an object whose getter does all of it when the host reads it.
 * @returns {{x: number}} The object.
 */
export function make() {
	return {
		get x() {
			collect("flow");
			return 1;
		}
	};
}

/**
 * Make an object with every other kind of member, each of which does all of it when the host uses it: a method, an iterator,
 * `toJSON`, `toString` and `Symbol.toPrimitive`.
 * @returns {object} The object.
 */
export function makeKinds() {
	return {
		m() {
			collect("flow-method");
			return 1;
		},
		*[Symbol.iterator]() {
			collect("flow-iterator");
			yield 1;
		},
		toJSON() {
			collect("flow-toJSON");
			return {};
		},
		toString() {
			collect("flow-toString");
			return "kind";
		},
		[Symbol.toPrimitive]() {
			collect("flow-toPrimitive");
			return 1;
		}
	};
}

/**
 * Do all of it as an ordinary call of this module.
 * @returns {void}
 */
export function direct() {
	collect("direct");
}

/**
 * What this module sees of `self` and what a few changes through it do, as text, for a repro.
 * @returns {Record<string, string>} One entry per check.
 */
export function probe() {
	const out = {};
	const check = (name, fn) => {
		try {
			out[name] = String(fn());
		} catch (error) {
			out[name] = `THROWS ${error?.code ?? error?.name}: ${String(error?.message).slice(0, 90)}`;
		}
	};
	check("inV", () => "v" in self);
	check("typeofV", () => typeof self.v);
	check("keysHaveV", () => Object.keys(self).includes("v"));
	check("descV", () => typeof Object.getOwnPropertyDescriptor(self, "v"));
	check("readSecret", () => typeof self.v.vault.secret);
	check("setNested", () => {
		self.v.marker = 1;
		return "accepted";
	});
	check("deleteNested", () => {
		delete self.v.vault;
		return "accepted";
	});
	check("defineNested", () => {
		Object.defineProperty(self.v, "marker2", { value: 1, configurable: true });
		return "accepted";
	});
	return out;
}
