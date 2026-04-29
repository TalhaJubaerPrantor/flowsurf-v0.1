/**
 * Expanded Chat Node Content
 * 
 * Interactive chat interface for expanded nodes (half-screen and full-screen)
 * - Real-time message sending and receiving
 * - Synchronized with the original canvas node
 * - Full chat functionality in overlay mode
 */

"use client";

import React, { useState, useRef, useEffect, useMemo, useCallback } from "react";
import { useNodes, useReactFlow } from "reactflow";
import { Sparkles } from "lucide-react";
import { ChatLoader } from "./ChatLoader";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import { Prism as SyntaxHighlighter } from "react-syntax-highlighter";
import { vscDarkPlus } from "react-syntax-highlighter/dist/cjs/styles/prism";
import "katex/dist/katex.min.css";
import {
  getChatMessages,
  validateChatNode,
  debugChatNode,
  ensureChatNodeData,
  type ChatNodeData
} from "@/lib/utils/chat-node-utils";
import {
  ChatSourceMetadata,
  ASSISTANT_MARKDOWN_CLASS,
  ASSISTANT_HTML_CLASS,
  ensureStructuredMarkdown,
  normalizeChatSources,
} from "@/lib/utils/chat-markdown";
import { sanitizeHTML, isHTML } from "@/lib/utils/html-sanitizer";
import { MessageActions } from "@/components/ui/message-actions";
import { nanoid } from "nanoid";
import { makeCitationsClickable } from "@/lib/utils/citation-utils";
import { SourcesPanel, useCitationHighlight } from "@/components/ui/SourcesPanel";
// Two-phase PDF processing: use in-memory RAG when available
import { useInMemoryRAGQuery } from "@/lib/hooks/useInMemoryRAGQuery";
import { useAISettingsStore } from "@/lib/stores/ai-settings-store";

interface ExpandedChatNodeContentProps {
  nodeId: string;
  nodes?: any[];
}

