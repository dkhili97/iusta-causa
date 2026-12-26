import { flushSync } from 'react-dom';

/** Déplace visiblement lignes et cartes quand leur ordre change. Sans effet si l'utilisateur réduit les animations. */
export function withMotion(change: () => void): void {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return change();
  const move = document.startViewTransition(() => flushSync(change));
  // Une transition interrompue par la suivante n'est pas une erreur.
  move.ready.catch(() => undefined);
}
