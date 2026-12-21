import type { bindMessages } from "@koklo/kit";
import type { teamMessages } from "../../messages.ts";

export type Messages = ReturnType<typeof bindMessages<typeof teamMessages>>;
