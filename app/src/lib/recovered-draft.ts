import type { EditorSnapshot } from "./template-editor-machine.ts";

/** Drafts whose background save failed. Kept in memory until the editor opens them again. */
export const recoveredDrafts = new Map<string, EditorSnapshot>();