export function ExpandedChatNodeContent({ nodeId, nodes: propNodes }: ExpandedChatNodeContentProps) {
  const nodesFromHook = useNodes();
  const nodes = propNodes || nodesFromHook;
  const { setNodes, setEdges } = useReactFlow();
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [initError, setInitError] = useState<string | null>(null);
  // Models list state (shown near the input box)
  const [models] = useState(
    [
      { id: 'gpt-5-mini', label: 'GPT-5 Mini', tier: 'moderate', logo: '֎' },
      { id: 'claude-4.5', label: 'Claude Sonnet 4.5', tier: 'moderate', logo: '✶' },
      { id: 'gemini-2.5', label: 'Gemini 2.5 Flash', tier: 'moderate', logo: '✦' },
    ]
  );
  const [selectedModel, setSelectedModel] = useState(models[0]);
  const [modelDropdownOpen, setModelDropdownOpen] = useState(false);
  // Use selector for better performance and safety
  const isLowCostMode = useAISettingsStore((state) => state.isLowCostMode);

  console.log('🐞 ExpandedChat [v3]: LowCostMode:', isLowCostMode);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const _messagesContainerRef = useRef<HTMLDivElement>(null);

  // Citation highlight state
  const { highlightedCitation, highlightCitation, clearHighlight: _clearHighlight } = useCitationHighlight();

  // Get current node data
  const rawNode = nodes.find((n) => n.id === nodeId);
  const node = rawNode ? ensureChatNodeData(rawNode as any) : undefined;
  const nodeData = (node?.data || {}) as ChatNodeData;
  const messages = getChatMessages(node as any);
  const canvasId = nodeData.canvasId || "default";
  const userId = nodeData.userId;

  // Two-phase PDF: detect if connected PDFs have in-memory RAG ready
  const { hasInMemoryRAG, queryInMemory, statusLabel, connectedPDFs } = useInMemoryRAGQuery({
    chatNodeId: nodeId
  });

  const formattedMessages = useMemo(
    () =>
      messages.map((message: any) => {
        if (!message || message.role !== "assistant") {
          return message;
        }

        const normalizedSources = normalizeChatSources(message.sources);
        return {
          ...message,
          content: ensureStructuredMarkdown(
            String(message.content ?? ""),
            normalizedSources,
          ),
          sources: normalizedSources,
        };
      }),
    [messages],
  );

  // Initialize and validate node
  useEffect(() => {
    debugChatNode(node as any, 'ExpandedChat:mount');

    if (!node) {
      setInitError("Node not found");
      console.error('❌ ExpandedChat: Node not found', { nodeId });
      return;
    }

    const validation = validateChatNode(node as any);
    if (!validation.valid) {
      console.warn('⚠️ ExpandedChat: Node validation issues', {
        nodeId,
        errors: validation.errors
      });

      // Try to fix the node
      if (!Array.isArray(nodeData.messages)) {
        console.log('🔧 ExpandedChat: Initializing messages array', { nodeId });
        setNodes((nds) =>
          nds.map((n) => {
            if (n.id === nodeId) {
              return ensureChatNodeData(n as any);
            }
            return n;
          })
        );
      }
    }
  }, [node, nodeId, nodeData.messages, userId, canvasId, setNodes]);

  // Auto-scroll to bottom when messages change
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [formattedMessages]);

  // Auto-resize textarea
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
      textareaRef.current.style.height = textareaRef.current.scrollHeight + "px";
    }
  }, [input]);

  const handleSend = async () => {
    console.log('🔵 ExpandedChat: handleSend called', { input, isLoading, nodeId, userId, canvasId });

    if (!input.trim() || isLoading) {
      console.log('⚠️ ExpandedChat: Send blocked', { hasInput: !!input.trim(), isLoading });
      return;
    }

    if (!node) {
      console.error('❌ ExpandedChat: Node not found, cannot send');
      return;
    }

    const userMessage = input.trim();
    setInput("");
    setIsLoading(true);
    setIsStreaming(false);

    console.log('🚀 ExpandedChat: Sending message', { userMessage, nodeId, canvasId, userId });

    try {
      // Ensure messages array exists and add user message to node
      setNodes((nds) =>
        nds.map((n) => {
          if (n.id === nodeId) {
            const currentMessages = Array.isArray(n.data.messages) ? n.data.messages : [];
            return {
              ...n,
              data: {
                ...n.data,
                messages: [
                  ...currentMessages,
                  {
                    role: "user",
                    content: userMessage,
                    timestamp: new Date().toISOString(),
                  },
                ],
              },
            };
          }
          return n;
        })
      );

      // ===== TWO-PHASE PDF: TRY IN-MEMORY RAG FIRST =====
      // If connected PDFs have client-side chunks ready, use them for instant response
      if (hasInMemoryRAG) {
        console.log('💨 ExpandedChat: Using in-memory RAG (Fast Mode)', {
          connectedPDFs: connectedPDFs.filter(p => p.canUseInMemoryRAG).map(p => p.fileName)
        });

        // Get conversation history for context
        const history = messages.slice(-6).map((m: any) => ({
          role: m.role as 'user' | 'assistant',
          content: m.content as string
        }));

        const inMemoryResponse = await queryInMemory(userMessage, history);

        if (inMemoryResponse) {
          console.log('✅ ExpandedChat: In-memory RAG response received');

          // Convert citations to ChatSourceMetadata format
          const fileName = connectedPDFs.find(p => p.canUseInMemoryRAG)?.fileName || 'Document';
          const sources: ChatSourceMetadata[] = inMemoryResponse.citations.map(c => ({
            title: `${fileName}${c.pageNumber ? ` (Page ${c.pageNumber})` : ''}`,
            page: c.pageNumber,
            relevance: c.relevanceScore,
          }));

          const normalizedSources = normalizeChatSources(sources);
          const structuredContent = ensureStructuredMarkdown(
            inMemoryResponse.answer,
            normalizedSources
          );

          // Add assistant message with in-memory response
          setNodes((nds) =>
            nds.map((n) => {
              if (n.id === nodeId) {
                const currentMessages = Array.isArray(n.data.messages) ? n.data.messages : [];
                return {
                  ...n,
                  data: {
                    ...n.data,
                    messages: [
                      ...currentMessages,
                      {
                        role: "assistant",
                        content: structuredContent,
                        sources: normalizedSources,
                        timestamp: new Date().toISOString(),
                        isInMemory: true // Mark as from in-memory RAG
                      },
                    ],
                  },
                };
              }
              return n;
            })
          );

          setIsLoading(false);
          console.log('💨 ExpandedChat: Fast Mode complete');
          return; // Skip server API call
        } else {
          console.log('⚠️ ExpandedChat: In-memory RAG returned null, falling back to server');
        }
      }

      // ===== FALLBACK: SERVER API =====
      // Call chat API with streaming
      console.log('📡 ExpandedChat: Calling API', {
        endpoint: '/api/chat/stream',
        nodeId,
        query: userMessage,
        model: selectedModel.id,
        canvasId,
        userId
      });

      const requestBody = {
        chatNodeId: nodeId,
        query: userMessage,
        model: selectedModel.id,
        isLowCostMode: isLowCostMode === true // Strict true check ensures boolean
      };

      console.log('📤 ExpandedChat: Request body', { ...requestBody, isLowCostMode });

      const response = await fetch("/api/chat/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(requestBody),
      });

      console.log('📥 ExpandedChat: API response', { ok: response.ok, status: response.status, statusText: response.statusText });

      if (!response.ok) {
        const errorText = await response.text().catch(() => 'Unknown error');
        console.error('❌ ExpandedChat: API error', { status: response.status, errorText });
        throw new Error(`Failed to get response: ${response.status} - ${errorText}`);
      }

      const reader = response.body?.getReader();
      const decoder = new TextDecoder();
      let assistantMessage = "";
      let sources: ChatSourceMetadata[] = [];

      if (reader) {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          const chunk = decoder.decode(value);
          const lines = chunk.split("\n");

          for (const line of lines) {
            if (line.startsWith("data: ")) {
              const data = line.slice(6);
              if (data === "[DONE]") continue;

              try {
                const parsed = JSON.parse(data);

                if (parsed.type === "content" || parsed.type === "text") {
                  setIsStreaming(true);
                  assistantMessage += parsed.content;

                  // CRITICAL: Strip any "**Sources:**" that appears during streaming
                  let displayContent = assistantMessage;
                  if (displayContent.includes('**Sources:**') || displayContent.includes('**Source:**')) {
                    const sourcesIndex = displayContent.search(/\*\*Sources?:\*\*/i);
                    if (sourcesIndex !== -1) {
                      displayContent = displayContent.substring(0, sourcesIndex).trim();
                    }
                  }

                  // Update assistant message in real-time
                  setNodes((nds) =>
                    nds.map((n) => {
                      if (n.id === nodeId) {
                        const currentMessages = Array.isArray(n.data.messages) ? n.data.messages : [];
                        const updatedMessages = [...currentMessages];
                        const lastMessage = updatedMessages[updatedMessages.length - 1];

                        if (lastMessage?.role === "assistant") {
                          // Update existing assistant message
                          updatedMessages[updatedMessages.length - 1] = {
                            ...lastMessage,
                            content: displayContent,
                          };
                        } else {
                          // Add new assistant message
                          updatedMessages.push({
                            role: "assistant",
                            content: displayContent,
                            timestamp: new Date().toISOString(),
                          });
                        }

                        return {
                          ...n,
                          data: {
                            ...n.data,
                            messages: updatedMessages,
                          },
                        };
                      }
                      return n;
                    })
                  );
                } else if (parsed.type === "sources") {
                  const normalizedSources = normalizeChatSources(parsed.sources);
                  sources = normalizedSources;

                  // Add sources to the last message
                  setNodes((nds) =>
                    nds.map((n) => {
                      if (n.id === nodeId) {
                        const currentMessages = Array.isArray(n.data.messages) ? n.data.messages : [];
                        const updatedMessages = [...currentMessages];
                        const lastMessage = updatedMessages[updatedMessages.length - 1];

                        if (lastMessage?.role === "assistant") {
                          updatedMessages[updatedMessages.length - 1] = {
                            ...lastMessage,
                            sources: normalizedSources,
                          };
                        }

                        return {
                          ...n,
                          data: {
                            ...n.data,
                            messages: updatedMessages,
                          },
                        };
                      }
                      return n;
                    })
                  );
                } else if (parsed.type === "error") {
                  console.error('❌ ExpandedChat: Stream error', parsed);
                } else if (parsed.type === "thinking") {
                  console.log('🤔 ExpandedChat: AI thinking', parsed.content);
                }
              } catch (e) {
                console.error("Error parsing SSE data:", e);
              }
            }
          }
        }
      }

      const normalizedSources = Array.isArray(sources) ? sources : [];
      const structuredContent = ensureStructuredMarkdown(
        assistantMessage,
        normalizedSources,
      );

      setNodes((nds) =>
        nds.map((n) => {
          if (n.id !== nodeId) return n;

          const currentMessages = Array.isArray(n.data.messages)
            ? n.data.messages
            : [];
          const updatedMessages = [...currentMessages];
          const lastIndex = updatedMessages.length - 1;
          const lastMessage = updatedMessages[lastIndex];

          if (lastMessage?.role === "assistant") {
            updatedMessages[lastIndex] = {
              ...lastMessage,
              content: structuredContent,
              sources: normalizedSources,
            };
          } else {
            updatedMessages.push({
              role: "assistant",
              content: structuredContent,
              sources: normalizedSources,
              timestamp: new Date().toISOString(),
            });
          }

          return {
            ...n,
            data: {
              ...n.data,
              messages: updatedMessages,
            },
          };
        }),
      );
    } catch (error) {
      console.error("❌ ExpandedChat: Error sending message:", error);

      const errorMessage = error instanceof Error ? error.message : "Unknown error occurred";

      // Add error message
      setNodes((nds) =>
        nds.map((n) => {
          if (n.id === nodeId) {
            const currentMessages = Array.isArray(n.data.messages) ? n.data.messages : [];
            return {
              ...n,
              data: {
                ...n.data,
                messages: [
                  ...currentMessages,
                  {
                    role: "assistant",
                    content: `Sorry, I encountered an error: ${errorMessage}\n\nPlease check:\n- Your internet connection\n- The console for detailed errors\n- That the chat API is running`,
                    timestamp: new Date().toISOString(),
                    isError: true,
                  },
                ],
              },
            };
          }
          return n;
        })
      );
    } finally {
      setIsLoading(false);
      setIsStreaming(false);
      console.log('✅ ExpandedChat: Send complete', { nodeId });
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  // Helper function to extract plain text from HTML or markdown content
  const extractPlainText = useCallback((content: string): string => {
    // Check if content is HTML
    if (isHTML(content)) {
      // Create a temporary div to parse HTML
      const tempDiv = document.createElement('div');
      tempDiv.innerHTML = content;
      return tempDiv.textContent || tempDiv.innerText || '';
    }
    // For markdown, remove common markdown syntax
    return content
      .replace(/#{1,6}\s/g, '') // Remove headers
      .replace(/\*\*(.+?)\*\*/g, '$1') // Remove bold
      .replace(/\*(.+?)\*/g, '$1') // Remove italic
      .replace(/\[(.+?)\]\(.+?\)/g, '$1') // Remove links, keep text
      .replace(/`{1,3}(.+?)`{1,3}/g, '$1') // Remove code blocks
      .replace(/^[-*+]\s/gm, '') // Remove list markers
      .replace(/^>\s/gm, '') // Remove blockquotes
      .trim();
  }, []);

  // Helper function to copy message content to clipboard (plain text only)
  const handleCopyMessage = useCallback(async (content: string) => {
    const plainText = extractPlainText(content);
    try {
      await navigator.clipboard.writeText(plainText);
    } catch (err) {
      console.error("Failed to copy text: ", err);
      // Fallback for older browsers
      const textArea = document.createElement("textarea");
      textArea.value = plainText;
      document.body.appendChild(textArea);
      textArea.select();
      document.execCommand("copy");
      document.body.removeChild(textArea);
    }
  }, [extractPlainText]);

  // Helper function to create a branched chat node with only the clicked message
  const handleBranchChat = useCallback((messageIndex: number) => {
    // Only include the clicked message in the branched chat
    const clickedMessage = formattedMessages[messageIndex];
    const branchedMessages = [clickedMessage];

    // Calculate position for new node (to the right of current node)
    const currentNode = node as any;
    const currentX = (currentNode.position?.x || 0) + 400;
    const currentY = currentNode.position?.y || 0;

    const newNodeId = `chat-${nanoid()}`;
    const newNode = {
      id: newNodeId,
      type: "chat",
      position: { x: currentX, y: currentY },
      data: {
        label: "Branched Chat", // Changed from "Chat node" to "Branched Chat"
        canvasId: currentNode.data?.canvasId || canvasId,
        userId: currentNode.data?.userId || userId,
        messages: branchedMessages,
        isBranched: true // Mark as branched for UI indication
      }
    };

    // Create edge from current node to branched node
    const newEdge = {
      id: `edge-${nodeId}-${newNodeId}`,
      source: nodeId,
      target: newNodeId,
      type: "smoothstep"
    };

    setNodes((nds) => [...nds, newNode]);
    setEdges((eds: any) => [...eds, newEdge]);
  }, [formattedMessages, node, nodeId, canvasId, userId, setNodes, setEdges]);

  // Helper function to export message to a new note node
  const handleExportToNote = useCallback((content: string) => {
    const plainText = extractPlainText(content);

    // Calculate position for new node (below current node)
    const currentNode = node as any;
    const currentX = currentNode.position?.x || 0;
    const currentY = (currentNode.position?.y || 0) + 400;

    const newNodeId = `note-${nanoid()}`;
    const newNode = {
      id: newNodeId,
      type: "note",
      position: { x: currentX, y: currentY },
      data: {
        label: "Note",
        canvasId: currentNode.data?.canvasId || canvasId,
        userId: currentNode.data?.userId || userId,
        noteContent: plainText
      }
    };

    // Create edge from current node to note node
    const newEdge = {
      id: `edge-${nodeId}-${newNodeId}`,
      source: nodeId,
      target: newNodeId,
      type: "smoothstep"
    };

    setNodes((nds) => [...nds, newNode]);
    setEdges((eds: any) => [...eds, newEdge]);
  }, [extractPlainText, node, nodeId, canvasId, userId, setNodes, setEdges]);

  return (
    <div className="h-full flex flex-col bg-white dark:bg-gray-800">
      {/* Error banner if initialization failed */}
      {initError && (
        <div className="bg-red-50 border-b border-red-200 p-4">
          <div className="flex items-center gap-2 text-red-800">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
            <span className="font-medium">Error:</span> {initError}
          </div>
        </div>
      )}

      {/* Two-Phase PDF Status Indicator */}
      {connectedPDFs.length > 0 && (
        <div className="px-4 py-2 bg-gradient-to-r from-blue-50 to-purple-50 dark:from-blue-900/20 dark:to-purple-900/20 border-b border-blue-100 dark:border-blue-800">
          <div className="flex items-center gap-2 text-sm">
            {hasInMemoryRAG ? (
              <>
                <span className="animate-pulse">💨</span>
                <span className="font-medium text-blue-700 dark:text-blue-300">Fast Mode</span>
                <span className="text-blue-600/70 dark:text-blue-400/70">— instant responses from local index</span>
              </>
            ) : (
              <>
                <span>📊</span>
                <span className="font-medium text-purple-700 dark:text-purple-300">{statusLabel}</span>
              </>
            )}
          </div>
        </div>
      )}

      {/* Messages area */}
      <div className="flex-1 overflow-y-auto p-6 space-y-4">
        {formattedMessages.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-center">
            <div className="w-16 h-16 bg-gradient-to-br from-purple-100 to-blue-100 rounded-full flex items-center justify-center mb-4">
              <Sparkles className="w-8 h-8 text-purple-600" />
            </div>
            <h3 className="text-lg font-semibold text-gray-800 dark:text-gray-100 mb-2">
              Start a conversation
            </h3>
            <p className="text-gray-500 dark:text-gray-400 text-sm max-w-sm">
              Ask me anything about your documents or have a general conversation
            </p>
            {(!userId || !canvasId) && (
              <div className="mt-4 p-3 bg-yellow-50 border border-yellow-200 rounded-lg text-xs text-yellow-800">
                ⚠️ Warning: Node is missing userId or canvasId. Some features may not work correctly.
              </div>
            )}
          </div>
        ) : (
          <>
            {formattedMessages.map((message: any, index: number) => (
              <div
                key={index}
                className={`flex ${message.role === "user" ? "justify-end" : "justify-start"
                  }`}
              >
                <div
                  className={`max-w-[80%] rounded-lg px-4 py-3 ${message.role === "user"
                    ? "bg-black dark:bg-gray-700 text-white"
                    : message.isError
                      ? "bg-red-50 dark:bg-red-900/20 text-red-900 dark:text-red-100 border border-red-200 dark:border-red-800"
                      : "bg-gray-100 dark:bg-gray-700 text-gray-900 dark:text-gray-100"
                    }`}
                >
                  {message.role === "assistant" ? (
                    (() => {
                      const content = message.content || "";
                      const isHTMLContent = isHTML(content);

                      if (isHTMLContent) {
                        // Render HTML with sanitization and clickable citations
                        const sanitized = sanitizeHTML(content);
                        const withCitations = makeCitationsClickable(sanitized);
                        return (
                          <div
                            className={`${ASSISTANT_HTML_CLASS} citation-container`}
                            dangerouslySetInnerHTML={{ __html: withCitations }}
                            onClick={(e) => {
                              const target = e.target as HTMLElement;
                              if (target.classList.contains('citation-link')) {
                                const citationNum = parseInt(target.dataset.citation || '0', 10);
                                if (citationNum > 0) {
                                  highlightCitation(citationNum);
                                }
                              }
                            }}
                          />
                        );
                      } else {
                        // Render Markdown with clickable citations
                        // Convert citation patterns [1], [2] to clickable spans
                        const _processedContent = content.replace(
                          /\[(\d+)\]/g,
                          '<span class="citation-link" data-citation="$1">[$1]</span>'
                        );
                        return (
                          <div
                            className={`${ASSISTANT_MARKDOWN_CLASS} citation-container`}
                            onClick={(e) => {
                              const target = e.target as HTMLElement;
                              if (target.classList.contains('citation-link')) {
                                const citationNum = parseInt(target.dataset.citation || '0', 10);
                                if (citationNum > 0) {
                                  highlightCitation(citationNum);
                                }
                              }
                            }}
                          >
                            <ReactMarkdown
                              remarkPlugins={[remarkGfm, remarkMath]}
                              rehypePlugins={[rehypeKatex]}
                              components={{
                                code({ node: _node, inline, className, children, ...props }: any) {
                                  const match = /language-(\w+)/.exec(className || '');
                                  return !inline && match ? (
                                    <SyntaxHighlighter
                                      style={vscDarkPlus}
                                      language={match[1]}
                                      PreTag="div"
                                      {...props}
                                    >
                                      {String(children).replace(/\n$/, '')}
                                    </SyntaxHighlighter>
                                  ) : (
                                    <code className={className} {...props}>
                                      {children}
                                    </code>
                                  );
                                },
                                // Handle citation links in text
                                p({ children, ...props }: any) {
                                  return (
                                    <p {...props}>
                                      {React.Children.map(children, (child) => {
                                        if (typeof child === 'string') {
                                          const parts = child.split(/(\[\d+\])/);
                                          return parts.map((part, i) => {
                                            const match = part.match(/^\[(\d+)\]$/);
                                            if (match) {
                                              return (
                                                <span
                                                  key={i}
                                                  className="citation-link"
                                                  data-citation={match[1]}
                                                >
                                                  {part}
                                                </span>
                                              );
                                            }
                                            return part;
                                          });
                                        }
                                        return child;
                                      })}
                                    </p>
                                  );
                                }
                              }}
                            >
                              {content}
                            </ReactMarkdown>
                          </div>
                        );
                      }
                    })()
                  ) : (
                    <div className="text-sm whitespace-pre-wrap">
                      {message.content}
                    </div>
                  )}
                </div>

                {/* Add copy, branch, and export actions below message */}
                <MessageActions
                  message={message}
                  messageIndex={index}
                  onCopy={handleCopyMessage}
                  onBranch={handleBranchChat}
                  onExport={handleExportToNote}
                />

                {/* Citation sources panel for assistant messages with sources */}
                {message.role === "assistant" && message.sources && message.sources.length > 0 && (
                  <div className="mt-2 w-full max-w-[80%]">
                    <SourcesPanel
                      sources={message.sources.map((source: any, idx: number) => ({
                        citationNumber: idx + 1,
                        title: source.title || source.fileName || 'Document',
                        page: source.page || source.pageNumber,
                        content: source.content || source.text || '',
                        relevance: source.relevance || source.score
                      }))}
                      highlightedCitation={highlightedCitation}
                      onSourceClick={highlightCitation}
                    />
                  </div>
                )}
              </div>
            ))}

            {isLoading && (
              <div className="flex justify-start">
                <div className="rounded-lg">
                  <ChatLoader isStreaming={isStreaming} />
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </>
        )}
      </div>

      {/* Input area */}
      <div className="border-t border-gray-200 dark:border-gray-700 p-4 bg-white dark:bg-gray-900">
        <div className="flex flex-col gap-3">
          {/* Model selector row (logos + name) */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="relative">
                <button
                  onClick={() => setModelDropdownOpen((s) => !s)}
                  className="flex items-center gap-2 px-3 py-1 rounded-full border border-gray-200 dark:border-gray-700 hover:shadow-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100"
                  aria-haspopup="listbox"
                  aria-expanded={modelDropdownOpen}
                >
                  <span className="text-lg">{selectedModel.logo}</span>
                  <span className="text-sm font-medium">{selectedModel.label}</span>
                  <svg className="w-4 h-4 ml-1 text-gray-500" viewBox="0 0 20 20" fill="currentColor">
                    <path fillRule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 10.94l3.71-3.71a.75.75 0 111.06 1.06l-4.24 4.24a.75.75 0 01-1.06 0L5.21 8.29a.75.75 0 01.02-1.06z" clipRule="evenodd" />
                  </svg>
                </button>

                {modelDropdownOpen && (
                  <div className="absolute z-20 mt-2 w-56 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg shadow-md overflow-hidden">
                    <ul role="listbox" className="max-h-56 overflow-auto">
                      {models.map((m: any) => (
                        <li
                          key={m.id}
                          role="option"
                          aria-selected={selectedModel.id === m.id}
                          onClick={() => {
                            setSelectedModel(m);
                            setModelDropdownOpen(false);
                          }}
                          className="flex items-center gap-3 px-3 py-2 hover:bg-gray-50 dark:hover:bg-gray-700 cursor-pointer text-gray-900 dark:text-gray-100"
                        >
                          <div className="w-8 h-8 rounded-full bg-gray-100 dark:bg-gray-700 flex items-center justify-center text-sm">
                            {m.logo}
                          </div>
                          <div className="flex-1 text-sm">
                            <div className="font-medium">{m.label}</div>
                            <div className="text-xs text-gray-400 dark:text-gray-500">{m.tier}</div>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
              <div className="text-xs text-gray-500">Model — choose one to run the query</div>
            </div>

            {/* Canvas ID removed */}
          </div>

          <div className="relative">
            <textarea
              ref={textareaRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={
                formattedMessages.length === 0
                  ? "Start typing to ask about your documents or general questions..."
                  : "Type your message... (Shift+Enter for new line)"
              }
              disabled={isLoading}
              className="w-full pl-4 pr-12 py-3 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-lg text-sm text-gray-900 dark:text-gray-100 placeholder-gray-400 dark:placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-gray-400 dark:focus:ring-gray-500 focus:border-transparent resize-none"
              rows={1}
              style={{ maxHeight: "200px" }}
            />
            <button
              onClick={() => {
                console.log('🖱️ ExpandedChat: Send button clicked', { model: selectedModel.id });
                handleSend();
              }}
              disabled={!input.trim() || isLoading}
              className="absolute bottom-3 right-3 p-2 bg-black dark:bg-gray-700 text-white rounded-lg hover:bg-gray-800 dark:hover:bg-gray-600 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isLoading ? (
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
              ) : (
                <svg
                  className="w-4 h-4"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M5 10l7-7m0 0l7 7m-7-7v18"
                  />
                </svg>
              )}
            </button>
          </div>

          {/* Sync message removed */}
        </div>
      </div>
    </div>
  );
}
