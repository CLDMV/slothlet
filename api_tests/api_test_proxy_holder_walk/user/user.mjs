/**
 * @fileoverview The module the rules name: it lists, describes, serializes and reads, in the order asked.
 * @module api_tests/api_test_proxy_holder_walk/user/user
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * Run an operation, reporting what it gave or the code it threw.
 * @param {Function} operation - The operation.
 * @returns {*} The answer or the code.
 */
const attempt = (operation) => {
	try {
		return operation();
	} catch (error) {
		return error?.code ?? String(error);
	}
};

/**
 * Read the built-in and what stands beside it.
 * @returns {object} Each answer.
 */
export const builtin = () => ({
	entry: attempt(() => self.bi.get("s")),
	below: attempt(() => self.bi.extra.v),
	word: attempt(() => self.bi.word),
	keys: attempt(() => Object.keys(self.bi).join()),
	described: attempt(() => Object.getOwnPropertyDescriptor(self.bi, "word")?.value ?? "none")
});

/** The operations on one shape, by name. */
const OPERATIONS = {
	list: (key) => Object.keys(self.own[key]).join(),
	spread: (key) => Object.keys({ ...self.own[key] }).join(),
	json: (key) => JSON.stringify(self.own[key]),
	parentJson: () => JSON.stringify(self.own),
	name: (key) => [self.own[key].name, Object.getOwnPropertyDescriptor(self.own[key], "name")?.value].join(),
	length: (key) => [self.own[key].length, Object.getOwnPropertyDescriptor(self.own[key], "length")?.value].join(),
	fixed: (key) => [self.own[key].fixed, Object.getOwnPropertyDescriptor(self.own[key], "fixed")?.value].join(),
	read: (key) => self.own[key].s,
	readBelow: (key) => self.own[key].inner.t,
	describe: (key) => Object.getOwnPropertyDescriptor(self.own[key], "s")?.value ?? "none"
};

/**
 * Run operations on one shape, in order.
 * @param {string} key - "p", "g" or "o".
 * @param {string[]} names - The operations.
 * @returns {Array<*>} The answers, in order.
 */
export const walk = (key, names) => names.map((name) => attempt(() => OPERATIONS[name](key)));

/**
 * Delete a member beside the built-in.
 * @returns {*} The answer.
 */
export const dropWord = () => attempt(() => delete self.bi.word);

/**
 * Describe and list the counter, wait for a change from outside, then read it.
 * @param {function(): Promise<void>} changed - Settles once the change is made.
 * @returns {Promise<object>} What the run read before and after.
 */
export const describeThenRead = async (changed) => {
	const described = typeof Object.getOwnPropertyDescriptor(self.st, "bump")?.value;
	const keys = Object.keys(self.st).filter((key) => key === "bump" || key === "count");
	await changed();
	return { described, listed: keys.sort().join(), count: self.st.count, below: self.st.inner.k };
};

/**
 * Describe the counter, then change it in the run and read it back.
 * @returns {object} What the run read.
 */
export const describeThenChange = () => {
	Object.getOwnPropertyDescriptor(self.st, "bump");
	Object.keys(self.st);
	const written = attempt(() => (self.st.count = 5));
	return { written, count: self.st.count, below: self.st.inner.k };
};
