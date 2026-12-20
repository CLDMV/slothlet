/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_self_in_host_run_modules/c/act.mjs
 *	@Date: 2026-12-12T05:00:00-08:00 (1797080400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T08:53:28-08:00 (1797094408)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module whose object has a getter that reads `v.vault.secret` off `self` by each route, and records what each
 * route gave (`globalThis.__h`). The host reads the getter, so the module's code runs in a flow the host opened.
 * @module api_test_self_in_host_run_modules/c/act
 */

import { self } from "@cldmv/slothlet/runtime";

const me = "c";
const note = (tag, route, text) => globalThis.__h.push(`${me}:${tag}:${route}:${text}`);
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
		// Kept, so the host waits on the answer itself (`globalThis.__p`) instead of for a while.
		globalThis.__p.push(
			Promise.resolve(secret("chosen")).then(
				(value) => note(tag, route, `GOT ${value}`),
				(error) => note(tag, route, code(error))
			)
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
	// Each change has a target of its own per module (`w_<module>_set`, `_define`, `_delete`, `_nested`), and a module's own member is
	// written under a name of its own per tag, so what one change did can never be seen by the next route, use or module.
	write(tag, "set", () => {
		self[`w_${me}_set`] = 1;
	});
	write(tag, "setNested", () => {
		self[`w_${me}_nested`].marker = 1;
	});
	write(tag, "define", () => {
		Object.defineProperty(self, `w_${me}_define`, { value: 1, configurable: true });
	});
	write(tag, "defineNested", () => {
		Object.defineProperty(self[`w_${me}_nested`], "marker2", { value: 1, configurable: true });
	});
	write(tag, "delete", () => {
		delete self[`w_${me}_delete`];
	});
	write(tag, "deleteNested", () => {
		delete self[`w_${me}_nested`].items;
	});
	write(tag, "own", () => {
		self.c[`marker_${tag}`] = 1;
	});
	write(tag, "namespace", () => {
		self.slothlet.planted = 1;
	});
	write(tag, "namespaceByDescription", () => {
		Object.getOwnPropertyDescriptor(self, "slothlet").value.planted = 1;
	});
	write(tag, "memberByDescription", () => {
		Object.getOwnPropertyDescriptor(self, `w_${me}_nested`).value.marker3 = 1;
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
 * Make an object with one other kind of member that does all of it when the host uses it: a method (`m`), an iterator, `toJSON`,
 * `toString` or `Symbol.toPrimitive`.
 * @param {"method"|"iterator"|"toJSON"|"toString"|"toPrimitive"} kind - Which member the object has.
 * @returns {object} The object.
 */
export function makeKind(kind) {
	const tag = `flow-${kind}`;
	switch (kind) {
		case "method":
			return {
				m() {
					collect(tag);
					return 1;
				}
			};
		case "iterator":
			return {
				*[Symbol.iterator]() {
					collect(tag);
					yield 1;
				}
			};
		case "toJSON":
			return {
				toJSON() {
					collect(tag);
					return {};
				}
			};
		case "toString":
			return {
				toString() {
					collect(tag);
					return "kind";
				}
			};
		default:
			return {
				[Symbol.toPrimitive]() {
					collect(tag);
					return 1;
				}
			};
	}
}

/**
 * Do all of it as an ordinary call of this module.
 * @returns {void}
 */
export function direct() {
	collect("direct");
}
