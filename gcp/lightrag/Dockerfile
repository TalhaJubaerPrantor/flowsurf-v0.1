FROM python:3.11-slim

WORKDIR /app

# Install system dependencies
RUN apt-get update && apt-get install -y \
    build-essential \
    && rm -rf /var/lib/apt/lists/*

# Copy all requirements first for better caching
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Copy application and shared dependencies
COPY main.py .
COPY supabase_pgvector.py .
COPY graphiti_kg_builder.py .
COPY unified_query_router.py .

# Create working directory for LightRAG data
RUN mkdir -p /tmp/lightrag_data

# Set environment
ENV PORT=8080
ENV PYTHONUNBUFFERED=1
ENV LIGHTRAG_WORKING_DIR=/tmp/lightrag_data

EXPOSE 8080

CMD ["python", "main.py"]
