# GCP Cloud Run Deployment Scripts

## Prerequisites

1. Install Google Cloud SDK:
```bash
# Windows (PowerShell)
(New-Object Net.WebClient).DownloadFile("https://dl.google.com/dl/cloudsdk/channels/rapid/GoogleCloudSDKInstaller.exe", "$env:Temp\GoogleCloudSDKInstaller.exe")
& $env:Temp\GoogleCloudSDKInstaller.exe
```

2. Authenticate:
```bash
gcloud auth login
gcloud config set project YOUR_PROJECT_ID
```

3. Enable required APIs:
```bash
gcloud services enable run.googleapis.com
gcloud services enable cloudbuild.googleapis.com
gcloud services enable secretmanager.googleapis.com
```

## Set Up Secrets

```bash
# Create OpenAI API Key secret
echo -n "YOUR_OPENAI_API_KEY" | gcloud secrets create openai-api-key --data-file=-

# Create PostHog API Key secret
echo -n "YOUR_POSTHOG_API_KEY" | gcloud secrets create posthog-api-key --data-file=-
```

## Deploy Services

### 1. Deploy Kreuzberg Service (Replaces Docling)

```bash
cd gcp/kreuzberg

gcloud run deploy kreuzberg-service \
  --source . \
  --region us-east4 \
  --memory 4Gi \
  --cpu 2 \
  --timeout 600 \
  --max-instances 10 \
  --min-instances 0 \
  --allow-unauthenticated
```

### 2. Deploy LightRAG Service (Knowledge Graph RAG)

```bash
cd gcp/lightrag

gcloud run deploy lightrag-service \
  --source . \
  --region us-east4 \
  --memory 8Gi \
  --cpu 4 \
  --timeout 600 \
  --max-instances 5 \
  --min-instances 0 \
  --allow-unauthenticated \
  --set-secrets="OPENAI_API_KEY=openai-api-key:latest"
```






