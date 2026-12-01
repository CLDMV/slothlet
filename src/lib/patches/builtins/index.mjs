/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/patches/builtins/index.mjs
 *	@Date: 2026-11-30T22:16:03-08:00 (1796105763)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T22:31:47-08:00 (1796106707)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The brand-family table the builtins registry is created from: an array of the family files' default
 * exports (see the top of `helpers/builtins-registry`). Data only: `helpers/intrinsics` imports it to join the registry
 * before it captures anything, so nothing here may import `helpers/intrinsics`.
 * @internal
 */

/**
 * The family files' tables, one entry per file.
 * @type {ReadonlyArray<ReadonlyArray<object|string>>}
 * @internal
 */
const families = [];

export default families;
