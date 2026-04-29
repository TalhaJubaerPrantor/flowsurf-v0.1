/**
 * Chat Node Utilities
 * 
 * Helper functions to ensure chat nodes are properly initialized and synced
 * between canvas view and expanded (focus mode) view.
 */

import type { Node } from 'reactflow';
import type { ChatSourceMetadata } from '@/lib/utils/chat-markdown';

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  timestamp?: string;
  sources?: ChatSourceMetadata[];
  isError?: boolean;
}

export interface ChatNodeData {
  label?: string;
  messages?: ChatMessage[];
  userId?: string;
  canvasId?: string;
  nodeType?: string;
  [key: string]: any;
}

/**
 * Ensure a chat node has the required data structure
 */
export function ensureChatNodeData(node: Node<ChatNodeData>): Node<ChatNodeData> {
  const data = node.data || {};
  
  return {
    ...node,
    data: {
      ...data,
      messages: Array.isArray(data.messages) ? data.messages : [],
      label: data.label || 'Chat Node',
      nodeType: data.nodeType || 'chat',
    },
  };
}

/**
 * Check if a node is a chat node
 */
export function isChatNode(node: Node): boolean {
  return (
    node.type === 'chat' ||
    node.type === 'chatNode' ||
    (node.data as ChatNodeData)?.nodeType === 'chat' ||
    Array.isArray((node.data as ChatNodeData)?.messages)
  );
}

/**
 * Get messages from a chat node (with fallback)
 */
export function getChatMessages(node: Node<ChatNodeData> | undefined): ChatMessage[] {
  if (!node) return [];
  
  const messages = node.data?.messages;
  return Array.isArray(messages) ? messages : [];
}

/**
 * Validate chat node has required fields for sending messages
 */
export function validateChatNode(node: Node<ChatNodeData> | undefined): {
  valid: boolean;
  errors: string[];
} {
  const errors: string[] = [];
  
  if (!node) {
    errors.push('Node not found');
    return { valid: false, errors };
  }
  
  if (!node.data) {
    errors.push('Node data is missing');
  }
  
  if (!node.data?.userId) {
    errors.push('userId is missing');
  }
  
  if (!node.data?.canvasId) {
    errors.push('canvasId is missing');
  }
  
  if (!Array.isArray(node.data?.messages)) {
    errors.push('messages array is not initialized');
  }
  
  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * Create a chat message object
 */
export function createChatMessage(
  role: 'user' | 'assistant',
  content: string,
  options?: {
    sources?: ChatSourceMetadata[];
    isError?: boolean;
  }
): ChatMessage {
  return {
    role,
    content,
    timestamp: new Date().toISOString(),
    ...options,
  };
}

/**
 * Update messages in a chat node (immutable)
 */
export function updateChatNodeMessages(
  node: Node<ChatNodeData>,
  messages: ChatMessage[]
): Node<ChatNodeData> {
  return {
    ...node,
    data: {
      ...node.data,
      messages,
    },
  };
}

/**
 * Add a message to a chat node
 */
export function addMessageToChatNode(
  node: Node<ChatNodeData>,
  message: ChatMessage
): Node<ChatNodeData> {
  const currentMessages = getChatMessages(node);
  return updateChatNodeMessages(node, [...currentMessages, message]);
}

/**
 * Update the last message in a chat node (for streaming)
 */
export function updateLastMessage(
  node: Node<ChatNodeData>,
  updater: (message: ChatMessage) => ChatMessage
): Node<ChatNodeData> {
  const messages = getChatMessages(node);
  if (messages.length === 0) return node;
  
  const updatedMessages = [...messages];
  updatedMessages[updatedMessages.length - 1] = updater(messages[messages.length - 1]);
  
  return updateChatNodeMessages(node, updatedMessages);
}

/**
 * Log chat node debug info
 */
export function debugChatNode(node: Node<ChatNodeData> | undefined, context: string): void {
  if (!node) {
    console.log(`[ChatNodeDebug:${context}] Node is undefined`);
    return;
  }
  
  const validation = validateChatNode(node);
  const messages = getChatMessages(node);
  
  console.log(`[ChatNodeDebug:${context}]`, {
    nodeId: node.id,
    nodeType: node.type,
    dataNodeType: node.data?.nodeType,
    userId: node.data?.userId,
    canvasId: node.data?.canvasId,
    messagesCount: messages.length,
    validation,
    lastMessage: messages[messages.length - 1],
  });
}
