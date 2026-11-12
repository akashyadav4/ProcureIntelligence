import { SignIn } from "./sign-in";

export function Hero() {
  return (
    <section className="hero" aria-labelledby="hero-title">
      <div className="wrap hero-inner">
        <div className="hero-copy">
          <h1 id="hero-title">Plan procurement with evidence you can check.</h1>
          <p>PRISM is a proposed tool that helps World Bank staff plan procurement using records and lessons from past projects. It drafts a brief with citations for a specialist to review.</p>
        </div>
        <div className="hero-art">
          <div className="hero-facets" aria-hidden="true">
            <span /><span /><span />
          </div>
          <SignIn />
        </div>
      </div>
    </section>
  );
}
