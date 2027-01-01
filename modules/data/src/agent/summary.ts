import { trusted } from "@koklo/kit";

/**
 * What Koklo is told when it writes the client's plain-language summary of the data model (KO-1307). A `Trusted`
 * instruction (ADR 0011), after the Kit's frame (plain words, 2 to 6 points, the shape of the answer); the tables, their
 * fields and notes reach Koklo as data.
 */
export const dataSummaryInstructions = trusted`The deliverable is the data model: what the site records about the people who use it.
Tell the client what the site keeps about her customers (which facts, said in her words: their name, their telephone number, their appointments), what it never keeps (a card number, a password: say who handles it instead when the data names it), and, when the notes of the data say so, where it is kept and for how long before it is erased.
Usually four points: "Ce qui est gardé", "Ce qui ne l’est jamais", "Où", "Combien de temps" in French, the same questions in the project's language otherwise; leave a point out when the data says nothing about it, rather than guessing.`;
