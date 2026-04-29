import React from 'react';
import { Slider } from '@/components/ui/slider';
import { Label } from '@/components/ui/label';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

interface EdgeWeightControlsProps {
    weight: number;
    onWeightChange: (weight: number) => void;
    edgeType?: string;
    onEdgeTypeChange?: (type: string) => void;
    className?: string;
}

export function EdgeWeightControls({
    weight,
    onWeightChange,
    edgeType,
    onEdgeTypeChange,
    className,
}: EdgeWeightControlsProps) {
    return (
        <Card className={className}>
            <CardHeader className="p-4 pb-2">
                <CardTitle className="text-sm font-medium">Connection Strength</CardTitle>
            </CardHeader>
            <CardContent className="p-4 pt-2 space-y-4">
                <div className="space-y-2">
                    <div className="flex justify-between text-xs text-muted-foreground">
                        <span>Weak</span>
                        <span>Strong</span>
                    </div>
                    <Slider
                        value={[weight]}
                        min={0}
                        max={1}
                        step={0.1}
                        onValueChange={(vals) => onWeightChange(vals[0])}
                        className="[&_.bg-primary]:bg-blue-500"
                    />
                    <div className="text-right text-xs font-medium">{weight.toFixed(1)}</div>
                </div>

                {onEdgeTypeChange && (
                    <div className="space-y-2">
                        <Label className="text-xs">Relationship Type</Label>
                        <Select value={edgeType} onValueChange={onEdgeTypeChange}>
                            <SelectTrigger className="h-8 text-xs">
                                <SelectValue placeholder="Select type" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="default">Default</SelectItem>
                                <SelectItem value="user_link">Manual Link</SelectItem>
                                <SelectItem value="semantic">Semantic</SelectItem>
                                <SelectItem value="temporal">Temporal</SelectItem>
                                <SelectItem value="priority">Priority</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>
                )}
            </CardContent>
        </Card>
    );
}
