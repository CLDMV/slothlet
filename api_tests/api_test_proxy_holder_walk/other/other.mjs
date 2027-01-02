/**
 * @fileoverview A module no rule names, reading what `user` is refused.
 * @module api_tests/api_test_proxy_holder_walk/other/other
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
