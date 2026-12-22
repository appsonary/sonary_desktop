/**
 * Atalhos globais de teclado (§5.13, porta exata). Ignorados com foco em input/textarea/contentEditable
 * e [Web] com ctrl/meta/alt (não rouba atalhos do navegador).
 */
import type { WebPlayerEngine } from './webPlayerEngine';
import type { PlayerOrchestrator } from './orchestrator';

export interface KeyboardDeps {
  engine: WebPlayerEngine;
  orchestrator: PlayerOrchestrator;
  focusSearch?: () => void;
  closeDrawer?: () => boolean;
  target?: Window | Document;
}

export function isEditableTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || typeof el !== 'object') return false;
  const tag = (el.tagName || '').toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
  return Boolean(el.isContentEditable || el.getAttribute?.('contenteditable') === 'true');
}

export function handleShortcut(ev: KeyboardEvent, deps: KeyboardDeps): boolean {
  if (ev.defaultPrevented) return false;
  if (ev.ctrlKey || ev.metaKey || ev.altKey) return false;
  if (isEditableTarget(ev.target)) return false;
  const { engine, orchestrator } = deps;
  switch (ev.key) {
    case ' ':
    case 'Spacebar':
    case 'k':
    case 'K':
      ev.preventDefault();
      void engine.togglePlayback();
      return true;
    case 'ArrowRight':
    case 'l':
    case 'L':
      void engine.seekRelative(5);
      return true;
    case 'ArrowLeft':
    case 'j':
    case 'J':
      void engine.seekRelative(-5);
      return true;
    case 'm':
    case 'M':
      engine.toggleMute();
      return true;
    case 'n':
    case 'N':
      void orchestrator.skipNext();
      return true;
    case 'p':
    case 'P':
      void orchestrator.skipPrevious();
      return true;
    case 'Escape':
      return deps.closeDrawer?.() ?? false;
    case '/':
      if (deps.focusSearch) {
        ev.preventDefault();
        deps.focusSearch();
        return true;
      }
      return false;
    default:
      return false;
  }
}

export function installKeyboardShortcuts(deps: KeyboardDeps): () => void {
  const target = deps.target ?? (typeof window !== 'undefined' ? window : undefined);
  if (!target) return () => {};
  const listener = (ev: Event) => {
    handleShortcut(ev as KeyboardEvent, deps);
  };
  target.addEventListener('keydown', listener);
  return () => target.removeEventListener('keydown', listener);
}
