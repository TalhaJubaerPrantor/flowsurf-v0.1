import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import { getGlobalMemoryService } from '@/lib/services/global-memory-service';

async function testExtraction() {
  console.log('🔍 Testing Global Memory Extraction Pipeline...');

  // Use the user ID from logs
  const userId = '8439a483-6cb9-47b0-9759-9c0af3e7c6ea';
  // Use a dummy canvas ID? Or existing one? The service checks DB for incognito.
  // Let's use the canvas ID from logs: 05b94e93-7c07-4e28-8a9c-bcb4ed731a04
  const canvasId = '05b94e93-7c07-4e28-8a9c-bcb4ed731a04';

  const content = 'My name is Nafiz Iqbal, and my favorite color is black.';

  console.log(`   User: ${userId}`);
  console.log(`   Canvas: ${canvasId}`);
  console.log(`   Input: "${content}"`);

  const service = getGlobalMemoryService();

  console.log('   🚀 Triggering processTurnForGlobalMemory...');
  await service.processTurnForGlobalMemory({
    userId,
    canvasId,
    content,
    role: 'user',
  });

  console.log(
    "   ✅ Extraction call finished. Check console output above for '🧠 Extracted...' logs."
  );
}

testExtraction();
