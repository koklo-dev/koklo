import { Text } from "@react-email/components";
import { Layout, styles, type TemplateContext } from "./layout.tsx";

export interface ClientCodeProps {
  readonly organization: string;
  readonly code: string;
  readonly expiresInMinutes: number;
}

/** A client's 6-digit code: no link, she types it where she asked for it. */
export function ClientCodeEmail({
  context,
  organization,
  code,
  expiresInMinutes,
}: ClientCodeProps & { context: TemplateContext }) {
  const { m } = context;
  return (
    <Layout context={context} preview={m["kit.email.clientCode.preview"]({ code })}>
      <Text style={styles.title}>{m["kit.email.clientCode.title"]()}</Text>
      <Text style={styles.text}>{m["kit.email.clientCode.intro"]({ organization })}</Text>
      <Text style={styles.code}>{code}</Text>
      <Text style={styles.small}>
        {m["kit.email.clientCode.note"]({ minutes: expiresInMinutes })}
      </Text>
      <Text style={styles.small}>{m["kit.email.common.ignore"]()}</Text>
    </Layout>
  );
}
