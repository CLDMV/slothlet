import { self } from "@cldmv/slothlet/runtime";
import { read } from "../lib/deep.mjs";

export function deep(n) {
	return read(n, self.vault);
}
