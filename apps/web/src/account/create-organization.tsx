import type { Me } from "@koklo/contract";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { client, orpc } from "../lib/api.ts";
import { browserLocale } from "../lib/i18n.tsx";
import {
  type OrganizationDraft,
  OrganizationStep,
  type OrganizationValues,
} from "./organization-step.tsx";

/**
 * The organization step with its calls (KO-103): the address is checked while she types (`team.checkSlug`), then
 * `team.createOrganization` makes her its Owner and creates its Product space. Once `me.get` reloads she belongs to an
 * organization and the gate opens the desktop; `onCreated` asks it to put the focus there.
 */
export function CreateOrganization({
  me,
  initial,
  onBack,
  onCreated,
}: {
  me: Me;
  initial?: OrganizationDraft | undefined;
  onBack: (draft: OrganizationDraft) => void;
  onCreated: () => void;
}) {
  const queryClient = useQueryClient();
  const create = useMutation({
    ...orpc.team.createOrganization.mutationOptions(),
    onSuccess: () => {
      onCreated();
      return queryClient.invalidateQueries();
    },
  });
  return (
    <OrganizationStep
      person={me.user}
      ownerLocale={me.preferences.locale ?? browserLocale()}
      host={window.location.host}
      initial={initial}
      checkSlug={(slug) => client.team.checkSlug({ slug })}
      onCreate={async (values: OrganizationValues) => {
        await create.mutateAsync(values);
      }}
      onBack={onBack}
    />
  );
}
