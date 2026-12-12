import { toast } from "sonner";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export interface PendingAction {
  title: string;
  description: string;
  confirmLabel: string;
  destructive?: boolean;
  /** when set, the action cannot be confirmed without a written reason */
  reasonLabel?: string;
  onConfirm: (reason: string) => void;
}

export function ConfirmDialog({ action, onClose }: { action: PendingAction | null; onClose: () => void }) {
  const [reason, setReason] = useState("");
  const [touched, setTouched] = useState(false);
  useEffect(() => {
    setReason("");
    setTouched(false);
  }, [action]);
  const missing = Boolean(action?.reasonLabel) && reason.trim().length < 5;

  return (
    <Dialog open={action !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{action?.title}</DialogTitle>
          <DialogDescription>{action?.description}</DialogDescription>
        </DialogHeader>
        {action?.reasonLabel && (
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium">{action.reasonLabel}</span>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              onBlur={() => setTouched(true)}
              rows={3}
              placeholder="Опишіть причину — її побачить користувач"
              className="w-full rounded-md border border-input bg-card p-3 text-sm outline-hidden focus:border-ring focus:ring-2 focus:ring-ring/25"
            />
            {touched && missing && <span className="mt-1 block text-xs text-destructive">Причина обов'язкова (щонайменше 5 символів)</span>}
          </label>
        )}
        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="outline" onClick={onClose}>Скасувати</Button>
          <Button
            variant={action?.destructive ? "destructive" : "default"}
            onClick={() => {
              if (missing) {
                setTouched(true);
                return;
              }
              try {
                action?.onConfirm(reason.trim());
                onClose();
              } catch (error) {
                toast.error(error instanceof Error ? error.message : "Не вдалося виконати дію");
              }
            }}
          >
            {action?.confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
