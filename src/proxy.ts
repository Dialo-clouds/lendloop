import { clerkMiddleware } from "@clerk/nextjs/server";

// Makes the Clerk session readable on the server. Access is checked in the pages and in Convex.
export default clerkMiddleware();

export const config = {
  matcher: ["/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico)).*)"],
};
