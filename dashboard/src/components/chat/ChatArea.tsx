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
  Sun,
  Moon,
  Paperclip,
} from "lucide-react";
import { useThemeStore } from "@/stores/theme";

/* ------------------------------------------------------------------ */
/*  Greeting by time of day, random language                           */
/* ------------------------------------------------------------------ */

const GREETINGS: Record<string, { morning: string; afternoon: string; evening: string; night: string }> = {
  en: { morning: "Good morning", afternoon: "Good afternoon", evening: "Good evening", night: "Good night" },
  id: { morning: "Selamat pagi", afternoon: "Selamat siang", evening: "Selamat sore", night: "Selamat malam" },
  ja: { morning: "おはようございます", afternoon: "こんにちは", evening: "こんばんは", night: "おやすみなさい" },
  ko: { morning: "좋은 아침이에요", afternoon: "안녕하세요", evening: "좋은 저녁이에요", night: "안녕히 주무세요" },
  zh: { morning: "早上好", afternoon: "下午好", evening: "晚上好", night: "晚安" },
  es: { morning: "Buenos días", afternoon: "Buenas tardes", evening: "Buenas tardes", night: "Buenas noches" },
  fr: { morning: "Bonjour", afternoon: "Bon après-midi", evening: "Bonsoir", night: "Bonne nuit" },
  de: { morning: "Guten Morgen", afternoon: "Guten Tag", evening: "Guten Abend", night: "Gute Nacht" },
  pt: { morning: "Bom dia", afternoon: "Boa tarde", evening: "Boa noite", night: "Boa noite" },
  it: { morning: "Buongiorno", afternoon: "Buon pomeriggio", evening: "Buonasera", night: "Buonanotte" },
  ru: { morning: "Доброе утро", afternoon: "Добрый день", evening: "Добрый вечер", night: "Спокойной ночи" },
  ar: { morning: "صباح الخير", afternoon: "مساء الخير", evening: "مساء الخير", night: "تصبح على خير" },
  hi: { morning: "सुप्रभात", afternoon: "नमस्ते", evening: "शुभ संध्या", night: "शुभ रात्रि" },
  tr: { morning: "Günaydın", afternoon: "İyi günler", evening: "İyi akşamlar", night: "İyi geceler" },
  th: { morning: "สวัสดีตอนเช้า", afternoon: "สวัสดีตอนบ่าย", evening: "สวัสดีตอนเย็น", night: "ราตรีสวัสดิ์" },
  vi: { morning: "Chào buổi sáng", afternoon: "Chào buổi chiều", evening: "Chào buổi tối", night: "Chúc ngủ ngon" },
  nl: { morning: "Goedemorgen", afternoon: "Goedemiddag", evening: "Goedenavond", night: "Goedenacht" },
  sv: { morning: "God morgon", afternoon: "God eftermiddag", evening: "God kväll", night: "God natt" },
};

