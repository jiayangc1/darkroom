import { useEffect, useLayoutEffect, useState } from 'react';
import { cancelRender, continueRender, delayRender, staticFile, useCurrentFrame } from 'remotion';

/**
 * Both engines are plain browser modules that draw into canvas#c. They are loaded from public/ (not bundled)
 * because they read this run's files relative to their own URL. `paint(frame)` runs once per frame.
 */
export function useEngine(module, paint) {
  const frame = useCurrentFrame();
  const [ready, setReady] = useState(false);
  const [boot] = useState(() => delayRender('Loading the drawing engine'));

  useEffect(() => {
    import(/* webpackIgnore: true */ staticFile(module))
      .then(() => {
        setReady(true);
        continueRender(boot);
      })
      .catch((err) => cancelRender(err));
  }, [boot, module]);

  useLayoutEffect(() => {
    if (!ready) return undefined;
    const handle = delayRender(`Drawing frame ${frame}`);
    paint(frame);
    const raf = requestAnimationFrame(() => continueRender(handle)); // let the canvas reach the compositor
    return () => {
      cancelAnimationFrame(raf);
      continueRender(handle);
    };
  }, [frame, ready, paint]);
}
