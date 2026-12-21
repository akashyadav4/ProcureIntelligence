import { SignInLayout } from "@/components/sign-in-layout";
import { LoginView, SignInIntro } from "../login/login-view";

export const metadata = { title: "Administrator sign-in · WBG PRISM Admin" };

/** The landing page for visitors without a session: this app is the administrators' (the planner product is the
 * repository's frontend/), so it opens on the administrator sign-in. */
export default function Welcome() {
  return (
    <SignInLayout>
      <SignInIntro />
      <div className="mt-8"><LoginView portal="admin" /></div>
    </SignInLayout>
  );
}
