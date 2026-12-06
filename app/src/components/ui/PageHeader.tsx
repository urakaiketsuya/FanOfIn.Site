import type { ReactNode } from "react";

export default function PageHeader({ title, description, eyebrow, actions, spacing = "page" }: { title: ReactNode; description?: ReactNode; eyebrow?: ReactNode; actions?: ReactNode; spacing?: "page" | "contained" }) {
  return (
    <header data-component="PageHeader" className={spacing === "page" ? "mb-7 border-b border-ctp-surface1 pb-4 sm:pb-5" : undefined}>
      {eyebrow && <div className="mb-2 text-sm text-ctp-blue">{eyebrow}</div>}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 max-w-2xl">
          <h1 className="break-words text-3xl font-bold leading-tight tracking-tight text-ctp-text sm:text-4xl">{title}</h1>
        </div>
        {actions && <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2 [&>a]:inline-flex [&>a]:min-h-control [&>a]:min-w-control [&>a]:items-center [&>a]:break-words">{actions}</div>}
      </div>
      {description && <div className="mt-2 max-w-2xl text-sm leading-6 text-ctp-subtext1">{description}</div>}
    </header>
  );
}
