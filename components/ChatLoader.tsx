import React, { useState, useEffect } from 'react';
import styles from './ChatLoader.module.css';

interface ChatLoaderProps {
    isStreaming?: boolean;
}

export const ChatLoader = ({ isStreaming = false }: ChatLoaderProps) => {
    const [dots, setDots] = useState('');

    useEffect(() => {
        const interval = setInterval(() => {
            setDots(prev => prev.length >= 3 ? '' : prev + '.');
        }, 500);
        return () => clearInterval(interval);
    }, []);

    return (
        <div className="flex items-center p-2">
            <div className={styles.spinner}></div>
            <span className="text-sm text-gray-500 font-medium tracking-wide">
                {isStreaming ? 'Serving' : 'Thinking'}{dots}
            </span>
        </div>
    );
};
