# OCTarget Development Rules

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
* Do not introduce parallel "old" and "new" systems for the same responsibility.
* Avoid quick fixes that make future refactoring harder.
* Prefer explicit data flow, clear ownership, and well-defined module boundaries.
* Respect the one-way package dependency graph (see CLAUDE.md); do not introduce circular or backward dependencies between packages.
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

## Type safety

* Never use `as any` or `catch (error: any)`. Use precise types or, when the shape is unknown, `unknown` narrowed with `instanceof Error` or a type guard.
* When a function returns a value but the caller needs a derived field from it, include that field in the return type. Do not force callers to infer it from array position or object structure.

## Async patterns

* Do not wrap already-async values with `Promise.resolve()`. `{ ok: true, value: await f() }` is sufficient; `await Promise.resolve({ value: await f() })` is redundant.
* Prefer `async/await` over `.then()` chaining. Mixed patterns obscure evaluation order.

## Logging and dead code

* Do not leave `console.log` debugging statements in library or CLI code paths.
* Spike or experimental code that must stay temporarily must be marked with a `// @spike <branch>: remove after <condition>` comment that names the condition. Never remove spike code unless you have verified that the condition is actually met.

## Documentation

All the documentation must be written in English. Do not use other languages in code comments, commit messages, or documentation files. Git commit messages must be in English and short.
