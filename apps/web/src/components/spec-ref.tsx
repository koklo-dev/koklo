"use client";

import { EntityChip, type EntityChipProps } from "@koklo/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createContext, type MouseEvent, type ReactNode, useContext } from "react";
import { REF_LINK_CLASS, refHrefOf, splitRefs } from "../lib/spec-ref.ts";

/** Projet dont les identifiants cités mènent à leur écran ; absent (vue client, relecture) : texte et étiquettes. */
const RefProject = createContext<string | null>(null);

export function RefLinks({ projectId, children }: { projectId: string; children: ReactNode }) {
  return <RefProject.Provider value={projectId}>{children}</RefProject.Provider>;
}

/** Projet des liens ouverts, `null` quand ils sont fermés. */
export const useRefProject = (): string | null => useContext(RefProject);

/** Texte de la spec : chaque identifiant cité (« ADR-003 », « C-api ») devient un lien quand les liens sont ouverts. */
export function RefText({ text }: { text: string }) {
  const projectId = useContext(RefProject);
  if (!projectId) return text;
  return splitRefs(text).map((part) => {
    const href = part.ref ? refHrefOf(projectId, part.text) : null;
    return href ? (
      <Link key={part.at} href={href} className={REF_LINK_CLASS}>
        {part.text}
      </Link>
    ) : (
      part.text
    );
  });
}

export const isPlainClick = (event: MouseEvent): boolean =>
  event.button === 0 && !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey);

function LinkedChip({ href, ...props }: EntityChipProps & { href: string }) {
  const router = useRouter();
  return (
    <EntityChip
      {...props}
      href={href}
      onClick={(event) => {
        if (!isPlainClick(event)) return;
        event.preventDefault();
        router.push(href);
      }}
    />
  );
}

/** `EntityChip` qui mène à l'élément quand les liens sont ouverts et qu'il a un écran. */
export function SpecChip(props: Omit<EntityChipProps, "href" | "onClick">) {
  const projectId = useContext(RefProject);
  const href = projectId ? refHrefOf(projectId, props.id, props.kind) : null;
  return href ? <LinkedChip {...props} href={href} /> : <EntityChip {...props} />;
}
