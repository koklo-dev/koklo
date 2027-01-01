import { defineSeed, type SeedArgs } from "@koklo/kit";
import {
  CHOICE_KIND,
  ENVIRONMENT_KIND,
  GROUP_KIND,
  OPERATION_KIND,
  REQUIREMENT_KIND,
  SUMMARY_KIND,
  TECHNICAL_SECTIONS,
} from "./deliverable.ts";
import {
  SALON_API_GROUPS,
  SALON_CHOICES,
  SALON_ENVIRONMENTS,
  SALON_OPEN_SMS,
  SALON_OPERATIONS,
  SALON_REQUIREMENT_GROUPS,
  SALON_REQUIREMENTS,
  SALON_STACK_GROUPS,
  SALON_SUMMARY,
  salonFrozenAt,
  salonOperation,
} from "./demo/salon.ts";

/**
 * The salon's stack, API, requirements and environments, planned for v0.1.0; the SMS still open while it is framed.
 */
async function salon(spec: NonNullable<SeedArgs["spec"]>, smsOpen: boolean): Promise<void> {
  await spec.create(GROUP_KIND, {
    [TECHNICAL_SECTIONS.stack]: SALON_STACK_GROUPS.map((group) => ({ ...group })),
    [TECHNICAL_SECTIONS.api]: SALON_API_GROUPS.map((group) => ({ ...group })),
    [TECHNICAL_SECTIONS.requirements]: SALON_REQUIREMENT_GROUPS.map((group) => ({ ...group })),
  });
  for (const choice of SALON_CHOICES) {
    const written =
      smsOpen && choice.id === SALON_OPEN_SMS.id
        ? { ...SALON_OPEN_SMS, options: [...SALON_OPEN_SMS.options] }
        : { ...choice };
    await spec.create(CHOICE_KIND, written, "0.1.0");
  }
  for (const operation of SALON_OPERATIONS) {
    await spec.create(OPERATION_KIND, salonOperation(operation), "0.1.0");
  }
  for (const requirement of SALON_REQUIREMENTS) {
    await spec.create(REQUIREMENT_KIND, { ...requirement }, "0.1.0");
  }
  for (const environment of SALON_ENVIRONMENTS) {
    await spec.create(
      ENVIRONMENT_KIND,
      { ...environment, secrets: [...environment.secrets] },
      "0.1.0",
    );
  }
}

/**
 * The Technical module's demo data (KO-1308). `technical-salon` is the salon's technique being framed: v0.1.0 in framing,
 * its 8 choices (the SMS still `À trancher` between Brevo and Twilio), 8 operations in 4 zones, 6 requirements and 3
 * environments written by the team, to edit. `technical-fige` reproduces boards FinTechnique, FinTechniqueApi,
 * FinTechniqueOperation and FinTechniqueEnv: the technique frozen for v0.1.0 on
 * 6 Feb. with Koklo's summary for the client (board FinMarieTechnique), then v0.1.0 signed and being built. The default
 * state holds no technique, as a new project's.
 */
export const technicalSeed = defineSeed({
  states: [
    {
      name: "technical-salon",
      summary:
        "The salon's technique being framed: 8 choices (the SMS still to settle), 8 operations, 6 requirements and 3 environments for v0.1.0.",
      async run({ spec }) {
        if (!spec?.version) return;
        await spec.version("0.1.0", "framing");
        await salon(spec, true);
      },
    },
    {
      name: "technical-fige",
      summary:
        "Boards FinTechnique*: the salon's 8 choices, 8 operations, 6 requirements and 3 environments, frozen for v0.1.0 on 6 Feb., v0.1.0 being built.",
      async run({ spec }) {
        if (!spec?.version || !spec.deliverable) return;
        await spec.version("0.1.0", "framing");
        await salon(spec, false);
        await spec.deliverable("0.1.0", "technical", "frozen", salonFrozenAt());
        // Koklo wrote the client's summary once the technique was frozen (board FinMarieTechnique).
        await spec.create(SUMMARY_KIND, {
          lead: SALON_SUMMARY.lead,
          points: SALON_SUMMARY.points.map((point) => ({ ...point })),
          writtenBy: "koklo",
          at: salonFrozenAt(),
        });
        await spec.version("0.1.0", "construction");
      },
    },
  ],
});
