import { router } from 'expo-router';

/** Back to the home screen. Works when the current screen was opened straight from a link
 *  and has nothing beneath it (dismissAll would throw there). */
export function goHome() {
  if (router.canDismiss()) router.dismissAll();
  else router.replace('/');
}

/** Close any open sheets and show a group. */
export function openGroup(id: string) {
  if (router.canDismiss()) {
    router.dismissAll();
    router.push(`/group/${id}`);
  } else router.replace(`/group/${id}`);
}
