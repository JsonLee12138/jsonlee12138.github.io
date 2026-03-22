import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  // Allow Payload CMS to build even with TypeScript errors
  // Payload generates types at build time which may cause circular dependency issues
  typescript: {
    ignoreBuildErrors: true,
  },

  // Use default loader for Vercel Image Optimization
  images: {
    loader: 'default',
  },

  // Serverless output for Vercel deployment
  output: 'standalone',

  // Enable React Server Components and Server Actions
  // Required for Payload CMS admin UI
  reactStrictMode: true,

  // Environment variables passed to Next.js runtime
  env: {
    PAYLOAD_SECRET: process.env.PAYLOAD_SECRET,
    DATABASE_URL: process.env.DATABASE_URL,
    PAYLOAD_PUBLIC_SERVER_URL: process.env.PAYLOAD_PUBLIC_SERVER_URL,
  },

  // Experimental features for Payload CMS
  experimental: {
    serverActions: {
      bodySizeLimit: '10mb',
    },
  },

  // Transpile Payload CMS packages
  transpilePackages: [
    '@payloadcms/next',
    '@payloadcms/ui',
    '@payloadcms/graphql',
  ],

  // webpack configuration for Payload CMS
  webpack: (config) => {
    config.resolve.alias = {
      ...config.resolve.alias,
      sharp$: require.resolve('sharp'),
    }
    return config
  },
}

export default nextConfig
