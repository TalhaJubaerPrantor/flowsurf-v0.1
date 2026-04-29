"use client";

import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
    Brain,
    Trash2,
    Search,
    Filter,
    Lightbulb,
    Heart,
    Link as LinkIcon,
    Activity,
    Clock,
    Calendar
} from "lucide-react";
import { formatDistanceToNow } from "date-fns";

// Types matching the database
interface Memory {
    id: string;
    content: string;
    memory_type: 'fact' | 'preference' | 'question' | 'connection' | 'reflection';
    confidence_score: number;
    created_at: string;
    last_accessed_at?: string;
    usage_count: number;
    status: 'active' | 'archived' | 'deleted';
}

export default function MemoryVaultPage() {
    const [memories, setMemories] = useState<Memory[]>([]);
    const [loading, setLoading] = useState(true);
    const [filter, setFilter] = useState<string>("all");
    const [searchQuery, setSearchQuery] = useState("");
    const [_deletingId, setDeletingId] = useState<string | null>(null);

    // Fetch memories on mount
    useEffect(() => {
        fetchMemories();
    }, []);

    const fetchMemories = async () => {
        setLoading(true);
        try {
            const res = await fetch("/api/memory"); // Fetch all active memories
            const data = await res.json();
            if (data.memories) {
                setMemories(data.memories);
            }
        } catch (error) {
            console.error("Failed to fetch memories:", error);
        } finally {
            setLoading(false);
        }
    };

    const handleDelete = async (id: string) => {
        if (!confirm("Are you sure you want to forget this memory?")) return;

        setDeletingId(id);

        // Optimistic update
        const previousMemories = [...memories];
        setMemories(memories.filter((m) => m.id !== id));

        try {
            const res = await fetch(`/api/memory/${id}`, { method: "DELETE" });
            if (!res.ok) throw new Error("Failed to delete");
        } catch (error) {
            console.error("Delete failed:", error);
            alert("Failed to delete memory. It has been restored.");
            setMemories(previousMemories); // Rollback
        } finally {
            setDeletingId(null);
        }
    };

    // Filter Logic
    const filteredMemories = memories.filter((memory) => {
        const matchesType = filter === "all" || memory.memory_type === filter;
        const matchesSearch = memory.content.toLowerCase().includes(searchQuery.toLowerCase());
        return matchesType && matchesSearch;
    });

    // Calculate stats
    const stats = {
        total: memories.length,
        facts: memories.filter(m => m.memory_type === 'fact').length,
        preferences: memories.filter(m => m.memory_type === 'preference').length,
    };

    return (
        <div className="min-h-screen bg-gray-50/50 dark:bg-zinc-900/50 p-6 md:p-12 font-sans">
            <div className="max-w-5xl mx-auto space-y-8">

                {/* HEADER */}
                <header className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div>
                        <h1 className="text-3xl font-bold text-gray-900 dark:text-zinc-100 flex items-center gap-3">
                            <Brain className="w-8 h-8 text-indigo-500" />
                            Memory Vault
                        </h1>
                        <p className="text-gray-500 dark:text-zinc-400 mt-1">
                            Your AI&apos;s long-term knowledge about you.
                        </p>
                    </div>

                    <div className="flex gap-4 text-sm text-gray-600 dark:text-zinc-400">
                        <div className="bg-white dark:bg-zinc-800 px-4 py-2 rounded-lg border border-gray-200 dark:border-zinc-700 shadow-sm">
                            <span className="block text-xs uppercase tracking-wider text-gray-400 font-semibold">Total Memories</span>
                            <span className="text-xl font-bold text-gray-900 dark:text-zinc-100">{stats.total}</span>
                        </div>
                    </div>
                </header>

                {/* CONTROLS */}
                <div className="flex flex-col md:flex-row gap-4 items-center justify-between sticky top-4 z-10 bg-gray-50/80 dark:bg-zinc-900/80 backdrop-blur-md p-2 rounded-xl -mx-2">

                    {/* Tabs */}
                    <div className="flex gap-1 bg-gray-200 dark:bg-zinc-800 p-1 rounded-lg self-start md:self-auto overflow-x-auto max-w-full">
                        {[
                            { id: 'all', label: 'All', icon: Filter },
                            { id: 'fact', label: 'Facts', icon: Lightbulb },
                            { id: 'preference', label: 'Preferences', icon: Heart },
                            { id: 'connection', label: 'Connections', icon: LinkIcon },
                        ].map((tab) => (
                            <button
                                key={tab.id}
                                onClick={() => setFilter(tab.id)}
                                className={`
                  flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium transition-all
                  ${filter === tab.id
                                        ? 'bg-white dark:bg-zinc-700 text-indigo-600 dark:text-indigo-400 shadow-sm'
                                        : 'text-gray-600 dark:text-zinc-400 hover:bg-gray-200/50 dark:hover:bg-zinc-700/50'}
                `}
                            >
                                <tab.icon className="w-4 h-4" />
                                {tab.label}
                            </button>
                        ))}
                    </div>

                    {/* Search */}
                    <div className="relative w-full md:w-64">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                        <input
                            type="text"
                            placeholder="Search memories..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            className="w-full pl-9 pr-4 py-2 rounded-lg border border-gray-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-sm focus:ring-2 focus:ring-indigo-500 focus:border-transparent outline-none transition-all"
                        />
                    </div>
                </div>

                {/* GRID */}
                {loading ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 animate-pulse">
                        {[1, 2, 3].map((i) => (
                            <div key={i} className="h-32 bg-gray-200 dark:bg-zinc-800 rounded-xl" />
                        ))}
                    </div>
                ) : (
                    <motion.div layout className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                        <AnimatePresence mode="popLayout">
                            {filteredMemories.map((memory) => (
                                <MemoryCard
                                    key={memory.id}
                                    memory={memory}
                                    onDelete={handleDelete}
                                />
                            ))}
                        </AnimatePresence>

                        {filteredMemories.length === 0 && (
                            <motion.div
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                className="col-span-full flex flex-col items-center justify-center p-12 text-center text-gray-400"
                            >
                                <div className="w-16 h-16 bg-gray-100 dark:bg-zinc-800 rounded-full flex items-center justify-center mb-4">
                                    <Brain className="w-8 h-8 opacity-50" />
                                </div>
                                <p className="text-lg font-medium text-gray-600 dark:text-zinc-300">No memories found</p>
                                <p className="text-sm">Try asking the AI to remember something about you!</p>
                            </motion.div>
                        )}
                    </motion.div>
                )}
            </div>
        </div>
    );
}

