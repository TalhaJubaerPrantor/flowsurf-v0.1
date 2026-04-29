"""
Graphiti-based Knowledge Graph Builder
Explicitly stores entity-relationship triplets in Neo4j
Complements LightRAG with structured, queryable graphs
"""

from typing import Optional, List, Dict, Any
import asyncio
import os
import json
import logging
from datetime import datetime, timezone

try:
    from graphiti_core import Graphiti
    print("✅ Graphiti core imported")
except ImportError as e:
    print(f"❌ Graphiti core import failed: {e}")
    Graphiti = None

try:
    from graphiti_core.llm_client.openai_generic_client import OpenAIGenericClient
    print("✅ OpenAIGenericClient imported")
except ImportError as e:
    print(f"❌ OpenAIGenericClient import failed: {e}")
    # Try alternative path for older/newer versions
    try:
        from graphiti_core.llm_client.openai import OpenAIClient as OpenAIGenericClient
        print("✅ OpenAIClient imported as OpenAIGenericClient")
    except ImportError as e2:
        print(f"❌ OpenAIClient import also failed: {e2}")
        OpenAIGenericClient = None

try:
    from graphiti_core.llm_client.config import LLMConfig
    print("✅ LLMConfig imported")
except ImportError as e:
    print(f"❌ LLMConfig import failed: {e}")
    LLMConfig = None

try:
    from graphiti_core.embedder.openai import OpenAIEmbedder, OpenAIEmbedderConfig
    print("✅ OpenAIEmbedder imported")
except ImportError as e:
    print(f"❌ OpenAIEmbedder import failed: {e}")
    OpenAIEmbedder = None

from neo4j import GraphDatabase, ManagedTransaction
from neo4j.exceptions import ServiceUnavailable


