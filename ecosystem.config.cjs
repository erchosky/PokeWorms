module.exports = {
  apps: [
    {
      name: 'pokeworms-server',
      script: 'dist-server/index.mjs',
      instances: 1, // Colyseus in-memory rooms require a single process unless Redis presence is configured
      exec_mode: 'fork',
      autorestart: true,
      watch: false,
      // High ceiling so PM2 never kills live matches prematurely; monitor /api/health memoryMb
      max_memory_restart: '1536M',
      env: {
        NODE_ENV: 'production',
        PORT: 2567,
        TRUST_PROXY: 'true',
        BIND_HOST: '127.0.0.1',
        // Override ALLOWED_ORIGINS in your environment with your real HTTPS domain
        ALLOWED_ORIGINS:
          process.env.ALLOWED_ORIGINS || 'http://localhost:5173,http://localhost:2567',
      },
    },
  ],
};
