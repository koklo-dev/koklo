/**
 * The Mockups module's spec kinds (KO-801, KO-802), whose codecs are registered in `core/sync`: a screen's mockup,
 * `design/mockups/S-05.yaml` (`mockupCodec`), and the document of each support drawn beside it,
 * `design/mockups/S-05/phone.html` (`mockupDocumentCodec`). `mockups.save` writes them together; `mockups.screens`
 * says whether a screen is drawn; `mockups.mockup` reads a revision with its documents.
 */
export const MOCKUP_KIND = "mockups.mockup";
export const DOCUMENT_KIND = "mockups.document";

/** A document's key: `S-05/phone`, as the codec keys it. */
export const documentKeyOf = (screen: string, support: string): string => `${screen}/${support}`;
