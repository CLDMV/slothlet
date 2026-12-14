import { self } from "@cldmv/slothlet/runtime";

/**
 * Call another module's leaf, with no await before it.
 * @returns {Promise<string>} The leaf's answer.
 */
export function before() {
	return self.hop.target();
}

/**
 * Call another module's leaf after a timer.
 * @returns {Promise<string>} The leaf's answer.
 */
export async function timer() {
	await new Promise((resolve) => setTimeout(resolve, 5));
	return self.hop.target();
}

/**
 * Call another module's leaf after awaiting null.
 * @returns {Promise<string>} The leaf's answer.
 */
export async function nul() {
	await null;
	return await self.hop.target();
}
