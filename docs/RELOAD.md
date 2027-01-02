# Runtime API Mutations & Reload

Slothlet supports three runtime mutation operations - `add`, `remove`, and `reload` - that let you evolve the API surface after initialization without destroying existing references. All three share a common proxy-based reference preservation system so callers never need to re-acquire the API object. For the opposite of a reload — throwing away everything that happened at runtime — see [`api.slothlet.restart()`](#apislothletrestart).

---

## Table of Contents

- [Enabling Mutations](#enabling-mutations)
- [api.slothlet.api.add()](#apislothletapiadd)
- [api.slothlet.api.leaves()](#apislothletapileaves)
- [api.slothlet.api.remove()](#apislothletapiremove)
- [api.slothlet.api.reload()](#apislothletapireload)
- [Eager vs Lazy Reload Behavior](#eager-vs-lazy-reload-behavior)
- [Reference Preservation](#reference-preservation)
- [ESM / CJS Cache Busting](#esm--cjs-cache-busting)
- [Operation History and Replay](#operation-history-and-replay)
- [Module Ownership (moduleID)](#module-ownership-moduleid)
- [Calls During a Full Reload, and After One Fails](#calls-during-a-full-reload-and-after-one-fails)
- [api.slothlet.restart()](#apislothletrestart)
- [Lifecycle Events](#lifecycle-events)

---

## Enabling Mutations

All three operations are enabled by default and individually gated by the `api.mutations` config:

```javascript
const api = await slothlet({
	base: "./api",
	api: {
		mutations: {
			add: true, // default
			remove: true, // default
			reload: true // default
		}
	}
});
```

Disabling a mutation throws `API_MUTATION_DISABLED` when that method is called. Set all three to `false` to create a locked, immutable API after build.

---

## `api.slothlet.api.add()`

Mounts API modules into the live API at runtime — from a directory, a single file, an array of paths, or **in-memory exports** (no filesystem).

```javascript
await api.slothlet.api.add(apiPath, folderPath, options);
```

| Parameter             | Type                                                        | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| --------------------- | ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apiPath`             | `string`                                                    | Dot-separated path where modules are mounted (e.g. `"plugins"`, `"plugins.tools"`). Pass `""` or `null` to add directly to root.                                                                                                                                                                                                                                                                                                                                                          |
| `folderPath`          | `string \| string[] \| Function \| Record<string, unknown>` | What to mount: a **directory** to scan, a **single file** (`.mjs`/`.cjs`/`.js`), an **array** of file/folder paths, a bare **function** (mounts as one callable leaf), a **plain object** used directly as the export map (its keys mount as leaves), or the **`{ exports, ...options }`** shorthand (the `exports` value is the export map; sibling keys apply as options). The last two are synthetic / in-memory leaves — no filesystem. Relative paths resolve from the calling file. |
| `options.id`          | `string?`                                                   | Stable module id. Used for targeted `reload()` and `remove()`. Generated if omitted (including for synthetic leaves).                                                                                                                                                                                                                                                                                                                                                                     |
| `options.collision`   | `string \| { mode?, force?, mutate? }?`                     | What happens when the mount meets an existing path. `force: true` replaces whatever is there regardless of the collision mode. `mode` and `mutate` (and a bare mode string) are locked unless config `api.collision.override` is true. `mode` takes the same modes as the config, in any case; an unknown mode is refused with `INVALID_ARGUMENT`.                                                                                                                                        |
| `options.metadata`    | `object?`                                                   | Metadata to apply to loaded API paths after mount.                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `options.replay`      | `boolean?`                                                  | Whether `api.slothlet.reload()` replays this add (default `true`). Locked like `collision.mode`.                                                                                                                                                                                                                                                                                                                                                                                          |
| `options.permissions` | `{ allow?, deny? }?`                                        | Rules the module mounts with.                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `options.version`     | `{ tag, default?, metadata? }?`                             | Mount as one version of the path; see [VERSIONING.md](VERSIONING.md).                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `options.hidden`      | `string \| string[]?`                                       | Glob(s) hiding files/folders from this mount, matched against each entry's path relative to the **added** folder (files match extension-stripped). Same syntax and semantics as the init-time [`hidden`](./CONFIGURATION.md#hidden) option, `!` globs over the built-in `.`/`__` rule included. Persisted, so `reload()` re-applies it.                                                                                                                                                   |

**Validation.** A mount `apiPath` may not contain a `__proto__` / `constructor` / `prototype` segment (a prototype-pollution guard) or the reserved internal separator `__slothlet_sep__`; a supplied `moduleID` may not contain the reserved separator either (see [Module Ownership](#module-ownership-moduleid)). Any of these is refused up front with a validation error (`API_PATH_INVALID` / `MODULE_ID_RESERVED_SEPARATOR`) rather than mounted.

**Examples:**

```javascript
// Mount a plugins folder at api.plugins
await api.slothlet.api.add("plugins", "./plugins");

// Mount a single file — its exports mount AT the apiPath
await api.slothlet.api.add("plugins.tools", "./tools/string-utils.mjs");

// Mount several paths at once (files and/or folders)
await api.slothlet.api.add("plugins", ["./a.mjs", "./b.mjs", "./extras"]);

// Mount with stable ID for later reload/remove
await api.slothlet.api.add("plugins", "./plugins", { id: "core-plugins" });
await api.slothlet.api.remove("core-plugins"); // remove by ID
await api.slothlet.api.reload("core-plugins"); // reload by ID

// Root-level mount - exports appear directly on api.*
await api.slothlet.api.add("", "./extra-root");
await api.slothlet.api.add(null, "./extra-root");
```

An `add()` of a module that was removed before loads its files from disk again, so edits made in between are picked up (see [ESM / CJS Cache Busting](#esm--cjs-cache-busting)).

### Synthetic / in-memory leaves (no filesystem)

`add()` also accepts inline content in place of a path — useful in browser mode, tests, or when composing behavior programmatically. The value flows through the same flatten + wrap pipeline a file would, so `self` / `context` / hooks / permissions apply identically, in both eager and lazy mode.

```javascript
// A bare function → one callable leaf at the apiPath
await api.slothlet.api.add("synth.greet", (name) => `Hello, ${name}`);
await api.synth.greet("Nate"); // "Hello, Nate"

// An { exports } object → multiple named leaves under the apiPath
await api.slothlet.api.add("tools", {
	exports: { ping: () => "pong", pong: () => "ping" }
});
await api.tools.ping(); // "pong"

// A plain object (no `exports` key) IS the exports map — its keys mount as leaves, even keys
// that happen to share an option name. The 2nd arg is never scanned for options.
await api.slothlet.api.add("util", { upper: (s) => s.toUpperCase() });
await api.slothlet.api.add("cfg", { id: "x" }); // mounts api.cfg.id = "x" (content, not an option)

// A default function with named exports → the function at the apiPath, the named exports as its members
await api.slothlet.api.add("calc", {
	exports: { default: (n) => n * 2, half: (n) => n / 2 }
});
await api.calc(4); // 8
await api.calc.half(4); // 2

// Shorthand: when the inline object carries an `exports` key, its sibling keys ARE options
// (here a custom module `id`), exactly as if passed third. `exports` must be present.
await api.slothlet.api.add("svc", { exports: { ping: () => "pong" }, id: "svc-id" });

// Mount at root ("" or null) — exports land directly on api.*
await api.slothlet.api.add("", { exports: { ping: () => "pong" } }); // api.ping
```

An object's exports flatten exactly as a file's exports would — a lone `default` becomes the leaf, named exports become child leaves, and a `default` plus named exports follows the same flatten rules a file with those exports does. **A plain object is always content:** its own keys mount as leaves (a function value as a callable leaf, a non-function value as a data leaf), so options are never auto-extracted from the 2nd argument — pass them third. As a shorthand, an inline object that includes an **`exports`** key is split: `exports` is the content, and the remaining sibling keys are applied as options (an explicit 3rd-argument option wins on conflict). The original value is stored, so `reload(moduleID)` re-applies it (there is no file to re-read) while preserving the wrapper reference, and `remove(moduleID)` unmounts it. The moduleID is auto-generated just like a file-path add (unless supplied via options or the `{ exports, ... }` shorthand).

**Path deduplication (Rule 13 / F08):** When the scanned directory itself produces a top-level key matching the last segment of `apiPath`, slothlet deduplicates the namespace. For example, `api.add("math", dir_containing_math.mjs)` results in `api.math.*` - not `api.math.math.*`. See [API-RULES/API-FLATTENING.md](API-RULES/API-FLATTENING.md#f08-addapi-path-deduplication-flattening) for details.

**AddApi special file (Rule 11 / F06):** A file named `addapi.mjs` inside the scanned directory always merges its exports directly into the mount namespace, never creating an intermediate `.addapi.` level. See [API-RULES/API-FLATTENING.md](API-RULES/API-FLATTENING.md#f06-addapi-special-file-pattern).

---

## `api.slothlet.api.leaves()`

Enumerates the api paths a module owns — the inverse of the ownership tracking every mount already records. The answer is read from the loader's own records, never by walking the live api object, so it is complete under `mode: "lazy"` (the owned subtree is settled first).

```javascript
const moduleID = await api.slothlet.api.add("modules.acme.shop", "/path/to/extension/api");

await api.slothlet.api.leaves(moduleID);
// [["modules", "acme", "shop", "connect"], ["modules", "acme", "shop", "search"], …]  — callable paths, each as its segments

await api.slothlet.api.leaves("modules.acme.shop"); // same, keyed by mount endpoint
await api.slothlet.api.leaves("."); // the base load's own leaves
```

| Form           | Example               | Behavior                                                                |
| -------------- | --------------------- | ----------------------------------------------------------------------- |
| moduleID       | `"core-plugins"`      | The paths that mount contributed                                        |
| mount endpoint | `"modules.acme.shop"` | Resolved to the module mounted there                                    |
| any owned path | `"shop.ns"`           | Resolved to the owning module — the enumeration is always module-scoped |
| `"."` / `""`   | `"."`                 | The base load (the injected `slothlet.*` control tree is excluded)      |

The default return is the **callable** leaf paths — one entry per function a caller can invoke, the one-stub-per-callable contract. Each path is reported as its segments; join it (`path.join(".")`) for the dotted form. Pass `{ details: true }` for every owned path tagged with its kind:

```javascript
await api.slothlet.api.leaves("modules.acme.shop", { details: true });
// [
//   { path: ["modules", "acme", "shop"],            kind: "namespace" },
//   { path: ["modules", "acme", "shop", "connect"], kind: "function" },
//   { path: ["modules", "acme", "shop", "limit"],   kind: "data" }
// ]
```

An unknown key throws `MODULE_UNKNOWN`. Module callers pass through the same internal-permission gate as the rest of `slothlet.*` (`slothlet.api.leaves`); the host's bound handle is exempt from that gate, matching the carve-out documented in [PERMISSIONS.md](PERMISSIONS.md).

Enumeration is a disclosure surface, so the answer is scoped to the caller: [module-private members](PERMISSIONS.md#module-private-exports) the caller could not read are omitted, matching the redaction `Object.keys` already performs on the composed surface. A module sees its own module's privates and no other module's, and the host's bound handle is redacted too by default (`permissions.private.host: "deny"`). Pass `{ private: true }` — host only — for the unredacted list; a module asking for it is refused with `PERMISSION_DENIED` rather than quietly downgraded to the redacted answer. With permissions disabled nothing is private and nothing is filtered.

---

## `api.slothlet.api.remove()`

Removes API modules from the live API by API path, by moduleID, or — with the optional second argument, a module id — by **one module scoped to a path**.

```javascript
await api.slothlet.api.remove(target); // an api path or a module id
await api.slothlet.api.remove(apiPath, id); // scoped: only module id's nodes under apiPath
```

| Form               | Example                     | Behavior                                                                                                                                                                                                                                                                                                        |
| ------------------ | --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| API path           | `"plugins.tools"`           | Deletes the value at that dot-path from the API — the **whole subtree**, regardless of which module owns each node. When another module also holds the path itself (a later add replaced it), only the path's current owner comes off, as with `remove(apiPath, id)`, and the path reverts to the earlier owner |
| moduleID           | `"core-plugins"`            | Removes **all** paths owned by that moduleID (anywhere) and rolls ownership back to the previous owner                                                                                                                                                                                                          |
| apiPath + moduleID | `"plugins", "core-plugins"` | **Scoped:** removes only the nodes the module owns **at or under** `apiPath`, leaving other modules and that module's other mounts untouched                                                                                                                                                                    |

```javascript
// Remove a namespace by path (whole subtree)
await api.slothlet.api.remove("plugins.tools");

// Remove a module by ID (rolls back ownership for all its registered paths)
await api.slothlet.api.remove("core-plugins");

// Scoped: remove only modA's nodes under "shop" — modB's shop.b and the container survive
await api.slothlet.api.add("shop.a", "./a", { id: "modA" });
await api.slothlet.api.add("shop.b", "./b", { id: "modB" });
await api.slothlet.api.remove("shop", "modA"); // → true; api.shop.a gone, api.shop.b intact
```

A path removed whole is gone for every module that held something under it: a later `add()` at that path is then its only owner, so removing that add removes the path again rather than bringing back what the first removal took.

Removing an add that mounted where a delete had taken the member off leaves the spot gone: the member was not on the api before the add, so nothing is restored to the path's earlier owner, and a reload after the removal keeps it gone.

In v3 the scoped form took its arguments the other way round (`remove(moduleID, apiPath)`); v4 puts the path first, as every other form does. A v3 call such as `remove("modA", "shop")` is now read as path `"modA"` scoped to module `"shop"`, and returns `false` when nothing matches; `npx @cldmv/slothlet-migrate audit` flags these calls.

The scoped `remove(apiPath, id)` form is a **recursive per-node detach pinned to one module**: it walks every path that module owns at or under `apiPath` and, per node, removes it when the module was the sole owner or reverts it to the previous owner when the node is shared. A node still owned by another module is left in place, and a container is deleted only once nothing remains under it — so it survives while it still holds another module's descendants. It never blanket-deletes the subtree; that is what `remove(apiPath)` (the path as the first argument) is for. It returns `true` when it removed something, `false` when the module doesn't own the requested path (or the moduleID is unknown), and rejects a non-string `id` with `INVALID_ARGUMENT`.

Removing a module emits `impl:removed` lifecycle events for each affected path, triggers metadata cleanup for those paths, and cleans up the wrapper state.

A `delete` of an api member by code (the host, or module code that may make it) retires the node it takes off as `remove()` does: a reference held to the node or to its members, and a function taken from it earlier, answer as they do after `remove()` of the same path. A node taken off by a delete or by `remove()` cannot be stored back: assigning it, `Object.defineProperty`, `Reflect.set`, `Object.assign` or a write into an array of the api, at the root or under another key, throws `RETIRED_NODE_PUT_BACK`. A node an array of the api already held is the exception: the array's own methods (`shift`, `splice`, `reverse`, `sort`) move their members and store what they read from the array, which is not a put-back. A fresh value at the key works. Such a node placed inside a new object, array or `Map` is stored as given and reads as removed. Deleting a member that holds the node of another path takes only the member off, and that node stays whole. A delete a `context.run()` keeps to itself retires nothing on the instance.

Adding the module again after a removal loads its files from disk afresh, edits included, and their top level runs again (see [ESM / CJS Cache Busting](#esm--cjs-cache-busting)).

---

## `api.slothlet.api.reload()`

Reloads API modules from disk, busting ESM/CJS caches so updated source files are picked up. Existing wrapper proxy references are preserved - callers holding `api.math.add` continue to work after reload.

```javascript
await api.slothlet.api.reload(pathOrModuleID, options);
```

| Form        | Example                             | Behavior                                                   |
| ----------- | ----------------------------------- | ---------------------------------------------------------- |
| Base module | `null` / `undefined` / `""` / `"."` | Reloads all initially-loaded `base` modules                |
| API path    | `"plugins"`                         | Reloads all caches that contribute to or include that path |
| moduleID    | `"core-plugins"`                    | Reloads that single cache entry                            |

An add of a single file reloads by its moduleID or its path like any other: the file is read again and its exports stay where the add mounted them.

A `merge-replace` add over a host object the tree held before the add carries the object's own members onto the incoming function as a layer over it: reads, `in`, key lists, spread and JSON answer the carried members, and writes made through the node go to the layer, never to the function. On a full reload the add is replayed and the carry runs again from the node as it stands, so writes made through the node stay. A reload by path or module ID of the module that supplies the node's function resets the node to the object the host's write pinned and carries from it as it stands: writes made through the node go with the old function, while a member another module mounted below the node after the add stays, carried on from the old layer — the host's object holds nothing of those. A reload of another module that holds the path leaves the node as it is. Where the add came in one level down over a file's own export, a reload by the node's own path reads that file again too, and there the node carries on from itself: writes made through it stay. A reload a run makes keeps what that run wrote through the node, whether or not the run has a tree of its own. The carried values are never stored: if the host edited the object directly after the add (`obj.x = 7`, not through the api), a path reload carries 7 where the tree read 1 before it, and a full reload keeps what the node read before it. An incoming function that holds a key non-configurable (a plain function's or a class's `prototype`, a sloppy CommonJS function's `caller`/`arguments`) or is closed to new keys keeps its own key and leaves the host's member hidden until the add is removed.

**Resolution order for path-based reload:**

1. Exact cache endpoint match
2. Child caches (endpoints under the path)
3. Ownership history (modules that registered the exact path)
4. Parent cache (most specific cache whose scope covers the path)

A reload by path rebuilds what loading that path builds: the folder at the path, or for a file, the files of its folder, plus any file that shares the path's name. When those files change what the load makes of a parent (a default export makes a folder callable, a flatten rule turns on or off), the parent changes the same way. Nothing else is read again, and the folders above the path keep their nodes and what was written on them: a reference held to one is still the node `api` serves afterwards. `reload(".")`, a mount's path and a module ID rebuild the whole module. The unit rebuild runs on Node, for a path one module provides — a browser target, or a path more than one module contributes to, rebuilds the whole module — and a node at the path that is frozen or sealed is not reset in place: the reload applies the rebuild to it as eager mode does, and the load that apply reads runs while the reload waits for it.

A path that no file or folder holds reloads the nearest level that exists. Listeners and principals that code of the files read again registered are dropped (that code runs again to register them); the ones registered by the module's other files stay.

**Options:**

| Option             | Default     | Description                                                   |
| ------------------ | ----------- | ------------------------------------------------------------- |
| `options.metadata` | `undefined` | Metadata to merge/update for the reloaded paths after rebuild |

**Examples:**

```javascript
// Reload base module (all initially-loaded dir modules)
await api.slothlet.api.reload();
await api.slothlet.api.reload(".");

// Reload a specific API path (finds contributing caches automatically)
await api.slothlet.api.reload("plugins");

// Reload by module ID (precise, single-cache rebuild)
await api.slothlet.api.reload("core-plugins");

// Reload and update metadata at the same time
await api.slothlet.api.reload("plugins", {
	metadata: { version: "2.0.0", reloadedAt: Date.now() }
});
```

---

## Eager vs Lazy Reload Behavior

This is the primary point where slothlet's behavior diverges between `mode: "eager"` and `mode: "lazy"`. The external API for reload is identical in both modes - the divergence is entirely internal, in how fresh module content is applied to existing wrapper proxies.

### Eager Mode - Direct Impl Replacement

In eager mode, every API namespace is a fully-materialized `UnifiedWrapper` whose implementation is already in memory. When reload runs:

1. The cache is rebuilt from disk (fresh import of all files)
2. `___setImpl(newImpl, moduleID, …, reload)` is called on each existing wrapper
3. The wrapper answers each member against the fresh value: it keeps what was written at runtime, replaces each member the module's own value has with the fresh one, and drops what neither holds — nothing is cleared first
4. The wrapper proxy reference is unchanged - existing code keeps working

```text
Before reload:      api.math        ← wrapper proxy (unchanged ref)
                        └── ____impl = { add: fn_v1, subtract: fn_v1 }

After reload:       api.math        ← same proxy ref
                        └── ____impl = { add: fn_v2, subtract: fn_v2 }
```

The transition is synchronous and immediate. Any call to `api.math.add` after `await reload()` returns will invoke the new implementation.

The reload walks the keys the fresh value has, in the fresh value's order, then the keys the node still holds that the fresh value lacks, and keeps, replaces or drops each one. A runtime write is kept — a member the module's file no longer exports stands after the file's members, where it was written — and a member deleted at runtime stays gone while the file still holds it. Anything else is replaced in place: the fresh value is the same kind as the node there (callable, plain object, array, instance, plain value, module Proxy, or a file's own `null`/`undefined`), the node is extensible, and it holds no non-configurable member except a runtime write. Anything else gets a fresh node, as a fresh load builds it, and the members the fresh value brings are the ones that stand — `Object.keys()` reads the fresh file's order.

A `name` or `length` on a function is decided by its member's attributes, not by its key: a member with the built-in's attributes (read-only, hidden, configurable) belongs to the loaded function, so a change to it is not carried over, and any other one is the file's own and keeps its runtime write. One case cannot be told apart: a file that itself writes `defineProperty(fn, "name", { value, configurable: true })` produces exactly the built-in's attributes and is treated as the built-in.

A node that is dropped or replaced **leaves the tree**: a reference held to it follows what stands at its path from then on, and answers as a removed node while nothing does. The walk stops at frozen and sealed nodes, which keep their objects and everything below them. A deletion the file drops with the member is spent: nothing keeps the member gone any more, so a later version of the file that has it brings it back, at the file's place.

A callable folder's siblings go with it. On a reload of `cf` the file beside the callable (`cf/side.mjs`) is reloaded with the folder, a removed sibling stays gone, and a new sibling file appears, as any member does.

A removed nested file: `reload("ns.sub.m")` takes it off, and reloading that path once more throws `API_PATH_NOT_FOUND` even with the file back on disk; `reload("ns")` or a full reload brings it back.

### Lazy Mode - Wrapper Reset to Un-Materialized State

In lazy mode, API namespaces are proxy shells backed by a `materializeFunc` that loads modules on first access. When reload runs on a lazy wrapper that has **not yet been accessed** (or has been accessed and needs to be reset):

1. The cache is rebuilt from disk to obtain a fresh lazy wrapper shell
2. `___resetLazy(freshMaterializeFunc)` is called on the existing wrapper
3. The wrapper is returned to an **un-materialized state** with the new `materializeFunc`
4. All previously-materialized children are released from memory
5. The next access triggers fresh materialization from the updated source

```text
Before reload:      api.math        ← lazy proxy (unchanged ref)
                        materializeFunc → loads math_v1.mjs

After reload:       api.math        ← same proxy ref
                        materializeFunc → loads math_v2.mjs (fresh)
                        state: not materialized

On next access:     api.math.add    ← materializes fresh, returns fn_v2
```

**Key implication for lazy mode:** In eager mode, the reload result is immediately visible to all code paths. In lazy mode, the update is visible only **after the next access** to that namespace. Code that has already read `api.math.add` into a local variable holds the old function until the wrapper re-materializes.

If a lazy namespace **has already been materialized** when reload runs, the `___resetLazy` path still applies - the wrapper is reset, children are cleared, and the next access loads fresh content. The previously-materialized function objects are eligible for garbage collection once no other references hold them.

A reload by path of a file inside a folder that has loaded is the exception: the reload rebuilds the path's unit and applies what it makes to the nodes already there. In eager mode the unit's files are read while the reload runs, as a reload of the module does, and a file that fails to load rejects the reload. In lazy mode the rebuilt node is reset all the same and reads its files at the next access — the reload resolves with its nodes un-materialized, nothing is read while it runs, and a file that fails to load rejects that access, not the reload. Where the reload rebuilds the whole module instead (a browser target, or a path that more than one module contributes to), the folder is reset and read on the next access.

**A reload runs no getter.** An accessor in a module (`get`/`set` in its default export object, for example) is carried over as an accessor, never read and kept as the value it answered, whether the mount is reloaded on its own or by a full `api.slothlet.reload()`. The getter runs when something reads it, as after a fresh import, and answers the module's current state. A getter that throws does not break a reload: its error is thrown to the code that reads it. An accessor defined at runtime with `Object.defineProperty` is kept like any other runtime write.

**Runtime writes are kept in both modes.** What code wrote onto a module's nodes at runtime (`api.math.extra = 1`, `self.math.cache = {}`, a value written over one of the module's own members) is there after the reload in eager and lazy mode alike. Eager mode keeps it on the nodes it reuses. Lazy mode records it on the node it resets and writes it back when that node loads again, so it is there from the first access on, next to the freshly loaded members. A write made through a lazy node that had not loaded yet is made before the reload, as eager mode would have made it. When the reloaded node closes (frozen, sealed) before that load ends, the write can no longer be made on it: it is not made, and a `WARNING_LAZY_WRITE_REFUSED` warning names it. A reference held to one of the old child nodes follows what stands at its path from then on, as the eager reload's does, and answers as a removed node while nothing does. A write made on the new node after the reload, below an object a queued write put in place, is made again on that object once the load ends, and a refusal there (a frozen object, a setter that throws, a Proxy answering false) is reported with `WARNING_LAZY_WRITE_REFUSED` naming the object's path. A write made again on the new node that throws (a getter or a Proxy trap of the caller's object on the way to it, or its setter) is reported the same way and the writes after it still go on. If the hand-over to the new node itself fails after the load ended (for example a Proxy of the new file that throws when the hand-over reads its members), the load still ends and `WARNING_LAZY_REPOINT_FAILED` is reported with the error as its cause; the old reference then keeps following the node at its path.

A value written below the reloaded folder — one written before the reload or after it, and a reference held to it from before the reload — reads correctly only once the folder is awaited (`await api.d1.d2; await api.d1.d2.d3;`). Awaiting a call under the folder, or `await api.slothlet.api.leaves("d1.d2")`, does the same. Before that the folder is un-materialized, and a read of the written value answers a function instead of the value the write kept (`inner[0]` is a function, `inner.length` is 0):

```javascript
await api.d1.d2.leaf.f();
await api.d1.d2.d3.deep.f();
api.d1.d2.d3.w3 = { q: () => "q", inner: ["a"] };
const inner = api.d1.d2.d3.w3.inner;
await api.slothlet.api.reload("d1.d2");
inner[0]; // a function, not "a" — the folder has not been awaited yet
await api.d1.d2;
await api.d1.d2.d3;
inner[0]; // "a"
```

**Root-level files are always eager even in lazy mode.** A `math.mjs` in the root `base` (not inside a subdirectory) is loaded eagerly and follows the eager reload path (`___setImpl`) even when `mode: "lazy"` is configured. Only subdirectory wrappers use the lazy reset path.

### Summary Table

|                           | Eager Mode                                                  | Lazy Mode                                           |
| ------------------------- | ----------------------------------------------------------- | --------------------------------------------------- |
| **Before first access**   | Impl already loaded                                         | Proxy shell only (no impl)                          |
| **Reload mechanism**      | `___setImpl(newImpl)` - member diff against the fresh value | `___resetLazy(newMaterializeFunc)` - reset to shell |
| **Update visible**        | Immediately after `await reload()`                          | On next access to that namespace                    |
| **Memory freed**          | Old impl replaced immediately                               | Materialized children freed on reset                |
| **Root-level files**      | Eager path                                                  | Eager path (root files always eager)                |
| **Subdirectory wrappers** | Eager path                                                  | Lazy reset path                                     |
| **Proxy reference**       | Preserved                                                   | Preserved                                           |
| **Runtime writes**        | Kept                                                        | Kept (written back when the node loads again)       |

---

## Reference Preservation

The API object returned by `slothlet()` is a **stable proxy** that forwards property access to an internal `_currentApi` object. This means the same variable remains valid across reloads, `add()` calls, and `remove()` operations:

```javascript
const api = await slothlet({ base: "./api" });

// Add something at runtime
api.myProp = "custom";

// Reload from disk
await api.slothlet.api.reload();

// api is still valid - the same reference
console.log(typeof api.math.add); // "function" (fresh from disk)
console.log(api.myProp); // "custom" - a reload keeps runtime writes
```

A reload keeps what was written at runtime: a member set on the api root (`api.myProp = ...`), members written onto a module's nodes, and a value written over one of a module's own members (`api.math.add = customFn` stays `customFn`). This holds for a full reload (`api.slothlet.reload()`) and a reload by path or module ID (`api.slothlet.api.reload(...)`), in eager and lazy mode. The one exception is a node a `merge-replace` add carries a host object's members on, where a reload by path or module ID of the module that supplies its function drops the writes made through the node (see above, with its one exception). A deletion is a write too: a member deleted at runtime (`delete api.math.add`, `delete api.config.nested.key`, `delete api.tool`) stays deleted while the file still holds the member — when the file drops it too, the deletion is spent, and a later version of the file that has the member brings it back, at the file's place. A change to an exported array (`push`, an index set or delete, a `length` set) is kept, so the api reads after the reload as it read before it. A write or a delete made before a full reload is dropped for a member that an `add()` replaced while the reload ran: the added module stands. A reload by path rebuilds only what loading that path builds (see the paragraph after the resolution order list under [`api.slothlet.api.reload()`](#apislothletapireload)), so the files it does not read keep their nodes, and what was changed on them at runtime. A member a module created at runtime stays that module's, so the permission system still answers for it as before the reload. A write of the value a member already holds changes nothing and doesn't count as a write: if nothing else was written there, the member has what the file has after the reload. This holds for plain values, and for an array, a plain object or a function read from the api and written back. A Map, a Date or a class instance inside an exported object, or any object written from a module's own variable, counts as a write, because a change made inside it can't be seen. Only [`restart()`](#apislothletrestart) throws runtime writes away.

One case changes the reference at a path: a plain namespace that an `add()`, `reload()` or `remove()` makes callable (a later module's default export flattens onto it). A proxy's callability is fixed when it is created, so `api.<path>` gets a new, callable proxy; a reference taken before keeps reading, writing and enumerating the same namespace but stays non-callable. Re-read `api.<path>` to call it. See [O09](API-RULES/API-COLLISION-CONDITIONS.md#o09-namespace-vs-callable--callable-wins).

---

## ESM / CJS Cache Busting

Slothlet forces fresh module loading on every rebuild rather than serving cached imports:

**CommonJS** (`.cjs`, and `.js` files Node treats as CommonJS): each CommonJS leaf is loaded with its own `require.cache` entry cleared, so every instance and every reload gets a fresh module scope. The relative helpers it `require()`s come from a private cache per instance (see below).

**ESM**: A reload timestamp (`&_reload=…`) is appended to the cache-busted import path, causing Node's ESM loader to treat it as a new module specifier and re-execute the file. Bare package imports are not reloaded.

**Helpers** (relative / `file:` modules a leaf imports or requires) are one copy per instance, not per reload. A partial reload — `api.slothlet.api.reload()`, `api.slothlet.api.reload(path)`, or a reload by moduleID — re-imports the reloaded leaves against the instance's existing helper copy, so helper state is preserved and reloaded leaves keep sharing it with the rest of the instance. A full reload, `api.slothlet.reload()`, rotates the instance ID and gives every leaf one fresh helper copy. The new ID is `<id>_reload_<time>_<random>`, with a random part no code in the process can work out ahead of time, and it is claimed before the old one is let go: in the unlikely case it cannot be claimed, the reload fails with `INSTANCE_ID_IN_USE` and the instance stays on its current ID, still working. **Edits to helper code need a full reload** (a changed TypeScript helper is the exception: it is re-transpiled to a new cache file). See [MODULE-STRUCTURE.md → Helper Modules Are Per Instance](MODULE-STRUCTURE.md#helper-modules-are-per-instance).

**Adding a removed module again** works the same way. An `add()` under a moduleID that was added before and has since been removed (no mount of it is left) imports its files with a reload stamp, so it runs the code on disk now and each file's top level runs again; without it Node's cache would serve the import of the removed module. A first `add()` is a plain import, and an `add()` under a moduleID that still has a live mount (the same module mounted at a second path) is not imported again, so a live module never gets a second copy. The same rules as a partial reload apply to helpers: the instance's helper copy is kept. A path added again under a new moduleID is imported under that moduleID's own URL, so it is fresh as well.

So a reload works as a hot-reload trigger: after editing a file of the base modules call `api.slothlet.api.reload()`, after editing an added module's file reload it by path or moduleID, and after editing a helper call `api.slothlet.reload()`.

---

## Operation History and Replay

Every `api.slothlet.api.add()` and `api.slothlet.api.remove()` call is recorded in the instance's operation history in chronological order. The instance reload, `api.slothlet.reload()`, rebuilds the instance from disk — every file is read again — and then replays that history in order. With `{ instance: "keep" }` the reload keeps the instance ID instead of rotating it. ES module files and helpers that were already imported are not read again: an edit to a loaded file keeps its old answer and a file that no longer loads is not reported (in lazy mode this is the files that were loaded; a file never loaded is read fresh at its first access). A CommonJS file is read again by this reload too, so its edit shows, and it is reported when it no longer loads while its old copy keeps answering.

```javascript
const api = await slothlet({ base: "./api" });

await api.slothlet.api.add("plugins", "./plugins", { id: "core-plugins" });
await api.slothlet.api.add("tools", "./tools");

// Rebuilds the instance and replays both add() calls
await api.slothlet.reload();

// api.plugins and api.tools are still present after reload
```

A base reload — `api.slothlet.api.reload()` with no argument or `"."` — is different: it rebuilds the initially-loaded base modules only, and a module added at runtime stays mounted as it is; the base reload does not read the added module's files again. Because of that, `api.plugins` keeps answering with what it answered before the reload, and an edit to a file **already loaded** shows up only in a reload that reads them again: a reload by the module's path (`api.slothlet.api.reload("plugins")`), a reload by its moduleID (`api.slothlet.api.reload("core-plugins")`), or the instance reload `api.slothlet.reload()`. Each of those re-imports the added module's files, and a file that no longer loads is reported with the load failure's coded error (`MODULE_IMPORT_FAILED`, or `MODULE_THENABLE_EXPORT` for a callable `then` export) instead of being kept in silence. In eager mode the reload itself rejects with that error and the added module keeps its old copy, so `api.plugins` still answers as before. In lazy mode the module's top-level files are re-read by the reload the same way, but a file in a subfolder is only read when it is first needed: the reload resolves, and the failure reports at the first access into that file instead, with the old copy gone — the next call into it rejects with the same coded error.

The replay reproduces the full runtime state, including operations that are not plain path adds:

- **Scoped removals** (`remove(apiPath, id)`) are recorded with their module id and replayed as the two-argument form, so a scoped removal stays applied after `api.slothlet.reload()` instead of the module reappearing. A module's id survives an instance reload — the `add` op records `options.id` and it is reused on re-add — which is what lets the scoped remove resolve the same module on replay.
- **Synthetic / in-memory adds** (an inline function, an export map, or the `{ exports, … }` shorthand) record their original inline value as the replay source, so `api.slothlet.reload()` re-runs the identical synthetic add; the mount is not lost on a base reload and stays removable by its `moduleID` afterward.
- **A delete that took a module's member off** is recorded in the history at its place in the order, and the replay takes the member off the way the delete left it — so a full reload keeps the member off, and an add that mounted where the delete left the spot empty mounts there again and stands on its own after `api.slothlet.reload()` instead of merging into the rebuilt member (#1851). A delete of an ancestor takes the whole rebuilt subtree under it with it, so members beside the add's mount never come back. A reload by path rebuilds the module that still provides the member, which the replay does not stand against.

Targeted reloads (by path or moduleID) do not replay operation history - they operate on the existing namespace tree in-place. A reload by moduleID rebuilds that module's cache entry; a reload by path inside a module reads again only what loading that path builds (see the paragraph after the resolution order list under [`api.slothlet.api.reload()`](#apislothletapireload)), and nothing else of the module is read again.

---

## Module Ownership (moduleID)

Every module mounted via `add()` is tracked by a `moduleID`. If you don't provide one, slothlet generates a stable ID from the apiPath and resolved folder path.

A `moduleID` may contain **any character** — `:`, `/`, `.`, `-`, and so on all round-trip through `add` / `leaves` / `remove` / `reload`, so a namespaced convention like `vine:abc` or `plugin:opensearch:v1` is safe. Internally slothlet joins the id and its apiPath into a composite metadata key using a **reserved multi-character token** (`__slothlet_sep__`), not `:`, and stores the raw base id verbatim — so no ordinary character collides with the delimiter. The one token a `moduleID` (or an `apiPath`) may **not** contain is that reserved separator: `add()` refuses it up front with a named error (`MODULE_ID_RESERVED_SEPARATOR` for a supplied or auto-generated id, `API_PATH_INVALID` for an apiPath).

Ownership is **stack-based**: each API path maintains a history of which modules have written to it. Removing a module automatically rolls back to the previous owner for all paths it touched.

```javascript
// Two modules coexist at peer namespaces
await api.slothlet.api.add("plugins.auth", "./auth", { id: "auth-module" });
await api.slothlet.api.add("plugins.billing", "./billing", { id: "billing-module" });

// Reload only authentication
await api.slothlet.api.reload("auth-module");
// api.plugins.billing is unaffected

// Remove billing - rolls back to previous owner of plugins.billing paths
await api.slothlet.api.remove("billing-module");
```

You can inspect ownership at runtime when `diagnostics: true`:

```javascript
const api = await slothlet({ base: "./api", diagnostics: true });
api.slothlet.diag.owner.get("plugins.auth");
// Set { "auth-module" }
```

See [CONFIGURATION.md](CONFIGURATION.md#the-apislothletdiag-namespace) for the full `diag.owner` API.

---

## Calls During a Full Reload, and After One Fails

A full reload (`api.slothlet.reload()`) builds its new copy to the side and swaps it in at the end. Until the swap, every call (from the host or from module code, synchronous or after an `await`, through `self` or not, a call already in flight and work a module left behind: a timer, a listener, a promise chain) is answered by the copy the instance has, with everything that copy has: its permission rules, mode, policy and seal, its principals, its hooks, its metadata, its ownership and its api tree. Nothing of the half-built copy is reachable meanwhile. A change a call makes while the reload builds (`rules.add()`, `control.mode()`, `hook.on()`, `metadata.set()`, an `add()` or `remove()`) is made to the instance, and the new copy takes it at the swap. At the swap everything moves to the new copy at once. A call made while the reload builds keeps the `context` of the `run()` / `scope()` it was made in, its code is still its module's (`metadata.self()` names its leaf, and the permission system checks it as that leaf), on both runtimes.

A `run()` / `scope()` keeps the copy it started with after the swap too. Its calls (synchronous, after an `await`, through `self`, and from work it left behind: a timer, a listener, a promise chain) are answered by the api tree, permission rules and mode, hooks and metadata the instance had when the run started, while calls made outside any run, and runs started after the swap, get the new copy. A nested run starts on the copy of the run it was opened in. Each run keeps the `context` it had: only the copy of the instance stays behind, not the run's values. In lazy mode, a node of the run's copy that was never loaded loads the file as it is when the run first reaches it, as that copy's files did: under the instance ID the copy was loaded under, so it shares the copy's other files rather than the new copy's.

A run also has its own copy of what it changes. The first time code in a run changes the permission rules or event rules, the mode, read gating or the seal, a principal, a hook, metadata (a node's or global), an event subscription (or the delivery strategy) or a lifecycle subscription, that part of the instance is copied into the run, and the change is made there: the instance, sibling runs and runs opened before never see it, and it is gone with the run. A nested run starts from its parent run's copy, and from then on neither one's changes reach the other. Changes the instance makes after a run started never reach that run, and neither does a `restart()`: a run open across it keeps the rules, hooks, metadata and subscriptions it had. A run that changes nothing costs nothing for this; a run's first change to one part costs a copy of that part. Revoking a principal's cached facts (`principal.invalidate`) is not a change a run keeps to itself: it drops them in the copy the caller is answered from, and a copy made later resolves them again.

The api tree is copied the same way. The first time code in a run changes the tree (`api.slothlet.api.add()`, `remove()` or `reload(path)`, a module mount through `api.slothlet.api.modules`), the run gets a copy of the tree it reads and the change is made there: the instance, sibling runs and runs opened before never see the module it adds or removes, and it is gone with the run. Once a run has a tree of its own, everything module code in it writes into the tree (`self.x = …`) lands in that tree too, and members it creates are owned by the module that created them, as on the instance. A change the host makes through `api` in such a run reaches the instance, as it does before the run has a tree of its own, and is made in the run's tree too, where the host's reads and calls through `api` answer from (see below). A nested run starts on its parent run's tree, and from then on neither one's changes reach the other. A change the instance makes to its tree after a run started (an `add()`, a `remove()`, a `restart()`) gives every run still reading the old tree a copy of its own first, so it never reaches them. A run open across a `restart()` keeps its whole copy, tree, handlers and modules alike, and keeps loading its lazy nodes under the instance ID it was loaded under.

A copy is built from the modules the copied tree uses, without running any of them again: each file comes from the URL the copied tree imported it from (a CommonJS file from the module the copied tree loaded), the `add()` / `remove()` history is replayed onto it, and what was written into the tree at runtime is written into the copy. A run still reads the values of the tree as of its start (see [What a run's snapshot covers](CONTEXT-PROPAGATION.md#what-a-runs-snapshot-covers-and-what-it-doesnt)): the copy shares the modules with the instance, and what the instance changes in them after the start is saved for the run before it changes. A module's own variables are the exception: a change the module's code makes through them in the run reaches the instance, as listed there. A node a run read before it got its own tree answers from the run's tree, at its path, as a node a `restart()` replaced does. The build announces nothing to lifecycle subscribers, since nothing new is loaded. A run that never changes its tree pays nothing for this; the first change costs a build of the tree from the modules already loaded.

Inside a run, `reload()`, `restart()`, `shutdown()` and the root `shutdown()` / `destroy()` are refused with `RUN_LIFECYCLE_REFUSED`: a run is a snapshot of the instance as of its start, and none of them rebuilds, starts over or tears down a copy of it — not from the run's callback, its `run.self` view, a scope, a nested run, or the work the run left behind that still carries its context (a timer, a promise chain, a listener). The host asks for the reload, restart or shutdown outside the run. `api.slothlet.api.add()` / `remove()` / `reload(path)` inside a run still change the run's own tree, as above.

Until a run has a tree of its own, a write through `self` from the run stays in the run under the default `"full"` isolation, whose `self` of its own is taken as the run starts (and what it wrote goes into the run's tree once it has one), while under `isolation: "partial"` a synchronous `self.x = …` reaches the instance's tree (see [CONTEXT-PROPAGATION.md](CONTEXT-PROPAGATION.md#isolation-modes)). Inside a run `api` is the instance's api, in both isolation modes: any change made through `api` from such a run (a member set or defined on it, a deletion, `Object.freeze` and the other closings, `Object.setPrototypeOf`) reaches the instance's tree, and once the run has a tree of its own it is made at the same path of the run's tree too. A host that wants its own changes kept in the run makes them through the run's view, which [`run.self()` / `scope({ self: true })`](CONTEXT-PROPAGATION.md#apislothletcontextrunselfcontextdata-callback-args) hands its callback. A synchronous write the instance makes reaches the runs that read its tree.

A run's copy lives exactly as long as the run needs it: until the run's callback has settled and every piece of work the run began has finished. That work is a timer until it fires or is cleared (through the global clearing functions, the ones `node:timers` exports, `close()` or `[Symbol.dispose]()`, by the handle or by the id it gives as a number, `clearTimeout(+timer)`), an interval until it is cleared, an immediate, a microtask or a `process.nextTick()` callback until it has run, a `scheduler.postTask()` callback until it has run or its signal aborted it, a promise until it settles, a listener on an `EventEmitter` or an `EventTarget` until it is removed (a `once` listener until it has run, one given a `signal` until that aborts), an `on<event>` handler property until it is replaced or cleared, an observer (`MutationObserver`, `PerformanceObserver`, `ResizeObserver`, ...) from its first `observe()` until it is disconnected or has nothing left to observe (its callback runs in the run that constructed it, on either runtime), and a Node callback (`fs.readFile(file, cb)`, `dns.lookup(host, cb)`, ...) until it has been called. Work that such work begins while it runs counts too. Once the count reaches zero the copy is torn down, never in the middle of the work that finished it: on a later macrotask, or, for code that awaits runs one after another without letting a macrotask pass, on a microtask once a batch of later runs has finished too, so such a loop keeps a bounded number of finished copies however many runs it makes. Its forked parts go, its own api tree goes with what goes with it (its ownership, versions and event subscriptions, and the modules mounted only in it), and a node of that tree still held somewhere answers from the instance's tree at its path, the copy it read through to goes when it was the last run reading it, and with it the import scope of an instance ID a reload left behind, which a kept copy holds until then. A value a run hands out through the runtime `context` export does not keep its copy: code reached that way after the copy is torn down answers from the instance. `shutdown()` tears down every copy still kept. Work that can no longer run counts as finished once it is garbage collected: a promise nobody can settle any more, a listener or handler left on an emitter or target that is itself collected, an observer collected while it observes. Work that is still reachable and never finishes keeps the copy, by design: a listener left on an emitter that lives on, an interval never cleared, a pending promise someone can still settle, so the copy stays until that work ends or the instance shuts down.

A reload replaces what a module's earlier load made: the functions its code created and, on the async runtime, the store that code ran in. Call that the replaced generation. What holds it is the same work a run's copy lives by: a call still in flight, a timer, an interval or an immediate, a listener, a pinned resource or snapshot, a promise the load's own code made, and the work any of those starts while it runs — an interval whose callback ends it and arms the next one, a promise counted toward the generation whose reaction registers a listener, a callback the load pinned that starts a timer of its own. Once nothing of the generation holds on any more, it drains: at the reload's end if nothing held it then, otherwise when the last holder ends, on a later macrotask — never in the middle of the work that finished it. A reload that fails replaces nothing and drains nothing.

Some holders slothlet cannot see. A closure only the host keeps (one stored on `globalThis`, or held by a host object), a server handler the host registered, a `MessageChannel` port: none is a holder slothlet counts, so none delays the drain of what slothlet does count. A handler the host holds keeps working as the code the old load made, with the context it had.

One full reload runs at a time: a `reload()` asked for while another builds starts once that one has finished, and so do `shutdown()` and `restart()`. A `reload()` asked for by the build itself (a startup routine of the new copy, or a module's code while it loads) is refused with `RELOAD_IN_PROGRESS`, as it could never start.

The build is told apart from everything else by an `AsyncLocalStorage`. A host with none (a browser) cannot keep the two apart, so there calls made while the reload builds reach the new copy's components: before any module of the new copy loads, those take the permission rules, mode and policy, the principals, the hooks, the metadata and the event-delivery strategy the instance has, so a call is held to the same rules and hooks as before. The seal goes back on at the end of the reload there (the replayed `add()` history registers rules of its own), and a call made meanwhile reaches the api tree as the build has it. Once the reload is done, a run opened before it keeps the copy the instance had before it, as above.

A full reload that fails leaves the instance as it was. Whether it fails before the new ID's context exists (the ID cannot be claimed, the context cannot be set up) or while the new copy loads (a module throws), every call keeps answering from the copy the instance had, with the hooks, metadata, permission rules and `add()` / `remove()` history it had, and the error propagates from `reload()`. A later reload that succeeds switches to the new copy, and `shutdown()` cleans up either way.

---

## `api.slothlet.restart()`

`api.slothlet.reload()` is deliberately **not** a clean slate: it keeps references, replays the runtime `add()` / `remove()` history, and keeps hooks, runtime permission rules, metadata and runtime assignments. `restart()` is the opposite — it behaves exactly as if the instance were created again from the `slothlet({...})` call that made it, but behind the same `api` reference.

```javascript
const api = await slothlet({ base: "./api" });

api.conn.handlers = { onSend }; // runtime assignment
await api.slothlet.api.add("plugins", "./plugins");

await api.slothlet.reload(); // api.conn.handlers and api.plugins are still there
await api.slothlet.restart(); // both gone — the instance is back to its original config
```

A restart:

1. emits `restart` on the old instance,
2. shuts the old instance down through the normal teardown path — `mode: "shutdown"` routines, the root `shutdown` hook, then the internal teardown (emits `shutdown`; clears the context store, ownership, the permission / version / event managers, the old instance's hold on the patched built-ins, and the TypeScript transform cache; the restart keeps those built-ins patched until the new instance has loaded, see [LIFECYCLE.md](LIFECYCLE.md#instance-events)),
3. builds a **new instance** from the **original config** under a new instance ID — every module is imported fresh (cache-busted), so module-scope state starts over — and emits `init` on it,
4. swaps it in behind the existing `api` root proxy, re-points held references, and emits `restarted`.

See [LIFECYCLE.md](LIFECYCLE.md#instance-events) for the four events and who receives them.

On a lazy api the rebuilt instance starts with nothing loaded, as a fresh lazy instance does. A synchronous read of a member that has not loaded yet gets the stand-in for it (see [LIFECYCLE.md](LIFECYCLE.md#changes-before-a-node-loads)), not its value, and starts the load. Every read made before the load finishes gets the stand-in too, in the same tick or after a microtask. Once the load has finished, reads give the value, and an awaited read (`await api.data.obj`) waits for it. A `restart()` in a `run()` / `scope()` is refused with `RUN_LIFECYCLE_REFUSED`.

### Reload vs restart

|                                                   | full reload (`api.slothlet.reload()`)                                                              | `restart()`                                             |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| Rebuilds from                                     | the current config                                                                                 | the **original** `slothlet({...})` config               |
| Module-scope state                                | fresh (modules re-imported)                                                                        | fresh (modules re-imported)                             |
| Runtime `add()` / `remove()` history              | replayed                                                                                           | **dropped**                                             |
| Runtime hooks (`hook.on`)                         | kept                                                                                               | **dropped**                                             |
| Runtime permission rules, event rules, principals | replayed                                                                                           | **dropped** (config-declared rules re-applied)          |
| Runtime event subscriptions (`event.on`)          | dropped                                                                                            | **dropped**                                             |
| Runtime lifecycle subscribers (`lifecycle.on`)    | dropped                                                                                            | **dropped** (config `lifecycle` handlers re-subscribed) |
| User metadata (`metadata.set` / `global`)         | kept                                                                                               | **dropped** (config `metadata` re-applied)              |
| Runtime assignments (`api.x = …`, `self.x = …`)   | kept                                                                                               | **dropped**                                             |
| `control.seal()`                                  | preserved                                                                                          | **dropped** — the new instance starts unsealed          |
| `api.slothlet.env` snapshot                       | kept                                                                                               | re-captured (a new instance)                            |
| Instance ID                                       | rotated (`<id>_reload_<ts>_<random>`)                                                              | new                                                     |
| Code the replaced modules handed out              | acts on the reloaded instance                                                                      | refused while the permission system is on (below)       |
| `api` reference                                   | preserved                                                                                          | preserved                                               |
| Held child references (`const conn = api.conn`)   | see [Reference Preservation](#reference-preservation)                                              | re-pointed to the new instance's node at the same path  |
| Lifecycle events                                  | `impl:changed` per replaced leaf; `init` (`reload: true`) when it brings back a shut-down instance | `restart` → `shutdown` → `init` → `restarted`           |
| Gated by                                          | `api.mutations.reload`                                                                             | `api.mutations.reload`                                  |

### The original config

The config object passed to `slothlet()` is snapshotted when the instance is created: plain objects and arrays are copied (and the copy frozen), so mutating your own options object afterwards does not change what a restart rebuilds from. Functions, class instances and other non-plain values are kept as passed, and the top-level `reference` and `context` objects are kept by identity — they are your live objects, handed to the new instance just as the original call handed them over. A relative `base` stays resolved against the file that made the original `slothlet()` call, not against the caller of `restart()`.

### Held references

The `api` root keeps working unchanged. A reference to anything below it — `const conn = api.conn`, `const add = api.math.add` — is re-pointed: from the moment the swap completes, every operation on it (property reads and writes, calls, `in`, key enumeration) is forwarded to the node at the **same path** in the new instance, resolved afresh on each use, so the reference keeps following any number of restarts. The resolution is ordinary property access from the root, with the same lazy materialization and the same read-level permission gate as re-reading `api.<path>` would have.

If the path no longer exists after the restart — typically a mount made at runtime with `add()`, which a restart does not replay — using the reference throws `RESTART_REFERENCE_UNRESOLVED`:

```javascript
await api.slothlet.api.add("plugin", "./plugin");
const plugin = api.plugin;

await api.slothlet.restart();
plugin.ping(); // throws SlothletError RESTART_REFERENCE_UNRESOLVED ('plugin' no longer exists)
```

A held reference keeps the `typeof` it had when it was taken (a proxy's callability is fixed at creation), so a path that changed from a namespace object to a function across the restart is best re-read from `api`.

### Code the replaced modules handed out

A restart starts the instance over, so the modules it replaced own nothing afterwards. With the permission system on, everything their code does through `self` after the restart is refused (`PERMISSION_DENIED`): a function, a bound function, a closure or the method of an object a module returned before the restart, and an `AsyncLocalStorage.snapshot()` its call took, whether the host runs it outside any call or inside a `run()` / `scope()` it opens. Read the member again from `api` (or a held reference, which is re-pointed) to reach the new instance's code. With the permission system off, such code keeps working and acts on the rebuilt instance, as code a reload replaced does. A `reload()` is not a restart: code its replaced copy handed out acts on the reloaded instance, with the permission system on or off.

A `restart()` called inside a `run()` / `scope()` is refused with `RUN_LIFECYCLE_REFUSED` (see [Calls During a Full Reload, and After One Fails](#calls-during-a-full-reload-and-after-one-fails)), and a `reload()` in a run is refused the same way, so there is no replaced copy of a run to judge handed-out code against: code the modules of the run's copy handed out keeps the standing it had in the run. The instance outside the run, and code its modules handed out, are not affected.

### Calls in flight and concurrent restarts

`restart()` does not wait for calls that are already running, and does not reject them: as with `reload()`, a call that began before the restart finishes on the old implementation (only in-flight lazy materializations are drained, by the teardown). A `self` lookup inside such a call reaches the new instance once the swap is complete. Calling `restart()` again while one is in progress returns the same promise — the two calls share one restart.

### Errors

- A throwing `mode: "shutdown"` routine or root `shutdown` hook does not stop the restart; the old instance is still torn down, the new one is built, and the error is re-thrown once `restarted` has been emitted.
- If building the new instance fails (for example a module that no longer parses), the old instance is already shut down and the error propagates; fix the cause and call `restart()` again — the original config is still retained. A `run()` / `scope()` open across the failed restart is refused as well, as after `shutdown()`: the copy it kept belongs to the instance that ended, so its modules' calls through `self` throw `CONTEXT_NOT_ACTIVE_SELF`.
- `restart()` throws `API_MUTATION_DISABLED` when `api.mutations.reload` is `false`.
- `restart()`, like `api.slothlet.reload()`, throws `API_ROOT_CLOSED` when the host has sealed, frozen or closed the api root to new members (`Object.seal(api)` and the like): a closed root keeps the members it holds, as a closed object does, so it cannot take the ones a rebuild makes. `api.slothlet.api.add()` of a new member at the root is refused the same way; members below the root still reload and take adds.

### Permissions and the seal

A restart is a fresh `slothlet({...})` call, and that includes the permission policy: the new instance has **exactly the rules declared in the original config** — every rule, event rule and principal added at runtime is gone — and it is **not sealed**, even if the old instance was. If the host relies on `control.seal()`, it seals the new instance again after the restart (for example from a config-declared `restarted` lifecycle handler, or after `await api.slothlet.restart()`).

Because a restart discards the runtime policy, **modules cannot call it by default**: a built-in rule denies `slothlet.restart` to every module, the same way `slothlet.permissions.control.**` is protected. Like every built-in rule, it applies only when the instance has a `permissions` config: with no `permissions` block the permission system is off, and modules can call `restart()` (as they can `reload()` and `shutdown()`). The host is never gated. To let a trusted module restart the instance, add an instance rule on the same exact target — it outranks the built-in:

```javascript
const api = await slothlet({
	base: "./api",
	permissions: { rules: [{ caller: "admin.**", target: "slothlet.restart", effect: "allow" }] }
});
```

See [PERMISSIONS.md](PERMISSIONS.md#restart--host-only-by-default).

---

## Lifecycle Events

The lifecycle system emits events for each wrapper impl change during mutations. Subscribe via `api.slothlet.lifecycle`:

```javascript
// Subscribe from the internal system - access via diagnostics or direct handler
const unsubscribe = api.slothlet.lifecycle.on("impl:changed", (data) => {
	console.log(`${data.apiPath} updated`, data.source, data.moduleID);
});

await api.slothlet.api.reload("plugins");

unsubscribe(); // clean up
```

| Event                   | Fires when                                                                     |
| ----------------------- | ------------------------------------------------------------------------------ |
| `impl:created`          | A new API path is registered for the first time                                |
| `impl:changed`          | An existing API path's implementation is replaced (reload, add with overwrite) |
| `impl:removed`          | An API path is deleted via `remove()`                                          |
| `materialized:complete` | A lazy-mode namespace finishes materializing after first access                |

Each event handler receives an object with:

- `apiPath` - dot-path of the affected API member
- `wrapper` - the wrapped leaf; read its implementation via `wrapper.____impl` (the raw `impl` field was removed in v3.16.x, #398)
- `source` - e.g. `"initial"`, `"hot-reload"`, `"lazy-materialization"` (see [LIFECYCLE.md](LIFECYCLE.md) for the full set)
- `moduleID` - the module identifier that triggered the event
- `filePath` - source file path (when available)

See [LIFECYCLE.md](LIFECYCLE.md) for the full lifecycle events reference.
