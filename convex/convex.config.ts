import auth from '@convex-dev/auth/convex.config.js';
import { defineApp } from 'convex/server';

const app = defineApp();
app.use(auth);

export default app;
