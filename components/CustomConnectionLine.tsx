import React from 'react';
import { ConnectionLineComponentProps, getSmoothStepPath } from 'reactflow';

export const CustomConnectionLine = ({
    fromX,
    fromY,
    fromPosition,
    toX,
    toY,
    toPosition,
    connectionStatus,
}: ConnectionLineComponentProps) => {
    const [edgePath] = getSmoothStepPath({
        sourceX: fromX,
        sourceY: fromY,
        sourcePosition: fromPosition,
        targetX: toX,
        targetY: toY,
        targetPosition: toPosition,
    });

    // Default color (gray-400 equivalent)
    let strokeColor = '#9CA3AF';

    // Valid connection -> Green (The Road)
    if (connectionStatus === 'valid') {
        strokeColor = '#10b981';
    }
    // Invalid connection -> Red
    else if (connectionStatus === 'invalid') {
        strokeColor = '#ef4444';
    }

    return (
        <g>
            {/* The Road (Connection Line) */}
            <path
                id="active-connection-path"
                fill="none"
                stroke={strokeColor}
                strokeWidth={3}
                className={connectionStatus === 'valid' ? '' : 'animated'}
                d={edgePath}
            />

            {/* Animated Arrow Flow for Valid Connections */}
            {/* Arrows are Pink (#ec4899), HUGE (40px), centered on the road */}
            {connectionStatus === 'valid' && (
                <text>
                    <textPath
                        href="#active-connection-path"
                        startOffset="0"
                        dominantBaseline="middle"
                        style={{ fill: '#ec4899', fontSize: '40px', fontWeight: '900', userSelect: 'none', pointerEvents: 'none' }}
                    >
                        {/* Infinite repeating pattern - Increased count to 500 to cover very long distances */}
                        {Array(500).fill('›').join('               ')}
                        <animate
                            attributeName="startOffset"
                            from="-100%"
                            to="0%"
                            dur="3s"
                            repeatCount="indefinite"
                        />
                    </textPath>
                </text>
            )}

            <circle
                cx={toX}
                cy={toY}
                fill="#fff"
                r={3}
                stroke={strokeColor}
                strokeWidth={1.5}
            />
        </g>
    );
};
