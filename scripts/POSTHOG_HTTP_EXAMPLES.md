# PostHog Event HTTP Examples

## Quick HTTP Requests to Test Events

### 1. Test Embedding Endpoint

**Request single query embedding:**
```bash
curl -X POST https://nuhashroxme--flowsurf-embeddings-embedding-endpoint.modal.run/embeddings \
  -H "Content-Type: application/json" \
  -d '{
    "query": "What is machine learning?",
    "user_id": "user-123",
    "trace_id": "trace-'$(date +%s)'"
  }'
```

**Request batch embeddings:**
```bash
curl -X POST https://nuhashroxme--flowsurf-embeddings-embedding-endpoint.modal.run/embeddings/batch \
  -H "Content-Type: application/json" \
  -d '{
    "documents": [
      "Machine learning is a field of artificial intelligence",
      "Deep learning uses neural networks",
      "Natural language processing deals with text"
    ],
    "user_id": "user-123",
    "trace_id": "trace-'$(date +%s)'"
  }'
```

---

## PostHog Capture API (Direct)

You can also send events directly to PostHog API:

### Capture Event (Direct API)

**Using the PostHog capture endpoint:**
```bash
curl -X POST https://us.i.posthog.com/capture/ \
  -H "Content-Type: application/json" \
  -d '{
    "api_key": "phc_xfnORw0QJNWURed4qlyQ8iOLjXIVsOcLn5CVwBzIYdh",
    "event": "ai_embedding_generated",
    "distinct_id": "user-123",
    "properties": {
      "$ai_model": "text-embedding-3-large",
      "$ai_latency": 0.45,
      "$ai_input_tokens": 50,
      "$ai_total_cost_usd": 0.00005,
      "trace_id": "trace-xyz-123",
      "embedding_type": "query",
      "timestamp": "'$(date -u +%Y-%m-%dT%H:%M:%S.000Z)'"
    }
  }'
```

### Identify User

**Using the PostHog identify endpoint:**
```bash
curl -X POST https://us.i.posthog.com/capture/ \
  -H "Content-Type: application/json" \
  -d '{
    "api_key": "phc_xfnORw0QJNWURed4qlyQ8iOLjXIVsOcLn5CVwBzIYdh",
    "event": "$identify",
    "distinct_id": "user-123",
    "properties": {
      "$set": {
        "email": "test@flowsurf.ai",
        "plan": "pro",
        "created_at": "'$(date -u +%Y-%m-%dT%H:%M:%S.000Z)'"
      }
    }
  }'
```

---

## PowerShell Examples (Windows)

### Test Embedding Endpoint
```powershell
$traceId = "trace-$(Get-Date -UFormat %s)"

$body = @{
    query = "machine learning"
    user_id = "user-123"
    trace_id = $traceId
} | ConvertTo-Json

Invoke-WebRequest `
  -Uri "https://nuhashroxme--flowsurf-embeddings-embedding-endpoint.modal.run/embeddings" `
  -Method POST `
  -Headers @{"Content-Type"="application/json"} `
  -Body $body
```

### Send Event to PostHog (Direct API)
```powershell
$traceId = "trace-$(Get-Date -UFormat %s)"
$timestamp = Get-Date -AsUTC -Format "yyyy-MM-ddTHH:mm:ss.000Z"

$body = @{
    api_key = "phc_xfnORw0QJNWURed4qlyQ8iOLjXIVsOcLn5CVwBzIYdh"
    event = "ai_embedding_generated"
    distinct_id = "user-123"
    properties = @{
        "`$ai_model" = "text-embedding-3-large"
        "`$ai_latency" = 0.45
        "`$ai_input_tokens" = 50
        "`$ai_total_cost_usd" = 0.00005
        trace_id = $traceId
        embedding_type = "query"
        timestamp = $timestamp
    }
} | ConvertTo-Json

Invoke-WebRequest `
  -Uri "https://us.i.posthog.com/capture/" `
  -Method POST `
  -Headers @{"Content-Type"="application/json"} `
  -Body $body
