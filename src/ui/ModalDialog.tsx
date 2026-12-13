import type { BiomeId } from '../data/biomes';
import { getPublicAssetUrl, panoramaPath } from '../renderer/AssetLoader';
import { ReactNode, useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';

interface ModalDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  panorama?: BiomeId;
  maxWidthClass?: string;
  children: ReactNode;
  footer?: ReactNode;
}

/**
 * Accessible native <dialog> modal using showModal(), closedby="any" with pointer-bounds
 * light-dismiss fallback, and overscroll containment.
 */
export function ModalDialog({
  open,
  onClose,
  title,
  subtitle,
  panorama,
  maxWidthClass = 'max-w-4xl',
  children,
  footer,
}: ModalDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Light-dismiss fallback for browsers without native closedby support (e.g. Safari)
  useEffect(() => {
    if (!open) return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    if ('closedBy' in HTMLDialogElement.prototype) return;

    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      );
    };
    const onDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) {
        dialog.close();
      }
      pressedOutside = false;
    };

    dialog.addEventListener('pointerdown', onDown);
    dialog.addEventListener('pointerup', onUp);
    return () => {
      dialog.removeEventListener('pointerdown', onDown);
      dialog.removeEventListener('pointerup', onUp);
    };
  }, [open]);

  if (!open) return null;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      style={panorama ? { '--header-scene': `url("${getPublicAssetUrl(panoramaPath(panorama))}")` } as React.CSSProperties : undefined}
      {...({ closedby: 'any' } as Record<string, string>)}
      onClose={() => {
        if (dialogRef.current) dialogRef.current.returnValue = '';
        onClose();
      }}
      className={`m-auto w-[94vw] ${maxWidthClass} modal-box rounded-2xl bg-slate-900/95 text-slate-100 p-0 comic-border overflow-hidden`}
    >
      <div className="modal-header flex items-center justify-between gap-4 px-4 py-3 sm:px-5 sm:py-4 short:py-2 bg-slate-800/90 border-b-2 border-slate-950">
        <div>
          <h1
            id={titleId}
            className="text-lg sm:text-2xl short:text-lg font-black tracking-tight text-amber-300 comic-outline-sm"
          >
            {title}
          </h1>
          {subtitle && (
            <p className="text-xs sm:text-sm text-slate-300 mt-0.5">{subtitle}</p>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar ventana"
          className="p-2.5 shrink-0 rounded-xl bg-slate-700 hover:bg-rose-600 text-white transition-colors comic-border-sm cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>
      <div className="p-4 sm:p-5 short:p-3 overflow-y-auto overscroll-contain modal-body custom-scroll">
        {children}
      </div>
      {footer}
    </dialog>
  );
}

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Accessible native confirmation dialog replacing blocking window.confirm() calls.
 * Autofocuses the safe Cancel action per Modern Web Guidance dialog best practices.
 */
export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirmar',
  cancelLabel = 'Cancelar',
  danger = true,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  if (!open) return null;
  return (
    <ModalDialog open={open} onClose={onCancel} title={title} maxWidthClass="max-w-md">
      <div className="space-y-4">
        <p className="text-sm text-slate-200 leading-relaxed">{message}</p>
        <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
          <button
            type="button"
            autoFocus
            onClick={onCancel}
            className="px-4 py-2 rounded-xl bg-slate-700 hover:bg-slate-600 text-white text-xs font-extrabold cursor-pointer"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`px-4 py-2 rounded-xl text-white text-xs font-black comic-border-sm cursor-pointer ${
              danger ? 'bg-rose-600 hover:bg-rose-500' : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </ModalDialog>
  );
}
