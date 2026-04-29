"""
Unified Query Router - Combines LightRAG + Graphiti + Supabase
Routes queries intelligently based on type and complexity

"""

from typing import Optional, List, Dict, Any, Literal
from datetime import datetime
import re
import json
from enum import Enum


class QueryType(Enum):
    """Query complexity classification"""
    SIMPLE = "simple"           # Single entity: "What is X?" (300ms)
    RELATIONSHIP = "relationship"  # Two entities: "How does X relate to Y?" (400ms)
    COMPLEX = "complex"         # Multi-entity or narrative: "Tell me about..." (600ms)
    NUMERIC = "numeric"         # Math/aggregation: "How many..." (200ms)


class UnifiedQueryRouter:
    
    def __init__(
        self,
        lightrag_instance,
        graphiti_kb_builder,
        pgvector_store,
        embedding_func
    ):
        """Initialize router with all backends"""
        self.rag = lightrag_instance  # LightRAG for fallback/comprehensive
        self.kg = graphiti_kb_builder  # Graphiti for structured KG queries
        self.pgvector = pgvector_store  # Supabase for vector+text
        self.embedding_func = embedding_func
    
    def _classify_query(self, query: str) -> QueryType:
        """
        Classify query complexity based on patterns.
        
        Returns the appropriate QueryType for routing.
        """
        query_lower = query.lower()
        
        # 1. Numeric queries (count, how many, total, etc.)
        numeric_patterns = [
            r'\bhow\s+many\b',
            r'\btotal\b',
            r'\bcount\b',
            r'\bsum\b',
            r'\baverage\b',
            r'\bpercentage\b',
            r'^\d+',
        ]
        if any(re.search(p, query_lower) for p in numeric_patterns):
            return QueryType.NUMERIC
        
        # 2. Relationship queries (how does X relate to Y, connection, relationship)
        entity_count = len(re.findall(r'\b[A-Z][a-zA-Z]+\b', query))
        rel_patterns = [
            r'\brelationship\b',
            r'\bconnection\b',
            r'\brelate\b',
            r'\bconnect\b',
            r'\bassociat',
            r'\blink',
            r'\bcompare',
            r'\bdifference',
        ]
        
        if (any(re.search(p, query_lower) for p in rel_patterns) or entity_count >= 2):
            return QueryType.RELATIONSHIP
        
        # 3. Complex queries (multi-clause, "tell me about", summary, "all about")
        complex_patterns = [
            r'\band\b.*\b(also|plus|furthermore)\b',
            r'tell\s+me\s+(?:.*)\s+about',
            r'explain',
            r'describe',
            r'overview',
            r'summary',
            r'background',
            r'all\s+about',
            r'what\s+this\s+doc',
            r'\?.*\?',  # Multiple questions
        ]
        if any(re.search(p, query_lower) for p in complex_patterns):
            return QueryType.COMPLEX
        
        # 4. Default: Simple query (single entity, factual)
        return QueryType.SIMPLE
    
    def _extract_entities(self, query: str) -> List[str]:
        """
        Extract named entities from query using regex.
        
        Returns list of likely entities (capitalized words, quoted phrases)
        """
        # Capitalized words (e.g., company names)
        entities = re.findall(r'\b[A-Z][a-zA-Z]+(?:\s+[A-Z][a-zA-Z]+)*\b', query)
        
        # Quoted phrases
        quoted = re.findall(r'"([^"]+)"', query)
        entities.extend(quoted)
        
        # Remove duplicates and return unique
        return list(set(entities))
    
    async def route_and_retrieve(
        self,
        query: str,
        top_k: int = 10,
        enable_reranking: bool = True,
        document_ids: Optional[List[str]] = None
    ) -> Dict[str, Any]:
        """
        Route query to appropriate backend(s) and retrieve context.
        """
        import time
        start_time = time.time()
        
        try:
            # 1. Classify query
            query_type = self._classify_query(query)
            entities = self._extract_entities(query)
            
            print(f"\n🔀 [Query Router] Classification:")
            print(f"   Query type: {query_type.value}")
            print(f"   Entities: {entities}")
            
            # 2. Route based on type
            retrieval_results = {}
            backend_used = []
            
            if query_type == QueryType.SIMPLE:
                # SIMPLE: Vector search only (fastest)
                print(f"   Strategy: Vector-only search (300ms target)")
                retrieval_results = await self._simple_vector_search(query, top_k, document_ids)
                backend_used = ["pgvector"]
            
            elif query_type == QueryType.NUMERIC:
                # NUMERIC: Text search + light context
                print(f"   Strategy: Text + vector search (200ms target)")
                retrieval_results = await self._numeric_search(query, top_k, document_ids)
                backend_used = ["pgvector"]
            
            elif query_type == QueryType.RELATIONSHIP:
                # RELATIONSHIP: Graph + vector combined
                print(f"   Strategy: Graph + vector hybrid (400ms target)")
                retrieval_results = await self._relationship_search(entities, query, top_k, document_ids)
                backend_used = ["graphiti", "pgvector"]
            
            else:  # COMPLEX
                # COMPLEX: Full knowledge graph search
                print(f"   Strategy: Full KG hybrid search (600ms target)")
                retrieval_results = await self._complex_search(query, top_k, enable_reranking, document_ids)
                backend_used = ["lightrag", "graphiti", "pgvector"]
            
            retrieval_ms = (time.time() - start_time) * 1000
            
            print(f"\n✅ [Query Router] Retrieval complete:")
            print(f"   Time: {retrieval_ms:.0f}ms")
            print(f"   Backends: {backend_used}")
            
            return {
                "success": True,
                "query": query,
                "route": query_type.value,
                "entities": entities,
                "retrieval_ms": retrieval_ms,
                "context": retrieval_results,
                "backend_used": backend_used,
                "timestamp": datetime.utcnow().isoformat()
            }
        
        except Exception as e:
            print(f"❌ [Query Router] Routing error: {e}")
            import traceback
            traceback.print_exc()
            
            return {
                "query": query,
                "error": str(e),
                "fallback": "Using LightRAG full search",
                "timestamp": datetime.utcnow().isoformat()
            }
    
    async def _simple_vector_search(
        self,
        query: str,
        top_k: int,
        document_ids: Optional[List[str]] = None
    ) -> Dict[str, Any]:
        """
        Simple vector-only search via Supabase.
        Fastest path: ~300ms for retrieval.
        """
        try:
            # Generate query embedding
            query_embedding = await self.embedding_func([query])
            
            # Search pgvector (IVFFlat index = very fast)
            results = await self.pgvector.vector_search(
                query_embedding=query_embedding[0],
                top_k=top_k,
                doc_ids=document_ids
            )
            
            # DEFENSIVE: Ensure results is a list of dicts, not strings
            print(f"🔍 [Router Debug] Results type: {type(results)}, Length: {len(results)}")
            if results and len(results) > 0:
                print(f"🔍 [Router Debug] First result type: {type(results[0])}")
            
            # Format as context string for LLM
            context_parts = []
            processed_scores = []
            
            for i, result in enumerate(results, 1):
                # DEFENSIVE: Handle case where result might be a string instead of dict
                if isinstance(result, str):
                    try:
                        import json
                        result = json.loads(result)
                    except:
                        print(f"⚠️ [Router] Result {i} is a string and cannot be parsed as JSON: {result[:100]}")
                        continue
                
                # Ensure result is dict-like
                if not isinstance(result, dict):
                    print(f"⚠️ [Router] Result {i} is not a dict: {type(result)}")
                    continue
                
                # Now safely access result as dict
                res_metadata = result.get('metadata', {})
                
                # DIAGNOSTIC: Log type for first result if we suspect issues
                if i == 1:
                    print(f"🔍 [Router Debug] Result 1 type: {type(result)}")
                    print(f"🔍 [Router Debug] Metadata type: {type(res_metadata)}")
                
                # Defensive parsing in case vector_search returned stringified JSON
                if isinstance(res_metadata, str):
                    try:
                        import json
                        res_metadata = json.loads(res_metadata)
                    except:
                        res_metadata = {"raw": res_metadata}

                content = result.get('content', '')
                score = result.get('score', 0)
                page = res_metadata.get('page', '?')
                
                context_parts.append(
                    f"[{i}] {content}\n"
                    f"    (page {page}, "
                    f"score: {float(score):.3f})"
                )
                processed_scores.append(score)
            
            context = "\n".join(context_parts)
            
            return {
                "type": "vector_search",
                "results_count": len(results),
                "context": context,
                "scores": processed_scores
            }
        
        except Exception as e:
            print(f"⚠️ Vector search error: {e}")
            import traceback
            traceback.print_exc()
            return {"error": str(e)}
    
    async def _numeric_search(
        self,
        query: str,
        top_k: int,
        document_ids: Optional[List[str]] = None
    ) -> Dict[str, Any]:
        """
        Numeric/Attribute search (optimized hybrid search).
        """
        try:
            # Search pgvector using hybrid search (vector + text)
            query_embedding = await self.embedding_func([query])
            results = await self.pgvector.hybrid_search(
                query=query,
                query_embedding=query_embedding[0],
                top_k=top_k,
                doc_ids=document_ids
            )
            
            context = "Search Results:\n"
            for i, result in enumerate(results, 1):
                context += f"[{i}] {result['content']}\n"
                context += f"    (Score: {result['score']:.3f})\n"
            
            return {
                "type": "numeric_search",
                "results_count": len(results),
                "context": context
            }
        
        except Exception as e:
            print(f"⚠️ Numeric search error: {e}")
            return {"error": str(e)}
    
    async def _relationship_search(
        self,
        entities: List[str],
        query: str,
        top_k: int,
        document_ids: Optional[List[str]] = None
    ) -> Dict[str, Any]:
        """
        Search for relationships between entities.
        Uses Graphiti KG + Supabase vectors together.
        """
        try:
            results = {
                "entities": [],
                "relationships": [],
                "vector_context": []
            }
            
            # 1. Search for relationship paths in KG
            if entities and self.kg:
                entity1 = entities[0]
                entity2 = entities[1] if len(entities) > 1 else None
                
                # We use the first doc_id for KG if available (Graphiti handles one group_id)
                # Future: Support multiple group_ids in Graphiti queries
                scoped_doc_id = document_ids[0] if document_ids else None
                
                graph_results = await self.kg.search_relationships(
                    entity1=entity1,
                    entity2=entity2,
                    top_k=5,
                    doc_id=scoped_doc_id
                )
                results["relationships"] = graph_results
            
            # 2. Also get vector context for more complete picture
            query_embedding = await self.embedding_func([query])
            vector_results = await self.pgvector.vector_search(
                query_embedding=query_embedding[0],
                top_k=top_k,
                doc_ids=document_ids
            )
            
            context = "Entity Relationships:\n"
            for rel in results["relationships"]:
                context += f"• {rel.get('entity1', '')} → {rel.get('relation', '')} → {rel.get('entity2', '')}\n"
            
            context += "\nAdditional Context:\n"
            for i, result in enumerate(vector_results, 1):
                context += f"[{i}] {result['content']}\n"
            
            results["vector_context"] = vector_results
            results["context"] = context
            results["type"] = "relationship_search"
            
            return results
        
        except Exception as e:
            print(f"⚠️ Relationship search error: {e}")
            return {"error": str(e)}
    
    async def _complex_search(
        self,
        query: str,
        top_k: int,
        enable_reranking: bool,
        document_ids: Optional[List[str]] = None
    ) -> Dict[str, Any]:
        """
        Complex multi-part search using all backends.
        Falls back to LightRAG for comprehensive retrieval.
        """
        try:
            # If we have document_ids, we strictly use our scoped backends
            # because LightRAG's internal mix mode might leak data from other docs.
            if document_ids:
                print(f"   📊 [Complex Search] Scoped to {len(document_ids)} docs. Using Hybrid Vector + KG.")
                
                # 1. Scoped Hybrid Vector Search
                query_embedding = await self.embedding_func([query])
                vector_results = await self.pgvector.hybrid_search(
                    query=query,
                    query_embedding=query_embedding[0],
                    top_k=top_k,
                    doc_ids=document_ids
                )
                
                # 2. Scoped KG Entity Search
                kg_entities = await self.kg.search_entities(query, top_k=5, doc_id=document_ids[0])
                
                # Format context with defensive parsing
                context_parts = ["Retrieved Context:"]
                parsed_vector_results = []
                
                for i, res in enumerate(vector_results, 1):
                    # Defensive parsing for string results
                    if isinstance(res, str):
                        try:
                            res = json.loads(res)
                        except:
                            print(f"⚠️ [Complex Search] Could not parse result {i} as JSON")
                            continue
                    
                    if not isinstance(res, dict):
                        continue
                        
                    content = res.get('content', '')
                    context_parts.append(f"[{i}] {content}")
                    parsed_vector_results.append(res)
                
                if kg_entities:
                    context_parts.append("\nKnowledge Graph Entities:")
                    for ent in kg_entities:
                        context_parts.append(f"• {ent['name']} ({ent['type']}): {ent['description']}")
                
                return {
                    "type": "complex_search_scoped",
                    "backend": "hybrid_scoped",
                    "context": "\n".join(context_parts),
                    "results_count": len(parsed_vector_results)
                }

            # Fallback for unscoped/global complex queries
            # Use LightRAG hybrid search (it orchestrates multiple modes internally)
            from lightrag import QueryParam
            
            param = QueryParam(
                mode="mix",  # Hybrid: KG + vector + reranking
                only_need_context=True,
                enable_rerank=enable_reranking,
                top_k=top_k
            )
            
            context = await self.rag.aquery(query, param=param)
            
            return {
                "type": "complex_search",
                "backend": "lightrag_hybrid",
                "context": context or "No results found",
                "enable_reranking": enable_reranking
            }
        
        except Exception as e:
            print(f"⚠️ Complex search error: {e}")
            return {"error": str(e)}


# Helper factory
async def create_unified_router(
    lightrag_instance,
    graphiti_kb_builder,
    pgvector_store,
    embedding_func
) -> UnifiedQueryRouter:
    """Create unified query router"""
    return UnifiedQueryRouter(
        lightrag_instance=lightrag_instance,
        graphiti_kb_builder=graphiti_kb_builder,
        pgvector_store=pgvector_store,
        embedding_func=embedding_func
    )
