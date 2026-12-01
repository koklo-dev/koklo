"use client";

import type { StackSummary } from "@koklo/contract";
import Link from "next/link";
import { specPath } from "../lib/shell-routes.ts";
import { INTEGRATION_CHOSEN, INTEGRATION_OPEN } from "../lib/technical-labels.ts";
import { withTechnicalUrl } from "../lib/technical-tab.ts";

const LINK =
  "rounded-sm text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** Sous l'usage d'une intégration : le produit retenu dans la stack, ou le choix qui reste à y trancher (TK-115i). */
export function IntegrationChoice({
  projectId,
  choice,
}: {
  projectId: string;
  choice: StackSummary;
}) {
  const href = `${specPath(projectId, "technical")}${withTechnicalUrl("", { tab: "stack", sel: choice.specId })}`;
  if (choice.status === "open" || !choice.choice) {
    return (
      <Link href={href} className={LINK}>
        {INTEGRATION_OPEN}
      </Link>
    );
  }
  return (
    <>
      {INTEGRATION_CHOSEN}{" "}
      <Link href={href} className={LINK}>
        {choice.choice}
      </Link>
    </>
  );
}
