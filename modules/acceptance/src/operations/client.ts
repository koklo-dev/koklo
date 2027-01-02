import type { OperationContext } from "@koklo/kit";

/** The client's first name, for the agency that may read the project's people; null otherwise. */
export async function clientOf(ctx: OperationContext, projectId: string): Promise<string | null> {
  try {
    const { clients } = await ctx.call<{ clients: { name: string; role: string | null }[] }>(
      "projects.people",
      { projectId },
    );
    const client = clients.find((person) => person.role !== "business") ?? clients[0];
    return client?.name.trim().split(/\s+/)[0] || null;
  } catch {
    return null;
  }
}
