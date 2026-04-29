"""
Database connection and utilities for Supabase pgvector
"""

import asyncpg
from pgvector.asyncpg import register_vector
from app.core.config import settings
import logging

logger = logging.getLogger(__name__)

class DatabaseManager:
    """Manages database connections and operations"""
    
    def __init__(self):
        self.pool: asyncpg.Pool = None
    
    async def initialize(self):
        """Initialize database connection pool"""
        try:
            self.pool = await asyncpg.create_pool(
                settings.DATABASE_URL,
                min_size=1,
                max_size=5,
                command_timeout=60,
                timeout=10
            )
            
            # Register pgvector extension
            async with self.pool.acquire() as conn:
                await register_vector(conn)
            
            logger.info("Database connection pool initialized")
            
        except Exception as e:
            logger.error(f"Failed to initialize database: {e}")
            logger.warning("Database initialization failed - will retry on first use")
            # Don't raise - allow server to start without database
            self.pool = None
    
    async def close(self):
        """Close database connection pool"""
        if self.pool:
            await self.pool.close()
            logger.info("Database connection pool closed")
    
    def get_connection(self):
        """Get a database connection from the pool"""
        if not self.pool:
            raise RuntimeError("Database pool not initialized. Call initialize() first.")
        return self.pool.acquire()

# Global database manager
db_manager = DatabaseManager()

async def get_db_connection():
    """Dependency to get database connection"""
    async with db_manager.get_connection() as conn:
        yield conn
