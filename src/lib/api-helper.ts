import { NextResponse } from "next/server";
import { ZodError } from "zod";

export function apiError(err: unknown) {
  if (err instanceof Error) {
    if (err.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Please log in to continue." }, { status: 401 });
    }
    if (err.message === "FORBIDDEN") {
      return NextResponse.json(
        { error: "Access denied. Admin permission required." },
        { status: 403 }
      );
    }
    if (err instanceof ZodError) {
      return NextResponse.json(
        { error: err.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") },
        { status: 400 }
      );
    }
    return NextResponse.json({ error: err.message }, { status: 400 });
  }
  return NextResponse.json({ error: "An unexpected error occurred." }, { status: 500 });
}
