/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/builtins/builtin-brand-typedarray.test.vitest.mjs
 *	@Date: 2026-11-30T21:18:56-08:00 (1796102336)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:43:37-08:00 (1798825417)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Built-in brand calls on another module's data, %TypedArray%.prototype and Uint8Array.prototype: answer as the language's member does on the
 * value itself.
 *
 * @description
 * Rows are generated from the prototype on the running Node (every own member the language refuses on a Proxy over a
 * real instance). Per row, through the host's node, the writer's and the reader's `self`, a value the owner hands
 * over, and a run: the same answer or refusal as the node's own member path, the plain twin's answer for every read and
 * every permitted write, the owner's value unchanged after a refused write. See
 * `tests/vitests/setup/builtin-brand-harness.mjs`.
 * @module tests/vitests/suites/builtins/builtin-brand-typedarray
 */

import { familySuite, rowsModule } from "../../setup/builtin-brand-harness.mjs";

familySuite("typedarray", await rowsModule());
