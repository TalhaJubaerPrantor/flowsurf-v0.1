#!/bin/bash

# Run all tests script
# This script runs all test suites to ensure code quality

set -e  # Exit on error

echo "🚀 Running comprehensive test suite..."
echo ""

# Colors for output
GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Function to run test and check result
run_test() {
    local test_name=$1
    local test_command=$2
    
    echo -e "${YELLOW}Running: ${test_name}...${NC}"
    if eval "$test_command"; then
        echo -e "${GREEN}✅ ${test_name} passed${NC}"
        echo ""
        return 0
    else
        echo -e "${RED}❌ ${test_name} failed${NC}"
        echo ""
        return 1
    fi
}

# Track failures
FAILURES=0

# Run all test suites
run_test "ESLint" "pnpm lint" || FAILURES=$((FAILURES + 1))
run_test "Code Quality Checks" "pnpm test:quality" || FAILURES=$((FAILURES + 1))
run_test "Backend Security Tests" "pnpm test:security" || FAILURES=$((FAILURES + 1))
run_test "Frontend Security Tests" "pnpm test:security:frontend" || FAILURES=$((FAILURES + 1))
run_test "Backend Tests" "pnpm test:backend" || FAILURES=$((FAILURES + 1))
run_test "Frontend Tests" "pnpm test:frontend" || FAILURES=$((FAILURES + 1))

# Summary
echo "=========================================="
if [ $FAILURES -eq 0 ]; then
    echo -e "${GREEN}✅ All tests passed!${NC}"
    exit 0
else
    echo -e "${RED}❌ ${FAILURES} test suite(s) failed${NC}"
    exit 1
fi

