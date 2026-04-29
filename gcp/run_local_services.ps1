# Powershell script to run all FlowSurf RAG services locally
# Usage: ./gcp/run_local_services.ps1 [-Docker]

param (
    [switch]$Docker
)

if ($Docker) {
    Write-Host "🚀 Starting services using Docker Compose..." -ForegroundColor Cyan
    docker-compose -f gcp/docker-compose.yml up --build -d
    Write-Host "✅ Services are starting in the background!" -ForegroundColor Green
} else {
    Write-Host "Installing dependencies..." -ForegroundColor Yellow
    pip install -r gcp/embeddings/requirements.txt
    pip install -r gcp/ragas/requirements.txt
    pip install -r gcp/kreuzberg/requirements.txt
    pip install -r gcp/lightrag/requirements.txt
    pip install uvicorn

    Write-Host "Starting Local Services..." -ForegroundColor Cyan

    # Start Embeddings Service (Port 8001)
    Write-Host " - Starting Embeddings Service on http://localhost:8001"
    Start-Process -FilePath "uvicorn" -ArgumentList "gcp.embeddings.main:app --host 0.0.0.0 --port 8001 --reload" -WindowStyle Normal

    # Start LightRAG Service (Port 8002)
    Write-Host " - Starting LightRAG Service on http://localhost:8002"
    Start-Process -FilePath "uvicorn" -ArgumentList "gcp.lightrag.main:app --host 0.0.0.0 --port 8002 --reload" -WindowStyle Normal

    # Start Kreuzberg Service (Port 8003)
    Write-Host " - Starting Kreuzberg Service on http://localhost:8003"
    Start-Process -FilePath "uvicorn" -ArgumentList "gcp.kreuzberg.main:app --host 0.0.0.0 --port 8003 --reload" -WindowStyle Normal

    # Start RAGAS Service (Port 8004)
    Write-Host " - Starting RAGAS Service on http://localhost:8004"
    Start-Process -FilePath "uvicorn" -ArgumentList "gcp.ragas.main:app --host 0.0.0.0 --port 8004 --reload" -WindowStyle Normal

    Write-Host "✅ Services launched in separate windows!" -ForegroundColor Green
}

Write-Host "`n==== IMPORTANT: Update your .env.local ====" -ForegroundColor Yellow
Write-Host "GCP_EMBEDDINGS_URL=http://localhost:8001"
Write-Host "LIGHTRAG_URL=http://localhost:8002"
Write-Host "KREUZBERG_URL=http://localhost:8003"
Write-Host "GCP_RAGAS_URL=http://localhost:8004"
Write-Host "========================================`n"
