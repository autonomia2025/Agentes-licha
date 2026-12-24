/** Un solo cambio a la vez sobre los seguimientos. */
export const CANDADO = "select pg_advisory_xact_lock(7301)";
