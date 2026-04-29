import { createClient } from '@/lib/supabase/server';
import { NextResponse } from 'next/server';
import { getGlobalMemoryService } from '@/lib/services/global-memory-service';

export async function POST(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { content, documentId, fileName, canvasId, imageUrl } = await req.json();

    if ((!content && !imageUrl) || !fileName) {
      return NextResponse.json({ error: 'Missing content/image or filename' }, { status: 400 });
    }

    // Process in background (fire and forget from client perspective, but here we await to catch errors)
    // Or we can return early. Let's await for now to simplify debugging.
    await getGlobalMemoryService().processDocumentForGlobalMemory({
      userId: user.id,
      canvasId,
      documentId: documentId || 'unknown',
      fileName,
      content,
      imageUrl,
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('Error processing document memory:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
