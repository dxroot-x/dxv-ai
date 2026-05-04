"use client";

import { useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { ChatMessage as ChatMessageType } from "@/stores/chat";
import { cn } from "@/lib/utils";
import { Copy, Check, User, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { copyText } from "@/lib/utils";

interface Props {
  message: ChatMessageType;
}

function CodeBlockHeader({ language, code }: { language: string; code: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    await copyText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="flex items-center justify-between px-3 py-1.5 bg-muted/80 border-b border-border rounded-t-lg">
      <span className="text-[11px] font-mono text-muted-foreground">
        {language || "code"}
      </span>
      <button
        onClick={handleCopy}
        className="flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground transition-colors"
      >
        {copied ? (
          <>
            <Check className="size-3 text-green-500" />
            <span className="text-green-500">Copied!</span>
          </>
        ) : (
          <>
            <Copy className="size-3" />
            <span>Copy</span>
          </>
        )}
      </button>
    </div>
  );
}

export function ChatMessage({ message }: Props) {
  const [copied, setCopied] = useState(false);
  const isUser = message.role === "user";
  const isAssistant = message.role === "assistant";

  const handleCopy = async () => {
    await copyText(message.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div
      className={cn(
        "group flex gap-3",
        isUser ? "justify-end" : "justify-start"
      )}
    >
      {/* Avatar for assistant */}
      {isAssistant && (
        <div className="size-7 rounded-lg bg-primary/10 flex items-center justify-center shrink-0 mt-0.5">
          <Sparkles className="size-3.5 text-primary" />
        </div>
      )}

      {/* Message bubble */}
      <div
        className={cn(
          "relative max-w-[90%] px-4 py-3 text-[15px] leading-relaxed",
          isUser
            ? "chat-message-user"
            : "chat-message-assistant"
        )}
      >
        {isUser ? (
          <p className="whitespace-pre-wrap break-words">{message.content}</p>
        ) : (
          <div className="prose prose-base dark:prose-invert max-w-none break-words prose-p:my-2.5 prose-pre:my-3 prose-ul:my-2.5 prose-ol:my-2.5 prose-headings:my-3 prose-li:my-1">
            {message.content ? (
              <ReactMarkdown
                remarkPlugins={[remarkGfm]}
                components={{
                  pre({ children }) {
                    // Extract language and code text from children
                    const codeChild = Array.isArray(children) ? children[0] : children;
                    let language = "";
                    let codeText = "";

                    if (codeChild && typeof codeChild === "object" && "props" in codeChild) {
                      const codeProps = codeChild.props as { className?: string; children?: React.ReactNode };
                      const match = codeProps.className?.match(/language-(\w+)/);
                      language = match ? match[1] : "";
                      codeText = typeof codeProps.children === "string" ? codeProps.children : String(codeProps.children ?? "");
                    }

                    return (
                      <div className="chat-code-block rounded-lg border border-border overflow-hidden my-3 not-prose">
                        <CodeBlockHeader language={language} code={codeText.trimEnd()} />
                        <pre className="overflow-x-auto p-3 text-[13px] leading-relaxed">
                          <code className={cn("font-mono", language && `language-${language}`)}>
                            {codeText}
                          </code>
                        </pre>
                      </div>
                    );
                  },
                  code({ className, children, ...props }) {
                    const isInline = !className;
                    if (isInline) {
                      return (
                        <code className="rounded bg-muted px-1.5 py-0.5 text-[13px] font-mono" {...props}>
                          {children}
                        </code>
                      );
                    }
                    return (
                      <code className={cn("text-[13px] font-mono", className)} {...props}>
                        {children}
                      </code>
                    );
                  },
                  a({ children, ...props }) {
                    return (
                      <a className="text-primary hover:underline" target="_blank" rel="noopener noreferrer" {...props}>
                        {children}
                      </a>
                    );
                  },
                  table({ children, ...props }) {
                    return (
                      <div className="overflow-x-auto my-3">
                        <table className="border-collapse border border-border text-sm" {...props}>
                          {children}
                        </table>
                      </div>
                    );
                  },
                  th({ children, ...props }) {
                    return (
                      <th className="border border-border px-3 py-1.5 bg-muted/50 text-left font-medium text-sm" {...props}>
                        {children}
                      </th>
                    );
                  },
                  td({ children, ...props }) {
                    return (
                      <td className="border border-border px-3 py-1.5 text-sm" {...props}>
                        {children}
                      </td>
                    );
                  },
                }}
              >
                {message.content}
              </ReactMarkdown>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                <span className="typing-dot size-1.5 rounded-full bg-current" />
                <span className="typing-dot size-1.5 rounded-full bg-current" />
                <span className="typing-dot size-1.5 rounded-full bg-current" />
              </span>
            )}
          </div>
        )}

        {/* Copy button for assistant messages */}
        {isAssistant && message.content && (
          <div className="absolute -bottom-6 left-0 opacity-0 group-hover:opacity-100 transition-opacity">
            <Button
              variant="ghost"
              size="icon-xs"
              onClick={handleCopy}
              title="Copy message"
            >
              {copied ? (
                <Check className="size-3 text-green-500" />
              ) : (
                <Copy className="size-3" />
              )}
            </Button>
          </div>
        )}
      </div>

      {/* Avatar for user */}
      {isUser && (
        <div className="size-7 rounded-lg bg-muted flex items-center justify-center shrink-0 mt-0.5">
          <User className="size-3.5 text-muted-foreground" />
        </div>
      )}
    </div>
  );
}
