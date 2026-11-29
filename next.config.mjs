const backend = process.env.BACKEND_URL ?? "http://127.0.0.1:8000";

export default {
  devIndicators: false,
  output: "standalone",
  outputFileTracingRoot: process.cwd(),
  // The browser talks to FastAPI through Next, so no CORS and no backend URL in client code.
  // A fallback rewrite runs after every Next route, dynamic ones included, so /api/captures/[id]/*
  // stays with its route handlers instead of being proxied to FastAPI.
  async rewrites() {
    return { fallback: [{ source: "/api/:path*", destination: `${backend}/api/:path*` }] };
  },
};
