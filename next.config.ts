import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Proxy (src/proxy.ts) faz buffer do body; default 10MB.
  // Artigos com HTML grande: sobe o teto Next. O teto duro Netlify
  // Functions continua ~6MB — por isso o Hub extrai data:image → Storage
  // no browser antes do PUT/POST.
  experimental: {
    proxyClientMaxBodySize: "25mb",
    serverActions: {
      bodySizeLimit: "25mb",
    },
  },
};

export default nextConfig;
