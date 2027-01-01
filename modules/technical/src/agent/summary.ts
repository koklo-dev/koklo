import { trusted } from "@koklo/kit";

/**
 * What Koklo is told when it writes the client's plain-language summary of the technique (KO-1308, the Kit's helper of
 * KO-1307). A `Trusted` instruction (ADR 0011), after the Kit's frame (plain words, 2 to 6 points, the shape of the
 * answer); the stack, the requirements and the environments reach Koklo as data.
 */
export const technicalSummaryInstructions = trusted`The deliverable is the technical stack: how the client's site is built, what it must hold and where it runs.
Tell the client what it means for her: what kind of site it is (a site that works on a telephone and a computer, nothing to install), the address her customers will use, how a change reaches them (a test version where she tries it first, then the real site), and the outside services the site relies on, named by what they do for her (the deposit, the reminder messages) rather than by how they work.
Usually four points, such as "Un site, pas une application", "Son adresse", "Une version de test d’abord", "Les services utilisés" in French, the same ideas in the project's language otherwise; leave a point out when the data says nothing about it, rather than guessing. Never name a programming language, a framework, a database or a secret.`;
