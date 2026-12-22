"use client";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { linkCitations } from "@/lib/ai/citations";

/**
 * Markdown for AI text. Source ids such as [S3] show as small numbers; with `onCite`, tapping
 * one opens that source.
 */
export function Markdown({ children, onCite }: { children: string; onCite?: (id: string) => void }) {
  return (
    <div className="prose-chat">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ href, children }) => {
            if (href?.startsWith("#source-")) {
              const id = href.slice("#source-".length);
              return (
                <button
                  type="button"
                  onClick={() => onCite?.(id)}
                  disabled={!onCite}
                  aria-label={`Source ${id.slice(1)}`}
                  className="source-chip"
                >
                  {children}
                </button>
              );
            }
            return (
              <a href={href} target="_blank" rel="noopener noreferrer">
                {children}
              </a>
            );
          },
        }}
      >
        {linkCitations(children)}
      </ReactMarkdown>
    </div>
  );
}
