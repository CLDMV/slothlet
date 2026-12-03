# @cldmv/slothlet

<div align="center">
	<img src="https://github.com/CLDMV/slothlet/raw/HEAD/images/slothlet-banner.jpg" alt="Slothlet Logo">
</div>

**@cldmv/slothlet** is a sophisticated module loading framework that revolutionizes how you work with massive APIs in Node.js. Built for developers who demand smart, efficient module loading without compromising performance or developer experience.

Choose your loading strategy based on your needs: **lazy mode** loads modules on-demand for faster startup and lower memory usage, while **eager mode** loads everything upfront for maximum runtime performance and predictable behavior.

With our **copy-left materialization** in lazy mode, you get the best of both worlds: the memory efficiency of on-demand loading with near-eager performance on repeated calls. Once a module is materialized, it stays materialized-no re-processing overhead.

The name might suggest we're taking it easy, but don't be fooled. **Slothlet delivers speed where it counts**, with smart optimizations that make your APIs fly.

**🎉 Welcome to the future of module loading with Slothlet v4!**

> _Where sophisticated architecture meets blazing performance - slothlet is anything but slow._

[![npm version]][npm_version_url] [![npm downloads]][npm_downloads_url] <!-- [![GitHub release]][github_release_url] -->[![GitHub downloads]][github_downloads_url] [![Last commit]][last_commit_url] <!-- [![Release date]][release_date_url] -->[![npm last update]][npm_last_update_url] [![coverage]][coverage_url]

> [!NOTE]
> **🚀 Production Ready Modes:**
>
> - **Eager Mode**: Fully stable and production-ready for immediate module loading
> - **Lazy Mode**: Production-ready with advanced copy-left materialization and 1.96x faster startup (function calls close to eager once materialized)

[![Contributors]][contributors_url] [![Sponsor shinrai]][sponsor_url]

---

## 🎉 Introducing Slothlet v4.0

