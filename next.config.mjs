const backend = process.env.BACKEND_URL ?? "http://127.0.0.1:8000";

export default {
  devIndicators: false,
  output: "standalone",
  outputFileTracingRoot: process.cwd(),
  // The browser talks to FastAPI through Next, so no CORS and no backend URL in client code.
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${backend}/api/:path*` }];
  },
};
