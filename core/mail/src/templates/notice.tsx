import { Text } from "@react-email/components";
import { ActionButton, Layout, LinkFallback, styles, type TemplateContext } from "./layout.tsx";

export interface NoticeProps {
  /** Already translated from the module's catalog into the recipient's language. */
  readonly subject: string;
  readonly body: string;
  readonly action?: { readonly label: string; readonly url: string } | undefined;
}

/** A module's own email: its words in the platform's frame and the organization's colours. */
export function NoticeEmail({
  context,
  subject,
  body,
  action,
}: NoticeProps & { context: TemplateContext }) {
  return (
    <Layout context={context} preview={subject}>
      <Text style={styles.title}>{subject}</Text>
      {body.split(/\n{2,}/).map((paragraph) => (
        <Text key={paragraph} style={styles.text}>
          {paragraph}
        </Text>
      ))}
      {action ? (
        <>
          <ActionButton href={action.url} brand={context.brand}>
            {action.label}
          </ActionButton>
          <LinkFallback href={action.url} context={context} />
        </>
      ) : null}
    </Layout>
  );
}
