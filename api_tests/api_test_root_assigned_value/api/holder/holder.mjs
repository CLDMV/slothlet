/**
 * @fileoverview A module that stores a value at the top of `self` and reads and writes it there, for the tests of a value
 * a root write holds as itself.
 * @module api_tests/api_test_root_assigned_value/api/holder
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * Run a step and report whether it threw, with the error's kind.
 * @param {function(): *} step - The step.
 * @returns {{ok: boolean, value?: *, error?: string}} The outcome.
 */
function attempt(step) {
	try {
		return { ok: true, value: step() };
	} catch (error) {
		return { ok: false, error: error instanceof TypeError ? "TypeError" : (error?.code ?? String(error)) };
	}
}

/**
 * Store a value at the top of `self`.
 * @param {string} key - The key.
 * @param {*} value - The value.
 * @returns {boolean} True.
 */
export function store(key, value) {
	self[key] = value;
	return true;
}

/**
 * Read a member of the value stored at the top of `self`.
 * @param {string} key - The key.
 * @param {string} member - The member.
 * @returns {*} The member.
 */
export function read(key, member) {
	return self[key][member];
}

/**
 * Write a member of the value stored at the top of `self`.
 * @param {string} key - The key.
 * @param {string} member - The member.
 * @param {*} value - The value.
 * @returns {{ok: boolean, value?: *, error?: string}} The outcome, with the member read back.
 */
export function write(key, member, value) {
	return attempt(() => {
		self[key][member] = value;
		return self[key][member];
	});
}

/**
 * Remove a member of the value stored at the top of `self`.
 * @param {string} key - The key.
 * @param {string} member - The member.
 * @returns {{ok: boolean, value?: *, error?: string}} The outcome, with whether the member is still there.
 */
export function remove(key, member) {
	return attempt(() => {
		delete self[key][member];
		return member in self[key];
	});
}

/**
 * Whether the value stored at the top of `self` reads as frozen, sealed and extensible.
 * @param {string} key - The key.
 * @returns {{frozen: boolean, sealed: boolean, extensible: boolean}} The answers.
 */
export function integrity(key) {
	return { frozen: Object.isFrozen(self[key]), sealed: Object.isSealed(self[key]), extensible: Object.isExtensible(self[key]) };
}
