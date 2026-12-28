# Hook System

The Hook System is a comprehensive interceptor framework for API function calls. It enables you to intercept, modify, and observe function execution with minimal overhead and maximum flexibility.

## Overview

Hooks work across all loading modes (eager/lazy) and runtime types (async/live), providing a unified API for function interception regardless of your slothlet configuration.

**Key capabilities:**

- Five hook types: `before`, `after`, `always`, `error`, and `around`
- Pattern matching with wildcards, brace expansion, and negation
- Priority-based execution ordering within three-phase subsets
- Runtime enable/disable globally or by filter
- Short-circuit execution support (from a `before` hook, or an `around` hook that never calls `next`)
- Synchronous hooks with correct async function handling
- Zero-overhead when disabled

## Table of Contents

- [Hook Configuration](#hook-configuration)
- [Hook Types](#hook-types)
- [Basic Usage](#basic-usage)
- [Hook Handler Context](#hook-handler-context)
- [Short-Circuit Execution](#short-circuit-execution)
- [Pattern Matching](#pattern-matching)
- [Priority and Chaining](#priority-and-chaining)
- [Hook Subsets](#hook-subsets)
- [Runtime Control](#runtime-control)
- [Hook Management](#hook-management)
- [Error Handling](#error-handling)
- [Error Source Tracking](#error-source-tracking)
- [Versioned Registration](#versioned-registration)
- [Sync and Async Function Behavior](#sync-and-async-function-behavior)
- [Caller Identity in Callbacks](#caller-identity-in-callbacks)

---

## Hook Configuration

Hooks are configured when creating a slothlet instance:

```javascript
// Enable hooks (simple boolean)
const api = await slothlet({
	base: "./api",
	hook: true
});

// Enable with default pattern filter
const api = await slothlet({
	base: "./api",
	hook: "database.*" // Only intercept database functions by default
});

// Full configuration object
const api = await slothlet({
	base: "./api",
	hook: {
		enabled: true,
		pattern: "**",
		errors: false
	}
});
```

### Configuration Options

- **`enabled`** (boolean): Enable or disable hook execution
- **`pattern`** (string): Default pattern filter for which functions hooks apply to
- **`errors`** (`"suppress"` | `false`; `true` means `"suppress"`): Control error throwing behavior
  - `false` (default): Errors are sent to error hooks AND then re-thrown
  - `true`: Errors are sent to error hooks but NOT thrown (returns `undefined`)

### Error Suppression

Error hooks **always receive errors** regardless of this setting. `errors` only controls whether the error is thrown after all error hooks have executed.

> Hooks (including error hooks) only execute when `hook.enabled: true`. If hooks are disabled entirely, errors throw normally with no hook execution. `api.slothlet.hook` is present on every instance, whether or not hooks start enabled: the `hook` option only sets the starting state, and `api.slothlet.hook.enable()` turns hooks on at runtime.

```javascript
const api = await slothlet({
	base: "./api",
	hook: { enabled: true, errors: "suppress" }
});

api.slothlet.hook.on("**:error", ({ path, error }) => {
	console.error(`Error in ${path}:`, error.message);
	// Send to monitoring service
});

const result = await api.riskyOperation();
if (result === undefined) {
	// Operation failed silently - error hook was called
}
```

### Error Flow

1. Error occurs (in an around hook, before hook, the function, or an after hook)
2. Error hooks execute with full source context
3. If `errors: false` → error is re-thrown
4. If `errors: "suppress"` → error is NOT thrown; function returns `undefined`

The full pipeline, outermost first:

```text
always / error observers
└─ around hooks (highest priority outermost, nesting down)
   └─ before hooks → function → after hooks
```

The observers sit **outside** the around hooks, so they see exactly what the caller receives. On a path with `around` hooks, a failure inside the pipeline propagates through `next()` so an around hook can handle it: an error an around hook catches and swallows never reaches the error hooks, and one it rethrows (after a rollback, say) reaches them once, carrying the source of wherever it was first thrown. `errors` applies to what escapes the around chain. Error hooks and `always` hooks on such a path receive the arguments the caller passed, since that is the call they observe.

---

## Hook Types

### before

Executes before the target function. Can:

- Modify the arguments passed to the function
- Cancel execution and return a custom value (short-circuit)
- Execute validation or authorization logic

**May be sync or async.** An `async` before handler promotes the call to the asynchronous pipeline (see [Sync and Async Function Behavior](#sync-and-async-function-behavior)). A _plain_ function returning a Promise is not detectable as async — declare it with `{ async: true }` at registration, or the synchronous pipeline refuses it with `HOOK_BEFORE_RETURNED_PROMISE`.

### after

Executes after successful function completion. Can:

- Transform the function's return value
- Access the original args alongside the result

Runs only if the function executes (skipped on short-circuit). Attaches to the Promise chain for async functions. May be sync or async — an `async` after handler promotes the call to the asynchronous pipeline; an undetectable one (a plain function returning a Promise) must declare `{ async: true }` or the synchronous pipeline refuses it with `HOOK_AFTER_RETURNED_PROMISE` rather than letting the pending Promise corrupt the return value.

### always

Executes after the function completes regardless of success or failure. Receives full execution context including error information. **Return value is ignored** - read-only observer.

### error

Executes only when an error occurs. Receives the error with detailed source tracking (where the error originated - before hook, the function itself, after hook, etc.).

### around

Wraps the rest of the pipeline — lower-priority around hooks, then before hooks, the function and after hooks — the way middleware does. The handler receives `next(args?)`, which runs everything inside it and returns its result or throws its error. Can:

- Replace the arguments (`next(newArgs)`) — `next()` with no argument forwards the current args
- Replace the result (return something other than what `next()` returned)
- Handle, translate or roll back after a failure (`try { return next(); } catch (error) { … }`)
- Skip the call entirely — a handler that never calls `next` short-circuits, and its return value is the result
- Run the call inside a scope — `als.run(store, () => next())` makes an `AsyncLocalStorage` store visible to the target, including after an `await` inside it

The handler's return value is **always** the call's result, so `({ next }) => next()` is the pass-through form; forgetting the `return` yields `undefined`. `next` runs the rest of the pipeline once — a second call throws `HOOK_AROUND_NEXT_CALLED_TWICE`, and a non-array argument throws `HOOK_AROUND_NEXT_INVALID_ARGS`.

Around hooks fire for nested wrapper-to-wrapper calls too, exactly like before/after hooks, and each call's `next()` is scoped to that one call. `entry` and `caller` tell an outside call from a nested one:

```javascript
api.slothlet.hook.on(
	"db.**:around",
	({ args, next, entry }) => {
		if (!entry) return next(); // nested call — the outer call already opened the transaction
		return db.transaction(() => next(args));
	},
	{ id: "tx" }
);
```

**May be sync or async**, under the same rule as before/after (see [Sync and Async Function Behavior](#sync-and-async-function-behavior)): a synchronous around keeps a synchronous call synchronous, an `async` one promotes it. A _plain_ function may return a Promise only when it called `next()` and `next()` returned one: that Promise, one derived from it (`next().then(check)`) or any other, since the caller gets a Promise either way. A Promise returned otherwise needs `{ async: true }`, or the synchronous pipeline refuses it with `HOOK_AROUND_RETURNED_PROMISE`.

---

## Basic Usage

```javascript
import slothlet from "@cldmv/slothlet";

const api = await slothlet({ base: "./api", hook: true });

// Before hook: Modify arguments
api.slothlet.hook.on(
	"math.add:before",
	({ path, args }) => {
		console.log(`Calling ${path} with:`, args);
		return [args[0] * 2, args[1] * 2]; // Return array to modify args
	},
	{ id: "double-args", priority: 100 }
);

// After hook: Transform result
api.slothlet.hook.on(
	"math.*:after",
	({ path, result }) => {
		console.log(`${path} returned:`, result);
		return result * 10; // Return value to replace result
	},
	{ id: "multiply-result", priority: 100 }
);

// Always hook: Observe final result (read-only)
api.slothlet.hook.on(
	"**:always",
	({ path, result, errors }) => {
		if (errors.length > 0) {
			console.log(`${path} failed:`, errors);
		} else {
			console.log(`${path} succeeded:`, result);
		}
		// Return value ignored
	},
	{ id: "logger" }
);

const result = await api.math.add(2, 3);
// Hooks execute: args doubled → 4+6=10 → result×10 → 100
// result === 100
```

---

## Hook Handler Context

Each hook type receives a context object:

### Before hook context

```javascript
api.slothlet.hook.on("math.*:before", ({ path, args, api, ctx }) => {
	// path: string - API path being called (e.g. "math.add")
	// args: Array - current arguments
	// api: object - the live API object (self)
	// ctx: object - the current context object
});
```

**Return values:**

- Return an `Array` → replaces arguments
- Return any other non-`undefined` value → short-circuits (function not called, returned value becomes result)
- Return `undefined` / no return → continue with existing args

### After hook context

```javascript
api.slothlet.hook.on("math.*:after", ({ path, args, result, api, ctx }) => {
	// path: string - API path
	// args: Array - original arguments
	// result: * - current result value (may have been modified by earlier after hooks)
	// api, ctx - as above
});
```

**Return values:**

- Return any non-`undefined` value → replaces result
- Return `undefined` / no return → result unchanged

### Always hook context

```javascript
api.slothlet.hook.on("**:always", ({ path, args, result, errors, api, ctx }) => {
	// path: string - API path
	// args: Array - original arguments
	// result: * - final result (undefined when the call failed)
	// errors: Array<Error> - the errors that occurred (empty on success; the call failed when errors.length > 0)
	// api, ctx - as above
	// Return value is ignored
});
```

### Around hook context

```javascript
api.slothlet.hook.on("math.*:around", ({ path, args, next, entry, caller, api, ctx }) => {
	// path: string - API path being called
	// args: Array - arguments as this around hook received them
	// next: (args?: Array) => * - runs the rest of the pipeline; returns its result or throws its error
	// entry: boolean - true when the call has no module caller (an outside call); false for a nested call
	// caller: object|null - the calling leaf: { path: string[], module, metadata (its user metadata), version: { tag, default, metadata } | null }; null when entry
	// api, ctx - as above
	return next(args);
});
```

**Return value:** always the call's result — return what `next()` returned to pass it through. `entry` is `true` exactly when `self.slothlet.metadata.caller()` inside the target would return `null`.

### Error hook context

```javascript
api.slothlet.hook.on("**:error", ({ path, args, error, class: errorClass, origin, at, api, ctx }) => {
	// path: string - API path
	// args: Array - function arguments
	// error: Error - the error object
	// class: string - the error's class name
	// at: number - when the error hooks ran (the instance clock, epoch ms)
	// origin: object - where the error came from
	//   origin.type: "around" | "before" | "after" | "always" | "function"
	//   origin.subset: hook subset (if hook error)
	//   origin.hook: the failing hook's id (if hook error)
	//   origin.at: when the error occurred (epoch ms)
	//   origin.stack: full stack trace
	// api, ctx - as above
});
```

---

## Short-Circuit Execution

Before hooks can cancel function execution entirely:

```javascript
const cache = new Map();

// Cache check - short-circuit on hit
api.slothlet.hook.on(
	"**:before",
	({ path, args }) => {
		const key = JSON.stringify({ path, args });
		if (cache.has(key)) {
			return cache.get(key); // Non-array, non-undefined → short-circuit
		}
		// Return undefined → continue to function
	},
	{ id: "cache-check", priority: 1000 }
);

// Cache store - save result after function runs
api.slothlet.hook.on(
	"**:after",
	({ path, args, result }) => {
		const key = JSON.stringify({ path, args });
		cache.set(key, result);
		return result;
	},
	{ id: "cache-store", priority: 100 }
);
```

When a before hook short-circuits:

- The function is not called
- After hooks are skipped
- Always hooks still execute with the short-circuit result

An `around` hook short-circuits by returning without calling `next` — the lower-priority around hooks, the before hooks, the function and the after hooks are all skipped, and always hooks observe the returned value:

```javascript
api.slothlet.hook.on("**:around", ({ path, args, next }) => {
	const key = JSON.stringify({ path, args });
	if (cache.has(key)) return cache.get(key);
	const result = next();
	cache.set(key, result);
	return result;
});
```

---

## Pattern Matching

The typePattern argument to `hook.on()` has the format `"pattern:type"` (path-first, type as trailing suffix). A type-first string (e.g. `"before:math.add"`) names no hook type at its end and is refused with `HOOK_PATTERN_INVALID`.

```javascript
// pattern = "math.add", type = "before"
api.slothlet.hook.on("math.add:before", handler);

// pattern = "math.*" (all math functions), type = "after"
api.slothlet.hook.on("math.*:after", handler);

// pattern = "**" (all functions), type = "always"
api.slothlet.hook.on("**:always", handler);

// pattern = "database.*", type = "error"
api.slothlet.hook.on("database.*:error", handler);
```

### Supported Pattern Syntax

| Syntax         | Description                                | Example            |
| -------------- | ------------------------------------------ | ------------------ |
| `exact.path`   | Exact match                                | `"math.add"`       |
| `namespace.*`  | All functions in namespace                 | `"math.*"`         |
| `*.funcName`   | Function name in any namespace             | `"*.add"`          |
| `**`           | All functions                              | `"**"`             |
| `namespace.**` | The namespace itself and everything below  | `"db.**"`          |
| `{a,b,c}`      | Brace expansion - matches "a", "b", or "c" | `"{math,utils}.*"` |
| `!pattern`     | Negation - matches anything except pattern | `"!internal.*"`    |

A `**` that is a whole segment matches any number of segments, none included, as in permission rules, routine names and `hidden` globs: `db.**` matches `db` itself (a callable folder's own function) as well as `db.query` and `db.pool.open`, `**.add` matches `add`, and `a.**.b` matches `a.b`. Several in a row say the same as one (`a.**.**` is `a.**`). A `*` is always exactly one segment.

### Pattern Examples

```javascript
// Match all functions except internal ones
api.slothlet.hook.on("!internal.*:before", handler);

// Match math or database functions
api.slothlet.hook.on("{math,database}.*:before", handler);

// Match specific methods across all namespaces
api.slothlet.hook.on("*.{add,update,delete}:after", handler);
```

A pattern that names `__proto__`, `constructor` or `prototype` as a segment (including inside braces, as in `{a,constructor}.x`) is refused with `API_PATH_INVALID`, wherever a pattern is taken: `hook.on()`, `remove`/`enable`/`disable`/`list` filters, `hook.pattern.enable()`/`disable()` and the configured `hook.pattern`. No api path can hold those segments, so the pattern could never match; other names such as `toString` and `valueOf` are ordinary api names and stay allowed.

### Diagnostic: Test a Pattern

```javascript
// Compile a pattern to test it
const matcher = api.slothlet.diag.hook.compile("math.*");
console.log(matcher("math.add")); // true
console.log(matcher("other.func")); // false
```

---

## Priority and Chaining

Within each subset, hooks execute in priority order (highest first):

```javascript
// High priority - runs first
api.slothlet.hook.on(
	"math.*:before",
	({ args }) => {
		if (args[0] < 0) throw new Error("Negative not allowed");
		return args;
	},
	{ id: "validate", priority: 1000 }
);

// Medium priority - runs second
api.slothlet.hook.on("math.*:before", ({ args }) => [args[0] * 2, args[1] * 2], { id: "double", priority: 500 });

// Low priority - runs last
api.slothlet.hook.on(
	"math.*:before",
	({ path, args }) => {
		console.log(`Final args for ${path}:`, args);
		return args;
	},
	{ id: "log", priority: 100 }
);
```

---

## Hook Subsets

Each hook type supports three ordered execution phases (`subset`):

| Subset      | Order            | Typical use                                      |
| ----------- | ---------------- | ------------------------------------------------ |
| `"before"`  | First            | Auth checks, security validation, initialization |
| `"primary"` | Middle (default) | Main hook logic, business rules                  |
| `"after"`   | Last             | Cleanup, audit trails, notifications             |

Within each subset, hooks sort by priority (highest first), then registration order — where, for hooks matching via different overlapping patterns at equal priority, the order follows when each _pattern_ was first registered, not each hook's own registration.

```javascript
// Auth (before subset) - must run before any other before-hooks
api.slothlet.hook.on(
	"protected.*:before",
	({ ctx }) => {
		if (!ctx.user) throw new Error("Unauthorized");
	},
	{ id: "auth", subset: "before", priority: 2000 }
);

// Business validation (primary subset) - default
api.slothlet.hook.on(
	"math.*:before",
	({ args }) => {
		if (args[0] < 0) throw new Error("Invalid input");
		return args;
	},
	{ id: "validate", subset: "primary", priority: 1000 }
);

// Audit log (after subset) - runs after all other before-hooks
api.slothlet.hook.on(
	"**:before",
	({ path, args }) => {
		console.log(`[AUDIT] Executing ${path} with args:`, args);
		return args;
	},
	{ id: "audit", subset: "after", priority: 100 }
);
```

**Complete execution order** for a function call:

```text
around hooks:  [subset=before, ↓priority] → [subset=primary, ↓priority] → [subset=after, ↓priority]  (each nested inside the previous)
↓ innermost around calls next()
before hooks:  [subset=before, ↓priority] → [subset=primary, ↓priority] → [subset=after, ↓priority]
↓ function executes
after hooks:   [subset=before, ↓priority] → [subset=primary, ↓priority] → [subset=after, ↓priority]
↑ unwinds back out through the around hooks
always hooks:  [subset=before, ↓priority] → [subset=primary, ↓priority] → [subset=after, ↓priority]
```

For around hooks, "runs first" means "outermost": the first around hook in this order wraps every other one.

---

## Permissions and Pinning

When a `permissions` block is configured, registering and firing a hook on a path is permission-gated: the rule target uses the same `pattern:type` suffix form (e.g. `"db.*:error"`, `"db.*:around"`), and `:hook` as the type matches any hook type on that path. When several hook rules match, the most specific one decides: a specific type (`:before`) over `:hook`, then the pattern naming more literal segments (`db.write.**:before` over `db.**:before`), then the higher layer, then the last registered. Adding the rules in a different order never changes the outcome. An `around` hook is gated exactly like a `before` hook — it can rewrite the call and prevent it — so grant `:around` as deliberately. Module-registered hooks are force-pinned to their owner module by default — this prevents permission bypass through the bound `api`; opt out per-instance via `hook: { pin: false }` in the slothlet init config, or at runtime with `api.slothlet.hook.pin.disable()` (`.enable()` re-enables, `.enabled` reads the current state). A pinned `around` handler runs as its owner, but the rest of the pipeline its `next()` runs belongs to the intercepted call: the target still sees that call's own caller. Every handler is called as a plain function, with no `this`: it is never handed its own registration.

A module may always hook a leaf in its own source file, as it may always call one ([self-call bypass](PERMISSIONS.md#self-call-bypass)). This holds for a hook registered on that exact path (`"db.write:before"`), at registration and every time it fires, and ahead of every rule, a hook rule that denies the path included. The file compared is the one slothlet recorded for the leaf currently at the path, so a leaf re-added there from another file no longer counts, and a path with no record (nothing loaded there yet) has no bypass. A pattern hook (`"db.*:before"`) takes no bypass: the rules decide every path it matches, the module's own file included. Registering a self-hook emits `permission:self-bypass` as a self-call does. The bypass never reaches the `slothlet.*` surface, and a [module-private](PERMISSIONS.md#module-private-exports) member is hooked this way only by the module that owns it. Code registered under another module's call keeps that call as its ceiling, and the ceiling is checked against the leaf as for a call: it takes the bypass only when the leaf is in its own file.

A hook a module registered goes with the module: once the module is removed the hook no longer fires, with or without permissions, whoever is mounted at its old path or under its old moduleID since, and across a reload. Code the removed module kept cannot register a new one.

---

## Runtime Control

Enable and disable hooks at runtime without unregistering them:

```javascript
const api = await slothlet({ base: "./api", hook: true });

// Disable all hooks
api.slothlet.hook.disable();

// Re-enable all hooks
api.slothlet.hook.enable();

// Disable only a specific pattern
api.slothlet.hook.disable({ pattern: "math.*" });

// Re-enable by type
api.slothlet.hook.enable({ type: "before" });

// Disable a specific hook by ID
api.slothlet.hook.disable({ id: "my-expensive-hook" });
```

### Global path filter

`enable()` / `disable()` toggle individual registered hooks (by ID, type, or registration pattern). The **global path filter** is a separate axis: it restricts _which API paths the hook system applies to at all_, regardless of which hooks are registered. It is the runtime counterpart of the `hook.pattern` config (and the string `hook: "database.*"` form). When the filter is active a hook fires only if the called path matches at least one enabled pattern.

```javascript
// Only intercept database.* paths from now on — calls to other paths run no hooks.
api.slothlet.hook.pattern.enable("database.*");

// Widen the filter — both database.* and cache.* paths are now intercepted.
api.slothlet.hook.pattern.enable("cache.*");

// Remove one pattern. When the last pattern is removed the filter deactivates,
// so every path is intercepted again.
api.slothlet.hook.pattern.disable("database.*");

// Reset back to the pattern configured via hook.pattern (or fully unrestricted if that was "**").
api.slothlet.hook.pattern.reset();
```

The catch-all pattern `"**"` matches every path, so a `hook.pattern` of `"**"` (the default) imposes no restriction.

---

## Hook Management

### Registering

```javascript
// Returns the hook ID (auto-generated if not specified in options)
const hookId = api.slothlet.hook.on("math.*:before", ({ args }) => args, { id: "my-hook", priority: 100, subset: "primary" });
```

### Removing

```javascript
// Remove by ID
api.slothlet.hook.remove({ id: hookId });

// Remove all before hooks matching a pattern
api.slothlet.hook.remove({ type: "before", pattern: "math.*" });

// Remove all hooks of a type
api.slothlet.hook.remove({ type: "error" });
api.slothlet.hook.remove({ type: "around" });

// off() is an alias for remove - accepts ID string or filter object
api.slothlet.hook.off(hookId);
api.slothlet.hook.off({ pattern: "math.*" });

// clear() is also an alias for remove
api.slothlet.hook.clear({ type: "before" });
api.slothlet.hook.clear(); // Remove all hooks
```

### Listing

```javascript
// List all hooks — list() returns { registeredHooks: [...] }
const { registeredHooks } = api.slothlet.hook.list();

// List by type
const { registeredHooks: beforeHooks } = api.slothlet.hook.list({ type: "before" });

// List only enabled hooks
const { registeredHooks: active } = api.slothlet.hook.list({ enabled: true });

// List by pattern
const { registeredHooks: mathHooks } = api.slothlet.hook.list({ pattern: "math.*" });
```

---

## Error Handling

The `error` hook type receives detailed context about any error in the execution chain:

```javascript
api.slothlet.hook.on(
	"**:error",
	({ path, error, origin }) => {
		console.error(`Error in ${path}:`, error.message);
		console.error(`Origin type: ${origin.type}`); // "around" | "before" | "function" | "after" | "always" | "unknown"

		if (origin.type === "function") {
			console.error("Error in function body");
		} else {
			console.error(`Error in ${origin.type} hook: ${origin.hook}`);
		}
	},
	{ id: "error-monitor" }
);
```

**Important notes:**

- Errors from `before` and `after` hooks are re-thrown after error hooks run (unless `errors: "suppress"`)
- On a path with `around` hooks, error hooks run only for the error that escapes the around chain — see [Error Flow](#error-flow)
- Errors from `always` hooks are caught and passed to error hooks, but do NOT re-throw (never crash execution)
- Error hooks do not receive errors thrown by other error hooks (no recursion)

---

## Error Source Tracking

### Origin Types

| `origin.type` | Description                       |
| ------------- | --------------------------------- |
| `"function"`  | Error in the target function body |
| `"around"`    | Error thrown by an around hook    |
| `"before"`    | Error in a before hook            |
| `"after"`     | Error in an after hook            |
| `"always"`    | Error in an always hook           |

### Origin Properties

- `origin.type` - origin type (see above)
- `origin.subset` - hook subset where error occurred (for hook errors)
- `origin.hook` - id of the hook that failed (for hook errors)
- `origin.at` - epoch millisecond when error occurred
- `origin.stack` - full stack trace string

### Comprehensive Error Monitoring Example

```javascript
const errorStats = { function: 0, around: 0, before: 0, after: 0, always: 0, byHook: {} };

api.slothlet.hook.on(
	"**:error",
	({ path, error, origin }) => {
		errorStats[origin.type] = (errorStats[origin.type] || 0) + 1;

		if (origin.hook) {
			errorStats.byHook[origin.hook] = (errorStats.byHook[origin.hook] || 0) + 1;
		}

		sendToMonitoring({
			at: origin.at,
			path,
			type: origin.type,
			hook: origin.hook,
			message: error.message,
			stack: origin.stack
		});
	},
	{ id: "error-analytics" }
);
```

---

## Versioned Registration

Calls route through the [`versioning.dispatcher`](VERSIONING.md#discriminator) seam; plain hook registration does not — a pattern written against the **logical** path (`"auth.login"`, the shape used for calls) matches nothing once the target mounts versioned, because hooks fire under the **physical** path (`"v1.auth.login"`). Registration can opt into the same seam:

```javascript
// Resolve through the instance's configured dispatcher, exactly as a call would:
api.slothlet.hook.on("auth.login:before", handler, { versioning: { enabled: true } });

// Or override per registration — and select SEVERAL versions at once:
api.slothlet.hook.on("auth.login:before", handler, {
	id: "audit-login",
	versioning: { dispatcher: (versions, caller) => Object.keys(versions) } // every installed major
});
```

The dispatcher receives the same `(versions, caller)` arguments call dispatch builds — `caller` describing the **registrant** — and may return a registered tag, an **array** of tags, or nothing to take the same default-version resolution a call falls back to. One registration is created per selected tag against the physical path (each passing the ordinary registration permission gate), and the returned id is the **group id**: a single `remove({ id })` unhooks every selected version. The binding survives `exportHooks()`/`importHooks()` reload replay.

Handlers learn which version fired them structurally — the hook context carries `version` (the tag) for version-dispatched registrations and `undefined` otherwise — so nothing needs to be parsed out of `path`:

```javascript
api.slothlet.hook.on(
	"auth.login:before",
	({ version, args }) => {
		audit(`login attempt via ${version}`, args);
	},
	{ versioning: { enabled: true } }
);
```

A pattern no versioned mount covers throws `HOOK_VERSION_UNRESOLVED` at registration. Literal and glob patterns without the option are untouched — `"v*.auth.login:before"` keeps working exactly as before (matching every major, with no `version` context).

## Sync and Async Function Behavior

Any mix of sync/async targets and handlers composes correctly. The dispatch strategy is derived **per call** from the current hook set: when every matching before/after/around handler is synchronous the call runs the synchronous pipeline, and when any is asynchronous the whole call runs an asynchronous one. `always` and `error` handlers are **observers** — their return values are never consumed, so they may be async without affecting the caller's contract in any way.

**Synchronous pipeline** (sync target, only sync transforming handlers):

```text
executeBeforeHooks() → fn() → executeAfterHooks() → executeAlwaysHooks()
```

All steps run synchronously in sequence; a synchronous target returns a plain value, exactly as if no hooks were attached. When the target returns a hand-written thenable (an object with a `then` that is not a Promise of any kind), the call hands the caller the object itself — through a view whose `then` is the object's own whenever hooks still have to run at the settlement — and the `after` and `always` hooks run once at the caller's `await`, the way plain JS's `await` reads and calls `then`. What an `after` or `error` hook makes of the outcome (a replaced value, a throw, a suppressed rejection) is what every later `await` of the same result gets too; when the hooks leave it alone, each `await` gets what the object's `then` gives. An object whose `then` getter answers no function runs its `after` and `always` hooks at the first read of `then`, so a result nobody awaits runs neither. With hooks disabled the object is handed back as it is and nothing runs until somebody awaits it. A thenable the leaf returns on every call is a new view per call when hooks are enabled, whether or not a hook is on that leaf, so two calls' results are not `===` there, as they are with hooks disabled.

**Asynchronous pipeline** (an async target, or any async before/after handler attached):

```text
await before-chain → fn() [awaited if thenable] → await after-chain → executeAlwaysHooks()
```

**With around hooks** the before → function → after sequence runs inside the innermost around hook's `next()`, and the observers run once the around chain settles:

```text
around₁ → around₂ → … → next(): before-chain → fn() → after-chain → … unwind … → error hooks (if it threw) → executeAlwaysHooks()
```

A synchronous around handler on a synchronous path gets a plain value back from `next()`, and the call returns a plain value. An `async` around handler — or one declared `{ async: true }` — promotes the call exactly as an async before/after handler does, including the promotion guard and the per-path strategy cache below; inside the promoted pipeline `next()` returns a Promise. A path whose target is declared `async` (or, under `mode: "lazy"`, is not materialized yet) also runs its around hooks on the asynchronous pipeline, since `next()` cannot hand back its value synchronously there anyway. `next()` always starts the rest of the pipeline synchronously, so a scope an around hook opens around it — `als.run(store, () => next())` — is active when the before hooks and the target run, and stays active across the target's own `await`s.

On the synchronous pipeline an around handler may return a Promise only when it called `next()` and `next()` returned a Promise — a target that is a plain function returning one, or an inner around hook doing the same. The handler may pass that Promise straight through, return one derived from it such as `next().then(check)`, or return any other thenable: the caller receives a thenable either way, so the handler adds no asynchrony the target did not. The handler's thenable is observed through its own `then`, called once with two functions as `await` calls it, and the caller gets what that `then` returns: a non-native thenable whose `then` returns its own kind keeps its own methods, and one whose `then` returns nothing settles the call through a native Promise. A `then` that throws rejects the call, unless it already called one of its callbacks; as with `await`, the first callback call settles it. A thenable from a handler that never called `next()`, or from one whose `next()` returned a plain value, fails loudly with `HOOK_AROUND_RETURNED_PROMISE`; declare the handler `{ async: true }` (or make it `async`) for those.

When the target itself returns a hand-written thenable (an object with a `then` that is not a Promise of any kind), the call defers to the caller's `await`, as every synchronous hand-out does: `next()` hands the hook a view of the object whose `then` is the object's own `then`, called on it with the call's reactions — the `after` hooks — and the observers put in front of the caller's callbacks: they run once, at the first settlement, and what the object's `then` returns is what the caller's `then` call gives. A hook that passes the target through hands the caller that view, and the hooks fire at the caller's `await`; a thenable that never settles keeps the call pending, as it would in plain JS. A hook that returns a thenable of its own keeps the immediate observation described above, and the object's own members answer through the view, so `next().where()` still runs on the object and a method that returns it chains on the view.

A rejection of a returned Promise other than `next()`'s own reaches the error hooks like a rejection of the target's own: a target rejection keeps its `function` source, and a throw from the handler's own continuation (`check` above) is reported as an `around` failure of that hook. The source is the stage whose thenable produced the rejection even when a non-native `then` rejects the thenable it returns without calling its rejection callback: a target's thenable counts as a `function` failure, a hook's as that hook's `around` failure. To see such a rejection, slothlet hands that thenable on as a transparent view (a Proxy, like every api node) whose `then` records it; inside an outer around hook, `next()` returns that view, which keeps the thenable's kind, methods and private-field access through `this`, but, like any Proxy, fails a private-field brand check (`#field in value`). A frozen thenable's `then` cannot be replaced on a view, so it is handed on as it is, and a rejection nothing saw is reported as the outermost stage that returned such a thenable; when an outer hook derives from an inner hook's frozen thenable (`next().then(…)`), the outer hook's reaction is the first to see that rejection, so it is reported as the outer hook's. A derived Promise that recovers from a rejection (`next().then(undefined, () => fallback)`) hides it from the error hooks, as a `try`/`catch` around `next()` does.

```javascript
// The target returns a Promise, so the guard can stay synchronous and check the settled value.
api.slothlet.hook.on("modal.confirm:around", ({ next }) => {
	const out = next();
	return out && typeof out === "object" && typeof out.then === "function" ? out.then(check) : check(out);
});
```

Handlers run in strict registration order in both pipelines; inside the asynchronous one only actual thenables are awaited, so a synchronous handler costs no microtask tick. Chained `before` hooks feed transformed args forward; a `before` short-circuit still resolves through the pipeline without invoking the target.

**Promotion is transient and per-call.** Attaching an async hook to a synchronous target makes _calls made while it is attached_ return a Promise; removing the hook restores plain synchronous returns. The strategy is never baked onto the leaf.

**Promoted returns are guarded.** A synchronous target promoted by someone else's async hook returns a Promise where its callers contracted a value. `await` works normally, but consuming the result _without_ awaiting — arithmetic, string coercion, `JSON.stringify` — throws `HOOK_PROMOTED_RESULT_NOT_AWAITED` naming the path, instead of silently yielding `NaN` far from the cause.

The target is classified the same way handlers are — by the native async-function brand — and for the same reason: the pipeline must be handed back before the target has run, so there is no return value to inspect yet. A target declared `async` is returned unguarded, since its callers already hold a Promise contract. A _plain_ function that returns a Promise reads as synchronous here and its promoted return is therefore guarded: `await` still works, and code that was coercing the returned Promise gets a named error where it previously got `[object Promise]`.

Under `mode: "lazy"` there is one more call in the guarded category: a promoted call that lands on a **not-yet-materialized** wrapper is classified before its module loads — there is no implementation to brand-check yet — so that one return is guarded even when the leaf is declared `async`; once materialized, later calls classify normally. In practice this means the first call to a lazy top-level callable, since a chained first touch materializes through the waiting proxy before classification runs. `await` is unaffected either way, and the coercion the guard intercepts never produced anything but `[object Promise]` from an async leaf's return.

**Promotion is a property of the path, not of the caller.** The strategy is derived from the hooks registered for a path and cached against the hook-registry epoch, so it is identical for every caller and changes only when registrations change. The fire-time [permission filter](#permissions-and-pinning) is layered on top of that and _is_ caller-dependent: a caller who is not allowed to be hooked by a particular async handler will not run it, but their call is still promoted, because a strategy that varied per caller could not be cached under a per-path key. Promotion is conservative in that direction on purpose — an extra `await` is always safe, whereas missing one is not.

**Detection and the `{ async: true }` declaration.** Handler async-ness is detected with the native async-function brand check, which has zero false positives but cannot see a plain function that returns a Promise, a `.bind()`-ed async function, or an async function wrapped in a plain one. Such handlers should declare themselves at registration:

```javascript
api.slothlet.hook.on("svc.compute:after", (ctx) => somePromiseReturningHelper(ctx.result), { async: true });
```

Undeclared and undetected handlers stay in the synchronous pipeline, where a thenable return **fails loudly** (`HOOK_BEFORE_RETURNED_PROMISE` / `HOOK_AFTER_RETURNED_PROMISE` / `HOOK_AROUND_RETURNED_PROMISE`) rather than corrupting the result.

This design ensures:

- Synchronous functions with synchronous hooks return synchronous values (no unwanted Promise wrapping)
- Async handlers compose on any target without refusals or silent corruption
- Removing an async hook restores the original contract — nothing is permanently promoted

---

## Caller Identity in Callbacks

Slothlet's hook system above governs slothlet's own `before`/`after`/`always`/`error`/`around` phases. A related concern is **callbacks you register with a third-party framework** — most commonly a web framework's request hook (e.g. Fastify's `server.addHook("onRequest", …)`).

### Hooks auto-pin caller identity

Slothlet's **own** hooks need no manual pinning. A hook handler fires during the API call it intercepts, which belongs to whichever caller triggered that call — not to the module that registered the hook. So by default `hook.on()` pins the **registering module's** caller identity onto the handler: its `self.*` calls and permission checks are attributed to the module that registered the hook, exactly as if the body had been wrapped in `pin`.

```javascript
// Registered inside module B's init() — the handler runs as module B,
// no matter which caller's API call triggers `math.*`.
self.slothlet.hook.on("math.*:before", ({ args }) => {
	self.audit.record(args); // permission rules keyed to B match
	return args;
});
```

Pass `{ pin: false }` to opt a hook out — the handler then runs without a pinned identity (and, like any un-pinned callback, may have no slothlet context to resolve `self` against). Opt out only for handlers that do not touch `self`. **Note:** while pin enforcement is on (the default), a `pin: false` on a hook registered _from inside a module_ is ignored — it is forced back to pinned and a `WARNING_HOOK_UNPINNED_IGNORED` warning fires; the opt-out takes effect only once pin enforcement is disabled via `hook: { pin: false }` at init or `api.slothlet.hook.pin.disable()`:

```javascript
self.slothlet.hook.on("math.*:before", logArgs, { pin: false });
```

Auto-pinning applies only when the hook is registered from inside a module (there is a caller identity to capture) and the handler is not already `pin`-wrapped. The remaining sections below cover the harder case slothlet **cannot** intercept: callbacks handed to a third-party framework.

### Why array-stored callbacks lose caller identity

Slothlet wraps `EventEmitter` listeners with `AsyncResource` so a listener registered by one module always runs with that module's async context. Callbacks stored in **plain arrays**, however, never pass through that patch — `addHook` handlers and similar third-party registries keep their callbacks in ordinary arrays. When such a callback fires it inherits whatever async context is ambient at that moment, which may belong to a **different** module.

The failure mode: module B registers an `onRequest` hook. A later request restores module A's async context first (A registered an `upgrade` listener that slothlet pinned to A), the framework then runs the `onRequest` chain, and B's hook executes with the caller identity set to **module A**. A `self.*` call inside B's hook with a permission rule keyed to module B is then denied — the permission system sees module A as the caller.

This is not something slothlet can fix generically: `addHook` is a framework mechanism with no interception point. Instead, utilities on `slothlet` pin an identity onto a callback. They are **the host's**: module code may use `pin`, `pin.caller` and `bind` only where a host rule grants them, with the permission system off too, and `pin.as` is host code only (see [PERMISSIONS.md](PERMISSIONS.md#pin-pincaller-pinas-and-bind--the-hosts)).

### `self.slothlet.pin(fn)` — pin caller identity, keep context live

`pin` captures the registering module's caller identity at call time and, on every invocation of the returned wrapper, overrides **only** the caller identity. The request-scoped context set later in the lifecycle stays live and visible; `self` stays the live proxy.

```javascript
import { self } from "@cldmv/slothlet/runtime";

// Inside module B's setup:
server.addHook(
	"onRequest",
	self.slothlet.pin(async (req, reply) => {
		// Runs as module B regardless of which module's context is ambient.
		const ctx = self.slothlet.context.get(); // permission rules keyed to B match
		// ...
	})
);
```

- The locked callback's caller identity is frozen, but the request context stays **live** — context set later in the request lifecycle is visible inside it.
- `this` is forwarded, so framework-supplied `this` (the request/reply or the framework instance) is preserved.
- Called with no active context (no module wrapper to capture), `pin` is a no-op passthrough — it is meaningful only when called from inside a module.
- **It needs the host's grant.** Module code calling `pin` is refused with `PERMISSION_DENIED` unless a host rule allows it, for example `{ caller: "b.setup", target: "slothlet.pin", effect: "allow" }`. A module cannot grant it to itself: its manifest, its `rules.add` and the `permissions` of an `api.add` it makes are refused with `PERMISSION_RULE_HOST_ONLY` for a rule naming it. To pin without granting the module anything, the host can make a pinner with [`pin.as`](#apislothletpinaspath--a-host-made-pinner).
- **Runtime mode matters for async callbacks.** In **async** runtime mode the pinned identity propagates through `AsyncLocalStorage`, so `self.*` calls after an `await` still resolve to the registering module. In **live** runtime mode the pinned caller is held until the callback's promise settles, so `self.*` calls after an `await` resolve to the registering module as well. Live mode carries each `run()` / `scope()` flow across an `await` (in Node, through V8's promise hooks) but not which call picked up, though: while other module calls are suspended at the same time, the resumed callback is attributed from the call stack (see [PERMISSIONS.md → Overlapping calls](./PERMISSIONS.md#runtime-choice--the-permission-boundary)), which holds for cooperative code but is not an enforced guarantee. Use **async** runtime mode for `async` hooks (like the example above) whose locked identity is load-bearing past their first `await`. `bind` is **not** an escape hatch here — it has the same live-mode limitation (see below).

### `self.slothlet.pin.caller(fn)` — pin the leaf's caller

`pin` pins the leaf that calls it. A service that accepts a callback on behalf of whoever called it — a scheduler's `every(interval, fn)`, a registry — can therefore only pin **itself**, and the callback runs as the service rather than the module that handed it over. `pin.caller` pins the current leaf's **caller** instead: exactly the identity `self.slothlet.metadata.caller()` reports at that moment.

```javascript
// scheduler/service.mjs
import { self } from "@cldmv/slothlet/runtime";

export function every(ms, job) {
	// Runs each job as the module that called every(), not as the scheduler.
	setInterval(self.slothlet.pin.caller(job), ms);
}
```

```javascript
// client/app.mjs — the job runs as client.app.*, so rules keyed to the client apply inside it.
self.scheduler.service.every(60_000, () => self.reports.refresh());
```

- **It is a privilege.** Acting as your caller is not something a module may do by default: `slothlet.pin.caller` is its own api path, denied to every module by a built-in rule. The host grants it to the services that run callbacks on their callers' behalf — `{ caller: "scheduler.**", target: "slothlet.pin.caller", effect: "allow" }`. See [Permissions](PERMISSIONS.md#other-slothlet-routes-are-gated-too). The check runs when the wrapper is created.
- **No module caller → runs as the host.** When the leaf was itself called from outside any module (the host, a transport edge), the callback is pinned to "no module caller": it runs as the host, and `metadata.caller()` returns `null` inside it. This is a real pin, not a passthrough of `fn`, and it does not throw. Because a host-pinned callback carries the host's exemption from rules, grant `pin.caller` only to modules trusted to act for any caller, the host included.
- **A kept `pin.caller` acts for the module that read it.** A module that keeps the function (`const pin = self.slothlet.pin.caller`) and calls it later, outside any call — from a timer, or from host code it handed a closure to — has no caller at that point, but it is not the host either: the callback is pinned to that module. Calling it there is still checked against the grant for that module.
- **Otherwise identical to `pin`**: the identity is captured once, at call time, and cannot be changed afterwards; `this` and arguments are forwarded; errors thrown by `fn` propagate unchanged; the wrapper exposes `____slothletOriginal`; a callback held across `reload()` runs against the current instance.
- **Principals compose.** Calls made inside the callback are enforced for the pinned identity, so rules keyed to the caller — including [`requires` principals](PERMISSIONS.md#principals) — resolve exactly as they would for a direct call from that caller.
- **Runtime mode** carries the same caveat as `pin`: in **async** runtime mode the pinned identity propagates through `AsyncLocalStorage` across every `await`. In **live** runtime mode the caller is not carried per call across an `await`, so while an `async` callback is parked at an `await` alongside other suspended calls (for example the service that fired it and is awaiting it), its resumed calls are attributed from the call stack and can resolve to an awaiting module frame instead of the pin. That fails closed — never to the host — but it is not the pin; use async runtime mode for `async` callbacks that must keep the pinned caller past an `await`.

### `api.slothlet.pin.as(path)` — a host-made pinner

`pin` pins whichever leaf is running, which is why host code that runs inside a module's call (a `register` function the host hands a module's `activate`) can't use it: the call is attributed to that module, and is refused like the module's own. `pin.as(path)` is the host's form. Called by host code with no module call running, it returns a pinner bound to the node at `path`, and `pinner(fn)` returns `fn` pinned to that node, wherever and whenever the pinner is called:

```javascript
// Host code, while activating extension "ext.chat", before calling into it:
const pinChat = api.slothlet.pin.as("ext.chat");
const ctx = { commands: { register: (name, handler) => commands.set(name, pinChat(handler)) } };
await api.ext.chat.activate(ctx); // the extension's handlers run as ext.chat, whichever module later runs them
```

- **Host code only.** Made while a module call is running (the module's own code, or host code it called), it is refused with `PERMISSION_DENIED` in every permission mode but `"disabled"`, whatever the rules say. No rule a module writes can name it (`PERMISSION_RULE_HOST_ONLY`).
- **The node must be in the tree now.** `path` is the api path of a node in a module's tree: a module's mount, a folder, or a leaf. A path in the framework's namespace or a reserved root name (`slothlet`, `shutdown`, `destroy`), a path that names nothing, or a lazy leaf that hasn't loaded is refused with `INVALID_ARGUMENT`. A module's mount is always there, so bind to the mount, or `await` the leaf first.
- **Code with no module of its own runs as the node.** A callback written in host code, or in a package that is no module, runs as the node. A module's own code still runs as the module that wrote it: pinned, it runs as its definer alone. The module that later calls it no longer has to be allowed what it does, which is what lets an extension's handler read its own private leaves when another module invokes it.
- **The pinner is the right.** Calling the pinner is not checked again: whoever holds it pins host code as that node. Keep it in host code. A host that hands a pinner to a module lets that module pin host-made callbacks as the node; that module's own code still runs as itself.
- **Otherwise like `pin`:** `this` and arguments are forwarded, `fn`'s errors propagate unchanged, the wrapper exposes `____slothletOriginal`, and the runtime-mode caveats are the same.

### `self.slothlet.bind(fn)` — freeze the whole async context

Unlike `pin`, `bind` freezes the **entire** context captured at registration time: slothlet's caller and request context, the running `run()` / `scope()` included. On the **async** runtime it is Node's `AsyncResource.bind`, so every `AsyncLocalStorage` is frozen with it. On the **live** runtime, which uses no `node:async_hooks`, the live context manager binds the flow and caller the callback was bound in, as it does for a function an `AsyncResource` runs; another library's `AsyncLocalStorage` is not part of what it binds there:

```javascript
server.addHook("onRequest", self.slothlet.bind(handler));
```

Reach for `pin` when you want the caller pinned but request-scoped context live; reach for `bind` when you want the whole context snapshot frozen.

On the live runtime `bind` carries what the live runtime carries for any callback, with the same reach: the bound callback's synchronous code and what it schedules run in the bound flow and as the module that bound it, and the code after an `await` follows the rules in [CONTEXT-PROPAGATION.md](CONTEXT-PROPAGATION.md#concurrent-run-and-scope-flows-in-the-live-runtime). It is not a workaround for the live-mode `pin` caveat above: if an `async` callback must keep slothlet identity across awaits while other calls are suspended, run the instance in **async** runtime mode.

> `slothlet.pin`, `slothlet.pin.caller`, `slothlet.pin.as` and `slothlet.bind` are the host's: denied to module code by built-in rules, with the permission system off too, and granted only by host rules — see [Permissions](PERMISSIONS.md#pin-pincaller-pinas-and-bind--the-hosts).

---

## API Reference

### api.slothlet.hook.on(typePattern, handler, options?)

Register a hook.

**Parameters:**

- `typePattern` (string) - Combined pattern and type, format: `"pattern:type"` (e.g. `"math.*:before"`). A type-first string (e.g. `"before:math.*"`) is refused with `HOOK_PATTERN_INVALID`.
- `handler` (Function) - Hook handler (sync or async — see [Sync and Async Function Behavior](#sync-and-async-function-behavior))
- `options.id` (string, optional) - Unique identifier (auto-generated if omitted)
- `options.priority` (number, optional) - Execution priority; higher executes first (default: `0`)
- `options.subset` (string, optional) - Execution phase: `"before"`, `"primary"` (default), or `"after"`
- `options.pattern` (string, optional) - Path pattern that overrides the one parsed from `typePattern`
- `options.versioning.enabled` (boolean, optional) - Resolve the pattern, written against the logical path, through the instance's configured `versioning.dispatcher` (default: `false`). See [Versioned Registration](#versioned-registration).
- `options.versioning.dispatcher` (Function, optional) - `(versions, caller) => tag | tag[] | null` for this registration only, overriding the instance's dispatcher. Implies versioned registration.
- `options.pin` (boolean, optional) - Pin the registering module's caller identity onto the handler (default: `true`). See [Hooks auto-pin caller identity](#hooks-auto-pin-caller-identity).
- `options.async` (boolean, optional) - Declare a handler asynchronous when the native async brand cannot show it (a plain function returning a Promise). Applies to `before`, `after` and `around` handlers.

**Returns:** string - The hook ID

### api.slothlet.hook.remove(filter?)

Remove hooks matching filter criteria.

**Parameters:**

- `filter.id` (string) - Remove exact hook by ID
- `filter.type` (string) - Remove all hooks of this type
- `filter.pattern` (string) - Remove all hooks matching this pattern

**Returns:** number - Count of hooks removed

### api.slothlet.hook.off(idOrFilter)

Alias for `remove()`. Accepts a bare ID string or a filter object.

### api.slothlet.hook.clear(filter?)

Alias for `remove()`.

### api.slothlet.hook.enable(filter?)

Enable hooks. Empty filter enables all.

**Parameters:** Same filter object as `remove()`.

**Returns:** number - Count of hooks enabled

### api.slothlet.hook.disable(filter?)

Disable hooks without unregistering them. Empty filter disables all.

**Returns:** number - Count of hooks disabled

### api.slothlet.hook.pattern.enable(pattern)

Restrict hook execution to an API path pattern at runtime (the global path filter). Distinct from `enable()`/`disable()`, which toggle individual registered hooks — this narrows which API paths the hook system applies to at all. Once any pattern is enabled the filter is active, and a hook fires only when the called path matches at least one enabled pattern.

**Parameters:**

- `pattern` (string) - Glob path pattern to restrict execution to (e.g. `"database.*"`)

**Returns:** number - Count of patterns now in the active filter

### api.slothlet.hook.pattern.disable(pattern)

Remove a path pattern from the runtime global path filter. When the last pattern is removed the filter deactivates and hooks apply to every path again.

**Returns:** number - Count of patterns remaining in the filter

### api.slothlet.hook.pattern.reset()

Reset the runtime global path filter back to the configured `hook.pattern` default (fully unrestricted if that default was `"**"`).

**Returns:** void

### api.slothlet.hook.list(filter?)

List registered hooks matching filter.

**Parameters:**

- `filter.id`, `filter.type`, `filter.pattern` - As above
- `filter.enabled` (boolean) - Filter by enabled state

**Returns:** `{ registeredHooks: [...] }` — the matching hooks are in the `registeredHooks` array

---

## See Also

- [Context Propagation](CONTEXT-PROPAGATION.md) - `ctx` object available in hook handlers
- [README](../README.md) - Main project documentation
