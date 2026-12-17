import { toNextJsHandler } from "better-auth/next-js";
import { getAuth } from "@/lib/auth";

export async function GET(req) {
  return toNextJsHandler(getAuth()).GET(req);
}

export async function POST(req) {
  return toNextJsHandler(getAuth()).POST(req);
}
