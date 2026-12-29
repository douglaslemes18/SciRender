import { useEffect, useRef } from 'react';

/**
 * Shared modal accessibility hook:
 * - Closes on Escape (unless blocked by `disabled`)
 * - Restores focus to the element that opened the modal upon close
 * - Moves initial focus inside the dialog if no descendant is already focused
 */
export function useModalA11y(open: boolean, onClose: () => void, disabled = false) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;

  useEffect(() => {
    if (!open) return;
    openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const timer = requestAnimationFrame(() => {
      const dlg = dialogRef.current;
      if (!dlg) return;
      if (!dlg.contains(document.activeElement)) {
        const firstFocusable = dlg.querySelector<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        (firstFocusable ?? dlg).focus({ preventScroll: true });
      }
    });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !disabledRef.current) {
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current();
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      cancelAnimationFrame(timer);
      window.removeEventListener('keydown', onKeyDown, true);
      const opener = openerRef.current;
      if (opener && opener.isConnected) {
        opener.focus({ preventScroll: true });
      }
    };
  }, [open]);

  return dialogRef;
}
