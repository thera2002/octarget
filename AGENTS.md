# OCRA Development Rules

## Project phase

This project is currently in active development. Backward compatibility is not a priority.

When a design change is needed, prefer a clean and coherent implementation over compatibility layers, temporary adapters, duplicated APIs, or legacy-preserving workarounds.

If old code, old APIs, or obsolete abstractions conflict with the new design, they must be updated, migrated, or removed consistently across the codebase.

All the info related to this project is in docs/initial-prompt.md. The project is in active development, and the design is evolving. If you are unsure about a design decision, ask for clarification before implementing it.

## Engineering principles

* Prefer structural fixes over local patches.
* Do not hide problems with defensive workarounds unless explicitly justified.
* Avoid compatibility shims unless they are temporary and clearly marked.
* Remove dead code, obsolete branches, duplicated logic, and unused abstractions.
* Keep the architecture coherent, even if this requires modifying multiple files.
* Do not introduce parallel “old” and “new” systems for the same responsibility.
* Avoid quick fixes that make future refactoring harder.
* Prefer explicit data flow, clear ownership, and well-defined module boundaries.
* Keep rendering code separated from UI code.
* Use ES6 modules.
* Do not introduce external dependencies unless explicitly approved.
* Document public APIs with JSDoc.
* Code and git comments and in-code text must be in English.
* Do not make the bug disappear locally; fix the design condition that allows the bug to exist.

## Before modifying code

For non-trivial changes, first explain:

1. the root cause of the problem;
2. why a local patch would not be sufficient;
3. the proposed structural solution;
4. which old code should be modified or removed;
5. which files will be affected;
6. possible risks.

Wait for approval before implementing broad architectural changes.

If you feel forced to add a workaround, stop and explain why the current architecture makes a clean solution difficult. Propose the architectural change needed to avoid the workaround.

## After modifying code

After each change, report:

1. what was changed;
2. what obsolete code was removed;
3. whether any temporary workaround remains;
4. what should be tested manually;
5. whether the architecture is now fully consistent or still partially transitional.

---

## Backend rules

### Type safety

* Never use `as any` or `catch (error: any)`. Use precise types or, when the shape is unknown, `unknown` narrowed with `instanceof Error` or a type guard.
* When a function returns a document but the caller needs a derived value (e.g. the generated `id` of an inserted record), include that value in the return type. Do not force callers to infer it from array position or document structure.
* Type all Mongoose/MongoDB update operations as `UpdateFilter<T>`, not `any`. Type all collection operation parameters explicitly.

### MongoDB queries

* Never fetch related records one-by-one inside a loop. Use `$in` batch queries and group results in memory with a `Map`. This applies to all annotation link lookups and any parent/child resolution pattern.
* Every collection must have compound indexes on all fields that appear together in `find()` filters. In particular: `(projectId, erasableAt)`, `(projectId, createdAt)`, and any other composite filter used in listing or pagination queries.
* Do not call `await collection().then(c => c.find(...).toArray())`. Always `await` the collection first, then `await` the cursor: `const col = await getCollection(); const docs = await col.find(...).toArray();`

### Async patterns

* Do not wrap already-async values with `Promise.resolve()`. `{ ok: true, value: await f() }` is sufficient; `await Promise.resolve({ value: await f() })` is redundant.
* Prefer `async/await` over `.then()` chaining. Mixed patterns obscure evaluation order.

### Configuration

* Hard-coded size limits, timeouts, and thresholds must be read from environment variables with a safe default. Never embed magic numbers like `1024 * 1024 * 1024` directly in middleware.

### Logging and dead code

* Do not use `console.log` in production paths (route mounting, OAuth flow, service operations). Use structured logging gated on `LOG_LEVEL` or remove entirely.
* Spike or experimental code that must stay temporarily must be marked with a `// @spike <branch>: remove after <condition>` comment that names the condition. Never remove spike code unless you have verified that the condition is actually met — check the frontend callers, the data migration status, and any explicit removal instructions in the codebase before deleting a spike route or import.

---

## Frontend rules

### Type safety

* Never use `useState<any>`. Derive the state type from the function that produces the value. If that function returns `any`, fix its return type first.
* Do not cast API response JSON to `any` and then navigate into it. Define the response shape as a typed interface and validate at the boundary.
* When passing objects to functions that expect a full third-party class (e.g. `OpenLIME.ManagerSvgAnnotation`), use or extend the project's minimal structural interface (`OpenLimeAnnotationManager`) and accept that interface in the function signature. Do not rely on the full library class type in function signatures outside the adapter.

### Shared utilities and types

* Utility functions used in more than one file must live in `frontend/src/utils/`. Do not define inline helpers in route components.
* Interfaces for shared domain objects (`User`, `Project`, `Session`, etc.) must be imported from `shared/` or a single `frontend/src/types/` file. Do not redeclare the same interface in multiple route files.

### Data ownership

* When the backend generates an ID (e.g. `assetId`), the response must include that ID as a top-level field. The frontend must never infer a newly created ID from the position of an element in a returned array.

### Query and rendering efficiency

* When rendering lists derived from a `Map` (e.g. store geometries), avoid spreading `.values()` into a new array on every render unless the array is strictly needed. Return an iterator or a memoised stable array.
* Add `(projectId, createdAt)` / `(projectId, updatedAt)` indexes to every annotation MongoDB collection used for listing or change tracking.

### Documentation
All the documentation must be written in English. Do not use other languages in code comments, commit messages, or documentation files. Help in git commit messages that must be in English and short.
