"use client";

import { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { LoginForm } from "./login-form";
import { RegisterForm } from "./register-form";

interface AuthModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultTab?: "login" | "register";
  notice?: string;
}

export function AuthModal({ open, onOpenChange, defaultTab = "login", notice }: AuthModalProps) {
  const [tab, setTab] = useState<"login" | "register">(defaultTab);

  useEffect(() => {
    if (open) setTab(defaultTab);
  }, [open, defaultTab]);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        // Closed by the visitor (Escape, X, tap outside) rather than by a successful sign-in:
        // anything waiting for sign-in, such as a chosen plan, is dropped (Doof #108).
        if (!next) window.dispatchEvent(new Event("orangutany:auth-dismissed"));
        onOpenChange(next);
      }}
    >
      <DialogContent className="border-border/50 bg-card" style={{ maxWidth: "28rem" }}>
        <DialogHeader>
          <DialogTitle className="text-sm font-medium text-muted-foreground">
            {tab === "login" ? "Sign In" : "Create Account"}
          </DialogTitle>
        </DialogHeader>
        <div className="mt-2">
          {notice && (
            <div role="alert" className="mb-4 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-foreground">
              <p>{notice} Reset your password to get back in, and we&apos;ll email you a link.</p>
              <a href="/forgot-password" className="mt-3 flex min-h-11 items-center justify-center rounded-lg bg-primary px-4 font-semibold text-primary-foreground">Reset password</a>
              <p className="mt-2 text-muted-foreground">Still stuck? Email <a href="mailto:support@orangutany.com" className="underline">support@orangutany.com</a></p>
            </div>
          )}
          {tab === "login" ? (
            <>
              <LoginForm onSuccess={() => onOpenChange(false)} />
              <p className="mt-4 text-center text-sm text-muted-foreground">
                Don&apos;t have an account?{" "}
                <button
                  onClick={() => setTab("register")}
                  className="text-primary hover:underline"
                >
                  Create one
                </button>
              </p>
            </>
          ) : (
            <>
              <RegisterForm onSuccess={() => onOpenChange(false)} />
              <p className="mt-4 text-center text-sm text-muted-foreground">
                Already have an account?{" "}
                <button
                  onClick={() => setTab("login")}
                  className="text-primary hover:underline"
                >
                  Sign in
                </button>
              </p>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
