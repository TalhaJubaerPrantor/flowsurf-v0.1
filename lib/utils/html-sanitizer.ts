/**
 * HTML Sanitization Utility
 * 
 * Safely sanitizes HTML content for rendering with dangerouslySetInnerHTML
 */

import DOMPurify from 'dompurify';

if (typeof window !== 'undefined') {
  // Configure DOMPurify for client-side sanitization
  DOMPurify.setConfig({
    ALLOWED_TAGS: [
      'p', 'br', 'strong', 'em', 'u', 'b', 'i', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
      'ul', 'ol', 'li', 'blockquote', 'code', 'pre', 'a', 'img', 'table', 'thead',
      'tbody', 'tr', 'th', 'td', 'hr', 'div', 'span'
    ],
    ALLOWED_ATTR: [
      'href', 'title', 'alt', 'src', 'class', 'id', 'target', 'rel'
    ],
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
    // Keep relative URLs safe
    ALLOWED_URI_REGEXP: /^(?:(?:(?:f|ht)tps?|mailto|tel|callto|sms|cid|xmpp|data):|[^a-z]|[a-z+.\-]+(?:[^a-z+.\-:]|$))/i,
  });
}

/**
 * Sanitize HTML content for safe rendering
 */
export function sanitizeHTML(html: string): string {
  if (typeof window === 'undefined') {
    // Server-side: return as-is (will be sanitized on client)
    return html;
  }

  return DOMPurify.sanitize(html, {
    // Preserve formatting
    KEEP_CONTENT: true,
    // Allow safe links
    ADD_ATTR: ['target', 'rel'],
    // Transform links to open in new tab with security
    ADD_TAGS: [],
    FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'form', 'input', 'button'],
    FORBID_ATTR: ['onerror', 'onload', 'onclick', 'onmouseover'],
  });
}

/**
 * Check if content appears to be HTML
 */
export function isHTML(content: string): boolean {
  // Check for HTML tags
  const htmlTagRegex = /<[a-z][\s\S]*>/i;
  return htmlTagRegex.test(content) && (
    content.includes('<p>') ||
    content.includes('<ul>') ||
    content.includes('<ol>') ||
    content.includes('<h1>') ||
    content.includes('<h2>') ||
    content.includes('<div>') ||
    content.includes('<blockquote>')
  );
}

