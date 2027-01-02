/**
 * @fileoverview A module that calls another module's members.
 * @module api_tests/api_test_instance_member_caller/user
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * Call a member of another module.
 * @param {Array<string>} path - The member's api path.
 * @returns {Promise<*>} What it answers.
 */
export async function user(path) {
	let holder = self;
	for (const key of path.slice(0, -1)) holder = await holder[key];
	return holder[path.at(-1)]();
}
