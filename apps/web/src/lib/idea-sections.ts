/** The query that tells which Idea pages the client side is given; the project's events refresh it on a publication. */
export const ideaSectionsKey = (projectId: string | undefined) => ["idea-sections", projectId];
