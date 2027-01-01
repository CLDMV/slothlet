/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/proxies/api-root-member-listing-asyncroot-lazy.test.vitest.mjs
 *	@Date: 2026-11-25T00:00:00-08:00 (1795593600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:46:57-08:00 (1798825617)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module's listings and reads of the api root follow the rules its listings and reads of any other node
 * follow: the `asyncroot` root in lazy mode, both runtimes and attributions, and the permission system off and disabled.
 *
 * @description
 * The cases and assertions live in `tests/vitests/setup/api-root-member-listing.mjs`.
 * @module tests/vitests/suites/proxies/api-root-member-listing-asyncroot-lazy
 */

import { describeApiRootMemberListing } from "../../setup/api-root-member-listing.mjs";

describeApiRootMemberListing({ roots: ["asyncroot"], modes: ["lazy"] });
