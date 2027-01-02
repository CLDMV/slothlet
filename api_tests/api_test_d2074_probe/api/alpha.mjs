import { bus } from "../lib/bus.mjs";
import { self } from "@cldmv/slothlet/runtime";
import("../lib/shared.mjs");
bus.on("ping", () => {
	try { globalThis.__d2074heard.alpha = self.vault.get(); } catch (error) { globalThis.__d2074heard.alpha = error?.code ?? String(error); }
});
export const ping = () => "pong";
