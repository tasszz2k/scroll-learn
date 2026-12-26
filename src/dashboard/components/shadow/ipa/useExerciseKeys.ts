import { useEffect, useRef, type RefObject } from 'react';

// Key (lowercase `KeyboardEvent.key`, so ' ' is Space) to action. Named keys
// held with Shift use a 'shift+' prefix ('shift+arrowleft'). A missing or
// undefined entry means the key is not handled in the current state, so the
// browser keeps its normal behaviour for it.
export type KeyMap = Record<string, (() => void) | undefined>;

function isEditable(el: EventTarget | null): boolean {
  return el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
}

// Shortcuts for the IPA exercises, shared so every exercise uses the same keys:
// Up listen again, Down slow, Left and Right pick the left or right choice
// (1 and 2 too; after a drill answer they replay that word), Enter check or next, Space listen before an answer and next
// after it. Arrows and Enter never type a letter, so Type it uses the same ones.
// The map is read on each key press, so it can change with state without
// re-binding.
//
// `scope` is the exercise root. While a modal dialog is open, only exercises
// inside it react. Without this, the drill on the page behind the Phoneme Lab
// would answer the same key press as the drill inside the lab.
export function useExerciseKeys(scope: RefObject<HTMLElement | null>, map: KeyMap, enabled = true) {
  const mapRef = useRef<KeyMap>({});
  useEffect(() => {
    mapRef.current = enabled ? map : {};
  });

  useEffect(() => {
    function owns(): boolean {
      const modal = document.querySelector('[role="dialog"][aria-modal="true"]');
      return !modal || (scope.current != null && modal.contains(scope.current));
    }
    function lookup(key: string) {
      const map = mapRef.current;
      return Object.prototype.hasOwnProperty.call(map, key) ? map[key] : undefined;
    }
    function onKeyDown(ev: KeyboardEvent) {
      if (ev.repeat || ev.ctrlKey || ev.metaKey || ev.altKey || ev.isComposing) return;
      if (isEditable(ev.target) || !owns()) return;
      const id = (ev.shiftKey && ev.key.length > 1 ? 'shift+' : '') + ev.key.toLowerCase();
      const fn = lookup(id);
      if (!fn) return;
      // preventDefault also stops a focused button from firing a second click
      // on Enter.
      ev.preventDefault();
      fn();
    }
    // A focused button clicks on Space keyup, so cancel that one too.
    function onKeyUp(ev: KeyboardEvent) {
      if (ev.key === ' ' && ev.target instanceof HTMLButtonElement && lookup(' ') && owns()) {
        ev.preventDefault();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [scope]);
}
