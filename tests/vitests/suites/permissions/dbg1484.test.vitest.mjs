import { it } from "vitest";
import slothlet from "@cldmv/slothlet";
import { resolve } from "node:path";
it("dbg", async () => {
	const BASE = resolve("api_tests/api_test_root_members/api");
	for (const mode of ["eager", "lazy"]) {
		for (const variant of ["after-load", "before-load", "no-mode"]) {
			const permissions = variant === "no-mode" ? { policy: "deny", rules: [] } : { mode: "on", policy: "deny", rules: [] };
			const api = await slothlet({ base: BASE, mode, runtime: "async", permissions });
			const define = () => {
				Object.defineProperty(api, "hidden", { value: "S", enumerable: false, configurable: true });
				Object.defineProperty(api, "shown", { value: "S", enumerable: true, configurable: true });
			};
			if (variant === "before-load") define();
			await api.reader;
			if (variant !== "before-load") define();
			console.log("DBG", mode, variant, JSON.stringify([api.reader.read("shown"), api.reader.read("hidden")]));
			await api.slothlet.shutdown();
		}
	}
});
