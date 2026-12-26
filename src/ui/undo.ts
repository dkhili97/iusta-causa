import { createContext, useContext } from 'react';
import type { Draft } from '../app/questions.ts';

/** Propose d'annuler une suppression : `restore` s'applique à la version actuelle du dossier. */
export type Undo = (message: string, caseId: string, restore: (d: Draft) => Draft) => void;
export const UndoContext = createContext<Undo>(() => undefined);
export const useUndo = (): Undo => useContext(UndoContext);
