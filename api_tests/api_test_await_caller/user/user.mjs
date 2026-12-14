import { self } from "@cldmv/slothlet/runtime";

/**
 * Call a member of a module found at a path, answering what it returned or the name of the error it failed with.
 * @param {string[]} segments - The module's api path.
 * @param {string} member - The member.
 * @returns {Promise<string>} The answer.
 */
export async function callPath(segments, member) {
	try {
		let node = self;
		for (const segment of segments) node = await node[segment];
		return await node[member].call(node);
	} catch (error) {
		return `${error.constructor.name}:${error.code ?? ""}`;
	}
}

/**
 * Take what a module handed out, then call a member of it.
 * @param {string} maker - The leaf that hands it out.
 * @param {string|null} member - The member to call, or null when it is a function.
 * @param {boolean} [read=false] - Read the member instead of calling it.
 * @returns {Promise<string>} The answer.
 */
export async function callMade(maker, member, read = false) {
	try {
		const made = await self.ph[maker]();
		if (member === null) return await made();
		return read ? await made[member] : await made[member]();
	} catch (error) {
		return `${error.constructor.name}:${error.code ?? ""}`;
	}
}
