import { getGlobalMemoryService } from '../lib/services/global-memory-service';
import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';

// Load environment variables
dotenv.config({ path: '.env.local' });

async function verifyConnectionExtraction() {
  const service = getGlobalMemoryService();
  const userId = '8439a483-6cb9-47b0-9759-9c0af3e7c6ea'; // User from logs
  const canvasId = '05b94e93-7c07-4e28-8a9c-bcb4ed731a04'; // Canvas from logs
  const message = 'My Health Goal depends on my Waitlist position.';

  console.log(`\n🧪 Testing Connection Extraction...`);
  console.log(`INPUT: "${message}"`);

  // We can't easily mock the internal OpenAI call without a lot of setup,
  // so we will test the actual service against the LLM.
  // This assumes the environment variables are correctly loaded.

  // Mock supabase to return not incognito
  // Actually, let's just run it. The service uses `createServiceRoleClient` internally.
  // We expect the script environment to have access to the DB.

  try {
    await service.processTurnForGlobalMemory({
      userId,
      canvasId,
      content: message,
      role: 'user',
    });
    console.log(`\n✅ Extraction process initiated. Check console output for "Brain" logs.`);
  } catch (error) {
    console.error('Extraction failed:', error);
  }
}

verifyConnectionExtraction();
