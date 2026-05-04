import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Chat — Hexos",
  description: "Chat with AI models via Hexos",
};

export default function ChatGroupLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="h-screen flex flex-col overflow-hidden">
      {children}
    </div>
  );
}
