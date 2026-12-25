export { auth as proxy } from "@/auth";

export const config = {
  // Everything requires a session except auth routes, the cron endpoint (Bearer CRON_SECRET),
  // the sign-in, privacy and landing pages, and static assets.
  matcher: ["/((?!api/auth|api/cron|signin|privacy|welcome|_next/static|_next/image|icon.svg).*)"],
};
