/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/setup/mock-maker.mjs
 *	@Date: 2026-12-29T13:34:49-08:00 (1798580089)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-29T14:06:00-08:00 (1798581960)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Mock owner objects for suites that hand a handler a config, a debug sink and the error classes.
 * @module tests/vitests/setup/mock-maker
 */

import { vi } from "vitest";
import { SlothletError, SlothletWarning } from "@cldmv/slothlet/errors";

/**
 * A mock owner object with a plain debug sink and the framework's error classes.
 * @returns {{config: object, debug: () => void, SlothletError: typeof SlothletError, SlothletWarning: typeof SlothletWarning}} The mock.
 */
export function makeMock() {
	return { config: {}, debug: () => {}, SlothletError, SlothletWarning };
}

/**
 * A mock owner object whose debug sink is a vi spy.
 * @returns {{config: object, debug: () => void, SlothletError: typeof SlothletError, SlothletWarning: typeof SlothletWarning}} The mock.
 */
export function makeMockSpied() {
	return { config: {}, debug: vi.fn(), SlothletError, SlothletWarning };
}

/**
 * A bare mock owner object: a config and a plain debug sink, no error classes.
 * @returns {{config: object, debug: () => void}} The mock.
 */
export function makeMockPlain() {
	return { config: {}, debug: () => {} };
}
