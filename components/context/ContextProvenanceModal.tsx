import React, { useEffect, useState } from 'react';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Loader2, Brain, FileText, Share2, CheckCircle, XCircle, AlertCircle } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';

interface ContextProvenanceModalProps {
    isOpen: boolean;
    onClose: () => void;
    queryId: string | null;
}

interface ProvenanceData {
    queryId: string;
    timestamp: string;
    query: string;
    intent: string;
    confidence: number;
    contextNodes: Array<{
        nodeId: string;
        nodeType: string;
        label: string;
        decision: 'INCLUDE_FULL' | 'INCLUDE_SUMMARY' | 'IGNORE';
        reasoning: string;
        score: number;
        depth: number;
        snippet?: string;
    }>;
    traversalMetadata: {
        radius: number;
        nodesVisited: number;
        nodesIncluded: number;
    };
    fusionWeights: {
        memory: number;
        documents: number;
        graph: number;
    };
    totalTokens: number;
    retrievalTimeMs: number;
}

export function ContextProvenanceModal({
    isOpen,
    onClose,
    queryId,
}: ContextProvenanceModalProps) {
    const [data, setData] = useState<ProvenanceData | null>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (isOpen && queryId) {
            fetchProvenanceData(queryId);
        } else {
            setData(null);
            setError(null);
        }
    }, [isOpen, queryId]);

    const fetchProvenanceData = async (id: string) => {
        setLoading(true);
        setError(null);
        try {
            const response = await fetch(`/api/context/provenance/${id}`);
            if (!response.ok) {
                throw new Error('Failed to fetch provenance data');
            }
            const result = await response.json();
            setData(result);
        } catch (err) {
            console.error(err);
            setError('Could not load context details.');
        } finally {
            setLoading(false);
        }
    };

    const getDecisionIcon = (decision: string) => {
        switch (decision) {
            case 'INCLUDE_FULL':
                return <CheckCircle className="w-4 h-4 text-green-500" />;
            case 'INCLUDE_SUMMARY':
                return <AlertCircle className="w-4 h-4 text-yellow-500" />;
            case 'IGNORE':
                return <XCircle className="w-4 h-4 text-red-500" />;
            default:
                return <div className="w-4 h-4" />;
        }
    };

    return (
        <Dialog open={isOpen} onOpenChange={(open: boolean) => !open && onClose()}>
            <DialogContent className="max-w-4xl h-[80vh] flex flex-col">
                <DialogHeader>
                    <DialogTitle>Context Provenance</DialogTitle>
                    <DialogDescription>
                        Details on how context was retrieved and fused for this response.
                    </DialogDescription>
                </DialogHeader>

                {loading ? (
                    <div className="flex-1 flex items-center justify-center">
                        <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
                    </div>
                ) : error ? (
                    <div className="flex-1 flex items-center justify-center text-red-500">
                        {error}
                    </div>
                ) : data ? (
                    <div className="flex-1 flex flex-col min-h-0 gap-4">
                        {/* Header Stats */}
                        <div className="grid grid-cols-4 gap-4">
                            <Card>
                                <CardHeader className="p-4 pb-2">
                                    <CardTitle className="text-sm font-medium text-muted-foreground">Intent</CardTitle>
                                </CardHeader>
                                <CardContent className="p-4 pt-0">
                                    <div className="text-2xl font-bold">{data.intent}</div>
                                    <div className="text-xs text-muted-foreground">
                                        {Math.round(data.confidence * 100)}% confidence
                                    </div>
                                </CardContent>
                            </Card>
                            <Card>
                                <CardHeader className="p-4 pb-2">
                                    <CardTitle className="text-sm font-medium text-muted-foreground">Tokens</CardTitle>
                                </CardHeader>
                                <CardContent className="p-4 pt-0">
                                    <div className="text-2xl font-bold">{data.totalTokens}</div>
                                    <div className="text-xs text-muted-foreground">Total context size</div>
                                </CardContent>
                            </Card>
                            <Card>
                                <CardHeader className="p-4 pb-2">
                                    <CardTitle className="text-sm font-medium text-muted-foreground">Latency</CardTitle>
                                </CardHeader>
                                <CardContent className="p-4 pt-0">
                                    <div className="text-2xl font-bold">{data.retrievalTimeMs}ms</div>
                                    <div className="text-xs text-muted-foreground">Retrieval time</div>
                                </CardContent>
                            </Card>
                            <Card>
                                <CardHeader className="p-4 pb-2">
                                    <CardTitle className="text-sm font-medium text-muted-foreground">Fusion</CardTitle>
                                </CardHeader>
                                <CardContent className="p-4 pt-0 flex gap-2 items-center">
                                    <div className="flex flex-col items-center">
                                        <Brain className="w-4 h-4 text-purple-400" />
                                        <span className="text-xs">{data.fusionWeights?.memory?.toFixed(1) || 0}</span>
                                    </div>
                                    <div className="flex flex-col items-center">
                                        <FileText className="w-4 h-4 text-blue-400" />
                                        <span className="text-xs">{data.fusionWeights?.documents?.toFixed(1) || 0}</span>
                                    </div>
                                    <div className="flex flex-col items-center">
                                        <Share2 className="w-4 h-4 text-pink-400" />
                                        <span className="text-xs">{data.fusionWeights?.graph?.toFixed(1) || 0}</span>
                                    </div>
                                </CardContent>
                            </Card>
                        </div>

                        <Tabs defaultValue="nodes" className="flex-1 flex flex-col min-h-0">
                            <TabsList>
                                <TabsTrigger value="nodes">Selected Nodes</TabsTrigger>
                                <TabsTrigger value="query">Query Details</TabsTrigger>
                                <TabsTrigger value="traversal">Graph Traversal</TabsTrigger>
                            </TabsList>

                            <TabsContent value="nodes" className="flex-1 min-h-0">
                                <ScrollArea className="h-full pr-4">
                                    <div className="space-y-4">
                                        {data.contextNodes && data.contextNodes.length > 0 ? (
                                            data.contextNodes.map((node) => (
                                                <div key={node.nodeId} className="border rounded-lg p-4 space-y-2">
                                                    <div className="flex items-center justify-between">
                                                        <div className="flex items-center gap-2">
                                                            {getDecisionIcon(node.decision)}
                                                            <span className="font-semibold">{node.label || 'Untitled Node'}</span>
                                                            <Badge variant="outline">{node.nodeType}</Badge>
                                                        </div>
                                                        <div className="text-sm text-muted-foreground">
                                                            Score: {node.score.toFixed(2)} | Depth: {node.depth}
                                                        </div>
                                                    </div>
                                                    <div className="text-sm text-muted-foreground bg-muted/50 p-2 rounded">
                                                        <span className="font-medium text-foreground">Reasoning: </span>
                                                        {node.reasoning}
                                                    </div>
                                                    {node.snippet && (
                                                        <div className="text-xs text-muted-foreground font-mono bg-muted p-2 rounded">
                                                            {node.snippet}
                                                        </div>
                                                    )}
                                                </div>
                                            ))
                                        ) : (
                                            <div className="text-center text-muted-foreground py-8">
                                                No graph nodes were included in this context.
                                            </div>
                                        )}
                                    </div>
                                </ScrollArea>
                            </TabsContent>

                            <TabsContent value="query" className="flex-1 min-h-0">
                                <div className="space-y-4 p-4 border rounded-lg">
                                    <div>
                                        <h4 className="font-medium mb-1">Original Query</h4>
                                        <p className="text-sm text-muted-foreground bg-muted p-3 rounded-md">
                                            {data.query}
                                        </p>
                                    </div>
                                    <Separator />
                                    <div>
                                        <h4 className="font-medium mb-1">Intent Classification</h4>
                                        <div className="flex items-center gap-2">
                                            <Badge>{data.intent}</Badge>
                                            <span className="text-sm text-muted-foreground">
                                                Confidence: {data.confidence}
                                            </span>
                                        </div>
                                    </div>
                                </div>
                            </TabsContent>

                            <TabsContent value="traversal" className="flex-1 min-h-0">
                                <div className="space-y-4 p-4 border rounded-lg">
                                    <div className="grid grid-cols-3 gap-4">
                                        <div className="text-center p-4 bg-muted/30 rounded-lg">
                                            <div className="text-2xl font-bold">{data.traversalMetadata?.radius || 0}</div>
                                            <div className="text-xs text-muted-foreground">Search Radius</div>
                                        </div>
                                        <div className="text-center p-4 bg-muted/30 rounded-lg">
                                            <div className="text-2xl font-bold">{data.traversalMetadata?.nodesVisited || 0}</div>
                                            <div className="text-xs text-muted-foreground">Nodes Visited</div>
                                        </div>
                                        <div className="text-center p-4 bg-muted/30 rounded-lg">
                                            <div className="text-2xl font-bold">{data.traversalMetadata?.nodesIncluded || 0}</div>
                                            <div className="text-xs text-muted-foreground">Nodes Included</div>
                                        </div>
                                    </div>
                                    <div className="text-sm text-muted-foreground text-center mt-4">
                                        Graph visualization coming soon...
                                    </div>
                                </div>
                            </TabsContent>
                        </Tabs>
                    </div>
                ) : (
                    <div className="flex-1 flex items-center justify-center text-muted-foreground">
                        No data available.
                    </div>
                )}
            </DialogContent>
        </Dialog>
    );
}
