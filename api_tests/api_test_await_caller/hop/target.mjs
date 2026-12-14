import { self } from "@cldmv/slothlet/runtime";

/**
 * Name the module that called this leaf.
 * @returns {Promise<string>} The caller's api path.
 */
export async function target() {
	const caller = self.slothlet.metadata.caller();
	return Array.isArray(caller?.path) ? caller.path.join(".") : "none";
}
