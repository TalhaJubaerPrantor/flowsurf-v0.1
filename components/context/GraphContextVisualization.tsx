import React, { useMemo } from 'react';
import ReactFlow, {
    Node,
    Edge,
    Background,
    Controls,
    Handle,
    Position,
    MarkerType,
} from 'reactflow';
import 'reactflow/dist/style.css';
import { cn } from '@/lib/utils';

interface GraphContextVisualizationProps {
    nodes: Array<{
        nodeId: string;
        label: string;
        nodeType: string;
        depth: number;
        score: number;
        decision: string;
    }>;
    seedNodeId: string;
    className?: string;
}

// Custom node for visualization
const VisNode = ({ data }: { data: any }) => {
    return (
        <div
            className={cn(
                'px-3 py-2 rounded-md border shadow-sm text-xs min-w-[100px] text-center',
                data.isSeed
                    ? 'bg-primary text-primary-foreground border-primary'
                    : data.decision === 'INCLUDE_FULL'
                        ? 'bg-green-100 border-green-300 text-green-900 dark:bg-green-900/30 dark:border-green-700 dark:text-green-100'
                        : data.decision === 'INCLUDE_SUMMARY'
                            ? 'bg-yellow-100 border-yellow-300 text-yellow-900 dark:bg-yellow-900/30 dark:border-yellow-700 dark:text-yellow-100'
                            : 'bg-muted border-border text-muted-foreground opacity-70'
            )}
        >
            <Handle type="target" position={Position.Top} className="!bg-muted-foreground" />
            <div className="font-medium truncate">{data.label}</div>
            <div className="text-[10px] opacity-80 mt-1">
                Score: {data.score.toFixed(2)}
            </div>
            <Handle type="source" position={Position.Bottom} className="!bg-muted-foreground" />
        </div>
    );
};

const nodeTypes = {
    visNode: VisNode,
};

export function GraphContextVisualization({
    nodes,
    seedNodeId,
    className,
}: GraphContextVisualizationProps) {
    // Transform data into React Flow nodes and edges
    const { flowNodes, flowEdges } = useMemo(() => {
        if (!nodes || nodes.length === 0) return { flowNodes: [], flowEdges: [] };

        const flowNodes: Node[] = [];
        const flowEdges: Edge[] = [];
        const levelHeight = 100;
        const nodeWidth = 150;

        // Group by depth
        const byDepth: Record<number, typeof nodes> = {};
        nodes.forEach((n) => {
            if (!byDepth[n.depth]) byDepth[n.depth] = [];
            byDepth[n.depth].push(n);
        });

        // Create nodes layout (simple tree-like)
        Object.entries(byDepth).forEach(([depthStr, depthNodes]) => {
            const depth = parseInt(depthStr);
            const totalWidth = depthNodes.length * nodeWidth;
            const startX = -totalWidth / 2;

            depthNodes.forEach((n, index) => {
                flowNodes.push({
                    id: n.nodeId,
                    type: 'visNode',
                    position: {
                        x: startX + index * nodeWidth + Math.random() * 20, // Add slight jitter
                        y: depth * levelHeight,
                    },
                    data: {
                        label: n.label,
                        score: n.score,
                        decision: n.decision,
                        isSeed: n.nodeId === seedNodeId,
                    },
                });

                // Create edges (simplified - connecting to seed or previous level)
                // In a real graph we'd have actual edge data, but here we infer for visualization
                if (depth > 0) {
                    // Find a parent in the previous level (simplified logic)
                    // Ideally we'd pass edge info from the API
                    const parentId = depth === 1 ? seedNodeId : byDepth[depth - 1]?.[0]?.nodeId;

                    if (parentId) {
                        flowEdges.push({
                            id: `e-${parentId}-${n.nodeId}`,
                            source: parentId,
                            target: n.nodeId,
                            type: 'smoothstep',
                            animated: true,
                            style: { stroke: '#94a3b8' },
                            markerEnd: { type: MarkerType.ArrowClosed, color: '#94a3b8' },
                        });
                    }
                }
            });
        });

        return { flowNodes, flowEdges };
    }, [nodes, seedNodeId]);

    return (
        <div className={cn('w-full h-[300px] border rounded-lg bg-background/50', className)}>
            <ReactFlow
                nodes={flowNodes}
                edges={flowEdges}
                nodeTypes={nodeTypes}
                fitView
                attributionPosition="bottom-right"
            >
                <Background color="#888" gap={16} size={1} className="opacity-20" />
                <Controls showInteractive={false} />
            </ReactFlow>
        </div>
    );
}
