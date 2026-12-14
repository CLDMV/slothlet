/**
 * A module that reads the members at the root of `self` by name.
 * @module api_test_root_members.api.reader
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * Read a root member, answering the value or the code of the error the read threw.
 * @param {string} name - The member's name.
 * @returns {*} What the read answers, or the error's code.
 */
export function read(name) {
	try {
		return self[name];
	} catch (error) {
		return error?.code ?? error.constructor.name;
	}
}

/**
 * Read a root member through a getter or not, then call it when it is a function.
 * @param {string} name - The member's name.
 * @returns {*} What the call answers, or the error's code.
 */
export function call(name) {
	try {
		return self[name]();
	} catch (error) {
		return error?.code ?? error.constructor.name;
	}
}
