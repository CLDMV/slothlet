/**
 * @fileoverview A class instance exported beside a built-in default.
 * @module api_tests/api_test_instance_member_caller/map/map
 */
import { self } from "@cldmv/slothlet/runtime";

/** Methods that each ask the target who called it. */
class Asker {
	box = { ask: () => self.target() };
	/** @returns {string} The caller the target names. */
	ask() {
		return self.target();
	}
	/** @returns {Promise<string>} The caller the target names after an await. */
	async later() {
		await null;
		return self.target();
	}
	/** @returns {Promise<string>} The caller the target names from a promise's reaction. */
	reaction() {
		return Promise.resolve().then(() => self.target());
	}
	/** @returns {{ask: function(): string}} A function of the module's own, made as it is read. */
	get got() {
		return { ask: () => self.target() };
	}
}

export default new Map([["k", 1]]);

export const one = new Asker();
