/**
 * @fileoverview A leaf that answers the api path of its caller.
 * @module api_tests/api_test_instance_member_caller/target
 */
import { self } from "@cldmv/slothlet/runtime";

/** @returns {string} The caller's api path, or "host". */
export function target() {
	return self.slothlet.metadata.caller()?.path.join(".") ?? "host";
}
