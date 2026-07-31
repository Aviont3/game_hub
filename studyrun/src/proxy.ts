import { NextResponse } from "next/server";
import { auth } from "@/auth";

const publicRoutes = ["/sign-in", "/sign-up"];

export default auth((req) => {
  const isPublicRoute = publicRoutes.includes(req.nextUrl.pathname);
  const isAuthRoute = req.nextUrl.pathname.startsWith("/api/auth");

  if (!req.auth && !isPublicRoute && !isAuthRoute) {
    return NextResponse.redirect(new URL("/sign-in", req.nextUrl));
  }

  if (req.auth && isPublicRoute) {
    return NextResponse.redirect(new URL("/", req.nextUrl));
  }
});

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|manifest.json|sw.js|icons/).*)"],
};
