import { useEffect, useState } from 'react';
import styles from './ui.module.css';

type Qr = { size: number; path: string };

/** Código QR en SVG. La librería se carga bajo demanda para no engordar el paquete inicial. */
export function QrCode({ text, label }: { text: string; label: string }) {
  const [qr, setQr] = useState<Qr | null>(null);

  useEffect(() => {
    let cancelled = false;
    import('qrcode-generator').then(({ default: qrcode }) => {
      if (cancelled) return;
      const code = qrcode(0, 'M');
      code.addData(text);
      code.make();
      const size = code.getModuleCount();
      let path = '';
      for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) if (code.isDark(r, c)) path += `M${c} ${r}h1v1h-1z`;
      }
      setQr({ size, path });
    });
    return () => {
      cancelled = true;
    };
  }, [text]);

  if (qr === null) return <div className={styles.qr} aria-hidden="true" />;
  const margin = 2;
  const total = qr.size + margin * 2;
  return (
    <svg
      className={styles.qr}
      viewBox={`${-margin} ${-margin} ${total} ${total}`}
      shapeRendering="crispEdges"
      role="img"
      aria-label={label}
    >
      <rect x={-margin} y={-margin} width={total} height={total} fill="#fff" />
      <path d={qr.path} fill="#0b0c0f" />
    </svg>
  );
}
