/**
 * Where the client's page "La charte" lives in her "Votre projet" window (KO-703): the Design's group joins the Idea's
 * client view, so its routes start with the module's id.
 */
export const CLIENT_HOME = "/design/charte";

/** Her screens by journey (KO-710, board FinMarieEcrans), and one screen she may open: `/design/ecrans/S-04`. */
export const CLIENT_SCREENS = "/design/ecrans";
export const clientScreenPath = (id: string) => `${CLIENT_SCREENS}/${encodeURIComponent(id)}`;
