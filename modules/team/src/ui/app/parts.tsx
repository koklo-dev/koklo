import { avatarToneOf, initialsOf } from "@koklo/shell";
import { Button, ErrorState, SkeletonList } from "@koklo/ui";
import type { Messages } from "./labels.ts";
import { AVATAR } from "./styles.ts";

/** A person's face: their initials on the colour their name always gets. */
export function Avatar({ name }: { name: string }) {
  return (
    <span
      aria-hidden="true"
      style={{
        flex: "0 0 auto",
        inlineSize: 36,
        blockSize: 36,
        borderRadius: 18,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontWeight: 600,
        fontSize: 13,
        ...AVATAR[avatarToneOf(name)],
      }}
    >
      {initialsOf(name)}
    </span>
  );
}

/** The list is loading: ghost rows where the people will be. */
export function Loading({ m, roles = false }: { m: Messages; roles?: boolean }) {
  return (
    <SkeletonList label={roles ? m["team.loading.roles"]() : m["team.loading.team"]()} rows={3} />
  );
}

/** The platform did not answer: what happened and a way to try again, never a raw error. */
export function Failed({ m, retry }: { m: Messages; retry(): void }) {
  return (
    <ErrorState
      title={m["team.error.title"]()}
      description={m["team.error.body"]()}
      action={
        <Button variant="secondary" onClick={retry}>
          {m["team.error.retry"]()}
        </Button>
      }
    />
  );
}
