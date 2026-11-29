const backend = process.env.BACKEND_URL ?? "http://127.0.0.1:8000";

export default {
  devIndicators: false,
  output: "standalone",
  outputFileTracingRoot: process.cwd(),
  // The middleware sees every /api request, and Next cuts bodies it clones for middleware at 10 MB by
  // default. Uploads go up to 1 GB (/api/captures), so the limit has to match.
  experimental: { middlewareClientMaxBodySize: "1gb" },
  // The browser talks to FastAPI through Next, so no CORS and no backend URL in client code.
  // A fallback rewrite runs after every Next route, dynamic ones included, so /api/captures/[id]/*
  // stays with its route handlers instead of being proxied to FastAPI.
  async rewrites() {
    return { fallback: [{ source: "/api/:path*", destination: `${backend}/api/:path*` }] };
  },
};
