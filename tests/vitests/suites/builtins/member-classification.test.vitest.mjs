/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/builtins/member-classification.test.vitest.mjs
 *	@Date: 2026-11-30T21:20:33-08:00 (1796102433)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T00:46:50-08:00 (1796114810)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The family files say which built-in members are wrapped, and the running Node agrees.
 *
 * @description
 * Each member of each brand family is called on a Proxy over a real instance whose traps log (the classification of
 * design 981-v4 B3.2): `brand` (refuses before any trap runs), `answers` (returns without consulting the receiver, but
 * not the instance's answer), `generic` (reads through the traps). The family files under
 * `src/lib/patches/builtins/` must list every `brand` and `answers` member as wrapped (`answers` with the
 * `"classifier"` access class), never wrap a `generic` one, and list every `generic` method in `generic`. A Node
 * upgrade that changes a member's behaviour fails here instead of leaving a silent gap.
 *
 * Contract (CONTRACTS.md, lane R): `src/lib/patches/builtins/index.mjs` default-exports an array of the family files'
 * default exports (arrays of host entries); a host entry is `{ host, wrap?, getters?, generic?, others? }`, symbol
 * keys as well-known symbols (or the strings `"Symbol.iterator"` / `"@@iterator"`); an own member no list names is
 * wrapped on a `.prototype` host unless `others: "leave"`. `"TypedArray.prototype"` is accepted for
 * `"%TypedArray%.prototype"`.
 * @module tests/vitests/suites/builtins/member-classification
 */

import { describe, it, expect, beforeAll } from "vitest";
import { importInternal } from "../../setup/internal-resolve.mjs";
import { rowsModule } from "../../setup/builtin-brand-harness.mjs";

const rows = await rowsModule();

/** Every prototype family the design wraps members of. */
const HOSTS = Object.values(rows.SUITES)
	.flat()
	.filter((entry) => entry.call !== "arg0");

/**
 * Collect family objects from the index module's exports.
 * @param {object} index - The module namespace.
 * @returns {Array<object>} Family objects.
 */
function familiesOf(index) {
	const found = [];
	const visit = (value, depth) => {
		if (value === null || typeof value !== "object" || depth > 2) return;
		if (typeof value.host === "string") {
			found.push(value);
			return;
		}
		for (const item of Array.isArray(value) ? value : Object.values(value)) visit(item, depth + 1);
	};
	for (const value of Object.values(index)) visit(value, 0);
	return found;
}

/**
 * The class a list gives a key, under any accepted spelling.
 * @param {object|undefined} list - `wrap` or `getters`.
 * @param {string} name - The key's name (`"[Symbol.iterator]"` for a symbol).
 * @returns {string|undefined} The class.
 */
function classIn(list, name) {
	if (!list) return undefined;
	const key = rows.keyOf(name);
	// Own keys only: a plain object's inherited `toString` is not a listed class.
	const own = (k) => (Object.hasOwn(list, k) ? list[k] : undefined);
	if (typeof key === "symbol") return own(key) ?? own(`Symbol.${key.description.slice(7)}`) ?? own(`@@${key.description.slice(7)}`);
	return own(name);
}

/**
 * Whether a family's `generic` list names a key.
 * @param {object} family - The family entry.
 * @param {string} name - The key's name.
 * @returns {boolean} Whether it does.
 */
function inGeneric(family, name) {
	const key = rows.keyOf(name);
	const spellings = typeof key === "symbol" ? [key, `Symbol.${key.description.slice(7)}`, `@@${key.description.slice(7)}`] : [name];
	return (family.generic ?? []).some((listed) => spellings.includes(listed));
}

/**
 * The class a family gives a key: listed, or wrapped by default (`others`), or `undefined` when left alone.
 * @param {object} family - The family entry.
 * @param {{name: string, getter: boolean}} c - The key.
 * @returns {string|undefined} The class, `"(default)"` when wrapped by default.
 */
function wrappedAs(family, c) {
	const listed = classIn(c.getter ? family.getters : family.wrap, c.name);
	if (listed !== undefined) return listed;
	if (inGeneric(family, c.name)) return undefined;
	const others = family.others ?? (family.host.endsWith(".prototype") && family.host !== "Object.prototype" ? "wrap" : "leave");
	return others === "wrap" ? "(default)" : undefined;
}

let families = [];
let loadError = null;

beforeAll(async () => {
	try {
		families = familiesOf(await importInternal("patches/builtins/index.mjs"));
	} catch (error) {
		loadError = error;
	}
});

describe.each(HOSTS)("member classification > $label", (entry) => {
	/**
	 * The family file for this host.
	 * @returns {object} The family object.
	 */
	function familyFile() {
		expect(loadError).toBeNull();
		const family = families.find(
			(candidate) =>
				candidate.host === entry.label || (entry.label === "%TypedArray%.prototype" && candidate.host === "TypedArray.prototype")
		);
		expect(family, `no family file for ${entry.label}`).toBeDefined();
		return family;
	}

	const host = entry.host();
	const keys = Reflect.ownKeys(host).filter((key) => key !== "constructor");
	const classes = keys.map((key) => {
		const name = rows.keyName(key);
		const descriptor = Reflect.getOwnPropertyDescriptor(host, key);
		if (typeof descriptor.value !== "function" && typeof descriptor.get !== "function") return { name, cls: "data", getter: false };
		return { name, cls: rows.classify(entry, name), getter: typeof descriptor.get === "function" };
	});

	it.each(classes.filter((c) => c.cls === "brand").map((c) => [c.name, c]))("wraps %s (refuses a Proxy before any trap)", (_name, c) => {
		const family = familyFile();
		const listed = wrappedAs(family, c);
		expect(listed, `${entry.label}.${c.name}`).toBeDefined();
		expect(listed).not.toBe("classifier");
	});

	it.each(classes.filter((c) => c.cls === "answers").map((c) => [c.name, c]))(
		"wraps %s as a classifier (answers without the receiver)",
		(_name, c) => {
			const family = familyFile();
			expect(wrappedAs(family, c), `${entry.label}.${c.name}`).toBe("classifier");
		}
	);

	/**
	 * The members a family wraps although the language classifies them as reading through the receiver: through a
	 * view they are held to the view's own rule of which members change the object, so a brand call answers as the
	 * member path does. A regular expression's `test`, `Symbol.match` and `Symbol.replace` — which the language's
	 * `match`, `replace` and `replaceAll` read it by — move `lastIndex` as using a global or sticky expression does,
	 * so the view decides whether calling one is a read or a write. Its `Symbol.split`, `Symbol.search` and
	 * `Symbol.matchAll` never change the expression — a `split` and a `matchAll` run on a fresh matcher, a `search`
	 * puts `lastIndex` back — so they are wrapped as reads, on the `Symbol`, brand and string forms alike.
	 * @type {ReadonlySet<string>}
	 */
	const wrappedThroughReceiver = new Set(
		entry.label === "RegExp.prototype"
			? ["RegExp.prototype.test", "RegExp.prototype.[Symbol.match]", "RegExp.prototype.[Symbol.replace]"]
			: []
	);

	/** The regular expression's `Symbol` members the family wraps as reads, since they never change the expression. */
	const wrappedAsReads = new Set(
		entry.label === "RegExp.prototype"
			? ["RegExp.prototype.[Symbol.matchAll]", "RegExp.prototype.[Symbol.search]", "RegExp.prototype.[Symbol.split]"]
			: []
	);

	it.each(
		classes
			.filter(
				(c) =>
					c.cls === "generic" && !wrappedThroughReceiver.has(`${entry.label}.${c.name}`) && !wrappedAsReads.has(`${entry.label}.${c.name}`)
			)
			.map((c) => [c.name, c])
	)("leaves %s unwrapped (reads through the receiver)", (_name, c) => {
		const family = familyFile();
		expect(wrappedAs(family, c), `${entry.label}.${c.name}`).toBeUndefined();
	});

	it.each(classes.filter((c) => c.cls === "generic" && wrappedThroughReceiver.has(`${entry.label}.${c.name}`)).map((c) => [c.name, c]))(
		"wraps %s (through a view the view's own rule decides the call)",
		(_name, c) => {
			const family = familyFile();
			expect(wrappedAs(family, c), `${entry.label}.${c.name}`).toBe("write");
		}
	);

	it.each(classes.filter((c) => c.cls === "generic" && wrappedAsReads.has(`${entry.label}.${c.name}`)).map((c) => [c.name, c]))(
		"wraps %s as a read (it never changes the expression, whatever flags it has)",
		(_name, c) => {
			const family = familyFile();
			expect(wrappedAs(family, c), `${entry.label}.${c.name}`).toBe("read");
		}
	);
});
