# FlowSurf GCP Permission Fixer
# This script grants the Cloud Run service account access to the required secrets

$PROJECT_ID = gcloud config get-value project
$PROJECT_NUMBER = gcloud projects describe $PROJECT_ID --format="value(projectNumber)"
$SA_EMAIL = "$PROJECT_NUMBER-compute@developer.gserviceaccount.com"

Write-Host "[FIX] Permissions for project: $PROJECT_ID ($PROJECT_NUMBER)" -ForegroundColor Cyan
Write-Host "[SA] Service Account: $SA_EMAIL" -ForegroundColor Cyan

$SECRETS = @("openai-api-key", "supabase-url", "supabase-service-role-key")

foreach ($SECRET in $SECRETS) {
    Write-Host "`n[...] Checking secret: $SECRET..." -ForegroundColor Yellow
    
    # Check if secret exists
    $SECRET_EXISTS = gcloud secrets list --filter="name ~ $SECRET" --format="value(name)"
    
    if (-not $SECRET_EXISTS) {
        Write-Host "[!] Secret '$SECRET' NOT FOUND." -ForegroundColor Red
        Write-Host "    To create it, run: gcloud secrets create $SECRET --replication-policy=automatic" -ForegroundColor Gray
        Write-Host "    Then add the value: echo 'YOUR_VALUE' | gcloud secrets versions add $SECRET --data-file=-" -ForegroundColor Gray
        continue
    }

    Write-Host "[...] Granting access to: $SECRET..." -ForegroundColor Yellow
    gcloud secrets add-iam-policy-binding $SECRET `
        --member="serviceAccount:$SA_EMAIL" `
        --role="roles/secretmanager.secretAccessor" `
        --quiet
}

Write-Host "`n[DONE] If some secrets were missing, create them using the commands above." -ForegroundColor Green
Write-Host "[DONE] Then rerun this script or manually grant permissions." -ForegroundColor Green
