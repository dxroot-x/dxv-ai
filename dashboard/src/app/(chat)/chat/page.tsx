"use client";

import { ChatSidebar } from "@/components/chat/ChatSidebar";
import { ChatArea } from "@/components/chat/ChatArea";

export default function ChatPage() {
  return (
    <div className="flex h-full flex-1 overflow-hidden">
      <ChatSidebar />
      <ChatArea />
    </div>
  );
}
