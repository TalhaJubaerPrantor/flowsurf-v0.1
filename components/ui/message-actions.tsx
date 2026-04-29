import { useState, useEffect } from 'react';
import { Copy, GitBranch, Check, Pin } from 'lucide-react';

interface MessageActionsProps {
  message: any;
  messageIndex: number;
  onCopy: (content: string) => Promise<void>;
  onBranch: (messageIndex: number) => void;
  onExport: (content: string) => void;
  onPin?: (message: any) => void;
  isPinned?: boolean;
}

export function MessageActions({ message, messageIndex, onCopy, onBranch, onExport, onPin, isPinned }: MessageActionsProps) {
  const [copyState, setCopyState] = useState<'idle' | 'copying' | 'copied'>('idle');
  const [branchState, setBranchState] = useState<'idle' | 'branching' | 'branched'>('idle');
  const [exportState, setExportState] = useState<'idle' | 'exporting' | 'exported'>('idle');
  const [pinState, setPinState] = useState<'idle' | 'pinning' | 'pinned'>('idle');

  // Reset states after timeout
  useEffect(() => {
    if (copyState === 'copied') {
      const timer = setTimeout(() => setCopyState('idle'), 2000);
      return () => clearTimeout(timer);
    }
  }, [copyState]);

  useEffect(() => {
    if (branchState === 'branched') {
      const timer = setTimeout(() => setBranchState('idle'), 2000);
      return () => clearTimeout(timer);
    }
  }, [branchState]);

  useEffect(() => {
    if (exportState === 'exported') {
      const timer = setTimeout(() => setExportState('idle'), 2000);
      return () => clearTimeout(timer);
    }
  }, [exportState]);

  useEffect(() => {
    if (pinState === 'pinned') {
      const timer = setTimeout(() => setPinState('idle'), 2000);
      return () => clearTimeout(timer);
    }
  }, [pinState]);

  const handleCopy = async () => {
    if (copyState !== 'idle') return;

    setCopyState('copying');
    try {
      await onCopy(message.content);
      setCopyState('copied');
    } catch {
      setCopyState('idle');
    }
  };

  const handleBranch = () => {
    if (branchState !== 'idle') return;

    setBranchState('branching');
    onBranch(messageIndex);
    setBranchState('branched');
  };

  const handleExport = () => {
    if (exportState !== 'idle') return;

    setExportState('exporting');
    onExport(message.content);
    setExportState('exported');
  };

  const handlePin = () => {
    if (pinState !== 'idle' || !onPin || isPinned) return;

    setPinState('pinning');
    onPin(message);
    setPinState('pinned');
  };

  const getButtonStyles = (state: 'idle' | 'copying' | 'copied' | 'branching' | 'branched' | 'exporting' | 'exported' | 'pinning' | 'pinned') => {
    const baseStyles = "group/btn flex items-center gap-2 px-2 py-1.5 rounded-md shadow-sm transition-all duration-150 text-sm";

    if (state === 'idle') {
      return `${baseStyles} bg-white/90 dark:bg-gray-700/90 hover:bg-gray-100 dark:hover:bg-gray-600 text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-gray-100`;
    } else if (state === 'copying' || state === 'branching' || state === 'exporting' || state === 'pinning') {
      return `${baseStyles} bg-gray-100 dark:bg-gray-600 text-gray-400 dark:text-gray-400 cursor-not-allowed`;
    } else {
      // success states (copied, branched, exported, pinned)
      return `${baseStyles} bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400`;
    }
  };

  const getButtonTitle = (type: 'copy' | 'branch' | 'export' | 'pin', state: any) => {
    if (type === 'copy') {
      if (state === 'copying') return 'Copying...';
      if (state === 'copied') return 'Copied!';
      return 'Copy message';
    } else if (type === 'branch') {
      if (state === 'branching') return 'Branching...';
      if (state === 'branched') return 'Branched!';
      return 'Branch conversation';
    } else if (type === 'pin') {
      if (state === 'pinning') return 'Pinning...';
      if (state === 'pinned') return 'Pinned!';
      return 'Pin to PDF';
    } else {
      if (state === 'exporting') return 'Exporting...';
      if (state === 'exported') return 'Exported!';
      return 'Export to note';
    }
  };

  const getIcon = (type: 'copy' | 'branch' | 'export' | 'pin', state: any) => {
    const baseSize = 16;
    const className = "flex-shrink-0";

    if (type === 'copy') {
      if (state === 'copied') {
        return <Check size={baseSize} className={className} />;
      }
      return <Copy size={baseSize} className={className} />;
    } else if (type === 'branch') {
      if (state === 'branched') {
        return <Check size={baseSize} className={className} />;
      }
      return <GitBranch size={baseSize} className={className} />;
    } else if (type === 'pin') {
      if (state === 'pinned') {
        return <Check size={baseSize} className={className} />;
      }
      return <Pin size={baseSize} className={className} />;
    } else {
      if (state === 'exported') {
        return <Check size={baseSize} className={className} />;
      }
      return (
        <svg className={`w-4 h-4 ${className}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
        </svg>
      );
    }
  };

  const getButtonText = (type: 'copy' | 'branch' | 'export' | 'pin', state: any) => {
    if (type === 'copy') {
      if (state === 'copying') return 'Copying...';
      if (state === 'copied') return 'Copied!';
      return 'Copy';
    } else if (type === 'branch') {
      if (state === 'branching') return 'Branching...';
      if (state === 'branched') return 'Branched!';
      return 'Branch';
    } else if (type === 'pin') {
      if (state === 'pinning') return 'Pinning...';
      if (state === 'pinned') return 'Pinned!';
      return 'Pin to PDF';
    } else {
      if (state === 'exporting') return 'Exporting...';
      if (state === 'exported') return 'Exported!';
      return 'Export';
    }
  };

  return (
    <div className="flex gap-2 mt-2 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
      {/* Copy button - shown for all messages */}
      <button
        onClick={handleCopy}
        className={getButtonStyles(copyState)}
        title={getButtonTitle('copy', copyState)}
        disabled={copyState !== 'idle'}
      >
        {getIcon('copy', copyState)}
        <span className="max-w-0 overflow-hidden whitespace-nowrap group-hover/btn:max-w-xs transition-all duration-200">
          {getButtonText('copy', copyState)}
        </span>
      </button>

      {/* Branch, Export, and Pin buttons - only shown for assistant messages */}
      {message.role === "assistant" && (
        <>
          <button
            onClick={handleBranch}
            className={getButtonStyles(branchState)}
            title={getButtonTitle('branch', branchState)}
            disabled={branchState !== 'idle'}
          >
            {getIcon('branch', branchState)}
            <span className="max-w-0 overflow-hidden whitespace-nowrap group-hover/btn:max-w-xs transition-all duration-200">
              {getButtonText('branch', branchState)}
            </span>
          </button>
          <button
            onClick={handleExport}
            className={getButtonStyles(exportState)}
            title={getButtonTitle('export', exportState)}
            disabled={exportState !== 'idle'}
          >
            {getIcon('export', exportState)}
            <span className="max-w-0 overflow-hidden whitespace-nowrap group-hover/btn:max-w-xs transition-all duration-200">
              {getButtonText('export', exportState)}
            </span>
          </button>
          {/* Pin button - only show if onPin is provided */}
          {onPin && (
            <button
              onClick={handlePin}
              className={isPinned ? getButtonStyles('copied') : getButtonStyles(pinState)}
              title={isPinned ? 'Already pinned to PDF' : getButtonTitle('pin', pinState)}
              disabled={pinState !== 'idle' || isPinned}
            >
              {getIcon('pin', isPinned ? 'pinned' : pinState)}
              <span className="max-w-0 overflow-hidden whitespace-nowrap group-hover/btn:max-w-xs transition-all duration-200">
                {isPinned ? 'Pinned' : getButtonText('pin', pinState)}
              </span>
            </button>
          )}
        </>
      )}
    </div>
  );
}