"""
Configuration settings for the FastAPI backend
"""

from pydantic_settings import BaseSettings, SettingsConfigDict
from typing import List
import os

class Settings(BaseSettings):
    """Application settings"""
    
    # OpenAI Configuration
    OPENAI_API_KEY: str
    
    # Supabase Configuration
    SUPABASE_URL: str
    SUPABASE_ANON_KEY: str
    SUPABASE_SERVICE_ROLE_KEY: str
    
    # Database Configuration
    DATABASE_URL: str
    
    # LlamaParse Configuration
    LLAMA_CLOUD_API_KEY: str
    
    # Server Configuration
    HOST: str = "0.0.0.0"
    PORT: int = 8000
    DEBUG: bool = True
    
    # CORS Configuration
    ALLOWED_ORIGINS: str = "http://localhost:3000,https://your-domain.vercel.app"
    
    # Logging Configuration
    LOG_LEVEL: str = "INFO"
    
    # RAG Configuration
    EMBEDDING_MODEL: str = "text-embedding-3-small"
    CHAT_MODEL: str = "gpt-4"
    MAX_CHUNK_SIZE: int = 1000
    CHUNK_OVERLAP: int = 200
    SIMILARITY_THRESHOLD: float = 0.7
    MAX_RETRIEVAL_CHUNKS: int = 10
    
    model_config = SettingsConfigDict(env_file='.env', case_sensitive=True, extra='ignore')
    
    @property
    def allowed_origins_list(self) -> List[str]:
        """Parse ALLOWED_ORIGINS string into a list"""
        return [origin.strip() for origin in self.ALLOWED_ORIGINS.split(",")]

# Create global settings instance
settings = Settings()
