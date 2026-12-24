import type { Lesson } from "./curriculum";

interface Attempt {
  remaining: number[];
  selection: number | null;
  checked: boolean;
  completed: boolean;
}

function progressKey(lesson: Lesson) {
  return `learn/v1/${lesson.id}`;
}

export function newAttempt(lesson: Lesson, completed = false): Attempt {
  return { remaining: lesson.questions.map((_, index) => index), selection: null, checked: false, completed };
}

export function readAttempt(lesson: Lesson): Attempt {
  try {
    const saved: Partial<Attempt> | null = JSON.parse(localStorage.getItem(progressKey(lesson)) ?? "null");
    if (saved && Array.isArray(saved.remaining) &&
      saved.remaining.every(index => Number.isInteger(index) && index >= 0 && index < lesson.questions.length) &&
      new Set(saved.remaining).size === saved.remaining.length &&
      typeof saved.completed === "boolean" && typeof saved.checked === "boolean" &&
      (saved.selection === null || (typeof saved.selection === "number" && Number.isInteger(saved.selection) && saved.selection >= 0 && saved.selection < 3)) &&
      (!saved.checked || (saved.remaining.length > 0 && saved.selection !== null)) &&
      (saved.remaining.length > 0 || (saved.completed && saved.selection === null))) {
      return { remaining: saved.remaining, selection: saved.selection, checked: saved.checked, completed: saved.completed };
    }
  } catch {
    // Start a fresh attempt if browser storage is unavailable or the saved entry is invalid.
  }
  return newAttempt(lesson);
}

export function saveAttempt(lesson: Lesson, attempt: Attempt): boolean {
  try {
    localStorage.setItem(progressKey(lesson), JSON.stringify(attempt));
    return true;
  } catch {
    return false;
  }
}
