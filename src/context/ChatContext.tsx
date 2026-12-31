import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useAuth } from './AuthContext.tsx';
import { apiRequest } from '../lib/api.ts';
import type { ChatMessage, Conversation } from '../types.ts';

interface StoredGuestThread {
  conversation: Conversation;
  messages: ChatMessage[];
}

const GUEST_CHATS_KEY = 'chefgenie_guest_chats_v1';
const MAX_GUEST_THREADS = 25;

function readGuestThreads(): StoredGuestThread[] {
  try {
    const raw = localStorage.getItem(GUEST_CHATS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as StoredGuestThread[];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((t) => t && t.conversation?.id && Array.isArray(t.messages))
      .sort(
        (a, b) =>
          new Date(b.conversation.updatedAt || b.conversation.createdAt).getTime() -
          new Date(a.conversation.updatedAt || a.conversation.createdAt).getTime()
      );
  } catch {
    return [];
  }
}

function writeGuestThreads(threads: StoredGuestThread[]): void {
  try {
    localStorage.setItem(GUEST_CHATS_KEY, JSON.stringify(threads.slice(0, MAX_GUEST_THREADS)));
  } catch {
    // ignore storage quota issues
  }
}

interface ChatContextValue {
  conversations: Conversation[];
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  activeConvId: string | null;
  setActiveConvId: (id: string | null) => void;
  loadConversations: (q?: string) => Promise<void>;
  renameConversation: (id: string, title: string) => Promise<void>;
  deleteConversation: (id: string) => Promise<void>;
  saveGuestTurn: (convId: string | null, userMsg: ChatMessage, assistantMsg: ChatMessage) => string;
  getGuestMessages: (convId: string) => ChatMessage[];
  newChatTrigger: number;
  startNewChat: () => void;
}

const ChatContext = createContext<ChatContextValue | null>(null);

export function ChatProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [newChatTrigger, setNewChatTrigger] = useState(0);

  const loadConversations = useCallback(
    async (q = searchQuery) => {
      const term = q.trim().toLowerCase();
      if (!user) {
        const list = readGuestThreads().map((t) => t.conversation);
        setConversations(
          term ? list.filter((c) => c.title.toLowerCase().includes(term)) : list
        );
        return;
      }
      try {
        const res = await apiRequest<{ conversations: Conversation[] }>(
          `/api/conversations${q ? `?q=${encodeURIComponent(q)}` : ''}`
        );
        setConversations(res.conversations);
      } catch {
        // ignore fetch failure
      }
    },
    [user, searchQuery]
  );

  useEffect(() => {
    setActiveConvId(null);
    void loadConversations('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const saveGuestTurn = useCallback(
    (convId: string | null, userMsg: ChatMessage, assistantMsg: ChatMessage): string => {
      const threads = readGuestThreads();
      const nowIso = new Date().toISOString();
      let targetId = convId && convId.startsWith('local-') ? convId : `local-${Date.now()}`;
      const existingIdx = threads.findIndex((t) => t.conversation.id === targetId);

      const userContent = userMsg.content.trim();
      const autoTitle = userContent.slice(0, 52) + (userContent.length > 52 ? '...' : '');

      if (existingIdx >= 0) {
        const existing = threads[existingIdx];
        const nextMessages = [
          ...existing.messages,
          { ...userMsg, conversationId: targetId },
          { ...assistantMsg, conversationId: targetId },
        ];
        const updatedConv: Conversation = {
          ...existing.conversation,
          updatedAt: nowIso,
          messageCount: nextMessages.length,
        };
        threads.splice(existingIdx, 1);
        threads.unshift({ conversation: updatedConv, messages: nextMessages });
      } else {
        targetId = `local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const nextMessages = [
          { ...userMsg, conversationId: targetId },
          { ...assistantMsg, conversationId: targetId },
        ];
        const newConv: Conversation = {
          id: targetId,
          userId: 'guest',
          title: autoTitle || 'Recipe Chat',
          summary: '',
          messageCount: nextMessages.length,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        threads.unshift({ conversation: newConv, messages: nextMessages });
      }

      writeGuestThreads(threads);
      const term = searchQuery.trim().toLowerCase();
      const list = threads.map((t) => t.conversation);
      setConversations(term ? list.filter((c) => c.title.toLowerCase().includes(term)) : list);
      return targetId;
    },
    [searchQuery]
  );

  const getGuestMessages = useCallback((convId: string): ChatMessage[] => {
    const found = readGuestThreads().find((t) => t.conversation.id === convId);
    return found?.messages ?? [];
  }, []);

  const renameConversation = useCallback(
    async (id: string, title: string) => {
      const trimmed = title.trim();
      if (!trimmed) return;
      if (!user || id.startsWith('local-')) {
        const threads = readGuestThreads();
        const target = threads.find((t) => t.conversation.id === id);
        if (!target) return;
        target.conversation = {
          ...target.conversation,
          title: trimmed,
          updatedAt: new Date().toISOString(),
        };
        writeGuestThreads(threads);
        setConversations((prev) =>
          prev.map((c) => (c.id === id ? target.conversation : c))
        );
        return;
      }
      const res = await apiRequest<{ conversation: Conversation }>(`/api/conversations/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ title: trimmed }),
      });
      setConversations((prev) => prev.map((c) => (c.id === id ? res.conversation : c)));
    },
    [user]
  );

  const deleteConversation = useCallback(
    async (id: string) => {
      if (!user || id.startsWith('local-')) {
        const nextThreads = readGuestThreads().filter((t) => t.conversation.id !== id);
        writeGuestThreads(nextThreads);
        setConversations((prev) => prev.filter((c) => c.id !== id));
        setActiveConvId((prev) => (prev === id ? null : prev));
        return;
      }
      await apiRequest(`/api/conversations/${id}`, { method: 'DELETE' });
      setConversations((prev) => prev.filter((c) => c.id !== id));
      setActiveConvId((prev) => (prev === id ? null : prev));
    },
    [user]
  );

  const startNewChat = useCallback(() => {
    setActiveConvId(null);
    setNewChatTrigger((n) => n + 1);
  }, []);

  return (
    <ChatContext.Provider
      value={{
        conversations,
        searchQuery,
        setSearchQuery,
        activeConvId,
        setActiveConvId,
        loadConversations,
        renameConversation,
        deleteConversation,
        saveGuestTurn,
        getGuestMessages,
        newChatTrigger,
        startNewChat,
      }}
    >
      {children}
    </ChatContext.Provider>
  );
}

export function useChat() {
  const ctx = useContext(ChatContext);
  if (!ctx) throw new Error('useChat must be used inside ChatProvider');
  return ctx;
}
