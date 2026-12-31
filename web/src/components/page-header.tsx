import type { ReactNode } from "react";

export function PageHeader({ title, description, children }: { title: string; description?: ReactNode; children?: ReactNode }) {
  return (
    <div className="sticky top-0 z-10 -mx-4 -mt-4 -mb-1.5 flex flex-col items-start gap-3 border-border border-b bg-sidebar px-4 py-4 sm:-mx-6 sm:-mt-6 sm:flex-row sm:items-center sm:justify-between sm:px-6">
      <div className="flex min-h-[3.125rem] flex-col justify-center">
        <h1 className="font-bold font-serif text-xl tracking-tight">{title}</h1>
        {description && <p className="mt-0.5 text-muted-foreground text-sm">{description}</p>}
      </div>
      {children && <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:justify-end">{children}</div>}
    </div>
  );
}
