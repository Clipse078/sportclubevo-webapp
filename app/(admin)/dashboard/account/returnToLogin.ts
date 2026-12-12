import { signOutAction } from "@/app/actions/auth-actions";

export function returnToLogin() {
  window.setTimeout(async () => {
    try {
      await signOutAction();
    } finally {
      window.location.replace("/login");
    }
  }, 2000);
}