```

---

## Event Response Examples

### Successful Event Response
```json
{
  "event": "ai_embedding_generated",
  "status": 200,
  "timestamp": "2025-12-12T18:55:00.000Z",
  "distinct_id": "user-123",
  "trace_id": "trace-1702412345"
}
```

### Batch Embedding Response
```json
{
  "batch_id": "batch-xyz-123",
  "event": "ai_embedding_batch_completed",
  "status": 200,
  "embeddings_count": 10,
  "latency_seconds": 3.2,
  "cost_usd": 0.00025,
  "trace_id": "trace-1702412345"
}
```

---

## Testing with Postman

1. **Import Collection:**
   - Create new Collection: "PostHog Events"

2. **Add Requests:**

**Request: Send Embedding Event**
```
POST https://nuhashroxme--flowsurf-embeddings-embedding-endpoint.modal.run/embeddings

Body (JSON):
{
  "query": "machine learning",
  "user_id": "{{user_id}}",
  "trace_id": "{{trace_id}}"
}

Variables:
- user_id: user-123
- trace_id: trace-{{$timestamp}}
```

**Request: Send AI Generation Event**
```
POST https://us.i.posthog.com/capture/

Body (JSON):
{
  "api_key": "{{posthog_api_key}}",
  "event": "ai_generation_completed",
  "distinct_id": "{{user_id}}",
  "properties": {
    "$ai_model": "gpt-4-turbo",
    "$ai_latency": 1.23,
    "$ai_input_tokens": 150,
    "$ai_output_tokens": 280,
    "$ai_total_cost_usd": 0.0045,
    "trace_id": "{{trace_id}}"
  }
}

Variables:
- posthog_api_key: phc_xfnORw0QJNWURed4qlyQ8iOLjXIVsOcLn5CVwBzIYdh
- user_id: user-123
- trace_id: trace-{{$timestamp}}
```

---

## Debugging Events

### Check if Event Was Received

**Using PostHog API to query events:**
```bash
curl -X GET "https://us.i.posthog.com/api/event/?event=ai_embedding_generated&distinct_id=user-123" \
  -H "Authorization: Bearer phc_xfnORw0QJNWURed4qlyQ8iOLjXIVsOcLn5CVwBzIYdh"
```

### View Raw Event Data
```bash
# Get recent events for a user
curl -X GET "https://us.i.posthog.com/api/events/?distinct_id=user-123&limit=10" \
  -H "Authorization: Bearer phc_xfnORw0QJNWURed4qlyQ8iOLjXIVsOcLn5CVwBzIYdh"
```

### Check User Properties
```bash
curl -X GET "https://us.i.posthog.com/api/person/?distinct_id=user-123" \
  -H "Authorization: Bearer phc_xfnORw0QJNWURed4qlyQ8iOLjXIVsOcLn5CVwBzIYdh"
```

---

## Common Issues & Solutions

### Events Not Appearing

1. **Wrong API Key:**
   ```bash
   # Verify API key
   echo "phc_xfnORw0QJNWURed4qlyQ8iOLjXIVsOcLn5CVwBzIYdh"
   ```

2. **Missing Content-Type Header:**
   ```bash
   -H "Content-Type: application/json"
   ```

3. **Malformed JSON:**
   ```bash
   # Validate JSON
   echo '{"test": "value"}' | jq .
   ```

4. **Event Not Flushed:**
   ```bash
   # Wait a few seconds for events to sync
   sleep 5
   ```

---

## Batch Event Script

### Node.js - Send Multiple Events
```javascript
// scripts/send-events.js
const https = require('https');

const events = [
  {
    event: 'ai_embedding_generated',
    properties: { $ai_model: 'text-embedding-3-large', $ai_latency: 0.45 }
  },
  {
    event: 'ai_generation_completed',
    properties: { $ai_model: 'gpt-4-turbo', $ai_latency: 1.23 }
  }
];

events.forEach((eventData) => {
  const payload = {
    api_key: 'phc_xfnORw0QJNWURed4qlyQ8iOLjXIVsOcLn5CVwBzIYdh',
    event: eventData.event,
    distinct_id: 'user-123',
    properties: eventData.properties
  };

  const options = {
    hostname: 'us.i.posthog.com',
    port: 443,
    path: '/capture/',
    method: 'POST',
    headers: { 'Content-Type': 'application/json' }
  };

  const req = https.request(options, (res) => {
    console.log(`Status: ${res.statusCode}`);
  });

  req.write(JSON.stringify(payload));
  req.end();
});
```

Run:
```bash
node scripts/send-events.js
```

---

## Reference URLs

- **PostHog Capture API:** https://posthog.com/docs/api/capture
- **PostHog Dashboard:** https://app.posthog.com
- **API Documentation:** https://posthog.com/docs/api
- **LLM Properties:** https://posthog.com/docs/product-analytics/llm-analytics
