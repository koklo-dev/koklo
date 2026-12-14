import type { ReactNode } from "react";

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="dev-ui__section">
      <h3 className="dev-ui__section-title">{title}</h3>
      <div className="dev-ui__stage">{children}</div>
    </section>
  );
}
