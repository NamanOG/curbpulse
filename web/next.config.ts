import type { NextConfig } from 'next';

// kafkajs is server only and shouldn't be bundled
const config: NextConfig = {
  serverExternalPackages: ['kafkajs'],
};
export default config;
