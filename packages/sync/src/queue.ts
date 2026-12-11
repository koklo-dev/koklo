/**
 * File pg-boss de la synchronisation. Politique `stately` avec la clé du projet : au plus une tâche en attente et une
 * en cours par projet. Les écritures d'une rafale tombent sur la même tâche en attente, qui part
 * `SYNC_DEBOUNCE_SECONDS` après la première : c'est le regroupement des commits.
 */
export const SYNC_QUEUE = "project-sync";
export const SYNC_DEBOUNCE_SECONDS = 3;
export type SyncJob = { readonly projectId: string };
