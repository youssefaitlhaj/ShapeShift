import { forgetScannedFoods } from "../lib/foods.js";
import { createLocalRepo } from "./localRepo.js";
import { forgetPhotos } from "./photos.js";

/**
 * Removes an account's data from this device, for an explicit sign-out or a
 * deleted account: whoever uses the browser next must not be able to read it.
 * Not for an expired session, which still has unsynced work to upload.
 */
export async function forgetAccountOnDevice(userId: string): Promise<void> {
  createLocalRepo(userId).clear(); // records, sync marks and the workout in progress
  forgetScannedFoods();
  await forgetPhotos(userId).catch(() => undefined);
}
