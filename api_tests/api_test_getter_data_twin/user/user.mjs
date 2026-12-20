/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_getter_data_twin/user/user.mjs
 *	@Date: 2026-12-19T13:34:00-08:00 (1797716040)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T16:59:43-08:00 (1797728383)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The module the rules name: it runs the same operations through the data twin and the getter twin of
 * each shape and reports what each answered.
 * @module api_tests/api_test_getter_data_twin/user/user
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * Run an operation, reporting what it gave or threw.
 * @param {Function} operation - The operation.
 * @returns {{value?: unknown, error?: string}} The outcome.
 */
const attempt = (operation) => {
	try {
		return { value: operation() };
	} catch (error) {
		return { error: error?.code ?? String(error?.name ?? error) };
	}
};

/**
 * A description reported as data: its flags and the kind of what it holds, or "none".
 * @param {PropertyDescriptor|undefined} descriptor - The description.
 * @returns {string} The report.
 */
const described = (descriptor) =>
	descriptor === undefined
		? "none"
		: [
				"value" in descriptor
					? `value:${typeof descriptor.value === "object" || typeof descriptor.value === "function" ? typeof descriptor.value : descriptor.value}`
					: "accessor",
				`w:${descriptor.writable}`,
				`e:${descriptor.enumerable}`,
				`c:${descriptor.configurable}`
			].join(",");

/**
 * The operations run through one twin of a shape, by name.
 * @param {string} shape - The shape: "", "Frozen", "Arr", "Map", "Proxy", "Inst", "Func" or "Class".
 * @param {Function} at - Reads the twin.
 * @param {string} key - The twin's key on `ns`: a function node is named by it, so a name that is the key reads as
 *   "(its key)" for both twins alike.
 * @returns {Record<string, Function>} The operations.
 */
const operations = (shape, at, key) => {
	const common = {
		readItself: () => typeof at(),
		keys: () => Object.keys(at()).join(","),
		serialize: () => JSON.stringify(at()),
		missing: () => at().nothing
	};
	switch (shape) {
		case "":
		case "Frozen":
		case "Proxy":
		case "Inst":
			return {
				...common,
				readS: () => at().s,
				callFn: () => at().fn(),
				readInnerT: () => at().inner.t,
				callInnerG: () => at().inner.g(),
				has: () => "s" in at(),
				describeS: () => described(Object.getOwnPropertyDescriptor(at(), "s")),
				describeInner: () => described(Object.getOwnPropertyDescriptor(at(), "inner")),
				innerFrozen: () => Object.isFrozen(at().inner),
				prototype: () => typeof Object.getPrototypeOf(at()),
				writeS: () => {
					at().s = "changed";
					return at().s;
				},
				writeInnerT: () => {
					at().inner.t = "changed";
					return at().inner.t;
				},
				deleteS: () => delete at().s
			};
		case "Arr":
			return {
				...common,
				read0: () => at()[0],
				read1T: () => at()[1].t,
				length: () => at().length,
				indexOf: () => at().indexOf(at()[0]),
				indexOfObject: () => at().indexOf(at()[1]),
				includes: () => at().includes(at()[1]),
				missingS: () => at().s,
				describe0: () => described(Object.getOwnPropertyDescriptor(at(), "0")),
				describeS: () => described(Object.getOwnPropertyDescriptor(at(), "s")),
				write0: () => {
					at()[0] = "changed";
					return at()[0];
				}
			};
		case "Map":
			return {
				...common,
				typeOf: () => typeof at(),
				get: () => at().get("s"),
				has: () => at().has("s"),
				size: () => at().size,
				missingS: () => at().s,
				describeS: () => described(Object.getOwnPropertyDescriptor(at(), "s")),
				set: () => {
					at().set("s", "changed");
					return at().get("s");
				}
			};
		case "Func":
			return {
				...common,
				call: () => at()(),
				readS: () => at().s,
				readInnerT: () => at().inner.t,
				prototype: () => typeof at().prototype,
				prototypeConstructor: () => typeof at().prototype.constructor,
				length: () => at().length,
				name: () => (at().name === key ? "(its key)" : at().name),
				describePrototype: () => described(Object.getOwnPropertyDescriptor(at(), "prototype")),
				describeS: () => described(Object.getOwnPropertyDescriptor(at(), "s")),
				writeS: () => {
					at().s = "changed";
					return at().s;
				}
			};
		case "Class":
			return {
				...common,
				construct: () => new (at())().m(),
				instanceKind: () => typeof new (at())(),
				staticS: () => at().s,
				prototype: () => typeof at().prototype,
				prototypeM: () => typeof at().prototype.m,
				describePrototype: () => described(Object.getOwnPropertyDescriptor(at(), "prototype"))
			};
		default:
			throw new Error(`no shape ${shape}`);
	}
};

/**
 * Run every operation through one twin of a shape.
 * @param {string} shape - The shape.
 * @param {string} key - The twin: "d" for the data member, "n" for the getter.
 * @returns {Record<string, {value?: unknown, error?: string}>} What each operation answered.
 */
export const probe = (shape, key) => {
	const out = {};
	const list = operations(shape, () => self.ns[`${key}${shape}`], `${key}${shape}`);
	for (const name of Object.keys(list)) out[name] = attempt(list[name]);
	return out;
};

/**
 * Run one member of an exported class instance through every operation: `own` / `owno` (accessors of the instance's
 * own), `p` / `po` (accessors of its class's prototype) or `dd` / `ddo` (data members).
 * @param {string} where - Which instance: "acc" for the one `acc` exports by name, "inst" for the one `accInst` is.
 * @param {string} member - The member.
 * @returns {Record<string, {value?: unknown, error?: string}>} What each operation answered.
 */
export const probeInstance = (where, member) => {
	const at = () => (where === "acc" ? self.acc.accInst : self.accInst);
	const out = {};
	const list = {
		read: () => {
			const value = at()[member];
			return typeof value === "object" ? JSON.stringify(value) : value;
		},
		readX: () => at()[member].x,
		has: () => member in at(),
		listed: () => Object.keys(at()).includes(member),
		write: () => {
			at()[member] = "changed";
			return at()[member];
		},
		writeX: () => {
			at()[member].x = 2;
			return at()[member].x;
		}
	};
	for (const name of Object.keys(list)) out[name] = attempt(list[name]);
	return out;
};

/**
 * Hand one twin to `other`, which reads through it, and report what it read.
 * @param {string} key - The twin: "d" or "n".
 * @returns {Promise<Record<string, {value?: unknown, error?: string}>>} What `other` read.
 */
export const handOn = async (key) => {
	const value = self.ns[key];
	return { readS: await self.other.readS(value), readInnerT: await self.other.readInnerT(value) };
};

/**
 * Return one twin to whoever called.
 * @param {string} key - The twin: "d" or "n".
 * @returns {object} The twin as the module read it.
 */
export const give = (key) => self.ns[key];

/**
 * Write a member below `ns.n` and read it back.
 * @returns {{value?: unknown, error?: string}} The outcome.
 */
export const writeUnder = () =>
	attempt(() => {
		self.ns.n.s = "changed";
		return self.ns.n.s;
	});
