import { forwardRef, type AnchorHTMLAttributes, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { isAbsoluteUrl } from "@/lib/host-routing";

type HostLinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & {
  to: string;
  children?: ReactNode;
};

/**
 * Link que escolhe entre navegação SPA (`Link`) e navegação externa (`<a>`)
 * conforme o destino. Usado para links de login que podem apontar para
 * https://app.livreos.net/auth no site público.
 */
export const HostLink = forwardRef<HTMLAnchorElement, HostLinkProps>(function HostLink(
  { to, children, ...rest },
  ref,
) {
  if (isAbsoluteUrl(to)) {
    return (
      <a ref={ref} href={to} {...rest}>
        {children}
      </a>
    );
  }
  return (
    <Link ref={ref} to={to} {...rest}>
      {children}
    </Link>
  );
});
