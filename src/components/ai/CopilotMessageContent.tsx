import type { ComponentProps } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { sanitizeCopilotText } from "@/lib/copilot-presentation";

interface CopilotMessageContentProps {
  content: string;
  /** Mensagem do usuário é texto literal; a do Copiloto aceita markdown simples. */
  fromUser?: boolean;
}

function safeHref(href?: string): string | null {
  if (!href) return null;
  if (href.startsWith("/") || href.startsWith("#")) return href;
  try {
    const url = new URL(href);
    return ["http:", "https:", "mailto:", "tel:"].includes(url.protocol) ? href : null;
  } catch {
    return null;
  }
}

/**
 * Conteúdo de uma mensagem do Copiloto: markdown renderizado (negrito, listas
 * e tabelas), sem HTML cru, sem imagem externa e sem bastidor no texto.
 */
export function CopilotMessageContent({ content, fromUser = false }: CopilotMessageContentProps) {
  if (fromUser) {
    return <p className="whitespace-pre-wrap break-words">{content}</p>;
  }

  return (
    <div className="min-w-0 break-words text-sm leading-relaxed">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          p: ({ children }) => <p className="my-2 first:mt-0 last:mb-0">{children}</p>,
          strong: ({ children }) => <strong className="font-semibold text-foreground">{children}</strong>,
          em: ({ children }) => <em className="italic">{children}</em>,
          a: ({ children, href }) => {
            const safe = safeHref(href);
            if (!safe) return <span>{children}</span>;
            const external = /^https?:/i.test(safe);
            return (
              <a
                href={safe}
                target={external ? "_blank" : undefined}
                rel={external ? "noreferrer" : undefined}
                className="font-medium text-primary underline underline-offset-2"
              >
                {children}
              </a>
            );
          },
          ul: ({ children }) => (
            <ul className="my-2 list-disc space-y-1 pl-5 marker:text-primary/70">{children}</ul>
          ),
          ol: ({ children }) => (
            <ol className="my-2 list-decimal space-y-1 pl-5 marker:font-semibold marker:text-primary">
              {children}
            </ol>
          ),
          li: ({ children }) => <li className="pl-0.5 [&>p]:my-0">{children}</li>,
          h1: ({ children }) => <h3 className="mb-2 mt-3 text-sm font-bold first:mt-0">{children}</h3>,
          h2: ({ children }) => <h3 className="mb-2 mt-3 text-sm font-bold first:mt-0">{children}</h3>,
          h3: ({ children }) => <h4 className="mb-1.5 mt-3 text-sm font-semibold first:mt-0">{children}</h4>,
          code: ({ children }) => (
            <code className="rounded bg-muted px-1 py-0.5 font-mono text-[12px]">{children}</code>
          ),
          pre: ({ children }) => (
            <pre className="my-2 max-w-full overflow-x-auto rounded-lg border border-border bg-muted/60 p-3 text-[12px]">
              {children}
            </pre>
          ),
          blockquote: ({ children }) => (
            <blockquote className="my-2 rounded-r-lg border-l-4 border-primary/40 bg-muted/40 py-1.5 pl-3 text-muted-foreground">
              {children}
            </blockquote>
          ),
          hr: () => <hr className="my-3 border-border" />,
          table: (props: ComponentProps<"table">) => (
            <div className="my-3 max-w-full overflow-x-auto rounded-lg border border-border">
              <table className="w-full min-w-[340px] border-collapse text-left text-[13px]" {...props} />
            </div>
          ),
          th: (props: ComponentProps<"th">) => (
            <th
              className="border-b border-border bg-muted/60 px-2.5 py-2 text-xs font-semibold text-muted-foreground"
              {...props}
            />
          ),
          td: (props: ComponentProps<"td">) => (
            <td className="border-b border-border/60 px-2.5 py-2 align-top last:border-b-0" {...props} />
          ),
          img: ({ alt }) => <span>{alt || "Imagem"}</span>,
        }}
      >
        {sanitizeCopilotText(content)}
      </ReactMarkdown>
    </div>
  );
}
