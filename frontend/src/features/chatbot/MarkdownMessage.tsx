import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { CitationItem } from '@/services/chat-api';

type Props = {
  content: string;
  citations: CitationItem[];
  onSelectCitation: (citation: CitationItem) => void;
};

function injectCitationLinks(markdown: string, citations: CitationItem[]): string {
  const validIds = new Set(citations.map((c) => c.sourceId.toUpperCase()));
  return markdown.replace(/\[(S\d+)\]/gi, (full, rawId: string) => {
    const id = rawId.toUpperCase();
    if (!validIds.has(id)) return full;
    return `[${id}](#cite-${id})`;
  });
}

export function MarkdownMessage({ content, citations, onSelectCitation }: Props) {
  const citationMap = new Map(citations.map((c) => [c.sourceId.toUpperCase(), c]));
  const processed = injectCitationLinks(content, citations);

  return (
    <div className="prose prose-sm max-w-none text-slate-800">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          table: ({ children }) => (
            <div className="my-3 overflow-x-auto rounded-lg border border-slate-200">
              <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                {children}
              </table>
            </div>
          ),
          thead: ({ children }) => (
            <thead className="bg-slate-100 font-semibold text-slate-800">{children}</thead>
          ),
          th: ({ children }) => <th className="px-3 py-2">{children}</th>,
          td: ({ children }) => (
            <td className="border-t border-slate-100 px-3 py-2 align-top">{children}</td>
          ),
          ul: ({ children }) => <ul className="my-2 list-disc space-y-1 pl-5">{children}</ul>,
          ol: ({ children }) => <ol className="my-2 list-decimal space-y-1 pl-5">{children}</ol>,
          p: ({ children }) => <p className="my-1.5 leading-relaxed">{children}</p>,
          h2: ({ children }) => (
            <h2 className="mt-3 mb-1 text-base font-semibold text-slate-900">{children}</h2>
          ),
          h3: ({ children }) => (
            <h3 className="mt-2.5 mb-1 text-sm font-semibold text-slate-900">{children}</h3>
          ),
          a: ({ href, children }) => {
            if (href?.startsWith('#cite-')) {
              const id = href.replace('#cite-', '').toUpperCase();
              const citation = citationMap.get(id);
              if (citation) {
                return (
                  <button
                    type="button"
                    onClick={() => onSelectCitation(citation)}
                    className="mx-0.5 inline-flex items-center rounded bg-sky-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-sky-800 hover:bg-sky-200"
                    title={`${citation.documentName} (page ${citation.pageStart ?? '?'})`}
                  >
                    [{id}]
                  </button>
                );
              }
            }
            return (
              <a
                href={href}
                target="_blank"
                rel="noreferrer"
                className="text-sky-700 underline"
              >
                {children}
              </a>
            );
          },
        }}
      >
        {processed}
      </ReactMarkdown>
    </div>
  );
}
