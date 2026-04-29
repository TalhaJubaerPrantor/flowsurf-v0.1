#!/usr/bin/env python3
"""
Test script to verify the new 3-service architecture
Run with: python test_new_services.py
"""

import asyncio
import os
import sys
import json
from datetime import datetime

# Add gcp directory to path
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

async def test_pgvector():
    """Test Supabase pgvector service"""
    print("\n" + "="*60)
    print("🧪 TEST 1: Supabase pgvector")
    print("="*60)
    
    try:
        from supabase_pgvector import SupabasePgvectorStore
        
        db_url = os.getenv("SUPABASE_DATABASE_URL")
        if not db_url:
            print("⚠️  SUPABASE_DATABASE_URL not set, skipping pgvector test")
            return False
        
        print("✅ Creating pgvector store...")
        store = SupabasePgvectorStore(db_url)
        await store.initialize()
        
        print("✅ pgvector store initialized")
        
        # Test stats
        stats = await store.get_stats()
        print(f"📊 Stats: {stats}")
        
        return True
    except Exception as e:
        print(f"❌ pgvector test failed: {e}")
        import traceback
        traceback.print_exc()
        return False


async def test_graphiti():
    """Test Graphiti KG builder service"""
    print("\n" + "="*60)
    print("🧪 TEST 2: Graphiti KG Builder")
    print("="*60)
    
    try:
        from graphiti_kg_builder import GraphitiKGBuilder
        
        neo4j_uri = os.getenv("NEO4J_URI")
        neo4j_pwd = os.getenv("NEO4J_PASSWORD")
        
        if not neo4j_uri or not neo4j_pwd:
            print("⚠️  NEO4J credentials not set, skipping Graphiti test")
            return False
        
        print("✅ Creating Graphiti builder...")
        builder = GraphitiKGBuilder(
            neo4j_uri=neo4j_uri,
            neo4j_user="neo4j",
            neo4j_pwd=neo4j_pwd,
            openai_api_key=os.getenv("OPENAI_API_KEY")
        )
        
        print("✅ Graphiti builder initialized")
        return True
    except Exception as e:
        print(f"❌ Graphiti test failed: {e}")
        import traceback
        traceback.print_exc()
        return False


async def test_router():
    """Test Unified Query Router"""
    print("\n" + "="*60)
    print("🧪 TEST 3: Unified Query Router")
    print("="*60)
    
    try:
        from unified_query_router import UnifiedQueryRouter
        
        print("✅ UnifiedQueryRouter imported successfully")
        
        # Check if we can classify a query
        router = UnifiedQueryRouter(None, None, None, None)
        
        test_queries = [
            "What is the 4th year routine?",
            "How many CSE courses are there?",
            "Relationship between databases and networking",
            "Tell me everything about the schedule"
        ]
        
        for q in test_queries:
            query_type = router._classify_query(q)
            print(f"  '{q}' → {query_type}")
        
        return True
    except Exception as e:
        print(f"❌ Router test failed: {e}")
        import traceback
        traceback.print_exc()
        return False


async def test_lightrag_integration():
    """Test LightRAG integration with new services"""
    print("\n" + "="*60)
    print("🧪 TEST 4: LightRAG Integration")
    print("="*60)
    
    try:
        # Check if LightRAG can be imported
        from lightrag import LightRAG
        print("✅ LightRAG imported successfully")
        
        # Check environment
        openai_key = os.getenv("OPENAI_API_KEY")
        neo4j_uri = os.getenv("NEO4J_URI")
        
        if not openai_key:
            print("❌ OPENAI_API_KEY not set")
            return False
        
        if not neo4j_uri:
            print("❌ NEO4J_URI not set")
            return False
        
        print("✅ All required environment variables set")
        return True
    except Exception as e:
        print(f"❌ LightRAG integration test failed: {e}")
        return False


async def main():
    """Run all tests"""
    print("\n" + "🚀 "*30)
    print("TESTING 3-SERVICE ARCHITECTURE")
    print("🚀 "*30)
    
    results = {
        "pgvector": await test_pgvector(),
        "graphiti": await test_graphiti(),
        "router": await test_router(),
        "lightrag": await test_lightrag_integration()
    }
    
    print("\n" + "="*60)
    print("📊 TEST SUMMARY")
    print("="*60)
    
    for service, passed in results.items():
        status = "✅ PASS" if passed else "❌ FAIL"
        print(f"{service:15} {status}")
    
    total = sum(1 for v in results.values() if v)
    print(f"\n{total}/{len(results)} tests passed")
    
    if total == len(results):
        print("\n🎉 All tests passed! System is ready.")
        return 0
    else:
        print("\n⚠️  Some tests failed. Check configuration.")
        return 1


if __name__ == "__main__":
    exit_code = asyncio.run(main())
    sys.exit(exit_code)
