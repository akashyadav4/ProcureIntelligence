"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";

export function SignIn() {
  return (
    <Dialog.Root>
      <div className="sign-in">
        <h2>Sign in to PRISM</h2>
        <p>Use your World Bank work account.</p>
        <Dialog.Trigger asChild>
          <Button variant="outline">
            <svg className="google-mark" aria-hidden="true" viewBox="0 0 48 48">
              <path fill="#4285f4" d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11c-.5 2.5-1.9 4.7-4 6.1v5h6.5c3.8-3.5 6.1-8.6 6.1-14.8Z"/>
              <path fill="#34a853" d="M24 44c5.4 0 10-1.8 13.4-4.9l-6.5-5c-1.8 1.2-4.1 2-6.9 2-5.3 0-9.8-3.6-11.4-8.4H5.9v5.2A20 20 0 0 0 24 44Z"/>
              <path fill="#fbbc05" d="M12.6 27.7a12 12 0 0 1 0-7.4v-5.2H5.9a20 20 0 0 0 0 17.8l6.7-5.2Z"/>
              <path fill="#ea4335" d="M24 11.9c3 0 5.7 1 7.8 3.1l5.8-5.8A19.2 19.2 0 0 0 24 4 20 20 0 0 0 5.9 15.1l6.7 5.2c1.6-4.8 6.1-8.4 11.4-8.4Z"/>
            </svg>
            Continue with Google
          </Button>
        </Dialog.Trigger>
        <div className="sign-in-separator">or</div>
        <Dialog.Trigger asChild>
          <Button variant="secondary">Continue with email</Button>
        </Dialog.Trigger>
      </div>
      <Dialog.Portal>
        <Dialog.Overlay className="ui-dialog-overlay" />
        <Dialog.Content className="ui-dialog">
          <Dialog.Title>Sign-in is unavailable</Dialog.Title>
          <Dialog.Description>
            This PRISM preview uses sample data. You can explore it without a work account.
          </Dialog.Description>
          <Dialog.Close asChild>
            <Button asChild><a href="#example">Explore the example</a></Button>
          </Dialog.Close>
          <Dialog.Close className="ui-dialog-close" aria-label="Close"><X size={18} /></Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
