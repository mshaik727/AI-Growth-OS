import Fastify from 'fastify';
import { registerDashboard } from '../dashboard';

async function main() {
  const app = Fastify();
  registerDashboard(app);
  const response = await app.inject({ method: 'GET', url: '/' });
  if (response.statusCode !== 200) throw new Error('Dashboard route should return HTTP 200');
  if (!response.headers['content-type']?.includes('text/html')) throw new Error('Dashboard should return HTML');
  const html = response.body;
  for (const text of ['AI Growth OS', 'Start research', 'Research tasks', 'Search saved results', 'Provider usage', 'Review queue', 'Inspect evidence', 'loadEvidence', 'usedToday', 'dailyLimit', '/research/tasks/']) {
    if (!html.includes(text)) throw new Error('Dashboard is missing required section: ' + text);
  }
  if (html.includes('https://cdn.') || html.includes('unpkg.com')) throw new Error('Dashboard must not load third-party frontend assets');
  await app.close();
  console.log('Dashboard route and required UI sections passed');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
