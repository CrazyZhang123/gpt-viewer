import { openDB } from "idb";
import type { Archive, StoredArchive } from "@/types/archive";

const DB_NAME = "chatgpt-viewer";
const STORE_NAME = "archives";
const DB_VERSION = 1;

const dbPromise = openDB(DB_NAME, DB_VERSION, {
  upgrade(db) {
    if (!db.objectStoreNames.contains(STORE_NAME)) {
      db.createObjectStore(STORE_NAME, { keyPath: "alias" });
    }
  }
});

export async function getAllArchives(): Promise<StoredArchive[]> {
  const db = await dbPromise;
  return (await db.getAll(STORE_NAME)) as StoredArchive[];
}

export async function saveArchive(record: StoredArchive): Promise<StoredArchive> {
  const db = await dbPromise;
  await db.put(STORE_NAME, record);
  return record;
}
