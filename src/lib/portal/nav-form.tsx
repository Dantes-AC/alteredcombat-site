"use client";

import { useTransition, type ReactNode } from "react";
import { navRun } from "@/app/account/admin/nav-actions";
import * as adminActions from "@/app/account/admin/actions";
import * as tableActions from "@/app/account/admin/shift-table-actions";

// Used only when the page's script hasn't loaded yet: the form then posts the plain way.
const FALLBACK: Record<string, unknown> = { ...adminActions, ...tableActions };

/** A form that saves, then loads the result page fresh. Buttons are disabled while it saves. */
export function NavForm({ run, className, children }: { run: string; className?: string; children: ReactNode }) {
  const [pending, start] = useTransition();
  return (
    <form
      action={FALLBACK[run] as (fd: FormData) => void}
      className={className}
      aria-busy={pending || undefined}
      onSubmit={(e) => {
        e.preventDefault();
        const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLElement | null;
        const fd = new FormData(e.currentTarget, submitter ?? undefined);
        start(async () => {
          try {
            const url = await navRun(run, fd);
            window.location.assign(url || window.location.href);
          } catch {
            window.location.reload();
          }
        });
      }}
    >
      <fieldset disabled={pending} className="contents">{children}</fieldset>
    </form>
  );
}
