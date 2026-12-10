// Подписка браузера на push: спрашивает разрешение один раз и сохраняет подписку в аккаунт
import { VAPID_PUBLIC } from './config.js';
import * as cloud from './cloud.js';

export async function enablePush() {
  if (!cloud.me || !('PushManager' in window) || !('Notification' in window)) return;
  try {
    if (Notification.permission === 'default' && await Notification.requestPermission() !== 'granted') return;
    if (Notification.permission !== 'granted') return;
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription() || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: VAPID_PUBLIC });
    await cloud.savePushSub(sub.toJSON());
  } catch (e) {
    console.warn('push:', e.message);
  }
}
