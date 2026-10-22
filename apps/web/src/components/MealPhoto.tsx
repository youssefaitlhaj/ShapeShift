import { useEffect, useState } from "react";
import { useAuth } from "../auth.js";
import { loadPhoto } from "../storage/photos.js";

/**
 * A meal's photo, from this device or the server. Renders nothing until it is
 * found -- and nothing at all if it can't be, since the meal stands without it.
 */
export function MealPhoto({ id, className, alt = "" }: { id: string; className?: string; alt?: string }) {
  const { user } = useAuth();
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    if (user === null) return;
    let cancelled = false;
    void loadPhoto(user.id, id)
      .then((data) => {
        if (!cancelled) setSrc(data);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [user, id]);

  if (src === null) return null;
  return <img className={className} src={src} alt={alt} />;
}
