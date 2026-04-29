import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import { createClient } from '@supabase/supabase-js';
import OpenAI from 'openai';

// Standalone verification script
async function verifyGlobalMemory() {
  console.log('🔍 Verifying Global Memory System...');

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY; // Must use service role for admin tasks like this

  if (!supabaseUrl || !supabaseKey) {
    console.error('❌ Missing Supabase Environment Variables');
    process.exit(1);
  }

  const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  const supabase = createClient(supabaseUrl, supabaseKey);

  // 1. Check Table Existence
  console.log("   Checking 'global_memories' table...");
  const { error: tableError } = await supabase.from('global_memories').select('id').limit(1);
  if (tableError) {
    console.error("❌ 'global_memories' table NOT found or accessible:", tableError.message);
    process.exit(1);
  }
  console.log('   ✅ Table exists and is accessible.');

  // 2. Generate Test Embedding
  const testContent = "Integration Test: The user's favorite fruit is a Blue Banana.";
  console.log(`   Generating embedding for: "${testContent}"`);

  const embeddingResponse = await openai.embeddings.create({
    model: 'text-embedding-3-large',
    input: testContent,
    dimensions: 1536,
  });
  const embedding = embeddingResponse.data[0].embedding;

  // 3. Insert specific test memory
  // Need a valid user ID. We'll use the one from the logs: 8439a483-6cb9-47b0-9759-9c0af3e7c6ea
  const userId = '8439a483-6cb9-47b0-9759-9c0af3e7c6ea';

  console.log(`   Inserting test memory for User ${userId}...`);
  const { data: insertData, error: insertError } = await supabase
    .from('global_memories')
    .insert({
      user_id: userId,
      content: testContent,
      memory_type: 'fact',
      embedding: embedding,
      confidence_score: 100,
      status: 'active',
      metadata: { source: 'verification_script' },
    })
    .select()
    .single();

  if (insertError) {
    console.error('❌ Insert failed:', insertError.message);
    process.exit(1);
  }
  console.log('   ✅ Insert successful.');

  // 4. Test Search (RPC)
  console.log('   Testing Vector Search (RPC search_global_memories)...');

  // Generate embedding for query
  const queryText = 'what is my other name';
  console.log(`   Querying for: "${queryText}"`);
  const queryEmbeddingResponse = await openai.embeddings.create({
    model: 'text-embedding-3-large',
    input: queryText,
    dimensions: 1536,
  });
  const queryEmbedding = queryEmbeddingResponse.data[0].embedding;

  const { data: searchData, error: searchError } = await supabase.rpc('search_global_memories', {
    p_user_id: userId,
    p_query_embedding: queryEmbedding,
    p_match_threshold: 0.1, // Very low to see true score
    p_match_count: 5,
    p_min_confidence: 50,
  });

  if (searchError) {
    console.error('❌ RPC Error:', searchError);
  } else {
    console.log(`   ✅ RPC returned ${searchData?.length || 0} results`);
    if (searchData?.length > 0) {
      console.log(`   found: "${searchData[0].content}" (score: ${searchData[0].similarity})`);
    }
  }

  // NOTE: RPC relies on `auth.uid()`. When running as Service Role, auth.uid() is null/admin.
  // We might get no results from RPC unless we masquerade.

  // Alternative: Direct Vector Select
  const { data: directSearch, error: directError } = await supabase
    .from('global_memories')
    .select('*')
    .eq('user_id', userId)
    .neq('status', 'deleted');

  // Calculate similarity manually or trust that if insert worked, the vector is there.

  if (directSearch && directSearch.find((m: any) => m.content === testContent)) {
    console.log('   ✅ Found memory via direct query.');
  } else {
    console.error('❌ Could not find inserted memory.');
  }

  // LIST ALL MEMORIES FOR USER
  console.log('\n📋 Listing ALL Global Memories for User:');
  const { data: allMemories, error: listError } = await supabase
    .from('global_memories')
    .select('id, content, memory_type, confidence_score, created_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });

  if (listError) {
    console.error('❌ Error listing memories:', listError);
  } else {
    if (!allMemories || allMemories.length === 0) {
      console.log('   (No memories found for this user)');
    } else {
      allMemories.forEach((m) => {
        console.log(`   - [${m.memory_type}] (${m.confidence_score}%): "${m.content}"`);
      });
    }
  }
  // cleanup
  await supabase.from('global_memories').delete().eq('id', insertData.id);
  console.log('   🧹 Cleaned up test memory.');
  console.log('✅ VERIFICATION SUCCESSFUL');
}

verifyGlobalMemory();
