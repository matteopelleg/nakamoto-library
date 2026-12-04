import type { ReactNode } from "react";

export function Page({
  title,
  beforeTitle,
  children,
}: {
  title: string;
  beforeTitle?: ReactNode;
  children: ReactNode;
}) {
  return (
    <main className="page">
      {beforeTitle}
      <h1 className="page-title">{title}</h1>
      <div className="page-sections">{children}</div>
    </main>
  );
}
