import { startServer } from './server/index.js';

startServer().catch((err) => {
  console.error('Failed to start BLADE Fight server:', err);
  process.exit(1);
});
