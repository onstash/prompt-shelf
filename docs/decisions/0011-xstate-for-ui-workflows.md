# ADR-0011: Use XState for multi-step UI workflows

## Status
Accepted

## Date
2026-12-24

## Context
Editing, copying, deleting, and reviewing proposals were held in separate booleans, refs, timers, and mutation flags. Invalid combinations were possible: an edit could be saved without its base version, and repeated clicks could save twice.

## Decision
Model these workflows as XState machines in `app/src/lib/*-machine.ts`. Machines hold no React or HTTP code. Callers supply side effects as actors and actions, so machines are tested with `node --test`.

React Query stays the owner of server data. Writes whose result the client can predict update its cache first and roll back on failure (`lib/optimistic.ts`). Creating a template waits for the server, which assigns the ID. Reads in `lib/api.ts` wait for writes in flight, so a refetch cannot restore old data. Server-side proposal status stays in D1.

## Alternatives considered

- `useReducer` with union types: no dependency, but in-progress requests, timers, and cancellation must be written by hand.

## Consequences

- Two new dependencies: `xstate` and `@xstate/react`.
- Use a machine for a workflow with several steps. Keep plain state for a single value such as an open panel.