class GraphitiKGBuilder:
    """
    Builds and maintains knowledge graphs using Graphiti.
    
    Unlike LightRAG (which uses KG internally for ranking),
    this explicitly creates traversable entity-relation triplets.
    """
    
    def __init__(
        self,
        neo4j_uri: str,
        neo4j_user: str,
        neo4j_pwd: str,
        neo4j_db: str = "neo4j",
        openai_api_key: Optional[str] = None
    ):
        """Initialize Graphiti + Neo4j connection"""
        self.neo4j_uri = neo4j_uri
        self.neo4j_user = neo4j_user
        self.neo4j_pwd = neo4j_pwd
        self.neo4j_db = neo4j_db
        self.openai_api_key = openai_api_key or os.getenv("OPENAI_API_KEY")
        
        # Neo4j driver
        self.driver = None
        self._init_neo4j()
        
        # Graphiti instance (lazy initialized)
        self.graphiti = None
        self._graphiti_lock = asyncio.Lock()
    
    def _init_neo4j(self):
        """Initialize Neo4j connection"""
        try:
            self.driver = GraphDatabase.driver(
                self.neo4j_uri,
                auth=(self.neo4j_user, self.neo4j_pwd),
                database=self.neo4j_db
            )
            # Verify connection
            with self.driver.session() as session:
                session.run("RETURN 1")
            print(f"✅ [Graphiti KG] Neo4j connected: {self.neo4j_uri}/{self.neo4j_db}")
        except Exception as e:
            print(f"❌ [Graphiti KG] Neo4j connection failed: {e}")
            raise
    
    async def _ensure_graphiti_init(self):
        """Lazy initialize Graphiti (async context)"""
        async with self._graphiti_lock:
            if self.graphiti is None:
                if Graphiti is None:
                    raise RuntimeError("Graphiti not installed")
                
                try:
                    print(f"🚀 [Graphiti KG] Initializing Graphiti client...")
                    
                    if any(x is None for x in [Graphiti, OpenAIGenericClient, LLMConfig, OpenAIEmbedder]):
                        missing = [name for name, val in [("Graphiti", Graphiti), ("OpenAIGenericClient", OpenAIGenericClient), ("LLMConfig", LLMConfig), ("OpenAIEmbedder", OpenAIEmbedder)] if val is None]
                        raise RuntimeError(f"Cannot initialize Graphiti: missing components {missing}")
                    
                    # LLM client for entity/relation extraction
                    llm_config = LLMConfig(
                        model="gpt-4o",
                        small_model="gpt-4o-mini",
                        api_key=self.openai_api_key
                    )
                    llm_client = OpenAIGenericClient(config=llm_config)
                    
                    # Embedder for semantic search
                    embedder_config = OpenAIEmbedderConfig(
                        model="text-embedding-3-small",
                        api_key=self.openai_api_key
                    )
                    embedder = OpenAIEmbedder(config=embedder_config)
                    
                    # Initialize Graphiti with Neo4j backend
                    # Note: neo4j_uri, neo4j_user, neo4j_pwd are passed positionally
                    self.graphiti = Graphiti(
                        self.neo4j_uri,
                        self.neo4j_user,
                        self.neo4j_pwd,
                        llm_client=llm_client,
                        embedder=embedder
                    )
                    
                    # Build indices and constraints
                    print(f"📊 [Graphiti KG] Building indices and constraints...")
                    try:
                        await self.graphiti.build_indices_and_constraints()
                    except Exception as schema_err:
                        # Ignore "AlreadyExists" errors as indices might be pre-created
                        if "AlreadyExists" in str(schema_err) or "equivalent index already exists" in str(schema_err).lower():
                             print(f"⚠️ [Graphiti KG] Some Neo4j indices already exist, skipping...")
                        else:
                             print(f"⚠️ [Graphiti KG] Index build warning: {schema_err}")
                    
                    print(f"✅ [Graphiti KG] Graphiti initialized")
                except Exception as e:
                    print(f"❌ [Graphiti KG] Graphiti init failed: {e}")
                    raise
    
    async def add_document_episodes(
        self,
        doc_id: str,
        doc_title: str,
        chunks: List[Dict[str, Any]],
        metadata: Optional[Dict[str, Any]] = None
    ) -> Dict[str, Any]:
        """
        Add document chunks as "episodes" to the knowledge graph.
        
        Graphiti treats each chunk as an episode and extracts:
        - Entities (nodes)
        - Relationships (edges with temporal metadata)
        - Facts (entity properties)
        
        Args:
            doc_id: Document identifier
            doc_title: Human-readable document name
            chunks: List of {content, page, char_start, char_end, ...}
            metadata: Optional document metadata
        
        Returns:
            {
                "success": bool,
                "doc_id": str,
                "episodes_added": int,
                "entities_extracted": int,
                "relations_extracted": int,
                "kg_stats": {...}
            }
        """
        await self._ensure_graphiti_init()
        
        print(f"\n📚 [Graphiti KG] Adding document episodes: {doc_title}")
        print(f"   Doc ID: {doc_id}")
        print(f"   Chunks: {len(chunks)}")
        
        try:
            episodes_added = 0
            total_entities = 0
            total_relations = 0
            
            # Add each chunk as an episode
            for i, chunk in enumerate(chunks):
                content = chunk.get("content", "")
                if not content or len(content.strip()) < 10:
                    continue
                
                # Create episode metadata
                episode_metadata = {
                    "doc_id": doc_id,
                    "doc_title": doc_title,
                    "chunk_index": i,
                    "total_chunks": len(chunks),
                    "page": chunk.get("page", 0),
                    "char_start": chunk.get("char_start", 0),
                    "char_end": chunk.get("char_end", 0),
                    "source_metadata": metadata or {}
                }
                
                # Add episode to Graphiti (this triggers LLM entity/relation extraction)
                print(f"   → Episode {i+1}/{len(chunks)}: Extracting entities/relations...")
                
                try:
                    # Graphiti.add_episode() returns episode with extracted entities/relations
                    episode = await self.graphiti.add_episode(
                        name=f"{doc_title or 'Doc'} - Chunk {i}",
                        episode_body=content,
                        source_description=f"Chunk {i} from {doc_title or 'document'}",
                        reference_time=datetime.now(timezone.utc),
                        group_id=doc_id  # Group by document
                    )
                    
                    episodes_added += 1
                    
                    # Track what was extracted (nodes and edges)
                    if hasattr(episode, 'nodes') and episode.nodes:
                        total_entities += len(episode.nodes)
                    if hasattr(episode, 'edges') and episode.edges:
                        total_relations += len(episode.edges)
                    
                    if i < 3 or (i+1) % 5 == 0:
                        entities_count = len(episode.nodes or []) if hasattr(episode, 'nodes') else 0
                        relations_count = len(episode.edges or []) if hasattr(episode, 'edges') else 0
                        print(f"      ✅ Episode {i+1} processed | Entities: {entities_count}, Relations: {relations_count}")
                    
                    # Small delay between episodes to avoid rate limiting
                    if i < len(chunks) - 1:
                        await asyncio.sleep(0.5)
                
                except Exception as episode_err:
                    print(f"      ⚠️ Episode {i+1} extraction error: {episode_err}")
                    continue
            
            print(f"\n✅ [Graphiti KG] Document episodes processed:")
            print(f"   Episodes added: {episodes_added}")
            print(f"   Total entities extracted: {total_entities}")
            print(f"   Total relations extracted: {total_relations}")
            
            # Get KG statistics
            kg_stats = await self._get_kg_stats(doc_id)
            
            return {
                "success": True,
                "doc_id": doc_id,
                "episodes_added": episodes_added,
                "entities_extracted": total_entities,
                "relations_extracted": total_relations,
                "kg_stats": kg_stats
            }
        
        except Exception as e:
            print(f"❌ [Graphiti KG] Error adding episodes: {e}")
            import traceback
            traceback.print_exc()
            return {
                "success": False,
                "doc_id": doc_id,
                "error": str(e)
            }
    
    async def search_entities(
        self,
        query: str,
        top_k: int = 10,
        doc_id: Optional[str] = None
    ) -> List[Dict[str, Any]]:
        """
        Search for entities using semantic search.
        
        Returns entities ranked by relevance to query.
        """
        await self._ensure_graphiti_init()
        
        try:
            # Use Graphiti's semantic search with group scoping
            results = await self.graphiti.search(
                query=query,
                num_results=top_k,
                search_type="entities",
                group_ids=[doc_id] if doc_id else None
            )
            
            # Convert to dict format and filter by doc_id if provided
            entities = []
            for result in (results or []):
                # Check if result has group_id (Graphiti standard) or doc_id (legacy)
                res_group_id = getattr(result, "group_id", None)
                if not res_group_id:
                    props = getattr(result, "properties", {})
                    res_group_id = props.get("group_id") or props.get("doc_id")
                
                if doc_id and res_group_id != doc_id:
                    continue
                    
                entities.append({
                    "id": getattr(result, "uuid", getattr(result, "id", "")),
                    "name": getattr(result, "name", ""),
                    "type": getattr(result, "type", ""),
                    "description": getattr(result, "summary", getattr(result, "description", "")),
                    "score": getattr(result, "score", 0.0),
                    "properties": getattr(result, "properties", {})
                })
            
            return entities
        except Exception as e:
            print(f"⚠️ [Graphiti KG] Entity search error: {e}")
            return []
    
    async def search_relationships(
        self,
        entity1: str,
        entity2: Optional[str] = None,
        top_k: int = 10,
        doc_id: Optional[str] = None
    ) -> List[Dict[str, Any]]:
        """
        Search for relationship paths between entities.
        
        If entity2 is None, find all relationships connected to entity1.
        Otherwise, find paths from entity1 to entity2.
        """
        await self._ensure_graphiti_init()
        
        try:
            # Query Neo4j for relationship paths
            with self.driver.session() as session:
                query = """
                MATCH (e1:Entity {name: $entity1})
                """
                params = {"entity1": entity1, "limit": top_k}
                
                # Add group_id filter if provided (Graphiti standard)
                if doc_id:
                    query += " WHERE e1.group_id = $group_id "
                    params["group_id"] = doc_id
                
                if entity2:
                    query += """
                    MATCH path = (e1)-[*1..3]-(e2:Entity {name: $entity2})
                    """
                    if doc_id:
                        query += " WHERE e2.group_id = $group_id "
                    
                    query += """
                    RETURN path, relationships(path) as rels
                    LIMIT $limit
                    """
                    params["entity2"] = entity2
                else:
                    query += """
                    MATCH (e1)-[rel]-(e2:Entity)
                    """
                    if doc_id:
                        query += " WHERE e2.group_id = $group_id "
                        
                    query += """
                    RETURN e1, rel, e2
                    LIMIT $limit
                    """
                
                results = session.run(query, params).data()
                
                relationships = []
                for result in results:
                    if "path" in result:
                        # Path query result
                        path = result["path"]
                        relationships.append({
                            "path": str(path),
                            "hops": len(result.get("rels", [])),
                            "type": "path"
                        })
                    else:
                        # Direct relationship
                        relationships.append({
                            "entity1": entity1,
                            "relation": result["rel"].type if result.get("rel") else "CONNECTED",
                            "entity2": result.get("e2", {}).get("name", ""),
                            "type": "direct"
                        })
                
                return relationships
        except Exception as e:
            print(f"⚠️ [Graphiti KG] Relationship search error: {e}")
            return []
    
    async def hybrid_search(
        self,
        query: str,
        top_k: int = 10,
        doc_id: Optional[str] = None
    ) -> Dict[str, Any]:
        """
        Hybrid search combining semantic + graph search.
        
        Returns:
        {
            "entities": [...],  # Semantic entity search
            "relations": [...], # Related entities and relationships
            "facts": [...]      # Specific facts/properties
        }
        """
        await self._ensure_graphiti_init()
        
        try:
            # 1. Semantic entity search
            entities = await self.search_entities(query, top_k)
            
            # 2. Extract entities mentioned in query for relationship search
            # We pass doc_id here to ensure we only traverse relations within the same doc
            top_entity = entities[0]["name"] if entities else None
            relations = []
            if top_entity:
                relations = await self.search_relationships(top_entity, top_k=5, doc_id=doc_id)
            
            # 3. Use Graphiti's hybrid search with group scoping
            rag_results = await self.graphiti.search(
                query=query,
                num_results=top_k,
                search_type="hybrid",  # Combine semantic + BM25 + graph
                group_ids=[doc_id] if doc_id else None
            )
            
            facts = []
            for result in (rag_results or []):
                # result is likely an EntityEdge
                content = getattr(result, "fact", str(result))
                facts.append({
                    "content": content,
                    "score": getattr(result, "score", 0.0),
                    "source": getattr(result, "metadata", {})
                })
            
            return {
                "query": query,
                "entities": entities,
                "relations": relations,
                "facts": facts,
                "timestamp": datetime.utcnow().isoformat()
            }
        except Exception as e:
            print(f"⚠️ [Graphiti KG] Hybrid search error: {e}")
            return {
                "query": query,
                "entities": [],
                "relations": [],
                "facts": [],
                "error": str(e)
            }
    
    async def _get_kg_stats(self, doc_id: Optional[str] = None) -> Dict[str, Any]:
        """Get knowledge graph statistics"""
        try:
            with self.driver.session() as session:
                # Count entities
                entity_query = "MATCH (e:Entity) RETURN COUNT(e) as count"
                entity_count = session.run(entity_query).single()["count"]
                
                # Count relationships
                rel_query = "MATCH ()-[r]->() RETURN COUNT(r) as count"
                rel_count = session.run(rel_query).single()["count"]
                
                # Count documents
                doc_query = "MATCH (e:Entity) WHERE e.doc_id IS NOT NULL RETURN COUNT(DISTINCT e.doc_id) as count"
                doc_count = session.run(doc_query).single()["count"]
                
                return {
                    "total_entities": entity_count,
                    "total_relations": rel_count,
                    "total_documents": doc_count,
                    "timestamp": datetime.utcnow().isoformat()
                }
        except Exception as e:
            print(f"⚠️ [Graphiti KG] Stats query error: {e}")
            return {
                "error": str(e),
                "timestamp": datetime.utcnow().isoformat()
            }
    
    async def verify_kg_storage(self, doc_id: str) -> Dict[str, Any]:
        """
        Verify that entities and relations were stored in Neo4j.
        
        Returns detailed stats about what was stored for a document.
        """
        try:
            with self.driver.session() as session:
                # Query Neo4j for document entities
                query = """
                MATCH (e:Entity {doc_id: $doc_id})
                OPTIONAL MATCH (e)-[r]-(other:Entity)
                RETURN 
                    COUNT(DISTINCT e) as entity_count,
                    COUNT(DISTINCT r) as relation_count,
                    COLLECT(DISTINCT e.type) as entity_types,
                    COLLECT(DISTINCT type(r)) as relation_types
                """
                
                result = session.run(query, doc_id=doc_id).single()
                
                return {
                    "doc_id": doc_id,
                    "entity_count": result["entity_count"],
                    "relation_count": result["relation_count"],
                    "entity_types": result["entity_types"] or [],
                    "relation_types": result["relation_types"] or [],
                    "verified": result["entity_count"] > 0
                }
        except Exception as e:
            print(f"⚠️ [Graphiti KG] Verification error: {e}")
            return {
                "doc_id": doc_id,
                "error": str(e),
                "verified": False
            }
    
    def close(self):
        """Close Neo4j connection"""
        if self.driver:
            self.driver.close()
            print(f"✅ [Graphiti KG] Neo4j connection closed")


# Helper factory function
async def create_graphiti_kb_builder() -> GraphitiKGBuilder:
    """Create and initialize GraphitiKGBuilder"""
    neo4j_uri = os.getenv("NEO4J_URI", "bolt://localhost:7687")
    neo4j_user = os.getenv("NEO4J_USERNAME", "neo4j")
    neo4j_pwd = os.getenv("NEO4J_PASSWORD", "")
    neo4j_db = os.getenv("NEO4J_DATABASE", "neo4j")
    
    builder = GraphitiKGBuilder(
        neo4j_uri=neo4j_uri,
        neo4j_user=neo4j_user,
        neo4j_pwd=neo4j_pwd,
        neo4j_db=neo4j_db
    )
    
    return builder
