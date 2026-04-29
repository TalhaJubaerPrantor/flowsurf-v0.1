# setup_gcp_secrets.ps1
# This script creates missing secrets and sets permissions automatically

$SA_EMAIL = "$(gcloud projects describe $(gcloud config get-value project) --format='value(projectNumber)')-compute@developer.gserviceaccount.com"

Write-Host "Creating secrets and setting permissions..." -ForegroundColor Cyan

function Set-Secret($Name, $Value) {
    Write-Host "Checking $Name..." -ForegroundColor Yellow
    $exists = gcloud secrets list --filter="name ~ $Name" --format="value(name)"
    if (-not $exists) {
        gcloud secrets create $Name --replication-policy=automatic --quiet
    }
    echo $Value | gcloud secrets versions add $Name --data-file=- --quiet
    gcloud secrets add-iam-policy-binding $Name --member="serviceAccount:$SA_EMAIL" --role="roles/secretmanager.secretAccessor" --quiet
}

# Values from your .env.local
Set-Secret "supabase-url" "https://ynpdhzslrmgyguzjflzy.supabase.co"
Set-Secret "supabase-service-role-key" "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InlucGRoenNscm1neWd1empmbHp5Iiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc2MDU2Njk5MCwiZXhwIjoyMDc2MTQyOTkwfQ.n8U8MZETY-dEw0GxFQoQc1kv1R3I-HDUSTCyS6a4NzQ"

Write-Host "Setup complete! Run .\deploy_manual.ps1 to deploy." -ForegroundColor Green
