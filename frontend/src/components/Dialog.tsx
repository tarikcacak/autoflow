import * as D from "@radix-ui/react-dialog";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "./Icon";

export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  wide,
  onOpenFocus,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: ReactNode;
  wide?: boolean;
  onOpenFocus?: () => void;
}) {
  const { t } = useTranslation();
  const focusOnOpen = (event: Event) => {
    if (!onOpenFocus) return;
    event.preventDefault();
    onOpenFocus();
  };
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className="overlay" />
        <D.Content
          className="dialog"
          style={wide ? { width: "min(720px, calc(100vw - 24px))" } : undefined}
          {...(description ? {} : { "aria-describedby": undefined })}
          onOpenAutoFocus={focusOnOpen}
        >
          <div className="flex items-start gap-3 mb-5">
            <div className="flex-1">
              <D.Title className="text-lg font-semibold text-strong">{title}</D.Title>
              {description ? (
                <D.Description className="text-muted mt-1">{description}</D.Description>
              ) : (
                <D.Description className="sr-only">{title}</D.Description>
              )}
            </div>
            <D.Close className="btn ghost small" aria-label={t("common.close")}>
              <Icon name="x" />
            </D.Close>
          </div>
          {children}
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
