import { initialsOf } from "@koklo/shell";
import { Icon } from "@koklo/ui";
import { isLogoDataUrl } from "../lib/logo.ts";
import "./organization-mark.css";

/**
 * An organization's mark (KO-103): its logo when it has one, else its initial; the colour is the organization's own
 * (taken from its logo), or the theme's ink when it has none. Decorative: the name is always written next to it.
 */
export function OrganizationMark({
  name,
  logo,
  logoColor,
  className,
}: {
  name: string;
  logo?: string | null | undefined;
  logoColor?: string | null | undefined;
  className: string;
}) {
  // Whatever is stored, only a small picture kept in the row is ever loaded: never a link to another site.
  const picture = logo && isLogoDataUrl(logo) ? logo : null;
  const initial = initialsOf(name).slice(0, 1);
  return (
    <span
      className={`org-mark ${className}`}
      style={logoColor ? { background: logoColor } : undefined}
      aria-hidden="true"
    >
      {picture ? (
        <img src={picture} alt="" />
      ) : initial ? (
        initial
      ) : (
        <Icon name="apartment" size={24} />
      )}
    </span>
  );
}
