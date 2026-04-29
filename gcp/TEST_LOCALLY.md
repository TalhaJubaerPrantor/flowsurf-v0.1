# Quick Test Script to Verify Dependencies

Run this locally to test if the services can start:

```powershell
# Test embeddings service locally
cd gcp/embeddings
python main.py
```

If you see errors, that's what's causing the Cloud Run failures.

## Most Likely Issues:

1. **Missing OpenAI API key** - The service crashes if OPENAI_API_KEY is not set
2. **Import errors** - Dependencies not installed correctly
3. **Lifespan context manager** - May not be compatible with the FastAPI version

## Quick Fix to Test:

Let me create a version without the lifespan context manager to see if that's the issue.
