/*
 * The new UI's own preferences (the sidebar's width, the column lists'
 * order), kept in localStorage so that they last from one session to the
 * next. A preference is shared: every component that reads it shows a change
 * at once (in this window; other windows pick it up when they next open).
 *
 * localStorage can be missing or full; then a preference lasts only for the
 * session.
 */
import { useSyncExternalStore } from "react";
import type { DataSourcePath } from "reltab";

export interface Pref<T> {
  get: () => T;
  set: (value: T) => void;
  subscribe: (listener: () => void) => () => void;
}

const KEY_PREFIX = "tad.ui.";

export function pref<T>(name: string, fallback: T, valid: (v: unknown) => v is T): Pref<T> {
  const key = KEY_PREFIX + name;
  const listeners = new Set<() => void>();
  let value: T | undefined;
  const get = (): T => {
    if (value === undefined) {
      value = fallback;
      try {
        const stored = window.localStorage.getItem(key);
        const parsed = stored === null ? undefined : JSON.parse(stored);
        if (valid(parsed)) {
          value = parsed;
        }
      } catch (e) {
        // No storage, or something else's value: use the fallback.
      }
    }
    return value;
  };
  const set = (v: T) => {
    if (v === get()) {
      return;
    }
    value = v;
    try {
      window.localStorage.setItem(key, JSON.stringify(v));
    } catch (e) {
      // Remembered for this session only.
    }
    listeners.forEach((l) => l());
  };
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };
  return { get, set, subscribe };
}

export const usePref = <T>(p: Pref<T>): T => useSyncExternalStore(p.subscribe, p.get);

export interface ColumnLayout {
  order?: string[];
  widths?: Record<string, number>;
  frozen?: boolean;
}

export function columnLayoutKey({ sourceId, path }: DataSourcePath): string | undefined {
  const { providerName, resourceId } = sourceId;
  if (!["localfs", "duckdb", "sqlite"].includes(providerName) || !/^([/]|[A-Za-z]:[\\/]|\\\\)/.test(resourceId)) {
    return undefined;
  }
  const windows = /^[A-Za-z]:|^\\\\/.test(resourceId);
  const identity = providerName === "localfs"
    ? [[resourceId, ...path.filter((part) => part !== ".")].join("/").replace(windows ? /[\\/]+/g : /\/{2,}/g, "/")]
    : [resourceId, ...path];
  return KEY_PREFIX + "columns." + JSON.stringify([providerName, identity]);
}

export function readColumnLayout(key: string | undefined): ColumnLayout {
  if (!key) return {};
  try {
    const saved = JSON.parse(window.localStorage.getItem(key) ?? "null");
    if (saved === null) return {};
    const order = Array.isArray(saved.order) ? saved.order.filter((id: unknown) => typeof id === "string") : undefined;
    const widths = Object.fromEntries(Object.entries(saved.widths ?? {}).filter(
      (entry): entry is [string, number] =>
        typeof entry[1] === "number" && Number.isFinite(entry[1]) && entry[1] >= 40
    ));
    return { order, widths, frozen: saved.frozen === true };
  } catch {
    return {};
  }
}

export function writeColumnLayout(key: string | undefined, change: (layout: ColumnLayout) => ColumnLayout) {
  if (!key) return;
  try {
    window.localStorage.setItem(key, JSON.stringify(change(readColumnLayout(key))));
  } catch {
    // The layout remains usable in this window if storage is unavailable.
  }
}

// --- the sidebar's width (shared by the Data sources and View settings panels) ---

export const SIDEBAR_WIDTH = 336;
export const SIDEBAR_MIN_WIDTH = 280;
export const SIDEBAR_MAX_WIDTH = 640;

export const sidebarWidth = pref(
  "sidebarWidth",
  SIDEBAR_WIDTH,
  (v): v is number => typeof v === "number" && v >= SIDEBAR_MIN_WIDTH && v <= SIDEBAR_MAX_WIDTH
);

// --- the order of the column lists: the table's, or A to Z by name ---

export type ColumnListOrder = "table" | "az";

export const columnListOrder = pref(
  "columnListOrder",
  "table" as ColumnListOrder,
  (v): v is ColumnListOrder => v === "table" || v === "az"
);

// --- how many times the "in the pivot now, so it's hidden" toast has shown ---

/** The toast that says pivoting hid a column shows only the first few times. */
export const PIVOT_HIDE_TOASTS = 3;

export const pivotHideToasts = pref(
  "pivotHideToasts",
  0,
  (v): v is number => typeof v === "number" && v >= 0
);
