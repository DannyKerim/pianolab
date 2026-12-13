/** Notificaciones locales del recordatorio (ADR 0032). Sin servidor: todo ocurre en el dispositivo. */

export type NotificationPermissionState = 'granted' | 'denied' | 'default' | 'unsupported';

export function notificationPermission(): NotificationPermissionState {
  if (typeof Notification === 'undefined') return 'unsupported';
  return Notification.permission;
}

/** Pide permiso. Solo se llama al activar el recordatorio, nunca al arrancar. */
export async function requestNotificationPermission(): Promise<NotificationPermissionState> {
  if (typeof Notification === 'undefined') return 'unsupported';
  if (Notification.permission !== 'default') return Notification.permission;
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

/**
 * Muestra una notificación local. Prefiere el service worker (único camino en Chrome Android) y
 * cae a `new Notification`. Devuelve si llegó a mostrarla.
 */
export async function showLocalNotification(title: string, body: string): Promise<boolean> {
  if (notificationPermission() !== 'granted') return false;
  const options = { body, tag: 'pianolab-reminder', icon: 'pwa-192x192.png' };
  try {
    const registration = await navigator.serviceWorker?.getRegistration();
    if (registration) {
      await registration.showNotification(title, options);
      return true;
    }
    new Notification(title, options);
    return true;
  } catch {
    return false;
  }
}
