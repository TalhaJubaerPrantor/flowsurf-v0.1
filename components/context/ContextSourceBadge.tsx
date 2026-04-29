import React from 'react';
import { Brain, FileText, Share2, Info } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
    Tooltip,
    TooltipContent,
    TooltipProvider,
    TooltipTrigger,
} from '@/components/ui/tooltip';

export type ContextSource = 'memory' | 'documents' | 'graph';

interface ContextSourceBadgeProps {
    sources: ContextSource[];
    confidence: number;
    onClick?: () => void;
    className?: string;
}

export function ContextSourceBadge({
    sources,
    confidence,
    onClick,
    className,
}: ContextSourceBadgeProps) {
    // Determine color based on confidence
    const getConfidenceColor = (score: number) => {
        if (score >= 0.8) return 'text-green-500';
        if (score >= 0.5) return 'text-yellow-500';
        return 'text-red-500';
    };

    const hasSource = (source: ContextSource) => sources.includes(source);

    return (
        <div
            className={cn(
                'flex items-center gap-2 px-2 py-1 rounded-full bg-secondary/50 border border-border/50 text-xs cursor-pointer hover:bg-secondary transition-colors',
                className
            )}
            onClick={onClick}
        >
            <div className="flex items-center gap-1.5">
                <TooltipProvider>
                    {hasSource('memory') && (
                        <Tooltip>
                            <TooltipTrigger>
                                <Brain className="w-3 h-3 text-purple-400" />
                            </TooltipTrigger>
                            <TooltipContent>Using Long-term Memory</TooltipContent>
                        </Tooltip>
                    )}

                    {hasSource('documents') && (
                        <Tooltip>
                            <TooltipTrigger>
                                <FileText className="w-3 h-3 text-blue-400" />
                            </TooltipTrigger>
                            <TooltipContent>Using Document Context</TooltipContent>
                        </Tooltip>
                    )}

                    {hasSource('graph') && (
                        <Tooltip>
                            <TooltipTrigger>
                                <Share2 className="w-3 h-3 text-pink-400" />
                            </TooltipTrigger>
                            <TooltipContent>Using Graph Context</TooltipContent>
                        </Tooltip>
                    )}
                </TooltipProvider>
            </div>

            <div className="w-px h-3 bg-border" />

            <div className="flex items-center gap-1">
                <span className={cn('font-medium', getConfidenceColor(confidence))}>
                    {Math.round(confidence * 100)}%
                </span>
                <span className="text-muted-foreground">confidence</span>
            </div>

            <Info className="w-3 h-3 text-muted-foreground ml-1" />
        </div>
    );
}
