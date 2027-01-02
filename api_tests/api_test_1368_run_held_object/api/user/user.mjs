/**
 * @fileoverview Reads and changes what the data module hands out.
 * @module api_test_1368_run_held_object.user
 */

import { self } from "@cldmv/slothlet/runtime";

export async function change(from, n) {
	(await self.data[from]()).n = n;
}

export async function read(from) {
	return (await self.data[from]()).n;
}

export async function changeInner(n) {
	(await self.data.getKept()).req.n = n;
}

export async function mapSet(n) {
	(await self.data.getKept()).set("n", n);
}

export async function mapGet() {
	return (await self.data.getKept()).get("n");
}
