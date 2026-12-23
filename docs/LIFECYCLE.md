# Module Lifecycle

This document covers the lifecycle event system, module type inspection, and background materialization for lazy-mode optimization.

## Table of Contents

- [Lifecycle Events](#lifecycle-events)
- [Routines](#routines)
- [Module Type Inspection](#module-type-inspection)
- [Changes Before a Node Loads](#changes-before-a-node-loads)
- [Background Materialization](#background-materialization)
- [API Reference](#api-reference)

---

## Lifecycle Events

`api.slothlet.lifecycle` provides an EventEmitter-based system for monitoring module loading, reloading, and removal at runtime.

### Subscribing to Events

```javascript
// Standard EventEmitter pattern
api.slothlet.lifecycle.on("impl:created", (data) => {
	console.log(`Module loaded: ${data.path.join(".")}`);
});

// on() returns an unsubscribe function
const unsubscribe = api.slothlet.lifecycle.on("impl:changed", (data) => {
	console.log(`Module reloaded: ${data.path.join(".")} from ${data.source}`);
});

// Later, clean up
unsubscribe();
```

A subscriber registered from module code runs as that module and receives the event data only. It hears the events of its own module's removal, so it can clean up; once that removal is done its subscribers receive nothing more, and code the removed module kept cannot subscribe again.

### Unsubscribing

```javascript
const handler = (data) => console.log(data);
api.slothlet.lifecycle.on("impl:changed", handler);

// Remove specific handler
api.slothlet.lifecycle.off("impl:changed", handler);
```

### Construction-time subscription (`lifecycle` config option)

Subscribing via `api.slothlet.lifecycle.on(...)` only works **after** the api has been built, so events emitted during the cold-start build (init-time `impl:created`, `impl:warning`, …) have already fired by the time you can attach a handler. To observe those, pass a `lifecycle` map to `slothlet()`. Its handlers are registered on the lifecycle emitter **before** the api builds, so they catch initialization events — and, being ordinary subscribers, they keep receiving runtime events afterward too.

```javascript
const api = await slothlet({
	base: "./api",
	lifecycle: {
		// Event name → a handler, or an array of handlers.
		"impl:warning": (data) => console.warn(`[init] ${data.code}: ${data.message}`),
		"impl:error": [onError, auditError],
		"impl:created": (data) => registry.add(data.path.join("."))
	}
});
```

Any event name is accepted — the map is just a set of early subscriptions. The value must be a function or an array of functions; an invalid shape throws `INVALID_CONFIG` at construction.

---

## Events

### `impl:created`

Emitted when a module implementation is first placed on the composed api — during initial `slothlet()` startup or via `api.slothlet.api.add()`. It fires **post-placement**, once, for the contribution that actually owns the path: when two modules collide at one leaf, the event fires only for the winner, never for the contribution collision resolution discards. It carries the **wrapped** leaf on a stable public `impl` field — not a raw unwrapped callable, so a subscriber can identify and invoke the leaf without being handed a function that bypasses slothlet's context/permission wrapping, and without coupling to any internal wrapper handle.

**Event data:**

```javascript
{
	path: ["plugins", "auth"],       // API path as its segments
	impl: [Function],                // The wrapped callable on a stable public field (#433); null before a lazy wrapper materializes
	source: "create",                // "create" | "reload" | "materialize" | "runtime": the operation that caused the event
	module: "plugins_xyz789",        // Module identifier of the placed owner
	file: "/path/to/auth.mjs",       // Absolute source file path
	folder: "/path/to/plugins"       // Source folder
}
```

Every api path a lifecycle event reports is a segments array; join it (`data.path.join(".")`) for the dotted form.

`impl:created` is also emitted when a member is created on the api root at runtime: an assignment, `Object.defineProperty`, `Object.defineProperties`, `Reflect.set`, `Reflect.defineProperty`, `Object.assign`, `__defineGetter__` / `__defineSetter__`, a module's `self` or a root view. That event carries `source: "runtime"`, `file: null` and `folder: null`, and `module` is the module that owns the member once it is written (the writing module for module code, `null` for a member the host creates). `impl` is the value stored: the node an object or function is held as, or the primitive; a definition that creates the member without naming a value or an accessor (`{ enumerable: true, configurable: true }`) creates it holding `undefined`, as on a plain object, and is announced with `impl: undefined`. For an accessor member, `impl` is its getter function, or its setter when it has no getter, as the member holds them once the definition stands (a `{ set }` definition over a getter reports the getter); the accessor is never called to fill it in.

```javascript
api.slothlet.lifecycle.on("impl:created", (data) => console.log(data.path, data.source));
api.counter = 1; // ["counter"] "runtime"
Object.defineProperty(api, "now", { get: () => Date.now(), configurable: true }); // ["now"] "runtime", impl is the getter
```

Nothing is emitted for:

- a write into a member's own objects (`api.config.port = 81` changes `config`, not the root);
- a write that is refused (a permission rule throws, or the language answers `false` for a closed root or a read-only member);
- a definition that only changes the attributes of a member that is already there (`Object.seal`, `Object.freeze`, `{ enumerable: false }`);
- an assignment to an accessor member, which runs its setter and replaces nothing;
- a name with the framework's prefix, and the framework's own root names;
- a symbol key (`api[Symbol.for("tag")] = 1`);
- a write a full-isolation `run()` makes, which stays in that run's own view and leaves the instance's tree as it was.

> The **raw, unwrapped** `impl` field was removed in v3.16.x (#398): it exposed the module's raw callable, which a subscriber could invoke outside slothlet's enforced boundary. v3.18.0 (#433) restores `impl` as a stable public field carrying the **wrapped** callable, and drops the reserved internal `wrapper.____impl` handle from the **public** event entirely — read `data.impl` for the leaf's (wrapped) implementation; there is no public `wrapper` to reach into. (The internal tier still carries `wrapper` for the framework's own ownership / metadata / routine subscribers.) The event also fires only for the leaf actually placed on the tree, so a registry keyed off it no longer records a contribution that a later merge discards.

### `impl:changed`

Emitted when a placed module implementation is replaced - during `api.slothlet.api.reload()` or `api.slothlet.reload()` - and when a member of the api root is replaced or redefined at runtime (`source: "runtime"`, with the same fields and the same exceptions as a runtime `impl:created`). A module's write at the top of the api through `self` is announced once, by the runtime event: a node it puts back at its own path is announced as `impl:changed` where another value stood, and as `impl:created` where a delete left nothing, as the host's put-back is. A value written over itself changes nothing and announces nothing, whichever events are subscribed: the same node (`api.w = api.w`, `self.w = self.w`), or a primitive that is the same by `Object.is` (`api.n = 5` over `5`, `NaN` over `NaN`). `-0` written over `+0` is a change and is announced.

**Event data:** Same shape as `impl:created` (carries the wrapped callable on `impl`, no public `wrapper`; fires for the placed owner).

### `impl:collision`

Emitted when composing a module into the api **resolves a collision** at a path another module already contributed to — during initial `slothlet()` startup or via `api.slothlet.api.add()`. Where `impl:created` fires post-placement for the path **winner** only — so a leaf a merge discards is never announced — `impl:collision` fires for the collision itself and carries **both** writers, so a consumer can observe a silently dropped or shadowed leaf regardless of nesting, **including** a member folded into a self-named namespace node, which emits no `impl:created` for the loser at all.

**Event data:**

```javascript
{
	path: ["shared", "alpha"], // API path (segments) where the collision resolved
	resolution: "dropped",     // "dropped" | "replaced" | "merged"
	incoming: "storage_b",     // module id of the arriving writer
	owner: "storage_a",        // module id of the writer that already held the path
	kind: "value",             // "value" (leaf) | "namespace" (node)
	collision: "merge"         // "skip" | "warn" | "replace" | "merge" | "merge-replace"
}
```

`incoming` and `owner` are role-neutral — the arriving writer versus the prior holder — and `resolution` says which one lost:

| `resolution` | Meaning                                                                                                                 | Loser      |
| ------------ | ----------------------------------------------------------------------------------------------------------------------- | ---------- |
| `dropped`    | Incoming discarded, `owner` retained (a `merge`/`skip` value-leaf loss, or a member folded off a self-named namespace). | `incoming` |
| `replaced`   | Incoming won, existing shadowed (`replace` / `merge-replace`).                                                          | `owner`    |
| `merged`     | Two namespace nodes combined, both retained. Informational — the expected shared-mount case.                            | —          |

For a consumer diagnosing silent shadows (e.g. several first-class packages deliberately sharing one namespace), the actionable resolutions are `dropped` and `replaced`; `merged` is informational and filterable.

Worked example — package A owns `shared.*`; package B is composed into the same root:

```text
pkg_a/shared/shared.mjs    → shared (callable)      pkg_b/shared/shared.mjs    → shared
pkg_a/shared/alpha.mjs     → shared.alpha           pkg_b/shared/alpha.mjs     → shared.alpha      (collides)
pkg_a/shared/util/fmt.mjs  → shared.util.fmt        pkg_b/shared/beta.mjs      → shared.beta       (unique)
                                                    pkg_b/shared/util/fmt.mjs  → shared.util.fmt   (collides)
```

```javascript
api.slothlet.lifecycle.on("impl:collision", (d) => report(d));
await api.slothlet.api.add("", "/abs/pkg_b", { id: "pkg_b" });
// impl:collision fires (eager):
//   { path: ["shared", "alpha"],         resolution: "dropped", incoming: "pkg_b", owner: "pkg_a", kind: "value" }
//   { path: ["shared", "util"],          resolution: "merged",  incoming: "pkg_b", owner: "pkg_a", kind: "namespace" }
//   { path: ["shared", "util", "fmt"],   resolution: "dropped", incoming: "pkg_b", owner: "pkg_a", kind: "value" }
// shared.beta is unique — no event.
```

The event is **fire-and-forget**: like the other `impl:*` events its listeners are isolated (a throwing listener never affects the composition or the other listeners), and it fires synchronously at the collision-decision site, so a subscriber attached before the composing call observes every collision by the time that call resolves.

> **Lazy note.** In lazy mode a collision between two **materialized** leaves, and a top-level namespace merge, are reported at compose time as above. A collision between leaves _nested inside_ a still-lazy folder is resolved when that folder materializes (deferred adoption), and is surfaced there rather than at the enclosing `api.add()`. The routine-stacking case (`routines.stack`, where colliding contributions both run rather than one dropping the other) is an orthogonal execution concern reported through the routine system, not through this event.

### `impl:removed`

Emitted when a module is removed via `api.slothlet.api.remove()`, before its members are deleted, and when a member of the api root is deleted at runtime (`delete`, `Reflect.deleteProperty`, through a module's `self` or a root view), after the member is gone. The runtime event carries `source: "runtime"`, `file: null`, `folder: null`, `module` the module whose value is removed (the one that wrote the value standing at the key, `null` for a value the host wrote), and `impl` the value deleted (an accessor member's getter, or its setter when it has no getter). A delete that is refused, a delete of a key that is not there, and a delete a full-isolation `run()` makes announce nothing. A delete of a key an `api.slothlet.api.add()` placed succeeds and announces nothing (a later change refuses it, #1719): the key the add was made at, or a key holding it (`delete api.plugins` for an add at `plugins.extra`), each key an add at the root put on the root (`delete api.rootping` after `add("", …)` placed `rootping`), and the version tag a versioned add landed under (`delete api.v1`). A member put on the root at runtime is announced when it is deleted, whatever it holds and whoever made it: an alias of an added node (`api.alias = api.ext.box`), or a member an added module's own code created (`self.made = { … }`). Such a key stops being the add's once code writes another value over it: after `api.plug = { v: 9 }` (or `api.rootping = …`, `api.v1 = …`, by assignment or definition), `delete api.plug` is announced, naming the module that wrote the value deleted, whatever it wrote (an object, a primitive, a definition), never the add's module, which stays registered with its user metadata and routines. A member a full reload keeps (one that keeps the instance id included) is still named by the module that wrote it, and keeps the ownership entry the write gave that module, unless an add made while the reload runs merged into the object written. An assignment to an accessor member (`self.acc = 3` over `{ get, set }`) only runs its setter and writes no value over it: its delete still names the module that defined the accessor, or `null` when the host did. A definition that changes only what the member's attributes say (an `Object.defineProperty(api, "made", { enumerable: false })` over a member module code wrote) holds the same value but re-attributes the record to whoever defined it, so a later delete names the definer; a set that writes the same value back over the member keeps the writer it named. A path or module-id reload that puts a module's value back at the member (`api.slothlet.api.reload("seed")` after module code wrote `self.seed = { … }`) makes the value that module's again: its delete names that module, or, on a key an add placed, announces nothing, as the delete of any key holding the add's value does. A write still standing, by the host or by any module, keeps its writer and the writer's ownership entry through a reload that rebuilds only another module's part of the member: its delete names that writer, and so it does when code changes what the written object holds while the reload runs (`api.seed.extra = 1`). A reload that puts its module's members into the object the write stored (a member it did not hold), or into an object that object holds (`api.seed = { sub: { q: 1 } }` before a reload that puts its `seed.sub.a` there), takes the write away, as one that puts the module's value back does. A change made while a path or module-id reload runs (an assignment, a definition or a delete, by the host or by module code, at the very member the reload rebuilds as at any other) stands after the reload, as one made while a full reload runs does, and the delete names the writer of the later value. Once the module that wrote a member is removed, the delete no longer names it: it names whoever else wrote the value standing, or `null`. The write itself is announced with `impl:changed` naming the writing module for module code, and the add's module for a write the host makes, for an add at the root as for a plain or versioned add. Only a write made after the add began placing the key counts, a write made before the add returns included, and so does one made while the add places the key, even when the add then merges into the object written: a member the host wrote before an add merged into it (`api.cfg = { … }; await api.slothlet.api.add("cfg", …)`) holds the add's members, and its delete announces nothing. A module whose write the add merged into gives up the ownership entry its write added at the key, as it does when a reload puts its module's members into the object written. A key the folder of an add at the root gains before a reload is one the add placed from then on.

**Event data:**

```javascript
{
	path: ["plugins", "oldModule"],   // API path (segments) being removed
	impl: [Function],                 // The implementation being removed (a module's subscriber gets its own view of it)
	source: "remove",                 // The operation that caused the event
	module: "plugins_old123",         // Module identifier of the removed implementation
	file: "/path/to/oldModule.mjs",   // Absolute source file path
	folder: "/path/to/plugins"        // Source folder
}
```

### `impl:warning`

Emitted for a **non-throwing** diagnostic warning — a condition slothlet handled and continued past, both at runtime (e.g. a synthetic `api.slothlet.api.add()` whose default export cannot be placed at the root) and during cold-start initialization (e.g. multiple root-level default exports, or a user API that shadows the reserved `slothlet` property). The event is **additive**: it always fires, independent of the `silent` config — `silent` gates only slothlet's own `console.warn` output (consistently across every warning site, runtime and init-time alike), never event delivery. So under `silent: true` the console stays quiet while `impl:warning` subscribers still observe every diagnostic. Init-time configuration that is genuinely invalid still **throws** — only non-throwing warnings emit this event.

**Event data:**

```javascript
{
	path: [],                                // Where the mutation was attempted ([] for the root)
	code: "WARNING_INLINE_ROOT_COLLISION",   // The i18n diagnostic code
	message: "Inline content at the API root…", // Already-translated human-readable message
	source: "add",                           // The operation: "add" | "reload" | "build" | "mount"
	details: { name: "greet" },              // Structured details of the diagnostic (the same keys an error's details use)
	module: "plugins_xyz789"                 // Module identifier, when one is in scope
}
```

```javascript
// Programmatic observers work even when console output is suppressed (silent: true).
api.slothlet.lifecycle.on("impl:warning", (data) => {
	console.log(`[${data.source}] ${data.code}: ${data.message}`);
});
```

### `impl:error`

Emitted for a **non-throwing** runtime error — a failure slothlet caught and continued past without throwing (for example, a hot-reload merge that cannot combine a primitive with an incoming module and so keeps the existing value and rejects the mutation). Like `impl:warning`, it fires regardless of `silent`. It carries the same payload as `impl:warning` plus an `error` field with the originating `Error` / `SlothletError`.

**Event data:**

```javascript
{
	path: ["plugins", "count"],
	code: "WARNING_COLLISION_MERGE_PRIMITIVES",
	message: "Cannot merge into primitive value…",
	source: "add",
	details: { path: ["plugins", "count"] },
	module: "plugins_xyz789",
	error: SlothletError                     // The originating (non-thrown) error
}
```

```javascript
api.slothlet.lifecycle.on("impl:error", (data) => {
	console.warn(`Handled runtime error at ${data.path.join(".")}:`, data.error);
});
```

### `materialized:complete`

Emitted when all lazy-mode modules have been materialized. Requires `loader.materialize` to be on (`true` or a function); without it nothing loads in the background and the event never fires. To be told without subscribing, give `loader.materialize` a function (see [A callback when everything is loaded](#a-callback-when-everything-is-loaded)).

**Event data:**

```javascript
{
	total: 15,             // Total modules materialized
	at: 1708012345         // When it completed (the instance clock, ms)
}
```

---

## Instance Events

Four events mark an instance coming up, going down, and being replaced by [`api.slothlet.restart()`](RELOAD.md#apislothletrestart). A restart emits all four, in this order:

| Order | Event       | Emitted on   | Fires when                                                                                                                    |
| ----- | ----------- | ------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| 1     | `restart`   | old instance | `restart()` begins — before anything is torn down                                                                             |
| 2     | `shutdown`  | old instance | internal teardown begins (after `mode: "shutdown"` routines and the root `shutdown` hook have run), while the api is still up |
| 3     | `init`      | new instance | the new instance has finished building, including `mode: "startup"` routines                                                  |
| 4     | `restarted` | new instance | the new instance is live behind the same `api` reference and held references have been re-pointed at it                       |

`shutdown` and `init` are not restart-specific: `shutdown` fires on every teardown (`api.shutdown()`, `api.slothlet.shutdown()`, `api.destroy()`), and `init` fires when `slothlet()` finishes the cold start. A `reload()` of a live instance is the same instance re-reading its modules, so it emits neither. A `reload()` of an instance that has shut down brings it back: once the new copy is in place it emits `init` with `reload: true`, so subscribers that released what they held at `shutdown` know it is up again. A reload that fails leaves the instance shut down and emits nothing.

**Event data:**

```javascript
// restart
{ instance: "slothlet_…" }                                      // the instance being replaced
// shutdown
{ instance: "slothlet_…", restart: true }                       // restart: false for a plain shutdown
// init
{ instance: "slothlet_…", restart: true }                       // restart: false for the cold start
{ instance: "slothlet_…", restart: false, reload: true }         // a reload() that brought a shut-down instance back
// restarted
{ instance: "slothlet_…", previous: "slothlet_…" }
```

**Who receives them.** Each event reaches the subscribers of the instance it is emitted on. A restart builds the new instance from the original config and carries nothing runtime over, so:

- Handlers declared in the [`lifecycle` config option](#construction-time-subscription-lifecycle-config-option) receive **all four** — they are subscribed on the old instance and subscribed again on the new one, because the new one is built from the same config. The same handlers receive `init` at the cold start too.
- Handlers added at runtime with `api.slothlet.lifecycle.on(...)` belong to the old instance: they receive `restart` and `shutdown`, then are dropped with it. They never see `init` or `restarted`, nor any later event.

**After `shutdown`.** A `shutdown` subscriber still runs while the api is up, so it can read the context. Once the teardown finishes, the instance's context is gone: `api.slothlet.context.get()` and `set()` throw `INSTANCE_SHUT_DOWN` (see [CONTEXT-PROPAGATION.md](CONTEXT-PROPAGATION.md#apislothletcontextsetkey-value--setobject)) until a `restart()` brings the instance back. The calls that need a loaded instance, `api.slothlet.api.add()`, `remove()` and `reload()` and `api.slothlet.diag.api()`, throw `INSTANCE_SHUT_DOWN` too; an instance that never loaded gets `INSTANCE_NOT_LOADED`. `restart()` still runs a shut-down instance again.

**An instance dropped without `shutdown()`.** Once nothing holds its api any more, the instance is garbage collected like any other object, and what slothlet keeps for it process-wide goes with it: its context store is cleared, its capability check stops, and the built-ins patched while it was up are put back once no other instance of any copy holds them. Nothing of the instance runs then: no `shutdown` event, no `shutdown` routine, no root `shutdown` hook. Call `shutdown()` when that teardown matters. When the collection happens is up to the garbage collector.

**Patched built-ins across a reload or a restart.** The wrappers slothlet puts on built-ins while an instance is up (the brand-checked members in [BUILTINS.md](BUILTINS.md), and the entry points under [Built-in Capabilities](PERMISSIONS.md#built-in-capabilities)) are held by every instance and come off with the last one. A reload holds them under the new instance ID before it lets go of the old one, and a restart holds them from before the old instance is torn down until the new instance has loaded, so nothing comes off and goes back on in between. The capability checks themselves belong to an instance: between the old instance's teardown and the new instance's load none is registered, so a function constructor or `vm` call that code still running from the old instance makes in that window is not checked, as when no instance is up.

**Memory after `shutdown`.** A shut-down instance is garbage collected once nothing in your own code holds its `api`. Each instance does leave about 0.8 MB behind in Node's module cache: every instance imports its own copy of the api files (as `?slothlet_instance=…` URLs) so their module-level state stays separate, and Node never unloads an ES module. That cost is per instance created, not a leak, and only matters to a process that creates and drops many instances.
To act once a restart has completed, either declare a `restarted` (or `init`) handler in the `lifecycle` config option, or simply await the call — `await api.slothlet.restart()` resolves after `restarted` has been emitted.

```javascript
const api = await slothlet({
	base: "./api",
	lifecycle: {
		restart: ({ instance }) => log(`restarting ${instance}`),
		restarted: ({ instance, previous }) => log(`${previous} → ${instance}`)
	}
});

await api.slothlet.restart();
```

---

## Module Discovery Events

These fire from the module discovery + mount pipeline at `api.slothlet.api.modules.*` (see the dedicated module discovery docs for the full surface). They observe both the discovery phase and the per-module mount phase.

### `modules:discover-start`

Emitted at the start of every `discover()` call (including the lazy-trigger call from `modules.add(name)` when the cache is empty, and the chained call inside `modules.add()`).

**Event data:**

```javascript
{
	root: "/path/to/scan/root",      // options.root as given (string | string[])
	options: { /* the full discover() options object */ }
}
```

### `modules:discover-complete`

Emitted after `discover()` finishes walking the filesystem and replaces the discovery cache.

**Event data:**

```javascript
{
	found: [ /* DiscoverResult[] in walk order */ ],
	stale: [ /* MountResult[] of modules mounted previously but not in the new cache */ ]
}
```

The `stale` array enables S3b reconciliation — the host can iterate it and call `modules.remove()` on each to unmount packages that have been uninstalled from disk.

### `modules:mount-start`

Emitted at the start of a `modules.add()` mount phase (one module, a batch, or a discover run).

**Event data:**

```javascript
{
	items: [ /* (string | DiscoverResult)[] — the input list */ ],
	options: { /* the full options object: collision, failure, concurrency, etc. */ }
}
```

### `modules:mount-complete`

Emitted once **per successfully mounted module**, immediately after the underlying `api.add()` resolves. Fires up to N times for `modules.add` with N items — once per item that mounted cleanly. Failed mounts emit nothing on this channel. Whether failures surface elsewhere depends on `failure`:

- **`failure: "best-effort"`** — every prior-success `modules:mount-complete` event still fires, plus the final `modules:loaded` payload carries a `failed[]` aggregate of every failure.
- **`failure: "throw"` (default)** — every successful mount BEFORE the failing one still fires `modules:mount-complete`; the failure throws synchronously and `modules:loaded` is NOT emitted (see below).
- **`failure: "rollback"`** — same as `throw`: prior successes' `modules:mount-complete` events still fired (they happened before the failure was known), then the failure triggers rollback + throws without emitting `modules:loaded`. Subscribers needing rollback awareness should listen for the thrown SlothletError, not for any lifecycle event.

**Event data:**

```javascript
{
	package: "@org/some-module",     // package name from package.json
	version: "1.4.2",                // semver from package.json
	mount: ["drivers", "foo"],       // effective mount (segments); versioned (e.g. ["v1", "drivers", "foo"]) when multi-version routing applied
	module: "drivers.foo_abc123"     // module id returned by the underlying api.add()
}
```

Under `concurrency > 1` event order tracks **completion order**, not start order. Hosts that need strictly-ordered mount events must use the default `concurrency: 1` (serial).

### `modules:loaded`

Emitted after the helper's entire async chain settles. Fires **exactly once on the happy path** — at the end of every `modules.add` call that returns normally. Does **NOT** fire when the call throws:

- **`failure: "throw"` (default)** — fires only if every mount succeeded. The first failure rethrows synchronously and skips this emit.
- **`failure: "rollback"`** — fires only if every mount succeeded. Any failure triggers a best-effort rollback and rethrows; this emit is skipped.
- **`failure: "best-effort"`** — always fires; the payload includes the `failed[]` aggregate alongside `mounted[]`.

Hosts that need a "settled regardless of outcome" signal should either use `best-effort` and inspect `failed[]`, or wrap the call in their own try/catch.

**Event data:**

```javascript
{
	mounted: [ /* MountResult[] for every successful mount */ ],
	failed?: [ /* FailureEntry[] with { item, error } — only present when failure was "best-effort" */ ]
}
```

Useful as a "module system is ready" signal for hosts that gate downstream work on the discovery + mount cycle completing.

---

## Use Cases

### Loading Indicators

```javascript
const api = await slothlet({
	base: "./api",
	mode: "lazy",
	loader: { materialize: true }
});

showLoadingSpinner();

api.slothlet.lifecycle.on("materialized:complete", () => {
	hideLoadingSpinner();
});
```

### Hot Reload Notifications

```javascript
api.slothlet.lifecycle.on("impl:changed", (data) => {
	notifyUser(`Module ${data.path.join(".")} was reloaded`);
});
```

### Module Registry

```javascript
const moduleRegistry = new Map();

api.slothlet.lifecycle.on("impl:created", (data) => {
	moduleRegistry.set(data.path.join("."), {
		module: data.module,
		file: data.file,
		loadedAt: Date.now()
	});
});

api.slothlet.lifecycle.on("impl:removed", (data) => {
	moduleRegistry.delete(data.path.join("."));
});
```

Because `impl:created` fires post-placement for the winning contribution only (#398), a registry built this way records the module that actually owns each path — not a contribution a later collision discards. If you need the leaf's implementation in the registry, read `data.impl` (the wrapped leaf, #433), never a raw callable.

---

## Routines

A **routine** is a named cross-module runnable: every mounted module that exports a function matching a configured routine name is stacked into one callable at its exact composed api path, plus a root cascade that runs every matching contribution anywhere. This solves a gap ordinary composition leaves open — when a coordinator and its contributors all mount into the same namespace (e.g. several packages each contributing to `self.auth`), an ordinary leaf named `initialize` recursive-merges to a single first-writer and silently drops every other contributor. A configured routine name stacks them instead.

Routines are not hooks (`api.slothlet.hook.*` intercepts calls), not phases (a hook's before/primary/after phases, or module discovery's own phases), and not the `impl:*` lifecycle event emitter (`api.slothlet.lifecycle`). They compose with all three — a routine contributor is an ordinary exported function, discoverable like any other leaf and callable directly in addition to being stacked. To run nested `shutdown`/`destroy` leaves anywhere in the tree, see [Nested `shutdown`/`destroy` leaves anywhere in the tree](#nested-shutdowndestroy-leaves-anywhere-in-the-tree) below.

### Configuring routines

```javascript
const api = await slothlet({ base: "./api", routines: { entries: [...slothlet.defaults.routines, "launch"] } });
```

Slothlet ships two built-in defaults, exposed as `slothlet.defaults.routines`:

| Name         | Mode         |
| ------------ | ------------ |
| `initialize` | `"startup"`  |
| `shutdown`   | `"shutdown"` |

Passing `routines` at all **replaces** the built-ins — that is the off switch:

```javascript
slothlet({ base: "./api", routines: { entries: [...slothlet.defaults.routines, "launch"] } }); // extend the defaults
slothlet({ base: "./api", routines: { entries: ["launch"] } }); // REPLACE — no initialize/shutdown
slothlet({ base: "./api", routines: { entries: [] } }); // disable every routine
slothlet({ base: "./api" }); // omit routines — keeps the built-in defaults
```

`slothlet.defaults.routines` is frozen (at every level) and derived from the exact constant the runtime reads — spread it to extend, or filter it to drop one default while keeping the other:

```javascript
slothlet.defaults.routines.filter((r) => r.name !== "shutdown"); // keep initialize, drop shutdown
```

Each array entry normalizes to `{ name, mode, recursive, order, cascade }`:

| Entry form                                      | Normalizes to                                                                            |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `"launch"`                                      | `{ name: "launch", mode: "manual", recursive: false, order: "mount", cascade: true }`    |
| `"prefetch:startup"`                            | `{ name: "prefetch", mode: "startup", recursive: false, order: "mount", cascade: true }` |
| `{ name: "warmup" }`                            | `{ name: "warmup", mode: "manual", recursive: false, order: "mount", cascade: true }`    |
| `{ name, mode?, recursive?, order?, cascade? }` | `mode`/`recursive`/`order`/`cascade` default as shown; everything else used verbatim     |

`recursive`, `order`, and `cascade` are only settable via the object form — the string shorthands always mean `recursive: false`, `cascade: true`, `order` defaulted by mode (see below). `cascade: false` suppresses the root run-all cascade for a per-entity routine — see [Per-entity routines](#per-entity-routines-cascade-false-forkey-and-contributors) below.

`mode` controls how a routine fires:

- **`"startup"`** — runs once, as the final awaited step of composition. `await slothlet(...)` resolves only after every `"startup"` routine's cascade completes.
- **`"shutdown"`** — runs on dispose, via the existing teardown path (`api.shutdown()` and `api.slothlet.shutdown()` both trigger it) — not a competing `self.shutdown` property.
- **`"destroy"`** — runs from `api.destroy()` specifically. `"shutdown"`-mode routines still also run as part of `destroy()` (it calls the root `shutdown()` internally) — `"destroy"` mode is for a routine meant to fire on `destroy()` only.

**Permissions.** With a `permissions` config, a default routine's root path (`api.initialize()`, `api.shutdown()`) is host-only while that default is in the effective `routines` config; renamed, replaced or removed defaults leave the root paths as plain routines governed by the host's own rules. Even with `routines: []`, the top-level `api.shutdown()` / `api.destroy()` still run the root shutdown hook and tear the instance down, so a host that drops the defaults and wants modules kept away from teardown adds its own deny rules on `shutdown` / `destroy`. See [PERMISSIONS.md](PERMISSIONS.md#lifecycle-methods-and-default-routines--host-only).

- **`"manual"`** (default when omitted) — never runs automatically; the host calls it explicitly.

Every mode's wrapping happens unconditionally — `self.<path>()` is always directly callable regardless of mode. The _automatic_ firing at the mode's trigger point (compose end for `startup`, dispose for `shutdown`/`destroy`) is gated by [`routines.auto`](#routinesauto) (`true` by default). Whether **more than one** contributor at the same exact api path actually runs is a separate, independent question — see [`routines.stack`](#routinesstack) below; by default every contributor at that path runs, in mount order.

### Name matching: bare, mount-relative, recursive, or root-anchored

A routine's `name` is resolved **relative to a mount point** by default — a mount point being either a top-level entry from the initial `dir` scan, or the target of an explicit `api.slothlet.api.add(mountPath, ...)` call. This, not "anywhere in the tree," is the default matching scope. A mount-relative name is compiled via the **same glob engine** (`compilePattern()`, `helpers/pattern-matcher.mjs` — `*`, `**`, `{}`, `!`) as a `^`-anchored one; the only difference is what it's matched against — a mount-relative name is matched against the path **relative to its own mount**, a `^`-anchored name against the **full absolute api path**. So `"admin.*"` is a perfectly valid (if unusual) mount-relative name, matching every direct child of `admin` within each mount — glob syntax isn't reserved for `^`-anchored names, it's just that a plain identifier like `"admin.initialize"` happens to compile to a pattern that matches only itself:

| Name form                                                                                                  | Resolves against                                                                                          | Lazy-mode materialization cost                                                                                                                                                                                                                                                                                                        |
| ---------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Bare, e.g. `"initialize"`                                                                                  | Each mount's own top level only                                                                           | Only the node it names at each mount's top level: the node is always built, but a lazy node's own value (a callable folder's function) is loaded before the routine runs, or before its cascade takes that node's place at the root                                                                                                   |
| Dotted, mount-relative (`recursive: false`, default), e.g. `"admin.initialize"`, `"admin.*"`, `"a{a,b}.*"` | The pattern's matches within each mount, relative to that mount                                           | Only what each `.`-segment actually requires: a literal segment resolves that one child; a single-level wildcard (`*`/`?`) enumerates just its own level; `{}` expands into concrete alternatives up front (`"a{a,b}.*"` walks only `aa`/`ab`, never a sibling `ac`) — none of these touch a sibling subtree the pattern doesn't name |
| Dotted, mount-relative, containing `**` (`recursive: false`), e.g. `"admin.**"`                            | Every depth under wherever the pattern's literal/wildcard prefix narrows to                               | That prefix's own subtree, in full — but never a sibling of that prefix (`"admin.**"` walks all of `admin`, never an unrelated `quiet` under the same mount)                                                                                                                                                                          |
| Mount-relative, `recursive: true`, or a `!`-negated name                                                   | The name at any depth within each mount's own subtree (`recursive: true`), or a computed complement (`!`) | That mount's entire subtree — unbounded from the mount's own root, not from any narrowing prefix                                                                                                                                                                                                                                      |
| Root-anchored (`^` prefix), e.g. `"^ext.*.initialize"`                                                     | The full absolute api path, crossing mount boundaries                                                     | The entire composed tree (not mount-scoped at all)                                                                                                                                                                                                                                                                                    |

A `**` that is a whole segment matches any number of segments, none included, as in hooks and permission rules: `"admin.**"` also matches a function at `admin` itself, and `"^ext.**.initialize"` also matches `ext.initialize`.

`recursive` has no effect on a `^`-anchored name — that form already expresses depth directly via `*` vs `**` in the pattern.

The lazy-mode cost is precisely scoped to what the configured pattern actually requires — never a blanket "routines + lazy mode = eager everything." A `^`-anchored or `recursive: true` cascade forces materialization immediately before it runs (at `startup`'s compose-end step, or at `shutdown`/`destroy` dispose time), not proactively at every compose — this is the one documented crux of combining lazy mode with a non-bare routine name.

### Module side

Any file composed into a mount can export a routine name as an ordinary function:

```javascript
// any file under a mount's own top level:
export function initialize() {
	/* self.* is fully composed here */
}
export function shutdown() {
	/* teardown */
}
```

A routine name is just an ordinary export otherwise — it can sit alongside normal leaves in the same file, and stays directly callable on its own in addition to being folded into its path's stack.

### Stacking and the root cascade

At any exact composed api path where a mounted module's contribution resolves, `self.<path>` is that contribution's callable. When **[`routines.stack`](#routinesstack) is `true`** (the default) and more than one module's contribution resolves to the identical api path, `self.<path>` becomes **one callable** that runs every contributor's function in registration order, sequentially, awaiting each — instead of just the single module that would otherwise win the path under the instance's collision mode:

```javascript
// package A mounts at ["auth"], package B mounts at ["auth"] too — both export `initialize`
const api = await slothlet({ base: "./api" });
await api.slothlet.api.add(["auth"], "./plugins/auth-core/api");
await api.slothlet.api.add(["auth"], "./plugins/auth-audit/api");

await api.auth.initialize(); // runs auth-core's initialize, then auth-audit's — both, in mount order
```

With `routines.stack: false`, the same setup runs only whichever contribution actually owns `auth.initialize` on the real composed tree — the other module's contribution is never invoked, matching ordinary (non-routine) collision behavior everywhere else in the framework.

Slothlet also generates a **root cascade** for each configured routine — `api.<name>()` (equivalently `self.<name>()` inside a module; a dotted or `^`-prefixed name is reachable via bracket notation, e.g. `api["admin.initialize"]`) — that runs every matching contribution, grouped by exact path, the groups ordered per the routine's `order`. The cascade is installed **only** at the root `api.<name>` — it is not mirrored onto the `api.slothlet.*` control namespace (the `shutdown`/`destroy` dispose builtins, which do live at `api.slothlet.shutdown`/`destroy`, are a separate framework surface). Contributions at distinct paths are always unconditional; a group whose contributors collide at the identical path follows the same `routines.stack` rule described above — all of them run together with `routines.stack: true` (the default); with `false` just the current owner at that path runs:

- **`order: "mount"`** (default for `startup`/`manual`) — groups run in first-appearance registration order.
- **`order: "depth"`** (default for `shutdown`/`destroy`) — groups run deepest-path-first; contributors colliding at the identical path still run in registration order relative to each other, since depth can't distinguish those.

```javascript
await api.initialize(); // runs every matching "initialize" contribution, in that routine's order
```

A later `api.slothlet.api.add()` re-derives every stacked callable (new contributors join it), but does not re-fire a `"startup"` routine — those run exactly once, at the end of the initial compose.

### Per-entity routines: `cascade: false`, `.for(key)`, and `.contributors`

The root cascade is a **run-all**: `api.<name>()` fires every matching contribution. That is exactly wrong for a **per-entity** lifecycle — a namespace co-owned by several first-class packages, each contributing its own function at the _same_ leaf, where the host must invoke **exactly one** contributor (the one belonging to the entity being activated), never all of them. Two config-level controls cover that:

- **`cascade: false`** on a routine entry (default `true`) — do not create the root `api.<name>()` run-all cascade at all. Use it when a run-all would be a bug.
- **`api.<path>.<name>.for(key)`** — invoke the single contributor whose **moduleID** is `key`, run in that contributor's own extent + identity (ambient `self.*` and permission checks resolve against _that_ contributor), with the call's arguments passed straight through. It deliberately **bypasses the `routines.stack` owner-filter**: selecting a specific co-owner is the whole point, so a contributor that would lose the shared-path collision still runs when addressed by key. An unknown `key` throws `INVALID_ARGUMENT`.
- **`api.<path>.<name>.contributors`** — the moduleIDs present at that stacked path, in registration order, so a host can discover which co-owners it may address (symmetry with `versioning.list(path)`).

Worked example — two packages co-own `self.storage`, each with its own `activate` at `self.storage.activate` (moduleIDs `"A"` and `"B"`):

```javascript
const api = await slothlet({
	base: "./api",
	routines: {
		entries: [
			{ name: "activate", mode: "manual", cascade: false },
			{ name: "deactivate", mode: "manual", cascade: false }
		]
	}
});

api.activate; // → undefined        (no run-all cascade — cascade:false)
api.storage.activate.contributors; // → ["A", "B"]       (discover the co-owners)
await api.storage.activate.for("A")(ctx); // runs ONLY A.activate(ctx),   in A's extent + identity
await api.storage.activate.for("B")(id, text); // runs ONLY B.activate(id, text), in B's extent + identity
await api.storage.deactivate.for("B")(ctx); // runs ONLY B.deactivate(ctx)
```

`.for(key)` narrows _which_ contributor and returns its callable; the call after it supplies _what args_, positionally — `api.storage.activate("x")` (the base stacked callable) still runs every contributor at the path with `("x")`, while `api.storage.activate.for("B")("x")` runs only `B` with `("x")`. The selector must precede the invocation: `activate.for("B")(args)`, never `activate(args).for("B")`.

### Execution extent

Every contribution runs **exactly as if it had been called directly** — inside the instance's own extent, attributed to its own module's wrapper. So ambient `self.*` inside a routine body resolves, and a permission check on a `self.*` call is evaluated against the contributing module's identity, never a shared slot or the instance root. This holds whether the contribution is invoked per-path (`api.<path>.<name>()`) or through the root cascade (`api.<name>()`), so a cascade needs no `api.slothlet.context.run(...)` wrap to make `self.*` resolve. A routine fans a call out to every matching contribution without changing the semantics of any one of them. (Fixed in v3.16.2: the root cascade previously ran contributors with no active extent, so a contributor reaching `self.*` threw `CONTEXT_NOT_ACTIVE_SELF` — see [#394](https://github.com/CLDMV/slothlet/pull/394).)

### Errors: best-effort, aggregated

A contributor that throws does **not** stop the rest of the chain — every contributor still gets a chance to run, mirroring the framework's existing best-effort conventions and the dispose path this replaces. Each failure is individually attributed; if any occurred, once everything has run, one aggregate `SlothletError` (`ROUTINE_FAILED`) is thrown:

```javascript
try {
	await api.auth.initialize();
} catch (error) {
	// error.code === "ROUTINE_FAILED"
	// error.details.count === 2                                // total failures
	// error.details.failures === [{ path, module, error }, ...]  // every failure, in order (path as segments)
	// error.details.path / .module                              // the FIRST failure, for quick access
	// error.cause is the first failure's own thrown error
}
```

### `routines.auto`

**Type**: `boolean` · **Default**: `true`

`startup`-mode routines run at compose end (`await slothlet(...)` resolves after them) and `shutdown`/`destroy`-mode routines run at dispose. With the default entries, every mount's top-level `initialize` export runs at startup and every mount's top-level `shutdown` export runs at shutdown. Every configured routine is stacked and directly callable whatever this is set to; set `false` to turn the automatic firing off and call the routines yourself.

#### Root `shutdown`/`destroy` exports at teardown

A function exported at the api root as `shutdown` or `destroy` is also the root teardown hook. Each teardown entry point calls it at most once:

| Entry point               | `routines.auto: true`                                                                                              | `routines.auto: false`                                                      |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------- |
| `api.shutdown()`          | Runs the `shutdown`-mode routines; the root `shutdown` export runs once, as a routine contribution                 | Calls the root `shutdown` export once, as the hook                          |
| `api.destroy()`           | Runs the `destroy`-mode routines, then `api.shutdown()`; each root export runs once                                | Calls the root `destroy` export, then the root `shutdown` export, once each |
| `api.slothlet.shutdown()` | Runs the `shutdown`-mode routines; the root `shutdown` export runs once, as a routine contribution                 | **Framework-only: never calls the root `shutdown` export**                  |
| `api.slothlet.restart()`  | Tears the old instance down like `api.shutdown()`; the root `shutdown` export runs once, as a routine contribution | Calls the root `shutdown` export once, as the hook                          |

`api.slothlet.shutdown()` is the framework's own teardown. It runs the `shutdown`-mode routines (so with `routines.auto: true` a root `shutdown` export runs as a contribution), but it never calls the root hooks itself. With `routines.auto: false` it releases the instance without running any module code; use `api.shutdown()` when the root `shutdown` export must run.

A teardown asked for inside a `run()` / `scope()` — `api.shutdown()`, `api.destroy()`, `api.slothlet.shutdown()` or `api.slothlet.restart()` — is refused with `RUN_LIFECYCLE_REFUSED`: a run is a snapshot of the instance as of its start, and it does not tear a copy of it down (see [RELOAD.md](RELOAD.md#calls-during-a-full-reload-and-after-one-fails)). The host asks for the teardown outside the run.

### `routines.stack`

**Type**: `boolean` · **Default**: `true`

Whether two or more modules' contributions colliding at the exact same composed api path all run (the default, in mount order), or only the single contribution that actually owns that path (per the instance's `api.collision.mode`) runs. Set `false` to match ordinary (non-routine) collision behavior, where a colliding key resolves to one winner.

This is **deliberately independent of the collision mode** — it is its own flag, not a side effect of `merge`/`replace`/any other collision mode. With `routines.stack: false`, a module that loses a collision, under any collision mode, does not run via the routine system (see [Stacking and the root cascade](#stacking-and-the-root-cascade) above for the mechanics and an example).

The root cascade (`api.<name>()`) runs every matching contribution across **distinct** api paths regardless of this flag. Where two or more contributions land on the **identical** api path, the cascade applies the same `routines.stack` filtering a direct call at that path would: every contributor at that shared path runs by default, and only the current owner's contribution runs there when `routines.stack: false`.

### Nested `shutdown`/`destroy` leaves anywhere in the tree

To run a literally-named `shutdown`/`destroy` leaf anywhere in the tree, crossing every mount boundary, deepest first, configure root-anchored routines in place of the default `shutdown` one:

```javascript
const api = await slothlet({
	base: "./api",
	routines: {
		entries: [
			{ name: "initialize", mode: "startup" },
			{ name: "^**.shutdown", mode: "shutdown", order: "depth" },
			{ name: "^**.destroy", mode: "destroy", order: "depth" }
		]
	}
});
```

Keep the mount-relative `shutdown` default out of the list: a root-anchored routine of the same mode already matches everything it would, and keeping both would invoke the same contributor twice.

---

## Module Type Inspection

In eager mode, `typeof api.math` reflects the underlying type (`"object"` for object exports, `"function"` for function exports). In **lazy mode a node that has not loaded yet** is always a function, because a Proxy's form is fixed when it is made and a folder may turn out callable: `typeof` returns `"function"` until the node loads. Once it has loaded, a node holding no function is rebuilt on the form eager gives it, so `typeof api.math` is `"object"`, `Function.prototype.toString` refuses it and calling it throws a `TypeError`, as in eager mode. A reference taken before the load (`const math = api.math`) keeps the function form and reads through to the loaded node; calling or constructing it throws the `TypeError` eager's node throws, with no `code`, named for the node's path (`api.math is not a function`, `api.math is not a constructor`). Read the node again, or take it from `await api.math`, to get the loaded form.

Use `api.slothlet.node(target).type` and the `api.slothlet.types` symbols to check a node's state without depending on whether it has loaded.

### `node(target).type`

```javascript
const api = await slothlet({ base: "./api", mode: "lazy" });

// Before the node loads, typeof is "function" in lazy mode (proxy target)
console.log(typeof api.math); // "function" - even if math module exports an object
// once loaded: typeof (await api.math) === "object" for an object export

// node().type reports the node's state, then its kind
console.log(api.slothlet.node(api.math).type); // api.slothlet.types.UNMATERIALIZED  (not loaded yet)
// api.slothlet.types.IN_FLIGHT        (loading)
// "namespace"                         (loaded, a node with members)
// "function"                          (loaded, a callable with no members)
// "data"                              (loaded, a plain value)
```

Reading the report never starts loading a lazy node; reading or calling a member of it does.

### `api.slothlet.types` symbols

| Symbol                              | Meaning                                            |
| ----------------------------------- | -------------------------------------------------- |
| `api.slothlet.types.UNMATERIALIZED` | Module not yet loaded; materialization not started |
| `api.slothlet.types.IN_FLIGHT`      | Materialization in progress                        |

Once materialized, `type` is `"function"`, `"data"` or `"namespace"`, and `callable` says whether the node can be called (a callable folder is a `"namespace"` with `callable: true`).

```javascript
import slothlet from "@cldmv/slothlet";

const api = await slothlet({ base: "./api", mode: "lazy" });

const { UNMATERIALIZED, IN_FLIGHT } = api.slothlet.types;
const { type } = api.slothlet.node(api.math);

if (type === UNMATERIALIZED) {
	console.log("Not loaded yet");
} else if (type === IN_FLIGHT) {
	console.log("Loading...");
} else {
	console.log("Loaded, type:", type); // "namespace", "function" or "data"
}
```

### A kept folder that loads as a primitive

A folder whose only file is named like it and exports a primitive by default (`zz/count/count.mjs` with `export default 7`) reads as that value once loaded. A reference to the folder's node taken before it loaded is an object, and JavaScript cannot turn an object into a primitive, so that reference stays an object: `typeof kept` is `"function"` and `kept === 7` is false. Everything else answers as the value: `await kept` gives `7`, `kept.valueOf()`, `String(kept)`, `` `${kept}` ``, `kept + 1`, `kept == 7` and `JSON.stringify(kept)` give what they give for `7`, the value's own methods run on it (`kept.toFixed(1)`), and `api.slothlet.node(kept).type` is `"data"`. A fresh read, `api.zz.count`, is the plain `7`. A module the rules deny the folder is refused each of these, the `await` included.

```javascript
const kept = api.zz.count; // the folder has not loaded yet
await kept; // 7
`${kept}`; // "7"
api.slothlet.node(kept).type; // "data"
api.zz.count === 7; // true
```

---

## Changes Before a Node Loads

In lazy mode, await a folder before you change it, or before you build an object on it with `Object.create()`: until it loads, slothlet can't know what it holds.

```javascript
await api.holder.deep; // load it first
api.holder.deep.planted = 1; // then change it, as in eager mode
```

A change made before the load is kept in the common cases: an assigned value, a defined value, a getter or setter, and a deletion are all there once the folder loads, as in eager mode, and a write that is refused changes nothing, so an earlier deletion of the member stays. Not everything is covered. A definition that changes only flags (`Object.defineProperty(api.holder.deep, "name", { enumerable: false })`) loses them at the load, and flags a definition leaves out come out as they do on a new member. Also lost or read wrongly after the load: the elements and named members of an array folder, a definition over a file's own accessor, and a field assigned on a class instance. A write through an object that inherits from a stand-in is made on the node it stands for, not on that object. Listing or checking members before the folder has loaded (`Object.keys`, `in`, `hasOwnProperty`, descriptors, member order) can also differ from what it gives afterwards. Await the folder first.

In lazy mode, reading a member of a node that has not loaded yet hands back a stand-in for it until it loads. Reading the folder itself (`api.data`) or its `typeof` doesn't load it. Reading a member starts the load but doesn't wait for it, so that read still hands back the stand-in. Awaiting the node or calling into it waits for the load, except that a call the permission rules refuse by its path throws at the call without waiting, as it does once the node has loaded. The stand-in is a value, so `??`, `||` and `if` treat it as one, even when the loaded node has no such member. Await the node first when the code needs the real value:

```javascript
// api/data/obj2.mjs has no member `rg`
api.data.obj2.rg ?? null; // the stand-in, not null: `data` hasn't finished loading
(await api.data.obj2).rg ?? null; // null, as in eager mode
```

Calling something that isn't a function throws at once in eager mode. In lazy mode, if its folder hasn't loaded yet, the call is queued and its promise rejects with the same `TypeError`.

A change made through the stand-in is made on the node:

- **Assigning, defining, or deleting a member, or setting the prototype**, is checked at once, by the same write rules and ownership checks a loaded node applies (see [PERMISSIONS.md](PERMISSIONS.md#write-permissions)), and refused there exactly as it would be in eager mode. A change that passes is made on the node when it loads, in the order the changes were made, as the code that made it and in the context it was made in (the `context.run()` data a setter reads), whoever's access loads the node. An `await` of the node, or a call through it, then sees the change. A stand-in kept after its node has loaded makes the change at once.
- **Freezing, sealing, or closing the node to extension** closes the stand-in at once, so a later change through it fails as it would on the closed object: an assignment to a frozen stand-in, or a new member defined on a closed one, is refused there and then. When the node loads it is closed the same way, after the changes made before the close, as the code that closed it and in the context it was closed in; if several stand-ins for the node were closed, the node ends up in the strongest state any of them reached.
- **Assigning a callable `then`** is refused at once with `API_MEMBER_THEN_RESERVED`, as on any node.
- **Assigning a `then` that is no function** to a folder that is a node of its own (a top-level folder, or a subfolder whose parent has loaded) holds it as written, as on a loaded node. The assignment starts the folder's load, but an `await` of the folder does not wait for it, because `then` reads as written: `(await folder).alpha()` gives a promise until the folder has loaded. To wait for the load, await a call or a member (`await folder.alpha()`), or delete the `then` again and await the folder.

```javascript
const api = await slothlet({ base: "./api", mode: "lazy" });

api.holder.deep.inner.planted = 1; // checked now, made when `inner` loads
const inner = await api.holder.deep.inner;
inner.planted; // 1, as in eager mode

Object.freeze(api.other.node); // the stand-in is frozen now
api.other.node.late = 1; // refused: the stand-in is frozen
Object.isFrozen(await api.other.node); // true once it loads
```

### Built-in methods called on a stand-in

A stand-in has no value yet, so the language's own members that check an internal slot (`Map.prototype.get`, `Date.prototype.getTime`, a typed array's methods) throw on it, as they do on any Proxy, and start the load, as reading a member does. Once the node has loaded, the same call answers as on the value ([BUILTINS.md](BUILTINS.md)). Await the node first. A classifier (`ArrayBuffer.isView`, `Error.isError`) never loads it: on a stand-in it answers as for an object of no built-in kind, and once the node has loaded it answers the value's kind.

```javascript
const api = await slothlet({ base: "./api", mode: "lazy" }); // api/cache/entries.mjs: export default new Map([["k", 1]])

Map.prototype.get.call(api.cache.entries, "k"); // TypeError, and the load starts
await api.cache.entries;
Map.prototype.get.call(api.cache.entries, "k"); // 1, as in eager mode
```

### Reloads

`api.slothlet.api.reload()` first loads the nodes that hold changes queued at or below the reloaded module's mount path (or the reloaded path), so each change is made, or refused and reported, before the reload rebuilds the module. From then on it is a change made on a loaded node: in lazy mode a module reload builds fresh nodes, and changes made on the old ones, queued or not, do not carry over (eager mode keeps them). `api.slothlet.reload()` of the whole instance drops queued changes and refusals, as eager mode drops the changes made on the nodes it replaces.

### What a stand-in reports before the node loads

A stand-in answers `in` and `Object.getOwnPropertyDescriptor()` for a member the code asking assigned or defined through a stand-in for that node, until it deletes it again, as the node will once it loads: a module sees what any of its functions queued, and the host what host code queued. A member defined non-configurable through the stand-in reads as defined. It does not know what the module exports until the module loads, so `Object.keys()` and `in` for the module's own members only answer correctly after an `await`. A lazy folder's own entries are different: the directory scan already knows them, so a folder that has not loaded yet lists its files and subfolders, and `in` and `Object.getOwnPropertyDescriptor()` answer for them, as it does once it has loaded — read directly or through a stand-in for it. What one of those entries exports is still the module's, known only once it loads, so a file's member lists nothing of its own until then. Not every scanned name is among them: a file the folder takes as itself is not listed before the load — a self-named or `addapi` file, or the folder's single other file, whose exports are the folder's members and are known only once it loads. A change another module queued is that module's: it shows on the node once it loads, read through the node's own permission checks, not through this reader's stand-in.

A queued change is checked again when it is made, as the code that queued it. In eager mode it would already have been made, so a change that no longer passes by then is refused and reported as below: one queued by a module that was removed before the node loaded, or one that a write rule added after it was queued now denies. This fails closed on purpose.

### A refused change is reported late

Some changes depend on what the module exports: assigning a member that only has a getter, or writing below a path the module does not have. In eager mode the assignment itself throws. In lazy mode the shape is only known once the node loads, after the assignment has returned. The change is then dropped. It is always reported by a `WARNING_LAZY_WRITE_REFUSED` warning naming it, as soon as it is refused, unless the instance is `silent`. It is also reported by a rejection when an `await` of the node, or a call through it, goes through a stand-in for the node before the node is replaced: the first such `await` or call rejects with `LAZY_WRITE_REFUSED`, whose `cause` is the error the change raised, and the ones after it are answered as usual. The loaded node itself never changes because of a refusal: reached directly (after it loaded through a sibling or `api.add`), it reads, awaits and calls as usual. Reloading the node or the whole instance, removing its module, or shutting the instance down drops a refusal not yet delivered. A change made through a stand-in closed to extension, adding a member the loaded node does not have, is refused this way too. If a node fails to load, the changes queued for it are dropped with it, and the awaits fail with the load error as they would without them.

```javascript
api.config.limits.max = 10; // `limits` exports `max` as a getter only; no error yet
await api.config.limits; // rejects: LAZY_WRITE_REFUSED, cause: TypeError
```

To get the refusal where the change is made, await the node before changing it.

---

## Background Materialization

The `loader.materialize` config option causes lazy-mode modules to start loading in the background immediately after the API is initialized, rather than waiting for first access. Each lazy node starts its own load one macrotask after it is built, through the instance's `clock.set` when one is given (see [CONFIGURATION.md](CONFIGURATION.md#clock)).

`loader.materialize` is the only switch for this. v3 also had `tracking: { materialization: true }` (and `tracking: true`), which did the same thing; v4 removed it, and passing it throws `INVALID_CONFIG_UNKNOWN_KEY` (see [MIGRATION.md](MIGRATION.md)).

### Configuration

```javascript
const api = await slothlet({
	base: "./api",
	mode: "lazy",
	loader: { materialize: true }
});
```

### Behavior comparison

**Without background materialization (default):**

```javascript
const api = await slothlet({ base: "./api", mode: "lazy" });

// Modules are proxies - not loaded
console.log(api.slothlet.node(api.math).type); // UNMATERIALIZED

// First call triggers loading (slightly slower)
const result = await api.math.add(2, 3);

// Module is now loaded
console.log(api.slothlet.node(api.math).type); // "namespace"
```

**With background materialization:**

```javascript
const api = await slothlet({
	base: "./api",
	mode: "lazy",
	loader: { materialize: true }
});

// Modules are loading in background - may already be IN_FLIGHT or loaded
console.log(api.slothlet.node(api.math).type); // "namespace" (if fast enough) or IN_FLIGHT

// Wait for all modules to finish loading
await api.slothlet.materialize.wait();

// All modules guaranteed loaded
console.log(api.slothlet.node(api.math).type); // "namespace"
const result = await api.math.add(2, 3); // Fast - no loading delay
```

### A callback when everything is loaded

Give `loader.materialize` a function instead of `true`. It turns background materialization on and is called once, with `{ total, at }` (the `materialized:complete` event data), when every lazy module has loaded. The `materialized:complete` event fires as well.

```javascript
const api = await slothlet({
	base: "./api",
	mode: "lazy",
	loader: {
		materialize: ({ total }) => console.log(`${total} modules loaded`)
	}
});
```

When everything has already loaded by the time the instance finishes building (always so in eager mode, where `total` is `0`), the function is called at once, before `await slothlet(...)` resolves. It runs once per instance: a module added later reopens `api.slothlet.materialize.wait()` but does not call it again; a restart builds a new instance and calls it again. What it throws, or a promise it returns rejects with, is reported as a `WARNING_LIFECYCLE_HANDLER_ERROR` warning, as for a failing event handler.

### `api.slothlet.materialize.wait()`

Waits until all lazy-mode background materialization is complete. Returns immediately if already done.

```javascript
// Wait for full materialization before serving requests
await api.slothlet.materialize.wait();
console.log("All modules ready, starting server...");
server.listen(3000);
```

### When to use background materialization

| Use case                        | Recommendation                           |
| ------------------------------- | ---------------------------------------- |
| First-call latency is critical  | Enable (`loader: { materialize: true }`) |
| Fast startup is critical        | Disable (default)                        |
| Large API, not all modules used | Disable                                  |
| Small API, most modules used    | Enable                                   |
| Unit/integration tests          | Enable for predictable behavior          |

---

## Best Practices

**Clean up listeners before shutdown:**

```javascript
const handler = (data) => console.log(data);
api.slothlet.lifecycle.on("impl:changed", handler);

// Before shutdown
api.slothlet.lifecycle.off("impl:changed", handler);
await api.shutdown();
```

**Handle errors in event handlers:**

```javascript
api.slothlet.lifecycle.on("impl:changed", async (data) => {
	try {
		await handleModuleChange(data);
	} catch (error) {
		console.error("Handler error:", error);
	}
});
```

---

## API Reference

### api.slothlet.lifecycle

| Method                | Description                             | Returns    |
| --------------------- | --------------------------------------- | ---------- |
| `on(event, handler)`  | Subscribe, returns unsubscribe function | `Function` |
| `off(event, handler)` | Unsubscribe handler                     | `void`     |

**Available events:** `impl:created` · `impl:changed` · `impl:collision` · `impl:removed` · `impl:warning` · `impl:error` · `materialized:complete`

Register handlers before the api builds (to observe init-time events) with the [`lifecycle` config option](#construction-time-subscription-lifecycle-config-option).

### api.slothlet.materialize

| Property/Method | Description                                                              |
| --------------- | ------------------------------------------------------------------------ |
| `wait()`        | `Promise<void>` - resolves when all background materialization completes |
| `get()`         | Returns materialization stats (total, completed count)                   |
| `materialized`  | `boolean` - `true` when all modules are loaded                           |

### api.slothlet.types

| Symbol                              | Meaning                       |
| ----------------------------------- | ----------------------------- |
| `api.slothlet.types.UNMATERIALIZED` | Module proxy, not yet loading |
| `api.slothlet.types.IN_FLIGHT`      | Module loading in progress    |

### `api.slothlet.node(mod).type`

Returns `api.slothlet.types.UNMATERIALIZED`, `api.slothlet.types.IN_FLIGHT`, or `"function"`, `"data"` or `"namespace"` once materialized. See [Node Reports](METADATA.md#node-reports) for the rest of the report.

---

## See Also

- [Module Structure](MODULE-STRUCTURE.md) - All structural patterns including lazy mode
- [Hooks](HOOKS.md) - Intercept function calls with before/after/always/error/around hooks
- [Performance](PERFORMANCE.md) - Eager vs. lazy mode performance characteristics
