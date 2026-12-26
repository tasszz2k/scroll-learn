import { useState, type ReactNode } from 'react';
import { ConfirmDialog, PromptDialog, type ConfirmDialogProps, type PromptDialogProps } from './Dialogs';

// ----- useDialogs -----
//
// Imperative async API that converts dialog interactions into Promises so
// callers can `await dialog.prompt(...)` instead of carrying state around
// every callsite. Returns a `render` JSX node the caller drops anywhere
// inside its tree.

interface PromptRequest extends Omit<PromptDialogProps, 'onSubmit' | 'onCancel'> {
  kind: 'prompt';
  resolve: (value: string | null) => void;
}

interface ConfirmRequest extends Omit<ConfirmDialogProps, 'onConfirm' | 'onCancel'> {
  kind: 'confirm';
  resolve: (value: boolean) => void;
}

type DialogRequest = PromptRequest | ConfirmRequest;

type PromptOpts = Omit<PromptDialogProps, 'onSubmit' | 'onCancel'>;
type ConfirmOpts = Omit<ConfirmDialogProps, 'onConfirm' | 'onCancel'>;

export interface DialogsApi {
  prompt: (opts: PromptOpts) => Promise<string | null>;
  confirm: (opts: ConfirmOpts) => Promise<boolean>;
  render: () => ReactNode;
}

export function useDialogs(): DialogsApi {
  const [pending, setPending] = useState<DialogRequest | null>(null);

  const promptFn = (opts: PromptOpts) =>
    new Promise<string | null>((resolve) => {
      setPending({ kind: 'prompt', ...opts, resolve });
    });

  const confirmFn = (opts: ConfirmOpts) =>
    new Promise<boolean>((resolve) => {
      setPending({ kind: 'confirm', ...opts, resolve });
    });

  function close(value: string | null | boolean) {
    if (!pending) return;
    if (pending.kind === 'prompt') {
      pending.resolve(value as string | null);
    } else {
      pending.resolve(value as boolean);
    }
    setPending(null);
  }

  function render(): ReactNode {
    if (!pending) return null;
    if (pending.kind === 'prompt') {
      return (
        <PromptDialog
          {...pending}
          onSubmit={(v) => close(v)}
          onCancel={() => close(null)}
        />
      );
    }
    return (
      <ConfirmDialog
        {...pending}
        onConfirm={() => close(true)}
        onCancel={() => close(false)}
      />
    );
  }

  return { prompt: promptFn, confirm: confirmFn, render };
}
