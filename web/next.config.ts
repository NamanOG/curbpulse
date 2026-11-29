import type { NextConfig } from 'next';

// kafkajs is server only and shouldn't be bundled
const config: NextConfig = {
  serverExternalPackages: ['kafkajs'],
  // the dev badge sat on top of the map key. errors still show in the overlay
  devIndicators: false,
};
export default config;
