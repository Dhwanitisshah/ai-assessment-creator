import { EventEmitter } from "events";
import type { Assignment, ProgressEvent } from "@/types";

// Use global to survive Next.js hot reloads in dev
const g = global as typeof global & {
  _assignments: Map<string, Assignment>;
  _emitters: Map<string, EventEmitter>;
};

if (!g._assignments) g._assignments = new Map();
if (!g._emitters) g._emitters = new Map();

export const assignments = g._assignments;
export const emitters = g._emitters;

export function getEmitter(id: string): EventEmitter {
  if (!emitters.has(id)) {
    const ee = new EventEmitter();
    ee.setMaxListeners(50);
    emitters.set(id, ee);
  }
  return emitters.get(id)!;
}

export function emit(id: string, event: ProgressEvent) {
  getEmitter(id).emit("update", event);
}

export function getAssignment(id: string) {
  return assignments.get(id) ?? null;
}

export function setAssignment(a: Assignment) {
  assignments.set(a.id, a);
}

export function updateAssignment(id: string, patch: Partial<Assignment>) {
  const a = assignments.get(id);
  if (a) assignments.set(id, { ...a, ...patch });
}
