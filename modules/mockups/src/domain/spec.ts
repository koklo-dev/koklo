/**
 * The Mockups module's spec kind (KO-801): a screen's mockup, `design/mockups/S-05.yaml`, whose codec is registered in
 * `core/sync` (`mockupCodec`). KO-801 reads it to say whether a screen is drawn; KO-802 owns its format (the html
 * document per support, the check, the revisions written by `mockups.save`).
 */
export const MOCKUP_KIND = "mockups.mockup";
