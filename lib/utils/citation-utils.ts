/**
 * Citation Utilities
 * 
 * Utilities for parsing and making citations [1], [2], etc. clickable
 * in chat responses. When clicked, highlights the corresponding source.
 */

/**
 * Citation data extracted from response
 */
export interface Citation {
    number: number;
    source?: {
        title?: string;
        file?: string;
        page?: number;
        content?: string;
        relevance?: number;
    };
}

/**
 * Parse citations from HTML content and wrap them in clickable spans
 * 
 * @param html - HTML content with [1], [2] style citations
 * @param onCitationClick - Callback when citation is clicked
 * @returns Modified HTML with clickable citations
 */
export function makeCitationsClickable(html: string): string {
    // Match patterns like [1], [2], [1][2], [1][2][4]
    const citationPattern = /\[(\d+)\]/g;

    return html.replace(citationPattern, (match, number) => {
        return `<span class="citation-link" data-citation="${number}" role="button" tabindex="0" aria-label="View source ${number}">${match}</span>`;
    });
}

/**
 * Extract all citation numbers from content
 */
export function extractCitationNumbers(content: string): number[] {
    const citationPattern = /\[(\d+)\]/g;
    const citations: number[] = [];
    let match;

    while ((match = citationPattern.exec(content)) !== null) {
        const num = parseInt(match[1], 10);
        if (!citations.includes(num)) {
            citations.push(num);
        }
    }

    return citations.sort((a, b) => a - b);
}

/**
 * CSS styles for clickable citations
 * Add this to your global CSS or inject via style tag
 */
export const citationStyles = `
.citation-link {
  color: #3b82f6;
  font-weight: 600;
  cursor: pointer;
  padding: 0 2px;
  border-radius: 2px;
  transition: background-color 0.15s ease, color 0.15s ease;
}

.citation-link:hover {
  background-color: #3b82f6;
  color: white;
}

.citation-link:focus {
  outline: 2px solid #3b82f6;
  outline-offset: 1px;
}

.citation-highlight {
  background-color: #fef08a !important;
  border-left: 3px solid #eab308;
  padding-left: 8px;
  animation: citation-pulse 1s ease-in-out;
}

@keyframes citation-pulse {
  0% { background-color: #fef08a; }
  50% { background-color: #fde047; }
  100% { background-color: #fef08a; }
}

.sources-panel {
  max-height: 200px;
  overflow-y: auto;
  border-top: 1px solid #e5e7eb;
  padding-top: 12px;
  margin-top: 12px;
}

.source-item {
  padding: 8px 12px;
  border-radius: 6px;
  margin-bottom: 8px;
  background-color: #f9fafb;
  border: 1px solid #e5e7eb;
  transition: background-color 0.15s ease;
}

.source-item:hover {
  background-color: #f3f4f6;
}

.source-item.highlighted {
  background-color: #fef9c3;
  border-color: #fde047;
}

.source-number {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background-color: #3b82f6;
  color: white;
  font-size: 11px;
  font-weight: 600;
  margin-right: 8px;
}
`;

/**
 * Hook to handle citation click events using event delegation
 */
export function setupCitationClickHandler(
    containerRef: React.RefObject<HTMLElement>,
    onCitationClick: (citationNumber: number) => void
) {
    const handleClick = (event: MouseEvent) => {
        const target = event.target as HTMLElement;
        if (target.classList.contains('citation-link')) {
            const citationNumber = parseInt(target.dataset.citation || '0', 10);
            if (citationNumber > 0) {
                onCitationClick(citationNumber);
            }
        }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
        if (event.key === 'Enter' || event.key === ' ') {
            const target = event.target as HTMLElement;
            if (target.classList.contains('citation-link')) {
                event.preventDefault();
                const citationNumber = parseInt(target.dataset.citation || '0', 10);
                if (citationNumber > 0) {
                    onCitationClick(citationNumber);
                }
            }
        }
    };

    const container = containerRef.current;
    if (container) {
        container.addEventListener('click', handleClick);
        container.addEventListener('keydown', handleKeyDown);

        return () => {
            container.removeEventListener('click', handleClick);
            container.removeEventListener('keydown', handleKeyDown);
        };
    }

    return () => { };
}