> [!IMPORTANT]
> **Slothlet v4.0 is a major release.** Most of the public surface is renamed, unknown config keys and method options are errors, and a few defaults change. **Upgrading from v3? Read the [v3 → v4 migration guide](https://github.com/CLDMV/slothlet/blob/master/docs/MIGRATION.md)** and run `npx @cldmv/slothlet-migrate --write`, then `npx @cldmv/slothlet-migrate audit .` until it is clean.

v4 gives every name one meaning and every option group the same shape: config keys, method options, `api.slothlet` methods, error codes and details, event, hook and diagnostics payloads, manifest fields and package entry points. Reported api paths are segments arrays, one `caller` object appears everywhere, and `api.slothlet.node()` replaces the `__` fields on nodes. Routines run and stack by default, `_` / `__` privacy follows the owning module, and the init context is copied, with `context.set` to change it at runtime. With permissions on, built-in capabilities stay closed to module code until a rule opens them, and `permissions.mode: "strict"` refuses to start when the host's baseline is not met.

Every feature is covered by a comprehensive test suite: over **TODO(release): N tests** in more than TODO(release): N test files (both counts from the final green CI run on `next`), run across eager and lazy mode, the async and live runtimes, CJS, ESM, TypeScript and mixed module trees, and the permission system's modes.

📋 **[See the full v4.0.0 changelog](https://github.com/CLDMV/slothlet/blob/master/docs/changelog/v4/v4.0.0.md)** · [v3.0 changelog](https://github.com/CLDMV/slothlet/blob/master/docs/changelog/v3.0.md) for the v3 architecture rewrite.

---

## ✨ What's New

### Latest: v4.0.0 (November 2026)

- **One set of v4 names, checked strictly** — config keys, method options, `api.slothlet` methods, error codes and details, payloads, manifest fields (`slothlet.module.json` format 2) and package entry points move to their v4 names, and unknown config keys or method options throw instead of being ignored. The new `@cldmv/slothlet-migrate` tool rewrites what it can prove and its `audit` command lists every v3 name left; the [migration guide](https://github.com/CLDMV/slothlet/blob/master/docs/MIGRATION.md) covers the rest.
- **New defaults and behaviours** — routines run and stack by default, `_` / `__` privacy follows the owning module, the init context is copied (`context.set` changes it), warnings are recorded per instance on `api.slothlet.warnings`, `api.remove(apiPath, id)` takes the path first, and `hidden` globs can re-include with `!`. Module code may no longer import a leaf file, in any permission mode: leaves reach each other through `self` and share code through lib files beside the api folder, while the host imports them as before. A full `reload()` keeps the writes the runtime made on the api tree, a shut-down instance is collected once nothing holds it, and everything queued `clock`, `helpers`, api nodes that behave like the module's own objects, and many permission, ownership and lazy-mode fixes.
- **Built-in members answer on api values** — while an instance is up, `Map.prototype.get.call(node, key)`, `Date.prototype.getTime.call(node)` and the rest of the language's members that check the object they run on for an internal slot answer on api values as they do on the value behind them, with one set of wrappers for the whole process, on with the first instance and off with the last. Mocks made on a constructor while an instance is up are not reached after the last shutdown, so load a polyfill that adds a constructor static before the first instance; the covered members, the limits and the cost are in [docs/BUILTINS.md](https://github.com/CLDMV/slothlet/blob/master/docs/BUILTINS.md).
- **Run isolation, capabilities and `"strict"`** — `run()` and `scope()` are isolated in every permission mode on both runtimes, at a small cost per promise step from the hooks each runtime installs, and each run reads a snapshot of the api's values as of its start: later changes to them don't reach it, its own writes to them stay in it, and `run.self()` / `scope({ self: true })` hand the host the run's own view. An object of your own that you hand to a call is that same object when a call in a run returns it. With permissions on, rule targets name an access level (`:call`, `:read`, `:access`, `:write`, `:full`) and there is no write without the read, code from before a `restart()` is refused after it, and code from strings, `data:` / `blob:` imports and module hooks are refused to module code until a `capability:*` rule opens them, and `permissions.search` sets how far handed and returned values are searched for code; lazy mode under vitest needs the `@cldmv/slothlet/vite` plugin. `slothlet.pin`, `pin.caller` and `bind` are the host's, with `pin.as` for a pinner the host makes. `permissions.mode: "strict"` starts only on a met baseline; an async-runtime instance needs Node's `AsyncContextFrame` on (the default), and `"on"` warns without it. Node.js 24.15.0 or later is required.
- [View full v4.0.0 Changelog](https://github.com/CLDMV/slothlet/blob/master/docs/changelog/v4/v4.0.0.md)

### Recent Releases

- **v3.24.0** (November 2026) — code a module made runs as that module and code a caller hands to a leaf runs as the caller, with `permissions.ceiling` and `permissions.provenance`; `new` on an unloaded lazy folder constructs the class, and cyclic reads through `self` close again (#597, #686, #694) ([Changelog](https://github.com/CLDMV/slothlet/blob/master/docs/changelog/v3/v3.24.0.md))
- **v3.23.0** (October 2026) — permission modes (`"on"`, `"off"` by default, `"disabled"`) with the framework namespace protected even when off; module ownership enforced at any depth with new `:write` rules; eager and lazy compose the same api, plus many composition and live-runtime fixes (#628, #585, #580, #656) ([Changelog](https://github.com/CLDMV/slothlet/blob/master/docs/changelog/v3/v3.23.0.md))
- **v3.22.1** (October 2026) — `require("@cldmv/slothlet")` returns the same function as `import`, with `defaults` and the named `slothlet` alias set at once (CommonJS loads the ES module build through `require(esm)`); `@cldmv/slothlet/devcheck` is no longer published; header restamp and dev dependency updates otherwise (#568, #570, #569) ([Changelog](https://github.com/CLDMV/slothlet/blob/master/docs/changelog/v3/v3.22.1.md))
- **v3.22.0** (October 2026) — requires Node.js 22.15+; `api.slothlet.restart()`, `around` hooks, host-controlled event delivery, `permissions.owner`, per-instance helper modules and origin-based typegen, plus new host-only defaults for lifecycle methods and a set of reload, remove and ownership fixes (#518, #504, #496, #497, #509, #484, #529) ([Changelog](https://github.com/CLDMV/slothlet/blob/master/docs/changelog/v3/v3.22.0.md))

📚 **For complete version history and detailed release notes, see [docs/changelog/](https://github.com/CLDMV/slothlet/tree/master/docs/changelog/) folder.**

---

## 🚀 Key Features

### 🎯 **Dual Loading Strategies**

- **Eager Loading**: Immediate loading for maximum performance in production environments
- **Lazy Loading**: Copy-left materialization with look-ahead proxies (1.96x faster startup, function calls close to eager after materialization)

> [!IMPORTANT]
> **Function Call Patterns:**
>
> - **Lazy Mode**: ALL function calls must be awaited (`await api.math.add(2, 3)`) due to materialization process
> - **Eager Mode**: Functions behave as originally defined - sync functions are sync (`api.math.add(2, 3)`), async functions are async (`await api.async.process()`)

### ⚡ Performance Excellence

- **Startup Performance**: 1.96x faster startup in lazy mode (15.0ms vs 29.4ms to create an instance, v4.0.0)
- **Runtime Performance**: Function calls cost a few microseconds in either mode once a module is materialized (`math.add`: 5.5μs eager, 7.6μs lazy, v4.0.0)
- **Copy-left materialization**: Once loaded, modules stay materialized - no re-processing overhead
- **Zero dependencies**: Pure Node.js implementation
- **Memory efficiency**: Lazy mode loads modules on-demand, eager mode optimizes for predictable behavior

📊 **For comprehensive performance benchmarks and analysis, see [docs/PERFORMANCE.md](https://github.com/CLDMV/slothlet/blob/master/docs/PERFORMANCE.md)**

### 🎣 **Hook System** _(redesigned in v3)_

Powerful function interceptor system with 4 hook types and three-phase subset ordering:

- **`before`** - Modify arguments or cancel execution (**must be synchronous**)
- **`after`** - Transform return values
- **`always`** - Observe final results (read-only; fires even on short-circuit)
- **`error`** - Monitor and handle errors with detailed source tracking

Each hook type supports three ordered execution **subsets**: `"before"` → `"primary"` (default) → `"after"`. Pattern matching, priority control, runtime enable/disable, and short-circuit support included.

🎣 **For complete hook system documentation, see [docs/HOOKS.md](https://github.com/CLDMV/slothlet/blob/master/docs/HOOKS.md)**

### 🔐 **Permission System** _(new in v3.3, read-gated in v3.7)_

Path-based access control for inter-module API calls **and** data-value reads (v3.7+):

- **Glob pattern rules** — same `*`, `**`, `?`, `{a,b}` syntax as hooks
- **Most-specific-wins** — exact patterns override broad globs; tiebreak by registration order
- **Self-call bypass** — calls within the same source file always succeed
- **Read-level gating** _(v3.7)_ — terminal data-value reads (`Buffer`, `TypedArray`, `Date`, `Map`, primitives, …) checked against the rule set; on by default, `gating.read: false` to opt out
- **Audit events** — `permission:denied`, `permission:allowed`, `permission:default`, `permission:self-bypass`
- **Runtime management** — `api.slothlet.permissions.rules.add()`, `.rules.remove()`, `.self.*`, `.global.*`, `.control.*`
- **Context conditions** _(v3.4)_ — optional `condition` field; accepts a plain object (deep leaf matching), function, or array (OR); evaluated against per-request ALS context

🔐 **For complete permission system documentation, see [docs/PERMISSIONS.md](https://github.com/CLDMV/slothlet/blob/master/docs/PERMISSIONS.md)** · 📐 **For condition syntax, see [docs/PERMISSIONS-CONDITIONS.md](https://github.com/CLDMV/slothlet/blob/master/docs/PERMISSIONS-CONDITIONS.md)**

### 🌍 **Full Internationalization** _(new in v3)_

All error messages and debug output are translated. Supported languages: English (US/UK) · Spanish (Spain/Mexico) · French · German · Portuguese · Hindi · Japanese · Korean · Russian · Chinese (Simplified)

Only US English (`en-us`) ships built in; every other locale — including UK English (`en-gb`) — comes from the optional **`@cldmv/slothlet-i18n`** package installed alongside slothlet (auto-detected, nothing to import or configure). Configure the language via `i18n: { language: "es-mx" }` in your slothlet config. See **[docs/I18N.md](https://github.com/CLDMV/slothlet/blob/master/docs/I18N.md)**.

### 🔄 **Context Propagation**

Automatic context preservation across all asynchronous boundaries:

- **Per-request isolation**: `api.slothlet.context.run(ctx, fn)` and `api.slothlet.context.scope(ctx)`
- **EventEmitter propagation**: Context maintained across all event callbacks
- **Class instance propagation**: Context preserved in class method calls
- **Zero configuration**: Works automatically with TCP servers, HTTP servers, and custom EventEmitters

🔄 **For context propagation details, see [docs/CONTEXT-PROPAGATION.md](https://github.com/CLDMV/slothlet/blob/master/docs/CONTEXT-PROPAGATION.md)**

### 🔧 **Smart API Management**

- **Intelligent Flattening**: Clean APIs with automatic structure optimization (`math/math.mjs` → `api.math`)
- **Smart Naming**: Preserves original capitalization (`auto-ip.mjs` with `autoIP` → `api.autoIP`)
- **Advanced Sanitization**: Custom naming rules with glob and boundary patterns; `api.slothlet.sanitize()` at runtime
- **Hybrid Exports**: Support for callable APIs with methods, default + named exports

🏗️ **[Module structure](https://github.com/CLDMV/slothlet/blob/master/docs/MODULE-STRUCTURE.md)** · 📐 **[API flattening](https://github.com/CLDMV/slothlet/blob/master/docs/API-RULES/API-FLATTENING.md)** · 🔡 **[Sanitization](https://github.com/CLDMV/slothlet/blob/master/docs/SANITIZATION.md)**

### 🔗 **Runtime & Context System**

- **Context Isolation**: Automatic per-request isolation using AsyncLocalStorage (default); switchable to live-bindings mode via `runtime: "live"` config option
- **Cross-Module Access**: `self`, `context`, and `instance` always available inside API modules via `@cldmv/slothlet/runtime` — works identically from `.mjs`, `.cjs`, `.ts`, and `.mts`
- **Mixed Module Support**: Seamlessly blend ESM and CommonJS modules
- **Copy-Left Preservation**: Materialized functions stay materialized

### 🌐 **Browser / Worker Mode** _(new in v3.9)_

Run slothlet in the browser, web workers, and Electron renderers — anywhere there is no filesystem:

- **Manifest-driven loading**: a build-time manifest replaces `readdir`; API leaves load via your `loader.resolve`
- **One-call setup**: `files.assets(apiDir)` from `@cldmv/slothlet/files` returns both the API `manifest` **and** the `importmap` for slothlet's own modules, so consumers never hand-roll module resolution
- **Bundler-friendly**: bundled apps need only the manifest; raw-ESM pages and Electron renderers get the importmap too
- **Full parity**: `self`, hooks, permissions, metadata, i18n, lifecycle events, and api mutation all work in-browser (live-binding context manager)

🌐 **For complete browser-mode documentation, see [docs/BROWSER.md](https://github.com/CLDMV/slothlet/blob/master/docs/BROWSER.md)**

### 🛠 **Developer Experience**

- **TypeScript-Friendly**: Comprehensive JSDoc annotations with auto-generated declarations — see **[docs/TYPESCRIPT.md](https://github.com/CLDMV/slothlet/blob/master/docs/TYPESCRIPT.md)**
- **Configurable Debug**: Detailed logging via CLI flags or environment variables
- **Multiple Instances**: Parameter-based isolation for complex applications
- **Inspectable APIs**: `console.log(api.math)` and logical versioned paths like `console.log(api.auth)` show real module contents instead of proxy internals (v3+)
- **Development Checks**: Built-in environment detection with silent production behavior

---

## 📦 Installation

### Requirements

- **Node.js v24.15.0 or higher**, to use slothlet and to develop on it (`engines` and `devEngines`)

### Install

```bash
npm install @cldmv/slothlet
```

---

## 🚀 Quick Start

```javascript
import slothlet from "@cldmv/slothlet";

// Eager mode (default) — functions behave as originally defined
const api = await slothlet({
	base: "./api",
	context: { user: "alice" }
});

const result = api.math.add(2, 3); // Sync stays sync
const asyncResult = await api.async.process(); // Async stays async
```

CommonJS works the same way: `const slothlet = require("@cldmv/slothlet")`.

**Lazy mode** with copy-left materialization — all calls awaited, 1.96× faster startup:

```javascript
const api = await slothlet({ mode: "lazy", base: "./api" });
const result = await api.math.add(2, 3); // ALL calls awaited in lazy mode
```

**Hooks**, **dynamic API extension** (`api.slothlet.api.add/remove/reload`), **per-request context** (`api.slothlet.context.run/scope`), and **lifecycle events** are all covered in the linked technical guides below.

---

## 📚 Configuration

The most-used options are summarized below. The complete reference — every option, every diagnostic, every deprecated alias — lives in **[docs/CONFIGURATION.md](https://github.com/CLDMV/slothlet/blob/master/docs/CONFIGURATION.md)**.

| Option        | Type     | Default     | Description                                                                                                                  |
| ------------- | -------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `dir`         | `string` | `"api"`     | Directory to load API modules from                                                                                           |
| `mode`        | `string` | `"eager"`   | `"eager"` (load upfront) or `"lazy"` (on-demand with copy-left materialization)                                              |
| `runtime`     | `string` | `"async"`   | `"async"` (AsyncLocalStorage) or `"live"` (live-bindings)                                                                    |
| `context`     | `object` | `{}`        | Per-request context — read via `import { context } from "@cldmv/slothlet/runtime"`                                           |
| `hook`        | `mixed`  | `false`     | Enable hooks; see **[HOOKS.md](https://github.com/CLDMV/slothlet/blob/master/docs/HOOKS.md)**                                |
| `permissions` | `object` | `undefined` | Path-based access control; see **[PERMISSIONS.md](https://github.com/CLDMV/slothlet/blob/master/docs/PERMISSIONS.md)**       |
| `i18n`        | `object` | `{}`        | Language for translated error/debug messages — see **[I18N.md](https://github.com/CLDMV/slothlet/blob/master/docs/I18N.md)** |

Also configurable: `depth`, `hidden` (globs hiding files/folders from the API), `debug`, `reference`, `sanitize`, `loader.materialize`, `api.collision`, `api.mutations`, `versioning.dispatcher`, `typescript`, plus diagnostics and lifecycle internals. All documented in **[CONFIGURATION.md](https://github.com/CLDMV/slothlet/blob/master/docs/CONFIGURATION.md)**.

---

## 🔀 Loading Modes

| Mode                            | Startup       | Function calls                               | Best for                                   |
| ------------------------------- | ------------- | -------------------------------------------- | ------------------------------------------ |
| **Eager** (default)             | Loads upfront | Sync stays sync, async stays async           | Production, predictable performance        |
| **Lazy**                        | 1.96× faster  | All calls awaited; materialized on first use | Large APIs, startup-sensitive apps         |
| **Lazy + `loader.materialize`** | 1.96× faster  | Pre-warmed by background loader              | Best of both — lazy startup, eager runtime |

```javascript
// Lazy + background materialization
const api = await slothlet({ mode: "lazy", base: "./api", loader: { materialize: true } });
api.slothlet.lifecycle.on("materialized:complete", ({ total }) => console.log(`${total} modules ready`));
await api.slothlet.materialize.wait(); // optional: gate traffic on ready
```

📊 **Benchmarks & analysis: [docs/PERFORMANCE.md](https://github.com/CLDMV/slothlet/blob/master/docs/PERFORMANCE.md)** · 🔀 **Visual pipeline diagram: [docs/MODULE-STRUCTURE.md#loading-pipeline-overview](https://github.com/CLDMV/slothlet/blob/master/docs/MODULE-STRUCTURE.md#loading-pipeline-overview)** · ⚡ **Lifecycle events: [docs/LIFECYCLE.md](https://github.com/CLDMV/slothlet/blob/master/docs/LIFECYCLE.md)**

---

## 🎣 Hooks

Five hook types (`before`, `after`, `always`, `error`, `around`) with three-phase subset ordering (`"before"` → `"primary"` → `"after"`), pattern matching, priority, and runtime enable/disable.

```javascript
const api = await slothlet({ base: "./api", hook: true });

api.slothlet.hook.on("math.add:before", ({ args }) => [args[0] * 2, args[1] * 2], { id: "double" });
api.slothlet.hook.on("math.*:after", ({ result }) => result * 10, { id: "scale" });
api.slothlet.hook.on("**:always", ({ path, errors }) => console.log(path, errors.length > 0));
api.slothlet.hook.on("**:error", ({ path, error, origin }) => console.error(path, origin.type, error));

const out = await api.math.add(2, 3); // hooks fire automatically
```

🎣 **Configuration, all four types, subsets, pattern syntax, management API: [docs/HOOKS.md](https://github.com/CLDMV/slothlet/blob/master/docs/HOOKS.md)**

---

## 🔄 Per-Request Context

```javascript
// Scoped context for a single call
await api.slothlet.context.run({ userId: "alice", role: "admin" }, async () => {
	await api.database.query();
	await api.audit.log();
});

// Derived API with merged context
const scoped = api.slothlet.context.scope({ userId: "bob" });
await scoped.database.query();
```

Context propagates automatically through `EventEmitter` callbacks (TCP/HTTP servers, custom emitters), class methods, and every async boundary. Inside modules: `import { context, instance } from "@cldmv/slothlet/runtime"`.

🔄 **Full reference, isolation guarantees, merge strategies, TCP/HTTP examples: [docs/CONTEXT-PROPAGATION.md](https://github.com/CLDMV/slothlet/blob/master/docs/CONTEXT-PROPAGATION.md)**

---

## 🔁 Hot Reload & Dynamic API

```javascript
await api.slothlet.api.add("plugins", "./plugins-folder"); // add at runtime
await api.slothlet.api.add("plugins.trusted", "./trusted", { metadata: { trusted: true } });
await api.slothlet.api.remove("oldModule"); // remove
await api.slothlet.api.reload("database.*"); // hot-reload
```

Collision modes (`merge` / `merge-replace` / `replace` / `skip` / `warn` / `error`) — independently configurable for initial load vs runtime `add()`. Mutation controls let you disable `add` / `remove` / `reload` in production. Eager vs lazy reload semantics differ (eager merges into the live wrapper; lazy resets to an unmaterialized proxy).

🔁 **Full reference: [docs/RELOAD.md](https://github.com/CLDMV/slothlet/blob/master/docs/RELOAD.md)** · 🏷️ **Metadata system: [docs/METADATA.md](https://github.com/CLDMV/slothlet/blob/master/docs/METADATA.md)**

---

## ⚡ Lifecycle Events

```javascript
api.slothlet.lifecycle.on("materialized:complete", ({ total }) => console.log(`${total} modules ready`));
api.slothlet.lifecycle.on("impl:created", ({ apiPath }) => {
	/* … */
});
api.slothlet.lifecycle.on("impl:changed", ({ apiPath }) => {
	/* reload notify */
});
api.slothlet.lifecycle.on("impl:removed", ({ apiPath }) => {
	/* cleanup */
});
```

Events: `materialized:complete`, `impl:created`, `impl:changed`, `impl:removed`. Public surface is `on` / `off` only.

⚡ **Full reference: [docs/LIFECYCLE.md](https://github.com/CLDMV/slothlet/blob/master/docs/LIFECYCLE.md)**

---

## 📁 Module Structure

```text
api/
├── config.mjs              → api.config.*
├── math/
│   └── math.mjs            → api.math.*       (flattened — filename matches folder)
├── util/
│   ├── util.mjs            → api.util.*       (flattened methods)
│   ├── extract.mjs         → api.util.extract.*
│   └── controller.mjs      → api.util.controller.*
└── nested/date/date.mjs    → api.nested.date.*
```

API modules **must never import each other directly** — use the live-binding runtime:

```javascript
// ❌ WRONG — breaks lazy loading and context isolation
import { math } from "./math/math.mjs";

// ✅ CORRECT — always reflects current runtime state
import { self, context, instance } from "@cldmv/slothlet/runtime";

export const myModule = {
	async processData(input) {
		const r = self.math.add(2, 3);
		console.log(`[${instance.id}] caller=${context.userId}`);
		return `Processed: ${input}, Math: ${r}`;
	}
};
```

The same import works from `.mjs`, `.cjs` (via `require`), `.ts`, and `.mts` (TypeScript path fixed in v3.5.0).

🏗️ **[Module structure patterns](https://github.com/CLDMV/slothlet/blob/master/docs/MODULE-STRUCTURE.md)** · 📐 **[All 13 API transformation rules](https://github.com/CLDMV/slothlet/blob/master/docs/API-RULES.md)**

---

## 🛡 Error Handling

Slothlet throws a `SlothletError` with a translated message, a translated hint and structured details:

```javascript
try {
	await api.slothlet.api.add("plugins", "./dir");
} catch (error) {
	console.error(error.message); // Translated error message
	console.error(error.hint); // Translated hint for resolution, when the code has one
	console.error(error.code); // Machine-readable error code
	console.error(error.details); // Structured details (api paths are segments arrays)
	console.error(error.cause); // What was originally thrown, when slothlet wrapped a failure
}
```

---

## 🏗️ Production & Development

- **Eager Mode**: Stable, battle-tested, maximum runtime performance
- **Lazy Mode**: Production-ready with copy-left optimization
- **Background Materialization**: Lazy startup + eager runtime performance
- **Mixed Module Loading**: ESM/CJS interoperability fully supported
- **Debug Mode**: i18n-translated logging via `--slothletdebug` flag or `SLOTHLET_DEBUG=true`
- **Source Detection**: Automatic `src/` vs `dist/` mode detection
- **API Inspection**: `console.log(api.math)` and versioned dispatcher paths show real module contents (v3+)

---

## 📚 Documentation

### Reference

- **[Configuration Reference](https://github.com/CLDMV/slothlet/blob/master/docs/CONFIGURATION.md)** — every option with defaults, validation rules, and the `api.slothlet.diag.*` namespace
- **[Generated API Reference](https://github.com/CLDMV/slothlet/blob/master/docs/generated/API.md)** — auto-generated from JSDoc; the complete public surface
- **[Changelog](https://github.com/CLDMV/slothlet/tree/master/docs/changelog/)** — all release notes (v2, v3 and v4)
- **[Migration Guide](https://github.com/CLDMV/slothlet/blob/master/docs/MIGRATION.md)** — upgrading from v3.x (v2.x: [v2 → v3](https://github.com/CLDMV/slothlet/blob/master/docs/migration/v2-to-v3.md))

### Technical Guides

- **[Performance Analysis](https://github.com/CLDMV/slothlet/blob/master/docs/PERFORMANCE.md)** — startup vs runtime benchmarks, memory analysis, materialization cost breakdown
- **[Hook System](https://github.com/CLDMV/slothlet/blob/master/docs/HOOKS.md)** — 4 types, three-phase subsets, pattern matching, management API
- **[Permission System](https://github.com/CLDMV/slothlet/blob/master/docs/PERMISSIONS.md)** — rules, glob patterns, self-call bypass, read gating, runtime management
- **[Built-ins on API Values](https://github.com/CLDMV/slothlet/blob/master/docs/BUILTINS.md)** — `Map.prototype.get.call(node)`, `ArrayBuffer.isView`, typed-array constructors and the other brand-checked built-ins on api nodes and views, and what the process-wide wrappers change
- **[Permission Conditions](https://github.com/CLDMV/slothlet/blob/master/docs/PERMISSIONS-CONDITIONS.md)** — `condition` field syntax: deep object matching, functions, OR arrays
- **[Context Propagation](https://github.com/CLDMV/slothlet/blob/master/docs/CONTEXT-PROPAGATION.md)** — per-request isolation, EventEmitter / class propagation, merge strategies
- **[Lifecycle Events](https://github.com/CLDMV/slothlet/blob/master/docs/LIFECYCLE.md)** — `materialized:complete`, `impl:*` events, subscription API
- **[Hot Reload & Dynamic API](https://github.com/CLDMV/slothlet/blob/master/docs/RELOAD.md)** — `add`, `remove`, `reload`, collision modes, mutation controls, eager vs lazy semantics
- **[Versioning](https://github.com/CLDMV/slothlet/blob/master/docs/VERSIONING.md)** — multi-version module dispatch, `versioning.dispatcher`, version metadata
- **[Metadata System](https://github.com/CLDMV/slothlet/blob/master/docs/METADATA.md)** — function metadata tagging for security, authorization, auditing
- **[Module Structure](https://github.com/CLDMV/slothlet/blob/master/docs/MODULE-STRUCTURE.md)** — organization patterns, examples, and the loading-pipeline diagram
- **[Sanitization](https://github.com/CLDMV/slothlet/blob/master/docs/SANITIZATION.md)** — filename → property-name transformation rules
- **[TypeScript Support](https://github.com/CLDMV/slothlet/blob/master/docs/TYPESCRIPT.md)** — fast mode (esbuild), strict mode (tsc), `.d.ts` generation
- **[Internationalization](https://github.com/CLDMV/slothlet/blob/master/docs/I18N.md)** — supported languages and configuration
- **[Testing & Coverage](https://github.com/CLDMV/slothlet/blob/master/docs/TESTING.md)** — measuring coverage of composition-loaded leaves in a consumer project (the `server.deps.inline` requirement)

### API Rules & Transformation

- **[API Rules](https://github.com/CLDMV/slothlet/blob/master/docs/API-RULES.md)** — all 13 transformation rules with verified test examples
- **[API Rules Conditions](https://github.com/CLDMV/slothlet/blob/master/docs/API-RULES/API-RULES-CONDITIONS.md)** — every conditional that controls API generation
- **[API Flattening](https://github.com/CLDMV/slothlet/blob/master/docs/API-RULES/API-FLATTENING.md)** — flattening rules with decision tree

### Repo

- **[Agent Usage Guide](./AGENT-USAGE.md)** — for AI agents building Slothlet API folders
- **[Contributing](./CONTRIBUTING.md)** — contribution guidelines
- **[Security Policy](./SECURITY.md)** — security guidelines and reporting
- **[Test Documentation](./api_tests/)** — comprehensive test module examples

[![CodeFactor]][codefactor_url] [![OpenSSF Scorecard]][ossf_scorecard_url] [![npms.io score]][npms_url] [![npm unpacked size]][npm_size_url] [![Repo size]][repo_size_url]

---

## 🤝 Contributing

We welcome contributions! See **[CONTRIBUTING.md](./CONTRIBUTING.md)** for guidelines.

[![Contributors]][contributors_url] [![Sponsor shinrai]][sponsor_url]

---

## 🔗 Links

- **npm**: [@cldmv/slothlet](https://www.npmjs.com/package/@cldmv/slothlet)
- **GitHub**: [CLDMV/slothlet](https://github.com/CLDMV/slothlet)
- **Issues**: [GitHub Issues](https://github.com/CLDMV/slothlet/issues)
- **Releases**: [GitHub Releases](https://github.com/CLDMV/slothlet/releases)

---

## 📄 License

[![GitHub license]][github_license_url] [![npm license]][npm_license_url]

Apache-2.0 © Shinrai / CLDMV

---

## 🙏 Acknowledgments

To my wife and children - thank you for your patience, your encouragement, and the countless hours you gave me to build this. None of it would exist without your support.

<!-- [github release]: https://img.shields.io/github/v/release/CLDMV/slothlet?style=for-the-badge&logo=github&logoColor=white&labelColor=181717 -->
<!-- [github_release_url]: https://github.com/CLDMV/slothlet/releases -->

[npm version]: https://img.shields.io/npm/v/%40cldmv%2Fslothlet.svg?style=for-the-badge&logo=npm&logoColor=white&labelColor=CB3837
[npm_version_url]: https://www.npmjs.com/package/@cldmv/slothlet
[last commit]: https://img.shields.io/github/last-commit/CLDMV/slothlet?style=for-the-badge&logo=github&logoColor=white&labelColor=181717
[last_commit_url]: https://github.com/CLDMV/slothlet/commits
[npm last update]: https://img.shields.io/npm/last-update/%40cldmv%2Fslothlet?style=for-the-badge&logo=npm&logoColor=white&labelColor=CB3837
[npm_last_update_url]: https://www.npmjs.com/package/@cldmv/slothlet
[codefactor]: https://img.shields.io/codefactor/grade/github/CLDMV/slothlet?style=for-the-badge&logo=codefactor&logoColor=white&labelColor=F44A6A
[codefactor_url]: https://www.codefactor.io/repository/github/cldmv/slothlet
[openssf scorecard]: https://img.shields.io/ossf-scorecard/github.com/CLDMV/slothlet?style=for-the-badge&label=OpenSSF%20Scorecard
[ossf_scorecard_url]: https://scorecard.dev/viewer/?uri=github.com/CLDMV/slothlet
[npms.io score]: https://img.shields.io/npms-io/final-score/%40cldmv%2Fslothlet?style=for-the-badge&logo=npms&logoColor=white&labelColor=0B5D57
[npms_url]: https://npms.io/search?q=%40cldmv%2Fslothlet
[npm downloads]: https://img.shields.io/npm/dm/%40cldmv%2Fslothlet.svg?style=for-the-badge&logo=npm&logoColor=white&labelColor=CB3837
[npm_downloads_url]: https://www.npmjs.com/package/@cldmv/slothlet
[github downloads]: https://img.shields.io/github/downloads/CLDMV/slothlet/total?style=for-the-badge&logo=github&logoColor=white&labelColor=181717
[github_downloads_url]: https://github.com/CLDMV/slothlet/releases
[npm unpacked size]: https://img.shields.io/npm/unpacked-size/%40cldmv%2Fslothlet.svg?style=for-the-badge&logo=npm&logoColor=white&labelColor=CB3837
[npm_size_url]: https://www.npmjs.com/package/@cldmv/slothlet
[repo size]: https://img.shields.io/github/repo-size/CLDMV/slothlet?style=for-the-badge&logo=github&logoColor=white&labelColor=181717
[repo_size_url]: https://github.com/CLDMV/slothlet
[github license]: https://img.shields.io/github/license/CLDMV/slothlet.svg?style=for-the-badge&logo=github&logoColor=white&labelColor=181717
[github_license_url]: https://github.com/CLDMV/slothlet/blob/HEAD/LICENSE
[npm license]: https://img.shields.io/npm/l/%40cldmv%2Fslothlet.svg?style=for-the-badge&logo=npm&logoColor=white&labelColor=CB3837
[npm_license_url]: https://www.npmjs.com/package/@cldmv/slothlet
[coverage]: https://img.shields.io/endpoint?url=https%3A%2F%2Fraw.githubusercontent.com%2FCLDMV%2Fslothlet%2Fbadges%2Fcoverage.json&style=for-the-badge&logo=vitest&logoColor=white
[coverage_url]: https://github.com/CLDMV/slothlet/blob/badges/coverage.json
[contributors]: https://img.shields.io/github/contributors/CLDMV/slothlet.svg?style=for-the-badge&logo=github&logoColor=white&labelColor=181717
[contributors_url]: https://github.com/CLDMV/slothlet/graphs/contributors
[sponsor shinrai]: https://img.shields.io/github/sponsors/shinrai?style=for-the-badge&logo=githubsponsors&logoColor=white&labelColor=EA4AAA&label=Sponsor
[sponsor_url]: https://github.com/sponsors/shinrai
