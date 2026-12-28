import { FunctionalNext } from "../koklo/functional-run.tsx";
import "../koklo/koklo.css";
import type { DemoSpec } from "./shell-demo-functional.ts";

export const demoSpecOf = (value: string | null): DemoSpec =>
  value === "written" || value === "writing" ? value : "empty";

/** Koklo's panel once its proposal is written (board FinCadrageEssentiel): its message and the two ways on. */
function DemoThread() {
  return (
    <div className="ko-koklo-chat">
      <section className="ko-chat-thread" aria-label="Koklo">
        <div className="ko-chat-scroll">
          <div className="ko-chat-column">
            <div className="ko-chat-user">Propose l’essentiel du Fonctionnel</div>
            <div className="ko-chat-text">
              <p>
                C’est fait : 6 groupes, 28 fonctionnalités et 72 critères, tirés de l’idée publiée.
                Tout est à relire. J’ai laissé de côté la liste d’attente, les avis clients et le
                paiement complet en ligne. Je vais plus loin ?
              </p>
            </div>
            <FunctionalNext projectId="portail" runId="demo-run" onNote={() => undefined} />
          </div>
        </div>
      </section>
    </div>
  );
}

/** The `koklo` prop of the demo's shell, on the written Functional spec only. */
export const demoFunctionalKoklo = (open: string | null, spec: string | null) =>
  open === "functional" && spec === "written" ? { koklo: <DemoThread /> } : {};
