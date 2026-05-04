"use client";

import { useState, useRef, useEffect, useCallback } from "react";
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
  Sun,
  Moon,
} from "lucide-react";
import { useThemeStore } from "@/stores/theme";

export function ChatArea() {
  const {
    sessions,
    activeSessionId,
    activeMessages,
    selectedModel,
    isGenerating,
    createSession,
    addMessage,
    updateMessageLocal,
    saveMessage,
    updateSessionTitle,
    setIsGenerating,
    setSelectedModel,
    fetchSessions,
  } = useChatStore();

  const { models, fetch: fetchModels } = useModelsStore();
  const { keys, fetch: fetchKeys } = useKeysStore();

  const activeSession = sessions.find((s) => s.id === activeSessionId);

  const [input, setInput] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Fetch models, keys, and sessions on mount
  useEffect(() => {
    fetchModels();
    fetchKeys();
    fetchSessions();
  }, [fetchModels, fetchKeys, fetchSessions]);

  // Auto-select first model if none selected or selected model not in list
  useEffect(() => {
    if (models.length > 0) {
      if (!selectedModel || !models.some((m) => m.id === selectedModel)) {
        setSelectedModel(models[0].id);
      }
    }
  }, [selectedModel, models, setSelectedModel]);

  // Auto-scroll to bottom
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [activeMessages]);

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
      sessionId = await createSession();
    }

    // Add user message
    await addMessage(sessionId, { role: "user", content: text });
    setInput("");

    // Add placeholder assistant message
    const assistantMsg = await addMessage(sessionId, { role: "assistant", content: "" });

    setIsGenerating(true);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      // Build messages for API (exclude the empty assistant placeholder)
      const currentMessages = useChatStore.getState().activeMessages;
      const apiMessages = currentMessages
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
        updateMessageLocal(assistantMsg.id, `⚠️ ${errMsg}`);
        await saveMessage(sessionId!, assistantMsg.id, `⚠️ ${errMsg}`);
        setIsGenerating(false);
        return;
      }

      // Stream SSE
      const reader = res.body?.getReader();
      if (!reader) {
        updateMessageLocal(assistantMsg.id, "⚠️ No response body");
        await saveMessage(sessionId!, assistantMsg.id, "⚠️ No response body");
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
              updateMessageLocal(assistantMsg.id, fullContent);
            }
          } catch {
            // skip malformed chunks
          }
        }
      }

      // Save final content to server
      await saveMessage(sessionId!, assistantMsg.id, fullContent);

      // Auto-generate title from first user message
      const currentSession = useChatStore.getState().sessions.find((s) => s.id === sessionId);
      if (currentSession?.title === "New Chat" && text.length > 0) {
        const title = text.length > 50 ? text.slice(0, 50) + "…" : text;
        await updateSessionTitle(sessionId!, title);
      }
    } catch (err: unknown) {
      if (err instanceof Error && err.name === "AbortError") {
        // User cancelled — save what we have
        const currentContent = useChatStore.getState().activeMessages.find((m) => m.id === assistantMsg.id)?.content;
        if (currentContent) {
          await saveMessage(sessionId!, assistantMsg.id, currentContent);
        }
      } else {
        const currentContent = useChatStore.getState().activeMessages.find((m) => m.id === assistantMsg.id)?.content;
        const errContent = (currentContent || "") + "\n\n⚠️ Connection error";
        updateMessageLocal(assistantMsg.id, errContent);
        await saveMessage(sessionId!, assistantMsg.id, errContent);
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
    updateMessageLocal,
    saveMessage,
    updateSessionTitle,
    setIsGenerating,
  ]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  const hasMessages = activeMessages.length > 0;

  return (
    <div className="flex-1 flex flex-col min-w-0 bg-background">
      {/* Top bar with model selector */}
      <div className="flex items-center justify-between px-4 py-2 border-b border-border">
        <ModelSelector models={models} />
        <div className="flex items-center gap-2">
          {activeSession && hasMessages && (
            <span className="text-xs text-muted-foreground">
              {activeMessages.length} message{activeMessages.length !== 1 ? "s" : ""}
            </span>
          )}
          <ThemeToggle />
        </div>
      </div>

      {/* Empty state: centered with input */}
      {!hasMessages && (
        <div className="flex-1 flex flex-col items-center justify-center px-4">
          <div className="flex items-center gap-2 mb-6 animate-fade-in">
            <div className="size-10 rounded-xl bg-primary/10 flex items-center justify-center">
              <Sparkles className="size-5 text-primary" />
            </div>
            <div>
              <h2 className="text-lg font-semibold">Hexos Chat</h2>
              <p className="text-xs text-muted-foreground">Powered by your connected AI providers</p>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-w-lg w-full mb-6 animate-fade-in-up">
            {[
              "Explain quantum computing in simple terms",
              "Write a Python function to sort a list",
              "What are the pros and cons of TypeScript?",
              "Help me debug a React useEffect issue",
            ].map((ex) => (
              <button
                key={ex}
                onClick={() => {
                  setInput(ex);
                  textareaRef.current?.focus();
                }}
                className="chat-empty-card text-left text-xs px-3 py-2.5 text-muted-foreground hover:text-foreground"
              >
                {ex}
              </button>
            ))}
          </div>
          {/* Input centered */}
          <div className="w-full max-w-4xl animate-fade-in-up">
            <div className="chat-input-wrapper relative flex items-end gap-2 px-3 py-2">
              <textarea
                ref={textareaRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Message Hexos..."
                rows={1}
                className="chat-input flex-1 py-1"
                disabled={isGenerating}
              />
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
            </div>
            <p className="text-[10px] text-muted-foreground text-center mt-2">
              Hexos AI Gateway — responses may be inaccurate
            </p>
          </div>
        </div>
      )}

      {/* Chat mode: messages + input at bottom */}
      {hasMessages && (
        <>
          <div className="chat-messages-scroll flex-1 overflow-y-auto">
            <div className="max-w-4xl mx-auto px-4 py-6 space-y-6">
              {activeMessages.map((msg) => (
                <ChatMessage key={msg.id} message={msg} />
              ))}
              <div ref={messagesEndRef} />
            </div>
          </div>

          {/* Input pinned to bottom */}
          <div className="border-t border-border bg-background animate-slide-up">
            <div className="max-w-4xl mx-auto px-4 py-3">
              <div className="chat-input-wrapper relative flex items-end gap-2 px-3 py-2">
                <textarea
                  ref={textareaRef}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder="Message Hexos..."
                  rows={1}
                  className="chat-input flex-1 py-1"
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
        </>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Empty state                                                        */
/* ------------------------------------------------------------------ */

function ThemeToggle() {
  const { theme, toggleTheme } = useThemeStore();
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      onClick={toggleTheme}
      title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
    >
      {theme === "dark" ? (
        <Sun className="size-3.5" />
      ) : (
        <Moon className="size-3.5" />
      )}
    </Button>
  );
}


