# FlowSurf Manual GCP Deployer
# This script builds and deploys services directly from your local terminal

$PROJECT_ID = gcloud config get-value project
$REGION = "us-east4"
$REGISTRY = "$REGION-docker.pkg.dev"

if (-not $PROJECT_ID) {
    Write-Error "No GCP project configured. Run 'gcloud config set project [PROJECT_ID]'"
    exit
}

Write-Host "[DEPLOY] Project: $PROJECT_ID, Region: $REGION" -ForegroundColor Cyan

# 0. Authenticate Docker
Write-Host "[AUTH] Configuring Docker for Artifact Registry..." -ForegroundColor Yellow
gcloud auth configure-docker $REGISTRY --quiet

# 1. Kreuzberg Service
Write-Host "[BUILD] Kreuzberg Service..." -ForegroundColor Yellow
cd kreuzberg
docker build -t "$REGISTRY/$PROJECT_ID/cloud-run-images/kreuzberg-service:latest" .
docker push "$REGISTRY/$PROJECT_ID/cloud-run-images/kreuzberg-service:latest"

Write-Host "[DEPLOY] Kreuzberg Service..." -ForegroundColor Yellow
gcloud run deploy kreuzberg-service `
    --image "$REGISTRY/$PROJECT_ID/cloud-run-images/kreuzberg-service:latest" `
    --region $REGION `
    --memory 4Gi `
    --cpu 2 `
    --allow-unauthenticated `
    --set-env-vars="OCR_BACKEND=tesseract"

# 2. LightRAG Service
cd ..
Write-Host "[BUILD] LightRAG Service..." -ForegroundColor Yellow

# Copy shared dependencies individually to avoid PowerShell positional parameter errors
Write-Host "[COPY] Syncing shared logic to LightRAG context..." -ForegroundColor Gray
copy-item "supabase_pgvector.py" "lightrag/"
copy-item "graphiti_kg_builder.py" "lightrag/"
copy-item "unified_query_router.py" "lightrag/"

cd lightrag
docker build -t "$REGISTRY/$PROJECT_ID/cloud-run-images/lightrag-service:latest" .
docker push "$REGISTRY/$PROJECT_ID/cloud-run-images/lightrag-service:latest"

Write-Host "[DEPLOY] LightRAG Service..." -ForegroundColor Yellow
gcloud run deploy lightrag-service `
    --image "$REGISTRY/$PROJECT_ID/cloud-run-images/lightrag-service:latest" `
    --region $REGION `
    --memory 4Gi `
    --cpu 2 `
    --allow-unauthenticated `
    --set-secrets="OPENAI_API_KEY=openai-api-key:latest,SUPABASE_URL=supabase-url:latest,SUPABASE_SERVICE_ROLE_KEY=supabase-service-role-key:latest"

Write-Host "[OK] All services deployed!" -ForegroundColor Green
cd ..
