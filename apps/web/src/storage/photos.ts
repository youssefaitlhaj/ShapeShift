import { request } from "../api.js";

/**
 * Meal photos: kept on this device, uploaded when there is a connection.
 *
 * Photos live in IndexedDB rather than beside the other records. localStorage
 * holds a few megabytes in all, and twenty plates at ~150 KB each would fill it
 * -- after which saving a measurement would fail too. They also stay out of
 * /sync, for the same reason they have their own table on the server: a
 * snapshot that carried every picture ever taken would only ever grow.
 *
 * A photo is saved locally first and marked as waiting. `uploadPendingPhotos`
 * pushes the waiting ones, and runs after every sync, so a meal photographed
 * offline reaches the server the next time anything does.
 */

interface StoredPhoto {
  id: string;
  /** A data URL, as the server stores it. */
  data: string;
  /** False until the server has confirmed it. */
  uploaded: boolean;
}

/** Long side of a stored photo. Enough to recognise a plate at phone width. */
const MAX_SIDE = 960;
const MAX_INPUT_BYTES = 25 * 1024 * 1024;
/** Below the server's 400 KB cap, with room to spare. */
const TARGET_BYTES = 300_000;

let current: { userId: string; db: Promise<IDBDatabase> } | null = null;

function database(userId: string): Promise<IDBDatabase> {
  if (current?.userId === userId) return current.db;
  const db = new Promise<IDBDatabase>((resolve, reject) => {
    // One database per account, matching how localRepo namespaces its keys.
    const open = window.indexedDB.open(`shapeshift.photos.${userId}`, 1);
    open.onupgradeneeded = () => open.result.createObjectStore("photos", { keyPath: "id" });
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error ?? new Error("Photos can't be stored on this device."));
  });
  current = { userId, db };
  return db;
}

async function run<T>(
  userId: string,
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await database(userId);
  return new Promise<T>((resolve, reject) => {
    const req = action(db.transaction("photos", mode).objectStore("photos"));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Photo storage failed."));
  });
}

/**
 * Downscales a camera photo and re-encodes it.
 *
 * Phone photos are several megabytes; nothing on a meal card needs that.
 * Re-encoding also drops the EXIF block, which for a camera photo includes
 * where it was taken -- the same reason the avatar picker does it.
 */
export async function compressPhoto(file: Blob): Promise<string> {
  if (file.size > MAX_INPUT_BYTES) throw new Error("That photo is too large to use.");
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d");
  if (ctx === null) throw new Error("Couldn't process that photo.");
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  // Step quality down until it fits. WebP where supported; Safari before 16
  // silently returns PNG for it, which the check below catches.
  for (const quality of [0.8, 0.7, 0.6, 0.5]) {
    let data = canvas.toDataURL("image/webp", quality);
    if (!data.startsWith("data:image/webp")) data = canvas.toDataURL("image/jpeg", quality);
    // Base64 is 4 characters per 3 bytes.
    if ((data.length * 3) / 4 <= TARGET_BYTES) return data;
  }
  throw new Error("That photo couldn't be made small enough to store.");
}

export async function savePhoto(userId: string, id: string, data: string): Promise<void> {
  await run(userId, "readwrite", (s) => s.put({ id, data, uploaded: false } satisfies StoredPhoto));
}

/**
 * A photo by id: from this device if it has it, otherwise from the server --
 * a meal logged on another phone arrives by sync without its picture.
 */
export async function loadPhoto(userId: string, id: string): Promise<string | null> {
  const local = await run<StoredPhoto | undefined>(userId, "readonly", (s) => s.get(id));
  if (local !== undefined) return local.data;
  try {
    const { data } = await request<{ data: string }>(`/photos/${id}`);
    await run(userId, "readwrite", (s) => s.put({ id, data, uploaded: true } satisfies StoredPhoto));
    return data;
  } catch {
    // Offline, or the photo is gone: the meal is still worth showing without it.
    return null;
  }
}

export async function deletePhoto(userId: string, id: string): Promise<void> {
  await run(userId, "readwrite", (s) => s.delete(id));
  // Best effort. If this misses, the server removes the photo when the meal's
  // deletion reaches it through sync.
  void request(`/photos/${id}`, { method: "DELETE" }).catch(() => undefined);
}

/** Uploads every photo the server hasn't confirmed yet. Safe to call repeatedly. */
export async function uploadPendingPhotos(userId: string): Promise<void> {
  const all = await run<StoredPhoto[]>(userId, "readonly", (s) => s.getAll());
  for (const photo of all.filter((p) => !p.uploaded)) {
    await request(`/photos/${photo.id}`, { method: "PUT", body: JSON.stringify({ data: photo.data }) });
    await run(userId, "readwrite", (s) => s.put({ ...photo, uploaded: true }));
  }
}

/** Deletes this account's photos from the device, for sign-out. */
export async function forgetPhotos(userId: string): Promise<void> {
  // An open connection would block the delete until the tab closes.
  if (current?.userId === userId) {
    const db = current.db;
    current = null;
    (await db.catch(() => null))?.close();
  }
  await new Promise<void>((resolve) => {
    const request = window.indexedDB.deleteDatabase(`shapeshift.photos.${userId}`);
    request.onsuccess = request.onerror = request.onblocked = () => resolve();
  });
}
