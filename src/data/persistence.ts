/**
 * Pide al navegador que no borre IndexedDB por falta de espacio.
 * Devuelve false si la API no existe o el navegador lo deniega.
 */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (!navigator.storage?.persist) return false;
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}
