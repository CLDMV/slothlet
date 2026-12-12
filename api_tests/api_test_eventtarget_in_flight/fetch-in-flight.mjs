/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_eventtarget_in_flight/fetch-in-flight.mjs
 *	@Date: 2026-11-29T02:26:49-08:00 (1795948009)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-29T02:34:49-08:00 (1795948489)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A `fetch` in flight when the only instance shuts down, which turns the `EventTarget` patch off
 * (#1076): the request finishes, and its `AbortSignal.timeout` running out later must not reach the follower listener
 * undici put on the signal while the patch was on. Prints "finished" and exits 0. With that listener stranded on the
 * signal, Node 26.13's undici throws "TypeError: Invalid unregisterToken" from it and the process dies.
 * @module api_tests/api_test_eventtarget_in_flight/fetch-in-flight
 */
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";

let release;
const server = http.createServer((request, response) => {
	release = () => response.end("ok");
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const url = `http://127.0.0.1:${server.address().port}/`;

const runtime = process.argv[2] === "live" ? "live" : "async";
const api = await slothlet({ base: path.join(path.dirname(fileURLToPath(import.meta.url)), "api"), runtime, silent: true });
const signal = AbortSignal.timeout(500);
const pending = fetch(url, { signal });
await new Promise((resolve) => setTimeout(resolve, 100));
await api.shutdown();
release();
const response = await pending;
await response.text();
// The timeout runs out here.
await new Promise((resolve) => setTimeout(resolve, 800));
console.log("finished");
server.close();
