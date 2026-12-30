/**
 * Lee los enlaces de acceso como se hace en desarrollo: en los logs
 * (`convex/devEmail.ts`). Requiere MASTERMAX_DEV_EMAIL_LOG=1.
 */
import { vi } from 'vitest';
import { DEV_LOG_PREFIX } from './devEmail';

const LINE = ' Enlace de acceso para ';

export async function captureDevLinks<T>(run: () => Promise<T>) {
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});
  try {
    const result = await run();
    const links = log.mock.calls
      .map((call) => String(call[0]))
      .filter((line) => line.startsWith(DEV_LOG_PREFIX + LINE))
      .map((line) => {
        const rest = line.slice((DEV_LOG_PREFIX + LINE).length);
        const cut = rest.indexOf(': ');
        return { to: rest.slice(0, cut), link: rest.slice(cut + 2).trim() };
      });
    return { result, links };
  } finally {
    log.mockRestore();
  }
}
