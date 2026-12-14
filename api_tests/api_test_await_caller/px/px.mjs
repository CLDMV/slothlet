import { self } from "@cldmv/slothlet/runtime";

/** A module whose members call another module's leaf before and after awaiting. */
class P {
	before() {
		return self.hop.target();
	}
	async timer() {
		await new Promise((resolve) => setTimeout(resolve, 5));
		return self.hop.target();
	}
	async nul() {
		await null;
		return await self.hop.target();
	}
	async chain() {
		return Promise.resolve(1)
			.then(() => 2)
			.then(() => self.hop.target());
	}
	async nested() {
		await null;
		await new Promise((resolve) => setTimeout(resolve, 2));
		await Promise.resolve();
		const first = await self.hop.target();
		await null;
		const second = await self.hop.target();
		return `${first}|${second}`;
	}
	async beforeThenAfter() {
		const first = await self.hop.target();
		await null;
		const second = await self.hop.target();
		return `${first}|${second}`;
	}
}
export default new Proxy(new P(), {});
