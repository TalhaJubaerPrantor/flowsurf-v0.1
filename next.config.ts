import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Ensure Next.js output tracing resolves files from this project root
  outputFileTracingRoot: __dirname,
  serverExternalPackages: [
    '@opentelemetry/instrumentation',
    'require-in-the-middle',
    '@opentelemetry/sdk-node',
    '@opentelemetry/resources',
    '@opentelemetry/semantic-conventions',
    '@opentelemetry/sdk-trace-base',
    '@opentelemetry/instrumentation-http',
    '@opentelemetry/instrumentation-fs',
  ],
  // CONFIGURATION: Server Actions and API Routes
  // WHY: Allow larger file uploads (PDFs, documents can be 10-50MB)
  // BUSINESS RULE: Maximum 50MB per file to prevent abuse
  // DEPLOYMENT NOTE: Adjust based on expected document sizes
  experimental: {
    serverActions: {
      bodySizeLimit: '50mb', // Allow up to 50MB for server actions
    },
  },

  // ESLint configuration for build
  // Only fail build on errors, not warnings
  eslint: {
    // Keep ESLint enabled but warnings won't fail the build
    ignoreDuringBuilds: false,
  },

  // TypeScript configuration
  typescript: {
    // Keep TypeScript checks but only fail on errors
    ignoreBuildErrors: false,
  },

  webpack: (config, { isServer }) => {
    // Suppress "Critical dependency" warnings from require-in-the-middle
    config.ignoreWarnings = [
      ...(config.ignoreWarnings || []),
      { module: /node_modules\/require-in-the-middle/ },
      { module: /node_modules\/@opentelemetry\/instrumentation/ },
    ];

    // Fix for pdfjs-dist compatibility with Next.js
    config.resolve.alias = {
      ...config.resolve.alias,
      canvas: false,
    };

    // Disable node polyfills that cause issues with pdfjs-dist
    config.resolve.fallback = {
      ...config.resolve.fallback,
      canvas: false,
      encoding: false,
      fs: false,
      path: false,
    };

    // Reduce webpack cache memory pressure to prevent allocation errors
    // This helps with the "Array buffer allocation failed" error
    if (!isServer) {
      config.cache = {
        type: 'filesystem',
        maxMemoryGenerations: 1, // Reduce memory usage
        maxAge: 1000 * 60 * 60 * 24 * 7, // 1 week
      };
    }

    return config;
  },
};

export default nextConfig;
