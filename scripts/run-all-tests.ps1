# PowerShell script to run all tests
# Run comprehensive test suite for Windows

$ErrorActionPreference = "Stop"

Write-Host "🚀 Running comprehensive test suite..." -ForegroundColor Cyan
Write-Host ""

$failures = 0

function Run-Test {
    param(
        [string]$TestName,
        [string]$TestCommand
    )
    
    Write-Host "Running: $TestName..." -ForegroundColor Yellow
    try {
        Invoke-Expression $TestCommand
        if ($LASTEXITCODE -eq 0) {
            Write-Host "✅ $TestName passed" -ForegroundColor Green
            Write-Host ""
            return 0
        } else {
            Write-Host "❌ $TestName failed" -ForegroundColor Red
            Write-Host ""
            return 1
        }
    } catch {
        Write-Host "❌ $TestName failed: $_" -ForegroundColor Red
        Write-Host ""
        return 1
    }
}

# Run all test suites
$failures += Run-Test "ESLint" "pnpm lint"
$failures += Run-Test "Code Quality Checks" "pnpm test:quality"
$failures += Run-Test "Backend Security Tests" "pnpm test:security"
$failures += Run-Test "Frontend Security Tests" "pnpm test:security:frontend"
$failures += Run-Test "Backend Tests" "pnpm test:backend"
$failures += Run-Test "Frontend Tests" "pnpm test:frontend"

# Summary
Write-Host "=========================================="
if ($failures -eq 0) {
    Write-Host "✅ All tests passed!" -ForegroundColor Green
    exit 0
} else {
    Write-Host "❌ $failures test suite(s) failed" -ForegroundColor Red
    exit 1
}

