"use client";

import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { useChatStore } from "@/stores/chat";
import { useModelsStore } from "@/stores/models";
import { useKeysStore } from "@/stores/keys";
import { BASE_URL } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { ChatMessage } from "@/components/chat/ChatMessage";
import { ModelSelector } from "@/components/chat/ModelSelector";
import {
  ArrowUp,
  Square,
  Sparkles,
} from "lucide-react";
import { cn } from "@/lib/utils";

export function ChatArea() {
  const {
    sessions,
    activeSessionId,
    selectedModel,
    isGenerating,
    createSession,
    addMessage,
    updateMessage,
    updateSessionTitle,
    setIsGenerating,
  } = useChatStore();

  const { models, fetch: fetchModels } = useModelsStore();
  const { keys, fetch: fetchKeys } = useKeysStore();

  const activeSession = sessions.find((s) => s.id === activeSessionId);
  const messages = useMemo(() => activeSession?.messages ?? [], [activeSession?.messages]);

  const [input, setInput] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Fetch models and keys on mount
  useEffect(() => {
    fetchModels();
    fetchKeys();
  }, [fetchModels, fetchKeys]);

  // Auto-scroll to bottom
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // Auto-resize textarea
  useEffect(() => {
    const ta = textareaRef.current;
    if (ta) {
      ta.style.height = "auto";
      ta.style.height = `${Math.min(ta.scrollHeight, 200)}px`;
    }
  }, [input]);

  const stopGeneration = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsGenerating(false);
  }, [setIsGenerating]);

  const sendMessage = useCallback(async () => {
    const text = input.trim();
    if (!text || isGenerating) return;

    let sessionId = activeSessionId;
    if (!sessionId) {
      sessionId = createSession();
    }

    // Add user message
    addMessage(sessionId, { role: "user", content: text });
    setInput("");

    // Add placeholder assistant message
    addMessage(sessionId, { role: "assistant", content: "" });

    // Get the latest session state after adding messages
    const currentSession = useChatStore.getState().sessions.find((s) => s.id === sessionId);
    const allMessages = currentSession?.messages ?? [];
    // The assistant placeholder is the last message
    const assistantMsg = allMessages[allMessages.length - 1];

    setIsGenerating(true);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      // Build messages for API (exclude the empty assistant placeholder)
      const apiMessages = allMessages
        .filter((m) => m.id !== assistantMsg.id)
        .map((m) => ({ role: m.role, content: m.content }));

      const apiKey = keys[0]?.key;
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (apiKey) {
        headers["Authorization"] = `Bearer ${apiKey}`;
      }

      const res = await fetch(`${BASE_URL}/v1/chat/completions`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          model: selectedModel,
          messages: apiMessages,
          stream: true,
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        const errText = await res.text();
        let errMsg = `Error ${res.status}`;
        try {
          const errJson = JSON.parse(errText);
          errMsg = errJson.error?.message || errMsg;
        } catch {
          errMsg = errText || errMsg;
        }
        updateMessage(sessionId!, assistantMsg.id, `⚠️ ${errMsg}`);
        setIsGenerating(false);
        return;
      }

      // Stream SSE
      const reader = res.body?.getReader();
      if (!reader) {
        updateMessage(sessionId!, assistantMsg.id, "⚠️ No response body");
        setIsGenerating(false);
        return;
      }

      const decoder = new TextDecoder();
      let buffer = "";
      let fullContent = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          const data = line.slice(6).trim();
          if (data === "[DONE]") continue;

          try {
            const parsed = JSON.parse(data);
            const delta = parsed.choices?.[0]?.delta?.content;
            if (delta) {
              fullContent += delta;
              updateMessage(sessionId!, assistantMsg.id, fullContent);
            }
          } catch {
            // skip malformed chunks
          }
        }
      }

      // Auto-generate title from first user message
      if (currentSession?.title === "New Chat" && text.length > 0) {
        const title = text.length > 50 ? text.slice(0, 50) + "…" : text;
        updateSessionTitle(sessionId!, title);
      }
    } catch (err: unknown) {
      if (err instanceof Error && err.name === "AbortError") {
        // User cancelled
      } else {
        const currentContent = useChatStore
          .getState()
          .sessions.find((s) => s.id === sessionId)
          ?.messages.find((m) => m.id === assistantMsg.id)?.content;
        updateMessage(
          sessionId!,
          assistantMsg.id,
          (currentContent || "") + "\n\n⚠️ Connection error"
        );
      }
    } finally {
      abortRef.current = null;
      setIsGenerating(false);
    }
  }, [
    input,
    isGenerating,
    activeSessionId,
    selectedModel,
    keys,
    createSession,
    addMessage,
    updateMessage,
    updateSessionTitle,
    setIsGenerating,
  ]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  return (
    <div className="flex-1 flex flex-col min-w-0 bg-background">
      {/* Top bar with model selector */}
      <div className="flex items-center justify-between px-4 py-2 border-b border-border">
        <ModelSelector models={models} />
        <div className="flex items-center gap-2">
          {activeSession && (
            <span className="text-xs text-muted-foreground">
              {messages.length} message{messages.length !== 1 ? "s" : ""}
            </span>
          )}
        </div>
      </div>

      {/* Messages area */}
      <div className="flex-1 overflow-y-auto">
        {messages.length === 0 ? (
          <EmptyState onExampleClick={(text) => {
            setInput(text);
            textareaRef.current?.focus();
          }} />
        ) : (
          <div className="max-w-3xl mx-auto px-4 py-6 space-y-6">
            {messages.map((msg) => (
              <ChatMessage key={msg.id} message={msg} />
            ))}
            <div ref={messagesEndRef} />
          </div>
        )}
      </div>

      {/* Input area */}
      <div className="border-t border-border bg-background">
        <div className="max-w-3xl mx-auto px-4 py-3">
          <div className="relative flex items-end gap-2 rounded-xl border border-border bg-card/60 px-3 py-2 focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/20 transition-all">
            <textarea
              ref={textareaRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Message Hexos..."
              rows={1}
              className="flex-1 resize-none bg-transparent text-sm outline-none placeholder:text-muted-foreground max-h-[200px] py-1"
              disabled={isGenerating}
            />
            {isGenerating ? (
              <Button
                variant="default"
                size="icon-sm"
                onClick={stopGeneration}
                title="Stop generating"
                className="shrink-0"
              >
                <Square className="size-3.5" />
              </Button>
            ) : (
              <Button
                variant="default"
                size="icon-sm"
                onClick={sendMessage}
                disabled={!input.trim()}
                title="Send message"
                className="shrink-0"
              >
                <ArrowUp className="size-3.5" />
              </Button>
            )}
          </div>
          <p className="text-[10px] text-muted-foreground text-center mt-2">
            Hexos AI Gateway — responses may be inaccurate
          </p>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Empty state                                                        */
/* ------------------------------------------------------------------ */

function EmptyState({ onExampleClick }: { onExampleClick: (text: string) => void }) {
  const examples = [
    "Explain quantum computing in simple terms",
    "Write a Python function to sort a list",
    "What are the pros and cons of TypeScript?",
    "Help me debug a React useEffect issue",
  ];

  return (
    <div className="flex flex-col items-center justify-center h-full px-4">
      <div className="flex items-center gap-2 mb-6">
        <div className="size-10 rounded-xl bg-primary/10 flex items-center justify-center">
          <Sparkles className="size-5 text-primary" />
        </div>
        <div>
          <h2 className="text-lg font-semibold">Hexos Chat</h2>
          <p className="text-xs text-muted-foreground">Powered by your connected AI providers</p>
        </div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-w-lg w-full">
        {examples.map((ex) => (
          <button
            key={ex}
            onClick={() => onExampleClick(ex)}
            className={cn(
              "text-left text-xs px-3 py-2.5 rounded-lg border border-border",
              "hover:bg-accent/50 hover:border-accent transition-colors",
              "text-muted-foreground hover:text-foreground"
            )}
          >
            {ex}
          </button>
        ))}
      </div>
    </div>
  );
}
