// import { registerInstrumentations } from "@opentelemetry/instrumentation";
// import { OpenAIInstrumentation } from "@arizeai/openinference-instrumentation-openai";
import { diag, DiagConsoleLogger, DiagLogLevel } from "@opentelemetry/api";
import { SimpleSpanProcessor, SamplingDecision } from "@opentelemetry/sdk-trace-base";
// import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-proto";
import { NodeTracerProvider } from "@opentelemetry/sdk-trace-node";
// import { HttpInstrumentation } from "@opentelemetry/instrumentation-http";
// import OpenAI from "openai";

/**
 * OpenTelemetry configuration for Agenta.ai Observability
 * Aligned with official Agenta SDK Documentation (Dec 2025)
 */

// Enable internal OTel diagnostics for errors only to reduce startup noise
diag.setLogger(new DiagConsoleLogger(), DiagLogLevel.ERROR);

// 1. Configure the OTLP exporter
// Agenta host and API key available via env if needed:
// process.env.AGENTA_HOST (default: "https://cloud.agenta.ai")
// process.env.AGENTA_API_KEY

// Create OTLP Trace Exporter for Agenta Cloud (Optional - currently disabled for PostHog pivot)
// We are setting this to null to stop ECONNREFUSED errors in logs.
const traceExporter = null;

// Custom sampler for Agenta
class FlowSurfAgentaSampler {
    shouldSample(_context: any, _traceId: any, _name: any, _spanKind: any, _attributes: any) {
        // Temporarily sampling EVERYTHING for local spans
        return { decision: SamplingDecision.RECORD_AND_SAMPLED };
    }
    toString() {
        return 'FlowSurfAgentaSampler';
    }
}

// 2. Create and configure the tracer provider
// Handle Resource creation with fallback for Next.js bundling issues
let resource: any = undefined;
try {
    // Try to import and create Resource - if it fails, NodeTracerProvider will use default
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const resourcesModule = require("@opentelemetry/resources");
    const ResourceClass = resourcesModule.Resource || resourcesModule.default?.Resource || resourcesModule;
    if (ResourceClass && typeof ResourceClass === 'function') {
        resource = new ResourceClass({
            "service.name": "FlowSurf-AI",
            "agenta.app_name": "FlowSurf-AI",
            "openinference.project.name": "FlowSurf-AI",
        });
    }
} catch (_error) {
    // If Resource import/creation fails, use undefined (NodeTracerProvider will use default)
    // This is expected in some Next.js bundling scenarios
    console.warn('⚠️ OpenTelemetry Resource not available, using default resource');
    resource = undefined;
}

const tracerProvider: any = new NodeTracerProvider({
    resource: resource,
    sampler: new FlowSurfAgentaSampler() as any,
});

// 3. Register Span Processor (Conditional on exporter)
if (traceExporter) {
    tracerProvider.addSpanProcessor(new SimpleSpanProcessor(traceExporter as any));
}

// Global initialization
tracerProvider.register();

// 4. Register Instrumentations (Disabled for PostHog pivot to avoid span conflicts)
/*
const openAIInstrumentation = new OpenAIInstrumentation();
openAIInstrumentation.manuallyInstrument(OpenAI);

registerInstrumentations({
    instrumentations: [
        openAIInstrumentation as any,
        new HttpInstrumentation({
            ignoreOutgoingRequestHook: (req: any) => {
                const host = req.host || '';
                return host.includes('openai.com');
            },
            ignoreIncomingRequestHook: (req: any) => {
                const url = req.url || '';
                return !(url.includes('/api/chat/stream') || url.includes('/api/query'));
            },
        }) as any,
    ],
});
*/

console.log('🔭 OpenTelemetry Layer Ready (PostHog Pivot Active)');

// Shutdown logic
process.on('SIGTERM', () => {
    tracerProvider.shutdown()
        .then(() => console.log('Tracing terminated'))
        .catch((error: any) => console.log('Error terminating tracing', error))
        .finally(() => process.exit(0));
});
