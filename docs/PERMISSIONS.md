# Permission System

The Permission System provides path-based access control for inter-module API calls. Rules use glob pattern matching (same syntax as hooks) to declare which callers may invoke which targets. Enforcement happens in the unified wrapper's `applyTrap` — before hooks or function execution — so denied calls produce zero side effects.

## Overview

When permissions are enabled, every inter-module call (`self.payments.charge.process(100)`) triggers a permission check. The `PermissionManager` collects all matching rules, determines the most specific one, and either allows or denies. If no rule matches, the configurable **default policy** applies.

> **Note:** The permission system is **off by default**. It only activates when you provide a `permissions` configuration block. Existing users who do not configure permissions pay zero runtime cost.

**Key characteristics:**

- Same glob pattern syntax as hooks (`*`, `**`, `?`, `{a,b}`, `!negation`)
- Enforcement before hooks — denied calls never trigger `before:` hooks
- Self-calls (same source file) always bypass the permission system
- Opt-in owner grant (`owner: true`) lets a module reach every leaf it owns, across its own directories
- Most-specific-wins evaluation, tiebroken by rule layer then registration order
- Compiled-pattern cache for zero-overhead repeat checks
- Caller/target result cache with automatic invalidation
- Full lifecycle event audit trail
- Multi-instance safe — each slothlet instance has its own `PermissionManager`

## Table of Contents

