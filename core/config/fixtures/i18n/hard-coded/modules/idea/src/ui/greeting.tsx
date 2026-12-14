import { m } from "./messages.ts";

export function Greeting({ count, name }: { count: number; name: string }) {
  return (
    <section aria-label={m.title()}>
      <p>Bonjour</p>
      <p>
        {m.criteria({ count })} · {name} — 3/4 +
      </p>
      <input placeholder="Votre nom" title={m.title()} className="field wide" />
      {count > 1 ? "plusieurs" : m.one()}
      <span>{`${count} critères`}</span>
    </section>
  );
}
