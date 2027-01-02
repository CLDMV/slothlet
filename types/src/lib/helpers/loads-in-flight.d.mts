/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/helpers/loads-in-flight.mjs
 *	@Date: 2026-12-19T19:01:24-08:00 (1797735684)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:42:29-08:00 (1798825349)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */
/**
 * @fileoverview How many file loads are running across every loader now, and which files' own top levels may be
 * evaluating outside any load, so a read of `self` can skip the walk over the stack when none is (#1696).
 * @module @cldmv/slothlet/helpers/loads-in-flight
 * @internal
 */
/**
 * The count of file loads in flight; a loader raises it where it starts a file load and lowers it where the load ends.
 * @type {{count: number}}
 * @internal
 */
export const loadsInFlight: {
    count: number;
};
//# sourceMappingURL=loads-in-flight.d.mts.map