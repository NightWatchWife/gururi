/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // maplibre-gl はクライアント側でしか動かないのでサーバーサイドではbundleしない
  webpack: (config, { isServer }) => {
    if (isServer) {
      config.externals = [...(config.externals ?? []), "maplibre-gl"];
    }
    return config;
  },
};

export default nextConfig;
