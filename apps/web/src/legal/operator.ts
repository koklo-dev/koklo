/**
 * The operator of this Koklo: who runs it, where it is hosted, whom to write to. The privacy notice and the legal
 * notice (`/privacy`, `/legal`) print these facts. Koklo's authors cannot know them, so nothing is invented here:
 * a field left at `null` is shown on the page as a visible placeholder in square brackets, with a banner that says the
 * page is not finished. Whoever runs a Koklo fills them in before opening it to other people (see `docs/legal.md`);
 * the facts belong to that operator, not to the software.
 */
export interface Operator {
  /** Name of the person or company that runs this Koklo. */
  readonly name: string | null;
  /** Legal form, e.g. the kind of company or "individual". */
  readonly legalForm: string | null;
  /** Registration number(s), if the operator has any. */
  readonly registration: string | null;
  /** Postal address of the operator. */
  readonly address: string | null;
  /** Where people write to the operator. */
  readonly contactEmail: string | null;
  /** Who is responsible for the publication, when the law of the operator's country asks for it. */
  readonly publicationDirector: string | null;
  /** Hosting provider's name. */
  readonly hostName: string | null;
  /** Hosting provider's postal address (and phone number, if the law of the operator's country asks for it). */
  readonly hostAddress: string | null;
  /** Where the servers are: country or region of the data. */
  readonly hostRegion: string | null;
  /** The data protection contact: a person, a role or an address. */
  readonly dataProtectionContact: string | null;
  /** The authority people can complain to, in the operator's country. */
  readonly supervisoryAuthority: string | null;
  /** The legal basis of each purpose, in the operator's words. */
  readonly legalBasis: string | null;
  /** How long database backups are kept. */
  readonly backupRetention: string | null;
  /** When the operator last reviewed both pages, written as the operator likes to read it. */
  readonly lastUpdated: string | null;
}

/** Every field the pages print, so a test and the placeholder banner can walk them. */
export const OPERATOR_FIELDS = [
  "name",
  "legalForm",
  "registration",
  "address",
  "contactEmail",
  "publicationDirector",
  "hostName",
  "hostAddress",
  "hostRegion",
  "dataProtectionContact",
  "supervisoryAuthority",
  "legalBasis",
  "backupRetention",
  "lastUpdated",
] as const satisfies readonly (keyof Operator)[];

export type OperatorField = (typeof OPERATOR_FIELDS)[number];

/** To be filled in by the operator of this Koklo. As shipped, nothing is claimed. */
export const operator: Operator = {
  name: null,
  legalForm: null,
  registration: null,
  address: null,
  contactEmail: null,
  publicationDirector: null,
  hostName: null,
  hostAddress: null,
  hostRegion: null,
  dataProtectionContact: null,
  supervisoryAuthority: null,
  legalBasis: null,
  backupRetention: null,
  lastUpdated: null,
};
