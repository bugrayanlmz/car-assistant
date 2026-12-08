import { FileText } from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

const markdownComponents = {
  // Wide tables scroll inside the message instead of stretching the page.
  table: ({ node, ...props }) => (
    <div className="table-wrap"><table {...props} /></div>
  ),
  a: ({ node, ...props }) => <a {...props} target="_blank" rel="noreferrer" />,
};

// "BMW_M3_2025.pdf" -> "BMW M3 2025"
function manualName(file) {
  return file.replace(/\.pdf$/i, "").replace(/_/g, " ");
}

// The retriever often returns several chunks from the same page, so merge
// them into one entry per manual with its unique, sorted pages.
function groupSources(sources) {
  const byFile = new Map();
  for (const { file, page } of sources) {
    if (!byFile.has(file)) byFile.set(file, new Set());
    byFile.get(file).add(page);
  }
  return [...byFile].map(([file, pages]) => ({
    file,
    pages: [...pages].sort((a, b) =>
      typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b))
    ),
  }));
}

function Sources({ sources }) {
  const groups = groupSources(sources);
  return (
    <div className="sources">
      <span className="sources-label">Sources</span>
      {groups.map(({ file, pages }) => (
        <span key={file} className="source-chip" title={file}>
          <FileText size={12} />
          {manualName(file)}
          <span className="source-pages">
            {pages.length > 1 ? "pp." : "p."} {pages.join(", ")}
          </span>
        </span>
      ))}
    </div>
  );
}

export default function Message({ msg }) {
  const isUser = msg.role === "user";

  return (
    <div className={`message ${isUser ? "user" : "ai"}`}>
      <div className="message-meta">
        <span>{isUser ? "You" : "AutoHelper"}</span><span>·</span><span>{msg.time}</span>
      </div>

      {isUser ? (
        <div className="bubble user-bubble">{msg.content}</div>
      ) : (
        <div className="bubble ai-bubble">
          <div className="markdown">
            <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
              {msg.content}
            </ReactMarkdown>
          </div>
          {msg.sources?.length > 0 && <Sources sources={msg.sources} />}
        </div>
      )}
    </div>
  );
}
