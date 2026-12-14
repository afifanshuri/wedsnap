'use client';

import { useEffect, type RefObject } from 'react';

/**
 * Progressive-enhancement light-dismiss fallback for browsers without native
 * <dialog closedby="any"> support (e.g., Safari). Tests pointer coordinates
 * on both pointerdown and pointerup so text-selection drags don't dismiss.
 */
export function useDialogLightDismissFallback(
  dialogRef: RefObject<HTMLDialogElement | null>,
  enabled: boolean
) {
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || !enabled) return;
    if (typeof HTMLDialogElement !== 'undefined' && 'closedBy' in HTMLDialogElement.prototype) {
      return;
    }

    const isOutside = (e: PointerEvent) => {
      const rect = dialog.getBoundingClientRect();
      return (
        e.clientX < rect.left ||
        e.clientX > rect.right ||
        e.clientY < rect.top ||
        e.clientY > rect.bottom
      );
    };

    let pressedOutside = false;
    const onPointerDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) {
        dialog.close();
      }
      pressedOutside = false;
    };

    dialog.addEventListener('pointerdown', onPointerDown);
    dialog.addEventListener('pointerup', onPointerUp);
    return () => {
      dialog.removeEventListener('pointerdown', onPointerDown);
      dialog.removeEventListener('pointerup', onPointerUp);
    };
  }, [dialogRef, enabled]);
}
