import { trusted } from "@koklo/kit";

/**
 * What Koklo is told when it writes the client's plain-language summary of the architecture (KO-1310, the Kit's helper
 * of KO-1307). A `Trusted` instruction (ADR 0011), after the Kit's frame (plain words, 2 to 6 points, the shape of the
 * answer); the components, the decisions and the flows reach Koklo as data.
 */
export const architectureSummaryInstructions = trusted`The deliverable is the architecture: how the client's site is cut into parts, how they talk and why.
Tell the client what it means for her: who uses the site and through which doors (her customers, her team), what happens step by step on the journey that matters most to her (a booking), what runs on its own without anybody (a reminder sent the day before), and where everything lives.
Usually four points, such as "Deux portes, un seul site", "Une réservation, pas à pas", "Le rappel part tout seul", "Tout chez l’agence" in French, the same ideas in the project's language otherwise; leave a point out when the data says nothing about it, rather than guessing. Never name a programming language, a framework, a database, a queue or an interface between programs.`;
