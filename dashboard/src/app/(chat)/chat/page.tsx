"use client";

import { Suspense, useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";
import { ChatSidebar } from "@/components/chat/ChatSidebar";
import { ChatArea } from "@/components/chat/ChatArea";
import { useChatStore } from "@/stores/chat";

function ChatPageInner() {
  const searchParams = useSearchParams();
  const { activeSessionId, setActiveSession } = useChatStore();
  const initializedRef = useRef(false);

  // On mount: restore session from URL query param
  useEffect(() => {
    if (initializedRef.current) return;
    const idFromUrl = searchParams.get("id");
    if (idFromUrl && idFromUrl !== activeSessionId) {
      setActiveSession(idFromUrl);
    }
    initializedRef.current = true;
  }, [searchParams, activeSessionId, setActiveSession]);

  // Sync activeSessionId to URL (without full navigation)
  useEffect(() => {
    if (!initializedRef.current) return;
    const currentId = searchParams.get("id");
    if (activeSessionId && activeSessionId !== currentId) {
      window.history.replaceState(null, "", `/chat?id=${activeSessionId}`);
    } else if (!activeSessionId && currentId) {
      window.history.replaceState(null, "", "/chat");
    }
  }, [activeSessionId, searchParams]);

  return (
    <div className="flex h-full flex-1 overflow-hidden">
      <ChatSidebar />
      <ChatArea />
    </div>
  );
}

export default function ChatPage() {
  return (
    <Suspense>
      <ChatPageInner />
    </Suspense>
  );
}
