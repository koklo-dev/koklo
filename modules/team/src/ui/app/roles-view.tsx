import { Icon } from "@koklo/ui";
import { CAPABILITY_IDS, type RoleInfo } from "../../domain/team.ts";
import { Header } from "./header.tsx";
import type { Messages } from "./labels.ts";
import { FRAME, HEAD_ROW, NOTE, ROW, TABLE, TH, VISUALLY_HIDDEN } from "./styles.ts";

/** Owner, Admin, Developer, Designer, then the client side, as on the board (FinEquipeRoles). */
export function RolesView({ m, roles }: { m: Messages; roles: readonly RoleInfo[] }) {
  return (
    <>
      <Header title={m["team.roles.title"]()} lead={m["team.roles.lead"]()} m={m} invite={false} />
      <div style={FRAME}>
        <table style={{ ...TABLE, fontSize: 14 }} aria-label={m["team.roles.table"]()}>
          <thead>
            <tr style={HEAD_ROW}>
              <th scope="col" style={TH}>
                {m["team.roles.capability"]()}
              </th>
              {roles.map((role) => (
                <th
                  key={role.id}
                  scope="col"
                  style={{
                    padding: "10px 2px",
                    fontSize: 13,
                    fontWeight: 600,
                    inlineSize: 88,
                    textAlign: "center",
                  }}
                >
                  {m[`team.role.${role.id}`]()}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {CAPABILITY_IDS.map((capability) => (
              <tr key={capability} style={ROW}>
                <th
                  scope="row"
                  style={{ textAlign: "start", padding: "8px 16px", fontWeight: 400 }}
                >
                  {m[`team.capability.${capability}`]()}
                </th>
                {roles.map((role) => {
                  const can = role.can.includes(capability);
                  const name = m[`team.role.${role.id}`]();
                  return (
                    <td key={role.id} style={{ textAlign: "center", padding: "8px 2px" }}>
                      <Icon
                        name={can ? "check" : "remove"}
                        size={20}
                        style={{ color: can ? "var(--ko-text)" : "var(--ko-border-strong)" }}
                      />
                      <span style={VISUALLY_HIDDEN}>
                        {can
                          ? m["team.roles.can"]({ role: name })
                          : m["team.roles.cannot"]({ role: name })}
                      </span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p style={NOTE}>{m["team.roles.note"]()}</p>
    </>
  );
}
