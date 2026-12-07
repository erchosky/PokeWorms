module.exports = {
  apps: [
    {
      name: 'pokeworms-server',
      script: 'dist-server/index.mjs',
      instances: 1, // Colyseus in-memory rooms require single-process unless Redis presence is attached
      exec_mode: 'fork',
      autorestart: true,
      watch: false,
      max_memory_restart: '768M',
      env: {
        NODE_ENV: 'production',
        PORT: 2567,
      },
    },
  ],
};
