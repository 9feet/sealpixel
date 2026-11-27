import type { EditLog, History, Operation } from './types.js';

/** A non-finite `index`, such as `NaN`, counts as no index: the history starts at the end. */
export function createHistory(log: EditLog, index: number = log.ops.length): History {
  return { log, index: clampIndex(Number.isFinite(index) ? index : log.ops.length, log) };
}

/** The log as of the current position: `ops[0..index)`. */
export function current(history: History): EditLog {
  return { ...history.log, ops: history.log.ops.slice(0, history.index) };
}

/**
 * Appends `op` at the current position, discarding any redo tail. An op whose
 * id already exists anywhere in the log is ignored, which makes retried
 * dispatches idempotent.
 */
export function dispatch(history: History, op: Operation): History {
  const { log, index } = history;
  if (log.ops.some((existing) => existing.id === op.id)) return history;
  const ops = [...log.ops.slice(0, index), op];
  return { log: { ...log, ops }, index: ops.length };
}

export function canUndo(history: History): boolean {
  return history.index > 0;
}

export function canRedo(history: History): boolean {
  return history.index < history.log.ops.length;
}

export function undo(history: History): History {
  return canUndo(history) ? { ...history, index: history.index - 1 } : history;
}

export function redo(history: History): History {
  return canRedo(history) ? { ...history, index: history.index + 1 } : history;
}

/** A non-finite `index`, such as `NaN` from a failed parse, leaves the history unchanged. */
export function timeTravel(history: History, index: number): History {
  if (!Number.isFinite(index)) return history;
  return { ...history, index: clampIndex(index, history.log) };
}

function clampIndex(index: number, log: EditLog): number {
  return Math.max(0, Math.min(Math.floor(index), log.ops.length));
}