function getGreeting(): string {
  const hour = new Date().getHours();
  const period = hour >= 5 && hour < 12 ? "morning" : hour >= 12 && hour < 17 ? "afternoon" : hour >= 17 && hour < 21 ? "evening" : "night";
  const langs = Object.keys(GREETINGS);
  const lang = langs[Math.floor(Math.random() * langs.length)];
  return GREETINGS[lang][period];
}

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
  const [greeting] = useState(() => getGreeting());
  const [streamingContent, setStreamingContent] = useState<string | null>(null);
  const [streamingMsgId, setStreamingMsgId] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const fullContentRef = useRef("");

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
  }, [activeMessages, streamingContent]);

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

    // Add user message (fire-and-forget persist)
    await addMessage(sessionId, { role: "user", content: text });
    setInput("");

    // Build API messages from current state + the user message we just added
    const prevMessages = useChatStore.getState().activeMessages;
    const apiMessages = prevMessages.map((m) => ({ role: m.role, content: m.content }));

    // Add placeholder assistant message (fire-and-forget persist)
    const assistantMsg = await addMessage(sessionId, { role: "assistant", content: "" });

    // Start streaming state with local useState (bypasses Zustand batching)
    setStreamingMsgId(assistantMsg.id);
    setStreamingContent("");
    setIsGenerating(true);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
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
        setStreamingContent(`⚠️ ${errMsg}`);
        updateMessageLocal(assistantMsg.id, `⚠️ ${errMsg}`);
        saveMessage(sessionId!, assistantMsg.id, `⚠️ ${errMsg}`).catch(() => {});
        setStreamingContent(null);
        setStreamingMsgId(null);
        setIsGenerating(false);
        return;
      }

      const reader = res.body?.getReader();
      if (!reader) {
        updateMessageLocal(assistantMsg.id, "⚠️ No response body");
        saveMessage(sessionId!, assistantMsg.id, "⚠️ No response body").catch(() => {});
        setStreamingContent(null);
        setStreamingMsgId(null);
        setIsGenerating(false);
        return;
      }

      const decoder = new TextDecoder();
      let buffer = "";
      let fullContent = "";
      fullContentRef.current = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        let chunkDelta = "";
        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          const data = line.slice(6).trim();
          if (data === "[DONE]") continue;

          try {
            const parsed = JSON.parse(data);
            const delta = parsed.choices?.[0]?.delta?.content;
            if (delta) chunkDelta += delta;
          } catch {
            // skip malformed chunks
          }
        }

        if (chunkDelta) {
          fullContent += chunkDelta;
          fullContentRef.current = fullContent;
          setStreamingContent(fullContent);
          // Yield to browser event loop so React can paint
          await new Promise((r) => requestAnimationFrame(r));
        }
      }

      // Streaming done — commit to store and persist
      updateMessageLocal(assistantMsg.id, fullContent);
      setStreamingContent(null);
      setStreamingMsgId(null);
      saveMessage(sessionId!, assistantMsg.id, fullContent).catch(() => {});

      const currentSession = useChatStore.getState().sessions.find((s) => s.id === sessionId);
      if (currentSession?.title === "New Chat" && text.length > 0) {
        const title = text.length > 50 ? text.slice(0, 50) + "…" : text;
        updateSessionTitle(sessionId!, title).catch(() => {});
      }
    } catch (err: unknown) {
      if (err instanceof Error && err.name === "AbortError") {
        // User cancelled — save what we have
        const saved = fullContentRef.current;
        if (saved) {
          updateMessageLocal(assistantMsg.id, saved);
          saveMessage(sessionId!, assistantMsg.id, saved).catch(() => {});
        }
      } else {
        const saved = fullContentRef.current;
        const errContent = (saved || "") + "\n\n⚠️ Connection error";
        updateMessageLocal(assistantMsg.id, errContent);
        saveMessage(sessionId!, assistantMsg.id, errContent).catch(() => {});
      }
    } finally {
      setStreamingContent(null);
      setStreamingMsgId(null);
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
      <div className="flex items-end gap-2 px-4 pt-4 pb-2">
        <textarea
          ref={textareaRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Message Hexos..."
          rows={hasMessages ? 1 : 3}
          className="chat-input flex-1 py-1"
          disabled={isGenerating}
        />
      </div>
      {/* Footer: attachment (left) | model picker + send (right) */}
      <div className="flex items-center justify-between px-3 pb-3 pt-1">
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
          <h1 className="text-4xl md:text-5xl lg:text-6xl font-light text-foreground/80 mb-12 animate-fade-in" suppressHydrationWarning>
            {greeting}
          </h1>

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
              {activeMessages.map((msg) => {
                // If this is the message being streamed, override content with local state
                const isThisStreaming = streamingMsgId === msg.id && streamingContent !== null;
                const displayMsg = isThisStreaming
                  ? { ...msg, content: streamingContent }
                  : msg;
                return (
                  <ChatMessage
                    key={msg.id}
                    message={displayMsg}
                    isStreaming={isThisStreaming}
                  />
                );
              })}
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