function MemoryCard({ memory, onDelete }: { memory: Memory; onDelete: (id: string) => void }) {
    const typeColors = {
        fact: "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-900/20 dark:text-blue-300 dark:border-blue-800",
        preference: "bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-900/20 dark:text-purple-300 dark:border-purple-800",
        question: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-900/20 dark:text-amber-300 dark:border-amber-800",
        connection: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-900/20 dark:text-emerald-300 dark:border-emerald-800",
        reflection: "bg-gray-50 text-gray-700 border-gray-200 dark:bg-gray-900/20 dark:text-gray-300 dark:border-gray-800",
    };

    const colorClass = typeColors[memory.memory_type] || typeColors.reflection;

    return (
        <motion.div
            layout
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.2 } }}
            className="group relative bg-white dark:bg-zinc-800 rounded-xl p-5 border border-gray-200 dark:border-zinc-700 shadow-sm hover:shadow-md transition-all hover:border-indigo-300 dark:hover:border-indigo-700"
        >
            <div className="flex justify-between items-start mb-3">
                <span className={`text-[10px] uppercase font-bold px-2 py-1 rounded-md border ${colorClass}`}>
                    {memory.memory_type}
                </span>
                <span className="text-xs text-gray-400 tabular-nums">
                    {memory.confidence_score}% conf.
                </span>
            </div>

            <p className="text-gray-800 dark:text-zinc-200 font-medium leading-relaxed">
                {memory.content}
            </p>

            <div className="mt-4 flex items-center justify-between pt-4 border-t border-gray-100 dark:border-zinc-700/50">
                <div className="flex gap-4 text-xs text-gray-400">
                    <span className="flex items-center gap-1" title="Created">
                        <Calendar className="w-3 h-3" />
                        {formatDistanceToNow(new Date(memory.created_at), { addSuffix: true })}
                    </span>

                    {memory.usage_count > 0 && (
                        <span className="flex items-center gap-1" title="Times used in conversation">
                            <Activity className="w-3 h-3" />
                            {memory.usage_count}
                        </span>
                    )}

                    {memory.last_accessed_at && Math.abs(new Date(memory.last_accessed_at).getTime() - new Date(memory.created_at).getTime()) > 60000 && (
                        <span className="flex items-center gap-1" title="Last used">
                            <Clock className="w-3 h-3" />
                            {formatDistanceToNow(new Date(memory.last_accessed_at), { addSuffix: true })}
                        </span>
                    )}
                </div>

                <button
                    onClick={() => onDelete(memory.id)}
                    className="opacity-0 group-hover:opacity-100 transition-opacity p-2 text-gray-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-full"
                    title="Forget this memory"
                >
                    <Trash2 className="w-4 h-4" />
                </button>
            </div>
        </motion.div>
    );
}
