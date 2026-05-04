import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Chat — Hexos",
  description: "Chat with AI models via Hexos",
};

export default function ChatLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex h-[calc(100vh-3.5rem)] overflow-hidden">
      {children}
    </div>
  );
}
