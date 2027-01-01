/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1923_claim/probe.mjs
 *	@Date: 2026-12-30T22:38:19+00:00 (1798670299)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-30T22:38:19+00:00 (1798670299)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Run under Node's own loader, outside vitest: code compiled under a slothlet file's name asking the
 * shared state's `claim`, as the issue's recipe runs it. Under this loader the pinned comparison of frame identity
 * stands (see `frameworkSourceTransformed`), so the caller's script is read as what it is.
 * @module api_test_1923_claim.probe
 */

import vm from "node:vm";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";
import { frameworkSourceTransformed } from "#helpers/framework-hashes";

const HERE = import.meta.dirname;

// The instance loads slothlet's files under this loader and starts the shared state the `claim` entry sits on.
const api = await slothlet({ base: resolve(HERE, "base"), mode: "eager", runtime: "live", silent: true });
const state = globalThis[Symbol.for("@cldmv/slothlet.instanceImports")];

const ownFile = resolve(HERE, "../../src/lib/helpers/instance-imports.mjs");
const siblingFile = resolve(HERE, "../../dist/lib/helpers/instance-imports.mjs");
const foreignFile = resolve(HERE, "foreign.mjs");
globalThis.__probe_claim_1923_state = state;

const claim = (id, filename) => {
	globalThis.__probe_claim_1923_out = undefined;
	try {
		vm.runInThisContext(`globalThis.__probe_claim_1923_out = globalThis.__probe_claim_1923_state.claim(${JSON.stringify(id)});`, {
			filename
		});
	} catch (error) {
		globalThis.__probe_claim_1923_out = { threw: error?.code ?? error?.name };
	}
	return globalThis.__probe_claim_1923_out ?? null;
};

const out = {};
out.transformed = frameworkSourceTransformed();
out.ping = await api.ping();
// A name that is no file of slothlet's is refused: the control.
out.foreign = claim("slothlet_1923_foreign", foreignFile);
// The file's own name: what the issue's recipe compiles foreign code under.
out.slothletName = claim("slothlet_1923_own", ownFile);
// The sibling tree's name of the same package folder: either tree of the package passes the path check alone.
out.siblingName = claim("slothlet_1923_sibling", siblingFile);

await api.slothlet.shutdown?.();
console.log(JSON.stringify(out));
