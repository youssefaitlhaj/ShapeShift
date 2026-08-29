import { useEffect, useState } from "react";

/**
 * Whether the browser believes it has a connection.
 *
 * `navigator.onLine` is only ever a hint -- it reports a network interface, not
 * a reachable server, so a captive portal or a sleeping API still reads as
 * online. The sync engine therefore treats a failed request as the real signal
 * and this as a cheap way to avoid trying at all when we plainly cannot.
 */
export function useOnline(): boolean {
  const [online, setOnline] = useState(() => window.navigator.onLine);

  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
    };
  }, []);

  return online;
}
