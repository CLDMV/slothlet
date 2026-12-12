import { describe, it, expect } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_getter_read_probe");
const SUFFIXES = ["", ":read", ":write", ":call", ":access", ":full"];

describe.each(["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime }))))("probe $mode/$runtime", ({ mode, runtime }) => {
	it.each(SUFFIXES)("suffix %j", async (suffix) => {
		const rules = ["x", "sx"].map((m) => ({ caller: "other.**", target: `data.obj.${m}${suffix}`, effect: "deny" }));
		const api = await slothlet({ base: FIXTURE + "/none", mode, runtime, silent: true, permissions: { mode: "on", policy: "allow", rules } });
		await api.slothlet.api.add("data", FIXTURE + "/data", { id: "data" });
		await api.slothlet.api.add("other", FIXTURE + "/other", { id: "other" });
		await api.data.obj.x;
		const x = await api.other.act.probe("x");
		const sx = await api.other.act.probe("sx");
		console.log("READTABLE", mode, runtime, JSON.stringify(suffix), "x=" + JSON.stringify(x), "sx=" + JSON.stringify(sx));
		await api.shutdown();
		expect(true).toBe(true);
	});
});
