/**
 * API endpoint to convert PDF to HTML
 * 
 * STUBBED: pdf2html package was causing build errors and requires system dependencies.
 * This endpoint now returns an error message.
 */

import { NextResponse } from 'next/server';

// Force Node.js runtime
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST() {
  return NextResponse.json(
    {
      error: 'PDF to HTML conversion is currently disabled due to missing server dependencies.',
      success: false,
    },
    { status: 503 }
  );
}


