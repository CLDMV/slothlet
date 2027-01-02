# Context Propagation

Slothlet provides automatic context preservation across all asynchronous boundaries in your API modules. Context is maintained through EventEmitters, class instances, and all other async patterns without any configuration or code changes.

## Overview

Context propagation ensures that the `context` object and full `self` API access are available in every callback, event handler, and method call in your API modules, regardless of how deeply nested or asynchronous the code becomes.

**Key capabilities:**

- Automatic EventEmitter context propagation
- Transparent class instance context wrapping
- Per-request context isolation (`api.slothlet.context.run` / `api.slothlet.context.scope`)
- Configurable isolation modes (partial and full)
- Zero configuration required for automatic propagation
- Works with all async patterns (TCP, HTTP, custom EventEmitters)
- Clean shutdown support

## Table of Contents

- [Live Bindings](#live-bindings)
- [A Call's Promise](#a-calls-promise)
- [Per-Request Context Isolation](#per-request-context-isolation)
- [EventEmitter Context Propagation](#eventemitter-context-propagation)
- [Class Instance Context Propagation](#class-instance-context-propagation)

---

## Live Bindings

Access live-bound references in your API modules via the runtime module.

The runtime exports `self`, `context`, and `instance` (`instance.id` is the running instance's id: a string inside a call, undefined outside one). Note that `reference` is **not** a runtime export - reference data is merged directly into the API at initialization and is accessible via `self` alongside your API modules.

```javascript
// Reference data is merged directly into the API - accessible via self
const api = await slothlet({
	base: "./api",
	reference: {
		md5: (str) => crypto.createHash("md5").update(str).digest("hex"),
		version: "3.0.0",
		utils: { format: (msg) => `[LOG] ${msg}` }
	}
});
// api.md5, api.version, api.utils are all available
// Inside API modules: self.md5, self.version, self.utils
```

### ESM Module Example

```javascript
// In your API modules (ESM)
import { self, context } from "@cldmv/slothlet/runtime";

export function myFunction() {
	console.log(context.user); // Access live context
	return self.otherModule.helper(); // Access other API modules

	// Reference data is merged directly into the API and accessed via self
	const hash = self.md5("hello world");
	console.log(self.version); // Access reference data
}

export function processData(data) {
	// Call another module from anywhere in the API tree
	const processed = self.cjsModule.process(data);

	// Use reference utilities directly via self
	const logged = self.utils.format(`Processed: ${processed}`);
	return self.md5(logged);
}
```

### CJS Module Example

```javascript
// In your CJS modules
const { self, context } = require("@cldmv/slothlet/runtime");

function cjsFunction(data) {
	console.log(context.env); // Access live context

	const hash = self.md5(data); // Reference data accessed via self

	return self.esmModule.transform(hash); // Access ESM modules from CJS
}

module.exports = { cjsFunction };
```

### TypeScript Module Example

`.ts` and `.mts` modules use the same import — `self`, `context`, and `instance` are all reachable from TypeScript exactly as they are from `.mjs`. (Slothlet writes the transpiled output to a project-local cache file so Node's resolver can anchor the bare specifier; details in [TYPESCRIPT.md](TYPESCRIPT.md). This was fixed in v3.5.0 — earlier versions could not import bare specifiers from `.ts` files.)

```typescript
// In your TypeScript modules
import { self, context, instance } from "@cldmv/slothlet/runtime";

interface RequestContext {
	requestId?: string;
	user?: { id: string };
}

export function tsFunction(data: string): string {
	const ctx = context as RequestContext;
	const tag = `${instance.id}/${ctx.requestId ?? "anon"}`;
	const hash = self.md5(data);
	return `[${tag}] ${self.esmModule.transform(hash)}`;
}
```

### Timers and queues a file starts while it loads

A file's top level runs under the file's own module: the async runtime loads each file inside a store that names it, and the live runtime pins what the file registers while it loads. So a timer, a job queue or a listener started at the top of a file has `self` and `context` when it runs after the file has loaded, and the permission system sees the file's module as the caller of whatever it runs (see [PERMISSIONS.md](PERMISSIONS.md#file-level-code-has-its-own-permission-path)). `self` is not usable at the top level itself: a file's top level runs before its leaves exist, so reading `self` there throws `CONTEXT_NOT_ACTIVE_SELF`. This holds on every load of the file, a reload included (by path, by folder, by module or of the whole instance), even though the file's node from the earlier load is still in the tree. The same goes for code the top level runs before the file has finished loading: a timer, an immediate or a `process.nextTick` callback it queued that fires before the load ends (one that fires after the load has `self`), a microtask it queued, and a callback it hands a leaf to call, which runs as the top level and not as the leaf. The rule holds when the load runs inside the host's `run()` or `scope()`, and for a helper file's top level on a load or a reload. The leaf's own code keeps its `self`, and so do a helper's exported functions once its top level has run: called by a leaf, they read that leaf's `self` (see [PERMISSIONS.md](PERMISSIONS.md#self-requires-an-executing-module)). Setup that needs the api belongs in a lifecycle routine, such as an `initialize` export, which runs once the api is built (see [LIFECYCLE.md](LIFECYCLE.md#routines)). A file that builds another slothlet instance while it loads can use that instance as usual: the inner instance's code, run from something the loading file started, reads its own `self` and `context`.

One case runs in another file's flow: when two api files import a module with its own top-level `await` and the other file started loading it, this file is evaluated in that file's load. A timer it starts at its top level there is still held to its own module alone, on both runtimes — what the timer runs past the first `await` of an async callback of its own is held to the flow's module as well on the async runtime, where nothing on the stack says whose the continuation is; see [PERMISSIONS.md](PERMISSIONS.md#file-level-code-has-its-own-permission-path) and [#762](https://github.com/CLDMV/slothlet/issues/762).

### `AsyncLocalStorage.snapshot()`, `bind()` and `AsyncResource` in the live runtime

These three capture Node's async context when they are made and restore it when they run code. In the async runtime slothlet's store is part of that context, so code they run later is the module that made them. The live runtime keeps identity outside Node's async context, so it patches them: `AsyncLocalStorage.snapshot()`, `AsyncLocalStorage.bind()`, and `AsyncResource` (its constructor, `runInAsyncScope()`, which a resource's `bind()` runs through, and the static `AsyncResource.bind()`). What a snapshot, a bound function or a resource runs is pinned to the load or call of the module that made it (or to the host's `run()` / `scope()` it was made in), so the code of the module that made it carries that module and that call's context, with the call that runs it as a caller too, as in the async runtime.

Whoever holds a resource chooses the code it runs, so the pin is kept only for the code it was made for. The rule is the async runtime's for code that enters another flow by itself (see [below](#code-that-enters-another-flow-by-itself-async-runtime)), told from the stack:

- **The maker's own code keeps the pin**: a function of the module (or the file's load, or the host) that made the resource, run through it by anyone (as a pool runs a requester's callback), and code that function calls. So does any code the maker's own code, or the host's, runs through the resource, except that a resource made by a call one module's code made into another inside a run is that call's alone: the host's code entering it reads nothing of the run. Only the file whose code made the resource counts as its maker (the host, for one made in its own `run()` / `scope()`), not the calls above it: the code of the module whose run it is reads nothing of a resource another module's call made there. A resource a module's code made in a run the module opened itself is the module's, whoever called the module, so the host's code entering it keeps the run; when the module was called from inside a run of another module's, the resource is that call's alone and the host's code reads nothing of it. The async runtime tells code in an `AsyncResource`'s scope the same way ([#1524](https://github.com/CLDMV/slothlet/issues/1524)); elsewhere (a snapshot, a timer) the code of every call of the flow, the calls above it included, keeps the flow there.
- **Anyone else's code runs as the code that used the resource**: a module running its own function through another request's resource, snapshot or bound function, or through one another module's file made while it loaded, runs as its own call, with its own request's context, as if nothing had been pinned. This holds whether the call, load or `run()` / `scope()` the resource was made in is still running or has returned: a timer or other work such code starts there belongs to its own call's run, not to the one the resource was made in. This holds whatever `permissions.caller.provenance` says, and with the permission system off: such code never reads the other request's context, never acts as the module that made the resource, and never writes as it.
- **Told when the code first reads anything** (`context`, `self`, a call into the api, a callback it registers), and again on each read until the code is found to be someone else's; from then on the rest of that stretch of synchronous code runs as the code that used the resource. In Node the code is also told when it makes its first promise (its first `await`, say), so an async function of the maker's that awaits before reading anything keeps the maker's context and caller after its `await`s, as on the async runtime, while anyone else's async function run through the resource picks up after its `await` as the code that used the resource. In a browser (no promise hooks) an async function that reads nothing before its first `await` is not told in time, so the pin is not held for what runs after that `await`: that code is told from the stack like any code no pin holds, and a function of the maker's that awaits first then sees the context of whichever flow runs it, not the maker's.
- **The runner slothlet hands Node is not a way in.** The patched `runInAsyncScope()` calls Node's own method through a reference taken when slothlet loads (or, while an instance on the async runtime runs in the same process, through the async runtime's own wrapper over that method, held the same way, so a method put on the class's prototype since changes nothing; see [below](#code-that-enters-another-flow-by-itself-async-runtime)), and the runner it passes runs only the function slothlet's code put there: code that replaces `runInAsyncScope` on the class's prototype and calls the runner it receives with a function of its own runs that function unpinned.

- **No store of slothlet's own.** The live runtime creates and runs no `AsyncLocalStorage`; slothlet makes its store when the first instance on the async runtime is created. Where Node runs with `--no-async-context-frame` a store that has run switches async hooks on for the whole process, so a process whose instances all use the live runtime leaves them off (`AsyncResource` and the patches here do not switch them on).
- **Live runtime only.** These patches are the live runtime's. The patches are installed when the first live instance in the process is created and removed when the last live instance shuts down; while any live instance is running they stay in place. The async runtime wraps only `AsyncResource.prototype.runInAsyncScope()`, to carry the run around an entry into the resource's scope (see [below](#code-that-enters-another-flow-by-itself-async-runtime)); that wrapper is installed when the first async instance starts, and when the last one shuts down Node's own method is back in place.
- **Code outside slothlet runs as before.** A snapshot, binding or resource made while no module's load or call is running pins nothing, and Node's own functions do the same work. Arguments, receivers and results pass through. The wrapped methods answer `name` and `length` as Node's own do.
- **`AsyncResource` is a different class object while patched.** `require("node:async_hooks").AsyncResource` (and the ES module export, which Node refreshes) is a subclass of Node's class while the patches are installed. `instanceof` answers as before against either class, but comparing the class with `===` against a reference saved before the first live instance (or after the last one shut down) is `false`.
- **A subclass made earlier keeps Node's class.** A library that subclassed `AsyncResource` before the first live instance was created extends Node's class, not the patched one, so its resources are not pinned. The same holds for the class kept in a variable before then (`const { AsyncResource } = require("node:async_hooks")` at the top of a file loaded earlier); an ES module's named import follows the refreshed export.
- **Node's `AsyncContextFrame`.** Where it is off (Node run with `--no-async-context-frame`), Node keeps what every `AsyncLocalStorage` holds on async resources module code can reach. With permissions on, the permission baseline's `async-context-frame` check reports it ([PERMISSIONS.md](./PERMISSIONS.md#the-baseline)), and strict does not start.
- **Not tested against third-party users of these APIs.** The patches are covered by slothlet's own tests; libraries that build on `AsyncResource` or `AsyncLocalStorage.snapshot()` / `bind()` have not been tested against them.

### Code that enters another flow by itself (async runtime)

Node gives a flow's async context to any code that holds an async resource of that flow: an `AsyncResource` made there (its `runInAsyncScope()` and `bind()`), a function `AsyncLocalStorage.snapshot()` or `AsyncLocalStorage.bind()` made there, or the context Node keeps on a timer or a resource, copied onto a timer of the code's own. The same holds for what a module's file makes while it loads, which carries that module's load. A module's code that runs itself in another request's flow, in a `run()` / `scope()` the host opened, or in another module's load this way does not get that flow. It acts outside it, as the leaf it is written in, with the instance's own context: `context` holds the instance's keys and none of the flow's, `metadata.self()` names the module's own leaf, `metadata.caller()` returns `null`, permission rules (and their `condition`s) are checked for the module against the instance's context, and it has none of the host's standing. Code no single leaf stands for (evaluated code, a file several instances hold untold apart) is refused.

An `AsyncResource` entered with `runInAsyncScope()` from inside a run a module opened (its own `run()` / `scope()`, or the one the calling code's call was made inside) is the exception, as on the live runtime ([#1524](https://github.com/CLDMV/slothlet/issues/1524)): code that is not the resource maker's runs in that run, as its own call, instead of with the instance's own context. This holds whether the resource was made in another request's flow, in a `run()` / `scope()` that has returned, by a module's call outside every run, or by the host outside every run, and it holds after an `await` in the scope and in a timer or promise chain the scope's code starts. An entry with no run around it reads nothing, nor anything of an earlier entry's run, and the maker's own code keeps the resource's flow. A resource made inside an entered scope holds that entry's run in the same way: the maker's own code entering it later keeps the run, while the run is open and after it has returned, as with a resource made in a `run()` / `scope()` that has returned, and anyone else's code entering it with no run around the entry reads nothing of it, as on the live runtime. Only the file whose code made the resource is its maker: a resource another module's call made inside a module's run, in an entered scope or not, keeps the run for the code of the file that call ran alone, while the code of the module whose run it is, and the host's code, read nothing of it, on both runtimes. A resource a module's code made in its own run keeps the run for the host's code too, whoever called the module, unless the call into the module was made inside another module's run; a reload in between changes none of this. The host's own code counts as the host's in whatever store it runs, on both runtimes: in the scope of a resource whose run the host keeps it reads the run's context and calls leaves as the host does anywhere, while the run is open and after it has returned, and so do a timer, an immediate, a promise reaction or a listener the host starts there. Who started the code counts: a host function that a module's code calls in the scope (directly, through `.call()`, `.bind()` or `Reflect.apply()`, as a getter or a `Proxy` trap, or one it kept and calls later, before and after the function's own `await`s) runs only as far as both the host and that module are allowed (`permissions.attribution`), exactly as it does outside any scope, while the host's function that a module's `AsyncResource` subclass runs from its override of `runInAsyncScope()` or `bind()`, called by the host itself, is still the host's. A module's own code that goes on in the scope after a host function it called has returned runs as that module, after its `await`s too. Where the host's code reads nothing of the run (a resource another module's call made inside a module's run), what it starts in the scope runs as the host outside every run as well. A module's code in the scope is still held to that module's rules, and another module's function the host runs there acts as that module. A resource the module's own callback makes is the module's even when the callback runs inside another module's call (a function the module handed `other.callback()`, say, or a class of the module's that the other module constructs), and also when the callback makes it through a package or a helper it calls, which act for their caller: its file made it, so the module's own code and the host's keep its run, and the other module's code reads nothing of it. A resource a module's `run()` / `scope()` returns as its value keeps the run in the same way, and reaches the host as the resource itself on both runtimes. Code that put itself in a run it is not part of (a module's function run through a snapshot of another flow, say) acts outside that run, as above, so a resource it enters there carries nothing in. While the async runtime's wrapper over `runInAsyncScope()` cannot be put in place (the prototype is frozen, or an accessor there keeps its own method), the entered code is told from the stack alone, as described below.

A run the host opened around the entry is meant to carry in on neither runtime: a host's run does not reach module code through a resource the host made, so a module's call made inside the host's `run()` / `scope()` that enters such a resource reads nothing in the scope, as with any other flow it enters by itself. The async runtime answers that way. The live runtime currently runs that code as its own call made inside the host's run, so it reads the host's run's context; this is a known difference, tracked in [#1755](https://github.com/CLDMV/slothlet/issues/1755).

The flow is told by the code running, read from the stack: the frames from the access out to where slothlet entered a call, or where the job began. These keep the flow:

- **The flow's own code**: the host's code, and the code of the calls of the flow (the call and the calls above it), including after an `await` and in a timer or listener of their own.
- **Code the flow's own code calls**: a module's function the host or a call of the flow calls, synchronously, keeps the flow it is called in, after an `await` too.
- **A call's own function run through its resource**: a module holding a call's `AsyncResource` that runs the call's own callback with it (as a pool runs a requester's callback) gives that callback the call's flow.
- **A resource's scope put in place by the flow's own code**: the host or a call of the flow running another module's function with a resource of the flow.

Once a module's code that entered a flow by itself is told apart, the rest of that stretch of synchronous code runs outside the flow, and so does everything it hands Node from there: a promise's `then()`, a timer, the code after its own `await`. A function or an api node it hands Node (`Promise.resolve(x).then(self.other.read)`) runs outside the flow when Node calls it, with the instance's own context, as a call the module made itself would. The flow's own code running there keeps the flow: the host's code the module's code calls, and the owner of the resource running it again. With `AsyncContextFrame` off (Node run with `--no-async-context-frame`) Node keeps the store on the async resource itself; slothlet takes it back off once that stretch of synchronous code ends, so a job the resource's owner hands Node through the same resource within that same stretch also runs outside the flow.

A module's function the flow's own code hands Node to call later keeps the flow too: passed straight to `promise.then()`, `setTimeout()`, `setInterval()`, `setImmediate()`, `queueMicrotask()` or `process.nextTick()`, or added as a listener of an event Node emits. Nothing of the flow's is on the stack when Node calls it, which is the shape of code that entered the flow by itself, so such a job is told by where it was made instead of by its frames (below). The function itself is what a call hands back, inside a `run()` or `scope()` or outside every run, so `===` holds between the two and `emitter.off(fn)`, a `Set` or a `Map` key, or a memoised lookup find it again; with the permission system on and `permissions.caller.attribution` at its default (`"precise"`), it comes back as its module's stand-in instead, the same one every time. What a module's async function runs after an `await` is part of the job that ran it, and keeps the flow the same way.

A `run()` / `scope()` is isolated in every permission mode (no `permissions` config, `"off"`, `"disabled"`, `"on"`, `"strict"`): code that entered another run by itself never gets that run's context or the identity `metadata.self()` / `metadata.caller()` report there, whether the permission system is on or not. The permission mode decides only what such code is allowed to do. A job such code hands Node is told apart too, even when the code never touches slothlet inside the flow (it reads `self.other.read` outside, then only passes it to `promise.then()`, `setTimeout()`, `setImmediate()`, `queueMicrotask()` or a nested `AsyncResource` inside): slothlet installs an `async_hooks.createHook()` hook (two, see below) while any instance on the async runtime exists, whatever its permission mode, and removes it after the last one shuts down. The live runtime installs no `async_hooks` hook: in Node it uses V8's promise hooks instead (see the [runtime note](#concurrent-run-and-scope-flows-in-the-live-runtime)), and in a browser it has no hook at all. The hook returns at once for a resource made outside every flow, but Node runs it for every promise and callback in the process: measured on Node 26 per `await` of a `then()` (three promises), it adds about 0.9 µs outside every flow and about 1.3 µs inside a `run()` or a call, and per `await` of a `setImmediate()` about 0.9 µs outside and 3.2 µs inside (Node 26 with `--no-async-context-frame`: about 0.9 µs and 1.2 µs per promise `await`, 0.9 µs and 3.5 to 4 µs per immediate). A timer's callback costs the same as an immediate's, which next to a timer's own millisecond is lost in the noise.

The same hook records the jobs the flow's own code hands Node, and these are told by where they were made instead of by their frames. A promise's job the flow's code made runs in the flow when Node runs it: the code after an `await` in a module's function the flow called (a closure a call was handed, say), and a function passed to `then()`. So does a timer, an interval, an immediate, a microtask or a `process.nextTick()` callback the flow's code made, as long as it still runs the function it was made with: a timer whose callback was replaced after it was made, or a microtask's resource entered again by code that got hold of it, does not count. A promise and a tick object carry the async id `AsyncResource.prototype.runInAsyncScope()` reads, so code holding one (a promise the host handed it inside a `run()`, the object `executionAsyncResource()` returns inside a tick callback) can run its own function in that job's scope later, with `AsyncContextFrame` on after copying the context frame of a resource of the flow onto it. Only a job Node itself began counts: Node begins a promise's or a tick's job with no other callback running below it, a tick's only once, and a promise's without running async hooks that leave promises out, so slothlet installs a second hook created with `trackPromises: false` alongside the first. A scope put in place by code is told by its frames instead: a module's own code acts outside the flow, as above, and the host's code keeps it. The second hook runs for every callback that is not a promise's (timers, immediates, ticks, I/O) and is lost in the noise of the costs above. Until Node has run the job of a promise slothlet makes as it installs the hook (which tells it that promises are left out), the stack is read instead, once per stretch of synchronous code that reads the context or calls the api inside a promise's job of the flow. A function bound to an async resource of the flow (`resource.bind(fn)`, `AsyncResource.bind(fn)`) that the flow's code hands Node through a promise's `then()`, a timer, an immediate or a microtask runs in the flow when Node calls it, as the bind means; a timer whose callback was replaced after it was made does not count. A bound function a module hands Node from its own flow, or from inside a flow it entered by itself, still runs outside. A listener the flow's own code adds to an `EventEmitter` (`server.on("connection", fn)`, `once()`, `prependListener()`, the host's code or a call of the flow adding it) runs in the flow whenever Node emits the event, whoever wrote the listener; one a module adds from inside a flow it entered by itself runs outside that flow, whoever emits.

Telling the code apart reads the stack once per stretch of synchronous code that runs in a flow without slothlet having entered it there (the code after an `await`, a timer's callback, a resource's scope), and again for each access inside an async resource's scope. Code slothlet runs inside a call it entered, and everything that code calls, is not read. The live runtime keeps identity outside Node's async context: for its resources, snapshots and bound functions see [above](#asynclocalstoragesnapshot-bind-and-asyncresource-in-the-live-runtime); for how it keeps concurrent `run()` / `scope()` flows apart see the [runtime note](#concurrent-run-and-scope-flows-in-the-live-runtime) under per-request context.

### `self` takes the api root's form

`self` answers what the host's `api` answers for the same instance. When the base folder's root file exports a function as its default, the api root is that function, and so is `self`: `typeof self` is `"function"`, `self(…)`, `Reflect.apply(self, …)` and `new self(…)` call the root under the root's call rule (see [PERMISSIONS.md](PERMISSIONS.md#read-level-gating)), and `Object.prototype.toString`, `instanceof Function` and `Object.getPrototypeOf(self)` report the root function. For an object root `self` is an object, as `api` is. The form is the one `api` took when the instance was first built: a reload that changes the root's kind changes neither.

```javascript
// api/root.mjs
export default function root(n) {
	return n * 2;
}

// api/tools/twice.mjs
import { self } from "@cldmv/slothlet/runtime";
export const twice = (n) => self(n); // same as api(n) from the host
```

Each instance's files get the form of their own instance, even with instances of both kinds running at once. The binding is live: `self` read when the code runs has the right form. Three cases see the other form:

- **A copy taken while the instance is first built, before the root's kind is known.** The kind is known once the root file has loaded. When the source of exactly one file at the base folder's top level plainly makes its default export a function (`export default function …`, `export default async (…) => …`, `export default class …`, `export default name` with `name` declared as one of those, or `module.exports = function …`), slothlet evaluates that file first, so every other file, its siblings beside it included, gets the callable form from its first import. Three kinds of file evaluate before the kind is known and keep the object form in a copy they take while they load (`const s = self` at their top level, or `self` taken from an `import()` that settles during the load): a file the root file imports itself (it is evaluated before the root file), every top-level file when the root's default export is computed (`export default make()`, a re-export) and so cannot be told from the source, and every top-level file when more than one of them looks like a root. Their live binding takes the callable form once the root is known, so `self` read when the code runs is right. `self.call(…)` calls the root in either form. A full reload knows the form from the start.
- **A browser page with instances of both kinds.** A browser resolves a leaf's import of the runtime through the page's import map, which slothlet cannot steer per instance: every leaf of the page shares one `self`, callable while every running instance has a function root and an object otherwise. Use `self.call(…)` to call the root from a page that mixes both kinds.
- **A file loaded by neither of slothlet's import hooks.** Under Node the resolve hook gives each instance's files their own `self`; under vitest, the `@cldmv/slothlet/vite` plugin does. A file that neither reaches (host code importing the runtime, a leaf of a module graph slothlet's plugin is not in) gets the shared `self` the browser case describes.

### Writable `self.X = …`

`self` is writable. Assigning to `self` from inside a Slothlet module persists the value for the instance's lifetime, makes it visible to other modules through `self.X` and to the outside through `api.X`.

A reload rebuilds the instance from disk, replays its add/remove operation history, and keeps what was written at runtime: a `self.X = …` write is there after `reload()` and after `api.slothlet.api.reload(...)`, and a member a module created stays that module's. A write a module performs in its module-init body is made again, as the module body re-executes during the rebuild. Only [`restart()`](RELOAD.md#apislothletrestart) drops runtime writes (see [RELOAD.md](RELOAD.md#reference-preservation)).

```javascript
import { self } from "@cldmv/slothlet/runtime";

// From inside a module mounted at api.lib.config, with permissions on:
export function init() {
	self.lib.config.computed = derive(); // ✓ allowed (under own mount point)
	self.somethingElse = "x"; // ✗ throws LOOSE_SET_NOT_OWNED
	self.lib.ssh.connect = () => {}; // ✗ throws LOOSE_SET_NOT_OWNED (another module's subtree)
}
```

Four rules govern a module's writes into the api. What they refuse is refused only while the permission system is on; with it off (no permissions configured) nothing below refuses a write, and a module writes anywhere, as host code does, apart from the framework's own namespace, root functions, and keys on api nodes, which stay the framework's unless the system is disabled (see [Modes](PERMISSIONS.md#modes)). The views and wrap-on-set described below work the same either way, and ownership is recorded either way.

- **Owner-scoped writes.** A module's writes are restricted to its own mount-point subtree. A module mounted at `api.lib.config` can write `self.lib.config.*` but not `self.lib.ssh.*` or any other top-level namespace. The rule holds at every depth, not only at the top level of `self`: assigning, `Object.defineProperty`, and `delete` on a member of another module's subtree (`self.lib.ssh.connect = …`, `delete self.lib.ssh.connect`) are refused the same way, and so are `Object.setPrototypeOf`, `Object.preventExtensions`, `Object.seal`, and `Object.freeze` on a node of another module's subtree. A refused seal or freeze leaves the node as it was. The same holds for what a module reaches through another module's node that is no node of its own, such as a class's `prototype` or a method of it (`self.lib.ssh.Client.prototype.connect = …` is refused), and for symbol-keyed members. Changing `self` itself follows the top-level rule: `Object.defineProperty(self, "x", …)` and `delete self.x` are `self.x = …`'s writes, a definition that would fix a member on `self` (`configurable: false`) is refused, and `self` keeps its prototype and stays extensible, since one `self` serves every module of every instance. Modules mounted at the same point (`api.slothlet.api.add()` twice at one `apiPath`) share it, so each may write under it. There is no write without the read, though: while the permission system is on, a module replaces, redefines, or deletes a member (its own or another module's) only where it would be allowed to read that member, so a module refused the read of its neighbour's function (by a deny with no suffix, `:read`, `:access` or `:full`, or the default policy) is refused replacing it too (`PERMISSION_DENIED`); a member that does not exist yet is refused only by a rule that refuses the writer that path. External code (no module-bound caller) and base-module code own the whole tree and can write anywhere. A `:write` or `:full` permission rule changes that for the callers it names: an allow grants a write outside what a module owns, a deny refuses one inside it (see [Write Permissions](PERMISSIONS.md#write-permissions)). A module that calls `api.slothlet.api.add()` / `remove()` / `reload()` is subject to that call's own permission rules, not to this one: the writes the framework makes to mount, remove, or rebuild are the framework's, not the module's. That covers those writes only. The module's own code that runs while the call is in flight, before or after an `await`, and any other call of the same module, are still held to the rule. The error code on violation is `LOOSE_SET_NOT_OWNED`.
- **A write through a node read from `self` belongs to the module that read it.** A node read through `self` is a view of the node, not the object `api` holds: it reads, calls, and enumerates as the node does, and `self.lib.ssh === self.lib.ssh`, but `self.lib.ssh !== api.lib.ssh`. What it hands back of the node is a view too: a member read off it, the `value` of `Object.getOwnPropertyDescriptor()` / `Object.getOwnPropertyDescriptors()`, and what a method called through it returns, also when the method returns a node it read itself, so `return self.lib.ssh` from another module's method hands the caller its own view, not the other module's. A method called through the view runs as its own module: called on the node it was read from (`self.lib.ssh.method()`), it gets its own module's view of that node as `this`, the one it reads through `self`, so inside it `this === self.lib.ssh` and a callback that keeps `this` can write the module's own node later. Anything else reaches it exactly as the caller passed it: every argument, and a receiver the caller steers onto some other node with `.call()` / `.apply()` (`self.lib.ssh.method.call(self.other.node)`, or `.call(self.lib.other)` onto another node of the same module). So a method that keeps or returns an argument hands back what it was given (`keep(x); all().includes(x)` and `box(x).x === x` hold for the caller), and a view the caller passed never gains the method's module's standing, however the method or a hook on it hands it on. The other side of this: inside the method, an argument is not `===` to the module's own read of the same node (`arg !== self.lib.ssh` when a caller passes its own view of it); compare with `this`, or by api path, instead. A class instance or `EventEmitter` exported as a node, or an object the host grafted into the tree, which its own methods get as `this` itself, comes back from `self` as a view of that node, never as the instance; a module that steers some method onto such a node (`self.my.mutate.call(self.svc.store)`) hands that method its own view, so the method's writes through `this` are held to the caller like any other write through it. A function another module handed over (a callback it returned) that a module stores in its own subtree is that module's node: called through it, it runs as the storing module, with the storing module's view as `this`. Storing it is the storing module's choice. A node a module returns inside a plain object or array (`return { ssh: self.lib.ssh }`) is handed over as it is: the module chose to share it, and its writes through it are the module's. While a module is executing, a write through the view is held to the executing module like any other write. Inside an `api.slothlet.context.run()` / `scope()` callback the host opened, it is the host's, as a write through `self` there is. A callback a module handed out runs as that module whoever calls it ([PERMISSIONS.md → Code a module hands out runs as that module](PERMISSIONS.md#code-a-module-hands-out-runs-as-its-definer)), so its writes are held to that module like any write it makes: refused with `LOOSE_SET_NOT_OWNED` outside what the module owns. Anywhere else (code no call into a module is running and no module made, such as host code writing through a view a module returned) it is held to the module that read the node: it goes through when that module owns the node's path, and throws `LOOSE_SET_NOT_OWNED` when it does not, as an ordinary call of that module does. So `const state = self.lib.config.state; return () => state.n++` keeps working when the host calls it later, and the host can write through a node a module returned from its own subtree, but a module that keeps `const ops = self.lib.ssh` cannot write `ops.x = …` later from a callback it handed out. A module that is no longer mounted (removed, or gone with the instance a restart replaced) owns nothing: neither a call of it still in flight nor a function it handed out can write into the api any more. A full `reload()` rebuilds ownership from scratch: while it runs, between clearing the old records and registering the rebuilt tree, no module owns anything, so a write a still-mounted module's in-flight call (or a callback it handed out) makes in that window is refused, and goes through again once the reload has settled. This fails closed on purpose; retry the write after `await api.slothlet.reload()` resolves. Storing the view (`self.lib.config.ssh = self.lib.ssh`) stores the node. The framework's own `self.slothlet`, `self.shutdown`, and `self.destroy` are returned as the framework's own views of them, which run what the module later does with them as that module, inside an isolated `scope()` as outside one. The same holds for what the framework hands a module outside a call: a hook handler a module registers gets that module's view of every node in its payload (the `args`, the `result`, what `next()` returns) and, as `api`, a view of the whole tree whose top-level writes follow the `self.X = …` rule, while what it hands back reaches the call as the call's own values; and a `lifecycle` subscriber a module subscribes through `self.slothlet.lifecycle.on()` gets that module's view of the node an `impl:*` event is about as `impl`, or `null` when the node is not in the tree yet (`impl:created` fires while the node is being built). Hooks and lifecycle subscribers the host registers get the values themselves, as before.
- **Unattributable writes are refused.** Under the live runtime, code that resumes in a file several in-flight calls share can match more than one of them. A write such code makes into the api (through a node it read earlier, say) cannot be checked against one owner, so it throws `LOOSE_SET_UNATTRIBUTED` instead of being treated as the host's. This fails closed: it applies even when the write is into the module's own subtree, because which module is writing is exactly what cannot be told. Keeping code that writes after an `await` out of a file that several overlapping calls resume in avoids it.
- **Wrap-on-set for callables and objects.** When the assigned value is a function or object, it gets a `UnifiedWrapper` (the same wrapper construction `api.slothlet.api.add()` uses). Primitives stay as-is. **Limitation:** hook / permission / lifecycle integration on synthetic wrappers from `self.X = …` is incomplete — for fully lifecycle-integrated mounts, use `api.slothlet.api.add()`.

The wrapper is a **live, two-way view** onto the assigned object, not a copy. This holds wherever the assignment lands, including on a leaf mounted with `api.slothlet.api.add()`, and in both eager and lazy mode:

- A raw write to the original object is visible through the view.
- A write through the view lands on the original object. This covers every value type: primitives, objects, arrays and functions, at any depth. The value is stored on the underlying object and served back wrapped from it on read. The view never keeps its own copy, so a later raw update of the same key is visible through the view too.

```javascript
// Inside a module mounted at api.devices.d1:
const connection = { deviceFeatures: [], onUnhandledPacket: null };
self.devices.d1.connection = connection;

// Anywhere else:
api.devices.d1.connection.deviceFeatures = ["cmd"];
connection.deviceFeatures; // ["cmd"] (the same array)

api.devices.d1.connection.onUnhandledPacket = (packet) => handle(packet);
typeof connection.onUnhandledPacket; // "function"

connection.deviceFeatures = ["later"];
[...api.devices.d1.connection.deviceFeatures]; // ["later"]
```

The view is not identical to the object (`api.devices.d1.connection !== connection`), because it is a wrapper. `instanceof`, method calls (which run with the real object as `this`) and native objects such as `EventEmitter` and `net.Socket` all behave as they do on the original. Values read through the view are still read-gated by [permissions](PERMISSIONS.md), including values that were written through the view. A write that the underlying object refuses, for example because it is frozen, throws a `TypeError` just like a direct assignment in strict mode.

This applies only to the assigned object and everything beneath it. Assigning a new key directly on an ordinary module namespace (`api.store.extra = {…}`) still stores a wrapped override on that namespace, as described above.

This was fixed in v3.5.0. Before that, `self.X = …` was silently dropped (proxy default-set onto an empty literal target).

## A Call's Promise

A call whose leaf returns a promise hands back a promise of slothlet's own, not the one the file returned: slothlet reacts to the file's promise to keep the call's context and caller until it settles, to run the call's hooks and to hand what it settles with to the caller. It is a new object on every call, so `api.store.load() !== api.store.load()` even when the file hands back one cached promise, and it is never `===` the file's own promise. It settles with what the file's promise settles with. A function a leaf returns keeps its identity; only promises are new.

Whether a rejection is reported follows plain JavaScript, where the file, every caller and every layer in between hold one promise:

- **A handler on either side counts.** When the file attaches a handler to its own promise (`p.catch(log)` before returning it, at its top level, in an earlier call, in a later microtask, through `await p` or `Promise.all([p])`), the promise the call hands back counts as handled too, so a caller that drops it sees no unhandled rejection. A caller's handler (`.then()`, `.catch()`, `await`, in the host or in another file) counts the same way.
- **A rejection nobody handles is reported once.** The reason is the file's own error (with the permission system on and `permissions.caller.attribution: "precise"`, another file calling sees its crossed copy of it, as with any value). The promise Node names in `process.on("unhandledRejection", (reason, promise) => …)` is the one slothlet handed out, not the file's. A handler attached after the report fires `rejectionHandled`, as in plain JavaScript.
- **A call shared by several callers is still one promise.** Two calls of a leaf that hands back one cached rejected promise are reported once when nobody handles it, and not at all when the file or either caller does.

```js
// api/owner.mjs
export function load() {
	const p = fetchThing();
	p.catch(log); // the file handles its own promise
	return p;
}

// caller
self.owner.load(); // result dropped: nothing is reported, as in plain JavaScript
```

This holds in every mode: eager and lazy (a first call that arrives before the file has loaded included), both runtimes, with the permission system off or on under either `caller.attribution`, for a call that waits on a [principal](./PERMISSIONS.md#principals), and for a call made inside a `run()` / `scope()`. On a hooked path, `error` and `always` hooks still run once when the call rejects; they observe the rejection, they don't handle it. With `hook.errors: "suppress"` the call settles with `undefined` and nothing is reported.

**Around hooks.** An around hook is a function wrapping the call, and what it does with the promise is reported as the same code written as a plain wrapper function would report it. `next()` hands the hook a promise that stands for the file's promise, as `next()` returns what the wrapped function returns in plain JavaScript; whether the hook was registered by the host or by a file through `self` (which hands the hook its own view of that promise):

- **What the hook does with `next()`'s promise is its own code.** A reaction to it (`.catch()`, `.then()`, `await next()`, returning it from an `async` hook) handles the file's promise, as a reaction to the file's own would. A hook that drops it leaves the file's promise to report once when nobody handled it, and not at all when the file did.
- **The caller holds what the hook returned.** A hook that is not `async` and returns `next()`'s promise as it is hands the caller the call's promise: it reports as it would without the hook. Anything else the hook returns is a promise of its own, and the caller's promise stands for it: an `async` hook's own promise (even one that returns `next()` or awaits it), a promise derived from `next()`'s (`next().then(check)`). When that promise rejects and the caller drops the call's promise, that is reported once, even when the file handled its own promise.

```js
api.slothlet.hook.on("store.load:around", ({ next }) => next()); // the caller holds the call's promise
api.slothlet.hook.on("store.load:around", ({ next }) => {
	next(); // dropped: reported only when the file did not handle its promise
	return "cached";
});
api.slothlet.hook.on("store.load:around", async ({ next }) => {
	const n = next();
	n.catch(log); // handles the file's promise
	return n; // the hook's own promise rejects with it: reported if the caller drops the call's promise
});
```

The same code without slothlet reports the same: `async (next) => { const n = next(); n.catch(log); return n; }` around the file's function hands its caller the `async` function's promise, which rejects.

**A run's promise is its own.** `api.slothlet.context.run()` and `scope()` await what their callback returns and hand back a promise of the run's. A run whose callback returns a call's rejected promise rejects with it, and a caller that drops the run's promise has that reported, even when the file handled its own promise. That is what plain JavaScript does with an equivalent wrapper:

```js
async function run(fn) {
	return await fn();
}
run(() => owner.load()); // dropped: the wrapper's own promise rejects and is reported
```

Await or handle the run's promise; a call dropped _inside_ the callback follows the rules above.

**How a handler is told apart from slothlet's own reactions.** In Node, slothlet installs one V8 promise hook (`v8.promiseHooks`) while any instance exists, on either runtime, before the instance's first file is evaluated, and removes it after the last instance shuts down. It sees every reaction registered on a promise of the language's own `Promise`, in any `vm` context too, and costs each reaction in the process well under a microsecond (it records, once per promise, that something reacted to it). In a browser there are no promise hooks: the `Promise.prototype.then` patch the live runtime installs (it carries a module's identity into its promise reactions) does the telling, so `then()`, `catch()`, `finally()` and `Promise.all()` / `race()` / `allSettled()` / `any()` count, and so does an `await` in the caller.

**Gaps.** Each of these reports a rejection the file handled (once, as a spurious report); none of them hides a rejection nobody handled:

- **In a browser, a file that handles its own promise only with `await`** (`(async () => { try { await p } catch {} })(); return p;`) or `for await`: the language reacts to the promise without calling `then`, so the patch can't see it. The page logs one `Uncaught (in promise)` error and fires one `unhandledrejection` event on `window`, and nothing else happens. A `then` captured before slothlet was loaded and called directly, and promises of another realm (an `iframe`'s), are not seen either. Handle the promise with `.catch()` instead.
- **A promise of a `Promise` subclass**, or a promise whose `constructor` or `Symbol.species` was replaced: V8's promise hook doesn't report reactions to such promises. On the live runtime the `then` patch still sees `then()`, `catch()` and `finally()` on them, but not `await`; on the async runtime, which has no `then` patch, a handler the file attaches to such a promise isn't seen. Return a promise of the language's own `Promise` from a leaf, or have the caller handle it.
- **In Node, `for await (const x of [p])` and `Array.fromAsync([p])`** in the file, which react to the promise without making one V8 can report.
- **A handler attached after the last instance shut down** is not seen.

A hand-written thenable (an object with a `then` method that is not a promise) is handed on as it is, and none of what runs at its `then` is seen: as in plain JS its `then` is read and called at the `await` — a hooked call defers its reactions to that await too — and only a call that is already asynchronous (a promise result, or an asynchronous handler) calls it on the call.

---

## Per-Request Context Isolation

Slothlet provides dedicated methods for executing functions with isolated context data, enabling per-request context isolation in HTTP servers, multi-tenant applications, and other scenarios requiring request-specific state.

### Overview

`api.slothlet.context.run()` and `api.slothlet.context.scope()` execute a callback with temporary context data that:

- Does **not** affect the global instance context after the callback returns
- **Inherits** from and merges with the current context
- Supports **shallow** and **deep** merge strategies
- Supports **full** (default) and **partial** isolation modes
- **Automatically propagates** through all async boundaries inside the callback

### API Reference

#### api.slothlet.context.run(contextData, callback, ...args)

Executes a callback function with isolated context data. `.run()` is shorthand for `.scope()` with the instance's `scope` defaults: shallow merge and full isolation unless the config says otherwise.

**Parameters:**

- `contextData` (Object) - Context data to merge with current context
- `callback` (Function) - Function to execute with isolated context
- `...args` (any) - Arguments forwarded to the callback

**Returns:** A promise of the callback's result. `run()` always returns a promise, even when the callback is synchronous, so `await` it (or call `.then()`) to read the value.

```javascript
import slothlet from "@cldmv/slothlet";

const api = await slothlet({
	base: "./api",
	context: { app: "myApp", version: "1.0" }
});

const result = await api.slothlet.context.run(
	{ userId: "alice", requestId: "req-123" },
	async (data) => {
		// context = { app: "myApp", version: "1.0", userId: "alice", requestId: "req-123" }
		return api.processRequest(data);
	},
	{ payload: "test data" }
);

// After callback: context reverts to { app: "myApp", version: "1.0" }
```

A run reads a snapshot of the instance as of the moment it starts: the api tree, every value reachable through it, the permission rules, hooks, metadata, control, principals, versioning and the context. A run opened after a value changed reads the new value; one opened before keeps reading what it read. What the run changes of the api's values stays in the run, and nothing the instance changes of them after the start reaches it (an object of your own that a call keeps and returns is [not one of them](#what-a-runs-snapshot-covers-and-what-it-doesnt)). Nothing is copied when a run opens: see [What a run's snapshot covers](#what-a-runs-snapshot-covers-and-what-it-doesnt).

#### api.slothlet.context.run.self(contextData, callback, ...args)

The same as `run()`, with the same defaults, return value, errors and isolation, except that the callback is called as `callback(view, ...args)`, where `view` is the run's own view: exactly what module code's `self` resolves to inside that run.

Inside a run, `api` is the instance's api, in both full and partial isolation: a host that uses it there chooses not to be isolated. A change the host makes through it (a write, `Object.defineProperty`, `delete`, `Object.freeze` and the other closings, `Object.setPrototypeOf`) reaches the instance and is kept after the run, at the root and at any depth below it, before and after the run gets a tree of its own, a lazy node nothing has loaded yet included; a node the host held from before the run reaches it too. Once the run has a tree of its own, the change is made in the run's copy of that path as well (when the run's tree has it), and reads and calls through `api` answer from the run's tree: `api.x = 1; api.x` reads `1`, a method called through `api` sees the host's write, a module the run mounted (`api.slothlet.api.add()` in the run) is reached through `api`, and a removal in the run is seen through it. A change to a module only the run mounted stays with the run's module. `api.slothlet` is the run's, so `api.slothlet.api.add()` and the like change the run's tree. The view is how a host keeps its own changes in the run: under the default `"full"` isolation a change made through `view` stays in the run, before and after the run gets a tree of its own, exactly as one made through a module's `self` there does (see [Full Isolation](#full-isolation-default)). Under `"partial"` isolation the view is the shared `self`, and a write through it reaches the instance as a module's does.

```javascript
await api.slothlet.context.run.self(
	{ requestId: "req-123" },
	(view, label) => {
		view.draft = label; // stays in the run
		view.config.mode = "preview"; // stays in the run
		api.saved = label; // reaches the instance
	},
	"note"
);

"draft" in api; // false
api.saved; // "note"
```

- **Who the view belongs to.** Opened by the host, the view has the host's standing: no write rule refuses what the host's own code does through it (apart from private members, which the host is refused unless `permissions.private.host` is `"allow"`), while what the body of a module's setter writes to the api, when the write triggers it, is the module's write and follows the module's rules. Opened by module code (`self.slothlet.context.run.self(...)`), the view is that module's own `self`, so `view === self` inside the callback. A view gives nothing to code it is handed: a write through any view is judged by the code making it, so a module the host hands its view to writes only where that module may.
- **Nested runs.** Each callback gets its own run's view. An inner run starts from what its parent's view shows, and a change made through the inner view stays in the inner run.
- **A view acts for its own run, whoever uses it.** Code that uses a run's view directly gets that run: an ancestor's code using a descendant's view, a descendant's code using an ancestor's, one run's code using a sibling's, and the host, whether it uses the view inside a call or from outside any flow (at the top level, after an `await`, from a timer or a promise's callback), on both runtimes. The view reads and changes the run's world, and what it calls runs for the run: a method, an accessor, a setter, a module's Proxy trap, a symbol-keyed method (`Symbol.toPrimitive`, `Symbol.hasInstance`) and each step of a generator it returned see the run's `self` and context. A receiver the caller passes (`.call()`, `Reflect.apply()`) reaches the method as given. The exceptions are a nested run's own view reading or writing through its parent's, which is that run's own access to a copy of its parent's world and answers for the nested run, with or without a tree of its own, and the host's `api`, whose views belong to no run. The switch lasts for the call or step. A function a view hands back (a closure that reads `self`) runs for whichever run calls it later, as a callback does anywhere else.
- **The caller stays who it was.** Using a view changes whose world and context the code acts in, never who the caller is for permissions: the caller's leaf, its host trust and the attribution a call carries (`metadata.caller()`, a rule keyed on the caller) are the same as when the code uses the node directly. A module leaf that uses a run's view is checked, and named, as that leaf, whichever run the view belongs to and wherever the code runs (a promise callback, a timer, a resource the host adopted). Code that entered a flow by itself through such a resource (see [above](#code-that-enters-another-flow-by-itself-async-runtime)) is outside every run, in its world and in its context both, so a view does not hand it a run. That is a rule about what such a resource gives the code, not a protection: the caller's identity and the permission checks are the same as without it. The same holds for a function a module handed out that the host runs, outside any flow, with a view it kept from a run whose work is still pending: its calls, reads and writes are decided for that module, as through the api.
- **A view of a run that has ended is the exception.** Its copy may be torn down, so code using it runs as the host: a generator from a view of run A, stepped after A ended, reads the instance and has no run context (`[7, undefined]` for a generator that yields `self.data.obj.x` and `context.who`). Under partial isolation the kept view is the shared `self` (see below).
- **A partial scope opened inside a full run** gets the instance's `self`, per partial isolation: it does not read the enclosing run's tree.
- **After the run.** Under full isolation, a view kept after the run follows the rule for a run's nodes held after its copy is torn down (see [RELOAD.md](RELOAD.md#calls-during-a-full-reload-and-after-one-fails)): what the run wrote through it — a member it replaced, added or deleted, an object it made — it keeps answering, also once the copy is gone and the run's record torn down, whoever reads the view then (the code that returned it, a timer the run left, a nested run's kept view); for what it read of the instance it answers from the tree its run started on, as the run read it — a member the instance replaced, added or deleted since reads as it was then, also once the instance has rebuilt its tree with a full `reload()`. A view of a run that got a tree of its own (or borrowed a top key) answers the path as the host reads it now: the run's own copy is torn down with the run. Under partial isolation a kept `run.self()` view is the shared `self`, so it reads the instance's tree as it is now.
- **Permissions.** `run.self` is a path under `run`, so rules match as for any dotted target: a rule on `slothlet.context.run` covers `run()` and `run.self()`, a rule on `slothlet.context.run.self` applies to `run.self()` only, and the more specific rule wins for the call it names (a deny on `run` with an allow on `run.self` refuses `run()` and allows `run.self()`). A rule on `run.self` decides the call whatever level suffix it carries (`:call`, `:access`, `:full`, or none). [`scope({ self: true })`](#apislothletcontextscope-context-fn-args-merge-isolation-protect-owners-self-) hands over the same view, so the same rules decide it (see [PERMISSIONS.md](PERMISSIONS.md#runself-and-scope-self-true-)).
- `run()` itself is unchanged: `api.slothlet.context.run({}, api.math.add, 2, 3)` still calls `add(2, 3)`.

#### api.slothlet.context.set(key, value) / set(object)

Changes the instance-level context every leaf reads. Pass one key and its value, or an object of keys and values.

```javascript
const api = await slothlet({ base: "./api", context: { tenant: "acme" } });

api.slothlet.context.set("region", "eu");
api.slothlet.context.set({ tenant: "globex", region: "us" });

api.slothlet.context.get(); // { tenant: "globex", region: "us" }
```

- **The context passed to `slothlet()` is copied.** Its top-level keys are copied when the instance loads, so changing that object later changes nothing, and `set()` never writes to it. The values themselves are the ones given (an object in it is shared, not cloned).
- **A `run()` / `scope()` keeps the context it started with.** A run takes the instance's context as it is when the run starts; `set()` made after that, inside the run through `api` included, does not reach it. The keys a run supplied itself (and those it `protect`s or `owners`) win inside it, as always. A run started after `set()` starts from the new values. Code in a run changes its own context through the runtime `context` export.
- **Protected and owned keys are enforced.** Inside a `scope()` that protects a key, or where another owner owns it, `set()` on that key throws `CONTEXT_KEY_PROTECTED`, as a write through the runtime `context` does.
- **Reload keeps it.** `api.slothlet.reload()` carries what `set()` made into the rebuilt instance; [`restart()`](RELOAD.md#apislothletrestart) starts again from the config's context.
- **Host only by default.** A built-in rule denies `slothlet.context.set` to module code while the permission system is on; grant it with a rule on that exact target (see [PERMISSIONS.md](PERMISSIONS.md#contextset--host-only-by-default)).
- A key named `__proto__`, `constructor` or `prototype`, or anything but a key with a value or one plain object, throws `INVALID_ARGUMENT`.
- **Not after shutdown.** Once the instance has shut down its context is gone, so `api.slothlet.context.get()` and `set()` throw `INSTANCE_SHUT_DOWN`, on both runtimes, like a call on a closed file handle. That includes a reference to `api.slothlet.context` (or its `get` / `set`) taken before the shutdown, and a read from inside another instance's `run()`. Nothing is read from or written to some other object, and `get()` never answers `undefined` for a shut-down instance. [`restart()`](RELOAD.md#apislothletrestart) gives the instance its context again.

#### api.slothlet.context.scope({ context, fn, args, merge, isolation, protect, owners, self })

Executes a function with isolated context using structured options.

**Parameters:**

- `context` (Object) - Context data to merge
- `fn` (Function) - Function to execute
- `args` (Array, optional) - Arguments array for the function
- `merge` (String, optional) - Merge strategy: `"shallow"` (default) or `"deep"`
- `isolation` (String, optional) - Isolation mode: `"full"` (default) or `"partial"` - overrides instance default
- `protect` (String[], optional) - Context keys locked write-once/unowned for this scope — see [Owner-Locked & Write-Protected Keys](#owner-locked--write-protected-keys)
- `owners` (Object, optional) - Map of `{ key: ownerApiPath }` binding a context key to the module allowed to write it — see [Owner-Locked & Write-Protected Keys](#owner-locked--write-protected-keys)
- `self` (Boolean, optional) - When `true`, `fn` is called as `fn(view, ...args)` with the run's own view, as [`run.self()`](#apislothletcontextrunselfcontextdata-callback-args) does, and the call is decided under the rules on `slothlet.context.run.self` (and through them the rules on `slothlet.context.run`) as well as under those on `slothlet.context.scope`: module code refused `run.self()` is refused `scope({ self: true })` too. `false` (the default) changes nothing, and the call is decided under the rules on `scope` alone. Any other value throws `INVALID_ARGUMENT`.

> **Note:** `protect` / `owners` are only accepted as `scope()` / `run()` **options**. `run()`'s positional arguments after the callback are forwarded to the callback, not read as options.

**Returns:** A promise of `fn`'s result. Like `run()`, `scope()` always returns a promise, even when `fn` is synchronous.

```javascript
import slothlet from "@cldmv/slothlet";

const api = await slothlet({
	base: "./api",
	context: { config: { timeout: 5000 } }
});

// Shallow merge (default) - replaces entire config object
const result1 = await api.slothlet.context.scope({
	context: { config: { retries: 3 } },
	fn: async () => {
		// context.config = { retries: 3 } (config.timeout lost)
		return api.fetchData();
	}
});

// Deep merge - merges nested properties
const result2 = await api.slothlet.context.scope({
	context: { config: { retries: 3 } },
	fn: async () => {
		// context.config = { timeout: 5000, retries: 3 } (merged)
		return api.fetchData();
	},
	merge: "deep"
});
```

### Owner-Locked & Write-Protected Keys

By default, any module that receives the runtime `context` proxy can write any context key. For requests that carry sensitive per-request state — an authenticated `userId`, a signed token, a spend budget — a scope can lock specific keys so a later module cannot overwrite them (added in v3.12.0).

- **`protect: string[]`** — the listed keys become write-once/unowned. Their value is seeded from `context`, and any later write via the runtime `context` proxy throws `CONTEXT_KEY_PROTECTED` — including writes to **nested** fields (see [Nested values](#nested-values) below).
- **`owners: { key: ownerApiPath }`** — binds a key to a named owner module. Only a writer whose executing-module API path equals the owner (or is a leaf under it) may write the key — again, at any depth; any other writer throws `CONTEXT_KEY_PROTECTED`.

```javascript
// Lock userId for the duration of the request — no downstream module can change it
await api.slothlet.context.scope({
	context: { userId: "alice", scratch: {} },
	protect: ["userId"],
	fn: async () => api.handleRequest()
});

// Bind `budget` to the billing module — only billing.* may write it
await api.slothlet.context.scope({
	context: { budget: 1000 },
	owners: { budget: "billing" },
	fn: async () => api.runPipeline()
});
```

Ownership inherits down nested scopes: a child scope sees the parent's owned keys and **cannot re-claim** a key another owner already holds (throws `CONTEXT_KEY_OWNED`). Naming the same key in both `protect` and `owners` in one call, or claiming a key the parent already owns, is likewise rejected with `CONTEXT_KEY_OWNED`. Invalid option shapes throw `SCOPE_PROTECTED_KEYS_INVALID` (a non-string-array `protect`) or `SCOPE_KEY_OWNERS_INVALID` (a non-plain-object `owners`, or an owner value that is not a non-empty string), each reporting the offending shape. The owner map is built with a null prototype and checked via `hasOwnProperty`, so a caller-supplied `__proto__` / `constructor` key is treated as ordinary data rather than reaching `Object.prototype`.

#### Nested values

The lock is not limited to the top layer. When a protected/owned key holds a **plain object or array**, that value is handed back through a recursive protected view, so a write to any nested field is enforced exactly like a top-level write:

```javascript
await api.slothlet.context.scope({
	context: { auth: { userId: "alice", roles: ["reader"] } },
	protect: ["auth"],
	fn: async () => {
		context.auth = { userId: "mallory" }; // throws CONTEXT_KEY_PROTECTED — key: auth
		context.auth.userId = "mallory"; // throws CONTEXT_KEY_PROTECTED — key: auth.userId
		context.auth.roles.push("admin"); // throws CONTEXT_KEY_PROTECTED — key: auth.roles.1
		const id = context.auth.userId; // reads work normally
	}
});
```

The error's `key` reports the full path (`auth.userId`), and a named owner may still write nested fields of a key it owns — a different module cannot. Guarding applies **only** to keys named in `protect` / `owners`; every other context key is returned raw and stays fully runtime-mutable, nested writes included.

The reported path is a best-effort diagnostic label: when one nested object is reachable through several paths under the same protected key (`context.auth.a === context.auth.b`), the view keeps the first path it was read through, so an error for a write via the other alias names the sibling path. The enforcement decision is identical either way — both aliases are governed by the same key's owner — and aliased reads keep exact `===` identity, which is why the label is not path-split.

Depth caveat: only **plain objects and arrays** are wrapped (null-prototype objects count as plain). A protected key whose value is a `Date`, `Map`, `Set`, or class instance is returned as the raw object — wrapping it would break its methods without actually guarding it, since such values mutate through method calls rather than property writes. Reassigning the key itself is still blocked; internal mutation of a non-plain value is not. Keep protected per-request identity as plain data (e.g. `{ userId, sessionId }`) to get full-depth protection.

#### Authorization facts belong in a principal, not a context key

Owner-locked keys protect **who the caller is** (an authenticated `userId`, a verified token). Facts **derived** from that identity for authorization — a user's roles, an org's plan — are better resolved by a [principal](./PERMISSIONS.md#principals) than stored in context. A context key holding them depends on every establishment site remembering `protect`/`owners`; nothing ties the value to a trusted resolver; and nothing invalidates it, so a long-lived extent (a background job, a timer, a persistent link) keeps a stale snapshot after a role is revoked. A principal keys off the context (`key: (ctx) => ctx.userId`), is resolved by the module that owns it, is cached per identity with explicit invalidation, and reaches rule conditions only as a read-only view.

### Isolation Modes

`isolation` governs **`self`** only — context is isolated in both modes (the per-request context store is discarded on scope exit regardless).

The host's `api` inside a run reaches the instance in both full and partial isolation: a change the host makes through it (a write, `Object.defineProperty`, `delete`, `Object.setPrototypeOf`, `Object.preventExtensions` and the other closings, at the root or at any depth) goes to the instance and is kept after the run, and once the run has a tree of its own it is made in the run's copy of that path too, when the run's tree has it. Freezing, sealing or closing an api node (a folder, a file with several exports, a function or class a module exports, a node over a module's own `Proxy`, or the root) is refused with `API_STRUCTURE_CLOSE_REFUSED` by default: the closings described here apply to plain data, and to api nodes only on an instance created with the experimental option [`api.mutations.freeze`](CONFIGURATION.md#freezing-the-api-experimental). A change the host made through `api` before the run got a tree of its own (a write, `Object.defineProperty`, `delete`, `Object.setPrototypeOf`, `Object.preventExtensions` and the other closings), and under partial isolation a module's change through `self` made then, is written into the run's tree when the run gets it, in the order made together with what a full-isolation run's `self` kept, so the run reads it back there too. A built-in object a node handed out as itself to that code in the run (a `Map`, a `Set`, a `Date`, a typed array), changed through its own methods or on the object itself (`api.x.map.set(k, v)`, `api.x.map.label = 1`), is taken into the run's tree as it is then. For everything else the run's tree holds the instance as of the run's start. Once the run has a tree of its own, a built-in data object the host reads through `api` (a `Map`, `Set`, `WeakMap`, `WeakSet`, `Date`, typed array, `ArrayBuffer`, `DataView` or `RegExp`) comes back as a Proxy over the run's copy of it rather than the copy itself: `util.types.isProxy(api.data.map)` is true, `instanceof` works, a brand call such as `Map.prototype.get.call(api.data.map, key)` answers as `api.data.map.get(key)` does, `Object.prototype.toString` gives `"[object Object]"` for a `Date` or a `RegExp` while its wrap is off (the default, see [BUILTINS.md](./BUILTINS.md#objectprototypetostring)), and `structuredClone` of it gives a plain copy holding what the run holds. Every write the host makes through that Proxy is a change like any other: a method call (`map.set(k, v)`, `date.setTime(t)`, `bytes.fill(0)`), a brand call (`Map.prototype.set.call(api.data.map, k, v)`, `Atomics.store(api.data.bytes, 0, 1)`) or an element write (`bytes[0] = 5`, `pattern.lastIndex = 3`) is made on the object the instance holds at that path, then on the run's copy, and the host gets what the copy answers. Which calls count as writes is what [BUILTINS.md](./BUILTINS.md) lists for each kind; a write that takes a callback (`sort(compare)`, `getOrInsertComputed(key, make)`) calls it once for each object. A Proxy the host passes to a write (a method's argument, as in `api.data.outer.set("v", api.data.map)` or `api.data.map.set(api.data.set, "k")`, a brand call's, a definition's value) or assigns at another path (`api.data.other = api.data.map`) is stored on the instance as the instance's own object at the Proxy's path, the object the Proxy writes through to, and in the run's tree as the run's copy: after the run the instance holds `api.data.map` there, as in plain JavaScript, and nothing module code wrote in the run shows through it. A Proxy over a value only the run holds (nothing of its kind at that path on the instance, such as a `Map` module code added under full isolation) stands for nothing of the instance's: in the run, a write through it is made on the run's copy alone, and a change that would store it on the instance is made in the run's tree alone. What the host reads through the Proxy's methods is fronted the same way: a built-in it holds (`api.data.outer.get("inner")`, a `Map` inside a `Map`, also from an iterator or a `forEach` callback) is a Proxy over the run's copy that writes through to the instance's object that copy was made from, and an ordinary object it holds (`api.data.map.get("o")`) is a Proxy whose writes (`.x = 2`, `delete`, `Object.defineProperty`) reach the instance's object too, at any depth below it. A method read off the Proxy and called on another receiver (`api.data.map.set.call(otherMap, k, v)`) runs on that receiver, and a write through an object that inherits from the Proxy (`Object.create(api.data.map).foo = 1`) lands on that object, as in plain JavaScript: neither reaches the run's copy or the instance. The Proxy writes through for the host only: module code the host hands it to (`api.writer.put(api.data.map)`) writes the run's copy, as its writes through `self` do, so under full isolation what it writes there stays in the run. Outside the run whose tree holds its copy (after that run, or from another run), the Proxy stands for the instance's object at its path, read as the code using it reads that object: outside runs it reads and writes the instance's object itself; the host in a run without a tree of its own reads and writes it too, and the host in a run with a tree of its own reads that run's copy of it and writes both, as through `api` there; module code in a run reads and writes that run's copy of it, so its writes stay in the run. A Proxy stored inside a value (`api.data.x = { m: api.data.map }`) therefore reads the instance's `map` after the run, holding nothing module code wrote in the run. A Proxy over a value only its run held reads as an empty object of its kind once that run is over. A front kept past its instance's end holds its instance through a `WeakRef` and nothing else of it, so a host that keeps one after `shutdown()` does not keep the instance alive. At its `shutdown()` the instance makes every front of the host's still alive record the object of the instance's at its path at that moment, and from then on the front answers that object, deterministically, before and after a collection — also when the host replaced what was at its path after the run without the front reading it since, which the front reads and writes as it did while the instance ran. When the host dropped `api` without a `shutdown()`, the front stands for the object of the instance's at its path while the instance is reachable, and answers the last object it read once the instance is collected: which one a read answers depends on when the instance is collected, as with a `WeakRef`. An empty object of its kind is answered only when nothing of the instance's was ever located (a front over a value only its run held). Module code's `self`, and under full isolation the run's view, read the run's copy itself, so their writes stay in the run; under partial isolation the host's view is the shared `self`, which for the host is `api` itself, so it hands out the Proxy and its writes reach the instance too. Limits: `Object.getOwnPropertyDescriptor(api.data, "map").value` gives the run's copy itself rather than the Proxy; a write through memory the Proxy hands out (a typed array's or `DataView`'s `buffer`, or a view built over it) is made on the run's copy alone; a method read off the Proxy (`api.data.map.set`) is not the language's own function (`api.data.map.set === Map.prototype.set` is false), though it acts as that function on any other receiver; and a Proxy stored inside a value the host writes (`api.data.x = { m: api.data.map }`) is stored as the Proxy, which stands for the instance's `map` as described above, so `api.data.x.m === api.data.map` is false after the run. A front's place is checked on every access, whichever read came first: each path segment of it is re-read from the raw object the previous one resolved to (a data member off its descriptor, a getter run the way the walk runs it), so a change nothing announces — a mutation a sibling call, a timer or a function the file returned makes through the file's own variable — is answered from the next access on. A segment the check cannot read — a member the module's own `Proxy` stands behind, or one whose descriptor read or getter throws — is never taken as confirmed: the front's place is re-resolved in full on every access until it can be, so the front answers what such a path holds now, as the uncached walk answers it. A member holding null is a real value: the front answers it gone, as a fresh read of the path does. A closing made on the instance's object at a front's path other than through the front — by the host directly, or by module code — is not reported by the front: its own answers stay what its own target holds (`Object.isExtensible` true over an object the instance closed, and a member that closing left non-writable reported as `writable: false` against `configurable: true` — neither the stood-for member's descriptor nor its own target's), and it keeps answering what is at its path, which a replacement there is followed by. A front whose own target was closed through the front, in its run or after it, answers the closed shell where the stood-for object differs from it, and takes what the stood-for object makes of a member the shell still holds configurable as a whole (one a seal or freeze of it made non-configurable or non-writable, one turned accessor, one made writable again) — what the closed shell cannot do is take a member back, or loosen or change the kind of one it holds non-configurable. The shell deviates from the stood-for object only where it must: `in` and a read answer as plain JS does already, so only the keys and the descriptors are forced to differ, and that is the least it can hold. So a member the stood-for object holds that the closed shell lacks — one the run removed that the instance kept, or one a replacement at the path brought — is reported gone by the front's keys and its descriptor — `"x" in f` and a read `f.x` still answer the instance's member — and a member the closed shell holds fixed is answered as the shell holds it, whatever the stood-for object holds now. Reads and calls through `api` answer from the run's tree: the host reads back what it wrote in that run, a method called through `api` sees it, and a module the run mounted or removed is seen through `api` in the run. A write the host makes in a nested run that has a tree of its own reaches the instance, and the run outside it keeps its own tree's copy: the outer run's `api` does not read the nested run's write back, as the snapshot model reads (see [What a run's snapshot covers, and what it doesn't](#what-a-runs-snapshot-covers-and-what-it-doesnt)). Module writes through `self` follow the isolation mode, as described below. A host that wants its own changes isolated works through the run's view: [`run.self()` / `scope({ self: true })`](#apislothletcontextrunselfcontextdata-callback-args).

In both modes everything else a run changes is the run's own: permission rules, hooks, metadata, event and lifecycle subscriptions, and the api tree. Changes to the tree made inside `.run()` / `.scope()` through `api.slothlet.api.add()`, `remove()` and `reload()` give the run a copy of the tree on its first such change, and every later write into the tree that module code makes from the run lands in that copy, never in the instance; a change the host makes through `api` goes to the instance and into the copy alike (see [RELOAD.md](RELOAD.md#calls-during-a-full-reload-and-after-one-fails)). `reload()`, `restart()` and `shutdown()` themselves, and the root `shutdown()` / `destroy()`, asked for in a run are refused with `RUN_LIFECYCLE_REFUSED`: a run is a snapshot of the instance as of its start, and it does not rebuild, start over or tear down a copy of it. The host asks for those outside the run.

#### Full Isolation (Default)

Child `self` is the run's own api, taken when the run starts. A write through it (top-level or deep, an assignment, `Object.defineProperty` or `delete`) goes through the same checks a write outside a run meets: reserved keys and invalid paths are refused, a module writes only where it owns or a `:write` rule lets it, and the writer is the one the runtime attributes the write to (module code reached through a global included). A write that passes is kept by the run instead of being made on the instance, and is read back in the run: a synchronous write made before the run has a tree of its own included. A read goes through the ordinary read path every time, so each caller is answered as the read gate answers it, a value the run wrote included: a caller refused a member is refused it after another module wrote it. Nodes come back as the run's views of them, a lazy node's included, so a write made under one stays in the run; a built-in data object (a `Map`, a `Set`, a `Date`, a typed array) comes back as the run's own copy of it (the copy itself, also once the run has a tree of its own, where the host's `api` hands out a Proxy over it instead), and an emitter as the shared object (see below). Once the run has a tree of its own (its first `api.slothlet.api.add()` and the like), what it kept is written into that tree and `self` reads and writes the run's tree, so `api` and `self` agree in the run; a change the host makes through `api` goes to the instance and into the run's tree alike (see [Isolation Modes](#isolation-modes)). Mutations made through `self` do **not** persist outside `.run()`. By default, closing an api node is refused with `API_STRUCTURE_CLOSE_REFUSED`, the run's own view or copy of one included; plain data closes either way, and what follows about closing an api node holds only on an instance created with the experimental option [`api.mutations.freeze`](CONFIGURATION.md#freezing-the-api-experimental). A change to a node itself, its prototype (`Object.setPrototypeOf`) or its extensibility (`Object.preventExtensions`, `Object.seal`, `Object.freeze`), is a write at the node's path, checked as an assignment is, and kept by the run: the run reads the prototype it set and inherits through it, and closing a node closes the run's view of it while the node stays open: the run reads it closed through `self` wherever it reads it, and a change the closing refuses fails as it fails on a closed object (a `TypeError` in strict code). A node whose impl is the module's own `Proxy` (its `Proxy` default export, or one the module holds under another key) is not the run's to change: a write-shaped change the run's view makes through it — a member write, a definition, a removal, a prototype set, a closing — is refused with `RUN_PROXY_WRITE_REFUSED` before the Proxy's own traps run, nothing of it is kept in the run, and nothing changes in the app (a setter the node inherits from a class never runs); the Proxy's members read live through it, so a change made outside the run, or by the module's own code through its own variables inside one, reaches the app. A node whose impl is itself a node fronts the node it came from, and a chain of nodes fronting one another is answered down to the one that holds the member, past a depth bound: a chain that runs past it — one fronting a node the chain already answered, or one deeper than the bound — refuses the change with `API_DELEGATION_CYCLE_REFUSED`. A class's `prototype` read through a node comes back as the run's view of it: a write to it, or to an object or array below it, is checked as a write at its path and kept by the run, before and after the run gets a tree of its own. `new` on the class through the run's view makes a real instance of the class, whose prototype is the class's own, so `instanceof` holds for it everywhere (in the class's own file and for the host too) and `Object.getPrototypeOf()` reports the class's own prototype, and hands out the run's view of it: a member the instance doesn't hold itself is read from the run's view of the prototype, so it reads what the run wrote, and its methods run with the view as `this`, so they see it too. The class's own module is handed the view as well, whichever module made the instance: handed from one module to another (or to the host), the view reaches each as the run's view of the object as that module holds it outside a run, so the class's own file reads the class's own prototype through it, with the permission system on or off, and a module the view comes back to gets the same view it handed on. A class with `#private` fields has its methods run on the instance itself, where the fields are, whichever module made it and with the permission system on or off: a method returning `this` returns the run's view, and what the methods return reaches the module calling them as it does outside a run. An instance made before the run and kept on a node reads the same way when the permission system hands it to its holder as a stand-in (an instance of another module's class, see [PERMISSIONS.md](PERMISSIONS.md#permissionscallerattribution-how-the-definer-is-known)): what the run writes through it stays in the run, its methods run on the run's view of it (on the instance itself for a class with `#private` fields), a method returning `this` returns the view the caller holds, and the class's own file is handed the run's view of it, so it is an instance of the class there. A subclass the run declares inherits through the run's view of the prototype. After the run, the class's prototype holds nothing the run wrote. A prototype the run's `self` gave a node, or a closing made through it (and what the run then changed on the closed node), before the run has a tree of its own is carried into that tree, in the order made, so the run reads the node as it left it through `self` and `api` alike. A closing made through `self` once the run has a tree of its own closes that tree's node, the run's own, so module code reading it through `self` and the host reading it through `api` in the run read it closed too; the instance's node stays open.

```javascript
const api = await slothlet({ base: "./api" }); // default: full isolation
```

#### What a run's snapshot covers, and what it doesn't

A run starts on a snapshot of everything slothlet can see of the instance at that moment: the tree's shape, every value reachable through it (plain objects and arrays, an object a function returns, a `Map`, `Set`, `Date`, `RegExp`, typed array, `ArrayBuffer` or `DataView`, and the public state of class instances), the values set on the tree, the permission rules, hooks, metadata, control and seal, principals, versioning and the context. Plain JavaScript is the reference: a read in the run answers what the same code would have read on the instance at the moment the run started, plus what the run itself wrote. The snapshot is of the api's values: what the tree holds and the module state it hands out. An object of your own that a call keeps and returns is not one of them (see below).

Nothing is copied when the run opens. While a run is open, the instance saves an object as it is just before it first changes it (once per window: a window starts when a run opens), and the run reads that saved version. Slothlet sees the change when it is made through the tree (`api`, `self`, or a value read from either, the api's root included, a prototype set on a node or on the root, and a node closed with `Object.freeze()` / `seal()` / `preventExtensions()`, which for an api node needs the option `api.mutations.freeze`), when a value is handed out as itself (a `Map`, an object a leaf returned or an async leaf resolved with, to host code inside a run through `api` too: it is saved then), when a method runs on a class instance, when a lazy node loads (a change made through a stand-in for it is made once it has), and before a file's code runs outside every run (what the file exports is saved once per window first, with the objects it holds that no node stands for yet). A call a run makes into a file saves nothing: what its code changes through the module's own variables reaches the runs that read it afterwards (see "A module's own variables" below). A prototype of a module's own (a class's prototype, or an object others are made from with `Object.create()`) is saved with what inherits from it, and when it is handed out (`Object.getPrototypeOf(node)`, `Class.prototype`), so a member a node inherits reads in the run as it was at the start, and a prototype the instance gives a node or the root later doesn't reach the run. A node the instance closes after the start stays open in the run: the run can still write it, give it a prototype and close it, and keeps what it does. In the run, a `Map`, `Set`, `Date`, typed array and the like is the run's own real copy, made on its first read from the content as of the start, so `Map.prototype.get.call(map, key)`, `structuredClone(map)` and `instanceof` work as on the instance and what the run changes in it stays in the run. A copy of a built-in the instance closed before the run (a `Map` it froze) is closed too, and reads closed, as a view of an object the instance closed starts closed. A value a node holds that the instance closed before the run (a frozen object, a sealed one, a frozen array on a class's prototype) reads closed through the run's views too: `Object.isFrozen`, `Object.isSealed`, `Object.isExtensible` and the per-member descriptors answer as the plain value does on both sides of the view, and a change the run makes through the view is held to what the closing refuses — refused on a frozen value, made on a writable member of a sealed one, kept by the run. A value the instance closes after the start reads as it stood then, open. A copy of a resizable `ArrayBuffer` is resizable to the same `maxByteLength`, and a typed array or `DataView` over a `SharedArrayBuffer` is copied into new shared memory, so `Atomics.wait` works on it as on the original. Outside a run, the same calls answer on api nodes and views too ([BUILTINS.md](./BUILTINS.md)). Reads in a run still go through the read gate for each caller, against the rules the run holds, and writes are checked before they land in the run's copy. A nested run reads its parent as of the nested run's start, including what the parent wrote to its own copies of a `Map`, array or returned object and the prototypes it set; the parent's copies of built-ins are saved when the nested run opens. A nested run that gets a tree of its own holds its own copies of the built-ins in it, made from what its parent held at the nested run's start, so what module code writes into them in the nested run stays there: after the nested run, the parent run (and the instance) reads them as before. The rest of the tree it gets is carried the same way, as of the nested run's start: a member the parent writes or adds while the nested run's tree is being built — or any time after the nested run opened — is not in it (#1281). Versions are kept only while a run that can read them is open; a run that never ends (a server's `listen()` inside a run) keeps one version per object it can read, however many other runs open and close.

What the snapshot doesn't cover, because slothlet can't see it:

- **A reference the host kept from before the run started.** An object the host read from the tree and kept (`const cache = api.store.cache` at startup) is the object itself: a change made through it later reaches the runs open. Read it through the tree where the change is made. A node a module read through `self` and kept (`held = self.store` at startup, or `self.store.cache`) is not such a reference: under full isolation, module code running in a run that uses it reads and writes as the run's `self` at the same path does, whichever call reached the code (a call through `api`, one a getter the host defined on the root makes). Its writes stay in that run, a run opened in another included, and its reads answer the run's start. In lazy mode this holds for a member kept before its node loaded too. Module code the host's own change runs without a call (a setter the host assigns to, a trap of a module's `Proxy` the host was handed) acts on the instance as that change does. Under partial isolation it is the shared `self`, so its writes reach the instance.
- **A module's own variables, from a run to the instance.** What a module holds in its own variables (top-level `let` / `const`, closures, a helper module it imports) is module state. A change the module's code makes through such a variable while it runs in a call made inside a run reaches the instance, also when the variable holds an object the module exports (not a node it read through `self`, see above), and so it reaches every full run that reads it afterwards, the run that made the call and runs open beside it included, as late as the run reads it. To keep the change in the run, make it through `self` (`self.config.data.n++` rather than `data.n++`). A change made from outside every run isn't read by the runs open as long as slothlet sees it coming: it saves what a file exports before the file's code runs outside every run. The limits:
  - A function or method a module returned earlier and the host calls later changes what the runs read afterwards, like the module's own variable.
  - A handler of the host's hook that changes module state does the same.
  - In live, so does a listener of the module that is fired from outside.
  - So does an outside call into one file that changes data in an object another file exports: make the change through the file that owns the object. A getter or setter in that object is different: a run keeps using the one that stood when it began. Two cases don't do that yet, and are known limits: after a `reload` or a merge `add`, another outside call can give the open run the new getter or setter, and in a run opened inside another run a changed getter or setter can still reach it, also one changed before the inner run opened.
  - So does a call already running when the run opened, also for a value the run has already read.
  - After a call outside every run used the file first, a change a call in the run makes to what the file held then isn't read by the runs open.
  - A run that already has a tree of its own when the call is made reads the member as it was at the start (#1804, see [Isolation Modes](#isolation-modes)).
  - In lazy mode, what the call that first loads a file changes isn't read by the runs open: call the file once (and `await` it) before the runs open.
- **`#private` methods.** An instance of a class that declares private names (`#count`) keeps its public members as of the start in a run, but its methods run on the instance itself, so its private fields are found: inside such a method, `this` reads and writes the instance, not the run's snapshot. An accessor over a `#private` field (`get g() { return this.#x }` with its setter) runs on the instance too, not only a method, so the getter reads the field and the setter writes it in the run as they do outside one. A method returning `this` returns the run's view the caller holds, and what the methods return reaches the caller as it does outside a run. A public member such a method changes on the instance is a change through the module's own variable (see above) and reaches the runs that read it afterwards.
- **Privates compiled to helpers.** Classes whose private fields are compiled to helper functions or a `WeakMap` (older TypeScript and Babel targets) can't be told apart from other classes: their methods run on the run's view, and throw a `TypeError` when they reach the private state. Compile with native private fields, or keep such state off the instance.
- **Emitters' plain properties.** An `EventEmitter` or `EventTarget` is a live object the run shares with the instance: a listener a run adds is added to it (and counts as the run's pending work), what either side emits reaches the other, and a plain property a run sets on it reaches the instance.
- **Live resources.** Sockets, connections, streams, timers and other handles, a `Promise`, and a `WeakMap`, `WeakSet` or `WeakRef` are the objects themselves in a run: data a run writes to a socket is sent.
- **Keys of a `Map` and members of a `Set` that are objects.** A run's copy of a `Map` holds the same key objects, so lookups by key work as on the instance; the values are the run's own.
- **The host's `api`.** `api` is the instance in a run too: what host code changes through it reaches the instance. Until the run has a tree of its own, module code in the run reads its snapshot through `self` and doesn't see the change; once the run has one, the change is made in the run's tree too (see [Isolation Modes](#isolation-modes)). Work on the run's view through `run.self()` to keep a change in the run.
- **Promises handed out while a run is open.** A promise returned from a call is always a new promise object, not the one the module returned (see [A Call's Promise](#a-calls-promise)). While a run of the instance is open it also settles one microtask later. It settles with the same value (saved for the open runs before the caller has it; a run's `self` gets the run's own snapshot of it), and it is the same new promise each time for the same original.

Two cases decide what a run shares of the api's data. An object you pass to a call as an argument (`api.user.set(req)`), and that no call had returned to you before, is one object, yours and every run's, whatever kind it is and also when it sits on the api: the run can pass it, or a module can have kept the argument itself from before, and what a module writes through it in a run shows on yours at once, as what you write shows in the run. Passed through the run's own view, it is shared with that run either way. A change made through `self`, with nothing passed in, stays in the run. The price of the first: a run can change something on the api through an object it was handed.

A snapshot costs nothing when the run opens. A run's first read of a `Map`, `Set`, `Date` or typed array costs a copy of it (a 100,000-entry `Map` takes a few milliseconds). While a run is open, the instance's first change to an object after the run started costs a copy of that object, and the first call into a file costs a copy of what the file exports (its `Map`s and other built-ins, and the prototypes of its own its values inherit from, included), a nested run's opening costs a copy of the built-ins its parent copied, and a value handed out as itself costs a copy of it and what it reaches; later changes in the same window cost nothing more.

#### Partial Isolation

Opt-in. Child `self` is the base `self`, so a write through `self` from the run reaches the instance and persists after the run ends, by design. Only `self` is shared: the rest of what the run changes stays in the run as described above. A synchronous write through `self` from a run that has not changed its tree yet lands in the instance's tree; once the run has a tree of its own, its writes land there.

```javascript
const api = await slothlet({
	base: "./api",
	scope: { isolation: "partial" }
});
```

#### Per-Call Override

The isolation mode can be overridden on a per-call basis regardless of the instance default:

```javascript
// Instance default: full
const api = await slothlet({ base: "./api" });

// Override to partial isolation for this specific call
await api.slothlet.context.scope({
	context: { requestId: "123" },
	isolation: "partial",
	fn: async () => {
		// Self is the instance's own; writes through it persist after this scope
	}
});
```

#### Disable Per-Request Context

Set `scope: false` to disable `.run()` and `.scope()` entirely. Any attempt to call them will throw at runtime.

```javascript
const api = await slothlet({ base: "./api", scope: false });
```

### Context Isolation Guarantees

Per-request context is deep-cloned (via the function-tolerant `deepClone`) before merging. This means:

- Mutations to `context` properties inside `.run()` do **not** propagate back to the parent context
- Nested objects in context are independent copies - mutations are not shared
- **Callables are shared by reference; every other value is deep-copied.** A function — or a callable Proxy, since `typeof` reports it as `"function"` — placed on `context` is kept **by reference**: it can't be reconstructed from a property copy, and a live callable (a factory, a callback, a callable rpc handle) is meant to be shared, not cloned (#408). Every **non-function** value — plain objects, arrays, dates, and **non-callable** service handles such as a typical class-instance `db` or `logger` — is deep-copied for isolation; a class instance is copied as plain data and **loses its prototype methods** in the process. So if a scope needs a live non-callable handle, reach it through `self.*` or expose it as a function, rather than placing the instance directly on `context`.

```javascript
const api = await slothlet({
	base: "./api",
	context: { config: { count: 0 } }
});

await api.slothlet.context.run({ extra: true }, async () => {
	// Mutating a nested object does NOT affect the parent
	const ctx = await api.slothlet.context.get();
	ctx.config.count = 999; // ← does not persist
});

const base = await api.slothlet.context.get();
console.log(base.config.count); // 0 - parent context unchanged
```

### Cross-Instance Behavior

When calling `api.slothlet.context.get()` from inside another instance's `.run()` block, the called instance returns its own **base context** - not the calling instance's child context. This provides clear instance isolation.

```javascript
const api1 = await slothlet({ base: "./api1", context: { app: "one" } });
const api2 = await slothlet({ base: "./api2", context: { app: "two" } });

await api1.slothlet.context.run({ userId: 100 }, async () => {
	// api1.slothlet.context.get() → { app: "one", userId: 100 } ✅

	// Calling api2 from inside api1's run block:
	const ctx2 = await api2.slothlet.context.get();
	// ctx2 = { app: "two" } - api2's BASE context, not api1's child context

	// If you need api1's context inside api2 code, capture it first:
	const api1Ctx = await api1.slothlet.context.get();
	await api2.slothlet.context.run({ requestId: "abc" }, async () => {
		console.log(api1Ctx.userId); // 100 - explicit capture works
	});
});
```

### Context Inheritance

Nested `.run()` calls within the same instance inherit from their parent scope:

```javascript
const api = await slothlet({
	base: "./api",
	context: { app: "MyApp", level: 0 }
});

await api.slothlet.context.run({ level: 1, user: "alice" }, async () => {
	// context = { app: "MyApp", level: 1, user: "alice" }

	await api.slothlet.context.run({ level: 2, requestId: "req-123" }, async () => {
		// context = { app: "MyApp", level: 2, user: "alice", requestId: "req-123" }
		// "user" is inherited from the outer scope
		await api.processData();
	});

	// Back to: { app: "MyApp", level: 1, user: "alice" }
});

// Back to: { app: "MyApp", level: 0 }
```

### Merge Strategies

#### Shallow Merge (Default)

Top-level properties are merged; nested objects are replaced wholesale:

```javascript
const api = await slothlet({
	base: "./api",
	context: { config: { timeout: 5000, retries: 3 }, user: "alice" }
});

await api.slothlet.context.run({ config: { maxSize: 1000 } }, async () => {
	// context.config = { maxSize: 1000 } - timeout and retries are gone
	// context.user = "alice"             - top-level key preserved
});
```

#### Deep Merge

Nested objects are recursively merged:

```javascript
await api.slothlet.context.scope({
	context: { config: { maxSize: 1000 } },
	fn: async () => {
		// context.config = { timeout: 5000, retries: 3, maxSize: 1000 }
		// context.user = "alice"
	},
	merge: "deep"
});
```

### HTTP Server Example

```javascript
// server.mjs
import slothlet from "@cldmv/slothlet";
import http from "node:http";
import { randomUUID } from "node:crypto";

const api = await slothlet({
	base: "./api",
	context: { app: "MyApp", version: "1.0.0", environment: "production" }
});

const server = http.createServer(async (req, res) => {
	const result = await api.slothlet.context.run(
		{
			requestId: randomUUID(),
			userId: req.headers["x-user-id"],
			ip: req.socket.remoteAddress,
			path: req.url,
			method: req.method
		},
		async () => {
			// All API calls in this scope see the merged context
			const data = await api.handleRequest(req);
			api.logger.info("Request processed successfully");
			return data;
		}
	);

	res.writeHead(200, { "Content-Type": "application/json" });
	res.end(JSON.stringify(result));
});

server.listen(3000);
```

```javascript
// api/logger.mjs
import { context } from "@cldmv/slothlet/runtime";

export function info(message) {
	const { requestId, userId, path } = context;
	console.log(`[INFO] [${requestId}] [${userId}] ${path} - ${message}`);
}

export function error(message) {
	const { requestId, userId, path } = context;
	console.error(`[ERROR] [${requestId}] [${userId}] ${path} - ${message}`);
}
```

### Multi-Tenant Example

```javascript
import slothlet from "@cldmv/slothlet";

const api = await slothlet({
	base: "./api",
	context: { app: "SaaS Platform", sharedConfig: { apiVersion: "v1" } }
});

async function handleTenantRequest(tenantId, requestData) {
	return await api.slothlet.context.scope({
		context: {
			tenant: {
				id: tenantId,
				database: `db_${tenantId}`,
				features: await getTenantFeatures(tenantId)
			}
		},
		fn: async () => {
			// context = { app, sharedConfig, tenant }
			await api.validateTenantAccess();
			const result = await api.processData(requestData);
			api.logger.info(`Processed request for tenant ${tenantId}`);
			return result;
		},
		merge: "deep" // Deep merge to preserve sharedConfig properties
	});
}

// Process multiple tenants concurrently - each has its own isolated context
const results = await Promise.all([
	handleTenantRequest("tenant-001", { action: "create" }),
	handleTenantRequest("tenant-002", { action: "read" }),
	handleTenantRequest("tenant-003", { action: "update" })
]);
```

> **Performance**: Per-request context uses `AsyncLocalStorage.run()` internally, which is highly optimized in Node.js. Context data is deep-cloned for isolation (via a function-tolerant `deepClone` that shares only callables — functions and callable proxies — by reference) - performance overhead is minimal.

#### Concurrent `run()` and `scope()` flows in the live runtime

`run()` and `scope()` flows are isolated from each other on both runtimes and in every permission mode: no code sees or takes another flow's context, and each flow's calls report their own caller. The async runtime keeps each flow in an `AsyncLocalStorage` store. The live runtime (`runtime: "live"`, and every instance in a browser) uses no `node:async_hooks`; it keeps the active flow in one field and carries it as follows:

- **Callbacks a flow registers** through a boundary slothlet patches run in that flow whenever they fire, whichever flow is open then and also after the `run()` / `scope()` has returned: timers, `setImmediate()`, `process.nextTick()`, `queueMicrotask()`, `requestAnimationFrame()` and `requestIdleCallback()`, EventEmitter and DOM event listeners, observers, and reactions passed to `then()` / `catch()` / `finally()`. A callback the host registers outside every flow runs in the instance's own context. This holds in Node and in a browser.
- **`node:timers`.** `setTimeout()`, `setInterval()` and `setImmediate()` are patched on the `node:timers` module as well as on the global, so `import { setTimeout } from "node:timers"`, the module's default export and `require("node:timers")` carry a flow as the global functions do (Node refreshes the ES module bindings when the patch goes in and when it comes out). `node:timers/promises` needs no patch: its promises carry the flow. **Not covered:** a reference to Node's own scheduler taken before the first instance was created (`const later = setTimeout` in a file loaded before slothlet, `setTimeout.bind(globalThis)`). That is the function itself, not a slot slothlet can replace, and nothing short of `async_hooks` sees a callback it schedules, which the live runtime does not use; its callback runs in the instance's own context. Take the scheduler from the global or from `node:timers` at the time you call it.
- **A scheduler written back over the patch.** Code that read one of these functions before slothlet patched it, swapped in its own for a while and then wrote back what it had read takes the patch out. vitest does this with `process.nextTick` around the messages its worker sends to the main process, writing the old value back a tick later, so a wrapper installed in between is lost and two overlapping messages leave Node's own function in place. Where the function written back is exactly the one under slothlet's wrapper, the live runtime puts the wrapper back when the next `run()` / `scope()` or module call starts. A different function (fake timers, another library's wrapper) owns the slot and is left alone; a callback it schedules is carried only if it calls the wrapper it found.
- **Callbacks of Node's callback-style APIs**, in Node: Node calls these from the event loop, past every boundary above, so slothlet replaces each function below while a live instance exists with one that pins its callback (its last argument, when that is a function) to the flow and caller that called it, as a timer's is. Covered: every callback form in `node:fs` (`access`, `appendFile`, `chmod`, `chown`, `close`, `copyFile`, `exists`, `fchmod`, `fchown`, `fdatasync`, `fstat`, `fsync`, `ftruncate`, `futimes`, `lchmod`, `lchown`, `link`, `lstat`, `lutimes`, `mkdir`, `mkdtemp`, `open`, `opendir`, `read`, `readdir`, `readFile`, `readlink`, `readv`, `realpath` and `realpath.native`, `rename`, `rm`, `rmdir`, `stat`, `statfs`, `symlink`, `truncate`, `unlink`, `utimes`, `write`, `writeFile`, `writev`, and `Dir`'s `read()` / `close()`); `node:dns` (`lookup`, `lookupService`, `reverse`, `resolve` and every `resolve*`, on the module and on `dns.Resolver` instances); and `node:crypto` (`argon2`, `checkPrime`, `decapsulate`, `diffieHellman`, `encapsulate`, `generateKey`, `generateKeyPair`, `generatePrime`, `hkdf`, `pbkdf2`, `randomBytes`, `randomFill`, `randomInt`, `scrypt`, `sign`, `verify`). Already carried without a patch, because Node delivers them through an emitter, `process.nextTick()` or a promise: zlib's callback forms (`gzip`, `deflate`, `brotliCompress`, …), `child_process.exec()` / `execFile()` and child-process events, `fs.cp()`, `fs.glob()`, `fs.watch()` / `fs.watchFile()`, streams and `stream.pipeline()` / `finished()`, `http` / `https` / `net` / `dgram` callbacks, and every promise API (`fs.promises`, `dns.promises`, `util.promisify()` of any of these). The replacement keeps the function's `name`, `length` and promisify support, and outside every flow and module call it hands the callback on untouched after one check. It costs about 1 µs per call inside a `run()` or a module call and about 0.4 µs per call outside (measured on Node 26 and 22: issuing `fs.stat(path, cb)` went from about 4 to 5 µs inside a `run()`), next to the call's own file-system round trip. `require("node:fs")`, a default import and `import { readFile } from "node:fs"` all see it (Node refreshes the ES module bindings when the patch goes in and when it comes out). **Not covered:** a reference taken before the first live instance was created, such as `const { readFile } = require("node:fs")` at the top of a file loaded earlier, or `fs.readFile.bind(fs)`, keeps Node's own function, so its callback is not carried (a function `util.promisify()` made earlier is fine: its promise carries the flow). Callback APIs of other builtins and of native addons that call back from the event loop are not covered either; read what such a callback needs before making the call, or use the API's promise form. `crypto.randomInt(…, cb)` needs one more step on the async runtime: Node serves overlapping calls from one shared fetch and calls every waiting callback from the async context of the call that started it, so a bare `AsyncLocalStorage` hands the second flow the first one's store. While an async-runtime instance exists, slothlet's `randomInt` takes the value from the synchronous form (which refills the cache in place when it is empty) and hands it to the callback through `process.nextTick()`, as Node does for every value the cache already holds, so each flow sees its own there too. No other function listed above mixes flows this way.
- **The code after an `await`**, in Node: while a live instance exists, slothlet installs V8's promise hooks (`v8.promiseHooks`, not `async_hooks`), records on each promise the flow it was made in, and runs each of its jobs in that flow. Interleaved flows waiting at `await`s each pick up in their own store, code after the `run()` call goes on in the flow it was in, and a `run()` nested in another one's callback, synchronously, in a timer or after an `await`, inherits from it. The hooks are removed after the last live instance shuts down. They cost every promise job in the process about 0.15 µs (measured on Node 26: an `await` loop went from about 0.05 to about 0.2 µs per step), and a callback a flow registers through a patched boundary about 1 µs more (an immediate loop went from about 1.7 to 2.9 µs per step inside a `run()`).
- **Work a flow leaves behind** keeps the flow after its `run()` / `scope()` has returned, as on the async runtime: a timer or an interval set in the callback, a listener it added, a promise chain or a module call it started without waiting for it, and what those start in turn all run in the run's context. This is what the middleware shape `run(ctx, next)` relies on when `next` returns before the request has finished. A `reload()` of the instance in between changes nothing: work a finished run left behind still runs in that run's context afterwards, on both runtimes. The run's store stays alive only through the work that holds it: each such callback and each promise made in the flow keeps it, and it is put back among the instance's stores only while that work runs synchronously, so no other flow and no host code outside every flow sees it. Once the timers have fired, the intervals are cleared, the listeners are removed and the promises are gone, nothing holds the store and it is collected; an interval or a long-lived listener keeps it for as long as it is registered. The run's copy of the instance (its api tree, rules, hooks and metadata, see `docs/RELOAD.md`) is not left to collection: slothlet counts that same work explicitly, on both runtimes, and tears the copy down once the run has returned and the count reaches zero. A promise collected before it settles, and a listener whose emitter or target is collected, leave the count then: nothing can run their code any more. A value the run hands out through the runtime `context` export is not counted and does not keep the copy.
- **What a flow asks of the instance**: `api.slothlet.api.add()` / `remove()` asked for in a `run()` / `scope()` act on the run's own copy, while `reload()`, `restart()` and `shutdown()` (and the root `shutdown()` / `destroy()`) asked for in one are refused with `RUN_LIFECYCLE_REFUSED` (see [RELOAD.md](RELOAD.md#calls-during-a-full-reload-and-after-one-fails)). The build of a reload's or a restart's new copy, made outside any run, is told apart from every other caller, through these same flows: the live runtime needs no `AsyncLocalStorage` for it, and reaches exactly as far as it carries a run's context (in a browser, the limit after a bare `await` below applies to it too).
- **A native promise with a `then` of its own** (an own property set on the promise object) returned from a `run()` callback is settled differently on the two runtimes: the async runtime calls that `then` inside the run, as it adopts the result, while the live runtime and a plain `await` of the result do not call it inside the run. Neither carries the run's context out of the run.
- **In a browser** there are no promise hooks, so the code after a bare `await` is not guaranteed its own flow while flows interleave: the field names the last `run()` / `scope()` entered until it returns, so a flow's code that picks up after a bare `await` can see the context of a flow opened after it (or the instance's own, once that flow has returned). This is a platform limit. Sequential `run()` calls are unaffected, a new `run()` opened beside a waiting one takes the instance's own context, and callbacks registered through the patched boundaries above are carried. For concurrent requests in a browser, read what a flow needs before its first `await`, register follow-up work through a callback, or give each concurrent flow its own instance.

> **Overlapping calls in the live runtime**: while several module calls are waiting at an `await`, the live runtime tells which of them picked up again from the call stack. Where the stack names a set of calls rather than one (several waiting calls of one file with the job picking up in an unnamed function, or another module's async function picking up inside a waiting call whose file does not import it), permission checks are held to every call of the set (see [PERMISSIONS.md](PERMISSIONS.md#runtime-choice--the-permission-boundary), Overlapping calls), and `context` is not told per call: the code sees the context of the store those calls are waiting on. Calls made on the same store (outside any `run()`, or inside one `run()`) share that context, so it is the right one; calls of different `run()` flows are on different stores (see above). Once every `run()` has returned, the host's next call runs with the instance's own context, as on the async runtime. `metadata.caller()` reports the caller of the call of the set that started waiting first. The async runtime knows the call and has neither limit. Telling the call in the live runtime is tracked in [#756](https://github.com/CLDMV/slothlet/issues/756).

> **Load timing on the live runtime**: on the live runtime in lazy mode, whether two api paths are both suspended in a file they share can depend on load timing. A path whose file is still loading is not yet suspended, so a run that starts while it loads may place the call where a later run, with the module already loaded, reads identity as unresolved and refuses it ([PERMISSIONS.md](PERMISSIONS.md#caller-identity--fail-closed-enforcement)). The refusal is the correct answer: do not rely on the first-run result. Keep work after an `await` in the path's own entry file, or pin it.

---

## EventEmitter Context Propagation

Slothlet automatically preserves AsyncLocalStorage context across all EventEmitter callbacks using Node.js AsyncResource patterns. This ensures your API modules maintain full context access in event handlers without any configuration.

**Implementation**: `src/lib/helpers/eventemitter-context.mjs` patches `EventEmitter.prototype` once when the first slothlet instance is created. Each listener is wrapped with `AsyncResource` to capture and restore ALS context at registration time. A WeakMap tracks listeners for proper cleanup. When the last instance shuts down, no listener is removed: an emitter a module created can outlive slothlet (a `fetch` socket in undici's keep-alive pool, for example), so a listener registered with `on` is swapped back for the function the code registered, and one registered with `once` for a plain one-shot wrapper that holds nothing of slothlet's and reports that function through `.listener` (as Node's own `once` wrapper does). A listener that fires afterwards runs as plain code with no instance context.

### TCP Server Example

```javascript
// api/tcp-server.mjs
import { self, context } from "@cldmv/slothlet/runtime";
import net from "node:net";

export function createTcpServer() {
	const server = net.createServer();

	server.on("connection", (socket) => {
		console.log(`User: ${context.user}`); // ✅ Context preserved
		console.log(`API keys: ${Object.keys(self).length}`); // ✅ Full API access

		socket.on("data", (data) => {
			console.log(`Session: ${context.session}`); // ✅ Context preserved in nested handlers
			const processed = self.dataProcessor.handle(data.toString());
			socket.write(processed);
		});

		socket.on("error", (err) => {
			self.logger.error(`Error for user ${context.user}: ${err.message}`);
		});
	});

	return server;
}

export function startServer(port = 3000) {
	const server = createTcpServer();
	server.listen(port);
	return server;
}
```

```javascript
// Usage
import slothlet from "@cldmv/slothlet";

const api = await slothlet({
	base: "./api",
	context: { user: "alice", session: "tcp-session" }
});

const server = api.startServer(8080);
```

### Key Characteristics

- **Automatic**: No configuration or code changes needed - works transparently in all API modules
- **Complete context**: Full `context` object and `self` access in all event handlers
- **Nested events**: Works at any depth (server → socket → custom emitters)
- **All EventEmitter methods**: `on`, `once`, `addListener` are all automatically context-aware
- **Clean shutdown**: AsyncResource instances are cleaned up during shutdown to prevent hanging processes
- **No global state**: Listeners capture context at registration time; multiple slothlet instances are supported

> EventEmitter context propagation works automatically in both lazy and eager modes. TCP servers, HTTP servers, custom EventEmitters, and any other event-driven patterns in your API modules maintain full slothlet context without any code changes.

---

## Class Instance Context Propagation

Slothlet automatically preserves AsyncLocalStorage context across all class instance method calls. When your API functions return class instances, slothlet wraps them transparently so all method calls maintain full context access.

**Implementation**: `src/lib/helpers/class-instance-wrapper.mjs` wraps class instances returned from `runInContext()` using a Proxy. Methods are cached per instance. Wrapping is applied recursively - nested class instances are also wrapped. Only an instance of a class a module wrote is wrapped: the language's and Node's own classes (`Array`, `Date`, `Map`, `EventEmitter`, `URL`, `Response`, `AbortController`, `Intl.NumberFormat`, …) keep their context on their own and are returned as they are.

The wrapper stands for the instance. Members are read and written on the instance itself, so a getter or setter over a `#private` field works. The same instance comes back as the same wrapper every time (`(await api.make()) === (await api.make())` for a leaf returning one instance, and a method returning `this` returns the wrapper). Handed back to the module that created it, the wrapper is the instance again, so the module's own `===` and `#field in value` checks hold. On the wrapper itself `#field in value` is false, as for any Proxy.

Code a module hands out that is not a class instance (a closure, a function inside returned data, a thenable, a generator) is not wrapped. Run by the host outside any call, it reads `self` and `context` as the instance it was made in gives them, told by the file its code is in; see [Code a module hands out runs as its definer](PERMISSIONS.md#code-a-module-hands-out-runs-as-its-definer). Code of a helper file (a file a leaf imports that is no api file itself) reads them the same way, as the instance whose api files import the helper.

### Data Processor Example

```javascript
// api/data-processor.mjs
import { self, context } from "@cldmv/slothlet/runtime";

class DataProcessor {
	constructor(config) {
		this.config = config;
	}

	process(data) {
		console.log(`Processing for user: ${context.user}`); // ✅ Context preserved
		console.log(`Request ID: ${context.requestId}`); // ✅ Context preserved

		const validated = self.validator.check(data);
		return this.transform(validated);
	}

	transform(data) {
		console.log(`Transforming for: ${context.user}`); // ✅ Context preserved in chained calls
		return self.utils.format(data);
	}
}

export function createProcessor(config) {
	// Return class instance - slothlet automatically wraps it
	return new DataProcessor(config);
}
```

```javascript
// Usage
import slothlet from "@cldmv/slothlet";

const api = await slothlet({
	base: "./api",
	context: { user: "alice", requestId: "req-123" }
});

const processor = api.createProcessor({ format: "json" });
const result = processor.process({ data: "test" }); // ✅ All methods have full context
```

### Key Characteristics

- **Automatic**: Class instances returned from API functions are automatically context-aware
- **Transparent**: No code changes needed - works with existing class patterns
- **Complete context**: Full `context` object and `self` access in all class methods, including nested calls
- **Recursive**: If a class method returns another class instance, that instance is also wrapped
- **Cached**: Method wrapping is cached per instance to avoid repeated overhead
- **Built-ins excluded**: `Array`, `Date`, `Map`, `Set`, `EventEmitter`, `ArrayBuffer`, `DataView`, `Buffer`, and all typed-array views are not wrapped (they handle their own context or have no need for it — and wrapping a binary buffer would break intrinsic accessors such as `.length` / `.byteLength`)

> Any class instance returned from your API functions automatically maintains slothlet context. This includes database models, service classes, utility classes, and any other object-oriented patterns - as long as the class is not a built-in type.

---

## See Also

- [Hooks Documentation](HOOKS.md) - Hook system with context access
- [Principals](PERMISSIONS.md#principals) - Async-resolved, cached authorization facts keyed off the context
- [README](../README.md) - Main project documentation