- [Strict mode, the baseline, and capabilities](#strict-mode-the-baseline-and-capabilities)
- [Configuration](#configuration)
- [Caller Identity & Fail-Closed Enforcement](#caller-identity--fail-closed-enforcement)
- [Runtime choice & the permission boundary](#runtime-choice--the-permission-boundary)
- [Permission Rules](#permission-rules)
- [Context-Conditional Rules](#context-conditional-rules) → [Full Reference](./PERMISSIONS-CONDITIONS.md)
- [Principals](#principals)
- [Declaring Permissions](#declaring-permissions)
- [Evaluation Order](#evaluation-order)
- [Module-Private Exports](#module-private-exports)
- [Self-Call Bypass](#self-call-bypass)
- [Owner Grant](#owner-grant)
- [Read-Level Gating](#read-level-gating)
- [Hook Permission Gating](#hook-permission-gating)
- [Write Permissions](#write-permissions)
- [Built-in Capabilities](#built-in-capabilities)
- [Event Rules](#event-rules) → [Full Reference](./EVENTS.md)
- [API Surface — api.slothlet.permissions](#api-surface--apislothletpermissions)
- [Audit Events](#audit-events)
- [Cache Behavior](#cache-behavior)
- [Lifecycle — Replay, Reload, Shutdown](#lifecycle--replay-reload-shutdown)
- [Multi-Instance Isolation](#multi-instance-isolation)
- [Error Reference](#error-reference)
- [Full Example](#full-example)

---

## Modes

The permission system runs in one of four modes:

| Mode                  | How                                                                         | What applies                                                                                                                                                                                                                                                                                                                                                             |
| --------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `"on"`                | a `permissions` config (`mode: "on"` or `true`), or `control.mode("on")`    | Every rule: calls, reads, writes, events, and ownership.                                                                                                                                                                                                                                                                                                                 |
| `"strict"`            | `mode: "strict"` in the config only                                         | As `"on"`, and the instance refuses to start while a check of the [baseline](#the-baseline) is not met. `control.mode("on")` and `control.mode("off")` refuse (`PERMISSION_STRICT_FIXED`).                                                                                                                                                                               |
| `"off"` (the default) | no `permissions` config, `mode: "off"` or `false`, or `control.mode("off")` | No call or read rule is evaluated (except those on `slothlet.permissions.control.**` and `.principal.**`) and no write is refused on ownership, but the built-in write rules, and host rules on what they cover, still keep module code from changing the framework's own namespace, root functions, or keys on api nodes (see [Write Permissions](#write-permissions)). |
| `"disabled"`          | `mode: "disabled"` in the config only                                       | Nothing but the reserved names `slothlet`, `shutdown` and `destroy` on `self`. A module may change the framework's own namespace, and call `control.*` and `principal.*` too, so it can turn the system on or off itself.                                                                                                                                                |

[Event rules](#event-rules) are evaluated under `"on"` and `"strict"` only: under `"off"` and `"disabled"` every event subscription is delivered at `allow`. Everything this document says of `"on"` holds for `"strict"` too.

`permissions` also takes a bare mode as shorthand for `{ mode }`: `permissions: "on"`, `permissions: "strict"`, `permissions: "off"` and `permissions: "disabled"` are the same as `permissions: { mode: "on" }` and so on, `true` is `"on"`, and `false` is no `permissions` config (off). Any other string, number, or non-object value is an `INVALID_CONFIG`; a bare string never reads as a mode other than the one it names.

`api.slothlet.permissions.control.mode()` reports the mode. From `"disabled"`, `control.mode("on")` and `control.mode("off")` move to `"on"` and `"off"`. No instance can be switched to `"disabled"` (`control.mode("disabled")` throws `INVALID_ARGUMENT`). `"strict"` can be neither entered nor left at runtime: it is chosen in the config, and under it, or for `mode("strict")`, switching throws `PERMISSION_STRICT_FIXED`. After `control.seal()` switching throws `PERMISSION_SEALED`; reading the mode still works.

## Strict mode, the baseline, and capabilities

Rules decide what one module may do with another. Some protections need more than rules: the host itself has to refuse certain things (code made from strings, scripts from `blob:` and `data:` URLs), and some of the platform's own capabilities have to be held back from module code. Three parts work together:

- **The baseline**: facts about the host slothlet checks as an instance starts.
- **Capabilities**: built-in capabilities module code is refused unless a rule opens them.
- **`"strict"`**: a mode that is `"on"` plus a met baseline, fixed for the life of the instance.

`api.slothlet.permissions.control.report()` shows all three.

### The baseline

With permissions `"on"` or `"strict"`, an instance runs these checks as it starts, before any module's code loads. The baseline holds only what slothlet needs to tell the caller and refuse correctly. Each check tries the thing and sees whether it is refused, using the built-ins as slothlet loaded them:

| Check                 | Where               | Met when                                                                                                                                                                                                                                    | What it rules out                                                                                                                                                                                         |
| --------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `csp-eval`            | browser             | Building a `Function` from a string throws `EvalError`: the page's Content Security Policy has no `'unsafe-eval'`.                                                                                                                          | Module code making code from a string with `eval` and the `Function` constructors, which nothing else can stop (direct `eval` cannot be patched).                                                         |
| `csp-blob-script`     | browser             | `import()` of a module from a `blob:` URL is refused.                                                                                                                                                                                       | Code from a `blob:` URL, which a browser may report under any name it carries.                                                                                                                            |
| `csp-data-script`     | browser             | `import()` of a module from a `data:` URL is refused.                                                                                                                                                                                       | The same for `data:` URLs.                                                                                                                                                                                |
| `async-context-frame` | Node, async runtime | Node's `AsyncContextFrame` is on: a value an `AsyncLocalStorage` holds is not found on the running async resource or a fresh promise. It is on unless Node runs with `--no-async-context-frame` (on the command line or in `NODE_OPTIONS`). | Node keeping what an `AsyncLocalStorage` holds on async resources module code can reach (`async_hooks.executionAsyncResource()`, any promise, any `AsyncResource`), which it does while the frame is off. |
| `vitest-plugin`       | Node, under vitest  | The `@cldmv/slothlet/vite` plugin is loaded: records its virtual modules make have reached slothlet.                                                                                                                                        | Host files vite transforms being taken for code of no file ([TESTING.md](./TESTING.md)).                                                                                                                  |

With `--no-async-context-frame` the `async-context-frame` check is not met, and a strict instance does not start on the async runtime. The live runtime keeps nothing in an `AsyncLocalStorage`, so it skips this check.

A page sets the policy with a `Content-Security-Policy` header (or a `<meta http-equiv>` before slothlet loads), for example `script-src 'self'`; a nonce or hash for its own inline scripts keeps them working.

**Recommended in Node, not checked:** `node --disallow-code-generation-from-strings`. slothlet tells `eval` and `Function` code apart in Node and refuses it as the rules say without the flag, so it is not part of the baseline. The flag is extra hardening: it refuses code made from strings in the whole process, slothlet's checks aside.

Under `"on"`, each check that is not met is one `WARNING_PERMISSION_BASELINE_UNMET` warning naming it (none when the instance is `silent`), and the instance starts. Under `"strict"`, any check not met refuses the start with `PERMISSION_BASELINE_UNMET`, naming every check that failed. Under `"off"` and `"disabled"` no check runs. A reload or restart runs them again.

**A met baseline is not a safe page.** It means the checks slothlet can make passed, nothing more. Code that ran before slothlet (the page's own scripts, a browser extension, a compromised dependency) may have replaced globals or faked what the checks read, and slothlet cannot tell. A browser in particular can never be fully trusted, even under `"strict"` with every check met: see [Why the browser cannot be made a hard boundary](#why-the-browser-cannot-be-made-a-hard-boundary).

Known limits that no check covers:

- **Firefox and `//# sourceURL=`.** Firefox prints a `sourceURL` comment's name as the frame's location, with no sign the code was compiled from a string, for `eval` (direct and indirect), the `Function` constructors, string timers, runtime inline scripts, `blob:` and `data:` modules and `import()`. Code that names a module's file URL so is taken for that file's code. Under a policy that refuses `'unsafe-eval'`, `blob:` and `data:` scripts, what is left is a page's own runtime inline scripts and string timers where the policy allows inline script. WebKit ignores `sourceURL`, and Chromium is read through V8's call sites, which tell them apart.
- **WebKit string timers and runtime inline scripts.** WebKit reports both as the page's own code (`global code@<page URL>`), whoever wrote them, where the policy allows them.
- **Covered without a check:** compiling an exact copy of a package's file, or of any real file outside the leaf's own folder, is refused under `capability:code`, closed by default and refused under such a name even where a rule opens it ([Built-in Capabilities](#built-in-capabilities)).

### Capabilities

While permissions are on, built-in capabilities of the platform are refused to module code by default, and a host opens one per leaf with an ordinary rule whose target is `capability:<name>`. `control.report()` lists each capability and the callers rules open it to. The capabilities, the routes each covers and how rules open them are listed under [Built-in Capabilities](#built-in-capabilities).

### `control.report()`

```javascript
api.slothlet.permissions.control.report();
// {
//   mode: "on",                      // in a browser with no Content Security Policy
//   baseline: { met: false, checks: [
//     { id: "csp-eval", met: false, reason: "the page lets code be made from strings: …" },
//     { id: "csp-blob-script", met: false, reason: "…" },
//     { id: "csp-data-script", met: false, reason: "…" }
//   ] },
//   capabilities: [{ name: "code", allowed: [] }, …]
// }
```

- `mode`: the current mode.
- `baseline`: what the checks found when the instance started; `met` is `null` and `checks` empty when no check ran (the mode was `"off"` or `"disabled"`). `reason` is a translated sentence for a check not met, `null` for one met.
- `capabilities`: each capability, with the caller patterns of the rules that open it.

It is host-only, like the rest of `control.*`. The same caveat holds: a met baseline in the report means the checks passed, not that the host is safe.

## Configuration

Configure permissions when creating a slothlet instance:

```javascript
const api = await slothlet({
	base: "./api",
	permissions: {
		policy: "deny", // "allow" (default) or "deny"
		mode: "on", // "on" (default with a permissions config), "strict", "off", or "disabled"
		audit: "verbose", // "default" or "verbose"
		gating: { read: false }, // opt out of gating data-value reads (default: true)
		rules: [
			{ caller: "**", target: "slothlet.api.*", effect: "deny" },
			{ caller: "admin.**", target: "slothlet.api.*", effect: "allow" }
		]
	}
});
```

### Configuration Options

| Option               | Type                  | Default     | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| -------------------- | --------------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `policy`             | `string`              | `"allow"`   | Fallback when no rule matches: `"allow"` or `"deny"`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `mode`               | `string` or `boolean` | `"on"`      | `"on"`: every rule applies. `"strict"`: as `"on"`, fixed for the life of the instance, and the instance does not start while a [baseline](#the-baseline) check is not met. `"off"`: no rule is evaluated and no write is refused on ownership, but the built-in write rules still keep module code off the framework's own namespace, root functions, and keys on api nodes; with no `permissions` config the system is off. `"disabled"`: nothing is checked at all. See [Modes](#modes). `true` and `false` mean `"on"` and `"off"`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `audit`              | `string`              | `"default"` | Audit level: `"default"` (denied + self-bypass only) or `"verbose"` (all decisions)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `gating.read`        | `boolean`             | `true`      | When `true` (the default), reading a terminal data value (primitive, `Buffer`, `TypedArray`, `Date`, `Map`, etc.) off a module API path is permission-checked the same way calls are. Set `false` to gate calls only. See [Read-Level Gating](#read-level-gating).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `caller.anonymous`   | `boolean`             | `false`     | When `false` (the default), a call or read made with **no resolvable caller identity** is denied — fail closed. Set `true` to restore the pre-3.12.0 fail-open behavior for such calls. See [Caller Identity & Fail-Closed Enforcement](#caller-identity--fail-closed-enforcement).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `caller.capture`     | `boolean`             | `true`      | When `true` (the default), a function read out of the api carries the identity of the module that read it, so it stays enforced as that module wherever it is later invoked. Costs a per-reader object per wrapper read — see the measured overhead below. Set `false` to restore the older behavior, where a reference invoked with no active caller (no module's code running, as when the host calls a reference a module handed it) was treated as host-initiated. A reference a module's own code invokes, from a callback it defined included, is still enforced as that module. See [Captured references remember who captured them](#captured-references-remember-who-captured-them).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `owner`              | `boolean`             | `false`     | When `true`, a module may access every leaf it currently owns — across its own subdirectories — wherever `policy` would otherwise deny. An explicit deny rule still wins. See [Owner Grant](#owner-grant).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `caller.ceiling`     | `string`              | `"leaf"`    | Code a caller hands to a leaf runs as the caller, with the leaf it is running inside as its ceiling. With `"chain"`, the ceiling also keeps every leaf the code was handed through on the way, and all of them are enforced. Code a module runs on its own behalf is never affected. See [Code a caller hands to a leaf runs as the caller](#code-a-caller-hands-to-a-leaf-runs-as-the-caller).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `caller.provenance`  | `boolean`             | `true`      | When `true` (the default), code is told apart by the file it was written in: a module's own function running inside another module's call — passed through a callback, a shared object, a global, or a built-in it replaced — runs as that module, with the call it runs inside as its ceiling, so both have to be allowed. `false` turns this off, and such a function runs with the permissions of whichever call runs it. A module's code that enters a call's flow or a host's `run()` by itself, through an async resource of that flow, is not run by it: it acts as its own module under either setting (see [Code that enters another flow by itself](CONTEXT-PROPAGATION.md#code-that-enters-another-flow-by-itself-async-runtime)). What a module returns through slothlet is not such a route: with `false`, a returned value is searched for code when it is handed out instead (under `caller.attribution: "precise"`), so code nested in returned data still runs as the module that made it. Under `caller.attribution: "fast"` nothing is handed out wrapped, so `false` there leaves no author check at all: every function runs as whoever runs it. See [Code passed by routes slothlet does not see](#code-passed-by-routes-slothlet-does-not-see). |
| `caller.attribution` | `string`              | `"precise"` | How the definer of code a module hands out is known. `"precise"` wraps a returned value that is itself code (a function, class, class instance, generator, promise, Proxy export) to record its definer, so it is known where the stack cannot tell it, at the cost of `===` for returned functions and about 1 µs per call of one. `"fast"` wraps nothing, keeping `===` and plain calls, and tells every definer from the stack, refusing with `PERMISSION_DENIED` where it cannot. With the permission system not on, nothing is wrapped under either. See [`permissions.caller.attribution`](#permissionscallerattribution-how-the-definer-is-known).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `gating.buffers`     | `boolean` or `number` | `false`     | Whether a typed array or `Buffer` one module hands another is checked for members of its own under string keys (`bytes.item = …`). Checking means listing the array's keys, every index among them: about 14 ms for 64 KB and 400 ms for 1 MB, each time the array crosses. `false` (the default) never lists, so such a member rides along with the array; `true` always lists; a whole number lists arrays of up to that many kilobytes and leaves larger ones unchecked. An array found holding a member reaches the other module as a view. See [Values that cross between modules](#values-that-cross-between-modules).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `search.depth`       | `number`              | `4`         | How many levels of objects, the outermost counted, a value handed into a call or returned out of one is searched for code. A whole number from 1 to 64. See [How far values are searched](#how-far-values-are-searched).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `search.properties`  | `number`              | `512`       | How many own properties one search reads, all levels and all of a call's arguments counted together. A whole number from 1 to 65536. See [How far values are searched](#how-far-values-are-searched).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `rules`              | `array`               | `[]`        | Array of rule objects applied at initialization (earliest stacking order); each is stored by value (see [Rules are stored by value](#rules-are-stored-by-value))                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |

When `permissions` is not provided or `undefined`, the permission system is **disabled** — `isEnabled()` returns `false` and no permission checks run. Existing users pay zero runtime cost.

---

## Caller Identity & Fail-Closed Enforcement

Every gated call or read is attributed to a **caller** — the module whose code initiated it — and the matching rules are evaluated against that caller's API path. Enforcement resolves the caller from the active context; a call proceeds through the rules and default policy only when a genuine, host-rooted caller identity is present.

**Fail-closed by default (v3.12.0+).** If a call or read arrives with **no resolvable caller identity** — the context is present but carries no caller, or the caller is a forged wrapper that slothlet did not create — it is **denied**, regardless of `policy`. Earlier versions failed _open_ here, exempting such calls from enforcement entirely; that was an enforcement gap, not intended behavior. Genuine host-initiated calls — from outside any module context, and any `run()` / `scope()` descended from the host root — always carry a trusted identity and are unaffected.

To restore the old fail-open behavior for absent-caller calls, set `permissions.caller.anonymous: true`. Prefer leaving it closed; opt out only if a concrete flow depends on the previous behavior.

**Construction is enforced like calls.** Inter-module construction via `new self.x.Foo()` is permission-checked exactly as an ordinary call to `self.x.Foo` — earlier versions ran the `construct` trap without a permission check, so construction could bypass gating. Host-initiated construction stays exempt, mirroring call enforcement.

**Class-instance methods are enforced as their creating module.** When a module returns a class instance, calls to that instance's methods are attributed to the module that created it — so an instance method's `self.*` calls are gated identically to that module's plain functions.

**A method passed its own node receives the instance.** When a method of an instance is passed its own node, it receives the instance itself, as in plain JS, if the caller may read that node in full: permissions off or disabled, the host, or a caller no rule could refuse a read beneath the node. A caller refused a read beneath the node passes a node that stays a node. Whatever the method then hands on, such as the instance passed to a callback or to another module's function like `fn(this)`, is the instance's module handing out its own instance.

---

## Runtime choice & the permission boundary

The permission system is an **enforced boundary under the async runtime** and a **cooperative / intra-app least-privilege boundary under the live runtime**. The dividing line is the runtime, not the platform — a browser is on the cooperative side because it has no `async_hooks` and therefore always runs live, but choosing `runtime: "live"` in **Node** puts you on that side as well. This is a property of what the platform can enforce, not a slothlet limitation, and it is worth understanding before relying on permissions outside the default.

**Under the async runtime** (the default, and Node-only) the boundary has teeth:

- slothlet's engine internals (`context-async`'s `getContext()`, the permission manager, the wrappers) live under the package's private `imports` (`#handlers/*`, `#factories/*`, `#helpers/*`, `#builders/*`, `#modes/*`, `#processors/*`, `#slothlet`), which Node resolves **only from files inside slothlet's package** — external code cannot import them, and none of them is in `exports` (`@cldmv/slothlet/handlers/*`, `/helpers/*` and the rest throw `ERR_PACKAGE_PATH_NOT_EXPORTED`).
- A module's own files reach slothlet only through `@cldmv/slothlet` and its runtime (`/runtime`, `/runtime/async`, `/runtime/live`). Every other file of slothlet's (`/errors`, `/i18n`, `/vite`, `/files`, `/sanitize`, the internals above), named by its specifier, its URL or its path, imported or required, is refused to them with `MODULE_INTERNAL_NOT_IMPORTABLE`, under Node's loader and through the `@cldmv/slothlet/vite` plugin alike. The host's own imports of those files are unchanged. What those files export that hands out a live part of slothlet or changes its state answers only slothlet's own files and the host: a module that comes to hold such an export (an import by URL in a browser, a value the host hands it) is refused every use of it with the same error. See [MODULE-STRUCTURE.md](MODULE-STRUCTURE.md#what-a-module-imports-from-slothlet).
- Per-request context is isolated with **AsyncLocalStorage**, and enforcement fails closed on an absent/forged caller.

So a dependency loaded into a Node process has no supported path to the raw instance and cannot step around the gate.

**Under the live runtime the second of those guarantees is unavailable.** `AsyncLocalStorage` is what makes caller identity intrinsic: the store follows the flow across every `await`, timer, and callback because the engine carries it. The live runtime exists for hosts that have no `async_hooks` at all, so it keeps identity in a single field that unwinds when a call returns, and carries it across deferred work by **patching the boundaries** instead — `EventEmitter` registration, `setTimeout` / `setInterval` / `setImmediate` / `queueMicrotask` / `process.nextTick` / `requestAnimationFrame` / `requestIdleCallback` / `scheduler.postTask`, promise reactions (`then`, and `catch` / `finally`, which register through it), `EventTarget.addEventListener`, IDL `on*` handler properties (every `on*` accessor of every `EventTarget` interface the global object exposes — `HTMLElement`'s `onclick`, `Document`, `XMLHttpRequest`, `WebSocket`, `Worker`, `MessagePort`, IndexedDB requests and so on — plus the global object's own, such as `window.onload`), and the `MutationObserver` / `ResizeObserver` / `IntersectionObserver` / `PerformanceObserver` / `ReportingObserver` constructors. Each captures the registering module at registration (or construction), which is the only moment the information exists.

A callback is pinned to the context that actually registered it: a module call executing synchronously at registration, or a suspended call whose code is on the stack. A registration the stack attributes to no call is the host's, and so is one it cannot attribute. Such a callback then runs as the host, rather than as whichever call happens to be the only one suspended when it fires; permission checks treat it as host-initiated, as they do any host call. That holds for every instance the callback calls into, not only the one it was registered against, and across the callback's own `await`s: after one, the callback's frames match no suspended call, so it is the host's (rule 3 below). `await` is unaffected by the promise patch — on a native promise it does not go through `then`.

Patching covers the boundaries a module reaches through the globals it was given, which is what ordinary code does. It does not — and cannot — cover every boundary. Any Node API that takes a completion callback (`fs.readFile` and friends), a scheduler reached through a second realm (`iframe.contentWindow.setTimeout`), a listener written straight into an emitter's internal handler list instead of registered through `on()`, a reaction registered through a promise's `then` captured before slothlet loaded, and a scheduler reference taken before slothlet loaded (`const later = setTimeout`) are all outside it. `import { setTimeout } from "node:timers"` is covered: slothlet patches the builtin's exports and has Node refresh its ES module bindings.

Which of these each runtime actually needs differs, and it is worth being precise about:

| Boundary                                                                                                                                                                      | async runtime                                                                                                                                 | live runtime                                                                                                                                                                |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `EventEmitter` registration                                                                                                                                                   | needed — restores the store so a listener can use `self`                                                                                      | needed — carries the registering module's identity                                                                                                                          |
| Timers / microtasks (`setTimeout`, `setInterval`, `setImmediate`, `queueMicrotask`, `process.nextTick`, `requestAnimationFrame`, `requestIdleCallback`, `scheduler.postTask`) | not needed — AsyncLocalStorage already spans them                                                                                             | needed                                                                                                                                                                      |
| Promise reactions (`then`, `catch`, `finally`)                                                                                                                                | not needed — AsyncLocalStorage already spans them                                                                                             | needed                                                                                                                                                                      |
| `EventTarget.addEventListener`                                                                                                                                                | needed — this boundary drops the store entirely, so `self` was unusable inside a listener                                                     | needed                                                                                                                                                                      |
| IDL `on*` handler properties (every `EventTarget` interface's, and the global object's)                                                                                       | not needed — AsyncLocalStorage already spans them                                                                                             | needed                                                                                                                                                                      |
| Observer constructors (`MutationObserver`, `ResizeObserver`, `IntersectionObserver`, `PerformanceObserver`, `ReportingObserver`)                                              | needed — the platform calls the callback from wherever the observed change happened, so it restores the store the observer was constructed in | needed                                                                                                                                                                      |
| `AsyncLocalStorage.snapshot()`, `AsyncLocalStorage.bind()`, `AsyncResource` (construction, `runInAsyncScope`, `bind`)                                                         | not needed — they carry the store themselves                                                                                                  | needed — what they run is pinned to the load or call that made them; anyone else's code run through them runs as the code that used them (Node only; a browser has neither) |

The patches are installed when the first instance is created and removed only once the **last** one shuts down. They replace process-global functions, so removal is global too: taking them away while another instance is still running would leave that instance's deferred work unattributed, and an unattributed caller cannot reach `self` at all — turning reads the rules permit into refusals. Two copies of slothlet in one realm (two installs of the package) each patch the same globals, one over the other, and may unpatch in either order: a copy whose wrapper is still under another's when it unpatches leaves it in place as a pass-through, and the last restore puts back the original from under every such wrapper.

**What happens at an unpatched boundary is a refusal, not an escalation.** `self` resolves only while a module is executing (see below), so deferred work that lost its identity gets no `self` at all — it throws `CONTEXT_NOT_ACTIVE_SELF` rather than quietly running with the host's authority. That is what keeps an unenumerable surface fail-closed, and it is why the patches above should be read as **keeping ordinary deferred code working and correctly attributed**, not as the boundary itself. The boundary is the pair of rules that do not depend on enumerating anything: `self` requires an executing module, and a reference read out of the api remembers who read it.

One route does not read `self` at call time and so is not covered by that guard: a module captures an api function while it holds it (`const fn = self.db.write.erase`) and invokes the captured reference later. It is handled a step earlier instead. **A reference read out of the api carries the identity of whoever read it**, recorded at the read — the last moment that identity is known — so the reference enforces as its capturer wherever and whenever it is called, through any boundary, patched or not.

That identity is a floor, not a substitute for the live caller: both are checked. Handing a captured reference to a module with fewer rights does not lend it anything, because the recipient is still enforced on its own account. Nothing changes for a module using its own reference, or for the host reading through the bound `api` object — with no module executing there is nothing to record, so host access is untouched.

**Overlapping calls.** The live runtime's caller field can name only one call, and it is restored call by call as each settles — in settle order, not entry order — so once module calls overlap it can name a call that is suspended, or one that has already finished. Identity is therefore resolved from what is actually in flight, in this order:

1. **A module entered synchronously is the caller** for as long as its body is on the stack — a nested leaf, or a callback pinned with `self.slothlet.pin()` — however many other calls are suspended. An `await` continuation only resumes on an empty stack, so nothing else can be running underneath it.
2. **With no module call in flight**, the caller is the host (or, inside a `run()` / `scope()` a module opened, that module). In Node, code that picks up after an `await` in a flow a module's call started is still held to that call ([#1782](https://github.com/CLDMV/slothlet/issues/1782)): a host `async` function a module calls runs only as far as both the host and the module are allowed after its own `await`s, as before them and as on the async runtime. Code runs as the host only where the host started it, in a resource's scope as outside it ([#1524](https://github.com/CLDMV/slothlet/issues/1524)): a host function a module's code calls, hands a timer or a promise, or fires with its own `emit()` runs as far as that module may, and a module's function the host holds and calls itself runs as that module. A callback the host pinned (`slothlet.pin.caller()`) stays the host's whoever runs it, and so does a host function that a module's `AsyncResource` subclass calls from its `runInAsyncScope()` or `bind()` when the host called that method.
3. **With one or more calls suspended**, the call stack decides. One suspended call is not assumed to be what is running: host code can run meanwhile, after its own `await` or in a callback it registered while nothing was in flight. This applies to the live runtime only (the browser, or `runtime: "live"` in Node); the async runtime knows the caller without reading the stack.

   Each frame is placed by its location:

   - **A suspended call's file** — the file the call entered through, compared by real path as well, so a base reached through a symlink still matches.
   - **Instance code** — every file slothlet loads for an instance, a leaf and each file it imports wherever it lives, carries the instance's import tag (in Node, and through the vite plugin), and the instance's CommonJS copies are known. Slothlet records which files each of the instance's files imports, so such a frame belongs to the suspended calls whose leaves import its file. Instance code that no suspended call imports means a module is running that no suspended call accounts for.
   - **A module's folder** — an untagged frame (in a browser, a file a leaf imports carries no tag) under a module's root folder (`base`, or the folder given to `api.slothlet.api.add()`; the deepest root wins) belongs to that module's suspended calls.

   The code that is running is the job's. When the job is a suspended call resuming — the outermost frame is the function the call entered, in its own file, with nothing below it but the microtask runner — it runs as that call, and so does everything it calls: a handler another module registered with it, or a function another call returned, as the async runtime attributes them. The same holds when the job starts in a function nested in that export, or in a promise callback it made, while that call is the only one of its file waiting: the call picked up again, and another module's function it runs since (`(await self.bag.make())()`) runs as its definer with that call as its caller, under `"precise"` and `"fast"` alike. With several calls of the file waiting and no name to tell them apart, the access is held to all of them (see One of several calls, below). The exception is code the call was handed by a call higher up its chain — a callback, a getter, a `toString` — which runs as the call that supplied it (see [Code a caller hands to a leaf runs as the caller](#code-a-caller-hands-to-a-leaf-runs-as-the-caller)). Any other job (a callback an unpatched boundary started, say) is every frame of the synchronous part placed in one of these ways — the callback and the helpers it called or was handed to — and all of them have to agree on the call: a module calling another module's helper is still itself (the helper's file is imported by both, the module's own frame narrows it), and a module's callback run by another module's function is refused. Instance code that no suspended call imports refuses too, rather than taking another module's identity, unless it is an async function picking up that a suspended call is awaiting (see One of several calls, below). In Node an untagged frame at a file the instance loaded under its tag (a leaf, or a file of its import graph) is another copy of it (a package's or the host's own import of that file), so it counts as code no suspended call accounts for; a file the instance never tags (a file of another package, however the import reaches it, which stays shared on purpose) is placed by its folder. A helper of the module's own package reached through its `#imports` or a self-reference is tagged like a relative import of it, so it is the instance's copy (#715). A TypeScript leaf is matched by the compiled copy it runs from. A resumed call that handed the work to a helper in another file first (`await helper()`, where the helper then runs a handler) is a job of the second kind; wrap such handlers with `pin` to give them their registering module's identity. The `at async` frames beyond the synchronous part are the flows awaiting it; they only narrow a job placed among several calls, or place a job whose own frames are all unplaced.

   Only when no frame on the stack is placed at all does a frame naming a suspended call's entry function place it: a package a leaf re-exports from runs inside that function or in code it awaits, which the stack lists as `at async <name>`. A name is the weakest evidence, since any code can carry it. Host code calling a function of its own that shares a suspended entry's name (`run`, `handle`) with nothing else placed on the stack is therefore attributed to that call and held to its rules — it fails closed, but it is not the host's. The same holds for host code running in a CommonJS file a module's leaves also require: Node loads such a file once, under one path, for the host and the module alike.

   A stack with none of the suspended calls on it is the host's (rule 2). That is only said of a stack read to its end: when the top 50 frames place nothing and the stack goes on past them (Node's own code, a package or the host recursing before it calls an api function), it is read further out, past 1024 frames when it has to go that far, to the code that started the recursion. A module's call that picked up after an `await` and has a package call one of its api nodes from the bottom of a deep recursion is so still that call, and the host recursing in its own code is still the host. Past 1024 frames the read answers only what the running call's own code settles, and only that, for a call and a read alike: the call's own code settling the access as its own goes to any depth, and everything else past the limit is refused — the host's own recursion with no module frame on the stack, a host function's or a package's code the call runs, and another module's code. The deeper read is only made in that case; on the machine it was measured on, a host api call from 60, 200, 600 and 1000 frames of the host's own recursion while a module's call was suspended took about 1.6, 2.9, 6.5 and 10.6 ms where the 50-frame read took about 0.8 ms (five identity reads per call, each reading the stack again).

   **Cost.** While any live-runtime call is suspended, every identity read made with nothing entered synchronously reads the stack: each host api call, each `self.*` call a resumed module makes, and each promise reaction registered anywhere in the process (`then` is patched for the live runtime so a fire-and-forget reaction keeps its registering module). On V8 the frames are read as structured call sites. The read takes the top 25 frames, and the top 50 only when those were cut short without settling the answer, and reads on to the stack's end when those 50 place nothing (see above); it costs from a few to tens of microseconds, depending on stack depth and the machine, and only past the limit does the read past 1024 frames add to that: about +0.25 to 0.65 ms at 1,200 frames and about +3.8 ms at 4,800, on the machine it was measured on. What it matches against — the files each instance loaded, its import graph — is built once and rebuilt only when the instance loads more, so the cost does not grow with the number of leaves. Nothing pays it while no call is suspended, inside a call's synchronous part, or on the async runtime.

When the running code belongs to several suspended api paths and no frame tells them apart — they resume in a file both import, and none of their own entry files is on the stack — identity is **unresolved** and the access is refused rather than guessed. The same holds when the stack cannot tell whether the running code is one of the suspended calls at all. An access made under an unresolved caller is refused with `PERMISSION_DENIED`: in every mode, whatever the code's definer may do, and whatever reference it goes through — a `self.*` read, a node read before the `await`, a node the host handed in, or a function or class instance another module handed out (it is not run on its definer's rights alone). It is never checked as the definer alone, never as one of the calls it could be, and never as the host, also when a lazy node it reaches loads after the other calls have settled. Only code that no suspended call accounts for is read by its frames, as code the host runs outside any call is, and refused too when they name no definer.

**One of several calls.** In two situations the stack names a set of suspended calls rather than one. The access is then allowed only when every call of the set allows it: it is checked against each of them and refused when any one refuses, so the code is never given more than the call really running may do.

- **Several calls of one file are waiting and the job picks up in an unnamed function of that file** — a function nested in an export, with no promise callback of the call's to carry it. The job is one of that file's waiting calls. `export const inNested = () => attempt(async () => (await self.bag.make())())`, picking up while `sup.inExport` is waiting too, is held to `sup.inNested` and to `sup.inExport`.
- **Another module's async function picks up after an `await` inside a waiting call whose file does not import it** — a function another module handed out, or a helper file's function a leaf handed out, that a call ran and is awaiting (`await fn()`). The stack shows that a suspended call is awaiting the function, not which call started it (a promise can be awaited by a call other than the one that made it), so the access is held to every suspended call. A function no suspended call is awaiting stays code no suspended call accounts for.

Whose code is running is told by its frames when the access is checked, as everywhere else: another module's function runs as its definer, and the calls of the set are the callers that all have to allow it. Where every call of the set is allowed, the answer is the one the async runtime gives. Where one of them is denied the access is refused, also when the call really running is an allowed one, which the async runtime, knowing the call, allows. A call of the set that cannot answer for the code (one pinned to the host, or code running as no module) leaves the access refused.

A `run()` / `scope()` such code opens is seeded with one call of the set, not held to all of them: the frames place the resumed job's own leaf frame — the call of the set that picked up again and runs the code that opens it — and the scope is seeded with that call's identity, its own ceiling included, with the callers the frames place further out, as the async runtime seeds it with the opening flow's call. The scope's store keeps the call's record so that it reads one identity, and reads it back with the seed's ceiling, never instead of it: the ceiling holds the scope to the seed's starter and callers, so a deny on either refuses, as it does on the async runtime — a function of another module's, handed out through a global or a return, included. Several of the set can answer as the placed leaf (a leaf's code handed to another call runs as the leaf inside it, beside the leaf's own waiting call): the seed is then held to every one of them, their ceilings and the calls that handed code down to them combined, under a plain record of the combined ceiling — no one call's own record, so it names no supplier of its own, while the definer read still stands. Where no waiting call is placed, or waiting calls of more than one leaf, or the frames tell nothing of the running instance's, the scope is seeded with the set as every other access is (#1639).

Only the permission check is settled this way. What the code is told about its call is one call's, not necessarily its own: `metadata.caller()` reports the caller of the call of the set that started waiting first. `context` is the store's the calls are waiting on (the calls of a set are all calls of one store: the instance's own, or one `run()` / `scope()` flow), which is the right one: calls of different `run()` flows are on different stores, and the live runtime keeps concurrent flows apart (in Node in every permission mode; see [CONTEXT-PROPAGATION.md](CONTEXT-PROPAGATION.md#concurrent-run-and-scope-flows-in-the-live-runtime) for the browser's limit after a bare `await`). A callback registered from such code (a `then` reaction, a listener) is not pinned to a call. Telling the call itself is tracked in [#756](https://github.com/CLDMV/slothlet/issues/756).

**A flow no call waits for.** A module's call can start an async function and return without awaiting it or returning its promise. The async runtime carries the call into that function's flow, so the module's rules hold it however long it runs. In the live runtime, once that call has returned nothing says which call started the function. Code of the instance (a leaf's file, a helper file it imports) that picks up after an `await` with no call waiting for it is therefore held to every module of the instance as well as to its definer, unless the host's own code is what awaits it: with nothing denied it runs as before, and where any module would be refused, it is refused. Code the host or a package calls synchronously keeps its caller's answer, and so does a callback Node runs (a timer's, an emitter's): one a module registers is pinned to that module, one the host registers is the host's. One difference from the async runtime follows: the host starting a module's async function without awaiting it in its own code (taken as plain data, or any function under `"fast"`) is refused after the function's first `await` while some module is denied what it does, where the async runtime, knowing the host started it, allows it. Under `"precise"` a function returned as it is is a stand-in whose call the runtime tracks, and it answers as in the async runtime. A browser that lists no awaiting flows gives no such sign, and holds the code to every module. While other calls are waiting, such code stays code no waiting call accounts for (above). Under Node the live runtime also records which module call a flow was started in, through V8's promise hooks (installed while any live instance exists, to carry each `run()` / `scope()` flow; the starter is recorded while a live instance with permissions on exists): a flow a module started stays held to that module (and to its definer) whoever awaits it later. That covers a promise the module left on `globalThis`, on an object of the host's, in data it returned or in an event, awaited by the host's own code or by another module's waiting call, as the async runtime's store has it. A flow the host started itself stays the host's. Where there are no promise hooks (a browser) that record is not available, and the rule above stands as it is: under `"fast"`, or for a function nested in data, the host's own code awaiting a promise a module started and left for it runs as the host plus the function's definer, not as the module that started it.

A leaf entered from any of these situations takes as its caller the identity resolved this way at the moment it is entered, so `metadata.caller()` and `pin.caller` report the same caller enforcement admitted the call as — never the shared field, which can name a call that has already finished. On the async runtime a raw function of a module that the host calls gives `null` to the leaf wherever it asks for its caller, in the leaf's synchronous part as after an `await`, whether the call read the stack or not (the reading target gives `null` there too): no call names the raw function as its caller, and nothing of it is left once the leaf runs. On the live runtime the leaf's `metadata.caller()` names the module's function (`guest.run`, say). A leaf that returns a primitive and asks `metadata.caller()` later, from a timer, after a raw function of a module called it, gets `null` on the async runtime for the same reason.

**Several instances.** The active instance is one field shared by every instance and restored the same way, so with two instances in flight it can name the other one. It is resolved like the caller: while code runs synchronously inside a call the field is exact; otherwise the suspended calls of every instance are told apart from the stack. Each instance imports its own copy of a leaf (under a `?slothlet_instance=…` query, in Node and in the browser), so a frame also says which instance it belongs to, even for two instances built from the same folder. A CommonJS file runs under one path, so its frames carry no tag; each instance's copy of the file is compiled from the source plus a comment of its own, and the hash of the script a frame runs in names the instance (and the mount) whose copy it is. Code in a CommonJS file two instances load is told apart the same way, and stays that instance's after it reloads, restarts or shuts down.

Because this reads locations, it inherits their limits: a file reached only through a dynamic `import()` with a computed specifier is still the instance's, but the vite plugin cannot see which leaf imported it, so outside Node's own loader code running in it is refused; in a browser, a file a leaf imports is told apart only by its module's folder, so a callback in one module's folder can run as another suspended call of the same module; a bundle that merges files, or a `//# sourceURL=` comment that renames a script, changes the locations an engine reports; and a module that imports another module's leaf file itself and hands its entry function to the engine as a thenable's `then` makes that function run exactly as the call resuming would, so an entry that runs a callback it is given would run that module's callback as itself. These are the cooperative-boundary terms described above.

That is why the live runtime is a cooperative boundary and the async runtime is an enforced one. In Node, prefer the default async runtime whenever the permission system is load-bearing; reach for `runtime: "live"` when the host cannot provide `async_hooks`, and treat its enforcement as least-privilege among modules you trust.

**In the browser the module-privacy guarantee does not hold either**, and cannot. Every module slothlet serves — its own internals _and_ your API leaves — is a plain URL that any script on the page can `import()` directly, regardless of `exports` / `imports` or the importmap; hiding a specifier does not hide the file. Any same-origin script also has full DOM / network / storage / global authority, so it can reach shared state and interfere with setup. Browsers provide real isolation only through **iframes / Web Workers**, which the _application_ must architect — a library cannot impose it.

Concretely: the public runtime exports (`self`, `context`, `instance` from `@cldmv/slothlet/runtime`) hand a leaf only the **gated** api (`self.*` is enforced), context data, and an id string — no raw instance. A leaf running in the browser can still `import()` an internal file, or a sibling leaf's file, by URL. What the internal file exports that is slothlet's own answers only slothlet's own files and the page's code (see [MODULE-STRUCTURE.md](MODULE-STRUCTURE.md#using-what-slothlets-own-files-export)); a sibling leaf's file imported by its plain URL is a module of the importer's, never the leaf's (see [a helper file's code](#file-level-code-has-its-own-permission-path)), but one imported under the exact URL slothlet's loader built for the leaf, tags included, is the leaf's own module, outside the gate. Bundling slothlet's internals would close the _internals_ door, but not the leaf-to-leaf one, so it does not make the browser a hard boundary.

### Why the browser cannot be made a hard boundary

This is worth stating outright rather than leaving as an inference: **a browser deployment cannot be made fully safe against adversarial code, and slothlet cannot change that.** Three separate things stand in the way, and none of them is a defect that a future release closes:

1. **Every module is a URL.** Any script on the page can `import()` a leaf — or slothlet's own internals — directly, bypassing the api and its gate entirely. Package-level module privacy has no browser equivalent; hiding a specifier does not hide a file that the page must be able to fetch.
2. **The page owns the globals.** A leaf can hold a reference to a scheduler captured before slothlet loaded, register a listener by writing an emitter's internal handler list rather than calling `on()`, or reach a second realm — `iframe.contentWindow.setTimeout` is an unpatched scheduler in the same process. Boundary patching is cooperative by nature; code that sets out to avoid it, can.
3. **There is no `AsyncLocalStorage`.** This is the root of it. In Node the async runtime needs no list of boundaries: the engine carries the store across every `await`, timer and callback, so identity is intrinsic and there is nothing to step around (its `async_hooks` hook only tells apart code that enters a flow by itself; see [CONTEXT-PROPAGATION.md](CONTEXT-PROPAGATION.md#code-that-enters-another-flow-by-itself-async-runtime)). A browser has no equivalent, so the live runtime has to reconstruct identity at each boundary it knows about — and a reconstructed answer is only as complete as the list of boundaries.

The failure mode of all three is a **refusal, not an escalation** — work that loses its identity gets no `self` at all, and a captured reference still carries whoever captured it. So the cost of an unpatched path is that a leaf loses access it should have had, never that it gains access it should not. That is the right direction to fail, but it is not a sandbox.

The only way to close this would be to refuse to run, or to withdraw enough of the api that browser use stops being worthwhile. Neither is a trade worth making for a boundary that is cooperative by design. **If and when browsers ship an `AsyncLocalStorage` equivalent** — the TC39 `AsyncContext` proposal is the candidate — the third point goes away and the browser could run the same enforced model Node does. The first two would remain: they are properties of the platform, not of the runtime.

**Guidance.** Treat live-runtime permissions — in the browser, or in Node under `runtime: "live"` — as **least-privilege among cooperative modules you trust**: a way to keep your own code honest and catch mistakes, not a sandbox for adversarial or untrusted third-party leaves. If you need a hard boundary in the browser, isolate the untrusted code in a Worker or iframe at the application level. The enforced, adversarial-resistant boundary is **Node under the async runtime**.

### Code a caller hands to a leaf runs as the caller

A leaf that converts, reads or calls a value it was handed runs code the value carries: `String(v)` and a template literal run a `toString`, `+v` runs a `valueOf` or `Symbol.toPrimitive`, `JSON.stringify(v)` runs a `toJSON`, `v.x` runs a getter or a Proxy `get` trap, `key in v` runs a `has` trap, and `fn()` runs a callback. That code belongs to the module that supplied the value, not to the leaf, so an api call it makes is the supplier's. Were it attributed to the leaf, any module could borrow every right of any module it is allowed to call simply by handing it an object with a `toString`.

Both runtimes therefore tell the two apart. A call handed a receiver or an argument that can carry code is marked when it is entered: a function, a Proxy, an object whose prototype is anything but `Object.prototype`, `Array.prototype` or `null`, an accessor property, plain data that can still be changed, or plain data that nests one of these or nests deeper or wider than [`permissions.search`](#how-far-values-are-searched) reaches (four levels and 512 properties by default). Only **deeply frozen** plain data — frozen objects and arrays holding only primitives and more frozen plain data — and slothlet's own api nodes leave a call unmarked. The mark is decided once, when the call is entered, so a value its caller could still change afterwards — give it a getter, a `toString` or a prototype, or put a function in it, while the leaf awaits or from code the leaf calls back into — has to mark the call from the start. The mark is decided without running any of the caller's code: only `typeof`, slothlet's own registries, `Object.isFrozen`, and the prototype and own property descriptors of a value already known not to be a Proxy are read. In the browser a Proxy cannot be recognised, so every object marks the call there.

While a marked call runs, an identity read takes the frames on the stack below slothlet's own, up to where slothlet entered the leaf (or, for a leaf resuming after an `await`, up to the microtask runner), places each on the chain of calls that led to the leaf using the location rules described above, and fails closed:

- every frame is placed on the leaf and on no other call of the chain: the leaf's own code is running, and the leaf is the caller;
- a frame is placed on calls further up the chain: the nearest of them supplied the code that is running — wherever that frame sits, so the leaf's own function called from a closure its caller handed it (`run(() => useSecret())`) runs as the caller;
- anything else — evaluated code, code compiled under a location it does not belong to (see below), an innermost frame no call can be placed on (a package, the host, a Node internal calling an api function it was handed; inside a leaf with no file, see below), a helper file the leaf shares with another call of the chain, instance code none of them accounts for — is taken to be the code of the call that made the leaf's.

A leaf the host adds as an object or a function (`api.slothlet.api.add(["host", "records"], { apply(options) { … } })`) has no file of its own. It is its own entity, identified by its path (`host.records.apply`), not by the file its function was written in, and its permissions are the rules for that path. The same object added at another path is another leaf, held to that path's rules. Only a leaf host code adds is such an entity: a node a module assigns (`self.made = { … }`) and a leaf a module mounts with its own `api.slothlet.api.add` have no frame placed on them either, so inside a call handed code or data that can still be changed their code runs as the call that made theirs. While a leaf the host added runs, everything inside its call runs as the leaf except the code its caller handed in:

- code of the calling module, wherever its file is and however it was loaded, runs as the caller: a frame placed on a call up the chain runs as the nearest such call, and a file of the module's that slothlet did not load (one reached through a package scope's `"imports"`, one a package's `import()` loaded for it) or a copy of its file runs as the call that made the leaf's, even when the leaf's own code is running further out;
- evaluated code (`eval`, `new Function`, `vm`, a `//# sourceURL=` comment) runs as the call that made the leaf's;
- everything else runs as the leaf: its body, the host's helpers in any of the host's files, and package code, whoever loaded the package — one only the host loaded, one another module loaded too, or one the calling module imports itself.

A frame is never placed on a leaf other than the one entered. With `ext.b.** → host.records.**` and `host.records.** → store.**` allowed and nothing letting `ext.b` open a partition, `ext.b.work` calling `host.records.apply({ id: "x" })` gets the partition opened as `host.records.apply`, whether the leaf opens it itself, through a helper or through a package, even one `ext.b` imports too; `host.records.run(() => self.store.partition())` is refused as `ext.b.work`, and so is a function of a file of `ext.b`'s outside its folder, a getter, `toString`, Proxy trap or thenable `ext.b` wrote in the argument, or evaluated code it made. A frozen argument gets the same answers. Libraries several modules share are meant to be shared through the runtime `context` (see [CONTEXT-PROPAGATION.md](CONTEXT-PROPAGATION.md#code-that-enters-another-flow-by-itself-async-runtime)). not imported by each module.

A frame is held to the script its location's code runs in. Every Node release slothlet supports reports the SHA-256 of the source each frame's script was compiled from (`CallSite#getScriptHash()`); slothlet records the hash of the source each instance module was loaded from, and of the script a leaf's own function runs in when slothlet enters it. Each file slothlet loads for an instance (an ES module under the instance's tag, a CommonJS file its scope requires) ends with a comment holding a random value, added as the file loads: drawn for the file, or, for a CommonJS file, for the file in that instance's scope and mount, so the script slothlet loaded hashes as no copy made from the file can. Code compiled under another module's location — `vm.runInThisContext`, `new vm.Script`, `vm.compileFunction`, `vm.SourceTextModule` or `Module#_compile` with that module's file name — is therefore not that module's code, even when it is compiled from the file's exact source ([#691](https://github.com/CLDMV/slothlet/issues/691)): it is treated like evaluated code. A frame placed only by its plain path — anywhere in a module's folder, or at a CommonJS file a leaf required — has to run the source of the file on disk at that path: slothlet hashes the file once and compares. Code compiled under a file name that does not exist, or under a real file whose source is something else, is therefore placed on nothing, also inside a module's call: run by that module's code, it does nothing as that module. Module code cannot load a copy of a leaf's file: an import, re-export or `require()` of a leaf file made by a leaf or by a lib file it loaded is refused with `MODULE_LEAF_IMPORT_REFUSED`, in every permission mode (see [Leaf Files Are Not Imported](MODULE-STRUCTURE.md#leaf-files-are-not-imported)). A copy the host loads, by a raw `import` or by a `require()` anywhere but in slothlet's own load of the leaf, is a module of its own, which slothlet did not load for the leaf, so its frames are placed by who imports it rather than on the leaf, and the host running its code is refused. That holds when the `import` names the leaf's instance and mount tags too: code runs as a leaf's only from a URL slothlet's loader imported the file from (its last 64 for each file, reloads included), and Node's loader drops the mount tag from a URL a module writes out. The source of a file slothlet did not load for an instance (the host's own files, a package's file under `node_modules`) is compared with the file on disk, so a copy compiled from such a file's exact source is placed as that file. A module that registers module hooks of its own (`module.registerHooks()`) sees the source of the files loaded after that, comment included, as any hook does.

A leaf's function handed over as a value — the very function slothlet wraps — is checked when it is handed over: the call it is handed to is gated as though the caller had called that leaf through `self` as well, so handing a module its own `useSecret` gets the caller nothing it could not call itself. The same holds for such a function held in plain data the call is handed.

A leaf whose own code runs through a helper it shares with its caller, or hands an api function straight to a package that calls it, is therefore checked as its caller as well as itself while it was handed code. That only ever narrows what it may do.

Code supplied this way runs as its supplier, and the leaf it runs inside is its ceiling: **both have to be allowed**. The target sees the supplier in `metadata.caller()`, and `metadata.self()` inside the supplied code reports the supplier too. The leaf keeps its own rights for its own code, so asking a permitted module to do something on its own account still works, and the supplier gains nothing the leaf could not have done either. The ceiling travels with every identity taken while such code runs: `pin`, `pin.caller`, pinned hooks and event subscriptions, a captured reference, a lazy chain's waiting proxy, and a `run()` / `scope()` the code opens all carry it, so a pin cannot carry the supplier past what the leaf may do. Every decision taken from the identity holds for both: an assignment to `self` and a write to an owner-locked context key are allowed only where the supplier and the leaf both own the member or key; a hook is registered, and fires, only where the supplier and the leaf may both hook; an event subscription is delivered at the stricter of their two levels; a principal's resolver runs with the leaf as its ceiling; unregistering or invalidating a principal, or removing a rule, has to be allowed to both modules; `permissions.self.access()` answers for both and `permissions.self.rules()` lists only the rules both share; and a version discriminator that would route the two differently routes to the default version — which is then gated for both, so a version either of them may not call is refused rather than reached.

A slothlet function a module reads out of `self.slothlet` stays that module's: `event.on`, `hook.on`, `permissions.principal.register`, `scope`, `pin.caller` and the rest run as the module that read them, with whoever calls them later as a ceiling as well. Handing one to another module — bound to its arguments, say — so that module calls it gets the reader nothing: the subscription, hook, principal or scope is still the reader's, under both. Called by the module that read it, it runs exactly as before.

A getter or setter of an object a module exports runs as that module, under whoever reads or writes it — the rule for code a module hands out, below — and reading or writing it is checked as a call through `self` is: the reader has to be allowed to call the api object that holds it. Writing a setter is also decided by the rules of the setter's own path, as a write to a data member is. When the host writes such a setter, the assignment itself is not refused, but what the setter's body writes to the api, through `self` or through `this` where that is the api node, is held to its module's rules: a write rule with the caller `**` covers the module itself, so it refuses the body's write. A setter of a class instance or an array the module exports runs on the module's own object when it is written outside a run or in a partial scope, not on the api node: what it changes through `this` there is no write to the api, so no write rule applies to it. An accessor carried onto another module's node by a merge or merge-replace add reads under that node's rules, members its own module contributed included. What a getter returns to a module is held to the rules of the getter's path as the same value stored there as data would be: a primitive or a built-in data object (a `Map`, a `Date`) is read under the read rules of that path; an object, array, class instance, Proxy or function is handed out as the api node the same value stored there would be, so every read, call, write, description and listing through it is decided as through that node (`ns.n.s` read, `ns.n.fn` called, a write under `ns.n` held to ownership and the write rules, a member the module may not read left out of what it lists), for the module that read it, wherever it is handed on to, inside a run as outside one. A node a module keeps reads the object it stands for, as plain JavaScript reads the object a reference holds: once the getter answers another object, or the module puts another object in a data member, the kept node still reads its own, inside a run as outside one, under the rules of the path it was read at. This holds for a getter of a plain object a module exports and for an accessor of a class instance it exports, the instance's own or its class's. A deny on the getter's path therefore refuses reads into what it returns without refusing the read of the getter itself, exactly as a deny on a data member's path does. So a getter is listed (`Object.keys`, a spread, `Object.entries`) only to a caller whose rules allow both the read and the call of its path: a [level](#access-levels) with the read and not the call, such as `:write` or `:read`, leaves it out. The same holds for an accessor put on an api node later — one defined with `Object.defineProperty`, and one on an object assigned through the api (`self.box.late = { get v() { … } }`), at any depth, or inherited by an object it holds — whether it is read, written, or taken from the node's description and run elsewhere. The getter and setter an api node's description reports are therefore the node's own, which run the module's accessor with the node as `this`; they are not the functions the module defined. A Proxy a module exports runs its traps as that module on every operation, through its api node and slothlet's own checks of it alike. A function under a symbol on an api object (`Symbol.iterator`, say) runs as its module when called. An api node holding a function under a symbol, an accessor its object holds that was never adopted, or a module's own Proxy still marks a call it is handed to, like any other value that can carry code.

The members of an api function that are not api nodes of their own are checked the same way. A class or function a module exports carries code no node stands for: a static method or accessor, its `prototype` and the methods and `constructor` on it, a member the module defined on the function without making it enumerable (a Proxy among them), a static `toString`, `valueOf`, `toJSON` or `Symbol.hasInstance`. Reading one is checked as a call of the node it belongs to, so a module that may not call `self.callee.ops.Client` is refused `self.callee.ops.Client.open`, `self.callee.ops.Client.prototype.method` and `self.callee.ops.fn.prototype.constructor` too, however it reaches them: by dot or bracket, `Reflect.get`, `.call` / `.apply`, a member of a member, a frozen node, or an `await` of the chain before the node loads. An instance's prototype is checked the same way, whichever of `Object.getPrototypeOf`, `Reflect.getPrototypeOf` or `__proto__` reaches it: as a call of its class's node, or of the instance's own node when its class can't be told without running the module's code (a `constructor` getter, a `constructor` of the instance's own, a prototype with none, or a Proxy prototype). Each prototype further up the chain that belongs to a class a node stands for is checked against that class's node, so a module allowed `Sub` but not `Base` is refused `Base.prototype` one level up `Object.getPrototypeOf(sub)` or `Sub.prototype.__proto__`. Such a module is not described those members (`Object.getOwnPropertyDescriptor` reports none), except a function's own `prototype`, which is described to it with its value withheld (`{ value: undefined, writable: true, enumerable: false, configurable: false }`) while reading or deleting it stays refused, awaiting the node itself gives it the node rather than the function behind it, and an emitter of a class of the module's own reports to it, by `Object.getPrototypeOf` and through `__proto__` alike, an empty object inheriting from the nearest prototype holding none of the module's code, which refuses any change made through it, so a write meant for the class never lands on a prototype other values share. The emitter otherwise works as a value for a module denied it (`Object.keys`, `await`, handing it to another module). The listeners the node's `listeners()` and `rawListeners()` hand back are held the same way: each is checked as a call of the node of the module that registered it — the first one to register it on the instance, so a module a listener was handed to registering it again does not move it — so a module denied the emitter node gets its own listener as itself and every other one as a stand-in every use of which is refused, while a module allowed the node, and the host, get the functions themselves; a listener no module of the instance registered is handed as the table holds it.

A function's own members are read under its node's rules by every route back to the function, as `fn.prototype.constructor === fn` reads them in plain JavaScript: `self.zz.prototype.constructor.tag`, a description of that `constructor`, and the `constructor` of an instance a module made with `new self.zz()` (or of one a leaf hands it) are refused wherever `self.zz.tag` is, at the api root and at every mount, under both values of `permissions.caller.attribution`. Which value that `constructor` is depends on what the reader is handed for the prototype. A module handed the prototype's handle (another module's class while the permission system is on, below) reads the node there: `self.zz.prototype.constructor === self.zz` (the api root, for the root file's function). Whoever is handed the prototype itself reads the module's own function instead: the host, the module the prototype belongs to, and every module while the permission system is off or disabled. For them `self.zz.prototype.constructor !== self.zz`, and for the host `api.zz.prototype.constructor !== api.zz`. That is by design: an api class node is a wrapper slothlet builds around the class, which returns the class's real instance, not the class itself. For the same reason an instance made with `new` on a class node reports the class, not the node, as its `constructor`, in every mode. `self.slothlet.same(self.zz.prototype.constructor, self.zz)` is `true` for every reader.

A prototype of a module's reached through the api — a class's `prototype`, an instance's or an emitter's prototype by `Object.getPrototypeOf`, `Reflect.getPrototypeOf` or `__proto__`, or the class's `prototype` descriptor — is decided for whoever reads it, when it is read. Code nothing could refuse an access through it gets the prototype itself, as plain JavaScript hands it: the module the prototype belongs to (the module exporting the class, or holding the instance when no node exports the class) while no write rule could refuse it a write at the prototype's path or beneath it, the host, and every module while the permission system is off or disabled. For them `self.owner.bus instanceof Bus`, `Object.getPrototypeOf(self.owner.bus) === Bus.prototype` and `Object.getPrototypeOf(new self.owner.Box()) === self.owner.Box.prototype` hold for a `Bus` and a `Box` they imported themselves.

Any other module, while the permission system is on, gets the prototype's handle: one object per class site, the same every time and by every route, through `self` or holding the node, so `self.owner.Box.prototype === Object.getPrototypeOf(self.owner.inst)`, `Object.getPrototypeOf(new self.owner.Box()) === self.owner.Box.prototype`, `self.owner.bus instanceof self.owner.Bus` and `self.owner.Box.prototype.constructor === self.owner.Box` hold for it. A fresh instance it makes with `new` reports the handle too, so no route hands such a module the prototype itself. The handle is not the object the class holds, so for that module `self.owner.Box.prototype !== Box.prototype` and `self.owner.bus instanceof Bus` is `false` for a `Box` and a `Bus` it imported itself, as `self.owner.Box !== Box` is; `self.slothlet.same(self.owner.Box.prototype, Box.prototype)` is `true` (see [Telling two values apart](#telling-two-values-apart-slothletsame)). A handle handed to the owner or to the host reaches it as the prototype itself.

The descriptor a class's `prototype` reports through the api differs from plain JavaScript's in one place. `Object.getOwnPropertyDescriptor` of a class node reports `{ writable: false, enumerable: false, configurable: true }`, where the class itself reports `configurable: false`, and after `Object.seal` of the node it reports `writable: true`, where the sealed class itself reports `writable: false`. The language holds a property reported non-configurable and non-writable to one value for everyone, and the node hands each reader its own prototype — the prototype itself or its handle, as the rules above decide — so while the function's `prototype` is writable the descriptor may not report it as both non-configurable and non-writable. `Object.seal` leaves the underlying `prototype` writable, and `Object.freeze` makes it non-writable too, so a frozen node reports the frozen shape the class itself does. A plain function's, an arrow's and a bound function's `prototype` are described exactly as the function describes its own.

A class that is the api root has its `prototype` described through a module's `self` as a class node's is, `{ writable: false, enumerable: false, configurable: true }`, whatever the permission mode: the language holds a property reported non-configurable and read-only to one value for everyone, and the root's `prototype` is neither one value for every reader nor kept across a reload to another class. Deleting or redefining it is still refused: a strict delete throws, as it does on a class, and a redefinition as non-configurable returns `false`, since the root describes the property as configurable. A function that is the api root has its `prototype` described as the function describes it (writable, not configurable). Every instance's `self` describes the root of its own instance, whatever kinds of root other instances in the process have, and the `self` the host's code reads in a call's flow never holds a `prototype` fixed.

A named export of a function node defined with `{ configurable: false }` and `writable` left out is described as writable, as a plain function's is, while a write to it is refused and reads keep returning the value it had. A plain function takes the write.

After a reload turns the api root into an arrow, an object or a class, the root lists and describes a `prototype` its target holds as non-configurable, as the target describes it.

The handle reads, lists, describes and calls as the prototype does: `typeof`, its keys, its prototype chain (each prototype further up is its own class's handle), its methods and getters, `instanceof` through the class's node and against Node's own classes. Each access is decided for whoever makes it at the time, whatever it holds and however it got the handle:

| Access through the handle                            | Decided as                                                                                                                                          |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Reading the handle at all                            | A read of the class's node: a module denied it is refused (`PERMISSION_DENIED`), or for an emitter handed the stand-in described above              |
| Reading, listing or describing a private member      | Module privacy: the owning module's code reads `_`, `__`, `___` and `____` members, any other module is refused on every route, the host reads them |
| Creating or changing a private member                | Module privacy as well: refused to every module but the owner, whatever write rules grant it                                                        |
| Any other change (assign, define, delete, prototype) | A write at the handle's path and the member's: the ownership rule, then the write rules (`:write`, `:full`) for whoever makes it                    |

A module privacy keeps a member from is refused reading it (`PERMISSION_DENIED`, the error reading it off the node gets), and the handle leaves the member out of what it lists and describes to that module (`Object.keys`, a spread, `JSON.stringify`, `Object.getOwnPropertyNames`, `in`). An instance of the class reads what it inherits from the prototype the same way: `new self.owner.Box()._data` and `self.owner.make()._helper()` are refused to any other module as `self.owner.Box.prototype._data` is, and `"_data" in instance` is `false` for it. A grant does not lift privacy: `owner.**:write` and `owner.**:full` let another module write the prototype's public members, never create or read its private ones. A grant of the path alone (`owner.Foo.prototype:write`) grants no member beneath it, and a deny beneath a broader grant (`owner.Foo.prototype.hi:write`) refuses that member, since each write is decided at the path of the member written. The built-in rules on the framework's own keys of api nodes play no part here, since a prototype is no node. With the permission system off or disabled no module gets a handle, and nothing is refused.

A closed prototype (frozen, sealed or made non-extensible) has to list and describe every member it holds to everyone holding its handle, as JavaScript requires of a closed object, so a module privacy keeps a member from lists its name too. A private method or getter is described holding a stand-in for its value, whose every use is refused, so that module still lists the prototype as plain JavaScript does (`Object.keys`, `for…in`, `Object.isFrozen`). A private **data member holding a primitive** (`_token = "s3cret"` on a frozen prototype) has no stand-in: the handle must describe it with its exact value, since code allowed to read it through the handle (the owner's own code, or any module while data reads are not gated) gets that value. Every listing that reads the member's description is therefore refused to such a module with `PERMISSION_DENIED`, never answered with the value: `Object.keys`, `Object.values`, `Object.entries`, a spread, `for…in`, `Object.isFrozen`, `Object.isSealed` and `Object.getOwnPropertyDescriptor(s)`. What reads no description still answers as plain JavaScript does (`Reflect.ownKeys`, `Object.getOwnPropertyNames`, `Object.isExtensible`). The owner, the host, and every module while the permission system is off or disabled list such a prototype as plain JavaScript does. To keep a closed prototype listable by every module, hold private data on instances or in the module's own variables, or make the member a getter.

A class exported under two names (`export { Foo, Foo as Alias }`) has one prototype, and a handle at each path: read as `Foo` it is decided at `owner.Foo.prototype`, read as `Alias` at `owner.Alias.prototype`, whichever was read first, so for a module holding handles `self.owner.Foo.prototype !== self.owner.Alias.prototype`, while `self.slothlet.same()` tells them one prototype. An instance's prototype is the handle at the class's own name (`Foo` here, the class's `name`), or at its first export when no export carries that name.

A module holding the object itself, in its own binding of the class, may hand it on, at any depth, by any route a value crosses between modules through slothlet: returned (inside an object, a frozen object or a `WeakRef` included), passed as an argument (nested in plain data or a frozen object included), thrown or rejected with on an error, carried by the error an `:error` hook another module registered is handed, or emitted as an event's payload (`self.slothlet.event.emit`) to a listener another module registered, delivered at once, through a host strategy's `defaultDeliver`, or later with `deliver`. A listener of the emitting module's own, and one the host registered, hears the payload as it was emitted. While the permission system is on, a module other than its owner gets the handle when it reaches it: at the class's path when a node exports the class under one name, and for a class exported under several names a handle deciding each change at every one of them. A handle handed on stays the same handle. The host receives a module call's return value, a promise's value included, and gets the object itself there. With the system off a value a module hands on passes as it is. A value handed by a route slothlet takes no part in reaches its holder as it is: `globalThis`, and a module both import. A function one module hands another is not one of those routes: it reaches the other module as a view, and what the other module calls it with reaches the first as any value handed between modules does (see [Values that cross between modules](#values-that-cross-between-modules)). The framework's namespace stored on a prototype stays protected, since the namespace itself refuses module code's changes however a module came to hold it (see [Write Permissions](#write-permissions)).

Once the host freezes, seals or prevents extensions on an emitter or a node holding a class instance, the node has to report one prototype to everyone holding the node, as JavaScript requires of a closed object. It reports the prototype's handle, the one an open node reports to a module holding handles, so every holder of the node gets the same object, the host and the owner included (a module reading the node through `self` is handed its own view of the node, whose prototype is the one it reads on an open node). The owner and the host read the class's `prototype` as the object itself, so on a closed node they hold directly `Object.getPrototypeOf(node) !== Foo.prototype` for them, as JavaScript's rules for a closed Proxy leave no other answer (`self.slothlet.same()` still tells them one prototype). Each change through the handle is decided when it is made: the host's goes through, and one from a module that may not write the prototype's path is refused, also when the permission system is turned on after the node was closed. For a module denied the read, reading that prototype (`Object.getPrototypeOf`, `instanceof`) is refused.

The same holds for a node or an api root closed after it was given a prototype: its shell holds a view of that prototype for every holder, so the host too gets `Object.getPrototypeOf(node) !== proto` once the node is closed, reads through the view as itself, and `Object.setPrototypeOf(node, …)` then accepts only the view the node reports. Each read a module makes through it is decided for that module, as on an open node.

Slothlet's own checks of a value never use `instanceof`, so a `Symbol.hasInstance` a module gives a global class (`Error`, `WeakRef`, `Promise`) is never run by them. An emitter whose module also exports its class by name is checked the same way: its methods and getters are reached only by a module that may call it. A Proxy an object node holds is a node of its own, whether the module's own Proxy or the stand-in slothlet hands it out as, and a read through it runs the module's traps, so a module's read is decided at the path of the member read. A module's traps run for it only when it may call something there: the member's path, the node or a member of it, or a path beneath the member that a rule allows it to call (an array behind a Proxy is read as an array is, with no call asked). What the traps answer is then decided as the same member of a plain object is: a value by the read of the member's path; a function is handed out, and its call is decided at that path; an object is handed out, and each member of it is decided at its own path. A member the module has nothing of is left out of `Object.keys()`, a spread and JSON as it is under a plain object. A rule on the node's exact path covers that path alone: a deny there refuses no member under it, and the [audit events](#audit-events) of a member read name the member, not the node. A deny on `path.**` refuses every member, with the Proxy's `get` trap not run for the member. A node's own `util.inspect` hook answers a module only text, and a hook a module read while the rules were on answers so whoever calls it later (one read while they were off answers by who calls it). Nothing the module passes to the hook is handed an object. The text is what the reading module's own rules let it read, printed as `console.log` prints it, a function's form as `util.inspect` prints it (`[Function: fn]`, `[class Sub extends Base]`) with the node's members. Data the module may not read is left out: a denied object can still show its functions by form (`{ fn: [Function: fn] }`) and a denied class instance its class name (`K {}`). `[Object]` is printed where the reader cannot be told, or where the print itself is refused. A node closed to extension (frozen, sealed) answers the same way. An array node's hook called directly, with no `stylize` function among its options, is refused instead, as reading it off the node is: a reader the rules deny that read gets `PERMISSION_DENIED`, whenever the hook is called. A print (`util.inspect`, `console.log`) of an array closed to extension, alone or inside another value, leaves out the elements the module may not read, and so does a call of its hook, read outside a run, that passes a `stylize` function, which counts as a print. A browser has no print of its own, so there the text is the function's form or `[Object]`. The host still gets the value itself. A node's data members and its `name` and `length` read as before, and `instanceof` against the node still works.

By default the ceiling is the leaf the code is running inside: code handed on from one leaf to the next is held to its supplier and the leaf it currently runs inside. With `permissions.caller.ceiling: "chain"` the ceiling accumulates instead — every leaf the code was handed through, and any ceiling those carried — and all of it is enforced. Code a module runs on its own behalf is never held to a ceiling either way. That choice is about the supplier's own code. Code a third module defined, relayed through such calls, is held to every call that handed it down under either setting (see [Code a module hands out runs as its definer](#code-a-module-hands-out-runs-as-its-definer)).

```javascript
// A hands B code; inside B, that code takes a pin, and the pinned code later hands C code that
// calls `vault.forA`, which A and C may call and B may not.
//
// ceiling: "leaf" (default) — inside C the code runs as A under C: allowed (A and C both may).
// ceiling: "chain"         — inside C the code runs as A under B and C: refused (B may not).
const api = await slothlet({
	base: "./api",
	permissions: { policy: "deny", caller: { ceiling: "chain" }, rules }
});
```

A call handed only primitives, plain data and api nodes — host calls with plain arguments, and most module calls — is never marked and never reads the stack. A marked call reads it only when an identity is asked for while it runs (a nested `self.*` call or read, a `metadata` lookup, a pin), starting with the top 16 frames and reading deeper only when those were cut short before the leaf's entry.

Limits:

- **A callback the leaf keeps and runs later from another flow** — stored, then fired by a timer, an event or a queue after the call it was handed to has returned — is no longer inside that call, so nothing ties it to its supplier. Pin it with `self.slothlet.pin.caller(fn)` where it is registered, or have the supplier pin it with `self.slothlet.pin(fn)` before handing it over.
- **Placement is by location**, so the supplier's code and the leaf's have to live in files a frame can tell apart. Code bundled into one file with the leaf cannot be told from the leaf's own and runs as the leaf. Evaluated code (`eval`, `new Function`, a `//# sourceURL=` comment) reports whatever location it chooses, so it is never placed on the leaf; it runs as the call that made the leaf's.
- **Script binding needs a script hash.** In the browser, whose stack frames report none, a script compiled with a `filename` is placed like a file. In Node, a CommonJS file is compared with the source slothlet's load hook saw when the file was loaded, hashed as V8 hashes it (the text decoded as UTF-8, without a byte-order mark); a file placed by its folder that was not loaded that way is compared with its source on disk, as text or as bytes, and read again when it changes or appears. The files of slothlet's own are told by hashes the build wrote: `dist/lib/helpers/framework-hashes.mjs` lists the SHA-256 of every `.mjs` file of the built package, by path, from the bytes Node loads, and a frame at one of those paths counts as slothlet's own only when the script it runs in is one of the hashes that path holds. The package ships no `.cjs` file under its own folder, so a `.cjs` name there is no file of slothlet's either, and a `.mjs` path the list holds nothing for — one added after the build — is foreign too: under Node both fail closed. In the built copy nothing of the list is read from the disk, so a file changed on disk afterwards — a comment appended, the folder moved away, another source written over a file — does not put its hash in the walk's way, and code compiled under a file's name from what the disk now holds is read as evaluated code. The decision on the source of slothlet's own is made once, before the first instance loads any module file — when the first `slothlet()` call starts loading modules — from the files that loaded by then, so no module's top level overlaps it: code that plants a `prepareStackTrace` accessor, swaps the global `Error` for a Proxy, or loads a file of slothlet's own while the first instance is still building reaches nothing the decision reads. After that it stands: a file of slothlet's own that first loads after the decision, whose own load-time check does not match the list, is foreign for its own frames alone, and the rest of the answers stay as the startup decision made them, so the process answers as the package it loaded. On that mismatching late load the check reads the list on disk once, and never on a call path: when the list on disk holds the file's hash — a build swapped in under the running process, an `npm update` or a deploy since the import — the feature the file carries refuses with `SLOTHLET_UPGRADED_ON_DISK` until the process restarts, and a file in neither list loads, its own frames reading as evaluated code. A list on disk that is not the build's can only cause the refusal, never trust, and module code reaches none of it: its imports of slothlet's own are refused before any file of slothlet's loads, and the frame each check reads, it reads through the hardened reader of stack frames, which holds the formatter and the frame budget on a `vm` realm of slothlet's own — a module that replaced `Error.prepareStackTrace` or `Error.captureStackTrace` changes nothing the check reads. The earliest files of slothlet's own load before that reader registers and read the frame of the file that called the check directly, before any module's code can run. Restart the process to run the new files; a `restart()` that reloads slothlet's own files is tracked in [#2111](https://github.com/CLDMV/slothlet/issues/2111). Anyone who can write the package's folder can rewrite the list as well, which comes down to the machine's own file permissions. In a source checkout run with the `slothlet-dev` condition the list is computed from `src/` when the entry loads, the same way; the list on disk there is the tree itself, so a file edited on the disk after the process started always refuses on its late load, the walk of `src/` reading its current bytes. While the decision is open — the files loading before the first instance starts loading modules — every file of slothlet's own compares the script its own code runs in with the list at its load, and one the list does not hold stands the comparison down for the whole run, so a loader that transforms the source of slothlet's own — all of it or part of it (coverage instrumentation, tsx, vite's runner) — takes the frames of slothlet's own by their path, as under vitest's runner; the decision stays open until the first instance starts loading modules, so a transforming hook registered after slothlet was imported but before the first `slothlet()` call stands the comparison down the same way. Once the decision is sealed nothing a later file reads changes it. When it was made as "transformed", the files of slothlet's own that load later are taken by their path and nothing is refused for a hash that does not match, as under vitest's runner. When it was made as "not transformed", a transforming hook registered after the seal makes the frames of the files it transforms unattributable, which only makes them fail closed. Under vitest, a file of slothlet's own that its runner compiled after slothlet loaded is still told by path there: nothing records what the runner compiled after it loaded. The list's `browser` file holds nothing — a page has no script hashes to compare — and the condition names its `node` file before its `browser` one, so Node run with the `browser` condition still gets the `node` file and the comparison stays. The split is host-only: importing the `browser` file by its path in Node supplies the empty list, under which every frame of slothlet's own fails closed. The files of the split that hold the list run the check of their own loads too: the `node` and `browser` files at their own top level once they supplied, and the host file's through the host, whose body ran before the list was supplied. Code compiled under a caller's location from inside a leaf still runs with the leaf as its ceiling, so placing it there can only take rights away from the leaf.
- **A leaf's function is recognised only as itself.** A bound copy (`useSecret.bind(null)`), or one behind a getter or a Proxy, cannot be recognised without running the caller's code, so handed over that way it runs as the leaf it is handed to. A call of such a copy is still a call of the node it is the function of (see [code a module hands out](#code-a-module-hands-out-runs-as-its-definer)).
- **A host function a module was given and passes back in runs as the leaf.** Inside a leaf with no file, the host's code is the leaf's, whoever handed it over: a module the host gave a generic `invoke(obj, name)` that passes `invoke.bind(null, self.store, "partition")` to `host.records.run` gets the partition opened as `host.records.run`. Don't hand modules host functions that call whatever they are given.
- **A package function a module passes in runs as the leaf too.** Inside a leaf with no file, package code is the leaf's, even a package the module imports itself: `ext.b` passing `invoke.bind(null, self.store, "partition")` from a package it imports to `host.records.run` gets the partition opened as `host.records.run`. Code in the module's own files is still told apart and runs as the module.
- **Source a module has a package write into the package's folder and import runs as the leaf.** To slothlet it is a file of the package's, whoever supplied its text, so inside a leaf with no file it is package code.
- **A file the host loads through a package a module imports too is taken for the module's.** Slothlet records the package as the file's importer, and a module loaded that package, so inside a leaf with no file the file's code runs as the call that made the leaf's, and in a call not handed code it is refused. Load host files with the host's own `import`.
- **In the live runtime, a leaf with no file is told only in its synchronous part.** Its code there, and the timers and promise reactions it registers there, run as the leaf. Once it resumes after an `await`, none of its frames can be placed on a call, so its code runs as the call awaiting it (the caller), or as the leaf when no call awaits it. The async runtime carries the leaf's call across every `await`, timer and reaction.
- **Inside a vitest worker**, whose module runner can load a module's packages itself, slothlet does not tell which module loaded a package, so inside a leaf with no file every package's code is code no call accounts for: in a call handed code or data that can still be changed it runs as the call that made the leaf's; in any other call it is refused, unless it reaches in through an api node a call read, which answers for it as that call.
- **`caller.ceiling` is `"leaf"` by default.** Without `"chain"`, code handed on from leaf to leaf is held to its supplier and the leaf it runs inside, not to every leaf it passed through.
- **A function a module stores somewhere another module reads** — a shared registry the other module imports, a global — and that module then calls on its own account runs as the caller: only what passes through slothlet, as a call's result, an api node's member or a value handed in, is told apart.
- **The event envelope's `emitter` and an around hook's `caller` metadata are attribution, not authority**, like `metadata.caller()` below: they name the module the emitting or calling code was placed on.
- **Inside a marked call, `metadata.caller()` and `metadata.self()` are attribution, not authority.** They name the module the running code was placed on, which the leaf can influence as described above. Use them to report or route, never to grant: enforcement checks the ceiling as well, and an access decision a leaf makes itself from `metadata.caller()` does not.
- **A polluted `Object.prototype` or `Array.prototype` runs as whoever triggers it.** A getter or a `toString` installed on a built-in prototype is reached through plain data, which does not mark a call, and is not the code of any value a caller handed over; it runs as the call executing when it is triggered. That includes a hole in a frozen array: reading it reads through `Array.prototype`.
- **In the browser** a frame outside a leaf's own file is placed only by its module's folder, so code of two modules sharing a folder cannot be told apart. Placement can only refuse there, as everywhere: a frame placed on a supplier subjects the access to the supplier's rules in addition to the leaf's, never to fewer.
- **In the live runtime, a promise a module's callback returns has its state read by printing it.** A callback pinned to a module (a timer, a listener, a `pin` function) that returns a promise holds the module's identity until that promise settles, and slothlet follows it without reacting to it, so a rejection the callback left unhandled is still reported as unhandled. To tell whether the promise has already settled, slothlet prints it with Node's inspector, with custom inspectors and getters turned off. Printing a settled promise prints its value, which can run code the value carries: a class's static `name` getter, its `Symbol.hasInstance`, a `Symbol.toStringTag` getter, or an error's `stack`, `message` or `name` getter. That code runs synchronously, at once, as the callback's own module — the module whose code it is — with no rights it did not already have; in plain JavaScript nothing would have run it. A promise whose own state cannot be printed without running code of its own (an accessor or an object or function among its own properties, a Proxy or a getter along its prototype chain) is not printed: it is followed as pending, and released when it settles, when it is garbage-collected (a collected promise can no longer settle, so the call is over), or when its instance shuts down. Until a collection runs, such a promise that had settled already keeps its call counted as suspended, which only makes identity reads read the stack.

### Code a module writes into the api runs as that path

A function a module writes into the api — alone, or inside an object it assigns — becomes a leaf at the path it was written to. When anything calls it, however the call reaches it, it runs as that leaf: the rules for that path decide, not the rules of the module whose code wrote it. Inside the function, `metadata.self()` reports the path it was written to, and `metadata.caller()` reports the call that ran it.

```javascript
// rules: { caller: "m.**", target: "t.**", effect: "deny" }
// in a file of the base load (the base module owns the whole tree, so its code may write at the root).
// `self` does not resolve at a file's top level (see [`self` requires an executing module](#self-requires-an-executing-module)),
// so the write sits in an exported function the host calls — a lifecycle routine (see [Routines](./LIFECYCLE.md#routines)) does the same:
export function plant() {
	self.xa = { cb: () => self.t.get() }; // allowed: nothing stops m writing at xa
	self.g.callCb(self.xa); // g calls xa.cb(); it runs as xa.cb, so t.get() is allowed
}
```

The call through `g` is not m's call, and the code that answers is not m's code any more: `xa.cb` is called as the leaf at `xa.cb`, so the deny naming m does not reach it and `t.get()` answers. The same holds however the call arrives — `self.xa.cb()` from m's own code, a call from the host, or the function handed to another module's call and run there: every one runs as `xa.cb`, under the rules that name `xa.cb`. Handed to another module's leaf and run in that leaf's call, it is held to that leaf's rule on top, as code a module hands on is (see [Code a module hands out runs as its definer](#code-a-module-hands-out-runs-as-its-definer)). Writing the function checks the write and nothing else; from then on the path it landed at, not the file it was written in, says what the function may do.

An operator who does not want a module planting code at the paths its mount lets it reach refuses the write. Write rules refuse every way of writing:

```javascript
rules: [
	{ caller: "m.**", target: "**:write", effect: "deny" }, // m may not write anywhere...
	{ caller: "m.**", target: "m.**:write", effect: "allow" } // ...except its own tree
];
```

With these, `self.xa = …` from m is refused with `PERMISSION_DENIED` ('xa:write'), and so are `Object.defineProperty(self, "xd", …)`, an accessor define (`Object.defineProperty(self, "xe", { get() { … } })`), and an `api.slothlet.api.add()` at a path outside `m.**` — each reported as the write at the path it would have created (`xd:write`, `xe:write`, `other:write`). The same holds inside a `run()` or a `scope()` the code opens or enters: the write is refused as the write at the path it targets. Module code cannot lift the rule by registering one of its own: a `**:write` allow names no path inside the subtree the module owns, so `rules.add` refuses it with `PERMISSION_RULE_INVALID`. To keep one path plantable and refuse the rest, target the one path: `{ caller: "m.**", target: "xa.**:write", effect: "deny" }` refuses `self.xa = …` with `PERMISSION_DENIED` ('xa:write') and leaves every other write alone.

A module mounted with `api.slothlet.api.add()` needs none of this by default: with the permission system on it is already refused every write outside its own subtree — an assignment at the root, an `Object.defineProperty`, and an `api.add` at a path it does not own alike. The write rules answer first, though: a rule that denies the write refuses it with `PERMISSION_DENIED` ('`path:write`'), and an allowing rule grants it whatever the module owns (a rule module code added for its own subtree never lifts a built-in deny; a manager-layer rule added by module code the host or its manifest let manage rules may, so where one matches only the host's, a manifest's, or such a manager-layer allow counts). `LOOSE_SET_NOT_OWNED` is what it gets when no write rule decides the path.

### Code a module hands out runs as its definer

A `self.*` call is allowed only when **both** of these are allowed:

- the **definer** of the code making it: the nearest leaf on the stack. Walking out from the `self` call through the frames of the same file, the first one whose code sits inside an export's function names that leaf, so a helper written outside every export, called from a leaf's code, runs as that leaf. Only when no frame of that file is inside any export is the definer the file's module. A frame of another file ends the walk; code the host wrote is the host's. Where each export's function sits is read from the source the engine was given when the file loaded (the compiled code for a TypeScript leaf), at the place the export is declared: `export const a = …`, `export function a`, `export default …`, a list (`export { t as a }`, also a minifier's), `exports.a = …`, `module.exports = { a }`. Two exports with the same text are therefore told apart, source maps change nothing, and neither does a file edited on disk after it loaded. An export built at runtime (a bound function, the result of a factory) has no place in the source, and its code is the file's module's;
- the **caller** running it: the module call it runs inside, or the host when it runs inside none.

Defining a function, storing it, returning it or passing it checks nothing. Where the code goes decides only who its caller is:

- **Code a module hands in** to another module's call — a callback, a getter, an object with code passed as an argument or as `this` — runs as its definer, with the leaf it runs inside as its ceiling (above).
- **Code a module hands out** — a closure it returns, what a factory makes, a class and its instances, an iterator or generator, a Proxy, a getter or a function inside returned data — runs as its definer under whoever runs it. Returning a closure lends nothing: a module that may not reach the vault cannot reach it by running a closure of a module that may.
- **A node's own function is a call of that node however it is reached.** Calling it needs the node's rules to allow the caller wherever the function came from: read through `self` or handed out by its own module, and then returned, put in returned data, or passed to a call. With `{ caller: "reader.**", target: "cyc.fnmod", effect: "deny" }`, `reader` is refused the `fnmod` that `carrier` reads through `self` and returns (`(await self.carrier.give())("x")`), returns inside an object (`(await self.carrier.boxed()).fn("x")`) or passes to it (`self.reader.run(fnmod)`), ES module and CommonJS alike; a module the rules allow, and the host, call it as before. Returned data holding such a function reaches the other module as a view, looked into as far as [`permissions.search`](#how-far-values-are-searched) reaches (4 levels and 512 properties by default). The same reach bounds the search of a call's receiver and arguments for such a function: one nested deeper, or past the property budget, is not found there. Module code cannot get a function of a leaf by importing the leaf's file: that import is refused (see [Leaf Files Are Not Imported](MODULE-STRUCTURE.md#leaf-files-are-not-imported)). A copy of a leaf's function that still reaches module code another way is checked as a call of its node too: it is recognised from the instance's own records of the copies it loaded, once its module has been evaluated (under Node, a copy whose module graph has a top-level await cannot be read and is not recognised), and for a lazy tree once its node has been built. A function two modules pass each other without slothlet (one calling a callback the other gave it) is plain JavaScript between them, and no check runs.
- **A call the rules refuse throws at the call, in lazy mode too.** A call to a node that has not loaded yet is decided when it is made, by the path the caller names, exactly as a call to a loaded node is: a refusal throws `PERMISSION_DENIED` at the call, nothing is queued, and the call itself runs nothing, no getter included (reading a member of the node, as `self.secret.peek` does, starts its load as before), and a call the rules allow waits for the load as before. So a refusal inside a walk an `api.add` makes refuses the add, as in eager mode, and `.catch` chained straight onto the call, or the call placed in `Promise.all`, `race`, `any` or `allSettled`, never runs, as in eager mode (a rejection handler for a refused call is written around the call, in a `try`; see issue #2023). A call to a private member, one made while a change queued through a stand-in could move the node, one a rule answers by a principal that has not resolved yet, the check of a leaf's own function handed over as a value, the refusal of a caller whose module has been removed, and the crossing of the call's arguments before conditions see them are decided once the node has loaded.
- **Code handed on runs under every call that handed it down.** A module that may not reach the vault does not reach it by passing such a closure to a leaf that may, either: inside a call that was handed anything able to carry code (a function, an object with methods, a Proxy), another module's code runs under the leaf it runs inside **and** under the call that made that call, and under the call that made that one when it was handed code too, up the chain. This holds whoever defined the code, so handing a closure back to a leaf of the module that made it changes nothing, and it holds however the code reaches the leaf: bound, behind a getter or a Proxy, nested in data, or kept from an earlier call. Under `"precise"`, a function a leaf asks for itself inside such a call (a closure another module's leaf returns to the leaf's own code) is recorded as handed to that call alone, and run there by the leaf's own code it is held to the leaf alone. The same holds for an instance a leaf asks for itself: each instance has stand-ins of its own methods, each recording the instance, so its methods and getters, run on that instance by the leaf's own code, are held to the leaf alone. Run with any other receiver (another object, a method of another instance or class called on this one, the class's own method read through the class), they are held like any other. Once slothlet sees the function or instance handed anywhere else (returned, passed to a call, handed out again) it is held like any other. Everything else another module wrote that runs inside such a call is held to the caller too, because slothlet cannot tell it from code the caller handed in: a function nested in returned data (which is not wrapped), every function under `"fast"` (nothing is wrapped), and a stand-in seen anywhere but that call. A leaf that is handed only data, or that the host calls, runs other modules' code under itself alone.

  ```javascript
  // ext is denied the vault; bag, runner and relay are allowed it
  const made = await self.bag.make(); // () => self.vault.get()
  await self.runner.call(made); // refused: definer bag.make, leaf runner.call, handed in by ext
  await self.relay.pass(made); // refused: relay hands it to runner, and ext handed it to relay
  await self.bag.call(made); // refused: bag's own leaf running bag's closure for ext
  await self.runner.own(); // allowed: runner asks bag for the closure itself and was handed nothing
  await self.runner.ownWith(() => 1); // runner asks bag for the closure itself and runs it, handed a callback:
  //                                     "precise": allowed; "fast": refused (the stack cannot tell it from made)
  ```

  To lend on purpose, a module pins the function with `self.slothlet.pin(fn)` (with the host's grant, see [`pin` … — the host's](#pin-pincaller-pinas-and-bind--the-hosts)), which runs as the module that pinned it whoever calls it, or the host pins it with [`pin.as`](HOOKS.md#apislothletpinaspath--a-host-made-pinner), or the module exposes a leaf: calling `self.bag.read()` is a call of `bag`'s, checked as one.

- **A call runs with the callee's rights.** Rules are per hop: a module that may call `bag.read` gets what `bag.read` returns, whatever `bag.read` itself had to reach to produce it. That is what a service is, and it holds however the caller came by the leaf's function. A module's **exported function handed out as it is** counts as a call of that function's api node: whoever runs it has to be allowed to call the leaf, and it then runs with the leaf's rights, exactly as `self.bag.read()` does. Under `"precise"` the function comes back as the node itself; under `"fast"`, and for one nested in returned data, it is recognised when it runs, by where its export is declared. A **private** function (one no export names) is the case above: it lends nothing.

  ```javascript
  // bag/bag.mjs (bag may read the vault)
  export const viaLeaf = () => self.vault.get(); // the service's function
  export const leafRef = () => self.bag.viaLeaf; // hands out the node
  export const boundLeaf = () => viaLeaf; // hands out the exported function itself
  export const closure = () => () => self.vault.get(); // hands out a private function

  // sup/sup.mjs                          deny sup.** → vault.**     deny sup.** → bag.viaLeaf
  self.bag.viaLeaf(); //                  "SECRET"                   refused
  (await self.bag.boundLeaf())(); //      "SECRET"                   refused
  (await self.bag.closure())(); //        refused                    "SECRET"
  ```

  With `sup` denied the vault it still gets the service's answer, by any of the first three: it calls the service, and the service reads the vault. Denied the service's function, it does not get it by being handed the function either.

With `bag` allowed `vault.**`, every module allowed `bag.**` and `shared.**`, and nothing else allowed the vault:

```javascript
// bag/bag.mjs
export const make = () => () => self.vault.get(); // a closure: definer bag.make
export const box = () => ({ run: () => self.vault.get() }); // a function inside data: definer bag.box
export const call = (fn) => fn(); // runs what it is handed
export const inst = () =>
	new (class Client {
		run() {
			return self.vault.get();
		}
	})();

// supplier/supplier.mjs
(await self.bag.make())(); // refused: definer bag.make is allowed, caller supplier is not
(await self.bag.box()).run(); // refused, the same
(await self.bag.inst()).run(); // refused, the same
await self.bag.call(() => self.vault.get()); // refused: definer supplier is not allowed
await self.shared.keep(() => self.vault.get()); // allowed: storing a function checks nothing

// reader/reader.mjs
(await self.shared.take())(); // refused: definer supplier, caller reader

// the host
(await api.bag.make())(); // allowed: definer bag.make, caller the host
// bag's own code running a closure bag made, by a local call or fetched through self: allowed
```

Several leaves of one file are told apart by where their source sits: with `mixed.trusted` allowed the vault and `mixed.plain` not, a closure written inside `trusted` reaches it and one written inside `plain` is refused. A helper outside every export runs as the leaf whose code called it: a `then` written inside `syncThen` that calls a file-level `attempt()` is `b.give.syncThen`, and so is the getter and the function a `then` getter written inside `getterThen` returns (`b.give.getterThen`). Code outside every export with no frame of an export of its file below it on the stack (a getter a helper put on an error that slothlet reads later, or the helper itself handed out and run by another module or the host) is the file's module, `mixed`, in eager and lazy mode alike, and needs a rule of its own: one on `mixed` itself, or on `mixed.**`, since `**` matches zero segments too (see [Pattern Syntax](#pattern-syntax)). A rule on `mixed.trusted` does not reach it.

Constructing a class or function a module exports (`new self.supplier.ctor.Named()`) runs its body as that module, and a Proxy a module exports runs its traps as that module however it is touched, slothlet's own checks included, each under whoever touches it. A Proxy that is an api node's own export is a member of that node: its traps run as a call of the node, under either `permissions.caller.attribution`, also when a leaf hands the Proxy itself back. A getter or setter on an api object runs as its module too, and reading or writing it is checked as a call through `self` would be: a module no rule lets call `callee` is refused `self.callee.box.held.value`. A module added with `api.slothlet.api.add()`, or reloaded with `api.slothlet.api.reload()`, from inside another module's call, is built as no module's code. A lazy node's first load runs apart from the call that asked for it, as an eager tree's build runs before any call: its module's top level, and the getters and Proxy traps of its exports that slothlet reads while building it, run as their definer under no caller, never inside that call.

Code a module handed out that the host runs outside any call reads `self` as its definer: `api.bag.make()()` works, checked against `bag.make`'s rules, and the node it calls sees that definer as its caller in `self.slothlet.metadata.caller()`, the identity the check used. Code whose definer the stack cannot tell is refused with `PERMISSION_DENIED` rather than read as anyone (see the limits below). A script of the host's own still has no `self` (`CONTEXT_NOT_ACTIVE_SELF`, see [`self` requires an executing module](#self-requires-an-executing-module)).

#### File-level code has its own permission path

Code written outside every export of a file is not any of the file's leaves. When it runs with no export's frame of its file below it on the stack, it runs as **the file's module path**: the path of the node the file was built into. Two ordinary ways for that to happen are a timer, listener or queue the file starts when it loads, and a helper declared at file level that a leaf returns and the host (or another module) runs later.

A rule has to name that path itself to reach this code. `m` matches it, and so does `m.**`, because `**` matches zero segments. A rule on the leaves (`m.*`, `m.{a,b}`, one rule per leaf) does not: the module path is not folded into its leaves, and an allow rule for one leaf never reaches file-level code. The reverse holds too: a rule on exactly `m` does not reach `m`'s leaves. A deny list that is meant to cover everything a module does should use `m.**`.

```javascript
// api/sync.mjs
import { self } from "@cldmv/slothlet/runtime";

const flush = () => self.vault.get(); // file-level code
setInterval(flush, 1000); // runs as "sync"

export const now = () => flush(); // a leaf's frame is below it: runs as "sync.now"
export const helper = () => flush; // the host running what this returns runs it as "sync"
```

```javascript
{ caller: "sync", target: "vault.**", effect: "deny" } // stops the timer and the returned helper, not sync.now()
{ caller: "sync.*", target: "vault.**", effect: "deny" } // stops sync.now(), not the timer or the returned helper
{ caller: "sync.**", target: "vault.**", effect: "deny" } // stops all three
```

Which path that is follows from how the file becomes part of the api (see [API-RULES.md](API-RULES.md)); it is the same in eager and lazy mode, in both runtimes and under both values of `permissions.caller.attribution`:

| File                                                | How it is loaded                                                           | Its leaves             | File-level code runs as |
| --------------------------------------------------- | -------------------------------------------------------------------------- | ---------------------- | ----------------------- |
| `m.mjs` at the root of the base folder              | several named exports                                                      | `m.a`, `m.b`           | `m`                     |
| `m/m.mjs`                                           | a file named after its folder                                              | `m.a`, `m.b`           | `m`                     |
| `m/a.mjs`                                           | a file in a folder, alone or beside others                                 | `m.a.x`, `m.a.y`       | `m.a`                   |
| `m/main.mjs`                                        | a file with a generic name                                                 | `m.main.x`, `m.main.y` | `m.main`                |
| `m/m/a.mjs`                                         | a folder that is its same-named parent's only entry (one level, `api.m.a`) | `m.a.x`, `m.a.y`       | `m.a`                   |
| `m.mjs` with `export default { … }`                 | a default export object                                                    | `m.a`, `m.b`           | `m`                     |
| `m/f.mjs` with a default function and named exports | a callable node with members                                               | `m.f`, `m.f.a`         | `m.f`                   |
| `m.mjs` whose one export is `m`                     | a single named export                                                      | `m.m`                  | `m`                     |
| `m.cjs`                                             | a CommonJS file                                                            | `m.a`, `m.b`           | `m`                     |
| `addapi.mjs` of a folder added at `m`               | `api.slothlet.api.add("m", folder)`                                        | `m.a`, `m.b`           | `m`                     |
| `m/m.mjs` of a folder added at `m`                  | the sub-folder named after the mount is hoisted                            | `m.a`, `m.b`           | `m`                     |
| `tool.mjs` of a folder added at `ext.m`             | a nested mount path                                                        | `ext.m.tool.a`         | `ext.m.tool`            |

The `caller` a `PERMISSION_DENIED` error names is that path. The table holds as well when a root file's default function makes `api` itself callable.

**A helper file's code.** A helper file is a file an api file imports that is no api file itself (`api/sync.mjs` importing `../lib/queue.mjs`). It has no leaf and no path of its own, so its code runs for the api code that uses it:

- **Called by a leaf's code**, it runs as that leaf, as a function written outside every export of the leaf's own file does. Called by the file-level code of an api file, it runs as that file's module.
- **Handed out by a leaf** (`export const give = () => helperFn`) and run later by the host or another module, with no code of an importing file calling it, it belongs to the leaf that handed it out. With `permissions.caller.attribution: "precise"` (the default) the stand-in the leaf's caller receives records that leaf, and each leaf that hands the function out gets its own answer: `alpha.give` returning `helperFn` hands out a function that runs as `alpha.give`, `beta.give` returning the same `helperFn` one that runs as `beta.give`. (The two are different stand-ins, so they are not `===` each other; the same leaf hands out the same one every time.)
- **Where there is no stand-in**, only the stack can say whose the code is, and the stack names the helper file, not the leaf that handed its function out. That is every hand-out under `"fast"`, and under `"precise"` a function nested in returned plain data, or one handed back into the module that made it (which receives the function itself). The helper then stands for the api files that import it, directly or through other helper files: **with one importing api file, the code runs as that file's module path** (the path file-level code of that file runs as, above); **with several, the module path of every importing api file has to be allowed**, since nothing says which of them the function was handed out by. Whoever runs it has to be allowed as well.
- **Which api files import a helper is what slothlet's loader recorded**, and nothing else: its resolve hook, and its own CommonJS `require`, which also records a `require` Node answered from its cache. The record is kept inside slothlet, with everything else it keeps about an instance's files (which CommonJS files are the instance's code, its private module copies, the require that is running). Each instance claims its ID before its first file loads, and only the handle it gets back loads a file as the instance's or releases what is kept for it. Slothlet's own module hands out read-only views and copies, and the object slothlet shares between its copies on the global object is frozen and holds no collection. Code can record a further importer (the vite plugin's registration does), which only adds a module that has to be allowed, and can neither drop nor replace one. The code slothlet generates for a CommonJS helper reaches slothlet with a one-time ticket the load hook wrote into it, so a module that imitates that code gets nothing. A URL is text any code can write, so the tags that say which api file a helper copy was loaded for (`helpers: "module"`) are given by slothlet alone: a file imported under tags its importer wrote out is loaded as the same file without them, and is held to its importers as recorded.
- **An api file that loads another api file's file itself** (`api/alpha.cjs` running `require("./keeper.cjs")`, or `api/alpha.mjs` importing `./keeper.mjs`) is refused with `MODULE_LEAF_IMPORT_REFUSED` (see [Leaf Files Are Not Imported](MODULE-STRUCTURE.md#leaf-files-are-not-imported)). A browser sees no import, so there the import is not refused and the sibling loads its own copy of the file: the copy's URL carries none of the tags slothlet imports a leaf under, so it is never the leaf's either; inside a call it runs as that call, as a helper file in the module's folder does. Run by the page, a browser records no import, so the copy is held to the api file only through a `"precise"` stand-in that file's leaf handed out, and is refused anywhere else.

```javascript
// lib/shared.mjs (imported by api/alpha.mjs and api/beta.mjs)
export const read = () => self.vault.get();

// api/alpha.mjs                           // api/beta.mjs
export const give = () => read;
export const give = () => read;
export const box = () => ({ run: read });
```

```javascript
(await api.alpha.give())(); // "precise": runs as "alpha.give"      "fast": held to "alpha" and "beta"
(await api.beta.give())(); //  "precise": runs as "beta.give"       "fast": held to "alpha" and "beta"
(await api.alpha.box()).run(); // either value: held to "alpha" and "beta" (nested in data, the stack decides)
```

A rule set that is meant to cover everything a module's files do, their helpers included, should name the module path and everything under it (`alpha.**`).

> **Tip: [`helpers: "module"`](CONFIGURATION.md#helpers) makes this exact.** With that option an instance loads each helper file once per importing api file instead of once per instance. Each copy's stack frames then name the one api file it was loaded for, so a helper's code is that file's alone: under `"fast"`, and for a function nested in returned data, `alpha`'s copy runs as `alpha` and `beta`'s as `beta`, with no every-importer fallback. The cost is that the api files no longer share the helper's module state, and each copy takes memory. A CommonJS helper's frames carry no such name, and a browser build loads one copy whatever the option says; both keep the every-importer rule.

**What a file starts while it loads carries its module.** slothlet runs each file's top level under the file's module, in eager and lazy mode alike. A timer, a job queue, an event listener, an `AsyncResource` or an `AsyncLocalStorage.snapshot()` made there keeps that identity, so whatever it runs later has the module as its **caller**, never the host. The code doing the access is still read as its definer, and both have to be allowed:

```javascript
// api/sup.mjs  (denied the vault)
const queue = [];
setInterval(() => queue.shift()?.(), 2); // an ordinary job queue, started at load

export async function probe() {
	const made = await self.bag.make(); // bag is allowed the vault
	queue.push(made); // runs later with definer bag.make and caller sup: refused
	queue.push(() => self.vault.get()); // definer sup.probe, caller sup: refused
}
```

The async runtime carries the module in the store the file loads in. The live runtime pins what the file registers through the schedulers, emitters and promises it patches (see [Runtime choice](#runtime-choice--the-permission-boundary)), and what an `AsyncLocalStorage.snapshot()`, an `AsyncLocalStorage.bind()` or an `AsyncResource` the file made runs later: each is pinned to the load (or the call) that made it, so the file's own code it runs carries that module in the live runtime as it does in the async one, with the call that runs it as a caller too. Another module's code run through it by that module itself (not by the file's code) runs as that module's own call instead, whatever `permissions.caller.provenance` says (see [CONTEXT-PROPAGATION.md](CONTEXT-PROPAGATION.md#asynclocalstoragesnapshot-bind-and-asyncresource-in-the-live-runtime)). While the module cannot be found (the file is still loading, its node was removed, the instance has shut down) such code has no `self` and is refused. A package's code, or a host file's, between that code and the node it calls acts for the code that called it, as it does inside a call: a function another module made, run from the module's queue through a package, is still that module's code, and the file's own code calling a package is the file's module's. When such frames go on past the 1024 frames read, the access is refused — past the limit only the running call's own code settles an access, and a host function's, a package's or another module's code does not. In the live runtime what the file's own code registers in such a flow (the next link of a promise chain it started at load) is pinned to the load again, as the async runtime's store for the load carries on.

**What a helper file starts while it loads** is held to every api file that imports the helper. A helper file is loaded once per instance, inside the load of whichever api file imports it first, so its timer or queue would otherwise carry that one file's module and nothing of the others'. When the helper's own flow runs code (the helper's own code with no code of an importing file calling it, or a job put on its queue), the module path of **every** api file importing the helper, directly or through other helper files, has to be allowed, in both runtimes; the code doing the access is still read as its definer. With one importing api file that is that file's module, as for the file's own timers. A file that waits on a module with a top-level `await` is evaluated when that module is ready, in the flow of whichever file started loading the module first. A helper waiting on such a module another api file started can so be evaluated inside the load of an api file that does not import it; its flow then carries that file's module, which is held to as well, beside the importers. Slothlet's own runtime (`@cldmv/slothlet/runtime`) waits at its top level too, and is loaded by slothlet before the first api file, so no api file ever waits on it.

The same holds for an api file's own timers. When two api files import a module that has a top-level `await`, and file A starts loading it first, file B is evaluated when the module is ready, in A's load: Node runs the file waiting on the module in the flow that started loading it. A timer B starts at its top level there is still B's own, and what it runs is held to B's module alone, as the file's frames say — not to A's, on the async runtime as on the live one ([#762](https://github.com/CLDMV/slothlet/issues/762)). On the async runtime with `caller.provenance` off this is done when each job is made: while another load of the instance is pending, the job hook reads the stack once to tell which file's load the job belongs to, and a job of a file evaluated in another load's flow is recorded as made in that file's own load and runs there, as the live runtime's pin does:

```javascript
// shared.mjs
await somethingSlow();

// api/a.mjs  (loads first)
import "../shared.mjs";

// api/b.mjs
import "../shared.mjs";
setTimeout(() => self.x.y(), 0); // runs as "b"
```

Code of B's leaves the timer runs through B's own code is held to its leaf and to B, as a timer of B's own load would hold it; a leaf the timer is handed to run directly, with no frame of the file's below it on the stack, is held to its leaf and to the module of the load it was evaluated in, as code the frames cannot place is. What the timer runs past the first `await` of an async callback of its own is held to the module of the load it was evaluated in as well, on the async runtime: the continuation the engine began carries nothing on the stack that says whose it is, so the walk cannot tell it from the load's own and holds it to the load's module — it refuses more than the live runtime's pin does, and never allows more. In a TypeScript api file (`.ts`, `.mts`), what a plain timer runs is held to the module of the load it was evaluated in as well, on the async runtime: its frames name the compiled copy slothlet runs rather than the file, so the walk cannot read there whether a frame is such a continuation. That too refuses more and never allows more, and the live runtime holds it to the file's own module alone. A helper waiting on such a module keeps the rule above: its flow carries the module of the load it was evaluated in, held beside its importers.

```javascript
// lib/queue.mjs (imported by api/alpha.mjs and api/beta.mjs)
const jobs = [];
setInterval(() => jobs.shift()?.(), 2); // started once, inside whichever of the two loads first
export const push = (job) => jobs.push(job);

// api/alpha.mjs
export const later = () => push(() => self.vault.get()); // definer alpha.later, callers alpha and beta
```

A helper's code called by the file-level code of an api file (its own timer calling a function of the helper) runs as that file's module alone. With [`helpers: "module"`](CONFIGURATION.md#helpers) every api file gets its own copy of the helper, loaded inside that file's own load, so what a copy starts carries that one file's module and no other importer is held to (ES module helpers under Node and the vite plugin; a CommonJS helper's copy, and a browser build, keep the every-importer rule).

Where neither a call nor a load says who the caller is (a module that left the async store on purpose, a scheduler slothlet does not patch), the leaves whose code is further out on the synchronous stack are the callers, and all of them have to be allowed. A callback handed straight to such a scheduler has no frame of the module under it when it runs; that is the limit of what frames can tell.

#### `permissions.caller.attribution`: how the definer is known

The definer comes from one of two places, chosen with `permissions.caller.attribution`:

|                                                                                | `"precise"` (default)                                                                                                                      | `"fast"`                                                     |
| ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------ |
| A returned function, class, class instance, generator, promise or Proxy export | a stand-in that records a definer (the leaf whose call returned it) for where the stack cannot tell one, and runs it under whoever runs it | itself, unwrapped                                            |
| Code nested in returned data, code handed in                                   | told by its frames when it runs                                                                                                            | told by its frames when it runs                              |
| `===` for a returned function                                                  | the same stand-in every time, but not the original (`util.types.isProxy` reports it)                                                       | the original itself                                          |
| `===` for a returned instance's method                                         | the same stand-in from one instance every time; another instance's, and the class's own (`C.prototype.m`), are other stand-ins             | the method itself                                            |
| Cost                                                                           | about 13 to 15 µs more per call of a returned function, and a check per returned value                                                     | none beyond reading the stack where a `self` call is checked |
| Where the stack names the definer                                              | the stack's definer: the nearest frame of the file inside a leaf's source, or the file's module                                            | the same                                                     |
| Where the stack cannot tell the definer                                        | a returned function runs as its recorded definer, except evaluated code while `caller.provenance` is on                                    | the access is refused with `PERMISSION_DENIED`               |

**`"fast"` with `caller.provenance: false`.** Both options are ways of knowing who wrote code: `caller.provenance` reads it from the stack, `"precise"` records it on what a module hands out. Turn both off and nothing knows, so every function runs as whoever runs it. Every other combination refuses the same accesses:

```js
// rules: policy "allow", { caller: "author.**", target: "vault.**", effect: "deny" }
// author (denied the vault):   export const make = => => self.vault.get();
//                              export const box  = => ({ run: => self.vault.get() });
// runner (allowed the vault):  export const direct = async => (await self.author.make())();
//                              export const nested = async => (await self.author.box()).run();
//
//                                   runner.direct()        runner.nested()
// "precise", provenance on          PERMISSION_DENIED      PERMISSION_DENIED   (the stack names author)
// "fast",    provenance on          PERMISSION_DENIED      PERMISSION_DENIED   (the stack names author)
// "precise", provenance: false      PERMISSION_DENIED      PERMISSION_DENIED   (what author hands out records it)
// "fast",    provenance: false      "SECRET"               "SECRET"            (runs as runner: no author check)
```

The last row is the same in both runtimes. Choose it only where every module that can hand code to another is trusted as much as the module that runs it.

With `"precise"` the stack wins wherever it names the definer, as it does under `"fast"`: a helper written outside every export and returned by a leaf is its file's module's when no frame of a leaf of its file is below it, and a caller's own function a module returns is the caller's. The record is only the fallback, where the stack cannot tell: a helper file's own function, which no leaf was built from (the leaf that handed it out is recorded, see [a helper file's code](#file-level-code-has-its-own-permission-path)); in the browser, where modules loaded from one folder share their URLs, so the instances of one folder cannot be told apart by their frames ([#735](https://github.com/CLDMV/slothlet/issues/735) stays a limit there); and `caller.provenance: false`, where no frames are read. A CommonJS file's frames in Node name the instance and mount whose copy ran them (see above), so a CommonJS file two running instances load needs no record. Code built with `eval` or the `Function` constructor is not one of these while `caller.provenance` is on: its frames name no file, so it is refused under either value (see the limits below). With `"fast"`, nothing is wrapped, `===` holds and every call of a returned function is a plain call, and where the stack cannot tell the access is refused instead.

Either way, **plain data is never searched and never copied**, at any depth and width. The host gets it as itself: `util.types.isProxy` reports false for every object in it. A `Map`, `Set`, `Date`, error, typed array, `Buffer`, key, emitter and Node's own data classes are data too. The caller's own values handed in come back as themselves (`out.list === input.list` holds for a leaf returning `{ ...input }`, as in plain JavaScript), and a module's own stand-in handed back to it arrives as the value it made — inside a plain array or object too. What one module hands _another module_ reaches it as a view of the same data while the permission system is on (see [Values that cross between modules](#values-that-cross-between-modules)).

**With the permission system not on** (no `permissions` config, `mode: "off"` or `false`, `mode: "disabled"`), nothing is wrapped, nothing is searched and nothing is checked under either value: a leaf's return is exactly what it returned, and handed-out code runs as plain JavaScript. Handed-out code the host runs still reads `self` as its definer, so it keeps working, also once its node is removed, and the built-in write rules still keep it off the framework's own namespace. Code of a shut-down instance has no context to read `self` from; run inside another instance's call, it reads that call's. The one exception is 3.23.0's: in the async runtime an instance of a class a module wrote comes back in a context wrapper that runs its methods in the instance's context ([#328](https://github.com/CLDMV/slothlet/issues/328)), granting nothing; the live runtime returns it as itself. The wrapper reads and writes on the instance itself, so a getter over a `#private` field works; the same instance is the same wrapper every time it is returned (`a === b`, and a method returning `this` returns the wrapper); and handed back to the module that made it, it is the instance again. An instance of a class no module wrote (a `URL`, a `Response`, an `AbortController`, an `Intl.NumberFormat`) is never wrapped. `#field in value` on the wrapper is false, as it is for any Proxy.

Limits:

- **What shows** (`"precise"`, permissions on). A returned function, class, Proxy or class instance is a Proxy of slothlet's: `util.types.isProxy` reports it and `structuredClone` refuses it; `Function.prototype.toString.call(fn)` and `fn.toString()` both read the source (see below). A returned generator function or async function is a function of the same kind that runs the original, with the original's `name`, `length` and `prototype`.
- **The stand-in's recorded definer is the leaf that returned the code** (`"precise"`). It is read only where the stack cannot tell the definer (above); a helper written outside every export and returned by a leaf runs as the file's module wherever its frames name the file and no frame of a leaf of that file is below it. A function that is not written in a leaf's file (a helper file's own function, a bound or native function) is handed out as one stand-in per leaf, each recording its own leaf, so what two leaves return of it is not `===`; a class, and a function written in an api file, stay one value whichever leaves of the module return them.
- **A helper file's function under `"fast"`** has no record, and the stack names only the helper file: it runs as the module of the one api file importing the helper, and where several api files import it, every one of their modules has to be allowed (see [a helper file's code](#file-level-code-has-its-own-permission-path)). [`helpers: "module"`](CONFIGURATION.md#helpers) gives each importing api file its own copy, whose frames name it, so the code runs as that file's module alone.
- **A caller's own function comes back as itself**, whether the caller is the host or a leaf, of the same module or another, and whether it was handed in at the top level or nested in an argument (`ops.pick({ inner: { cb } })` returns `cb` itself). The caller already holds it, so handing it back grants nothing. A call that was handed code notes, as it starts, the functions and code objects its caller handed it within the reach of [`permissions.search`](#how-far-values-are-searched) (four levels and 512 properties by default); what the callee returns of those is the caller's value. A function nested deeper than that, or one the callee put into the caller's data while it ran, comes back as a stand-in of the callee's: it still runs as its definer's code, told by its frames, under whoever runs it, but it is not `===` the original.
- **An instance kept on a node is handed on as the stand-in it is.** A module, or the host, can keep an instance of another module's class it holds as a stand-in on a node (`self.box.held.vault = new self.v.Vault()`). Read back through `self`, the reader's view of it runs the class's own methods on the instance, so a `#private` method finds its fields, and what they return comes back as it does through the stand-in; a method returning `this` returns the reader's view. Handed to a function of the module that owns the class, it arrives as the instance itself, with the class's own prototype, as an instance never kept on a node does, and handed back it is the caller's view again. In a run, what is written through it stays in the run (see [CONTEXT-PROPAGATION.md](CONTEXT-PROPAGATION.md#full-isolation-default)).
- **Returned data is searched with `caller.provenance: false`** (`"precise"`). No frames are read, so nothing would tell code nested in returned data from its caller's. The value is searched when it is handed out instead, as far as [`permissions.search`](#how-far-values-are-searched) reaches (four levels and 512 properties by default), and one that holds code (or is too large to tell) comes back as a stand-in of the module's, as a function returned directly does: its code runs as the module that made it, under whoever runs it. Data holding no code within that reach still comes back as itself. One of the language's iterators (an array's, an iterator helper) given the prototype of plain data, or none, yields what it holds only when stepped, so an object of plain data is also checked once for being one, by a copy with `structuredClone`, which refuses such an iterator; an object that copy refuses, or that holds something the copy cannot take without running code or refusing it for its own kind (an error that is not one of the language's own, a built-in function, a symbol, a getter), cannot be told from such an iterator and comes back as a stand-in. An error of the language's own (told by the engine's brand check, with the language's own error prototype, and a string `message`) counts as copyable: its stack is not formatted for the copy, so no `Error.prepareStackTrace` runs, and data holding one (`{ ok: false, error }`, an `AggregateError`, an error with a `cause` and members of its own) comes back as itself. An error with another prototype, or one whose `stack`, `name`, `message` or `cause` is a getter, still comes back as a stand-in. An object found ordinary is remembered and not copied again. This is the cost `caller.provenance: false` trades the stack read for; with `caller.provenance` on, data is never searched.
- **`"fast"` with `caller.provenance: false` keeps no author check.** `"fast"` wraps nothing and tells every definer from the stack, so with the stack read off nothing says who wrote a function: one a module returned, alone or inside data, runs as whoever runs it. Run by a module, it is checked as that module alone; run by the host, it has no `self`. This is the one combination in which `"precise"` and `"fast"` refuse different things, and it is a deliberate choice of speed over this check (see the example under [`permissions.caller.attribution`](#permissionscallerattribution-how-the-definer-is-known)). Use `"precise"` with `caller.provenance: false` where returned code has to keep its definer.
- **Code built with `eval` or the `Function` constructor** names no file, so while `caller.provenance` is on `"precise"` does not know its definer either, even for a function returned directly: it is refused under either value, run by the host or inside a call (the evaluated-code limit). With `caller.provenance: false`, a function `"precise"` returned directly runs as its recorded definer.
- **What no module made passes as it is.** A module handing on a `node:` built-in's export (`EventEmitter`, `fs.promises`) or slothlet's runtime hands out the value itself, so `===` and `instanceof` hold against the host's own import.
- **A package's values come back as the module's** (`"precise"`). A class or function from a package under `node_modules` that a module hands on is a stand-in like the module's own code.
- **A removed node, a shut-down instance and a restarted one** leave what they made without standing while the permission system is on: run later, a `self` call from it is refused. After `restart()` that covers everything code of the modules it replaced does (a function, a bound function or an object's method a module returned before the restart, a snapshot its call took): it is refused with `PERMISSION_DENIED`, wherever it runs (see [RELOAD.md](RELOAD.md#code-the-replaced-modules-handed-out)). A checking half of a member's description the removed module took stops deciding for it as well: it answers whoever runs it, held to that runner's rules alone, as a take by the host is — the member's own rules still gate whoever runs it. `reload()`, `restart()` and `shutdown()` (and the root `shutdown()` / `destroy()`) are refused with `RUN_LIFECYCLE_REFUSED` inside a `run()` / `scope()`, so the instance outside is the only one a restart replaces. With the permission system off, nothing is checked and none of them is set aside (above).
- **Code in the browser, where modules loaded from one folder share their URLs.** Frames there cannot tell the instances of one folder apart, so the record decides ([#735](https://github.com/CLDMV/slothlet/issues/735)).

### How far values are searched

Several checks look inside a value instead of only at it: a call's receiver and arguments are searched for a leaf's function a module imported from the leaf's file ([a node's own function](#code-a-module-hands-out-runs-as-its-definer)) and for anything that can carry the caller's code ([code a caller hands to a leaf](#code-a-caller-hands-to-a-leaf-runs-as-the-caller)), and with `caller.provenance: false` returned data is searched for code when it is handed out. `permissions.search` sets how far each of those searches goes:

- `depth` (default `4`): levels of objects, the outermost counted. `{ v: fn }` holds `fn` one level deep.
- `properties` (default `512`): own properties read, all levels together. For a call that is the receiver and every argument together.

Past either limit the two directions behave differently:

- **Returned data fails closed.** Data deeper or wider than the search reaches is taken to hold code and comes back as a stand-in of the module's, as a returned function does.
- **A leaf's function in an argument is not found.** A copy of a leaf's function nested past the limit in a receiver or an argument is not seen, so handing it to a call is not checked as a call of the leaf. This is a documented limit. The call is still marked as handed code, so code of the caller's that runs inside it is still told apart from the leaf's.

A host that hands deeper or larger structures across modules can raise either value to search further. The search reads property descriptors and nothing else, but its cost grows with what it reads, on every call handed such a value. Both values are host config only: an `api.add`'s `permissions` option takes `deny` and `allow` alone, and one holding `search` is refused with `INVALID_CONFIG_UNKNOWN_KEY`. Each instance keeps its own values.

```javascript
const api = await slothlet({ base: "./api", permissions: { policy: "allow", search: { depth: 6, properties: 1024 }, rules } });
```

### Values that cross between modules

While the permission system is on, an object or function one module hands another through slothlet reaches it as a **view** of the value, not the value. A module may change data it is handed; it may not change the code of a module whose path it may not write, however it came to hold it. The routes are every one slothlet takes part in: what a call returns (awaited, yielded by a generator, resolved by a thenable included), its arguments, the `this` and arguments of a function one module calls for another, what a constructor is called with, a thrown or rejected error, an event's payload, a hook's `args`, `result` and `error`, and a value a module stored under a key of the runtime `context`.

Who gets the value itself rather than a view:

| Receiver                                                                                                                                                      | Gets                                                                                                          |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| The host                                                                                                                                                      | The value itself, always                                                                                      |
| The module the value came from                                                                                                                                | The value itself: a module's own object comes back `===` the one it made, through any number of other modules |
| A module that may make every write at the path the value came from (it owns it, or write rules grant it the whole subtree and none could refuse it there)     | The value itself, unless a write rule denies the value's module a write to this one                           |
| The module such a writer hands _its_ plain data to (the module whose path it may write): data holding no function, class instance or prototype a module wrote | The value itself, unless a write rule denies it a write to the writer                                         |
| Every module, while the permission system is off                                                                                                              | The value itself                                                                                              |
| Any other module                                                                                                                                              | A view                                                                                                        |

The table is read with the rules as they are each time a value is handed over. A view a module already holds does not fix the answer: after `rules.add`, `rules.remove`, `control.mode("on")` or `control.mode("off")`, the next read of the same value decides again, for each of the module's functions, whether it gets the value itself. Between rule changes the answer for a function and a value is remembered, so it is not worked out on every read.

Primitives are never viewed. Neither are the language's own objects and functions, a `node:` built-in's exports, slothlet's own nodes, or a date, regular expression, `ArrayBuffer`, typed array, `Buffer`, `DataView` or boxed primitive that has nothing on it but its own data (the language's or Node's own prototype, no member of its own): those hold no reference to anything else, and native code needs the object itself.

A view reads, calls and enumerates as the value does. Every value read through it — a member, an element, a `Map` or `Set` entry, what an iterator yields, a `WeakRef`'s target, what a method returns or throws, what a promise settles to, a getter's result, a descriptor's value — reaches the reader the same way, so nothing is searched when the value is handed over and a member the owner stores later is covered too. Every value the reader puts into it reaches the module the value came from the same way. One value is one view for a module, in every function of that module the write rules answer alike: `registry.add(item)` in one function and `registry.has(item)` in another see the same object, and the same value read twice is `===`. Functions of one module that different write rules name (`caller: "reader.sync"`, say) each get the view of their own group, so a write another module's code makes through it, a built-in the function hands on to run included, is held to that function's rules. Who gets the value itself is still decided for each function by the rules that name it: where a write rule grants one function of a module the owner's subtree (`caller: "reader.sync"`), that function gets the value itself and the module's other functions get the view, whichever of them read the value first.

Through a view, data is the reader's to change and code is not:

- **A prototype some module wrote** is code. Reached through any value (`Object.getPrototypeOf(value)`, `value.__proto__`, `value.constructor.prototype`, the class's `prototype`), it is the prototype's handle (see [Code a caller hands to a leaf](#code-a-caller-hands-to-a-leaf-runs-as-the-caller)), the same object to every module the handle is decided for, when a node exports the class (the module the prototype belongs to gets the prototype itself), and otherwise a checked view held to the path of the node that first handed it on. Every function of a module gets the same checked view, so `value instanceof Class` holds for a class and an instance handed over by different functions.
- **A function** is its module's code: a write, `Object.defineProperty`, `delete`, `Object.setPrototypeOf` or `Object.preventExtensions` on another module's function or class is a write to that module's path. That covers a class's statics, `Symbol.hasInstance`, and `F.prototype = …`. It holds in both directions: a module that stores a member on a function its _caller_ passed in is writing the caller's code.
- **An instance's own code**: replacing its prototype (`Object.setPrototypeOf(value, …)`, `value.__proto__ = …`), assigning or defining a member of its own under a name a prototype some module wrote holds as a method or accessor (`value.method = fn`), and replacing, redefining or deleting a function or accessor the value itself holds (`handlers.onSave = fn`) are writes to the owner's path. An assignment the member's own setter takes is the owner's code deciding, and goes through.
- Everything else is data: a data member assigned, added or deleted, a new member of any kind, an element pushed, an entry set, and a function the reader's own module stored earlier and now replaces.

A write that is the owner's code is decided as a write at the path of the module the value came from: refused with `LOOSE_SET_NOT_OWNED` when the writer does not own it, with `PERMISSION_DENIED` under a deny rule, and allowed when a write rule grants that member. The view's reader and the module whose code is executing both have to be allowed, for these writes and for writes through any checked prototype view: a built-in bound to the write (`Reflect.set.bind(null, prototype, "method", fn)`), or handed as an argument with its target (`self.owner.run(Reflect.set, prototype, "method", fn)`), that the reader hands a module with more rights to run writes nothing the reader could not, whichever module runs it (the owner, the base module, a module granted writes). The same holds for a write such a built-in makes to an api node (`Reflect.set.bind(null, self.owner, "fn", fn)`, `Reflect.deleteProperty.bind(…)`): it is refused with the code the reader's own write gets. A function of the language's or Node's own (`Reflect.set`, `Object.assign`, `util._extend`) handed to another module as an argument, or as a member of plain data handed over (`self.owner.run({ fn: Reflect.set, target })`), reaches it as a view that runs it for the module that handed it, so for the receiver it is not `===` the function itself; `self.slothlet.same(cb, Reflect.set)` is `true`. Such a function runs as the module that handed it, with the module running it as its ceiling, so what it schedules to run later runs for that module as well: a promise's reaction it was bound to (`Promise.prototype.then.bind(p, Object.assign.bind(null, prototype, values))`) writes nothing the handing module could not, after the call that ran it has returned too. Plain data holding such a function stays a view for every module it is handed to, also one that may write the handing module's path.

The language's and Node's own methods run on the value itself when the value has internal state only it answers for (a `Map`, a `Set`, a `WeakRef`, a date, an iterator, a boxed primitive) or is an instance of a class no module wrote, or of a module's subclass of one (a `URL`, an error, an emitter, a stream): `url.searchParams.get("a")`, `map.get(key)` and `emitter.on(name, listener)` work through a view, with what they return and what they call back with handed to the reader as above. A step of one of the language's own iterators or generators, sync or async (`gen.next()`, `for…of`, `for await`), reaches the reader as a plain `{ value, done }` result of its own under either `caller.attribution`, as the engine makes one, with the value in it handed over as above. A plain object, an array and an instance of a module's own class take them through the view.

What the host relays keeps where it came from. The host holds real objects; when it passes on, as it is, a value a module's call returned to it (`api.reader.use(await api.owner.make())`), the receiving module gets a view, checked against the first module's path, and the first module gets its own value back. What the host builds itself (`{ item }`, an element it picked out of returned data) is the host's and is handed in as it is. Events and hooks follow the same rule: a value a module's call returned, which the host emits as an event's payload or passes to a call another module hooks, reaches that module's listener or hook as a view, and reaches the listener or hook of the module it came from as that module's own value. What a module passes to a function of its own reaches another module's hook on that function as a view too.

A view outlives nothing it was made to keep. A module that holds a view when the instance shuts down still holds a view: what it reads through it is still viewed, and a write it could not make while the instance was up is refused afterwards (a module no longer mounted owns nothing).

What shows, and limits:

- **A view is a Proxy.** `util.types.isProxy` reports it, and `util.types.isMap(view)` and the other `util.types` checks answer for the Proxy. The language's own members that check an internal slot answer for the value behind it while an instance is up (`Map.prototype.get.call(view, key)`, `Error.isError(view)`, `ArrayBuffer.isView(view)`), held to the same rules as the view's methods (see [Built-in methods called on api values](#built-in-methods-called-on-api-values) and [BUILTINS.md](./BUILTINS.md), which also covers `Object.prototype.toString`). `instanceof`, `Array.isArray`, `JSON.stringify`, iteration and the value's own methods work. `util.inspect` and `console.log` print the value.
- **Cloning copies the data behind a view.** `structuredClone`, `v8.serialize` and `postMessage` (of a `MessagePort`, a `BroadcastChannel`, a `Worker`, and the browser's `window`) refuse a Proxy, so while an instance is up slothlet wraps them: each calls the platform's function first with what it was given, and only when that refuses the value does it look for slothlet's views and api nodes in it, on its own or inside the caller's plain objects, arrays, `Map`s and `Set`s, and hand the platform the data behind them. An api node's data (`structuredClone(api.m.config)`, with the permission system on or off) is read member by member through the node, so each read is checked as any read of the node is and a member the caller may not read is not copied. A built-in data object read through the api (a `Date`, `Map`, `Set`, error, `RegExp`, `ArrayBuffer`, typed array, `DataView` or boxed primitive, held by a node or reaching a module as a view) is copied from reads of it: what the object holds in its internal slots, read with the language's own methods (so none of a module's code runs, as none runs when the platform clones the object), each value it holds copied the same way, and an error's `message`, `stack` and `cause` read through the node or view, so one the caller may not read is left out. Memory the copy would share with the owner (a `SharedArrayBuffer`, or an array over one) is refused to a module that may not write it, since a clone of it would let that module write it. The caller gets the platform's copy, never the object behind the view or the node, and a value the platform cannot copy (a function, a Proxy of someone else's) is refused as it is in plain JavaScript. The wrappers carry no marker, are installed once for any number of instances, and removed when the last instance shuts down. Not covered: a view inside an instance of a class (the platform reads the instance itself), a lazy node that has not loaded, `process.send` with advanced serialization, and a cloning function someone captured before slothlet loaded.
- **`Function.prototype.toString` reads the source behind a view of a function.** The language answers `function () { [native code] }` for any Proxy, so while an instance is up slothlet wraps `Function.prototype.toString`: for an api node of a function, a view of one, a view of another module's function and a stand-in for a returned function it answers the source of the function behind it, which is what each already answers to its own `toString()`; for every other receiver it calls the language's function with what it was given. Only the text is answered, never the function. The wrapper carries no marker, is installed once for any number of instances, answers `function toString() { [native code] }` for itself and the language's own text for a built-in the builtins registry has wrapped (`String(Uint8Array)`), and is removed when the last instance shuts down. Slothlet's own reads of a function's text use the `toString` taken when slothlet loaded, so what it decides from that text is unchanged, and it recognises its wrapper by identity, and as the language's `toString` only when what it wrapped was the language's own. Not covered: a `toString` someone captured before slothlet loaded, and a lazy node that has not loaded (native code, as before).
- **A typed array's or `Buffer`'s own members under string keys are not looked at by default.** Listing them lists every index, which costs milliseconds on a buffer of any size, so a member a module stored on one (`bytes.item = instance`) reaches the other module with the array, as it is. `permissions.gating.buffers` turns the listing on, for every array (`true`) or for arrays up to a size in kilobytes; an array found holding such a member is then handed over as a view, which native consumers that need the array itself (`fs.write`, `TextDecoder`) do not take. A subclass of a typed array, and a member under a symbol, are viewed whatever the option says.
- **An object a module uses as a prototype is that module's code, handed over as data too,** from the moment slothlet has seen something that inherits from it cross between modules: every change to it (a member replaced, added, redefined or deleted) is then a write to the owner's path, through a view taken before that as well, and the object is `===` whether it is read from the data or as the prototype. An object no value crossing between modules has inherited from yet is data like any other: a reader may add a member to it, though not replace a function it holds.
- **A module that holds another module's value itself and puts its own value into it hands that value over as it is.** A module handed a caller's object as itself (it may write the caller's path) that stores an instance into it, or calls the caller's function with one, has handed the instance over by its own write. A write rule that denies the caller a write to that module ends this: then each of the two gets views of the other's values, in both directions.
- **Modules loaded from one folder are one module.** Files under `base` share a module id and own each other's paths, so they hand each other values as they are, unless a write rule denies one of them the other's subtree; then what each of the two hands the other is a view, held to the rules of the file reading it: a write through it is refused as it would be for a module added on its own, by every route, a built-in the file hands the other to run included.
- **What a module puts into an object the host shares through `context`** (`context.bag.item = …`) is plain JavaScript between the modules holding that object. Only the value stored under a `context` key is covered.
- **A promise another module holds in data is a view, like any other object.** Nothing is added to the promise until the reader adds it through the view (`then`, `catch`, `finally`, `await`), so a rejection counts as handled or unhandled exactly as the owner and the reader left it: a reader that only holds the promise causes no report when the owner handled it, and the owner's own rejection is still reported when nobody did. `await`, `Promise.all` and `instanceof Promise` work on the view; `util.types.isPromise(view)` is false and `Promise.prototype.then.call(view, …)` throws, as for any Proxy. What it settles to reaches the reader as a view. The promise of a call itself (`self.owner.load()`) is slothlet's own promise, as it always was.
- **A built-in a module replaces does not steer the checks.** Module code shares the realm with slothlet and can replace `Object.create`, `Reflect.get`, `Array.from`, `Function.prototype.toString` or the global `Proxy` for everyone, as in plain JavaScript. The handlers that decide reads and writes call those functions (every static of `Reflect`, `Object`, `Array`, `JSON` and `Math`, `Function.prototype.toString`, and `Proxy`) as they were when slothlet loaded. The same holds for the global constructors: slothlet's checks construct the language's own `Map`, `Set`, `WeakMap`, `WeakSet`, `WeakRef` and `Promise` and call `Symbol`, `Symbol.for`, `Symbol.keyFor` and the static functions of `Promise` as they were when slothlet loaded, whatever `globalThis.Map` (and the others) hold afterwards. This holds for all of slothlet's code, not only the checks, and for every built-in it uses: building, adding to, reloading and shutting down an api, loading files and recording which file imports which, the boundary patches, the config and the errors all use `String`, `Boolean`, `Number`, `Date` and `Date.now`, `RegExp`, `Error` and the other error constructors (`Error.captureStackTrace` included), `URL`, `URLSearchParams`, the buffers and typed arrays, `TextDecoder`, `structuredClone`, `queueMicrotask`, `setTimeout`, `setImmediate`, `parseInt`, the URI functions and the functions of `process` it calls (`process.getBuiltinModule`, `process.cwd`, …) as they were when slothlet loaded. So a module that replaces `Date.now` cannot stretch a principal's `ttl`, and one that replaces `structuredClone` or `queueMicrotask` is handed none of the data or callbacks slothlet passes to its own. The same goes for the functions of Node's built-in modules slothlet calls (`fs.readFileSync`, `module.createRequire`, `url.fileURLToPath`, `path.join`, `util.inspect` and `util.types`, `crypto.createHash` and its hash methods, `vm.compileFunction`, and the rest): a module that replaces one on Node's module object, and refreshes the ES module namespaces with `module.syncBuiltinESMExports()`, does not reach slothlet's code. Node's loader state that slothlet patches or reads on purpose (`Module._load`, `Module._resolveFilename`, `require.cache`) and the `AsyncResource` and `AsyncLocalStorage` classes the boundary patch covers are read as they are. Slothlet still writes its warnings and debug output to the console as it is when it writes them (hosts and test runners redirect it), and reads the host's configuration (`process.env`, the browser's locale) as it is then. The same holds for the methods a value inherits from a built-in prototype (`Object.prototype.hasOwnProperty`, `array.map`, `map.get`, `promise.then`, …): slothlet calls them as they were when slothlet loaded, so a module that replaces `Object.prototype.hasOwnProperty` cannot make a `protect`ed or `owners` context key writable, and one that replaces `Promise.prototype.then` does not change what the host gets back from another module's async call. Neither does a replaced `Promise.prototype.constructor` or a `Symbol.species` put on `Promise`, which the engine's `then` builds the promise it returns from: slothlet hands back a promise it made itself with the `Promise` it took at load, settled by its own reactions. A promise of a module's own class, and a hand-written thenable, is still reacted to through its own `then`, as `await` reacts to it.
- **The call stack slothlet reads is the engine's.** Where slothlet tells whose code is running by the call stack, it formats the stack itself. On Node it reads the stack from a realm of its own (a `vm` context made when slothlet loads, which no module code is handed), whose `Error`, formatter and frame budget slothlet alone sets; the frames are still every frame of the process. So another `Error` on the global object, a `prepareStackTrace` or `stackTraceLimit` made an accessor (on `Error` or on `Function.prototype`), a formatter of a module's own, or any of these fixed in place (read-only and non-configurable) does not change whose code an access is taken for, and does not stop slothlet reading the stack for anyone else's calls or the host's listeners. Such a realm can be made on every Node version slothlet supports, so it is not a [baseline](#the-baseline) check. Where it cannot be made, slothlet reads through the global `Error` as in a browser: a module that changes `Error.prepareStackTrace` or `Error.stackTraceLimit` in place then makes caller checks refuse. In a browser there is no such realm: slothlet holds, for that read only, what the engine looks the formatter and the frame budget up on (the global `Error` is slothlet's, and `Error.prepareStackTrace` and `Error.stackTraceLimit` are plain values on it) and puts each back right after the read, so a formatter the host installed keeps working; when one of them is fixed in place with another value, slothlet cannot read the stack it needs and refuses the access, and in the live runtime it cannot tell which call is running at all. An engine without the formatter hook (Firefox, Safari) gives slothlet the stack as text, which is read through the `stack` getter as it was when slothlet loaded. Code compiled from a string is told from that text as well: Firefox's `file.js line 3 > eval` and `> Function` frames and Safari's frames with no location (`eval code@`, `anonymous@`) are evaluated code, never the code of the file that compiled it.
- **Cost.** A view is one Proxy per object read, about a microsecond the first time and a lookup after that. A module that walks a large structure another module handed it pays that per object.

### Built-in methods called on api values

Many of the language's own members check the object they run on for an internal slot and refuse any Proxy. While an instance is up, slothlet wraps them so they answer on an api node, a view and every other Proxy slothlet hands out as on the value behind it; [BUILTINS.md](./BUILTINS.md) lists them and covers how they are installed. With the permission system on, each such call is the value's own member call:

- **A brand call follows the member path.** `Map.prototype.set.call(view, "k", 1)` is decided as `view.set("k", 1)` is: a read or a write at the path the value was reached at, refused by the same rule with the same error, and run on the value itself when it is allowed. Which members change the object is the same list as for a data object's own methods ([Write Permissions](#write-permissions)). No hook runs on a brand call, as none runs on the value's own methods. With the permission system off, nothing is refused.
- **`Atomics` is decided by the typed array it is given.** `Atomics.load`, `wait`, `waitAsync` and `isLockFree` read the array; every other `Atomics` function writes it, and is refused as writing that element would be.
- **A classifier answers only the kind.** `ArrayBuffer.isView`, `Error.isError` and the typed-array `Symbol.toStringTag` getter answer what kind of object a node or view stands for with no read check: they run no code, start no load and refuse nothing. A module that holds a view of a value whose members a rule keeps from it can still learn that the value is a `Map` or a typed array, and nothing it holds.
- **Constructing over a buffer depends on the write.** `new Uint8Array(view)` and `new DataView(view)` over an `ArrayBuffer` or a `SharedArrayBuffer` give an array over the same memory, as in plain JavaScript, to the host, to a module that may write the buffer's path, and to every module while the permission system is off. Any other module gets a read-only view over the memory, decided when it constructs: it reads the owner's bytes live, so it sees the owner's later writes, and its own writes are refused as writes to the buffer's path, leaving the owner's bytes unchanged. `ArrayBuffer.isView` answers `true` for it, but it is a Proxy, which the platform's own functions (`fs.write`, `TextDecoder`) do not take; copy it first (`new Uint8Array(view).slice()`). A subclass of the constructor, or `Reflect.construct` with another `new.target`, over such a buffer is refused to that module. `new Uint8Array(typedArrayView)` always copies the elements, and `new Date(dateView)` makes a new date with the same time, for every module.

```javascript
// api.add("owner", …): owner/owner.mjs
export const store = new Map([["k", "v"]]);
export const bytes = new Uint8Array([1, 2, 3]);
export const buf = new ArrayBuffer(4);

// api.add("reader", …): reader/reader.mjs, which may not write the owner's paths
Map.prototype.get.call(self.owner.store, "k"); // "v", as self.owner.store.get("k")
Map.prototype.set.call(self.owner.store, "k", "x"); // LOOSE_SET_NOT_OWNED, as self.owner.store.set("k", "x")
Atomics.store(self.owner.bytes, 0, 5); // LOOSE_SET_NOT_OWNED, as self.owner.bytes[0] = 5

const view = new Uint8Array(self.owner.buf); // a read-only view of the owner's buffer
view[0] = 3; // LOOSE_SET_NOT_OWNED; the owner's buffer is unchanged
const mine = new Uint8Array(self.owner.buf).slice();
mine[0] = 4; // the reader's own copy
```

### Telling two values apart: `slothlet.same()`

What `self` hands a module can be a layer over an object the module also holds by its own import: a node over its module's value, a class prototype's handle over the prototype, a view over a value another module handed it. `===` compares the layers. `self.slothlet.same(a, b)` (and `api.slothlet.same(a, b)` for the host) compares what they stand for: it answers `true` when `a` and `b` are the same object once slothlet's layers are taken off each, and `false` otherwise. Two primitives are compared as `Object.is` compares them.

```js
// reader.mjs, under permissions on, with Box and Bus imported from the file owner.mjs re-exports them from
self.owner.Box.prototype === Box.prototype; // false: the reader holds the prototype's handle
self.slothlet.same(self.owner.Box.prototype, Box.prototype); // true
self.slothlet.same(self.owner.Box, Box); // true: the node stands for the class
self.slothlet.same(self.owner.Foo.prototype, self.owner.Alias.prototype); // true: one prototype under two names
self.slothlet.same(self.owner.Box.prototype, self.owner.Foo.prototype); // false
```

`same` only answers a boolean. It reads slothlet's own records and runs none of the values' code, so it grants nothing and needs no rule: a built-in rule allows it to every module, also under `defaultPolicy: "deny"`.

### Code passed by routes slothlet does not see

A module can pass a function of its own to another module without going through slothlet: through a callback it was handed, a shared object or collection, an emitter, a generator, a global, or a built-in it replaces. Called later by the other module, such a function is told apart by the file it was written in. With `permissions.caller.provenance` on (the default), the code doing an access decides: a module's own code running inside another module's call runs as the leaf built from its file, with the call it runs inside as its ceiling, so **both have to be allowed** — the same rule as [code a caller hands to a leaf](#code-a-caller-hands-to-a-leaf-runs-as-the-caller). Permissions are leaf by leaf, so this holds between two leaves of one module as well: a closure one leaf of a module hands out runs inside another leaf's call of that module under that leaf as its ceiling, for an api access and for a [built-in capability](#built-in-capabilities) alike. The internal state of a Node stream or socket a module hands out (its `_readableState`, `_writableState`, listener table or native handle) is one of those routes: slothlet hands such a stream out as the object itself and does not look inside that state, so with `caller.provenance` off a function planted there runs with the permissions of whichever call runs it.

```js
// plugin: export function install() { self.registry.register(() => self.c.read()); }
// registry: export async function fire() { await tick(); for (const h of handlers) await h(); }
//
//                            provenance: false        provenance: true (default)
// both may read c            runs as registry ✓       runs as plugin under registry ✓
// only registry may read c   runs as registry ✓       refused (plugin may not)
// only plugin may read c     refused (registry)       refused (registry is its ceiling)
```

Details:

- **A file with several leaves.** Code in a file several leaves were built from runs as one of them, with the others added to its ceiling: all of them have to be allowed.
- **Code of a file no module's folder holds** — a package's, a linked package's, a file a module `require`s by some other path — doing an access is the code of the modules that loaded it, as slothlet's loader recorded the imports: a module's own dependency runs as that module, and a package another module ships, planted in the caller's object, runs as that module under the caller. A file a module loads through `createRequire`, whatever file it names as the importer, is that module's, and every module's that requires it the same way, whichever of them required it first and in every instance built over the folder; so is a package the CommonJS api files of a folder require, while they load or later, for each file requiring it: Node keeps the file once and answers a later `require` of it from its own caches, so slothlet answers each of those requires itself and records it. A module's own dependency, and a file no module loaded (the host's own), act for the code that called them, as Node's own code does: the next frame out decides. So a function another module handed in that has a package both modules import call a node (`() => descend(5, self.vault.get)`) is that module's code, with or without the package between, under `"precise"` and `"fast"`, with `caller.capture` on or off; the module's own code calling the package is the module's; and code that reaches the start of the job through such frames alone runs as the leaf. When such frames go on past the 1024 frames read, the access is refused, in both runtimes and with `caller.capture` on or off — past the limit only the running call's own code settles an access, and a host function's, a package's or another module's code does not; a node the module read and kept does not settle it either, since what a kept node carries is a floor, never the caller the stack could not name. A file no module loaded is the host's own only when the code runs that file's own source: code compiled under a name no file holds, or holding another source (`vm.runInThisContext`, `Module#_compile`, a `data:` URL, a `vm.SourceTextModule` named after a file), is no one's and is refused, as is a package file with no loader recorded at all — unless it is a file of the package that created the instance. That package is the one whose code called `slothlet()` (the nearest folder above that file holding a `package.json`), so a host installed as a package and loaded before slothlet, such as `node_modules/@cldmv/rummage`, keeps its own files the host's; a package installed inside it has its own `package.json` and is not the owner's. Node's own code (`util.inspect` reading a node, an `fs` or stream callback calling an api function) acts for whoever called it — told by its script, which has to hash as the source Node compiles under that name, not by its name: code compiled under a `node:` name (a `vm` filename, a `//# sourceURL` comment) is refused like any other. An access a builtin makes from a queued job, straight or through Node's own functions (`AsyncResource.bind`, `util.deprecate`), with no one's code on the stack and no slothlet call entered — a chain of the engine's own functions a module queued, say `promise.then(Reflect.get.bind(null, self, "vault"))` — is refused, unless it goes through a function or node a module read and kept, which settles it as that module. The imports are recorded by slothlet's loader under Node. Under vitest slothlet reads them from vitest's own record of the modules its runner evaluated, as that record stood when slothlet's runtime loaded, so for the files vitest had evaluated by then the answer is the one Node's loader gives; with the `@cldmv/slothlet/vite` plugin, it reads them for files vite evaluates later from the plugin's own record of the imports it resolved, a package's file under `node_modules` among them (see Where the source cannot be checked, below). Without the plugin, vitest's runner, which imports such a package itself, is what slothlet's loader records as loading it, so the package's code acts for the code that called it, as a file no module loaded does: a package one module ships, run inside another module's call, is not held to the module that ships it (see [TESTING.md](TESTING.md#the-hosts-own-files-under-vitest)). Under another vite runner without the plugin the imports are not recorded, so a package's code there is refused.
- **A helper file's own code running inside a call whose file does not import the helper** (a function of the helper's that a leaf importing it handed out, run by another module) is the code of the modules whose api files import the helper: all of them have to be allowed, under the call it runs inside (see [a helper file's code](#file-level-code-has-its-own-permission-path)). In the live runtime, such a function picking up after an `await` inside another module's waiting call is held to every waiting call, since the stack does not say which of them ran it (see Overlapping calls under [Runtime choice & the permission boundary](#runtime-choice--the-permission-boundary)).
- **Code no leaf accounts for** — a helper file no api file is recorded as importing, or code compiled under some file name by someone else (`vm`, `eval`) — runs as no module, and its access is refused.
- **Where the source cannot be checked.** Attributing code to the leaf whose file it is in requires that the code is that file's own source: its script is one slothlet's loader recorded for the file, or it hashes as the file on disk does. Code vite loads under Node (a dev server's server-side modules, `vitest`) is transformed before it runs and never passes through Node's loader, so neither holds there. Under vitest, slothlet checks such a frame against vitest's own record of the code vite gave its runner for the file instead: the frame runs the file's own source when its script is the one vitest's runner compiles that code into, and the files that import it are the ones the record names. That record is read once, when slothlet's runtime loads (at the first `slothlet()` call; under vitest's default isolation, once per test file), and never again; no configuration is needed. A file vitest had already evaluated by then gets the answer Node's loader gives. A file vite evaluates later, and anything added to the record later, is not read, so its code is not taken as a file's own source on the strength of the record: a module's helper outside its api folder, which vite loads when the module loads, is refused under vitest without the plugin until [#682](https://github.com/CLDMV/slothlet/issues/682). The `@cldmv/slothlet/vite` plugin covers the files vite evaluates later, and those under another vite runner (see [TESTING.md](TESTING.md#the-hosts-own-files-under-vitest)). It appends one statement to each JavaScript or TypeScript file it transforms outside `node_modules`, a module's instance copies among them, that records the script vite compiled the file into, and slothlet takes that script as the file's own source only when vitest's or vite's runner (code of the `vitest` or `vite` package, running its own source on disk) was evaluating the file. Each such file that is not an instance copy also imports a virtual module the plugin writes, recording which modules loaded the file as the plugin resolved their imports: an instance copy, or another file a module loaded. An import is evaluated before the file's own code, and the virtual module's code is the plugin's alone, so no file's code can change what it records. With these, a file vite evaluates later is attributed as Node's loader attributes it: a file only the host loaded (a package's file the host imports once the instance exists, as rummage imports an extension's `main`) runs as the leaf; a file a module loaded runs as that module; another module's function runs as the leaf its file was built for; and a module's helper outside its api folder runs as that module. A file of the package that created the instance is the host's whatever the plugin recorded. The record of a file is the imports resolved when it was first evaluated in the process: a module that imports a file only after the host loaded it is not added to it. Code a module compiles with `vm` under a file's name is refused either way, whether or not it makes the same registration itself. Code that drives vitest's module evaluator directly with source of its own, or changes vitest's record of a file before slothlet's runtime loads, is outside what this check can tell apart. The Node built-ins the check reads through (`fs`, `crypto`, `TextDecoder`, `URLSearchParams`, the `Map` and `Set` iterators) are the ones in place when slothlet's runtime loaded, so replacing them later does not change an answer. In a browser there are no script hashes to compare, so code is attributed by its file as elsewhere in frame placement, without this check.
- **A module's code that enters a flow by itself** (async runtime) through an async resource of that flow (an `AsyncResource`, a `snapshot()` or `bind()` function, a timer's context copied onto a timer of its own) is not code the flow runs: it acts outside the flow, as its own leaf, with the instance's context, under every setting of `caller.provenance` and `caller.attribution`. So with `provenance` off it does not take the rights of the call or `run()` it entered, and a rule `condition` is never matched against another request's context. The same holds for what another module's file made while it loaded: the code entering it acts as its own leaf, not as that module. This isolation is not a permission: it holds in every mode, with the permission system off or disabled too, and the mode only decides what the code may do once it is told apart. The async runtime installs an `async_hooks` hook while any of its instances exists, in every mode, so that a job such code only hands Node there (a `then()`, a timer, a microtask) also runs outside the flow; it costs about 0.9 µs per `await` of a `then()` outside every flow and about 1.3 µs inside one (Node 26), see [the cost](CONTEXT-PROPAGATION.md#code-that-enters-another-flow-by-itself-async-runtime). A module's function a call or the host runs itself keeps that flow. See [Code that enters another flow by itself](CONTEXT-PROPAGATION.md#code-that-enters-another-flow-by-itself-async-runtime).
- **A module's function handed out through slothlet** runs as its definer under whoever runs it (see [Code a module hands out runs as its definer](#code-a-module-hands-out-runs-as-its-definer)).
- **An access made from deep inside Node's own code**, or a package's, is held to the code that started it. When Node's own code recurses before it calls an api function (`util.inspect` printing a deep value calls a getter at the bottom of it), the frames nearest the access are only slothlet's and Node's own; the stack is then read further out, past 1024 frames when it has to go that far, to the code that began it. Past the 1024 frames the read answers only the running call's own code, and only that, for a call and a read alike; everything else past the limit is refused — the host's own recursion with no module frame on the stack, a host function's or a package's code the call runs, and another module's code. The exception is a call that was handed code and runs under another call: its read, cut short inside Node's own recursion, is held to the call that handed it (the parent, with the leaf as a ceiling) instead of being read past the window — held to the parent, never wider than the leaf, either way. The live runtime reads as far for the call that is running when a package's or the host's own recursion fills the frames nearest the access (see Overlapping calls under [Runtime choice & the permission boundary](#runtime-choice--the-permission-boundary)).
- **Cost.** It reads the stack on each permission-checked access while permissions are on. Turning `caller.provenance` off removes that read, and with it this protection: a function from a less trusted module then runs with the permissions of whichever call runs it. On the async runtime one read stays with it off: a job made while another load of the instance is pending is read for once, when it is made, to tell which file's load it belongs to, at about 20 µs per timer job, about 16 µs per promise made (a `then()` included) and per microtask (Node 26); a job made when no other load is pending reads nothing, and every read of a job after its load cost what they did.
- **Cost of the host's own calls.** While the permission system is on, a call the host makes into a leaf reads the host's own stack once when a rule could keep that leaf from some module, because a function a module handed out that the host then calls leaves no trace but its frame, and the call has to be told from the host's own. That is a target a `deny` rule, a rule with a `condition` or `requires`, or a deny policy without an unconditional `**` allow for it keeps from some module. On the async runtime it costs about 8 µs per call and about 0.22 µs for each frame of the host's stack below it (a call that took about 4.5 µs takes about 12 µs flat, 22 µs from 60 frames down and 60 µs from 200). Every other call on the async runtime costs what it did before the permission system was on: no stack is read for a call into a leaf no rule can refuse any module, made with plain values (no object, function or array passed in), while no hook matches the leaf, no module has been removed and the instance has not been reloaded, and the audit is not `"verbose"`. Adding a rule that can refuse the leaf, removing a module or reloading starts the read for the calls it applies to. On the live runtime every call the host makes into a leaf reads the stack, whatever the rules say: the caller found is also what `metadata.caller()` reports for the leaf, so it cannot be left out. A hook that matches the leaf forces the read as well — and for a raw function of a module the host calls, hooks read `caller` as `null` on both runtimes. A flat call there is cheaper than before (about 12 µs against 21 µs), and one from deep in the host's stack costs more (about 23 µs from 60 frames down and 60 µs from 200). Calls a module makes through `self`, and every call while the permission system is off, do not pay.

### Captured references remember who captured them

A function read out of the api keeps the identity of the module that read it, so it enforces as that module whenever it is later invoked — including from a boundary that carries no caller of its own. The captured identity is enforced **in addition to** whoever is actually calling, never instead, so a reference cannot be used to lend authority to a module that does not have it:

```js
// inside callers/report.mjs — permitted to read db.metrics
const read = self.db.metrics.read; // identity recorded here

setTimeout(async () => {
	await read(); // still enforced as callers.report, not as the host
}, 1000);

// handing it to a module that may not read metrics does not help that module
await self.callers.untrusted.use(read); // refused on `untrusted`'s own account
```

The same holds for a namespace, a top-level one (`const db = self.db`) included: every function and value read through it later is enforced as the module that read the namespace, so a function the module leaves behind for the host to call, reading `db.metrics` through the namespace it kept, is refused where the module may not read it.

Reads through the bound `api` object returned by `slothlet()` are unaffected: no module is executing, so there is nothing to record, and the host keeps its own standing.

**Both runtimes need this**, unlike the boundary patches. Without it, a reference invoked with no module's code running (the host calling a reference a module left for it) is read as host-initiated in either runtime, since there is no live caller to check. A callback the module defined is a different case: it is that module's code, so it is still attributed to the module — from the stack under the live runtime, even when run from a boundary slothlet does not patch, and from the flow under the async runtime. Both runtimes also share the second case: without capture, an unprivileged module could hand a reference to a permitted one and have the work done on its behalf, since only the live caller would be checked.

**Cost.** Recording the reader means interposing a per-reader object on each wrapper that module reads, because telling holders apart is the entire point of having one — there is no cheaper way. Measured on a permitted inter-module call whose target does nothing (so the overhead is as visible as it can be), enabling it costs **tens of percent — repeated paired runs landed between roughly 25% and 50%, or about 5–10 µs per gated call**. The spread is that wide because the figure is sensitive to machine and load, so treat it as a magnitude rather than a number to quote; measure on your own hardware if it matters to you. Two things bound it in practice: instances with no `permissions` block skip it entirely, and the fraction shrinks as the target does real work. Set `caller: { capture: false }` if you have measured it and want the older behavior back.

### `self` requires an executing module

`self` is the in-module view of the api, and what makes it safe is that every access through it is attributed to the module making it. Code that is not a module has no such attribution, so `self` refuses to resolve at all outside a module call — reads, writes, calls, `in`, `Object.keys`, and descriptor lookups alike, so nothing discloses the api's shape either. Under the async runtime this is automatic (no store, nothing to read through); under the live runtime it is an explicit check, because the live store stays populated for the instance's whole lifetime and would otherwise resolve for any script that imported the runtime.

Code a module wrote, run by the host outside any call — a closure the module returned, a function in data it returned — is the exception: it reads `self` as its definer (see [Code a module hands out runs as its definer](#code-a-module-hands-out-runs-as-its-definer)). A script of the host's own has no definer and gets no `self`.

Reaching the api from outside a module is what the bound object returned by `slothlet()` is for. It carries the host's own standing, and is unaffected:

```js
const api = await slothlet({ base: "./api" });

await api.math.add(1, 2); // fine — the host's handle
self.math.add(1, 2); // throws CONTEXT_NOT_ACTIVE_SELF
```

---

## Permission Rules

A rule is a plain object with three required fields and one optional field:

```javascript
{
	caller: "payments.**",    // glob pattern matching caller API paths
	target: "db.write",       // glob pattern matching target API paths
	effect: "allow",          // "allow" or "deny"
	condition: { role: "admin" }  // optional — see Context-Conditional Rules below
}
```

**Path convention:** Rules use the **API tree path**, not the user-land variable name. The variable holding the Slothlet instance (commonly `api`) is not part of the path. What the user accesses as `api.slothlet.api.add(...)` is targeted as `slothlet.api.*` in a rule.

**Paths are the flattened surface path — what you call, is what you rule on.** Smart flattening collapses levels (a `folder/folder.mjs` pair, a mount whose folder repeats the mount's last segment — see [API flattening](./API-RULES/API-FLATTENING.md)), and a rule targets the path that survives that collapse: the one you actually invoke. A path that flattening removed is not a valid target, whether the subtree was composed from `base` or mounted later with `api.slothlet.api.add()` — both name their leaves the same way.

```javascript
// api.slothlet.api.add(["exts", "alpha"], "…/alpha")   where alpha/ holds alpha.mjs exporting op()
await api.exts.alpha.op(); //  the callable path

{ caller: "**", target: "exts.alpha.op", effect: "allow" } //  governs that call
{ caller: "**", target: "exts.alpha.alpha.op", effect: "allow" } //  no such path — never matches
```

If a rule appears to be ignored, print `Object.keys()` along the namespace to see the real surface, and target what is there.

### Pattern Syntax

| Pattern | Matches                                      |
| ------- | -------------------------------------------- |
| `*`     | Any single path segment                      |
| `**`    | Any number of path segments (including zero) |
| `?`     | Any single character                         |
| `{a,b}` | Either `a` or `b` (brace expansion)          |
| `!pat`  | Negation — matches everything _except_ `pat` |

A `**` that is a whole segment takes the `.` beside it along when it matches no segment: `payments.**` matches `payments` itself as well as everything below it, `**.charge` matches `charge`, and `a.**.b` matches `a.b`. Every `**` in a pattern does, wherever it stands, and several in a row say the same as one: `a.**.**` matches `a`, and `a.**.**.b` matches `a.b`. A `*` is always exactly one segment, so `a.**.*` matches `a.b` and not `a`. Hooks, routine names and the loader's `hidden` globs compile their patterns the same way. So a rule on `x.**` also covers the module path `x`, which code outside every export of `x`'s file runs as.

### Examples

```javascript
// Deny untrusted modules from calling anything under admin
{ caller: "untrusted.**", target: "admin.**", effect: "deny" }

// Allow payments module to read from database
{ caller: "payments.**", target: "db.read.**", effect: "allow" }

// Deny all modules from hot-reloading or removing APIs
{ caller: "**", target: "slothlet.api.{remove,reload}", effect: "deny" }

// Allow a specific module to access a specific endpoint
{ caller: "callers.adminCaller", target: "admin.manage.deleteUser", effect: "allow" }
```

### Access levels

A target can end in a suffix naming the access level the rule governs: which of a call, a read and a write it decides.

| Suffix    | Call | Read | Write |
| --------- | ---- | ---- | ----- |
| `:call`   | ✓    |      |       |
| `:read`   |      | ✓    |       |
| `:access` | ✓    | ✓    |       |
| `:write`  |      | ✓    | ✓     |
| `:full`   | ✓    | ✓    | ✓     |

A target with no suffix is `:access`: it decides calls and reads, and grants no write. Hook rules (`pattern:before`, …, see [Hook Permission Gating](#hook-permission-gating)) and [event rules](#event-rules) are separate and keep their own forms.

- **An allow grants exactly its row.** `cache.**:read` lets the caller read values under `cache` and call nothing there; `cache.key:write` lets it read `cache.key` and write it, so a module can be given a variable to read and change without being able to call anything beside it.
- **A deny takes its row away.** There is no write without the read, so a deny that takes the read away (`:read`, `:access`, `:full`, or no suffix) refuses the write too. A `:write` deny refuses the write alone and leaves the read; a `:call` deny refuses calls alone.
- **Each operation is decided on its own.** For a call, a read or a write, the rules whose level covers that operation are weighed as usual ([Evaluation Order](#evaluation-order)): most specific first, then the higher layer, then the last registered. A write is then allowed only if the read is too.

```javascript
// cache.* (no suffix, so :access) is more specific than cache.**:write: guest may not read cache.key, so it may not write it either.
{ caller: "guest.**", target: "cache.**:write", effect: "allow" }
{ caller: "guest.**", target: "cache.*", effect: "deny" }

// cache.key:write is more specific than cache.*: guest reads and writes cache.key, and still neither calls nor reads the rest of cache.
{ caller: "guest.**", target: "cache.key:write", effect: "allow" }
{ caller: "guest.**", target: "cache.*", effect: "deny" }
```

Wherever this page speaks of a write rule or a `:write` target, a `:full` rule counts too: it grants or refuses writes, lifts a [built-in write rule](#write-permissions), grants the writes through a [prototype's handle](#code-a-caller-hands-to-a-leaf-runs-as-the-caller) (`owner.**:full`), and grants `api.add` / `api.remove` from module code. A suffix that names no level and no hook type (`secret.**:wirte`, `db.read:xyz`) is refused with `PERMISSION_RULE_INVALID` wherever the rule comes in (the config's `permissions.rules`, `rules.add`, a manifest, the `permissions` option of `api.add`, and rules module code registers), so a misspelt suffix never leaves a rule that silently matches nothing. So is a target whose path before the suffix holds a `:` of its own (`vault.secret:read:write`, `a:b:write`): an api path holds no `:`. So is a target with nothing before the suffix (`:before`, `:write`, `:call`, `:hook`): it names no api path. The `permissions` option of `api.add` is `{ allow: [...], deny: [...] }`; any other shape (an array of rules, a string, an `allow` or `deny` that is no array) is refused with `INVALID_ARGUMENT` before anything is mounted. A `capability:` target takes no suffix; its name is checked as described below.

### Targets in slothlet's own space are checked

A target that starts with `slothlet.` names the framework's namespace, whose members are fixed, and a `capability:` target names one of the [built-in capabilities](#built-in-capabilities). Either kind must name something that exists: a pattern that can match no member of the `slothlet.*` tree (and a capability name that is not built in) is refused when the rule is registered, with `PERMISSION_RULE_UNKNOWN_TARGET`. This applies to config rules, `rules.add`, a manifest's rules and the `permissions` option of `api.add`. A rule that names nothing would never apply, so a `deny` meant to keep modules away from a method would silently protect nothing — for example a rule written for a method's old name after it was renamed.

```javascript
api.slothlet.permissions.rules.add({ caller: "**", target: "slothlet.permissions.rules.add", effect: "deny" }); // ok
api.slothlet.permissions.rules.add({ caller: "**", target: "slothlet.hook.**", effect: "deny" }); // ok: matches the hook methods
api.slothlet.permissions.rules.add({ caller: "**", target: "slothlet.permissions.addRule", effect: "deny" }); // PERMISSION_RULE_UNKNOWN_TARGET
api.slothlet.permissions.rules.add({ caller: "**", target: "capability:shell", effect: "allow" }); // PERMISSION_RULE_UNKNOWN_TARGET
```

The members of `slothlet.env`, `slothlet.diag.context` and `slothlet.diag.reference` are data whose keys slothlet does not know in advance, so any target below them is accepted. A target whose level grants the write (`slothlet.featureFlags:write`, `slothlet.featureFlags:full`) is accepted too: a write the host grants can add a member that is not there yet. With any other level (`:call`, `:read`, `:access`) only the path is checked, so `slothlet.featureFlags:read` is refused. Targets outside `slothlet.` (your own api paths) are not checked.

---

## Context-Conditional Rules

Any rule may include an optional `condition` field. When present, the condition is evaluated against the current per-request ALS context (set via `api.slothlet.context.run(ctx, fn)`) at the moment the permission check fires. If the condition does not match, the rule is treated as absent — other rules continue to be evaluated normally. Rules without a `condition` always participate regardless of context.

```javascript
// Allow billing module to reach payments only when the request is from a paying tenant
{
	caller: "billing.**",
	target: "payments.**",
	effect: "allow",
	condition: { tier: "paid" }
}
```

Conditions support three forms: **plain objects** (deep key matching via `===`), **functions** (called with the full context object, truthy return = match), and **arrays** (OR semantics — any entry matching is sufficient). Results for conditional rules are never written to the permission cache.

For the full reference — condition forms, deep-match semantics, validation rules, caching details, audit events, and common patterns — see **[Permission Conditions](./PERMISSIONS-CONDITIONS.md)**.

> **Conditions are synchronous.** A function condition that returns a Promise (an `async` condition, or one returning a thenable) is treated as a **non-match** and a `DEBUG_PERMISSION_CONDITION_THENABLE` diagnostic is emitted — a Promise is truthy, so evaluating it as a boolean would let an `allow` rule fail open. Facts that must be fetched asynchronously belong in a [principal](#principals).

---

## Principals

A rule condition decides a single call, synchronously. Real per-resource gates usually also need **facts about the caller** that are only available asynchronously — a user's per-project roles, an org's billing plan, a group membership looked up in a directory. A **principal** is where those facts come from: a named resolver, registered at runtime and owned by the module that registered it, that turns a caller identity into authorization facts. Slothlet resolves it asynchronously, caches the result per identity, and hands it read-only to the synchronous conditions of the rules that declare they need it.

The two jobs stay separate:

| Piece         | Answers                             | Runs                                 | Example                                   |
| ------------- | ----------------------------------- | ------------------------------------ | ----------------------------------------- |
| **Principal** | "What is true about this identity?" | Async, cached per identity           | U's roles on every project                |
| **Condition** | "May this caller make _this_ call?" | Sync, per call, sees `args`/`target` | May U `read` `project.files.list("p42")`? |

### Registering a principal

```javascript
// Inside the roles module (a function the host calls — e.g. its `initialize` routine)
self.slothlet.permissions.principal.register("roles", {
	key: (ctx) => ctx.user?.id, // how THIS principal identifies the caller (sync)
	resolve: async (userId) => loadRoles(userId), // the facts for that identity (may be async)
	ttl: 30_000 // optional: re-resolve after 30s
});
```

- **`key(ctx)`** maps the per-request context to this principal's identity key. It must be synchronous. A `null`/`undefined` key means "no identity" — rules requiring the principal do not match for that call. Like `resolve`, a module's `key` runs as the module that registered it.
- **`resolve(identityKey)`** returns the facts. It may be async. It runs **as the module that registered it**, so anything it calls through `self` is attributed to that module — not to whichever caller's call triggered the resolve. (A host-registered resolver is invoked directly, in the flow of the call that needed it.)
- **`ttl`** (ms) is optional. Without it, a resolved value stays current until it is invalidated. It is measured on the instance's clock, which is `Date.now` as slothlet loaded unless the host gave the instance a `clock` ([CONFIGURATION.md](CONFIGURATION.md#clock)); a clock that goes backwards, or answers something that is not a finite number, leaves the value stale.

Registering is **host-only by default**: a built-in rule denies modules access to the principal management surface, exactly like `control.**`. The host grants it to the modules that should define principals:

```javascript
// Built-in (registered for every instance):
{ caller: "**", target: "slothlet.permissions.principal.**", effect: "deny" }

// Host grant:
{ caller: "roles.**", target: "slothlet.permissions.principal.**", effect: "allow" }
```

**Name ownership.** The first registrant owns the name. Only that module (or the host) may register it again, unregister it, or invalidate it; another module claiming an owned name throws `PERMISSION_PRINCIPAL_NAME_OWNED`, and a non-owner invalidating or unregistering it throws `PERMISSION_PRINCIPAL_NOT_OWNER`. This stops one module from replacing another's resolver with a permissive one. The host may replace a module's resolver; the module keeps ownership.

### Rules declare the principals they need

```javascript
{
	caller: "client.**",
	target: "project.files.list",
	effect: "allow",
	requires: ["roles"],
	condition: (ctx, { args, target, principals }) => principals.roles.projects[args[0]]?.includes("read") === true
}

{
	caller: "client.**",
	target: "reports.export",
	effect: "allow",
	requires: ["roles", "billing"],
	condition: (ctx, { args, principals }) => principals.billing.plan !== "free" && Boolean(principals.roles.projects[args[0]])
}
```

`requires` is declarative data, so slothlet knows **before** the (synchronous) condition runs which principals must be current. The condition receives them as `principals`, alongside the call's `args` and `target`. A rule with `requires` and no `condition` matches whenever its principals are current.

A rule does **not match** — the call falls through to other rules and then `policy` (fail closed under `deny`) — when any required principal is:

- not registered (never registered, unregistered, or its owning module was removed),
- dormant (its owning module was reloaded and has not registered it again — see [Principal lifecycle](#principal-lifecycle)),
- without an identity for this call (`key` returned `null`/`undefined`, threw, or returned a Promise), or
- not current and the call cannot wait for it (see below).

A `DEBUG_PERMISSION_PRINCIPAL_UNAVAILABLE` diagnostic records which principal was unavailable and why (`unregistered`, `dormant`, `no-identity`, `stale`).

### Resolution — lazy, per principal, sync fast path

Each principal keeps its own cache keyed by its own identity key, with its own epoch.

- When every principal the matching rules require is current for this identity, the call is enforced **synchronously**, exactly as before.
- When one is missing, expired, or from an older epoch, **that call alone** is promoted: slothlet resolves just the stale principals, then enforces the call against the gate inputs it captured before resolving (caller, context, args), then runs it. The promoted call returns a Promise — a synchronous leaf's result is guarded the same way as a call promoted by an async hook, so awaiting it works and value-coercion of the unawaited Promise throws `HOOK_PROMOTED_RESULT_NOT_AWAITED`.
- Concurrent calls needing the same `(principal, identity)` share one resolve.
- A resolver that throws leaves the principal unresolved; the call is denied (not crashed) and `DEBUG_PERMISSION_PRINCIPAL_RESOLVE_FAILED` is emitted.

**Enforcement sites that cannot wait.** `new` construction, read gating, hook gating, and event delivery must be answered synchronously. A rule on such a site whose required principal is not current is a **non-match** (with the `stale` diagnostic). It is honoured once the principal is current — for example after an ordinary call has resolved it for the same identity.

### Worked example

Setup — identity `U` in org `O`, cold cache:

```text
roles module     registers "roles"   key: ctx.user   resolve: → { projects: { "p42": ["read"] } }
billing module   registers "billing" key: ctx.org    resolve: → { plan: "pro" }

rule A  client.** → project.files.list   requires ["roles"]
rule B  client.** → reports.export       requires ["roles", "billing"]
```

Calls, in order, and what each one does:

```text
self.project.files.list("p42")      rule A: roles(U) missing → async: resolve roles(U) only → allowed
                                    (billing(O) is never resolved)

self.reports.export("p42")          rule B: roles(U) current, billing(O) missing → async: resolve billing(O) only → allowed

self.project.files.list("p42")      roles(U) current → synchronous fast path → allowed

self.project.files.list("p99")      roles(U) current → synchronous → condition finds no grant on p99 → default deny

roles module revokes U on p42 →
  principal.invalidate("roles", U)
self.project.files.list("p42")      roles(U) missing → async re-resolve → no longer granted → default deny
```

Different decisions from the same facts need no new mechanism: two rules both `require: ["roles"]` and apply different conditions. A separate principal is only needed when the **facts** differ (database roles vs. identity-provider group membership).

### Read-only views

Conditions receive a frozen `principals` object whose values are **read-only views**: reads pass through (nested plain objects and arrays are viewed too), and any write — assignment, `defineProperty`, `delete`, prototype change — throws `PERMISSION_PRINCIPAL_READ_ONLY`. Only slothlet replaces a principal's value, by resolving it again. Class instances, `Date`, `Map`, and `Set` values inside a principal are handed back as-is.

Principals carry authorization **facts**, not secrets, so any rule may require any registered principal — there is no separate read gate on consuming them.

### Invalidation

```javascript
self.slothlet.permissions.principal.invalidate("roles", userId); // one identity
self.slothlet.permissions.principal.invalidate("roles"); // every identity
```

Only the owner or the host may invalidate. Invalidation keeps working after [`control.seal()`](#control--global-toggles-deny-by-default) — revoking access must not be blocked by a frozen policy. A resolve that is already in flight when its identity (or the whole principal) is invalidated is discarded when it settles, so a revocation that lands mid-resolve is never overwritten by the pre-revocation answer; the call waiting on it is denied.

Principals are independent: invalidating `billing(O)` never discards `roles(U)`.

### Principal lifecycle

| Event                            | Effect on the owner's principals                                                                                                                                                                                                                                                  |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Owner re-registers               | The resolver is replaced and the epoch bumps: every cached value is discarded and re-resolved on next use.                                                                                                                                                                        |
| `api.slothlet.api.remove(owner)` | The principals are removed; the names are free again.                                                                                                                                                                                                                             |
| `api.slothlet.api.reload(owner)` | The principals go **dormant**: the registered resolver is a closure over the pre-reload module, so it stops answering. The module keeps the names; rules requiring them do not match until the module registers again (typically from its `initialize` routine after the reload). |
| Full `api.slothlet.reload()`     | Host registrations replay as recorded. Module registrations are reserved for their owner, dormant, until the reloaded module registers again. Unregistrations replay.                                                                                                             |
| `control.seal()`                 | `register` / `unregister` throw `PERMISSION_SEALED`; `invalidate` keeps working.                                                                                                                                                                                                  |

Principals are registered from code the host calls — an `initialize` [routine](./LIFECYCLE.md#routines) is the natural place — not from a module's top level, where `self` has no active context.

### Trust boundary

Slothlet has no notion of browser vs. server. Trust comes from **where enforcement runs**: a principal resolved in an untrusted runtime (a browser, a live-runtime client) only gears the UI cooperatively and is never authoritative. A principal must never be forwarded across a link between instances (e.g. by slothlet-vine) — the trusted side resolves its own for the identity it verified. As with the rest of the permission system, the guarantee is against modules operating through slothlet's API; actively hostile in-process code can still monkey-patch.

---

## Declaring Permissions

Permissions can be declared in three ways, listed in stacking order (earliest → latest):

### 1. At Instance Config Time

Rules in `config.permissions.rules` are registered first and form the base layer:

```javascript
const api = await slothlet({
	base: "./api",
	permissions: {
		policy: "deny",
		rules: [
			{ caller: "admin.**", target: "**", effect: "allow" },
			{ caller: "**", target: "db.read.**", effect: "allow" }
		]
	}
});
```

### 2. At `api.add` Time (via `permissions` option)

When adding modules at runtime, declare what the new module is allowed or denied from calling:

```javascript
await api.slothlet.api.add("payments", "./payments", {
	permissions: {
		deny: ["slothlet.*", "admin.**"],
		allow: ["db.read", "cache.**"]
	}
});
```

This option takes `deny` and `allow` only. Instance settings such as `policy`, `mode` or `search` belong to the host's `slothlet()` config, and an `api.add` that passes one is refused with `INVALID_CONFIG_UNKNOWN_KEY`.

### 3. Programmatically via `api.slothlet.permissions`

Add or remove rules at runtime:

```javascript
const ruleId = api.slothlet.permissions.rules.add({
	caller: "untrusted.**",
	target: "**",
	effect: "deny"
});

// Later, remove it
api.slothlet.permissions.rules.remove(ruleId);
```

Module code can call the same `rules.add` / `rules.remove`, and pass `permissions` to an `api.add` it makes, but by default only for **its own subtree**: the rule's target pattern (a target of any access level, or a hook target, alike) must have a non-empty literal prefix — its segments before the first glob segment — inside the subtree the module owns, and must not name the framework's namespace, root functions, or internal keys. `victim.**` and `victim.store.*` are fine for the module mounted at `victim`; `**`, `*.x`, `other.**`, and `slothlet.**` are refused with `PERMISSION_RULE_INVALID`, and so is removing such a rule. A rule module code adds is that module's rule, at the module layer, so a host rule outranks it at equal specificity.

That default is the built-in rule `{ caller: "**", target: "slothlet.permissions.rules.add", effect: "deny" }`. It decides only what module code may register beyond its own subtree; calling `rules.add` for the module's own subtree is not gated by it. An explicit allow on that target for a module — the host's, or the module's own manifest's — lifts it, and the module then manages rules for any target, as the host does (`policy: "allow"` alone lifts nothing):

```javascript
const api = await slothlet({
	base: "./api",
	permissions: { rules: [{ caller: "mgr.**", target: "slothlet.permissions.rules.add", effect: "allow" }] }
});
```

#### Rules are stored by value

`rules.add(rule)`, the config's `permissions.rules`, a manifest's rules, and the `permissions` option of an `api.add` each store their own copy of the rule, its `condition` included (copied deeply into frozen data: its plain objects and arrays are copied, and a value of any other kind — a `Map`, a `Date`, a class instance — is kept as the same value, since a condition compares such a value to the context's by identity). Editing the object afterwards does not change the installed rule, and a reload replays the copy. To change a rule, remove it and add the new one. A function condition is kept as the same function, and it is still evaluated on every check, against that call's context. When module code registered the rule (through `rules.add`, a manifest it mounted, or the `permissions` option of an `api.add` it made), the function runs as that module, whichever caller's call is being checked: what it reads, calls, or writes through `self` is judged with that module's standing, never the caller's. A rule whose fields are accessors, or whose condition holds a `Proxy`, is refused.

```javascript
const rule = { caller: "reports.**", target: "billing.**", effect: "deny" };
const id = api.slothlet.permissions.rules.add(rule);
rule.effect = "allow"; // no effect: the installed rule still denies
api.slothlet.permissions.rules.remove(id);
api.slothlet.permissions.rules.add({ ...rule }); // now it allows
```

Module code removes only the rules its own module owns. A module allowed to manage rules beyond its subtree also removes other modules' rules, but never a host rule (config or runtime) or a built-in one; to override one, it adds a rule of its own, which normal precedence weighs. A module keeps its rules — call, write, and event rules alike: its manifest's, its code's, and those registered with its `api.add` — and its principals, event listeners, and moduleID until its last live mount is gone: removed by its moduleID, or its mount path removed (removing a path removes everything under it, so a mount inside it is gone). Then they all go, do not come back on a reload, and the moduleID is free again. A moduleID the host mounted at several paths keeps all of it while one mount remains; removing one mount removes only that mount's paths. Removing a module by its moduleID removes the paths it owns: a container of it that still holds another module's paths stays for them, an emptied one goes, and a module mounted below it stays mounted with its rules. The host's own rules naming a module's paths stay. A module's right to remove a mount it added goes when that module is removed, so a module that later takes the freed moduleID inherits nothing. The removed module's own code stays without standing too: a function it kept or handed out (one pinned with `pin` included) owns nothing once its module is gone, no rule grants it a write (while the permission system is on, a write it makes through a node it kept is refused with `LOOSE_SET_NOT_OWNED`, and a plain `self.x = …` it makes outside any call with `CONTEXT_NOT_ACTIVE_SELF`, as code of no module does), and while the permission system is on every call it makes is refused (`PERMISSION_DENIED`), since the rules naming its old path may now be another module's. The function conditions of rules it registered stop matching. All of this holds even after another module is mounted under the freed moduleID, at any path, its old one included.

A module owns the paths under its mount point that no other module's deeper mount covers: a module mounted at `outer` does not write into a module mounted at `outer.inner`, and does not register a rule whose target's literal prefix lies in it (`outer.inner.**`). Modules mounted at the same point share that point's subtree, not each other's other mounts. Sharing the subtree is ownership only: a module replaces, redefines, or deletes another module's member there only where it would be allowed to call or read that member (see [Write Permissions](#write-permissions)), so under `policy: "deny"` with the owner grant, a module mounted beside another adds members of its own there but cannot take over the other's. The base module keeps the whole tree. A rule a module registers for its subtree matches its pattern as written, so `outer.**` covers everything mounted under `outer`, other modules mounted below it included, as a host rule would.

`api.add`, `api.remove`, and `api.modules.add` / `api.modules.remove` from module code are writes: mounting at a path writes there, replacing an existing subtree (`collision.force`, or the `replace` / `merge-replace` collision modes) writes at every path it replaces, and removing a module, a path, or a module's share of a path deletes there. A removal reaches every path it would delete — every mount and path of a module removed by its moduleID, every registered path under a removed path — and is checked whole before anything changes: if one path is refused, nothing is removed. `api.modules.remove` checks every mount matching the name (and version) before removing any. A refused `api.add` leaves nothing behind: what it registered, what loading lazy content for its checks registered included, is reverted.

A module may store a reference to another module's node under its own path (`self.reports.ref = self.cache.store`); reads and calls through it work as through the node itself. The node stays its owner's: every write `api.add`, `api.remove`, `api.reload`, and the metadata and versioning setters make is judged by the real path and owner of each node it walks, not by the path the node was reached at. So an `api.add` at or below `reports.ref` writes into `cache.store` and, while the permission system is on, needs the write there (`LOOSE_SET_NOT_OWNED` otherwise), and nothing is removed through such a reference. `api.remove("reports.ref")` removes only the reference, the member of the module's own node holding it, and leaves `cache.store` whole; so does removing a module or path that holds one, from module or host code. A reference to a node of the module's own is that node, and writes through it as such. A stored version dispatcher stands for the versioned node it routes to, and is judged by that node's path and owner. A path that runs through an accessor (a getter defined on a node, or on an object stored there) or through a Proxy a module stored is refused to module code without running the getter or trap, since what it answers is not known until it runs; the host's own adds through a getter still place where it points. While the permission system is on, each needs the module to own the path, a `:write` allow naming it, or to be inside a mount the module itself performed, and is refused as any other write is (`LOOSE_SET_NOT_OWNED`, or `PERMISSION_DENIED` from a write rule), the framework's own write rules included. An `api.add` from module code also writes at every path its content creates or merges into below the mount, whatever the collision mode, so content cannot land in a module mounted below it or past a write deny there; in lazy mode the content is loaded for that check. A path is checked as it is mounted (trimmed). The framework's setters are writes too when module code calls them: `metadata.set` / `remove` / `setFor` / `removeFor` / `setForVersion`, `versioning.default` / `setVersionMetadata`, and `api.reload` (at every path it rebuilds). A versioned `api.add` writes at both the version-tagged mount path (`<versionTag>.<apiPath>`) and the path where its version dispatcher sits, and module code needs both. A module mounting below its own path hands that path to the module it mounts, and its code may always remove that mount, or part of it, without a grant; the mounted module may remove itself. A mount the host made below a module's path is not that module's to remove without a grant. Host code mounts and removes anywhere, as before. Module code mounts with its own moduleID or one not in use; a moduleID of another mounted module is refused (`MODULE_ID_IN_USE`). The host may re-use a moduleID.

A manifest's rules apply as declared only when the host mounts its module. When module code mounts one (`api.modules.add`), the manifest's rules, event rules included, are that module's rules and placed like its `rules.add`'s: a rule beyond its subtree refuses the whole mount with `PERMISSION_RULE_INVALID`. A manifest the host mounts is not restricted this way: its rules apply at mount, at the `manifest` layer, whatever they target. Mounting a module is the consumer's choice to accept them.

---

## Evaluation Order

When a call or a read of `targetPath` by `callerPath` is checked, the `PermissionManager` (with the rules whose [access level](#access-levels) covers that operation; a write is decided by the write rules and then held to the read):

1. **Self-call bypass**: If the caller and target share the same source file, return `allow` immediately. No rules are evaluated.
2. **Cache check**: If the caller→target pair has been evaluated before, return the cached result.
3. **Collect matching rules**: Find all rules where the caller pattern matches `callerPath` AND the target pattern matches `targetPath`.
4. **Sort by specificity** (most specific first):
   - Exact match (no glob characters) = 3 points
   - Single-segment glob (`*`, `?`, `{a,b}`) = 2 points
   - Multi-segment glob (`**`) = 1 point
   - Combined score = caller specificity + target specificity (range: 2–6)
   - Among rules with the same score, the one naming more **literal segments** (segments with no glob character, caller and target counted together) is more specific: `db.write.**` over `db.**` over `**`. A hook rule (`pattern:type`) also gets one extra point for a specific hook type over `hook`, before literal segments are compared.
5. **Tiebreak**: Among rules that are equally specific, the higher precedence **layer** wins — `runtime` > `instance` (config) > module rules (a module's own `slothlet.module.json` rules, and the rules its code adds) > `builtin` (framework defaults) — and only within a single layer does the **last-registered** rule win. So a composing host's config or runtime rule overrides a module's manifest rule of equal specificity, which overrides a framework built-in. A narrower rule wins over a broader one of a higher layer.
6. **No match → default policy**: If no rules match, fall back to `config.permissions.policy`.
7. **Owner grant** (only with `owner: true`): if the default policy just denied, and the caller leaf and the target are currently owned by the same module, allow instead — a path the registry never recorded takes the owner of its nearest recorded ancestor, the climb stopping at the first recorded one. An explicit rule — allow or deny — that matched in steps 3–5 has already decided, so it is never overridden. For a **member a module is about to create**, the grant reaches only the places the caller's module owns (its own nodes, a mount point it shares, and, for the root module, the api root), where the default policy alone already lets it create; on another module's node, and at the api root from any other module, the default policy refuses it (#1552). See [Owner Grant](#owner-grant).

[Module-private members](#module-private-exports) resolve before step 2 and are not affected by the owner grant.

### Specificity Examples

```javascript
// Score 6: exact caller + exact target
{ caller: "payments.charge.process", target: "db.write.insert", effect: "allow" }

// Score 4: exact caller + multi-glob target
{ caller: "payments.charge.process", target: "db.**", effect: "deny" }

// Score 2: multi-glob caller + multi-glob target
{ caller: "**", target: "**", effect: "deny" }
```

If a deny rule at score 4 and an allow rule at score 6 both match, the allow rule wins because it is more specific.

Rules of the same score are told apart by their literal segments, so the order they were added in does not matter:

```javascript
rules.add({ caller: "**", target: "db.**", effect: "allow" });
rules.add({ caller: "**", target: "db.write.**", effect: "deny" });
// db.write.insert is denied and db.read.query is allowed; the same in the other order
```

Rules of every [access level](#access-levels) (`pattern:<level>`), hook (`pattern:type`) and [event](#event-rules) rules all compare the same way; for each operation only the rules whose level covers it take part. Order and layer decide only between rules that are equally specific.

---

## Module-Private Exports

An export whose name starts with `_` or `__` is **private to its module**. By default the module is the **module ID that owns the member's path**, the same ownership `api.slothlet.api.remove()` / `reload()` and the [owner grant](#owner-grant) read: every leaf of the initial load belongs to the base module, and every leaf an `api.add()` composes belongs to that call's moduleID, given or generated. With permissions enabled:

- **Same module — allowed.** Every leaf the owning module owns reaches the member through `self`, in whatever folder its file sits, so the module's files never have to import each other directly.
- **Other modules — denied.** The refusal behaves like every other denial: a direct read throws `PERMISSION_DENIED`, the key is redacted from enumeration and serialization, and `permission:denied` is emitted — never a silent vanishing.
- **The host — denied by default.** `permissions.private.host: "allow"` restores the trusted-root carve-out for private members:

```javascript
const api = await slothlet({
	base: "./api",
	permissions: {
		policy: "allow",
		private: { host: "allow" } // default: "deny"
	}
});
```

`permissions.private.scope` picks what a member is private to. `"module"` is the default described above. `"folder"` makes it private to the folder of files that exports it, the rule in 3.x: the other files of that folder read it, and a subfolder is a module of its own. The folder is compared by the two files' paths (a URL's folder in a browser), never by its name: two modules that each have a `billing` folder are two folders.

```text
api/billing/internals.mjs   export const __rate = 0.2
api/billing/quote.mjs       reads self.billing.internals.__rate
api/billing/deep/audit.mjs  reads self.billing.internals.__rate
api/reporting/peek.mjs      reads self.billing.internals.__rate
```

```javascript
// default, private.scope: "module" — all four files belong to the base module
await api.billing.quote.total(); // reads 0.2
await api.billing.deep.audit.check(); // reads 0.2
await api.reporting.peek.rate(); // reads 0.2

// private: { scope: "folder" }
await api.billing.quote.total(); // reads 0.2 (same folder)
await api.billing.deep.audit.check(); // PERMISSION_DENIED (a subfolder)
await api.reporting.peek.rate(); // PERMISSION_DENIED (another folder)
```

Under either scope:

- A module added with `api.slothlet.api.add("ext", "./ext", { id: "ext" })` and the base module do not read each other's private members. An add without an `id` is a module of its own under the generated one.
- A module whose folder has the same name as another module's (`./ext/billing` beside the base's `./api/billing`) does not read that module's private members, nor they its.
- A later add that takes over a member's path (`collision.force`) owns the member there: its own files read it, the base module's do not.
- A module mounted at two paths keeps reading its members at one after the other is removed, and a reload changes no answer.
- An in-memory leaf added as an object (`api.slothlet.api.add("obj", { _secret: 1, read() { … } }, { id: "obj" })`) is a module of its own at its path. Under `"module"` its function reads its own `_secret`. No other module reads it under either scope.

The guarantee is **absolute**: no user rule can grant a foreign module access to a private member, because privacy resolves before rule evaluation (the api path is a lossy projection of the module tree — no glob can encode "same module"). Sharing a private member means renaming it public; that is the contract, not a limitation.

The guarantee covers a node that has not loaded yet too. In lazy mode, deleting or replacing another module's unloaded node is refused until it has loaded, because whether a private member of that module sits beneath it is the file's to answer — the refusal says so itself, with the path to load:

```javascript
// ext/box holds __s, exported by ext/box/p.mjs; nothing has loaded yet.
await api.ext.box.p; // the leaf the refusal names — with ext.box.q beside it, both, in one go
delete self.ext.box; // PERMISSION_DENIED: the takeover reaches ext.box.p.__s
```

One refusal names every path to await, in one go — after awaiting exactly those the same line answers as eager does: allowed when nothing private sits beneath, refused when one does. A deep path loads the folders above it on the way, so the refusal names the leaves, and a loaded path is never named. Under the [folder scope](#module-private-exports) a folder node is judged by the folder itself, not its parent: a takeover of an unloaded folder waits for the load when its tree holds a file of another folder — that file may hold a private member of that folder, which the takeover would take over unseen — and answers as eager does once the files the refusal names have loaded; a tree that lists no file anywhere, or only files of the caller's own folder, leaves nothing for the load to settle. A module's own unloaded nodes are unchanged unless a rule, a deny policy or the folder scope could refuse something beneath them: its own private members are its to write, and the owner grant covers the takeover as it covers the read. A freeze is held the same way when it reaches the node itself: freezing another module's unloaded node is refused until it has loaded, then answers as eager does (the stand-in's own ask lands on the view that hands the members out, #625 — the node's own traps answer the takeover). A write to a private member's own path is refused in every state, before the load included, as any read of one is.

Privacy attaches to the **member name**, not the route: `mod.__rate` is private at any depth, while an underscore-prefixed _intermediate_ segment is just a public mount (`.`/`__`-prefixed files and folders are already excluded from the scan as [hidden entries](MODULE-STRUCTURE.md#hidden-entries)). Framework-reserved names (`___materialize`, `____impl`, …) never reach enforcement at all — a module file or export by those names is refused at load (`MODULE_RESERVED_FILE` / `MODULE_RESERVED_EXPORT`). What a node reports about itself is not a private member either: a module reading `self.d.fn.__type` is answered as a read of `d.fn` is decided, in eager and lazy mode alike, so a rule (or a default deny) that refuses the reader `d.fn` refuses its `__type` too.

Without a `permissions` block the system is disabled and underscore-prefixed exports remain fully public, as before.

Either way a private member is a member of the api: its leaf is composed in eager and lazy mode alike, and generated types include it. Privacy is an access rule checked when the member is read or called, not something that removes the member.

## Self-Call Bypass

Calls within the same source file **always** bypass the permission system. Identity is determined by comparing the caller's `filePath` to the target's `filePath` (physical file location, not API path).

This is critical because multiple API paths can originate from the same file, and a module calling its own co-located functions should never be blocked by permission rules.

```javascript
// self-caller.mjs exports both callSelf and helper
// callSelf() → self.callers.selfCaller.helper() → ALWAYS ALLOWED (same file)
export const callSelf = () => self.callers.selfCaller.helper();
export const helper = () => ({ ok: true });
```

The same holds for a hook. A module registering a hook on the exact path of a leaf in its own file is allowed, ahead of every rule, at registration and every time the hook fires, and the registration emits `permission:self-bypass`:

```javascript
// self-caller.mjs
export const watch = () => self.slothlet.hook.on("callers.selfCaller.helper:before", () => {}); // ALWAYS ALLOWED (same file)
export const watchAll = () => self.slothlet.hook.on("callers.selfCaller.*:before", () => {}); // rules decide each path
```

Only a hook on one exact path takes the bypass; a pattern hook (`*`, `**`, `?`, `{a,b}`, `!`) goes through the rules for every concrete path it matches, its own file included. The target file is the one slothlet recorded for the leaf currently at the path: a leaf removed and re-added there from another file no longer counts, and a path with no record has no bypass. The `slothlet.*` surface is never reached this way, and a [module-private](#module-private-exports) member is hooked through it only by the module that owns it. A hook registered under another module's call is also checked as that call, which takes the bypass only when the leaf is in its own file.

---

## Owner Grant

A module is rarely one directory. An extension added with a single `api.slothlet.api.add(path, folder, { id })` typically spreads its files over subdirectories — and each subdirectory is its own permission module. The [self-call bypass](#self-call-bypass) covers only the same file, and [private members](#module-private-exports) are a separate matter, so under `policy: "deny"` every call a module makes between its own directories is denied:

```text
launcher/                          added as moduleID "launcher-ext" at "launcher"
├── main.mjs         → launcher.main.activate()   calls self.launcher.session.store.create()
└── session/
    └── store.mjs    → launcher.session.store.create()
```

```javascript
// policy: "deny", no owner grant
api.launcher.main.activate();
// PERMISSION_DENIED: caller 'launcher.main.activate' is not permitted to access 'launcher.session.store.create'
```

Writing rules for this means one allow per module, keyed by api path — which is exactly what a composing host cannot know in advance. `permissions.owner: true` grants it instead:

```javascript
const api = await slothlet({
	base: "./api",
	permissions: { policy: "deny", owner: true }
});
await api.slothlet.api.add("launcher", "./extensions/launcher", { id: "launcher-ext" });

api.launcher.main.activate(); // "created" — both leaves are owned by "launcher-ext"
```

<<<<<<< HEAD
**Who owns what.** Ownership is the one slothlet already tracks for `api.slothlet.api.remove()` / `reload()`: every leaf of the initial load is owned by the base module, and every leaf an `api.add()` composes is owned by that call's `moduleID`. A member module code creates at runtime (a new key, assigned or defined on a node or at the top of `self`) is owned by the module that created it, with what an object it creates holds, wherever it lands: on a node of its own, or on another module's node through a write rule granting it or with the permission system off. A function a module puts on the api root through the api the host handed it, and a definition an added module makes on `self` record no owner; the node the placement builds carries the module's identity all the same, so what the host runs of them later runs as that module (#2281). A key added inside a value another module holds (an element pushed onto its array, a key added to its data object) is not a member of a node: it changes that value and stays part of it, so the module holding the value sets and deletes it as before. Modules mounted at the same point share what is under it, a member one of them creates there included. Under `policy: "deny"` the creation itself is refused where the creating module does not own the place the member lands, another module's node or, for any module but the root module, the api root, unless a rule allows the caller that path (#1552); see [Write Permissions](#write-permissions). A member the host writes at the api root is the root module's. Removing the creating module removes the member, wherever it was created; a scoped removal of its path removes just that member; deleting it leaves it no one's; and a reload, full or scoped, keeps the member and its owner, as it keeps every runtime write. The node's module cannot replace or delete what another module created on it without a rule that lets it (see [Write Permissions](#write-permissions)). Replacing a member another module owns transfers nothing. A caller leaf owned by module M may access a target — call it or [read it](#read-level-gating) — when M is the target path's **current** owner, regardless of directory or api path. A path the registry never recorded takes the owner of its nearest recorded ancestor, the climb stopping at the first recorded one: registration does not read a getter, so an accessor's path — its own, or one inherited through a prototype chain — is recorded nowhere, and the nearest recorded one above it is what owns it; an accessor module code creates at runtime is the exception, recorded as its creator's like any member it creates; reading or writing it is still checked as a call of the node that holds it, as this section says above for every accessor. A path with no recorded owner above it at all grants nothing; under `mode: "lazy"` a leaf's ownership is recorded when it materializes, which a real call or read always does first, so only a silent query such as `global.check.access` about a not-yet-materialized leaf answers `false`. An object the host assigns onto a namespace that two `api.add` calls share falls under the owner rights of only one of them, the first sharer.

||||||| parent of 029105097 (fix(ownership): keep what a replacing module holds on a created node, and only what the tree holds)
**Who owns what.** Ownership is the one slothlet already tracks for `api.slothlet.api.remove()` / `reload()`: every leaf of the initial load is owned by the base module, and every leaf an `api.add()` composes is owned by that call's `moduleID`. A member module code creates at runtime (a new key, assigned or defined on a node or at the top of `self`) is owned by the module that created it, with what an object it creates holds, wherever it lands: on a node of its own, or on another module's node through a write rule granting it or with the permission system off. A key added inside a value another module holds (an element pushed onto its array, a key added to its data object) is not a member of a node: it changes that value and stays part of it, so the module holding the value sets and deletes it as before. Modules mounted at the same point share what is under it, a member one of them creates there included. Under `policy: "deny"` the creation itself is refused where the creating module does not own the place the member lands, another module's node or, for any module but the root module, the api root, unless a rule allows the caller that path (#1552); see [Write Permissions](#write-permissions). A member the host writes at the api root is the root module's. Removing the creating module removes the member, wherever it was created; a scoped removal of its path removes just that member; deleting it leaves it no one's; and a reload, full or scoped, keeps the member and its owner, as it keeps every runtime write. The node's module cannot replace or delete what another module created on it without a rule that lets it (see [Write Permissions](#write-permissions)). Replacing a member another module owns transfers nothing. A caller leaf owned by module M may access a target — call it or [read it](#read-level-gating) — when M is the target path's **current** owner, regardless of directory or api path. A path the registry never recorded takes the owner of its nearest recorded ancestor, the climb stopping at the first recorded one: registration does not read a getter, so an accessor's path — its own, or one inherited through a prototype chain — is recorded nowhere, and the nearest recorded one above it is what owns it; an accessor module code creates at runtime is the exception, recorded as its creator's like any member it creates; reading or writing it is still checked as a call of the node that holds it, as this section says above for every accessor. A path with no recorded owner above it at all grants nothing; under `mode: "lazy"` a leaf's ownership is recorded when it materializes, which a real call or read always does first, so only a silent query such as `global.check.access` about a not-yet-materialized leaf answers `false`. An object the host assigns onto a namespace that two `api.add` calls share falls under the owner rights of only one of them, the first sharer.
=======
**Who owns what.** Ownership is the one slothlet already tracks for `api.slothlet.api.remove()` / `reload()`: every leaf of the initial load is owned by the base module, and every leaf an `api.add()` composes is owned by that call's `moduleID`. A member module code creates at runtime (a new key, assigned or defined on a node or at the top of `self`) is owned by the module that created it, with what an object it creates holds, wherever it lands: on a node of its own, or on another module's node (a function that is a leaf of that node's included) through a write rule granting it or with the permission system off. A key added inside a value another module holds (an element pushed onto its array, a key added to its data object) is not a member of a node: it changes that value and stays part of it, so the module holding the value sets and deletes it as before. Modules mounted at the same point share what is under it, a member one of them creates there included. Under `policy: "deny"` the creation itself is refused where the creating module does not own the place the member lands, another module's node or, for any module but the root module, the api root, unless a rule allows the caller that path (#1552); see [Write Permissions](#write-permissions). A member the host writes at the api root is the root module's. Removing the creating module removes the member, wherever it was created; a scoped removal of its path removes just that member; deleting it leaves it no one's; and a reload, full or scoped, keeps the member and its owner, as it keeps every runtime write. The node's module cannot replace or delete what another module created on it without a rule that lets it (see [Write Permissions](#write-permissions)). Replacing a member another module owns transfers nothing. A caller leaf owned by module M may access a target — call it or [read it](#read-level-gating) — when M is the target path's **current** owner, regardless of directory or api path. A path the registry never recorded takes the owner of its nearest recorded ancestor, the climb stopping at the first recorded one: registration does not read a getter, so an accessor's path — its own, or one inherited through a prototype chain — is recorded nowhere, and the nearest recorded one above it is what owns it; an accessor module code creates at runtime is the exception, recorded as its creator's like any member it creates; reading or writing it is still checked as a call of the node that holds it, as this section says above for every accessor. A path with no recorded owner above it at all grants nothing; under `mode: "lazy"` a leaf's ownership is recorded when it materializes, which a real call or read always does first, so only a silent query such as `global.check.access` about a not-yet-materialized leaf answers `false`. An object the host assigns onto a namespace that two `api.add` calls share falls under the owner rights of only one of them, the first sharer.
>>>>>>> 029105097 (fix(ownership): keep what a replacing module holds on a created node, and only what the tree holds)

The same climb is what puts a plain object the **host assigns under a module's node** inside the module's owner rights (an object member of the module's data, as [Read-Level Gating](#read-level-gating) describes the read side): the object's own path has no recorded owner, so on base the module was refused writes into it; with the grant it is the holding module's by its nearest recorded ancestor, and the module writes it and what it holds as its own.

**Matched by owner, not by path.** A second module mounted into the same namespace owns its own leaves, not the first module's, so it gets nothing:

```javascript
await api.slothlet.api.add("launcher", "./extensions/tools", { id: "tools" });
// tools/intruder.mjs → launcher.intruder.poke() calls self.launcher.session.store.create()
api.launcher.intruder.poke(); // PERMISSION_DENIED — shared path, different owner
```

The same answer holds for writes. Modules mounted at one point share its subtree for ownership, but a module may replace, redefine, or delete a member only where it would be allowed to read it ([Write Permissions](#write-permissions)), so the intruder cannot take over what the rules keep from it:

```javascript
// tools/intruder.mjs
self.launcher.session.store.create(); // PERMISSION_DENIED — not its own
self.launcher.session.store.create = () => "mine"; // PERMISSION_DENIED — no write without the read
self.launcher.intruder.cache = new Map(); // allowed — its own member, new
```

**Precedence.** The grant is an implicit allow that stands in for the default policy only:

- An explicit **deny** rule still wins — the grant applies only when no rule matched (or every matching rule's condition failed) and `policy` denied.
- Under `policy: "allow"` it changes nothing.
- It does not decide [module-private members](#module-private-exports): those are settled before it, by `permissions.private.scope` (the owning module by default, so the module's own leaves already read them; per directory under `"folder"`).
- It never covers the framework's reserved roots (`slothlet.*`, `shutdown`, `destroy`), even though the composed tree registers them to the base module.

```javascript
permissions: {
	policy: "deny",
	owner: true,
	rules: [{ caller: "launcher.**", target: "launcher.session.store.destroy", effect: "deny" }]
}
// launcher.main.activate() → store.create()   allowed (owner grant)
// launcher.main.teardown() → store.destroy()  denied  (explicit rule)
```

**Base-loaded modules.** Everything the initial load composes shares the base module's ownership, so with `owner: true` the base tree's modules may all reach each other. Keep `owner` off (and write rules) when the base tree itself needs internal boundaries, or add the modules that need isolating with their own `moduleID`s.

**Ownership changes follow automatically.** Ownership is read live at every check and the grant is never stored in the [resolved cache](#cache-behavior), so a runtime `api.add`, `api.slothlet.api.remove()`, and scoped or full `reload()` keep it correct with no host bookkeeping.

With `audit: "verbose"`, a granted access emits `permission:owner-allow` (see [Audit Events](#audit-events)).

---

## Read-Level Gating

Permission enforcement covers **function calls** _and_ **property reads**. Every inter-module call (`self.payments.charge.process(100)`) is checked, and so is reading a terminal data value off a module path (`self.db.secrets.token`) — a call against the rules whose [access level](#access-levels) covers calls, a read against those that cover reads. A rule with no suffix covers both. Without read gating, a module exporting a `Buffer`, `TypedArray`, `Date`, primitive, etc. would be readable by any other module regardless of deny rules, because the check otherwise happens only at _invocation_ and a data value has no invocation step.

Read gating is **on by default** whenever a `permissions` block is configured. A read of `self.db.secrets.token` from another module is checked exactly like a call — the target path is the **leaf segment** (`db.secrets.token`), and a denied read throws `PERMISSION_DENIED`:

```javascript
const api = await slothlet({
	base: "./api",
	permissions: {
		policy: "deny",
		rules: [{ caller: "trusted.**", target: "db.secrets.token", effect: "allow" }]
	}
});
```

The members of the api root are checked the same way when a module reads them, whether or not they are listed: a member the host defined on the root as non-enumerable, or one that holds an accessor or a symbol key, is refused to a reader no rule allows. A rule names a symbol member by its description, as `target: "Symbol(desc)"`. A member under one of the framework's protocol symbols (a well-known `Symbol.*` or `nodejs.util.inspect.custom`) is read unchecked, as plain JavaScript reads it.

A description of a root accessor answers for the module that asks ([#1921](https://github.com/CLDMV/slothlet/issues/1921), [#1793](https://github.com/CLDMV/slothlet/issues/1793)):

- Its `get` decides by the read. A module refused the read is handed a stand-in that refuses the call with the read's own code, and one allowed it is handed the getter itself.
- Its `set` decides by the write the assignment to the member runs. A module refused the write is described with no `set`, and one allowed it is handed a stand-in that runs the write check again on every call, so a rule or mode change takes the write back.
- Where the root holds the accessor non-configurable (fixed while the system was off, fixed by naming `configurable: false` alone, or on a sealed or frozen root), the description cannot drop the `set`, so it is a stand-in that refuses at its call. A write-only deny refuses the write, not the read or the listing: `Object.keys`, a spread and `Object.getOwnPropertyDescriptors` list and describe the member, and `Reflect.ownKeys` answers. On a sealed or frozen root both halves are stand-ins, for every module.

Describing decides silently: a description of a root accessor emits no `permission:denied` event, and calling a refused half emits one. What reads the member or withholds its key announces that refusal as any other: listing an open root to a module refused the read, and a spread or `util.inspect` of any root, which read what they list.

Which module-held objects this covers:

- `self`, in a run as outside one: covered.
- The `api` that `self.slothlet.diag.api()` hands a module (and the `api` a hook the module registered is handed): covered: it lists, describes and reads a root accessor as `self` does.
- The host's own `api` object, handed to a module by the host (as a call argument, say): **not** covered where the root holds the accessor non-configurable. The engine requires that object to report the accessor exactly as it is held, so the module is described the host's own `get` and `set` and can run them ([#2433](https://github.com/CLDMV/slothlet/issues/2433)). A configurable accessor is described through it by the rules above.

While the permission system is on, a definition by the host or by module code that names a `get` or a `set` and fixes a root accessor non-configurable is refused with a `TypeError` (named `SlothletTypeError`, coded `PERMISSION_MEMBER_FIXED_ACCESSOR`), through `Object.defineProperty`, `Object.defineProperties` and `Reflect.defineProperty`, as fixing an object in one step above is. On an open root, module code naming `configurable: false` through `self` gets the engine's own `TypeError` instead ([#1770](https://github.com/CLDMV/slothlet/issues/1770)). An omitted `configurable` counts as `false` on a member that does not exist yet, so pass `configurable: true`. `configurable: false` named alone on an existing accessor, a seal, a freeze, and a redefinition of a member already held non-configurable are taken as the language takes them.

On a sealed or frozen root, whatever the permission mode, `self` holds the stand-ins its descriptions hand out, so module code redefines an accessor by the description it reads: `Object.defineProperty(self, "acc", Object.getOwnPropertyDescriptor(self, "acc"))` is taken, and a definition naming the original functions again throws a `TypeError`, also in the module that defined them.

An accessor a node holds as a member of its own — `shop.total` on a module node — is described the same way ([#1470](https://github.com/CLDMV/slothlet/issues/1470)):

- The description is given. Its `get` holds what the member's getter answered to the member's read rule, decided twice: for whoever runs the half, as a read of the member through the node is, and for the module that took the description while it still stands, and the calls that module's code ran inside when it took it — each must be allowed. A half a refused module takes refuses the module itself, the host and an allowed module alike; a half an allowed module keeps refuses a reader the rules refuse.
- Its `set` decides the same way by the write: the write check runs for whoever runs the half and for the module that took it while it stands, and the calls its code ran inside, before the member's code runs.
- A copy the host or a module puts on a module's own Proxy asks only the module that took the description, for reads and writes alike, and nobody when the host took it or that module is gone: a reader the member's rules refuse is answered through the Proxy. A copy a refused module took refuses everyone.
- Where the node holds the accessor non-configurable (a sealed or frozen node), the description cannot re-half the member: it names the halves the node holds, and a half runs as the reader calling it is. A node closed with `preventExtensions` only keeps its members configurable, and the shell's half it hands out is one with no taker, which decides for whoever runs it — the same as a sealed or frozen node's half: the half is decided for whoever runs it, not for who took it, and the closing a run makes or answers is no exception.
- A description taken before the node was closed — `preventExtensions` alone included — and given back after holds the half the node held then, not the shell's: the engine's own `TypeError` for the definition stands, and no refusal of slothlet's replaces it.
- The member stays out of the listings that read no value and out of the plural `Object.getOwnPropertyDescriptors`, as a denied data member does.

As at the root, describing decides silently, and calling a refused half emits one `permission:denied` event.

To gate **calls only** and leave data-value reads unchecked, opt out with `gating.read: false`:

```javascript
permissions: { policy: "deny", gating: { read: false }, rules: [ /* … */ ] }
```

**What is gated:** terminal data values — primitives (`string`/`number`/`boolean`/`bigint`/`symbol`), `null`, and built-in objects (`Buffer`, every `TypedArray` view, `ArrayBuffer`, `DataView`, `Map`, `Set`, `WeakMap`, `WeakSet`, `Date`, `RegExp`, `Promise`, `Error`).

A file whose default export is one of these built-ins (`export default new Map()`, `export default new RangeError(…)`) is an api node standing for that value at its path. A rule denying a read of that path refuses every member read through the node — an error's `name`, `message`, `stack` and `cause`, a map's `size` and its methods — as a read of the same value exported by name is refused. The node fronts the value as data, so its methods are the value's and no api paths of their own: a rule on `cache.entries.get` decides nothing, for the host or for a module, and a rule on the node's path (or `path.**`) covers every member alike. A plain object a file exports by default is a namespace: a rule on its path alone leaves its members readable, each gated at its own path.

An object member of a module's data (a plain object or array a file exports by name, or one held inside such a value or inside a file's default export, and a plain object or array assigned or defined on a node after the api was built, on a folder or a file's namespace as on a function, with what it holds) is hidden by a deny on its exact path. The rule covers the member and everything it holds, as a rule on `path.**` would, so a reader the rule names cannot read what the member holds, and the member is left out of `Object.keys()`, a spread, `JSON.stringify`, `structuredClone`, `v8.serialize` and `postMessage`, as a primitive member it may not read is. The member is left out whatever kind of value it is — a `Map`, a `Set`, a `WeakMap`, a `WeakSet`, a `Date`, a `RegExp` or a typed array as much as a plain object or array — and at any depth, a denied member inside a readable one hiding the same way. `Object.keys`, `for…in`, a spread and `Reflect.ownKeys` of an open plain object or of a namespace leave out the data the reader may not read there, a container whose children are denied listing only the others. A denied plain object or class instance, listed itself, answers empty (`Object.keys` of it gives `[]`, `JSON.stringify` of it gives `"{}"`). Listing or serializing a denied array, `Map`, `Set`, `WeakMap`, `WeakSet`, `Date`, `RegExp` or typed array is refused (`PERMISSION_DENIED`), as reading it is (`Reflect.ownKeys` of a denied array still answers `["length"]`). Some other listings are refused too: of a frozen object or node holding a value the reader may not read, and `JSON.stringify` of an array holding an element it may not read, or of the file namespace that holds the array (see [Frozen and sealed api nodes](#frozen-and-sealed-api-nodes)), and of a closed prototype holding a private primitive (see the handle table and the paragraphs under it). A function member and a file or folder namespace keep listing by name whatever the rules say. A deny on the exact path of a namespace leaves what is beneath it readable and listed; under a deny on `path.**` the namespace lists none of its data, only its functions and nested namespaces by name. A more specific allow beneath the member still lets what it names through: the member is then listed, holding only that. Writes follow the same coverage: a module the rule names cannot assign, define, or delete anything beneath the member, or create a new member in it, by any route (see [Write Permissions](#write-permissions)), since writing is never easier than reading. A more specific allow beneath decides its own path for writes as it does for reads. A deny on an object keeps covering that object for a module that kept a reference to it, also after the member holding it is deleted or its module removed. A class instance a file exports by name, or one held inside such a value, is covered the same way: a deny on the instance's path covers the reads beneath it, and a `:write` deny on the path refuses the writes into the instance — a member assignment, an `Object.defineProperty`, a `delete` — as it does for a plain object member.

A folder is listed whatever the rules on its path say, in lazy mode before it has loaded as well as after. Before it loads nothing is known of what it holds, so a folder whose only file collapses onto it with a primitive default export (`count/count.mjs` exporting `export default 3`) is listed until it loads, and then left out like any primitive member the reader may not read. Its value is gated either way: a read of it is refused once the folder has loaded.

```javascript
// owner.mjs
export const config = { nested: { public: 1, hidden: 2 }, prim: 3 };

// rules: { caller: "reader.**", target: "owner.config.nested", effect: "deny" }
self.owner.config.nested.hidden; // PERMISSION_DENIED
Object.keys(self.owner.config); // ["prim"]
JSON.stringify(self.owner.config); // '{"prim":3}'

// adding { caller: "reader.**", target: "owner.config.nested.public", effect: "allow" }
self.owner.config.nested.public; // 1
JSON.stringify(self.owner.config); // '{"nested":{"public":1},"prim":3}'
```

Reading the member itself stays traversal: `self.owner.config.nested` is an object with nothing the reader may read, and `"nested" in self.owner.config` is true, as it is for a primitive member the reader may not read. Within the rule's coverage it ranks as a rule on `path.**` does, so a rule naming a path beneath the member more specifically decides that path. The rule covers reads of data only: calling a function the member holds is decided by the call rules on the function's own path. A deny on the exact path of a folder, a file (its default export included) or a function is unchanged: it does not cover what is beneath it.

A member that leads back to the object, class instance or array it lies in is held to the rules of that object's own path. With `obj.in.back = obj`, a deny on `obj.s` also refuses `obj.in.back.s`. This holds the same for an object, a class instance and an array. It covers members the object or array holds itself, not a `Map` entry, a getter's result or a value a function returns. It says nothing about whether the way round is the very object the own path gives, or about what a read through the way round shows after a write in a run.

The api root is no exception. Its members follow these rules at their own names, an object or function the host assigns or defines on it (`api.settings = { … }`) included: it is held as a node, as one assigned on any node is, so what it holds is read, listed and serialized at `settings.<member>`, written only by who owns it, and called only by who may call it: `Object.keys(self)`, a spread, `JSON.stringify(self)` and `Object.getOwnPropertyDescriptor(self, …)` leave out a data member the reader may not read (`JSON.stringify(self)` gives what `JSON.stringify(api)` gives the host less those members; the framework's `slothlet` namespace is kept, holding what the module may read there; an array element the reader may not read is written as `null`), a read of one is refused, and a function member or a namespace keeps listing by name whatever the rules refuse beneath it — `Object.keys(self)` keeps the framework's `slothlet` under a deny on `slothlet.**`, and a file's namespace under a deny on `data.**` — and a file at the root whose default export is a primitive, `null` or `undefined` reads as its value (`self.version` is `7` for `export default 7`), as it does one level down, and a read of it is refused to a reader the rules deny as any other value is. The same holds for the `api` that `self.slothlet.diag.api()` hands a module and for what `self.slothlet.diag.describe()` lists. `util.inspect(self)` and `util.inspect` of that `api` show the members the module lists, as `util.inspect` of a node does; the host's `util.inspect(api)` shows them all. The host's own listing of `api` stays whole. When the root file's default export is a function, the root answers that function's own members as a function node does: its `prototype` and `toString` hold its code and are given (and described) only to a reader that may call the root (any other reader is described the `prototype` with its value withheld), its `name` and `length` read as any function's do, and a call of it through `call`, `apply` or `bind` is a call of the root, as is a call or construction of `self` itself (`self(…)`, `Reflect.apply(self, …)`, `new self(…)`), since `self` is callable when the root is (see [CONTEXT-PROPAGATION.md](CONTEXT-PROPAGATION.md#self-takes-the-api-roots-form)). No rule names the root by itself (`target: ""` is refused); `policy` decides, and a rule whose target is `**` covers it. The root function's own code runs as the api root, as a function node's code runs as its node, whether the host calls `api()` or a module calls the root: its `self` reads are decided for the caller path `""`, which a caller pattern `**` matches and no other names, so neither a deny nor an allow for the module calling it reaches them. The module calling it still has to be allowed the call.

The framework's namespace follows the same rules for module code. `Object.keys(self.slothlet)`, a spread and `Object.entries` list the members the module may read (with the permission system on, `reload`, `restart` and `shutdown` are left out, as is a member a rule denies it, such as `slothlet.diag`), and so does a listing of any object under it. That includes a member named like a function's own property, such as `slothlet.caller` or `slothlet.pin.caller`: it is listed only to a module that may read it. A function's own `prototype` is the exception a function cannot leave out (it is fixed on the function), so it stays listed, its description withholds the value (`Object.getOwnPropertyDescriptor(self.slothlet.pin, "prototype").value` is `undefined` to a module refused it), and reading it is refused as before. A rule on `slothlet` alone refuses nothing beneath it: the members are read, listed and called as before, as under a rule on any namespace's path alone. Under a deny on `slothlet.**` the namespace itself stays listed, and its listing keeps `same`, `node`, `hook`, `metadata` and `event`. Built-in allow rules name `slothlet.same`, `slothlet.node`, `slothlet.hook.list`, `slothlet.hook.on`, `slothlet.metadata.caller`, `slothlet.metadata.self` and `slothlet.event.on`, `once`, `off` and `emit`; they are more specific than the deny, so they win and the module can still call these. A deny on the exact path of one of them closes it. `same` and `node` then leave the listing, while `hook`, `metadata` and `event` are namespaces and stay listed, empty once each of those members of theirs is denied. Everything else the deny covers, such as `env`, `version`, `instance`, `owner` and `api`, is left out of the listing, and a read of it is refused (`PERMISSION_DENIED`). `util.inspect(self.slothlet)` and `console.log(self.slothlet)` show exactly the members the module lists, each function and getter by its form (`[AsyncFunction: run]`, `[Getter]`) and nothing run, on every Node version; the host sees every member. The environment snapshot `self.slothlet.env` is frozen, so a listing of it has to hold every variable: under a rule denying the module one of them, listing it is refused (`PERMISSION_DENIED`), as reading that variable is, while `util.inspect` still shows the variables the module may read. Under a deny on `slothlet.**`, reading `env` is itself refused. A name a namespace object does not hold itself reads as in plain JS, as at an api node: `undefined` when nothing has it (`self.slothlet.hook.$$typeof`), and what the language's own prototypes give every object (`constructor`, `toString`) as it is, so code that probes an object for such names is not refused.

Changes to the api root are held to the write rules as changes at a node are, however module code reached the root (through `self`, `self.slothlet.diag.api()`, or an `api` the host handed it): assigning, defining or deleting a member is a write at the member's name, and setting the root's prototype or a symbol-keyed member is a write at the root itself, which only a module owning the whole tree may make. Module code never seals, freezes or closes the root to new members (`Object.seal`, `Object.freeze`, `Object.preventExtensions`): the root holds slothlet's namespace and root functions, which closing it would pin with it. The host may close the root; only the root closes, while its members, `api.slothlet` and every prototype stay open. A module's `self` is closed with it: once the host closes the root, `Object.isExtensible(self)`, `Object.isSealed(self)` and `Object.isFrozen(self)` answer as they do of `api`, whether the permission system is on, off or disabled, and `self` lists and describes the members the root holds fixed as the root does.

A member a node inherits from a prototype given to it follows these rules as a member of its own does. `Object.setPrototypeOf(node, proto)` is a write at the node's path (see [Write Permissions](#write-permissions)); a function node or a namespace slothlet composed keeps the new prototype on the node, and `node.name` then finds what the prototype holds. A data value read that way is gated at the node's path plus the member's name, an object is traversed and its leaves gated beneath that path, and a function is call-gated at that path: under `policy: "deny"` a module reads `self.owner.config.inherited` only with a rule for `owner.config.inherited`, exactly as for a member `config` holds itself. `"inherited" in node` is true for every reader, as it is for a member of the node's own the reader may not read, and an inherited member is never among the node's own keys. The prototype itself (`Object.getPrototypeOf(node)`, `node.__proto__`) is the object to the host, and to everyone while the permission system is off or disabled. Module code is handed its own view of it instead, the same view on every read: `Object.getPrototypeOf(self.owner.config).inherited` is read under the rule `self.owner.config.inherited` is read under and refused the same way, `Object.keys`, `Reflect.ownKeys`, a spread, `JSON.stringify`, a descriptor and `for…in` (over the view or over the node) leave out what the module may not read, an object member it may read nothing beneath included (a listing leaves it out as a node leaves out the same member of a module's data, and a descriptor still describes it), `in` answers `true` as it does for a member of the node's own, each prototype further up the chain is viewed the same way at the same path, and a change made through the view is a write at the node's path. The cost is identity: for a module `Object.getPrototypeOf(self.owner.config) === proto` is `false`, and the view is a plain object even when the prototype given was a function. A view stays open (`Object.freeze` on it is refused) and takes no definition that would fix a member; make those changes on the object itself. The api root follows the same rules for a prototype it was given, at its members' own names, whether its root file exports an object or a function, with one difference: a function the root inherits is handed out as it is, where a node hands out a function it inherits as a node at its path.

**What is NOT gated:**

- **Namespace traversal** — walking `self.admin` → `.manage` → `.deleteUser` returns child wrappers, not data values, so a `policy: "deny"` configuration does **not** need an allow rule for every intermediate path segment.
- **Callable functions** — reading a function reference returns a wrapper; the eventual call is still gated by the normal call enforcement.
- **A function's own `name` and `length`** — every function's built-in `name` and `length` read as plain JS reads them, whatever the rules say about the function: the api root, a function node, a function held in a module's data and slothlet's own functions under `self.slothlet` alike, by a dot read, `Reflect.get` or `Object.getOwnPropertyDescriptor`. Consoles and formatters read both of every function they show, so `console.log(self)`, `util.inspect(self)` and a page-side formatter (a browser test runner's console) never throw on them. A member a module provides under that name is the module's data and stays gated like any other: a named `name` or `length` export beside a default function, or a callable folder's `name.mjs` or `length.mjs`. Nothing else a function holds is freed: its `prototype`, its `constructor` and the members a module puts on it are checked as before.
- **External user code** — reads from outside any module (e.g. `api.db.secrets.token` in your own application code) have no caller context and are exempt, mirroring call enforcement.

The [self-call bypass](#self-call-bypass) still applies — a module reading a data value exported from its own source file is always allowed.

> **Upgrading to v3.7.0:** read gating is on by default. A `policy: "deny"` configuration that previously relied on data values being freely readable will now deny those cross-module reads. Add allow rules for the data paths you intend to share, or set `gating.read: false` to keep the pre-v3.7.0 calls-only behavior.

### Frozen and sealed api nodes

Freezing or sealing an api node (`Object.freeze(api.secrets)`, `Object.seal(api.box.items)`) works as it does on the object itself, and keeps every read gated. A sealed node holds its members as data properties, so `Object.isSealed`, `Object.isFrozen` and its descriptors report what a sealed or frozen object of its own would. A sealed member stays writable, and reads keep going through the node's permission check. Freezing pins each member's current value. JavaScript requires a frozen value to be reported as it is, so a read or descriptor of it throws `PERMISSION_DENIED` for a caller the rules deny, instead of handing it over. `Object.isFrozen` and `Object.isSealed` read every descriptor, so that caller's integrity check of a node holding such a value is refused the same way; it can still seal or freeze the node. So is a listing of it (`Object.keys`, `for…in`), which reads every descriptor too. The api root, once the host closes it, follows the same rules.

A closed node or api root otherwise lists to every caller, whatever it may read. A sealed or non-extensible one describes a writable member the caller may not read with its value withheld (`undefined`). A function node, and a function api root, hold the function's own members that carry the module's code (its `prototype`, a static method) as a stand-in once frozen, rather than the value: the stand-in is described to anyone, so `Object.keys`, `for…in` and `Object.isFrozen` answer for a module that may not call the node, while reading the member and every use of the stand-in stay refused to that module. The host and a module that may call the node use the stand-in as the value; the cost is identity: `api.math.Calc.prototype` is a different object once the node is frozen than before. Freezing or sealing an array member applies the same operation to the module's current array, and a module that freezes or seals its own array after the node was read is reported the same way.

A frozen or sealed node has these limits, which the language imposes:

- **Its member names are visible to every caller.** A sealed object must list the same keys to every reader, so `Object.keys()` no longer withholds the names of members a caller may not read. Their values stay gated.
- **A frozen member is checked against whoever reads it.** Elsewhere, a member a module reads keeps that module's identity, so a copy it calls later, from a callback slothlet does not patch, is still checked against that module. A frozen member, like the inspect hook a sealed node holds, must be read as the node holds it, so it is checked against the live caller instead.
- **A reload gives it a new node.** A sealed or frozen node's keys and values are fixed, so it cannot take what a reload builds. The reloaded module's value gets a new node at the same path; a reference still held to the old one keeps the object it was, as a reference to a replaced object does in plain JavaScript.
- **A member fixed in one step holding an object or function is refused.** An object or function a definition puts on a node or the api root (`Object.defineProperty(self.box, "late", { value: { … } })`) is held as a node of its own, as one assigned to it is, so what it holds is read and written under the rules. A definition that also makes it read-only and non-configurable in the same step would have to be read and described as that very value, so while the permission system is on it is refused with a `TypeError` (named `SlothletTypeError`, coded `PERMISSION_MEMBER_FIXED_OBJECT`), for the host and module code alike, through `Object.defineProperty`, `Object.defineProperties` and `Reflect.defineProperty` (which throws rather than returning `false`). Assign the member first and fix it afterwards (`self.box.late = { … }; Object.defineProperty(self.box, "late", { writable: false, configurable: false })`): it stays a node, checked beneath. Held as a node, the member is no longer the value first assigned: a later definition naming that original value (`Reflect.defineProperty(api, "late", { value: original })`) answers `false`, where a plain object answers `true`, because a Proxy cannot report a different identity for the value it holds; name the value read back from the member instead. A primitive, a `Date`, `Map` or other built-in data value, or an api node is defined as asked, and while the system is off or disabled every definition is as in plain JavaScript. A definition the member refuses anyway (one already read-only and non-configurable, given another value) answers `false` as in plain JavaScript, and one naming the value the fixed member already holds (read back from it) is accepted.
- **An object or function an assigned object holds read-only and non-configurable is described as configurable.** The language would have the node report it, to every reader, as that very value, which no rule could then hold back, so the node keeps the member virtual in every mode, including `"disabled"` (an instance started disabled can be switched on): `Object.getOwnPropertyDescriptor` answers `configurable: true` for it (a primitive member, an accessor and a writable member are described as the object describes them). A mode switched on later decides its reads again, as every read does. The getter of an accessor member is checked against the live caller of each call, and a call with no caller is the host's, whoever described the member.

Elements of an array member are gated like any other member, including when the array is serialized through its parent or on its own, in a `context.run` as outside one: `JSON.stringify(self.secrets)` reads each element of an array it contains through the api, once, as plain JavaScript reads it. An element the caller may not read is absent, and serializes as `null`, as an array's `undefined` element does in plain JavaScript; for a module that may read the array, the serialization does not throw for a refused element, and the denied leaves of an object element are left out, as they are for an object member. A rule that covers the whole array, as a deny on `secrets.**` does, refuses the array itself: a module that was handed the array and stringifies it gets `PERMISSION_DENIED`, while `JSON.stringify(self.secrets)` by that module holds nothing of the array. The host reads a top-level array's elements through the node itself, and a read of one it is refused throws as a member read does. The element's key is decided by path before any code runs for it, so an element an array `Proxy` supplies from its `get` trap is answered without running the trap when the caller is refused it. `util.inspect` of a node reads its members through the api the same way: a member the caller may not read is left out, as `Object.keys()` leaves it out. A getter or setter a member holds is shown by its form (`[Getter]`, `[Setter]`, `[Getter/Setter]`), as `util.inspect` shows one of a plain object, and is never run by the inspection, for the host and a module alike. An object member of a module's data (not a folder, a file or a function) that the rules leave the caller nothing of (a deny on `secrets.config.**`, which covers the member's own path and everything beneath it) is left out of `Object.keys()`, a spread, `JSON.stringify`, `structuredClone`, `v8.serialize` and `postMessage` alike, as a primitive member the caller may not read is, rather than listed and copied as an empty object. A deny on the member's exact path (`secrets.config`) covers what it holds the same way (see [Read-Level Gating](#read-level-gating)); a more specific allow beneath it leaves the member listed, holding what that allow lets through.

A key the module puts on an array member itself, such as `list.toJSON = () => list[0]` or `list.meta = { … }`, is a member of the array, the same as a member of an object: `secrets.list.toJSON` is call-gated, and `secrets.list.meta`'s leaves are read-gated. `JSON.stringify(list)` therefore throws `PERMISSION_DENIED` for a caller denied that path, rather than letting the function hand over an element the caller may not read. A symbol-keyed member of an array or an object (`node[Symbol.for("tag")]`) is read as in plain JavaScript and gated like its other members. An array's `length` and what it inherits (its methods, `Symbol.iterator`) are read from the array itself.

Data that gives its own serialized form through a `toJSON`, on a class's prototype or of its own (a plain object's `toJSON` member and an array's included), is held to the same rules. `JSON.stringify` of the node, and a call of its `toJSON`, leave out of what that `toJSON` gives each member the reader may not read, matched at the node's path and the member's name: under a deny on `secrets.cfg.hidden`, `JSON.stringify(self.secrets.cfg)` is `'{"pub":1}'` for a `cfg` whose `toJSON()` gives `{ pub: 1, hidden: "H" }`, whether the value comes from the instance's own members or a private field. Nested results are matched at their paths (`secrets.cfg.deep.hidden`, `secrets.cfg.list.0.hidden`), an object member the rules leave the reader nothing of is left out, and a value with a `toJSON` held inside a node's data is held the same at its own path. What a `toJSON` gives, and the data a node without one serializes as, is handed to a module as a view at the node's path, not a copy: a member the reader may not read is absent (it reads as `undefined`, `in` says `false`, it is not listed, and a replacer array naming it gives nothing for it), a getter or method runs on the object itself so `#private` fields work, a write through it is refused with `LOOSE_SET_NOT_OWNED` to a module that does not own the data, as a write to the node is, and an object that holds itself answers the same view, so `r.me === r` and `JSON.stringify` throws its circular `TypeError` as in plain JavaScript. The view is built again on every call, so `api.x.toJSON() === api.x.toJSON()` is `false`, as two calls that each return a fresh object are; `self.slothlet.same(api.x.toJSON(), api.x.toJSON())` is `true`. What a `Map` inside it hands out from `get` is read the same way, and its entries are members at `<path>.<key>`: a deny on `owner.cfg.m.hidden` makes `r.m.get("hidden")` give `undefined`, and `Map.prototype.get.call(r.m, "k")` answers as `r.m.get("k")` does. What `Map` and `Set` iteration hands out is its own issue, [#2029](https://github.com/CLDMV/slothlet/issues/2029). A function a result holds is called under the rules of its path, as a function on a node is. A `toJSON` the framework runs for a serialization is called with the member's key alone, as `JSON.stringify` calls it; nothing else travels with it. `structuredClone` of the view clones what the reader may read, as it would the plain object. A view belongs to no module: each read is decided for whoever makes it, wherever the view was made (a call of a node's `toJSON`, a `JSON.stringify` of a node, inside a `context.run` or outside one) and however it reached the reader (an argument, a return value, the host, a timer, a promise, a listener, a variable kept past the run). Under `caller.attribution: "precise"` that is the module the view was made for and the module reading now, and both have to be allowed (a view module A hands to module B is read as B may read it, and B's own refusals apply even to what A may read); under `"fast"` the reader alone decides, so a member A may not read is there for a B that may. A `toJSON` function one module read off a node and another module calls makes the view for the module that calls it, and under `"precise"` the module that read it too. Inside a `context.run` the result of a node's `toJSON` is a view of what the run holds at the node, made the same way, so a view is never the copy of one module's answer. The walk that builds it takes the data the run holds at the node without reading it — no gate runs for the walk itself — and puts a getter or other code member into the shape only through the serializing module's own gated read: the read is checked at the member's path, and the call at the object that holds it and at the member's own path. Whoever makes the call counts, so when the serializing module is refused that read, the member's code does not run and it is absent from the shape for every reader, under `"fast"` as under `"precise"`; a member it is allowed stays in the shape and is decided for each reader as every view member is. A view the host made is read by a module as that module may read it. Every verdict is asked for whoever reads now, and no answer is kept between reads: anything of a module's may run between two reads of one view (a getter, an element's own `toJSON`, a Proxy's traps, the reader's replacer, a rule condition), and a rule added or removed, a mode, a gating or a principal changed answers differently the moment it is made. A module's call is over by the time another module reads what it made, so the module the view was made for is asked with no call context: a condition sees the same thing whenever the view is read. A module that owns the data by its own standing (mounted for itself, and not running as code another module supplied) is handed the plain object. The root module owns every file it loads, so there each file is a reader and reads what the read gate allows it. The host may read every member, so under `"fast"` it reads all of a view; under `"precise"` it is held to the module the view was made for, as the module reading is. Every reader is handed the plain object while the permission system is off or disabled, and a view held from before reads whole while `control.gating.read(false)` is in force, and is decided again once it is switched on. A node a module kept serializes for that module, as it does without a `toJSON`. A primitive a `toJSON` gives is the node's value and is handed over as a read of the node would be.

**Runtime toggle:** read gating can be switched on or off after instance creation via `api.slothlet.permissions.control.gating.read(true|false)`, with the current state at `api.slothlet.permissions.control.gating.read()`. Like `control.mode()`, these routes are deny-by-default for modules (see [control.\*](#control--global-toggles-deny-by-default)).

---

## Hook Permission Gating

The [hook system](HOOKS.md) is governed by these same permission rules. When a `permissions` block is configured, **registering and firing a hook is permission-checked** through the same decision function used for calls and reads — a module can only hook a path it is itself allowed to access. This closes the side-channel where any module reaching `api.slothlet.hook.on` could otherwise observe or tamper with leaves the permission rules were meant to protect.

Hook rule targets use the `pattern:type` **suffix** form: the trailing `:type` names the hook phase (`before`, `after`, `always`, `error` or `around`), and `:hook` matches any hook type on a path. An `around` hook can rewrite arguments and results and prevent the call entirely, so grant `:around` as deliberately as `:before`.

```javascript
const api = await slothlet({
	base: "./api",
	hook: { enabled: true },
	permissions: {
		enabled: true,
		policy: "deny",
		rules: [
			// Plugins may hook their own subtree…
			{ caller: "plugins.**", target: "plugins.**:hook", effect: "allow" },
			// …but never the secret subtree, even via an `error` hook.
			{ caller: "plugins.**", target: "secret.*:error", effect: "deny" }
		]
	}
});
```

**Hooking your own file.** A module may always hook a leaf in its own source file, as it may always call one (see [Self-Call Bypass](#self-call-bypass)). The bypass applies to a hook on that exact path only, at registration and when it fires; a pattern hook goes through the rules for every path it matches, the module's own file included.

**Force-pinned ownership.** Module-registered hooks are pinned to their owner module by default, so a hook's own `self.*` calls and permission checks run as the registering module — preventing a hook from laundering access through the bound `api`. Opt out per-instance with `hook: { pin: false }` at init, or at runtime via `api.slothlet.hook.pin.disable()` (`.enable()` re-enables, `.enabled` reads the current state).

See [HOOKS.md](HOOKS.md#permissions-and-pinning) for the complete hook-gating and pinning reference.

---

## Write Permissions

While the permission system is on, a module writes into the api only under the subtree it owns (a module mounted at `P` writes under `P.*`). The base module (loaded from `base`) owns the whole tree; a module mounted with `api.add` or `api.modules.*` owns its own subtree only, so it cannot write another module's paths or the framework namespace (`LOOSE_SET_NOT_OWNED`). Ownership itself is always tracked (it is what `api.slothlet.api.remove()`, `reload()`, and collisions work from), but a write is refused on it only while the permission system is on. With the system off (no `permissions` config, `mode: "off"` or `false`, or after `control.mode("off")`) no write is refused on ownership and none of the refusals below applies, except that module code still never changes the framework's own namespace, root functions, or keys on api nodes; with it disabled nothing restricts where a module writes.

While the permission system is on (`mode: "on"`, a `permissions` config whose `mode` is not `"off"`, or after `control.mode("on")`), writing is a permission like calling, and a rule whose [access level](#access-levels) has the write grants or refuses it: a target with the `pattern:write` or `pattern:full` **suffix** matches a module assigning, defining, or deleting a member at that path, or changing the prototype or extensibility of the node there (`Object.setPrototypeOf`, `Object.preventExtensions`, `Object.freeze`, `Object.seal`).

- **There is no write without the read.** Replacing, redefining, or deleting a member takes over every later call or read of it, so a module may do it only where it would be allowed to read that member, as the read gate decides it: the rules whose level covers a read (a `:write` or `:full` allow among them), `policy`, the [owner grant](#owner-grant), [module privacy](#module-private-exports), and the [self-call bypass](#self-call-bypass). This holds on top of every other write rule here, ownership and write grants included, for every way of writing: assignment, `Object.defineProperty`, `delete`, `Reflect.set`, writes through a node or view a module holds, a class prototype's members, a data object's methods, and `api.add` / `api.remove` from module code over the member. A refused write throws `PERMISSION_DENIED`. A member that does not exist yet takes over nothing: creating it on a node or at a mount point is judged as reading it would be once it is the writer's own, so a rule that refuses the writer that path refuses the write. The default policy alone does not refuse it where the writer's module owns the place it lands: its own nodes, a node its files merged into with another module's (where what its module placed there is live: not a primitive that lost the merge to the node, nor an entry a `replace` took off the api), each mount point it shares with another module (every one, for a module mounted at several), and, for the root module, the api root. A node fronting a module's own Proxy is the exception: its members, a member it does not have yet included, are only the module's that contributed the Proxy, so under `policy: "deny"` a module merged onto the node or sharing its mount point is refused creating one there with `PERMISSION_DENIED`, as it is refused writing one the Proxy has, unless a rule allows it. Elsewhere, where the ownership rule below lets the writer write (another module's node under a mount point the writer shares, or the root module writing on a module mounted beneath it), `policy: "deny"` refuses the create with `PERMISSION_DENIED` unless a rule allows the writer that path, and nothing changes. Where the ownership rule refuses the write, its `LOOSE_SET_NOT_OWNED` comes first: a module mounted below the api root creating a root member is refused that way, and only a module mounted at the root itself gets `PERMISSION_DENIED` there. A member the host writes at the api root is owned by the root module, as the members it loads are. Creating a member inside a value a module holds is different, as it changes that value: a key added to a data object or an array, a static member on a class or function, a member on a class prototype, or one on any other value reached through a node is held to the access of the value itself, as reading or calling it would be decided. Under `policy: "deny"` with `owner: true`, `self.p.shared.data.extra = 1` and `self.p.shared.Box.make = fn` are refused to a module that may not read `p.shared.data` or call `p.shared.Box`, by every way of writing. A module that needs another module's value changed asks that module: the owner exports a function that makes the change, and a rule lets the caller call it. Once created it is the writer's own (see [Owner Grant](#owner-grant)), so under `policy: "deny"` with `owner: true` the writer reads, replaces and deletes it afterwards, and another module does not. A deny naming an object member of a module's data covers writes beneath it as it covers reads ([Read-Level Gating](#read-level-gating)). A member held as an accessor takes a write under the rules of its own path as a data member does: a deny with no suffix, `:read`, `:access`, `:write` or `:full` refuses the write, and a `:call` deny does not. This holds for a setter the object holds itself and for one a class instance holds on its prototype, by assignment, `Reflect.set` and `Object.defineProperty` (and `delete`, for one the object holds itself), and inside a run with full or partial isolation, one a module opens itself included; a refused write changes nothing in the run or on the instance. Deleting a member that holds a getter is held to the call rules of the object that holds it too, in a run as outside one. A deny on the node itself, a file's default export for example, refuses the write to its setter as well, because writing a setter needs the right to call the object that holds it, while a data member beneath it stays writable, since a deny on the exact path of a file does not cover what is beneath it. Replacing, redefining, or deleting a node takes over every member it holds, so the write is held to the read of each of them, at any depth: `self.p.shared = { … }`, `delete self.p.shared` and `self.p = { … }` are refused to a module that may not read one of the members they take away. A function member is held to the read too, whether or not reads of data are gated: a `:call` deny keeps a module from calling it, not from replacing it where a write rule grants that. Giving a value a member it inherits (`fn.call`, an array's `push`, a class prototype's `toString`) or one the language reads off it by itself (`toJSON`, `toString`, `toLocaleString`, `valueOf`) changes how the value behaves, so that write is held to the access of the value's own path, whether or not the value had the member of its own.
- **In lazy mode a node that has not loaded yet holds members no walk can see.** A write that takes such a node over — replacing, redefining or deleting it, or writing a member beneath an unloaded folder or file — is held to the reads it would take over, which are known only once the module loads, so the question is decided from the rule set with the scan the start-up build listed for the node: a deny that covers reads and whose condition holds now refuses the write as eager does when its pattern certainly reaches a path beneath the path written through that scan — a member code wrote onto the node while it waited is one of those, the load replaying it — or names the path written itself. A deny on a name beside the path written does not hold the write: adding a member beside a denied one is judged as the writer's own new member, as eager judges it. A name the deny reaches only up to the case of a letter or a `-` for a `_` counts as reaching, the member a file brings carrying another spelling of the file's own name. Under `policy: "deny"` the write is held to the read the gate decides for the node itself now: a rule that refuses refuses at once, and a refusal the policy alone gives — no rule names the write — waits for the load, since it cannot tell whether the member written is one the file brings, which eager refuses, or a new one, which eager accepts where the writer's module owns the place it lands. An allow that holds now covering the whole subtree beneath, or the [owner grant](#owner-grant), answers without the wait. What no rule refuses and the policy leaves open is in doubt — the scan cannot promise what a file's exports, a file's exports that join a folder's own, a folder's sole file composes, or a member written onto the node at runtime will be — and doubt is refused until awaited, never answered by a rule that is not there. What no rule refuses, a takeover of ANOTHER module's node still waits for: whether a private member of that module sits beneath is the file's to answer ([Module-Private Exports](#module-private-exports)). So the refusal names the paths to await, in one go — await them all, then the same line again — and after that the answer is eager's: allowed when nothing of the above sits beneath, refused with the usual `PERMISSION_DENIED` when it does. A module's own nodes are unchanged unless a rule, a deny policy or the folder scope could refuse something beneath them, and a freeze through the stand-in takes no node over (the node's own traps answer the takeover, as [Module-Private Exports](#module-private-exports) describes). What the rules let through is still held to what the ownership registry records beneath the node, so a member another module wrote onto it at runtime keeps its refusal before the load too. A write to a [module-private](#module-private-exports) member's own path is refused in every state, before the load included, as any read of one is. After the node has loaded, every answer is eager's.
- A denying write rule refuses the write with `PERMISSION_DENIED`, whatever the module owns.
- An allowing write rule (`:write`, `:full`) **grants** the write to the callers it names: another module's subtree, or a member a built-in write rule protects (below), becomes writable for them, and the ownership rule is not applied to that write. A `:write` allow grants the read with the write, and a `:full` allow the call as well, so under `policy: "deny"` a `:write` grant alone lets its callers read and write those members. A more specific deny that takes the read away still refuses the write, and a `:write` grant leaves calls to the call rules. Replacing a member there transfers nothing: it stays its owner's. A member the writer creates there is the writer's own, as one it creates on its own node is: a function it stores runs as the writer, with the writer's standing, when anyone calls it, and the module that owns the node replaces or deletes it only where a rule lets it, as with any member another module owns.
- With no matching write rule, ownership decides (`LOOSE_SET_NOT_OWNED`), with the access rule above on top. `policy: "allow"` grants no write here.
- Precedence is the usual one: most specific first, then the higher layer (host over module rules), then the last registered. A more specific deny beats a broader grant.
- A **symbol-keyed** member is matched against the path of the node it is written on: `self.victim.v[sym] = …` is a write to `victim.v`. A plain value reached through a node — a class's `prototype`, a method of it, an object a prototype holds — is matched against the path it was reached at: `self.billing.Account.prototype.balance = …` is a write to `billing.Account.prototype.balance`. A member read that walks back into a value the same walk already went through is handed that value's view, so a cycle of plain values closes as it does on the values (`conn.self.self === conn.self` for `conn.self = conn`) and deep equality terminates; such a lap is matched against the earlier, shorter path. The cycle closes from the first plain value on the walk: a node is handed out as a node view and its own value as a member view, so with permissions on `node.in.back === node` stays false for a file's own node when a member one or more levels down points back at it (a direct member, `node.me`, is the node), and `node.me.me === node.me` holds; with permissions unset or off, both hold outside a run, and in a run before a write to the array. The same value at two paths that are no cycle is a separate view at each, matched against its own path. An instance another module's method returns is data that module chose to share, and is handed out as it is; so are the realm's built-ins (`Object`, `Map.prototype.get`, …).
- A module's **data objects** — a `Map`, `Set`, `WeakMap`, `WeakSet`, `Date`, `ArrayBuffer`, `SharedArrayBuffer`, typed array, `DataView`, `RegExp`, `Promise`, or `WeakRef` it holds on its api, one made in another realm (`node:vm`) included — are held to the same rule, at the path they were reached at. Reaching one at all follows the read rules, as any member does. A module that may write the path is handed the object itself, so native code taking it (`fs.write`, `crypto`, a socket, `structuredClone`, `ArrayBuffer.isView`) works as on the object — the owner always, and a module a write rule grants while the member is one the object can still write. A member the object holds fixed (a frozen holder's) is handed as the object itself only to its owner, whose ownership cannot be revoked while the module is mounted: a writer is handed a view even with the write, because a grant can be taken away, and what its view answers is decided as each use is made, so native code taking the view refuses it and the writer copies what it passes on (`Buffer.from(view)`, `view.slice()`). Any other module is handed a live, read-only view: it reads the object itself, so it sees every later change the owner makes. Through the view, the methods of the object's kind that only read it work as plain JS: `get`, `has`, iteration, `forEach`, a `Date`'s `get…` and `to…` methods, a typed array's `slice`, `map`, `indexOf`, a `Set`'s comparisons (`union`, `isSubsetOf`, …), a promise's `then`, and, on a regular expression, `Symbol.split` / `split`, `Symbol.search` / `search` and `Symbol.matchAll` / `matchAll` — a `split` and a `matchAll` run on a fresh matcher through the species constructor and only read `lastIndex`, and a `search` puts `lastIndex` back after it has used it, so none of them changes the expression, whatever flags it has. Every other method the engine gives the kind is a write — `set`, `delete`, `clear`, `add`, `setFullYear`, `fill`, `transfer`, `compile`, and any method the engine adds later — as are assigning, defining, or deleting a member or an element and changing the prototype or extensibility. On a regular expression with the `g` or `y` flag, a use that moves `lastIndex` is a write too: `exec`, `test`, `Symbol.match` (the language's `match`) and `Symbol.replace` (its `replace` and `replaceAll`); on one with neither flag they only read it. A method or a getter a module puts on a shared prototype of the kind — `Map.prototype` itself, not a subclass of its own — belongs to no one, so through a view it runs on the view: its reads answer as reads through the view do, and a change it makes goes through the view and is refused where the reader may not write, as the same change made directly is. A member the language itself defined that reads the object it runs on through its own members — `Object.prototype.toString`, a `Date`'s `toJSON` and `[Symbol.toPrimitive]`, a regular expression's `toString` and `flags` and its `Symbol.split`, `Symbol.search`, `Symbol.matchAll`, `Symbol.match` and `Symbol.replace`, an `Error`'s `toString` — answers from what the language defined there: one a module replaced on the shared prototype never runs on the object, and the read answers as the language's own does. A `search` runs on a fresh expression of the same pattern and flags, so its `lastIndex` moves never touch the expression; a member it looks up on that fresh expression (its `exec` among them) runs there, and the fresh expression is no one's object. A method the owning module defined on its own subclass of the kind runs on the object it belongs to, as any call through a view does — it still resolves a member of the language's own prototype (`super.get()`, `this.size`) on the shared prototype while it runs there — and what it returns is data the module chose to share; called with another value's view as `this`, it gets that view. A data object a getter on the holder returns is handed out as a member held in the holder is: a reader without the write reads it and is refused a change to it, and the same change through a run of its own is judged there. A module handed the object itself keeps it, as any reference: a write rule removed later does not take it back — what a frozen member's view answers, though, is decided for the rules of the moment whoever reads it, so a grant taken away answers a fresh read as a read without the grant does, and a grant given later answers it as one with the grant does. A frozen member's view is its reader's: a write another module's code makes through it has to be the reader's to make as well — a bound built-in the reader hands to the owner or to a writer is judged for the reader too, as a view a reader holds is — and the module that read it is judged as each use is made, so a grant it holds is checked when the use is, not when it read. A native of another realm (`vm` context, `iframe`, `ShadowRealm`) called with a view as its receiver throws a `TypeError`, as on any Proxy ([Built-ins on API values](./BUILTINS.md#other-realms)) — another realm's `Symbol.search` among them, which a view therefore refuses as the `lastIndex` write it makes is — while the view's own engine methods through slothlet's wrappers still answer, and the owner's direct reference to the object is unaffected. In a run of its own under `isolation: "full"` (see [Context propagation](CONTEXT-PROPAGATION.md)), the object is the run's own copy, and a module without the write is refused the change it would make on the copy, with the code the same change made outside the run is refused with: the owner's own code in the run would read what it changed. A module the write rules grant, and the host, keep the copy itself. What the object holds — a value `get` returns, what iteration yields, what a callback or a promise is handed, and what a promise's `then()`, `catch()`, or `finally()` passes on (the object itself is handed as the view), what a `WeakRef`'s `deref()` returns, a typed array's shared `buffer` and `subarray`, its own members and prototype — comes back held to the same rule; a copy a method makes (`slice()`, `union()`) is the caller's own. The language's own members called with the view (`Map.prototype.get.call(view, …)`, `Atomics.load(view, 0)`) are held to the same rule as its methods (see [Built-in methods called on api values](#built-in-methods-called-on-api-values)). The platform's own functions that need the object itself (`fs.write`, `TextDecoder`) refuse a view; copy what they need (`Buffer.from(view)`, `view.slice()`). A data object that is a file's default export, and so an api node of its own (`export default new Map(…)` in `cache/entries.mjs`, read as `self.cache.entries`), answers alike: the methods of its kind, its iterator and what they hand back of it are held to the same rule at the node's path, so a module that may not write `cache.entries` changes neither the map nor an object it holds (`self.cache.entries.get("k").n = 1` is refused as it is for a map exported by name), and one that may write it gets each method running on the map itself.
- A write made through an object that inherits from a node (`Object.create(node).x = v`, `Reflect.set(node, key, v, receiver)`, `super.x = v`) lands on that object, as in plain JavaScript. A plain data member becomes the object's own and leaves the node as it is, so no write rule applies to it. A setter the node holds, or inherits, runs with the object as `this` and is a write to that member, refused as any other write to it is (also through a node the module kept from before a run, inside the run). A module's own Proxy among what the node holds is not written through for such a write: its `set` and `defineProperty` traps do not run, and the object takes the member as a data member of its own. In a full run its `has` and `getPrototypeOf` traps do run, as the write looks the member up.
- Host code (no module executing) is never subject to write rules, also in a `run()` / `scope()` the host opened.

The root's accessors follow these rules in what they hand out. A description of a root accessor (`Object.getOwnPropertyDescriptor(self, "acc")`, its `Reflect` form, `Object.getOwnPropertyDescriptors(self)`) answers exactly as the reads and the assignment to the member do for the same reader, in a run as outside one, and repeated descriptions hand out the same stand-in. A setter a module took from an open root while the system was off is the host's function, and is not revoked — a host that needs that defines the accessor after the system is on, or checks inside the setter. One taken while the system was on is the stand-in, and keeps re-checking: with the system off it lets the write through again, as the assignment does, and back on it refuses as the assignment is refused. The stand-in is what a description hands a module; the host's own `Object.getOwnPropertyDescriptor(api, "acc").set` is the setter itself.

The host grants a write in its config or with `api.slothlet.permissions.rules.add`:

```javascript
const api = await slothlet({
	base: "./api",
	permissions: {
		rules: [
			// `reports` may write into `cache`, which `cache` itself owns.
			{ caller: "reports.**", target: "cache.**:write", effect: "allow" },
			{ caller: "reports.**", target: "cache:write", effect: "allow" }
		]
	}
});
```

A module grants or refuses writes into its own subtree, through its manifest, its code, or the `permissions` option of an `api.add` it makes (see [Declaring Permissions](#3-programmatically-via-apislothletpermissions) for what module code may target):

```javascript
// api/cache/setup.mjs — the module mounted at `cache`
import { self } from "@cldmv/slothlet/runtime";

export function initialize() {
	self.slothlet.permissions.rules.add({ caller: "reports.**", target: "cache.**:write", effect: "allow" });
}
```

Write rules belong to the permission system. While it is on, every write rule is evaluated. While it is off (no `permissions` config, `mode: "off"` or `false`, or after `control.mode("off")`) only the built-in ones below are, with any host rule on what they cover: module code never changes the framework's own namespace, root functions, or keys on api nodes, however it reached them (a reference to `self.slothlet` stored elsewhere included, and the namespace the host holds, handed to the module as an argument or stored on an object the module holds as itself; while no call of a module's runs, whose code makes the change decides, so a function a module left on an object of the host's or on `globalThis` is refused when the host calls it later), and no other write is refused, by a rule or on ownership. While it is disabled (`mode: "disabled"`) none is. The limits on what rules module code may register stay on regardless (see [Declaring Permissions](#3-programmatically-via-apislothletpermissions)), and a rule registered while the system is off takes effect once the host turns it on. `slothlet`, `shutdown`, and `destroy` are reserved names on `self` in every mode, refused when defined or deleted as when assigned (`API_PATH_INVALID`). Ownership is recorded in every mode: what a module writes while the system is off is that module's, and is held to its ownership once the system is on. The built-in rules:

| Built-in rule                                                              | What it keeps modules from changing                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `slothlet:write`, `slothlet.**:write`                                      | The framework namespace and everything under it, at any depth (`self.slothlet.pin`, `self.slothlet.pin.caller`, `self.slothlet.permissions.rules.add`, …)                                                                                                                                                                                                                                                                                                                                  |
| `shutdown:write`, `shutdown.**:write`, `destroy:write`, `destroy.**:write` | The framework's root functions                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `<key>:write`, `**.<key>:write` for each framework-internal key            | The framework's own keys on any api node: wrapper state (`____slothletInternal`, `____slothlet`, `___setImpl`, `___getState`, `___resetLazy`, `___invalidate`, `____impl`, `___materialize`), internal state (`____state`, `____invalid`, `____materializeOnCreate`, `____displayName`, `____impl`), and impl metadata (`____childFilePaths`, `____filePath`, `____childFilePathsPreMaterialize`). What a node reports about itself is read with `slothlet.node(target)`, not off the node |

They are defaults. The host lifts one with a rule of equal or higher specificity, and so may a module's manifest, or module code the host or its manifest let manage rules beyond its subtree. A rule module code adds for its own subtree never lifts one. A lift grants the write to the callers it names, as any write allow does. Module code assigning, defining, or deleting an internal key is refused alike; the host's assignment or deletion of one is absorbed silently (it reports success and changes nothing).

```javascript
const api = await slothlet({
	base: "./api",
	permissions: {
		rules: [
			// Only the `config` module may set one extra member on the namespace.
			{ caller: "config.**", target: "slothlet.featureFlags:write", effect: "allow" }
		]
	}
});
```

Ownership is judged for the module **executing** the write, as caller identity tracks it (see [Caller Identity & Fail-Closed Enforcement](#caller-identity--fail-closed-enforcement)). A callback one module hands to another and that the other calls synchronously runs inside the other's call, so its writes are judged as that module's. To keep a callback to the module that made it, wrap it with `self.slothlet.pin`.

Module code the host invokes inside its own `context.run()` / `scope()` — a function, thenable, or getter a module returned — is that module's code there as it is outside the flow: it reads `self` as its definer, so its calls, reads and writes are held to that module's rules and ownership. The flow gives it the host's context data, not the host's standing. The host's own code inside the flow stays the host's.

---

## Built-in Capabilities

While the permission system is on, module code is refused a few of the language's and Node's built-in capabilities: ways to run code that no file holds, or to change how every later file loads. `capability:loader` covers the routes that change, or read past, what slothlet sees of a file's load and values: module hooks, Node's inspector, and the bindings `process.binding()` hands out, which are Node's own internal objects, shared with the whole process. Each is refused with `PERMISSION_CAPABILITY_REFUSED` (its context names the `capability`, the `route` used, the `caller` and a `reasonCode`) until a rule opens it. Host code is never restricted, and while the permission system is off or disabled nothing is checked.

| Capability           | What it covers                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | What opening it allows                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `capability:code`    | Turning a string into code: the `Function`, `AsyncFunction`, `GeneratorFunction` and `AsyncGeneratorFunction` constructors by every route to them (the global, `(async () => {}).constructor`, `Object.getPrototypeOf(function* () {}).constructor`, `Function.prototype.constructor`, a subclass, `Reflect.construct`, a bound copy), a string given to `setTimeout` or `setInterval`, `vm.runInThisContext`, `vm.runInNewContext`, `vm.runInContext`, `vm.compileFunction`, `vm.createScript`, `new vm.Script`, `new vm.SourceTextModule`, `Module.prototype._compile` called by anything but Node's own loader, and `process.binding("contextify")`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | The leaf compiles and runs code from text. The code it compiles names no file of a module's, so it has no module's standing of its own (see [Code passed by routes slothlet does not see](#code-passed-by-routes-slothlet-does-not-see)). The code ends with a `sourceURL` comment of slothlet's (`//# sourceURL=slothlet-module-code/<n>`, shown in its `toString()` and its stack frames), so what it imports or requires stays the leaf's whoever calls it: a leaf file or one of slothlet's own files is refused to it (see [MODULE-STRUCTURE.md](MODULE-STRUCTURE.md#code-a-module-compiles)). It never lets the leaf compile under the name of a real file outside its own folder (below), and `process.binding("contextify")` stays refused to it: the binding compiles under whatever names it is later given, which cannot be held to that. |
| `capability:imports` | An `import()` of a `data:` or `blob:` URL                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | The leaf loads a module from text it wrote.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `capability:loader`  | `module.registerHooks()` and `module.register()`; the inspector: an `inspector.Session`'s `connect()`, `connectToMainThread()` and `post()` (from `node:inspector` or `node:inspector/promises`, by any import or `require`), `inspector.open()`, `inspector.url()`, `process.binding("inspector")`, and every other name `process.binding()` answers (a binding is one of Node's own internal objects, shared with the whole process, slothlet included, so a function a module replaces on one changes what Node's own functions do from then on, slothlet's own checks among them, #1817), `process._debugProcess()` on this process and `SIGUSR1` sent to it with `process.kill()` (by name or number) or `process._kill()` (by number), to its id, one of its threads on Linux and Android, or a process group; where `/proc` cannot be read on Linux, a `SIGUSR1` module code sends to any other process is refused too, as a thread of this process cannot then be told from a process; a process id that is no plain 32-bit integer, given to `process.kill()`, `process._kill()` or `process._debugProcess()`, is refused to module code with `PERMISSION_CAPABILITY_REFUSED`, as it was given, before Node converts it, and so is anything else a checked call carries that Node would have to convert — a `process._kill()` signal that is no plain 32-bit integer number, a `process.kill()` signal that is no int32 number, string, or nothing (a string goes to Node as it is, its name looked up exactly), and a `process.binding()` name that is no string — so nothing can answer differently the second time | The leaf's hooks see, and can change, how every file loaded after them is resolved and loaded, slothlet's sources included. The inspector reads and changes everything the process holds: it evaluates code no file holds, reads a function's scopes and a Proxy's target, and pauses in any file to read its variables.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |

A capability is opened with an ordinary rule whose target is `capability:<name>`. Its `caller` is the leaf path (or a pattern of them) the capability is opened for, and the rule is ranked as any other: the most specific rule wins, then the higher layer, then the last registered. A rule can be added in the config, by a manifest, or at runtime with `rules.add`, and `control.seal()` stops further changes. The target is matched exactly: a broader target such as `**` never names a capability, so a rule allowing everything opens none, and a `capability:<name>` naming no capability is refused as a malformed rule (`PERMISSION_RULE_INVALID`).

```javascript
const api = await slothlet({
	base: "./api",
	permissions: {
		policy: "deny",
		rules: [
			{ caller: "**", target: "**", effect: "allow" }, // opens no capability
			{ caller: "templates.render", target: "capability:code", effect: "allow" }, // this leaf may compile templates
			{ caller: "templates.render.debug", target: "capability:code", effect: "deny" } // a more specific deny wins
		]
	}
});
```

Opening `capability:code` lets a leaf compile under its own folder's file names, or under a name no file holds, but never under the name of a real file outside that folder: compiling under another module's file, a package's file under `node_modules`, or a file of the host's (`vm.compileFunction`, `vm.runInThisContext`, `new vm.Script` and the other `vm` functions with a `filename`, a `vm.SourceTextModule` with an `identifier`, `Module#_compile` with its file name) is refused with `PERMISSION_CAPABILITY_REFUSED`, reason `foreign-filename`, whatever the rules say, since such code would be placed as that file's. The leaf's own folder is the folder holding the file the leaf was built from, with everything beneath it. The name is resolved as Node resolves it before it is compared: a `file:` URL as the file it names, a relative name against the working directory, `..` and symbolic links followed to the file (Windows-style case is compared as given). `process.binding("contextify")` compiles under names that cannot be read where it is taken, so it stays refused (reason `binding`) to a leaf the capability is opened for.

Whose code uses a capability is told as for any access: the leaf whose call is running, read from the stack where calls of the live runtime are in flight, and, while no call runs, the code's own frames (a function a module handed out and the host runs is its definer's). Code that cannot be attributed is refused. Code one leaf wrote that runs inside another leaf's call (a closure it handed out through a global, a callback or a shared object) runs as its writer with that call as its ceiling, as for any access: the capability has to be opened for both leaves. This holds leaf by leaf, for two leaves of one module as for leaves of two modules:

```javascript
// rules: { caller: "m.b.**", target: "capability:code", effect: "allow" } — m.a has no rule, so it stays refused
// m/b.mjs: globalThis.h = () => vm.runInThisContext("2");   // b hands out a closure
// m/a.mjs: export function run() { return globalThis.h(); } // a runs it inside its own call
//
// self.m.a.run()   PERMISSION_CAPABILITY_REFUSED   (b wrote it, but it runs inside a's call: a is its ceiling)
// globalThis.h()   2                               (run by the host: its writer, b, alone decides)
```

A file's own top-level code, as the file first loads, runs as the file's module path ([file-level code has its own permission path](#file-level-code-has-its-own-permission-path)), so a rule on that path, or on `m.**`, opens a capability for it, and a rule on one of its leaves does not. The path is read as the file is loaded, before its exports are known: the file's own path, or its folder's for a file named after its folder or an `addapi` file. The only file of a folder can still take the folder's path once its exports are known (a default export that is a function, a function whose name matches the folder, or, for a generic file name such as `index` or `main`, a single object export), so for such a file both paths have to be opened (`folder.**` opens both). A helper file's top-level code, as it is first evaluated inside the load of a file importing it, runs as that importer's module path: the paths of every api file importing it, directly or through other helpers, as the import record has them, all of which have to be opened. An `import` statement of a `data:` or `blob:` URL in a module file is decided the same way under Node's loader, by the importing file's module path, as the file links. Under vite's module runner two of these are refused whatever the rules say: an `import` statement of a `data:` or `blob:` URL, which vite resolves in its own server, where the instance's rules are not (an `import()` of one is decided by the leaf calling it as everywhere else), and a helper file's top-level code, since the record of who imports the helper is written by the importing file's own code, after the helper has run.

**Module files under vitest.** vitest does not load a module file through Node's loader: its worker fetches the file's transformed code from the vitest server and compiles it with `vm.runInThisContext`, which `capability:code` covers, as the file loads. Under the `@cldmv/slothlet/vite` plugin with vitest's `forks` pool, that compile is taken as the loader's own, as Node's loader compiling the file would be. The plugin puts a worker setup file first in `setupFiles`. It records the code each reply from the vitest server carries, as the reply arrives over the worker's IPC channel (a message counts only when Node's own channel code delivers it), and publishes a check on a fixed global slot; when no setup ran before slothlet loaded, slothlet fixes the slot empty. A `vm` compile is allowed as the loader's only when it compiles exactly vitest's wrapper around the code the server sent for the id it names, and that id is either a file the instance is loading right now, under the instance's own id (one compile per load), or the instance's own `self` module (`slothlet-self:<instanceID>|…`, which the plugin writes for a module file's import of `@cldmv/slothlet/runtime`) while the instance has a load running. Each reply allows one compile. Another instance's `self` module, code the server did not send, and a compile while the instance loads nothing are refused. Any other code compiled under the name of a file the instance is loading is that file's code, whoever compiles it, and is decided by the file's module path: the file's own source, the recorded code compiled again with imports of the caller's choosing, and a reply changed after it arrived are all refused. The same holds for a copy of a helper file under the instance's own id (a file a module file imports, such as one in `lib/` beside `api/`): vitest's compile of exactly the code the server sent for it is decided by the code making it (vitest's runner is no module's code), and any other code compiled under its name is the helper's code, decided by the module paths of the files importing it while one of them loads and refused otherwise. Code compiled under the name of a helper copy tagged with the id of an instance that is not up (one that has shut down) is refused, vitest's own compile included. Under the `threads` pool messages do not pass through the process's IPC channel, so nothing is recorded, and a module file loading with the permission system on is refused its compile: use the `forks` pool (see [TESTING.md](TESTING.md#the-permission-system-under-vitest)). Without the plugin (vitest with only `server.deps.inline`, as rummage runs), no setup records the server's replies and the compile cannot be checked by its code. The first compile of each load, under the instance's own id, and the first compile of each helper file under the name slothlet gives the instance's copy of it (the instance's id as the only query parameter) while a file importing it loads (an instance has one copy of each), are then decided by the code making them, as any other code is: vitest's runner is no module's code, so the file loads as it does under Node's own loader, and a module's own code compiling under the name is still its own and refused. Every later compile under a loading file's name, or a helper copy's, is that file's code, as above. This holds only inside a vitest worker (vitest's worker global present as slothlet loads): outside vitest no module runner compiles module files, and every compile under a loading file's name, the first included, is that file's code. Without the plugin, code that changes a fetch reply before vitest's runner reads it is outside what this check can tell apart for a file whose compile has not happened yet. Code that can write files can still change what the server reads (a module file, the server's cache), as it can under Node's loader.

The entry points are wrapped while any instance is up, in every permission mode, and unwrapped with the last instance: with the permission system off or disabled they refuse nothing and only mark code a module compiles as the module's (see [MODULE-STRUCTURE.md](MODULE-STRUCTURE.md#code-a-module-compiles)). Each wrapper calls what it wraps with exactly what it was given, and a host call, and every call with the permission system off or disabled, is neither converted nor read: `process.kill`, `process._kill` and `process._debugProcess` reach Node with exactly what they were given, byte for byte what plain Node answers. A module's call with the permission system on is asked about the capability as any other access is, and it is asked as the arguments were given, so nothing can answer differently the second time: `process.kill`, `process._kill` and `process._debugProcess` are refused to module code a process id that is no plain 32-bit integer, a `process._kill` call a signal that is no plain 32-bit integer number, a `process.kill` call a signal that is no int32 number, string, or nothing (a string goes to Node as it is, its name looked up exactly), and `process.binding` a name that is no string — nothing a checked call carries is converted, and a thread id of this process is told from another process's by the read of `/proc/self/task` (below), read only while that call is being asked. The function constructors are wrapped in a Proxy, so `Function.prototype.toString`, `name`, `length`, `prototype` and `instanceof Function` answer as before. `vm`, `module`, `inspector` and `process` are refreshed for named imports (`module.syncBuiltinESMExports()`).

What this does not cover:

- **Direct `eval`.** It is not wrapped: wrapping the global `eval` would make every direct `eval` indirect. Its code names no file, so it already runs as no module (see the evaluated-code limit under [Code a module hands out runs as its definer](#code-a-module-hands-out-runs-as-its-definer)).
- **Another realm.** A browser page's same-origin `iframe`, a worker, or a `vm` context made before slothlet wrapped `vm` has its own `Function` constructor. Node's other ways to run text (`new Worker(code, { eval: true })`, a child process) run it outside this realm.
- **A child process or a Worker turning the inspector on.** A worker can still connect to this thread's inspector with `inspector.Session#connectToMainThread()` from its own realm, and a module that can start a child process can have it call `process._debugProcess(parentPid)` against this process, or send `SIGUSR1` to it; either attaches the debugger to the app's process, and neither is refused. Refusing module code the ability to start processes or Workers is for a future `capability:shell` ([#1822](https://github.com/CLDMV/slothlet/issues/1822)).
- **The inspector with the permission system off or disabled.** `node:inspector` (`Runtime.evaluate`, `Runtime.getProperties`, the debugger) is refused to module code under `capability:loader` only while the permission system is on; off or disabled, nothing is checked and it reads and changes anything the process holds.
- **An inspector the host turned on.** While the host runs with `--inspect` (or `--inspect-brk`) or has opened the inspector itself (`inspector.open()`, a `SIGUSR1`), it listens on a loopback port, and any code that can make a loopback connection reaches it: the port is `process.debugPort`, the `/json/list` page on it names the session's WebSocket URL, and a WebSocket to that URL gets the whole inspector protocol. Refusing module code network connections is outside these capabilities.
- **A reference taken before the wrappers were installed**, by code that ran before the first instance was created.
- **A script element** a browser page adds to its own document.

---

## Event Rules

The event system (`api.slothlet.event`) is gated by a **separate rule construct** with a **three-level** effect — `deny` / `notify` / `allow` — rather than the binary `allow`/`deny` of call and hook rules. Event rules are declared under `permissions.events`, matched **most-specific-wins** with the same layered tiebreak described in [Evaluation Order](#evaluation-order) (event patterns of one kind are also ranked by their literal segments, so `guest.zz.**` beats `guest.**` whichever was registered last; see [Precedence](./EVENTS.md#precedence)), and control what each subscriber receives:

```javascript
const api = await slothlet({
	base: "./api",
	permissions: {
		events: {
			default: "notify", // base level when no rule matches (built-in default)
			rules: [{ caller: "reporting.**", event: "orders.*", effect: "allow" }]
		}
	}
});
```

Event rules are part of the permission system and follow its [mode](#modes): they are evaluated only while it is on. While it is off or disabled every subscription is delivered at `allow`, payload included, and the rules (the config's, a manifest's, runtime ones) wait until it is switched on. Module code reaches `event.rules.add` / `remove` while the system is off or disabled, since no call rule is evaluated there, and is held to the same limits as when it is on: event rules for its own events only, never removing the host's, ranked below the host's, with conditions that run as the module; the rules it adds under `"off"` or `"disabled"` come along, as added, when the system is switched on.

`caller` matches the **subscriber's** api path and `event` matches the **event name**. A module may also declare event rules in its `slothlet.module.json` (the `manifest` layer), and the host may mutate them at runtime via the gated, host-only `api.slothlet.event.rules.*`. See [EVENTS.md](EVENTS.md) for the full reference.

The event surface itself is a `slothlet.*` route: a built-in `slothlet.event.**` deny keeps everything but `on` / `once` / `off` / `emit` host-only — `rules.*`, [`level`](EVENTS.md#resolving-a-level-without-subscribing), and the delivery controls [`strategy` and `deliver`](EVENTS.md#host-controlled-delivery-strategy-and-deliver) — so a module calling one is refused with `PERMISSION_DENIED` under both `policy: "allow"` and `"deny"`:

```javascript
// Built-in rules registered for every instance:
{ caller: "**", target: "slothlet.event.**",   effect: "deny" }
{ caller: "**", target: "slothlet.event.on",   effect: "allow" }
{ caller: "**", target: "slothlet.event.once", effect: "allow" }
{ caller: "**", target: "slothlet.event.off",  effect: "allow" }
{ caller: "**", target: "slothlet.event.emit", effect: "allow" }
```

---

## API Surface — api.slothlet.permissions

The permissions namespace is organized into four groups:

### `rules.*` — Mutation Operations

| Method                 | Description                                                                                                                                                                                                                                                                                                   |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `rules.add(rule)`      | Add a permission rule. Returns the rule ID. Gated by `config.api.mutations.permissions`. From module code, limited to the module's own subtree unless an explicit allow on `slothlet.permissions.rules.add` lifts that default (see [Declaring Permissions](#3-programmatically-via-apislothletpermissions)). |
| `rules.remove(ruleId)` | Remove a rule by ID. From module code, limited the same way; a module cannot remove the rules registered on its behalf (`PERMISSION_SELF_MODIFY`).                                                                                                                                                            |

### `principal.*` — Principals (Host-Only by Default)

Registers the async fact resolvers that `requires` rules consume — see [Principals](#principals). A built-in rule denies modules access to `slothlet.permissions.principal.**`; the host grants it per module.

| Method                                     | Description                                                                                                                                                      |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `principal.register(name, definition)`     | Register or replace a principal: `{ key, resolve, ttl? }`. The first registrant owns the name. Recorded for reload replay. Gated by `api.mutations.permissions`. |
| `principal.unregister(name)`               | Remove a principal (owner or host). Returns `boolean`. Recorded for reload replay. Gated by `api.mutations.permissions`.                                         |
| `principal.invalidate(name, identityKey?)` | Discard cached facts for one identity, or for every identity when `identityKey` is omitted (owner or host). Returns `boolean`. Still works after `seal()`.       |

### `self.*` — Always Available

Scoped to the calling module via its context. A module can always introspect its own permissions.

| Method                | Description                                                                                             |
| --------------------- | ------------------------------------------------------------------------------------------------------- |
| `self.access(target)` | Check if the calling module is allowed to reach `target`: to call it and to read it. Returns `boolean`. |
| `self.rules()`        | List all rules where the caller pattern matches the calling module's path.                              |

### `global.*` — Gatable Diagnostics

Cross-module inspection. Can be independently denied with a single rule on `slothlet.permissions.global.**`. The one exception is `check.call`, which is **host-only by default** (see [`check.call` vs `check.access`](#checkcall-vs-checkaccess)).

| Method                                     | Description                                                                                                                                                                                                                                                                                                            |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `global.check.access(caller, target)`      | Silent query: check if an arbitrary `caller` path is allowed to reach `target` (to call it and to read it, see [Access levels](#access-levels)). Function conditions receive `null` call metadata; nothing is audited. Returns `boolean`.                                                                              |
| `global.check.call(caller, target, args?)` | Call-gate query: would `caller` be allowed to **call** `target` with `args`, judged exactly as the real call gate judges it — audited, `{ args, target }` forwarded to conditions, stale principals resolved. Returns `boolean`, or `Promise<boolean>` only when a principal had to be resolved. Host-only by default. |
| `global.rules.path(path)`                  | List all rules matching a given target path.                                                                                                                                                                                                                                                                           |
| `global.rules.module(moduleID)`            | List all rules owned by a given module.                                                                                                                                                                                                                                                                                |

#### `check.call` vs `check.access`

`check.access` is a **silent** query: it resolves the rule set for a caller→target pair and nothing else — no arguments, no audit trail, and a null caller identity is treated as the host. That is the right tool for diagnostics, but it cannot answer the question a trusted boundary layer (such as [`@cldmv/slothlet-vine`](https://github.com/CLDMV/slothlet-vine)) has to answer on the serving side before it forwards a remote module's call: _would the call gate let this caller make this exact call?_ `check.call` is that question — the call-side twin of [`event.level`](EVENTS.md#resolving-a-level-without-subscribing), which answers the same "for a supplied identity" question on the event side.

```javascript
// Host (serving) side: a remote peer identified as "client.app" wants to call project.files.list("p7").
const ok = await api.slothlet.permissions.global.check.call("client.app", "project.files.list", ["p7"]);
if (!ok) throw new Error("refused");
```

What it does differently, point by point:

- **Call metadata.** Function conditions receive `callMeta = { args, target }` — the same shape the real call gate builds — so a rule that authorizes on the resource named in the call (`(ctx, { args }) => args[0] === ctx.projectId`) answers correctly. `args` defaults to `[]` when omitted; `checkAccess` forwards `null` (see [Second argument: call metadata](PERMISSIONS-CONDITIONS.md#second-argument-call-metadata-callmeta)).
- **Ambient context.** Conditions are evaluated against the current `context.run()` context, as `check.access` and `event.level` are.
- **Principals.** A `requires` rule whose principal is stale for the current identity is resolved first and the decision re-evaluated, exactly as a promoted call is (see [Principals](#principals)). That is the **only** case in which `check.call` returns a `Promise<boolean>`; when every required principal is current — or no rule requires one — it answers synchronously. Always `await` it if the rule set may carry `requires` rules.
- **The caller is a module without a source file.** The [self-call bypass](#evaluation-order) never applies, and a [module-private](#module-private-exports) (`_`-prefixed) target is **denied** outright — it is not judged by the `permissions.private.host` policy, which is what a null caller identity means to `checkAccess`. A supplied identity is a module, never the host.
- **Audited.** The decision emits the same lifecycle events a real call would — `permission:denied` always, `permission:allowed` / `permission:default` under `audit: "verbose"` — with `via: ["slothlet", "permissions", "global", "check", "call"]` in the payload, so a probing peer is visible in the audit trail and distinguishable from a real call. `checkAccess` emits nothing.
- **Disabled enforcement** answers `true`, like `check.access`.
- **Host-only.** A built-in rule denies modules the query, exactly as `event.level` is kept off modules by the `slothlet.event.**` deny — a module that could ask on another identity's behalf would learn that identity's rule outcomes, and the audit trail would misattribute the probe. Since the built-in targets the exact path, an instance rule on the same exact target outranks it (equal specificity, higher layer), which is how the host grants it to a trusted boundary module:

```javascript
// Built-in rule registered for every instance:
{ caller: "**", target: "slothlet.permissions.global.check.call", effect: "deny" }

// Host grant for a trusted boundary module:
{ caller: "vine.**", target: "slothlet.permissions.global.check.call", effect: "allow" }
```

`check.call` throws `INVALID_ARGUMENT` for a non-string or empty `caller` / `target`, or an `args` that is neither an array nor `null`/`undefined`.

### `control.*` — Global Toggles (Deny-by-Default)

Controls the global enforcement state. A built-in rule automatically denies all modules from calling these methods:

```javascript
{ caller: "**", target: "slothlet.permissions.control.**", effect: "deny" }
```

To allow a trusted module to toggle permissions, add a more specific allow rule:

```javascript
{ caller: "admin.**", target: "slothlet.permissions.control.**", effect: "allow" }
```

| Method                       | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `control.mode()`             | The current [mode](#modes): `"on"`, `"strict"`, `"off"`, or `"disabled"`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `control.mode(value)`        | Switch the mode and return it: `"on"` / `true` turns enforcement on; `"off"` / `false` turns the system off (rules are no longer evaluated, apart from the built-in write rules and the control and principal surfaces). `"strict"` is chosen in the config only: under it, and for `mode("strict")`, this throws `PERMISSION_STRICT_FIXED`. `"disabled"` is chosen in the config only too: an instance started disabled can be switched on or off, but `mode("disabled")` on any other instance throws `INVALID_ARGUMENT`. Throws `PERMISSION_SEALED` once sealed. |
| `control.gating.read()`      | The current [read-level gating](#read-level-gating) state (`boolean`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `control.gating.read(value)` | Enable (`true`) or disable (`false`) read-level gating at runtime and return the state. Throws `INVALID_ARGUMENT` for a non-boolean, `PERMISSION_SEALED` once sealed.                                                                                                                                                                                                                                                                                                                                                                                               |
| `control.report()`           | The mode, the [baseline](#the-baseline) found at start, and the [capabilities](#capabilities) rules open. See [`control.report()`](#controlreport).                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `control.seal()`             | One-way lock (v3.12.0+). Freezes the policy: after sealing, switching `mode(value)` or `gating.read(value)`, `rules.add`, `rules.remove`, and `principal.register` / `principal.unregister` throw `PERMISSION_SEALED`. Idempotent; there is no unseal. Enforcement keeps running, `principal.invalidate` keeps working, and `shutdown()` is never blocked.                                                                                                                                                                                                          |
| `control.sealed`             | Accessor — whether the control surface has been sealed (`boolean`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |

**Sealing the policy.** `control.seal()` locks the permission policy so it cannot be mutated again for the life of the instance — useful once a host has finished wiring rules and wants to guarantee no later code (including a rule-managing leaf) can widen access. Only the host or an explicitly-allowed module can call it, since `control.**` is deny-by-default for modules. The seal is preserved across `reload()`. [`restart()`](RELOAD.md#apislothletrestart) is different: it rebuilds the instance from its original config, so the new instance has only the config's rules and is **not sealed** — seal it again afterwards if needed. The seal never blocks `shutdown()`, so teardown always works, and it does not change enforcement — sealed or not, rules evaluate the same.

### `restart` — Host-Only by Default

[`api.slothlet.restart()`](RELOAD.md#apislothletrestart) rebuilds the instance from its original config and discards every runtime rule, event rule, principal and the seal. A module that could call it could undo the host's runtime policy, so a built-in rule denies it to every module:

```javascript
// Built-in rule registered for every instance:
{ caller: "**", target: "slothlet.restart", effect: "deny" }
```

Like every built-in call rule, it is enforced only while the permission system is on. With no `permissions` block the system is off, so modules can call `restart()`; configure `permissions` (even just `{ policy: "allow" }`) to make it host-only. The host is never gated. To let a trusted module restart the instance, add an instance rule on the same exact target — equal specificity, higher layer, so it outranks the built-in (this holds under both `policy: "allow"` and `"deny"`):

```javascript
{ caller: "admin.**", target: "slothlet.restart", effect: "allow" }
```

### `warnings` — Host-Only by Default

`api.slothlet.warnings` holds every warning the instance raised, other modules' among them (with their paths and files), so a built-in rule keeps it from modules:

```javascript
// Built-in rule registered for every instance:
{ caller: "**", target: "slothlet.warnings.**", effect: "deny" }
```

To let a module read or clear the list, add an instance rule on the same target.

### `context.set` — Host-Only by Default

[`api.slothlet.context.set()`](CONTEXT-PROPAGATION.md#apislothletcontextsetkey-value--setobject) changes the context every leaf of the instance reads, so a module that could call it could change what every other module sees. A built-in rule denies it to every module:

```javascript
// Built-in rule registered for every instance:
{ caller: "**", target: "slothlet.context.set", effect: "deny" }
```

Like every built-in call rule, it is enforced only while the permission system is on. To let a module set context, add an instance rule on the same exact target:

```javascript
{ caller: "session.**", target: "slothlet.context.set", effect: "allow" }
```

### `run.self` and `scope({ self: true })`

[`run.self()`](CONTEXT-PROPAGATION.md#apislothletcontextrunselfcontextdata-callback-args) hands its callback the run's own view, and `scope({ self: true })` hands over the same view, so both are decided under the rules on `slothlet.context.run.self`. That target is a path under `slothlet.context.run`: with no call rule naming `run.self` itself for the caller, the rules on `run` decide it, so allowing or refusing `run` allows or refuses `run.self()` and `scope({ self: true })` with it. A rule naming `run.self` is matched by its path, whatever level it carries, as any target is ([Access levels](#access-levels)): `slothlet.context.run.self`, `…:call`, `…:access` and `…:full` all decide the call, while a `:read` or `:write` rule decides no call and leaves it to the rules on `run`.

`scope({ self: true })` is decided under the rules on `slothlet.context.scope` as well, as any `scope()` call is; a plain `scope()` hands over no view and is decided under the rules on `scope` alone.

```javascript
// mod may open runs, but not hand itself the run's view:
{ caller: "mod.**", target: "slothlet.context.run.self:call", effect: "deny" }
// self.slothlet.context.run(...)                 → runs
// self.slothlet.context.scope({ context, fn })   → runs
// self.slothlet.context.run.self(...)            → PERMISSION_DENIED
// self.slothlet.context.scope({ ..., self: true }) → PERMISSION_DENIED
```

### Lifecycle methods and default routines — Host-Only

Reloading or shutting the instance down is a host decision, so built-in rules deny it to modules.

**Framework methods — always.** `slothlet.reload` and `slothlet.shutdown` are fixed methods on the `slothlet.*` namespace, whatever the `routines` config says:

```javascript
// Built-in rules registered for every instance:
{ caller: "**", target: "slothlet.reload",   effect: "deny" }
{ caller: "**", target: "slothlet.shutdown", effect: "deny" }
```

**Default routines — only while they are configured.** The root path of each [default routine](LIFECYCLE.md#routines) (`slothlet.defaults.routines`: `initialize` with mode `startup`, `shutdown` with mode `shutdown`) is host-only **while that default is present in the instance's effective `routines` config**, matched on name and mode:

```javascript
// Built-in rules, added per instance only for the defaults its routines config contains:
{ caller: "**", target: "initialize", effect: "deny" } // root api.initialize() cascade
{ caller: "**", target: "shutdown",   effect: "deny" } // root api.shutdown()
```

A renamed routine, a default's name with a different mode, a replaced list or `routines: []` leaves those root paths as **plain routines**: no built-in rule, governed only by the ordinary rules the host configures on their paths (`shutdown`, `destroy`, `initialize`, or a custom routine's name). `destroy` is not a default routine, so the root `api.destroy()` never gets a built-in rule. The decision is made per instance when its config is loaded — a `reload()` applies it to the same config, a `restart()` to the original one.

> **Caveat — removing the default routines does not disarm the root teardown.** Even with the default `shutdown` routine removed (for example `routines: []`), the top-level `api.shutdown()` / `api.destroy()` are still wired to slothlet's internal teardown: they run any root `shutdown` hook and then shut the instance down (and `destroy()` then clears it). A module that can reach them can therefore tear the instance down. A host that removes the default routines and wants that protection adds its own rules:
>
> ```javascript
> { caller: "**", target: "shutdown", effect: "deny" }
> { caller: "**", target: "destroy",  effect: "deny" }
> ```

The root entry points (`api.shutdown()`, `api.destroy()`, a routine's root cascade) are checked **at entry only**. Framework-internal teardown is never gated: `destroy()`'s own shutdown, the routines and hooks the dispose path runs, and a restart's teardown all run as the host, so a module that is allowed to trigger them is not refused halfway.

As with every built-in call rule, these apply only while the permission system is on — with no `permissions` block the system is off and modules can call all of these. The host is never gated. To grant one to a trusted module, add an instance rule on the same exact target; it outranks the built-in under both `policy: "allow"` and `"deny"`:

```javascript
{ caller: "admin.**", target: "slothlet.reload", effect: "allow" }
{ caller: "admin.**", target: "shutdown",        effect: "allow" }
```

### Other `slothlet.*` Routes Are Gated Too

The entire `slothlet` namespace is wrapped by an internal route proxy, so every `slothlet.*` member a module calls through `self` is a permission-gated route — including the caller-identity utilities `slothlet.pin` and `slothlet.bind`, which are the host's (see below and [Caller Identity in Callbacks](HOOKS.md#caller-identity-in-callbacks)).

`slothlet.node` and `slothlet.same` are allowed by default: the first reports what slothlet knows about a node and checks the read of the target itself, the second only compares two values the caller already holds (see [Telling two values apart](#telling-two-values-apart-slothletsame)).

#### `pin`, `pin.caller`, `pin.as` and `bind` — the host's

The caller-identity utilities are **the host's**. A callback that `slothlet.pin` or `slothlet.pin.caller` pins, or that `slothlet.bind` binds, runs with the standing of whoever made it (its module, or that module's caller) wherever it ends up, so module code may make one only when the host says so. Built-in rules deny all four to every module:

```javascript
// Built-in rules registered for every instance:
{ caller: "**", target: "slothlet.pin",        effect: "deny" }
{ caller: "**", target: "slothlet.pin.caller", effect: "deny" }
{ caller: "**", target: "slothlet.pin.as",     effect: "deny" }
{ caller: "**", target: "slothlet.bind",       effect: "deny" }
```

- **Enforced with the permission system off too.** Like the rules on `slothlet.permissions.control.**` and `.principal.**`, these are evaluated under `"off"` (the default, with no `permissions` config), not only under `"on"` and `"strict"`. Only `"disabled"` lifts them.
- **The host is not gated.** Host code calls `api.slothlet.pin(fn)` and `api.slothlet.bind(fn)` freely. Host code that runs inside a module's call (a function the host handed a module's `activate`, say) is attributed to that module, though, and is refused like the module's own code: pin from host code with [`pin.as`](HOOKS.md#apislothletpinaspath--a-host-made-pinner) instead.
- **Only the host grants them.** An allow counts only from the host's own rules: the `slothlet()` config, a `rules.add` made by host code, or the `permissions` of an `api.add` host code makes. Name the leaf that pins, and the utility it uses:

  ```javascript
  // Let the scheduler pin its own jobs, and run its callers' jobs as those callers:
  { caller: "scheduler.service.every", target: "slothlet.pin.caller", effect: "allow" }
  { caller: "scheduler.service.everyAsSelf", target: "slothlet.pin", effect: "allow" }
  ```

- **A rule module code writes cannot grant or change them.** A rule naming one of them by its literal prefix (`slothlet.pin`, `slothlet.pin.caller`, `slothlet.pin.as`, `slothlet.pin.**`, `slothlet.bind`, with or without an access level) in a module's manifest, a `rules.add` module code makes, or the `permissions` of an `api.add` module code makes, is refused with `PERMISSION_RULE_HOST_ONLY`; in a manifest that fails the whole mount, before anything is mounted. A broader rule a module may register (`slothlet.**`, `**`) is kept, but never grants one of these: for them, only host rules decide.
- **`pin` and `bind` check inside the function too**, as `pin.caller` always has: a plain reference to one that the host hands a module is still refused when that module calls it.
- **`hook.on` and `event.on` still pin.** A module's hook handler and event listener are pinned to the module that registered them through those managers, not through `slothlet.pin`, so registering one needs no grant. Registration is checked against the registering module, so a handler runs with that module's standing and no more.

`pin.as(path)` is host code only by construction: made while any module call is running, it is refused with `PERMISSION_DENIED` in every mode but `"disabled"`, whatever the rules say. See [`pin.as`](HOOKS.md#apislothletpinaspath--a-host-made-pinner).

A module without a grant gets `PERMISSION_DENIED`. See [Caller Identity in Callbacks](HOOKS.md#caller-identity-in-callbacks).

`slothlet.metadata.caller` and `slothlet.metadata.self` are **allowed by default** for the same reason. They reveal identity only — which module is calling this one, and which module this is — and grant no data or control access; they are what a module needs to [authorize or scope by its caller](./METADATA.md#selfslothletmetadatacaller) under a `policy: "deny"` configuration:

```javascript
// Built-in rules registered for every instance:
{ caller: "**", target: "slothlet.metadata.caller", effect: "allow" }
{ caller: "**", target: "slothlet.metadata.self",   effect: "allow" }
```

`slothlet.node` is **allowed by default** too. Calling it grants nothing by itself: its report of a node is decided as a read of that node's own path, so a module the rules deny a node is refused its report with `PERMISSION_DENIED`, and one allowed to read the node gets it under `defaultPolicy: "deny"` without an extra rule:

```javascript
// Built-in rule registered for every instance:
{ caller: "**", target: "slothlet.node", effect: "allow" }
```

`slothlet.metadata.get(target)` — which reads arbitrary metadata — is **not** covered and stays gated. As with the other built-ins, a user rule of equal or higher specificity overrides them (e.g. `{ caller: "untrusted.**", target: "slothlet.metadata.caller", effect: "deny" }`).

`slothlet.metadata.global` is **denied to modules by default**: global metadata is what every function's metadata includes, every other module's included, so it is the host's. The deny is checked once the call's arguments are valid, so a malformed call still reports what is wrong with it. A host or manifest allow lifts it for the modules it names:

```javascript
// Built-in rule registered for every instance:
{ caller: "**", target: "slothlet.metadata.global", effect: "deny" }

// Host grant — let the `config` module set global metadata:
{ caller: "config.**", target: "slothlet.metadata.global", effect: "allow" }
```

---

## Audit Events

The `PermissionManager` emits lifecycle events for enforcement decisions:

| Event                    | Payload                          | When                                    | Emission                |
| ------------------------ | -------------------------------- | --------------------------------------- | ----------------------- |
| `permission:denied`      | `{ caller, target, rule, at }`   | A call was blocked                      | Always                  |
| `permission:self-bypass` | `{ caller, target, file, at }`   | A self-call was detected and bypassed   | Always                  |
| `permission:allowed`     | `{ caller, target, rule, at }`   | A call was explicitly allowed by a rule | `audit: "verbose"` only |
| `permission:default`     | `{ caller, target, policy, at }` | No rule matched; default policy applied | `audit: "verbose"` only |
| `permission:owner-allow` | `{ caller, target, module, at }` | The [owner grant](#owner-grant) allowed | `audit: "verbose"` only |

`target` is the api path as its segments, and `at` is the instance clock's time. A decision reached through [`global.check.call`](#checkcall-vs-checkaccess) emits the same events with an extra `via` field, the method's path (`["slothlet", "permissions", "global", "check", "call"]`), so an audit consumer can tell a query from the gate of a real call.

Whether the winning rule was conditional is `data.rule.condition != null`.

Subscribe via the lifecycle system:

```javascript
api.slothlet.lifecycle.on("permission:denied", (data) => {
	console.log(`Blocked: ${data.caller} → ${data.target.join(".")}`);
	console.log(`Rule: ${data.rule.id} (${data.rule.effect})`);
});
```

Debug-level logging is also emitted via `this.debug("permissions", ...)` for each decision, following the same pattern as versioning and hook debug output.

---

## Cache Behavior

The `PermissionManager` maintains two caches:

1. **Compiled pattern cache** — glob patterns compiled to matcher functions (reused across all `checkAccess` calls).
2. **Resolved result cache** — `Map<"${callerPath}::${targetPath}", { allowed, event, payload, hasConditionalRules }>` storing the full decision record (not a bare boolean).

**Conditional rule bypass:** When any candidate rule in an evaluation carries a `condition` or `requires` field, that evaluation's result is never written to the resolved cache (a `requires` verdict depends on principal state, which changes without any rule change). This ensures that the same caller→target pair can produce different outcomes in different request contexts. Only evaluations where every matching rule is unconditional are cached.

The resolved cache is cleared whenever the rule set changes or enforcement is toggled — **not** on a plain module-topology change:

| Event                                                        | Why                                                                                                 |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| `rules.add()` / `rules.remove()`                             | Rule set changed                                                                                    |
| `control.mode("on")` / `control.mode("off")`                 | All cached results are invalid                                                                      |
| `shutdown()` (and a full reload, which calls it)             | State is torn down / rebuilt                                                                        |
| `api.slothlet.api.add(...)` **carrying `permissions` rules** | Those rules are applied via `rules.add`, which clears the cache; a plain add with no rules does not |

A scoped `api.slothlet.api.remove(...)` or single-module `api.slothlet.api.reload(...)` does **not** by itself clear the resolved cache.

---

## Lifecycle — Replay, Reload, Shutdown

### Replay

`rules.add` and `rules.remove` calls are recorded in `operationHistory`. During a full reload:

1. `PermissionManager.shutdown()` clears all state.
2. Config-level rules from `config.permissions.rules` are re-applied.
3. `operationHistory` replays `addPermissionRule` and `removePermissionRule` entries in order, reconstructing the full rule stack.

Rule IDs are preserved across replays to ensure `rules.remove` targets the correct rule.

`principal.register` / `principal.unregister` calls are recorded too. A host registration replays as recorded; a module registration is replayed as a dormant reservation of the name for its owner, because the recorded resolver closes over the pre-reload module — see [Principal lifecycle](#principal-lifecycle).

### Module Reload

A scoped `api.slothlet.api.reload(...)` does not itself clear the resolved cache; if the reloaded module re-declares permission rules, those `rules.add` calls clear it as a side effect. A full instance reload clears everything via `shutdown()`.

### Shutdown

`PermissionManager.shutdown()` clears all rules, caches, and resets config to defaults. Called automatically by the slothlet shutdown sequence.

---

## Unread Getters — a Function Nobody Can Name

A module can hand out a function that is no member of any api: a closure it holds, returned from one of its members. Slothlet cannot name that function, so no rule of a caller reaches it through its own path. Which module handed it out is known from the hand-out: under `caller.attribution: "precise"` from the stand-in the hand-out made, and under `"fast"` — where nothing is wrapped — from the hand-out of the function the instance records itself, the last one standing. When such a function is **called** (or handed on as an argument, nested in an object or array too) and a rule denies the caller an **unread getter** of the module that handed the function out, slothlet runs that getter once — as its own module, not through the caller's check, the way a read of it as the module would — and records what it answered at the getter's path. If the answer is the function being called, the call is decided by the getter's path, and the rule that denies the caller that path refuses the call.

Nothing of the module's runs to find its unread getters: they are listed from the ownership stack's record of the module's mounts and from member descriptors alone — an accessor the node holds as its own member, one the object it fronts holds along its prototype (a class instance's accessor), and what a getter beneath another getter answers. **No getter runs at load, add or reload, and none runs when no rule, for any caller, could refuse one of the module's unread getters.** What a caller was told is remembered per caller until a rule changes, the module's own registrations are replaced (a reload, a replace, a removal — never another module merging onto one of its paths), or a read of the module records what a getter answered.

A getter that throws answers nothing: the call is refused with `PERMISSION_DENIED` — never the getter's own error — and the message names the getter that threw by its path, so the cause can be found. The throw is the getter's own record, not one caller's memory of it: while its answer is unknown, every function of that module slothlet cannot name is refused to every caller a rule may refuse it for — a second denied module's call included — and a rule added after the throw never lifts the refusal. The getter is not run again. Once a read of the module answers, the answer decides, as it would for the same function held as data.

A getter that answers a promise is not followed: the promise was ours to leave alone, and its rejection is ours to mark handled, so the run of the getter no reader asked for never ends a process. A reader the rules allow still gets the rejection.

After a reload the module's nodes are kept and their code is replaced, so the new getter counts: what the previous getter ran or answered decides no more, and the getter the node holds now runs once, to the same rules.

Two limits, by design:

- A getter that answers something different each time is known by **its latest answer**. The recorded answer stands until the module's code is another's or a read answers; what the getter would answer _now_ is not asked again.
- A `.bind()` copy of a function is **not recognised** as the function it binds: the copy is a function of its own nobody can name. The getter behind the original still runs to decide such a call, and the copy itself runs — the refusal a rule asks for lands on the original, never on the copy.

Ownership facts — which module holds which path — live in the ownership stack; what a getter ran and what a caller was told live in the permission manager's own state, never in a separate ownership list.

---

## Multi-Instance Isolation

Each slothlet instance creates its own `PermissionManager` with its own rules, caches, and config. Two instances with different permission configurations operate completely independently:

```javascript
// Instance A: deny callers → admin
const apiA = await slothlet({
	base: "./api",
	permissions: {
		policy: "allow",
		rules: [{ caller: "callers.**", target: "admin.**", effect: "deny" }]
	}
});

// Instance B: allow everything
const apiB = await slothlet({
	base: "./api",
	permissions: { policy: "allow", rules: [] }
});

// apiA denies callers → admin
// apiB allows callers → admin
// These do NOT interfere with each other
```

This holds true even when both instances use `runtime: "live"` (synchronous stack-based context). The enforcement code uses explicit instance IDs to look up the correct context store, preventing cross-contamination between instances.

A module of one instance that calls into another's api (through a reference the host handed it, say) is that module to both: the instance it calls holds the call to its own rules by the module's api path. Being no module of that instance, it is not one of its removed modules either. The other instance's framework surface (`slothlet.*`) does not yet tell such a module from its own host: code that holds another instance's api reaches that instance as its host does, so hand a module another instance's api only if you would trust it with that instance's host access.

---

## Error Reference

| Code                              | When                                                                                                                                                                                                                                                            |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PERMISSION_DENIED`               | A call or a module write was blocked by a permission rule. Includes `caller` and `target` in the error context; a write's target carries the `:write` suffix.                                                                                                   |
| `PERMISSION_SELF_MODIFY`          | A module attempted to remove its own permission rule. Includes `id` and `module` in its details.                                                                                                                                                                |
| `PERMISSION_RULE_INVALID`         | A malformed rule was passed to `rules.add()`. Includes `reason` and `received`.                                                                                                                                                                                 |
| `PERMISSION_RULE_HOST_ONLY`       | A rule module code wrote (a manifest's, a module's `rules.add`, or the `permissions` of a module's `api.add`) names `slothlet.pin`, `slothlet.pin.caller`, `slothlet.pin.as` or `slothlet.bind`; only the host grants those. Includes `target`.                 |
| `PERMISSION_RULE_UNKNOWN_TARGET`  | A rule's target starts with `slothlet.` or `capability:` and names nothing that exists (see [Targets in slothlet's own space are checked](#targets-in-slothlets-own-space-are-checked)). Includes `target` and `capabilities`.                                  |
| `PERMISSION_CAPABILITY_REFUSED`   | Module code used a [built-in capability](#built-in-capabilities) no rule opens for it, or compiled under a name it may not. Includes `caller`, `capability`, `route`, `reason`, and `reasonCode` (`not-opened`, `unattributed`, `foreign-filename`, `binding`). |
| `PERMISSION_SEALED`               | A policy-mutating control method (`mode(value)` / `gating.read(value)` / `rules.add` / `rules.remove` / `principal.register` / `principal.unregister`) was called after `control.seal()`.                                                                       |
| `PERMISSION_STRICT_FIXED`         | `control.mode(value)` was called under `mode: "strict"`, or asked for `"strict"`. Includes `method`.                                                                                                                                                            |
| `PERMISSION_BASELINE_UNMET`       | Under `mode: "strict"`, a [baseline](#the-baseline) check was not met as the instance started. Includes `checks`, the ids of every check not met.                                                                                                               |
| `PERMISSION_PRINCIPAL_NAME_OWNED` | A module tried to register a principal name another module (or the host) owns. Includes `name`, `owner`, and `claimant`.                                                                                                                                        |
| `PERMISSION_PRINCIPAL_NOT_OWNER`  | A module other than the owner tried to unregister or invalidate a principal. Includes `name`, `operation`, `owner`, and `caller`.                                                                                                                               |
| `PERMISSION_PRINCIPAL_READ_ONLY`  | Code tried to write to a principal value handed to a condition. Includes `name`.                                                                                                                                                                                |

Absent-caller denials surface as `PERMISSION_DENIED` (fail-closed enforcement); the owner-locked / write-protected context-key errors (`CONTEXT_KEY_PROTECTED`, `CONTEXT_KEY_OWNED`, `SCOPE_PROTECTED_KEYS_INVALID`, `SCOPE_KEY_OWNERS_INVALID`) are documented under [Owner-Locked & Write-Protected Keys](./CONTEXT-PROPAGATION.md#owner-locked--write-protected-keys).

---

## Full Example

```javascript
import slothlet from "@cldmv/slothlet";

const api = await slothlet({
	base: "./api",
	permissions: {
		policy: "deny",
		audit: "verbose",
		rules: [
			// Admin modules can do everything
			{ caller: "admin.**", target: "**", effect: "allow" },
			// All modules can read from the database
			{ caller: "**", target: "db.read.**", effect: "allow" },
			// Payments can write to the database
			{ caller: "payments.**", target: "db.write.**", effect: "allow" },
			// Block untrusted plugins from everything except cache reads
			{ caller: "untrusted.**", target: "**", effect: "deny" },
			{ caller: "untrusted.**", target: "cache.store.get", effect: "allow" }
		]
	}
});

// Listen for denied calls
api.slothlet.lifecycle.on("permission:denied", (data) => {
	console.warn(`DENIED: ${data.caller} → ${data.target}`);
});

// Add a rule at runtime
const ruleId = api.slothlet.permissions.rules.add({
	caller: "plugins.**",
	target: "db.write.**",
	effect: "deny"
});

// Check own access (inside an API module, via self)
const canWrite = api.slothlet.permissions.self.access("db.write.insert");

// Inspect the permission graph
const rules = api.slothlet.permissions.global.rules.path("db.write.insert");
console.log(rules); // All rules matching this target path
```
