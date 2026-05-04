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
  Paperclip,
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

      await saveMessage(sessionId!, assistantMsg.id, fullContent);

      const currentSession = useChatStore.getState().sessions.find((s) => s.id === sessionId);
      if (currentSession?.title === "New Chat" && text.length > 0) {
        const title = text.length > 50 ? text.slice(0, 50) + "…" : text;
        await updateSessionTitle(sessionId!, title);
      }
    } catch (err: unknown) {
      if (err instanceof Error && err.name === "AbortError") {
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

  /* ---------------------------------------------------------------- */
  /*  Input box with footer (shared between empty & chat states)       */
  /* ---------------------------------------------------------------- */
  const inputBox = (
    <div className="chat-input-box">
      {/* Textarea area */}
      <div className="flex items-end gap-2 px-3 pt-3 pb-1">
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
      </div>
      {/* Footer: attachment (left) | model picker + send (right) */}
      <div className="flex items-center justify-between px-2 pb-2 pt-1">
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon-sm"
            title="Attach file"
            className="text-muted-foreground hover:text-foreground"
          >
            <Paperclip className="size-4" />
          </Button>
        </div>
        <div className="flex items-center gap-1.5">
          <ModelSelector models={models} />
          {isGenerating ? (
            <Button
              variant="default"
              size="icon-sm"
              onClick={stopGeneration}
              title="Stop generating"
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
            >
              <ArrowUp className="size-3.5" />
            </Button>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex-1 flex flex-col min-w-0 bg-background">
      {/* Top bar */}
      <div className="flex items-center justify-end px-4 py-2 border-b border-border">
        <div className="flex items-center gap-2">
          {activeSession && hasMessages && (
            <span className="text-xs text-muted-foreground">
              {activeMessages.length} message{activeMessages.length !== 1 ? "s" : ""}
            </span>
          )}
          <ThemeToggle />
        </div>
      </div>

      {/* Empty state: greeting + centered input */}
      {!hasMessages && (
        <div className="flex-1 flex flex-col items-center justify-center px-4">
          {/* Greeting */}
          <div className="flex items-center gap-3 mb-8 animate-fade-in">
            <div className="size-12 rounded-2xl bg-primary/10 flex items-center justify-center">
              <Sparkles className="size-6 text-primary" />
            </div>
            <div>
              <h1 className="text-xl font-semibold">What can I help you with?</h1>
            </div>
          </div>

          {/* Centered input */}
          <div className="w-full max-w-3xl animate-fade-in-up">
            {inputBox}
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
          <div className="bg-background animate-slide-up">
            <div className="max-w-4xl mx-auto px-4 py-3">
              {inputBox}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Theme toggle                                                       */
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
