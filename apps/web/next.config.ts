import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  output: 'standalone',
  transpilePackages: ['@deadrop/crypto', '@deadrop/types'],
}

export default nextConfig
