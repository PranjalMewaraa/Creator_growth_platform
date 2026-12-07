/** A stored media object. `url` is where a platform can fetch it (Instagram pulls by URL). */
export interface StoredObject {
  key: string;
  url: string;
  mimeType: string;
  bytes: number;
}

/**
 * Media storage (plan section 5). Keys are chosen by the caller and start with the workspace
 * id, so one workspace's media never lands under another's prefix.
 */
export interface ObjectStore {
  readonly key: string;
  put(key: string, data: Uint8Array, mimeType: string): Promise<StoredObject>;
  get(key: string): Promise<Uint8Array>;
  publicUrl(key: string): string;
  /**
   * The address a model provider reads the object from directly (a `gs://` URI on GCS), so a
   * long video is never downloaded into the app to be sent on. Absent where no provider can
   * reach the store; callers then send the bytes inline.
   */
  modelUri?(key: string): string;
  /**
   * Opens an upload the browser sends straight to the store, for files too large to pass
   * through the web server (Vercel caps request bodies at about 4.5 MB). Returns a one-off
   * URL the client PUTs the bytes to. Absent where direct upload is impossible (fake mode).
   */
  startUpload?(
    key: string,
    file: { mimeType: string; bytes: number; origin?: string },
  ): Promise<{ uploadUrl: string }>;
  /** What is actually stored under a key, or nothing when there is no such object. */
  stat?(key: string): Promise<{ bytes: number; mimeType: string } | undefined>;
  /** Deletes an object, such as an upload that turned out to break the limits. */
  remove?(key: string): Promise<void>;
}
