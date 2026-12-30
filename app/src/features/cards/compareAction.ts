import { createContext } from "react";

export const CompareAction = createContext<((name: string) => void) | null>(null);
