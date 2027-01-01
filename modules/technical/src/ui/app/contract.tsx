import type { DeliverableItemDetailProps } from "@koklo/shell";
import { DeliverableCode, DeliverableNotices, SkeletonList } from "@koklo/ui";
import { useEffect, useState } from "react";
import type { TechnicalContract } from "../../operations/contract.ts";

/**
 * Under an operation's sheet (KO-1309, board FinTechniqueOperation): what the sheet should warn of (a field Data does
 * not hold, named; an operation no feature calls; Data not read), then `Contrat généré`, the oRPC route that
 * `technical.contract` generates from the sheet and Data's fields.
 */
export function OperationContract({ item, t, call }: DeliverableItemDetailProps) {
  const id = item.item.id;
  const [read, setRead] = useState<{
    id: string;
    contract?: TechnicalContract;
    failed?: boolean;
  } | null>(null);

  useEffect(() => {
    let live = true;
    call<TechnicalContract>("contract", { id }).then(
      (contract) => {
        if (live) setRead({ id, contract });
      },
      () => {
        if (live) setRead({ id, failed: true });
      },
    );
    return () => {
      live = false;
    };
  }, [call, id]);

  const title = t("technical.contract.title");
  if (read?.id !== id) return <SkeletonList label={t("technical.contract.loading")} />;
  const contract = read.contract;
  if (!contract) {
    return <DeliverableCode title={title} code={null} missing={t("technical.contract.failed")} />;
  }
  const notices = [
    ...(contract.missing.length > 0
      ? [t("technical.contract.missing", { fields: contract.missing.join(", ") })]
      : []),
    ...(contract.uncalled ? [t("technical.contract.uncalled")] : []),
    ...(contract.data === "empty" ? [t("technical.contract.dataEmpty")] : []),
    ...(contract.data === "unavailable" ? [t("technical.contract.dataUnavailable")] : []),
  ];
  return (
    <>
      <DeliverableNotices label={t("technical.contract.checks")} notices={notices} />
      <DeliverableCode
        title={title}
        code={contract.code}
        missing={t("technical.contract.failed")}
      />
    </>
  );
}
