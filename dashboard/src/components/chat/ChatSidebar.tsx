"use client";

import { useState } from "react";
import { useChatStore } from "@/stores/chat";
import { Button } from "@/components/ui/button";
import {
  Plus,
  MessageSquare,
  Trash2,
  PanelLeftClose,
  PanelLeftOpen,
  MoreHorizontal,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import Link from "next/link";

export function ChatSidebar() {
  const {
    sessions,
    activeSessionId,
    createSession,
    deleteSession,
    setActiveSession,
    clearSessions,
  } = useChatStore();
  const [collapsed, setCollapsed] = useState(false);

  // Group sessions by date
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  const weekAgo = new Date(today);
  weekAgo.setDate(weekAgo.getDate() - 7);

  const groups: { label: string; sessions: typeof sessions }[] = [];
  const todaySessions = sessions.filter((s) => s.updatedAt >= today.getTime());
  const yesterdaySessions = sessions.filter(
    (s) => s.updatedAt >= yesterday.getTime() && s.updatedAt < today.getTime()
  );
  const weekSessions = sessions.filter(
    (s) => s.updatedAt >= weekAgo.getTime() && s.updatedAt < yesterday.getTime()
  );
  const olderSessions = sessions.filter((s) => s.updatedAt < weekAgo.getTime());

  if (todaySessions.length) groups.push({ label: "Today", sessions: todaySessions });
  if (yesterdaySessions.length) groups.push({ label: "Yesterday", sessions: yesterdaySessions });
  if (weekSessions.length) groups.push({ label: "Previous 7 Days", sessions: weekSessions });
  if (olderSessions.length) groups.push({ label: "Older", sessions: olderSessions });

  return (
    <div
      className={cn(
        "flex flex-col h-full border-r border-border bg-sidebar transition-all duration-200",
        collapsed ? "w-[50px]" : "w-[260px]"
      )}
    >
      {/* Header */}
      <div className="flex items-center justify-between p-2 border-b border-border">
        {!collapsed && (
          <Link href="/" className="text-xs text-muted-foreground hover:text-foreground transition-colors px-1">
            ← Dashboard
          </Link>
        )}
        <div className="flex items-center gap-1 ml-auto">
          {!collapsed && (
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => createSession()}
              title="New Chat"
            >
              <Plus className="size-4" />
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => setCollapsed(!collapsed)}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? (
              <PanelLeftOpen className="size-4" />
            ) : (
              <PanelLeftClose className="size-4" />
            )}
          </Button>
        </div>
      </div>

      {/* Collapsed state: just new chat button */}
      {collapsed && (
        <div className="flex flex-col items-center pt-2 gap-2">
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => {
              createSession();
              setCollapsed(false);
            }}
            title="New Chat"
          >
            <Plus className="size-4" />
          </Button>
        </div>
      )}

      {/* Session list */}
      {!collapsed && (
        <div className="flex-1 overflow-y-auto px-2 py-2 space-y-3">
          {groups.length === 0 && (
            <div className="text-center text-muted-foreground text-xs py-8">
              No conversations yet.
              <br />
              Start a new chat!
            </div>
          )}
          {groups.map((group) => (
            <div key={group.label}>
              <div className="text-[10px] font-medium text-muted-foreground uppercase tracking-wider px-2 mb-1">
                {group.label}
              </div>
              <div className="space-y-0.5">
                {group.sessions.map((session) => (
                  <div
                    key={session.id}
                    className={cn(
                      "group flex items-center gap-2 px-2 py-1.5 rounded-md cursor-pointer text-sm transition-colors",
                      session.id === activeSessionId
                        ? "bg-accent text-accent-foreground"
                        : "hover:bg-accent/50 text-foreground/80"
                    )}
                    onClick={() => setActiveSession(session.id)}
                  >
                    <MessageSquare className="size-3.5 shrink-0 opacity-60" />
                    <span className="flex-1 truncate text-xs">{session.title}</span>
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        className="opacity-0 group-hover:opacity-100 transition-opacity"
                        render={<button className="p-0.5 rounded hover:bg-background/50" />}
                      >
                        <MoreHorizontal className="size-3.5" />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent side="right" align="start">
                        <DropdownMenuItem
                          className="text-destructive"
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteSession(session.id);
                          }}
                        >
                          <Trash2 className="size-3.5" />
                          Delete
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Footer */}
      {!collapsed && sessions.length > 0 && (
        <div className="p-2 border-t border-border">
          <Button
            variant="ghost"
            size="sm"
            className="w-full justify-start text-xs text-muted-foreground"
            onClick={clearSessions}
          >
            <Trash2 className="size-3.5 mr-1.5" />
            Clear all chats
          </Button>
        </div>
      )}
    </div>
  );
}
